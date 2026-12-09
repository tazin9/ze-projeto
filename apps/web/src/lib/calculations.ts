import type {
  BasketItem,
  CreditInstallment,
  InstallmentStatus,
  Product,
  Sale,
  SaleItem,
} from '../types';
import { formatCurrency, formatDateBR } from './formatters';

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Calcula o custo médio ponderado ao registrar uma nova compra.
 * Se o estoque atual for <= 0, adota o custo unitário da nova compra.
 */
export function calculateWeightedAverageCost(
  currentStock: number,
  currentAvgCost: number,
  addedQty: number,
  purchaseUnitCost: number
): number {
  if (addedQty <= 0) return roundMoney(currentAvgCost);
  if (currentStock <= 0) return roundMoney(purchaseUnitCost);

  const totalCost = currentStock * currentAvgCost + addedQty * purchaseUnitCost;
  const totalQty = currentStock + addedQty;
  if (totalQty <= 0) return roundMoney(purchaseUnitCost);
  return roundMoney(totalCost / totalQty);
}

/**
 * Soma o custo médio atual de todos os ingredientes que compõem uma cesta básica.
 */
export function calculateBasketCost(
  basketId: string,
  basketItems: BasketItem[],
  products: Product[]
): number {
  const productMap = new Map(products.map((p) => [p.id, p]));
  const items = basketItems.filter((item) => item.cestaId === basketId);

  const total = items.reduce((acc, item) => {
    const product = productMap.get(item.produtoId);
    if (!product) return acc;
    return acc + item.quantidade * product.custoMedio;
  }, 0);

  return roundMoney(total);
}

/**
 * Calcula quantas cestas inteiras ainda podem ser montadas com o estoque atual.
 */
export function calculateBuildableBaskets(
  basketId: string,
  basketItems: BasketItem[],
  products: Product[]
): number {
  const items = basketItems.filter((item) => item.cestaId === basketId && item.quantidade > 0);
  if (items.length === 0) return 0;

  const productMap = new Map(products.map((p) => [p.id, p]));
  let minBuildable = Infinity;

  for (const comp of items) {
    const product = productMap.get(comp.produtoId);
    if (!product || product.estoqueAtual <= 0) return 0;
    const possible = Math.floor(product.estoqueAtual / comp.quantidade);
    if (possible < minBuildable) {
      minBuildable = possible;
    }
  }

  return Number.isFinite(minBuildable) ? Math.max(0, minBuildable) : 0;
}

export interface PurchaseItemAdjustment {
  produtoId: string;
  quantidade: number;
  custoUnitario: number;
}

/**
 * Aplica uma compra aos produtos: soma estoque e recalcula custo médio ponderado.
 */
export function applyPurchaseToProducts(
  products: Product[],
  items: PurchaseItemAdjustment[],
  timestampISO: string
): Product[] {
  const updated = products.map((p) => ({ ...p }));
  const byId = new Map(updated.map((p) => [p.id, p]));

  for (const item of items) {
    const prod = byId.get(item.produtoId);
    if (!prod || item.quantidade <= 0) continue;

    const newAvg = calculateWeightedAverageCost(
      prod.estoqueAtual,
      prod.custoMedio,
      item.quantidade,
      item.custoUnitario
    );
    prod.estoqueAtual = roundMoney(prod.estoqueAtual + item.quantidade);
    prod.custoMedio = newAvg;
    prod.ultimoCusto = roundMoney(item.custoUnitario);
    prod.atualizadoEm = timestampISO;
  }

  return updated;
}

export interface SaleItemInput {
  tipo: 'produto' | 'cesta';
  itemId: string;
  itemNome: string;
  quantidade: number;
  precoUnitario: number;
}

export interface AppliedSaleResult {
  updatedProducts: Product[];
  computedItems: Array<Omit<SaleItem, 'id' | 'vendaId'>>;
  custoTotal: number;
  lucroTotal: number;
}

/**
 * Aplica uma venda aos produtos (dando baixa em avulsos e ingredientes de cestas)
 * e congela o custo unitário (custo médio) no momento da venda.
 */
