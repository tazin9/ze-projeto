import type {
  BasketItem,
  CityColor,
  CityConfig,
  ClientRecord,
  CreditInstallment,
  InstallmentStatus,
  Product,
  Purchase,
  PurchaseItem,
  Sale,
  SaleItem,
  SalePaymentStatus,
} from '../types';
import {
  findCityById,
  getCityColor,
  resolveCityId,
  resolveCityName,
  resolveInstallmentCityId,
} from './cities';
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

/** Tolerância (centavos) ao comparar valores em dinheiro. */
export const MONEY_TOLERANCE = 0.01;

/** Mesmo critério de resolvePaymentStatus_ do Code.gs. */
export function resolveSalePaymentStatus(valorTotal: number, valorPago: number): SalePaymentStatus {
  if (valorPago >= valorTotal - MONEY_TOLERANCE) return 'pago';
  if (valorPago > 0.009) return 'parcial';
  return 'pendente';
}

/**
 * Valida as parcelas de uma venda contra o saldo (total − entrada), com a mesma regra do
 * Code.gs (validateSaleInstallments_). Retorna a mensagem de erro ou null se estiver ok.
 * Sem parcelas não há o que validar.
 */
export function validateInstallmentPlan(
  valorTotal: number,
  valorPago: number,
  parcelas: ReadonlyArray<{ valorPrevisto: number }>
): string | null {
  if (parcelas.length === 0) return null;
  const saldo = roundMoney(Math.max(0, valorTotal - valorPago));
  if (saldo <= 0.009) {
    return 'Esta venda já está totalmente paga (sem saldo a receber), então não pode ter parcelas.';
  }
  let soma = 0;
  for (let i = 0; i < parcelas.length; i++) {
    const valor = roundMoney(Number(parcelas[i].valorPrevisto) || 0);
    if (!(valor > 0)) return `A parcela ${i + 1} precisa ter valor maior que zero.`;
    soma += valor;
  }
  soma = roundMoney(soma);
  if (Math.abs(soma - saldo) > MONEY_TOLERANCE + 1e-9) {
    return `A soma das parcelas (${formatCurrency(soma)}) não fecha com o saldo a receber (${formatCurrency(
      saldo
    )} = total ${formatCurrency(valorTotal)} − entrada ${formatCurrency(
      valorPago
    )}). Ajuste os valores das parcelas.`;
  }
  return null;
}

/**
 * Novo valor pago da venda após pagar uma parcela: soma só a diferença paga na parcela,
 * limitado a [0, total]. Não depende da soma das parcelas fechar com o saldo (dados antigos).
 */