export function applySaleToProducts(
  products: Product[],
  saleItems: SaleItemInput[],
  basketItems: BasketItem[],
  timestampISO: string
): AppliedSaleResult {
  const updated = products.map((p) => ({ ...p }));
  const byId = new Map(updated.map((p) => [p.id, p]));

  const computedItems: Array<Omit<SaleItem, 'id' | 'vendaId'>> = [];
  let custoTotal = 0;
  let lucroTotal = 0;

  for (const item of saleItems) {
    let unitCost = 0;

    if (item.tipo === 'produto') {
      const prod = byId.get(item.itemId);
      if (prod) {
        unitCost = prod.custoMedio;
        prod.estoqueAtual = roundMoney(Math.max(0, prod.estoqueAtual - item.quantidade));
        prod.atualizadoEm = timestampISO;
      }
    } else {
      unitCost = calculateBasketCost(item.itemId, basketItems, updated);
      const components = basketItems.filter((bi) => bi.cestaId === item.itemId);
      for (const comp of components) {
        const prod = byId.get(comp.produtoId);
        if (prod) {
          const deduction = comp.quantidade * item.quantidade;
          prod.estoqueAtual = roundMoney(Math.max(0, prod.estoqueAtual - deduction));
          prod.atualizadoEm = timestampISO;
        }
      }
    }

    const subtotal = roundMoney(item.quantidade * item.precoUnitario);
    const totalItemCost = roundMoney(item.quantidade * unitCost);
    const lucroItem = roundMoney(subtotal - totalItemCost);

    custoTotal = roundMoney(custoTotal + totalItemCost);
    lucroTotal = roundMoney(lucroTotal + lucroItem);

    computedItems.push({
      tipo: item.tipo,
      itemId: item.itemId,
      itemNome: item.itemNome,
      quantidade: item.quantidade,
      precoUnitario: roundMoney(item.precoUnitario),
      custoUnitarioSnapshot: roundMoney(unitCost),
      subtotal,
      lucroItem,
    });
  }

  return {
    updatedProducts: updated,
    computedItems,
    custoTotal,
    lucroTotal,
  };
}

export function computeInstallmentStatus(
  installment: Pick<CreditInstallment, 'valorPrevisto' | 'valorPago' | 'dataPrevista'>,
  todayISO: string
): InstallmentStatus {
  const remaining = roundMoney(installment.valorPrevisto - installment.valorPago);
  if (remaining <= 0.01) return 'Pago';
  if (installment.dataPrevista && installment.dataPrevista < todayISO) return 'Atrasado';
  if (installment.valorPago > 0) return 'Parcial';
  return 'Pendente';
}

export function applyInstallmentPayment(
  installment: CreditInstallment,
  amountPaidNow: number,
  paymentDateISO: string,
  todayISO: string
): CreditInstallment {
  const safeAdd = Math.max(0, amountPaidNow);
  const newPaid = roundMoney(Math.min(installment.valorPrevisto, installment.valorPago + safeAdd));
  const next: CreditInstallment = {
    ...installment,
    valorPago: newPaid,
    dataPagamento: newPaid > 0 ? paymentDateISO : installment.dataPagamento,
    status: 'Pendente',
  };
  next.status = computeInstallmentStatus(next, todayISO);
  return next;
}

export interface DashboardMetrics {
  faturamento: number;
  lucroLiquido: number;
  margemMedia: number;
  ticketMedio: number;
  totalVendas: number;
  aReceber: number;
  atrasado: number;
  estoqueBaixoCount: number;
}

export function computeDashboardMetrics(
  sales: Sale[],
  installments: CreditInstallment[],
  products: Product[],
  periodStartISO: string | null,
  todayISO: string
): DashboardMetrics {
  const filteredSales = periodStartISO
    ? sales.filter((s) => s.data >= periodStartISO)
    : sales;

  const faturamento = roundMoney(
    filteredSales.reduce((sum, s) => sum + s.valorTotal, 0)
  );
  const lucroLiquido = roundMoney(
    filteredSales.reduce((sum, s) => sum + s.lucroTotal, 0)
  );
  const totalVendas = filteredSales.length;
  const margemMedia = faturamento > 0 ? roundMoney((lucroLiquido / faturamento) * 100) : 0;
  const ticketMedio = totalVendas > 0 ? roundMoney(faturamento / totalVendas) : 0;

  let aReceber = 0;
  let atrasado = 0;
  for (const inst of installments) {
    const pending = roundMoney(Math.max(0, inst.valorPrevisto - inst.valorPago));
    if (pending <= 0.01) continue;
    aReceber = roundMoney(aReceber + pending);
    const status = computeInstallmentStatus(inst, todayISO);
    if (status === 'Atrasado') {
      atrasado = roundMoney(atrasado + pending);
    }
  }

  const estoqueBaixoCount = products.filter(
    (p) => p.ativo && p.estoqueAtual <= p.estoqueMinimo
  ).length;

  return {
    faturamento,
    lucroLiquido,
    margemMedia,
    ticketMedio,
    totalVendas,
    aReceber,
    atrasado,
    estoqueBaixoCount,
  };
}

export interface SeasonalityPoint {
  yearMonth: string;
  faturamento: number;
  lucro: number;
  vendas: number;
}

export function computeSeasonalitySeries(sales: Sale[]): SeasonalityPoint[] {
  const byMonth = new Map<string, SeasonalityPoint>();

  for (const sale of sales) {
    const yearMonth = sale.data.slice(0, 7);
    if (!yearMonth) continue;
    const existing = byMonth.get(yearMonth) ?? {
      yearMonth,
      faturamento: 0,
      lucro: 0,
      vendas: 0,
    };
    existing.faturamento = roundMoney(existing.faturamento + sale.valorTotal);
    existing.lucro = roundMoney(existing.lucro + sale.lucroTotal);
    existing.vendas += 1;
    byMonth.set(yearMonth, existing);
  }

  return Array.from(byMonth.values()).sort((a, b) =>
    a.yearMonth.localeCompare(b.yearMonth)
  );
}

export interface ProductProfitRow {
  key: string;
  tipo: 'produto' | 'cesta';
  itemId: string;
  itemNome: string;
  quantidadeVendida: number;
  receitaTotal: number;
  lucroTotal: number;
  margemPercent: number;
}

export function computeProductProfitRanking(
  saleItems: SaleItem[],
  sales?: Sale[],
  periodStartISO?: string | null
): ProductProfitRow[] {
  let allowedSaleIds: Set<string> | null = null;
  if (sales && periodStartISO) {
    allowedSaleIds = new Set(
      sales.filter((s) => s.data >= periodStartISO).map((s) => s.id)
    );
  }

  const map = new Map<string, ProductProfitRow>();

  for (const item of saleItems) {
    if (allowedSaleIds && !allowedSaleIds.has(item.vendaId)) continue;
    const key = `${item.tipo}:${item.itemId}`;
    const row = map.get(key) ?? {
      key,
      tipo: item.tipo,
      itemId: item.itemId,
      itemNome: item.itemNome,
      quantidadeVendida: 0,
      receitaTotal: 0,
      lucroTotal: 0,
      margemPercent: 0,
    };
    row.quantidadeVendida = roundMoney(row.quantidadeVendida + item.quantidade);
    row.receitaTotal = roundMoney(row.receitaTotal + item.subtotal);
    row.lucroTotal = roundMoney(row.lucroTotal + item.lucroItem);
    row.margemPercent =
      row.receitaTotal > 0 ? roundMoney((row.lucroTotal / row.receitaTotal) * 100) : 0;
    map.set(key, row);
  }

  return Array.from(map.values()).sort((a, b) => b.lucroTotal - a.lucroTotal);
}