export function applyInstallmentDeltaToSalePaid(
  saleTotal: number,
  salePaidBefore: number,
  installmentPaidBefore: number,
  installmentPaidAfter: number
): number {
  const delta = roundMoney(installmentPaidAfter - installmentPaidBefore);
  return Math.min(saleTotal, Math.max(0, roundMoney(salePaidBefore + delta)));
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

export interface ClientTopItem {
  itemId: string;
  itemNome: string;
  tipo: 'produto' | 'cesta';
  quantidade: number;
  subtotal: number;
}

export interface ClientSummary {
  key: string;
  id?: string;
  name: string;
  phone: string;
  cidadeId: string;
  cidade: string;
  observacao: string;
  untaggedSalesCount: number;
  totalSpent: number;
  totalProfit: number;
  salesCount: number;
  avgTicket: number;
  openCredit: number;
  overdueCredit: number;
  lastPurchaseDate: string;
  topItems: ClientTopItem[];
  sales: Sale[];
}

export function computeClientSummaries(
  sales: Sale[],
  saleItems: SaleItem[],
  installments: CreditInstallment[],
  todayISO: string,
  clients: ClientRecord[] = [],
  cities: CityConfig[] = []
): ClientSummary[] {
  interface ClientAccumulator {
    key: string;
    id?: string;
    name: string;
    phone: string;
    cidadeId: string;
    cidade: string;
    observacao: string;
    untaggedSalesCount: number;
    latestSaleDateForCity: string;
    latestSaleCityId: string;
    latestSaleCity: string;
    totalSpent: number;
    totalProfit: number;
    salesCount: number;
    openCredit: number;
    overdueCredit: number;
    lastPurchaseDate: string;
    itemsMap: Map<string, ClientTopItem>;
    sales: Sale[];
  }

  const byKey = new Map<string, ClientAccumulator>();
  const keyByNameAndCityId = new Map<string, string>();
  const keysByName = new Map<string, string[]>();

  function indexNameKey(name: string, cityId: string, entryKey: string) {
    const cleanName = name.trim().toLowerCase();
    if (!cleanName) return;
    if (cityId) {
      keyByNameAndCityId.set(`${cleanName}::${cityId}`, entryKey);
    }
    const list = keysByName.get(cleanName) ?? [];
    if (!list.includes(entryKey)) {
      list.push(entryKey);
      keysByName.set(cleanName, list);
    }
  }

  for (const client of clients) {
    const displayName = client.nome.trim();
    if (!displayName) continue;
    const resolvedCityId = resolveCityId(client.cidadeId, client.cidade, cities);
    const resolvedCityName = resolveCityName(
      resolvedCityId,
      client.cidade,
      cities
    );
    const entryKey = `id:${client.id}`;
    byKey.set(entryKey, {
      key: entryKey,
      id: client.id,
      name: displayName,
      phone: client.telefone || '',
      cidadeId: resolvedCityId,
      cidade: resolvedCityName,
      observacao: client.observacao || '',
      untaggedSalesCount: 0,
      latestSaleDateForCity: '',
      latestSaleCityId: '',
      latestSaleCity: '',
      totalSpent: 0,
      totalProfit: 0,
      salesCount: 0,
      openCredit: 0,
      overdueCredit: 0,
      lastPurchaseDate: '',
      itemsMap: new Map(),
      sales: [] as Sale[],
    });
    indexNameKey(displayName, resolvedCityId, entryKey);
  }

  const saleToClientKey = new Map<string, string>();

  for (const sale of sales) {
    const displayName = sale.clienteNome.trim() || 'Consumidor Final';
    const normName = displayName.toLowerCase();
    const saleCityId = resolveCityId(sale.cidadeId, sale.cidade, cities);
    const saleCityName = resolveCityName(saleCityId, sale.cidade, cities);

    let targetKey: string | undefined;
    if (sale.clienteId && sale.clienteId.trim()) {
      targetKey = `id:${sale.clienteId.trim()}`;
    } else if (saleCityId) {
      targetKey = keyByNameAndCityId.get(`${normName}::${saleCityId}`);
    }

    if (!targetKey) {
      const candidates = keysByName.get(normName) ?? [];
      if (candidates.length === 1) {
        const onlyCandidate = byKey.get(candidates[0]);
        if (
          onlyCandidate &&
          (!saleCityId || !onlyCandidate.cidadeId || onlyCandidate.cidadeId === saleCityId)
        ) {
          targetKey = candidates[0];
        }
      }
    }

    if (!targetKey) {
      targetKey = `legacy:${normName}::${saleCityId || 'none'}`;
    }

    saleToClientKey.set(sale.id, targetKey);

    const existing = byKey.get(targetKey) ?? {
      key: targetKey,
      id: sale.clienteId?.trim() || undefined,
      name: displayName,
      phone: sale.clienteTelefone || '',
      cidadeId: '',
      cidade: '',
      observacao: '',
      untaggedSalesCount: 0,
      latestSaleDateForCity: '',
      latestSaleCityId: '',
      latestSaleCity: '',
      totalSpent: 0,
      totalProfit: 0,
      salesCount: 0,
      openCredit: 0,
      overdueCredit: 0,
      lastPurchaseDate: sale.data,
      itemsMap: new Map(),
      sales: [] as Sale[],
    };

    if (!existing.phone && sale.clienteTelefone) {
      existing.phone = sale.clienteTelefone;
    }
    if (!existing.lastPurchaseDate || sale.data > existing.lastPurchaseDate) {
      existing.lastPurchaseDate = sale.data;
    }
    if (!saleCityId) {
      existing.untaggedSalesCount += 1;
    } else if (!existing.latestSaleDateForCity || sale.data >= existing.latestSaleDateForCity) {
      existing.latestSaleDateForCity = sale.data;
      existing.latestSaleCityId = saleCityId;
      existing.latestSaleCity = saleCityName;
    }

    existing.totalSpent = roundMoney(existing.totalSpent + sale.valorTotal);
    existing.totalProfit = roundMoney(existing.totalProfit + sale.lucroTotal);
    existing.salesCount += 1;
    existing.sales.push(sale);

    byKey.set(targetKey, existing);
    indexNameKey(displayName, saleCityId, targetKey);
  }

  for (const item of saleItems) {
    const clientKey = saleToClientKey.get(item.vendaId);
    if (!clientKey) continue;
    const entry = byKey.get(clientKey);
    if (!entry) continue;
    const itemKey = `${item.tipo}:${item.itemId}`;
    const prev = entry.itemsMap.get(itemKey) ?? {
      itemId: item.itemId,
      itemNome: item.itemNome,
      tipo: item.tipo,
      quantidade: 0,
      subtotal: 0,
    };
    prev.quantidade = roundMoney(prev.quantidade + item.quantidade);
    prev.subtotal = roundMoney(prev.subtotal + item.subtotal);
    entry.itemsMap.set(itemKey, prev);
  }

  for (const inst of installments) {
    let targetKey: string | undefined;
    if (inst.clienteId && inst.clienteId.trim()) {
      const idKey = `id:${inst.clienteId.trim()}`;
      if (byKey.has(idKey)) targetKey = idKey;
    }
    if (!targetKey) {
      targetKey = saleToClientKey.get(inst.vendaId);
    }
    if (!targetKey) {
      const normName = (inst.clienteNome.trim() || 'Consumidor Final').toLowerCase();
      const instCityId = resolveCityId(inst.cidadeId, inst.cidade, cities);
      targetKey =
        (instCityId ? keyByNameAndCityId.get(`${normName}::${instCityId}`) : undefined) ??
        keysByName.get(normName)?.[0];
    }

    const entry = targetKey ? byKey.get(targetKey) : undefined;
    if (!entry) continue;
    const pending = roundMoney(Math.max(0, inst.valorPrevisto - inst.valorPago));
    if (pending <= 0.01) continue;
    entry.openCredit = roundMoney(entry.openCredit + pending);
    if (computeInstallmentStatus(inst, todayISO) === 'Atrasado') {
      entry.overdueCredit = roundMoney(entry.overdueCredit + pending);
    }
  }

  return Array.from(byKey.values())
    .map((entry) => {
      const finalCityId = entry.cidadeId || entry.latestSaleCityId;
      const finalCityName =
        resolveCityName(finalCityId, entry.cidade || entry.latestSaleCity, cities) ||
        entry.cidade ||
        entry.latestSaleCity;
      return {
        key: entry.key,
        id: entry.id,
        name: entry.name,
        phone: entry.phone,
        cidadeId: finalCityId,
        cidade: finalCityName,
        observacao: entry.observacao,
        untaggedSalesCount: entry.untaggedSalesCount,
        totalSpent: entry.totalSpent,
        totalProfit: entry.totalProfit,
        salesCount: entry.salesCount,
        avgTicket:
          entry.salesCount > 0 ? roundMoney(entry.totalSpent / entry.salesCount) : 0,
        openCredit: entry.openCredit,
        overdueCredit: entry.overdueCredit,
        lastPurchaseDate: entry.lastPurchaseDate,
        topItems: Array.from(entry.itemsMap.values()).sort(
          (a, b) => b.quantidade - a.quantidade || b.subtotal - a.subtotal
        ),
        sales: entry.sales.slice().sort((a, b) => b.data.localeCompare(a.data)),
      };
    })
    .sort((a, b) => b.totalSpent - a.totalSpent || a.name.localeCompare(b.name));
}

export interface SupplierTopItem {
  produtoId: string;
  produtoNome: string;
  quantidade: number;
  subtotal: number;
  avgUnitCost: number;
}

export interface SupplierSummary {
  name: string;
  totalPurchased: number;
  purchaseCount: number;
  avgTicket: number;
  lastPurchaseDate: string;
  topItems: SupplierTopItem[];
  purchases: Purchase[];
}

export function computeSupplierSummaries(
  purchases: Purchase[],
  purchaseItems: PurchaseItem[]
): SupplierSummary[] {
  const bySupplier = new Map<
    string,
    {
      name: string;
      totalPurchased: number;
      purchaseCount: number;
      lastPurchaseDate: string;
      itemsMap: Map<string, { produtoId: string; produtoNome: string; quantidade: number; subtotal: number }>;
      purchases: Purchase[];
    }
  >();

  const purchaseToSupplier = new Map<string, string>();

  for (const purchase of purchases) {
    const displayName = purchase.fornecedor.trim() || 'Fornecedor avulso';
    const key = displayName.toLowerCase();
    purchaseToSupplier.set(purchase.id, key);

    const existing = bySupplier.get(key) ?? {
      name: displayName,
      totalPurchased: 0,
      purchaseCount: 0,
      lastPurchaseDate: purchase.data,
      itemsMap: new Map(),
      purchases: [] as Purchase[],
    };

    if (purchase.data > existing.lastPurchaseDate) {
      existing.lastPurchaseDate = purchase.data;
    }
    existing.totalPurchased = roundMoney(existing.totalPurchased + purchase.valorTotal);
    existing.purchaseCount += 1;
    existing.purchases.push(purchase);
    bySupplier.set(key, existing);
  }

  for (const item of purchaseItems) {
    const supKey = purchaseToSupplier.get(item.compraId);
    if (!supKey) continue;
    const entry = bySupplier.get(supKey);
    if (!entry) continue;
    const prev = entry.itemsMap.get(item.produtoId) ?? {
      produtoId: item.produtoId,
      produtoNome: item.produtoNome,
      quantidade: 0,
      subtotal: 0,
    };
    prev.quantidade = roundMoney(prev.quantidade + item.quantidade);
    prev.subtotal = roundMoney(prev.subtotal + item.subtotal);
    entry.itemsMap.set(item.produtoId, prev);
  }

  return Array.from(bySupplier.values())
    .map((entry) => ({
      name: entry.name,
      totalPurchased: entry.totalPurchased,
      purchaseCount: entry.purchaseCount,
      avgTicket:
        entry.purchaseCount > 0
          ? roundMoney(entry.totalPurchased / entry.purchaseCount)
          : 0,
      lastPurchaseDate: entry.lastPurchaseDate,
      topItems: Array.from(entry.itemsMap.values())
        .map((it) => ({
          ...it,
          avgUnitCost: it.quantidade > 0 ? roundMoney(it.subtotal / it.quantidade) : 0,
        }))
        .sort((a, b) => b.subtotal - a.subtotal),
      purchases: entry.purchases.slice().sort((a, b) => b.data.localeCompare(a.data)),
    }))
    .sort((a, b) => b.totalPurchased - a.totalPurchased);
}

export interface PeriodHighlights {
  salesCount: number;
  faturamento: number;
  lucro: number;
  avgTicket: number;
  overallMargin: number;
  bestSellingByQty: ProductProfitRow | null;
  highestProfit: ProductProfitRow | null;
  highestMargin: ProductProfitRow | null;
  worstProduct: ProductProfitRow | null;
  bestClient: { name: string; totalSpent: number; salesCount: number } | null;
}

export function computePeriodHighlights(
  sales: Sale[],
  saleItems: SaleItem[],
  periodStartISO: string | null
): PeriodHighlights {
  const filteredSales = periodStartISO
    ? sales.filter((s) => s.data >= periodStartISO)
    : sales;

  const faturamento = roundMoney(filteredSales.reduce((s, x) => s + x.valorTotal, 0));
  const lucro = roundMoney(filteredSales.reduce((s, x) => s + x.lucroTotal, 0));
  const salesCount = filteredSales.length;
  const avgTicket = salesCount > 0 ? roundMoney(faturamento / salesCount) : 0;
  const overallMargin = faturamento > 0 ? roundMoney((lucro / faturamento) * 100) : 0;

  const ranking = computeProductProfitRanking(saleItems, sales, periodStartISO);

  const bestSellingByQty =
    ranking.length > 0
      ? ranking.reduce((best, curr) =>
          curr.quantidadeVendida > best.quantidadeVendida ? curr : best
        )
      : null;

  const highestProfit = ranking[0] ?? null;

  const highestMargin =
    ranking.length > 0
      ? ranking.reduce((best, curr) =>
          curr.margemPercent > best.margemPercent ? curr : best
        )
      : null;

  const worstProduct =
    ranking.length > 0
      ? ranking.reduce((worst, curr) =>
          curr.lucroTotal < worst.lucroTotal ? curr : worst
        )
      : null;

  const clientTotals = new Map<
    string,
    { name: string; totalSpent: number; salesCount: number }
  >();
  for (const s of filteredSales) {
    const displayName = s.clienteNome.trim() || 'Consumidor Final';
    const key = displayName.toLowerCase();
    const prev = clientTotals.get(key) ?? {
      name: displayName,
      totalSpent: 0,
      salesCount: 0,
    };
    prev.totalSpent = roundMoney(prev.totalSpent + s.valorTotal);
    prev.salesCount += 1;
    clientTotals.set(key, prev);
  }
  const bestClient =
    Array.from(clientTotals.values()).sort((a, b) => b.totalSpent - a.totalSpent)[0] ??
    null;

  return {
    salesCount,
    faturamento,
    lucro,
    avgTicket,
    overallMargin,
    bestSellingByQty,
    highestProfit,
    highestMargin,
    worstProduct,
    bestClient,
  };
}

export function addDaysToISO(baseISO: string, days: number): string {
  const safeBase = baseISO && /^\d{4}-\d{2}-\d{2}$/.test(baseISO) ? baseISO : '';
  const d = safeBase ? new Date(`${safeBase}T12:00:00`) : new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export interface PresetInstallmentItem {
  numeroParcela: number;
  presetDays: number;
  dataPrevista: string;
  valorPrevisto: number;
}

/**
 * Gera uma data por parcela usando prazos predefinidos (30, 60, 90 dias, etc.).
 * Ex: R$ 200 em 2x com 30 dias -> 1ª em 30 dias (R$ 100) e 2ª em 60 dias (R$ 100).
 */
export function buildPresetInstallmentSchedule(
  baseDateISO: string,
  count: number,
  firstDueDays: number,
  remainingAmount: number
): PresetInstallmentItem[] {
  const safeCount = Math.max(1, Math.round(count));
  const safeRemaining = Math.max(0, roundMoney(remainingAmount));
  const effectiveFirst = firstDueDays === 0 && safeCount > 1 ? 30 : Math.max(0, firstDueDays);
  const each = roundMoney(safeRemaining / safeCount);

  const items: PresetInstallmentItem[] = [];
  for (let i = 0; i < safeCount; i++) {
    const days = effectiveFirst + i * 30;
    const val =
      i === safeCount - 1
        ? roundMoney(safeRemaining - each * (safeCount - 1))
        : each;
    items.push({
      numeroParcela: i + 1,
      presetDays: days,
      dataPrevista: addDaysToISO(baseDateISO, days),
      valorPrevisto: Math.max(0, val),
    });
  }
  return items;
}

export interface CityMetricsRow {
  cityId: string; // ID único da cidade ou '__untagged__'
  city: string; // Nome da cidade ou '' para Sem cidade
  label: string;
  color: CityColor;
  isUntagged: boolean;
  faturamento: number;
  lucro: number;
  margem: number;
  vendas: number;
  ticketMedio: number;
  aReceber: number;
  atrasado: number;
  sharePercent: number;
}

export function computeCityBreakdown(
  sales: Sale[],
  installments: CreditInstallment[],
  cities: CityConfig[],
  periodStartISO: string | null,
  todayISO: string
): CityMetricsRow[] {
  const filteredSales = periodStartISO
    ? sales.filter((s) => s.data >= periodStartISO)
    : sales;

  const saleById = new Map(sales.map((s) => [s.id, s]));

  const buckets = new Map<
    string,
    {
      cityId: string;
      city: string;
      label: string;
      color: CityColor;
      isUntagged: boolean;
      faturamento: number;
      lucro: number;
      vendas: number;
      aReceber: number;
      atrasado: number;
    }
  >();

  for (const cfg of cities) {
    if (!cfg.ativa) continue;
    if (!cfg.id) continue;
    buckets.set(cfg.id, {
      cityId: cfg.id,
      city: cfg.nome,
      label: cfg.nome,
      color: cfg.cor,
      isUntagged: false,
      faturamento: 0,
      lucro: 0,
      vendas: 0,
      aReceber: 0,
      atrasado: 0,
    });
  }

  function ensureBucket(resolvedId: string, rawCityName: string) {
    const key = resolvedId || '__untagged__';
    let bucket = buckets.get(key);
    if (!bucket) {
      const cfg = resolvedId ? findCityById(resolvedId, cities) : undefined;
      const cityName = cfg?.nome || rawCityName.trim();
      bucket = {
        cityId: key,
        city: cityName,
        label: cityName || 'Sem cidade',
        color: cfg?.cor ?? (cityName ? getCityColor(cityName, cities) : 'slate'),
        isUntagged: !resolvedId,
        faturamento: 0,
        lucro: 0,
        vendas: 0,
        aReceber: 0,
        atrasado: 0,
      };
      buckets.set(key, bucket);
    }
    return bucket;
  }

  let grandTotalRevenue = 0;
  for (const sale of filteredSales) {
    const cityId = resolveCityId(sale.cidadeId, sale.cidade, cities);
    const bucket = ensureBucket(cityId, sale.cidade);
    bucket.faturamento = roundMoney(bucket.faturamento + sale.valorTotal);
    bucket.lucro = roundMoney(bucket.lucro + sale.lucroTotal);
    bucket.vendas += 1;
    grandTotalRevenue = roundMoney(grandTotalRevenue + sale.valorTotal);
  }

  for (const inst of installments) {
    const pending = roundMoney(Math.max(0, inst.valorPrevisto - inst.valorPago));
    if (pending <= 0.01) continue;
    const cityId = resolveInstallmentCityId(inst, saleById, cities);
    const bucket = ensureBucket(cityId, inst.cidade);
    bucket.aReceber = roundMoney(bucket.aReceber + pending);
    if (computeInstallmentStatus(inst, todayISO) === 'Atrasado') {
      bucket.atrasado = roundMoney(bucket.atrasado + pending);
    }
  }

  return Array.from(buckets.values())
    .filter((b) => !b.isUntagged || b.vendas > 0 || b.aReceber > 0)
    .map((b) => ({
      cityId: b.cityId,
      city: b.city,
      label: b.label,
      color: b.color,
      isUntagged: b.isUntagged,
      faturamento: b.faturamento,
      lucro: b.lucro,
      margem: b.faturamento > 0 ? roundMoney((b.lucro / b.faturamento) * 100) : 0,
      vendas: b.vendas,
      ticketMedio: b.vendas > 0 ? roundMoney(b.faturamento / b.vendas) : 0,
      aReceber: b.aReceber,
      atrasado: b.atrasado,
      sharePercent:
        grandTotalRevenue > 0
          ? roundMoney((b.faturamento / grandTotalRevenue) * 100)
          : 0,
    }))
    .sort((a, b) => {
      if (a.isUntagged !== b.isUntagged) return a.isUntagged ? 1 : -1;
      return b.faturamento - a.faturamento || b.aReceber - a.aReceber;
    });
}