export function buildWhatsAppReminderUrl(
  phone: string,
  clientName: string,
  pendingAmount: number,
  dueDateISO: string,
  companyName = 'CestaGestão'
): string {
  const digits = phone.replace(/\D/g, '');
  const normalizedPhone =
    digits.length >= 10 && !digits.startsWith('55') ? `55${digits}` : digits;

  const message = `Olá, ${clientName}! Tudo bem? Passando para lembrar da parcela em aberto no valor de ${formatCurrency(
    pendingAmount
  )} com vencimento em ${formatDateBR(dueDateISO)} (${companyName}). Qualquer dúvida estou à disposição!`;

  const encoded = encodeURIComponent(message);
  if (normalizedPhone.length >= 12) {
    return `https://wa.me/${normalizedPhone}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

export interface PaymentBreakdownItem {
  method: Sale['formaPagamento'];
  label: string;
  total: number;
  count: number;
  percent: number;
}

const PAYMENT_LABELS: Record<Sale['formaPagamento'], string> = {
  pix: 'Pix',
  dinheiro: 'Dinheiro',
  cartao: 'Cartão',
  fiado: 'Fiado',
};

export function computePaymentMethodBreakdown(sales: Sale[]): PaymentBreakdownItem[] {
  const methods: Sale['formaPagamento'][] = ['pix', 'dinheiro', 'cartao', 'fiado'];
  const totals = new Map<Sale['formaPagamento'], { total: number; count: number }>();
  for (const m of methods) totals.set(m, { total: 0, count: 0 });

  let grandTotal = 0;
  for (const s of sales) {
    const bucket = totals.get(s.formaPagamento) ?? { total: 0, count: 0 };
    bucket.total = roundMoney(bucket.total + s.valorTotal);
    bucket.count += 1;
    totals.set(s.formaPagamento, bucket);
    grandTotal = roundMoney(grandTotal + s.valorTotal);
  }

  return methods
    .map((method) => {
      const entry = totals.get(method)!;
      return {
        method,
        label: PAYMENT_LABELS[method],
        total: entry.total,
        count: entry.count,
        percent: grandTotal > 0 ? roundMoney((entry.total / grandTotal) * 100) : 0,
      };
    })
    .filter((row) => row.count > 0 || row.total > 0);
}

export interface TypeSplitMetrics {
  cestas: { receita: number; lucro: number; qtd: number };
  produtos: { receita: number; lucro: number; qtd: number };
}

export function computeTypeSplit(saleItems: SaleItem[]): TypeSplitMetrics {
  const res: TypeSplitMetrics = {
    cestas: { receita: 0, lucro: 0, qtd: 0 },
    produtos: { receita: 0, lucro: 0, qtd: 0 },
  };

  for (const item of saleItems) {
    const target = item.tipo === 'cesta' ? res.cestas : res.produtos;
    target.receita = roundMoney(target.receita + item.subtotal);
    target.lucro = roundMoney(target.lucro + item.lucroItem);
    target.qtd = roundMoney(target.qtd + item.quantidade);
  }

  return res;
}

export interface MonthMetricsSummary {
  yearMonth: string;
  faturamento: number;
  lucro: number;
  vendas: number;
  margem: number;
  ticketMedio: number;
}

export interface MonthComparisonResult {
  monthA: MonthMetricsSummary;
  monthB: MonthMetricsSummary;
  revenueDeltaPct: number | null;
  profitDeltaPct: number | null;
}

function summarizeMonth(sales: Sale[], yearMonth: string): MonthMetricsSummary {
  const list = sales.filter((s) => s.data.startsWith(yearMonth));
  const faturamento = roundMoney(list.reduce((s, x) => s + x.valorTotal, 0));
  const lucro = roundMoney(list.reduce((s, x) => s + x.lucroTotal, 0));
  const vendas = list.length;
  const margem = faturamento > 0 ? roundMoney((lucro / faturamento) * 100) : 0;
  const ticketMedio = vendas > 0 ? roundMoney(faturamento / vendas) : 0;
  return { yearMonth, faturamento, lucro, vendas, margem, ticketMedio };
}

export function compareMonths(
  sales: Sale[],
  monthAKey: string,
  monthBKey: string
): MonthComparisonResult {
  const monthA = summarizeMonth(sales, monthAKey);
  const monthB = summarizeMonth(sales, monthBKey);

  const revenueDeltaPct =
    monthB.faturamento > 0
      ? roundMoney(((monthA.faturamento - monthB.faturamento) / monthB.faturamento) * 100)
      : null;
  const profitDeltaPct =
    monthB.lucro > 0
      ? roundMoney(((monthA.lucro - monthB.lucro) / monthB.lucro) * 100)
      : null;

  return { monthA, monthB, revenueDeltaPct, profitDeltaPct };
}

