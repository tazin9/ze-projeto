import type {
  AppSettings,
  AppSnapshot,
  Basket,
  BasketItem,
  CreditInstallment,
  EntryOrigin,
  InstallmentStatus,
  NewPurchaseInput,
  NewSaleInput,
  OcrExtractionResult,
  PaymentMethod,
  Product,
  Purchase,
  PurchaseItem,
  Sale,
  SaleItem,
  SalePaymentStatus,
} from '../types';
import {
  applyInstallmentPayment,
  applyPurchaseToProducts,
  applySaleToProducts,
  computeInstallmentStatus,
  roundMoney,
} from '../lib/calculations';
import { createId, getTodayISO } from '../lib/formatters';
import { createDemoSnapshot, simulateDemoOcrExtraction } from '../data/demoData';

const SETTINGS_KEY = 'cestagestao_settings_v1';
const DEMO_DATA_KEY = 'cestagestao_demo_data_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  mode: 'demo',
  companyName: 'CestaGestão',
  appsScriptUrl: '',
  pin: '',
  darkMode: false,
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadDemoSnapshot(): AppSnapshot {
  try {
    const raw = localStorage.getItem(DEMO_DATA_KEY);
    if (!raw) {
      const fresh = createDemoSnapshot();
      localStorage.setItem(DEMO_DATA_KEY, JSON.stringify(fresh));
      return fresh;
    }
    return JSON.parse(raw) as AppSnapshot;
  } catch {
    const fresh = createDemoSnapshot();
    localStorage.setItem(DEMO_DATA_KEY, JSON.stringify(fresh));
    return fresh;
  }
}

export function saveDemoSnapshot(snapshot: AppSnapshot): void {
  localStorage.setItem(DEMO_DATA_KEY, JSON.stringify(snapshot));
}

export function resetDemoSnapshot(): AppSnapshot {
  const fresh = createDemoSnapshot();
  saveDemoSnapshot(fresh);
  return fresh;
}

/* ============================================================================
 * Mappers entre contrato camelCase (App) e snake_case (Google Sheets / Code.gs)
 * ============================================================================ */

type RawRecord = Record<string, unknown>;

function str(val: unknown, fallback = ''): string {
  return val === null || val === undefined ? fallback : String(val);
}

function num(val: unknown, fallback = 0): number {
  const parsed = Number(val);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bool(val: unknown, fallback = true): boolean {
  if (typeof val === 'boolean') return val;
  if (val === '' || val === null || val === undefined) return fallback;
  return String(val).trim().toLowerCase() !== 'false' && String(val).trim() !== '0';
}

function normalizeOrigin(val: unknown): EntryOrigin {
  const raw = str(val).trim().toLowerCase();
  return raw === 'foto' || raw === 'foto_ia' ? 'foto' : 'manual';
}

function normalizePaymentMethod(val: unknown): PaymentMethod {
  const raw = str(val).trim().toLowerCase();
  if (raw === 'pix' || raw === 'cartao' || raw === 'fiado' || raw === 'dinheiro') {
    return raw;
  }
  return 'dinheiro';
}

function normalizeSalePaymentStatus(val: unknown): SalePaymentStatus {
  const raw = str(val).trim().toLowerCase();
  if (raw === 'pago' || raw === 'parcial' || raw === 'pendente') return raw;
  return 'pendente';
}

function normalizeInstallmentStatus(
  rawStatus: unknown,
  valorPrevisto: number,
  valorPago: number,
  dataPrevista: string,
  todayISO: string
): InstallmentStatus {
  const s = str(rawStatus).trim().toLowerCase();
  if (s === 'pago') return 'Pago';
  if (s === 'atrasado') return 'Atrasado';
  if (s === 'parcial') return 'Parcial';
  if (s === 'pendente') {
    return computeInstallmentStatus({ valorPrevisto, valorPago, dataPrevista }, todayISO);
  }
  return computeInstallmentStatus({ valorPrevisto, valorPago, dataPrevista }, todayISO);
}

export interface RemoteSnapshotRaw {
  products?: RawRecord[];
  baskets?: RawRecord[];
  basketItems?: RawRecord[];
  purchases?: RawRecord[];
  purchaseItems?: RawRecord[];
  sales?: RawRecord[];
  saleItems?: RawRecord[];
  installments?: RawRecord[];
}

export function mapRemoteSnapshotToApp(
  raw: RemoteSnapshotRaw,
  todayISO = getTodayISO()
): AppSnapshot {
  const products: Product[] = (raw.products ?? []).map((r) => ({
    id: str(r.id),
    nome: str(r.nome),
    categoria: str(r.categoria, 'Geral'),
    unidade: str(r.unidade, 'un'),
    estoqueAtual: num(r.estoque_atual ?? r.estoqueAtual),
    estoqueMinimo: num(r.estoque_minimo ?? r.estoqueMinimo),
    custoMedio: num(r.custo_medio ?? r.custoMedio),
    ultimoCusto: num(r.ultimo_custo ?? r.ultimoCusto),
    precoVenda: num(r.preco_venda ?? r.precoVenda),
    ativo: bool(r.ativo, true),
    atualizadoEm: str(r.atualizado_em ?? r.atualizadoEm),
  }));

  const baskets: Basket[] = (raw.baskets ?? []).map((r) => ({
    id: str(r.id),
    nome: str(r.nome),
    descricao: str(r.descricao),
    precoVenda: num(r.preco_venda ?? r.precoVenda),
    ativo: bool(r.ativo, true),
  }));

  const basketItems: BasketItem[] = (raw.basketItems ?? []).map((r) => ({
    cestaId: str(r.cesta_id ?? r.cestaId),
    produtoId: str(r.produto_id ?? r.produtoId),
    quantidade: num(r.quantidade),
  }));

  const purchases: Purchase[] = (raw.purchases ?? []).map((r) => ({
    id: str(r.id),
    data: str(r.data),
    fornecedor: str(r.fornecedor),
    valorTotal: num(r.valor_total ?? r.valorTotal),
    observacao: str(r.observacao),
    origem: normalizeOrigin(r.origem),
    fotoUrl: str(r.foto_url ?? r.fotoUrl) || undefined,
  }));

  const purchaseItems: PurchaseItem[] = (raw.purchaseItems ?? []).map((r) => ({
    id: str(r.id),
    compraId: str(r.compra_id ?? r.compraId),
    produtoId: str(r.produto_id ?? r.produtoId),
    produtoNome: str(r.produto_nome ?? r.produtoNome),
    quantidade: num(r.quantidade),
    custoUnitario: num(r.custo_unitario ?? r.custoUnitario),
    subtotal: num(r.subtotal),
  }));

  const sales: Sale[] = (raw.sales ?? []).map((r) => ({
    id: str(r.id),
    data: str(r.data),
    clienteNome: str(r.cliente_nome ?? r.clienteNome),
    clienteTelefone: str(r.cliente_telefone ?? r.clienteTelefone),
    formaPagamento: normalizePaymentMethod(r.forma_pagamento ?? r.formaPagamento),
    valorTotal: num(r.valor_total ?? r.valorTotal),
    valorPago: num(r.valor_pago ?? r.valorPago),
    custoTotal: num(r.custo_total ?? r.custoTotal),
    lucroTotal: num(r.lucro_total ?? r.lucroTotal),
    statusPagamento: normalizeSalePaymentStatus(r.status_pagamento ?? r.statusPagamento),
    observacao: str(r.observacao),
    origem: normalizeOrigin(r.origem),
    fotoUrl: str(r.foto_url ?? r.fotoUrl) || undefined,
  }));

  const saleItems: SaleItem[] = (raw.saleItems ?? []).map((r) => ({
    id: str(r.id),
    vendaId: str(r.venda_id ?? r.vendaId),
    tipo: str(r.tipo).trim().toLowerCase() === 'cesta' ? 'cesta' : 'produto',
    itemId: str(r.item_id ?? r.itemId),
    itemNome: str(r.item_nome ?? r.itemNome),
    quantidade: num(r.quantidade),
    precoUnitario: num(r.preco_unitario ?? r.precoUnitario),
    custoUnitarioSnapshot: num(r.custo_unitario_snapshot ?? r.custoUnitarioSnapshot),
    subtotal: num(r.subtotal),
    lucroItem: num(r.lucro_item ?? r.lucroItem),
  }));

  const installments: CreditInstallment[] = (raw.installments ?? []).map((r) => {
    const valorPrevisto = num(r.valor_previsto ?? r.valorPrevisto);
    const valorPago = num(r.valor_pago ?? r.valorPago);
    const dataPrevista = str(r.data_prevista ?? r.dataPrevista);
    return {
      id: str(r.id),
      vendaId: str(r.venda_id ?? r.vendaId),
      clienteNome: str(r.cliente_nome ?? r.clienteNome),
      clienteTelefone: str(r.cliente_telefone ?? r.clienteTelefone),
      numeroParcela: num(r.numero_parcela ?? r.numeroParcela, 1),
      dataPrevista,
      valorPrevisto,
      valorPago,
      dataPagamento: str(r.data_pagamento ?? r.dataPagamento),
      status: normalizeInstallmentStatus(
        r.status,
        valorPrevisto,
        valorPago,
        dataPrevista,
        todayISO
      ),
    };
  });

  return {
    products,
    baskets,
    basketItems,
    purchases,
    purchaseItems,
    sales,
    saleItems,
    installments,
  };
}

export function mapProductToRemote(product: Product): RawRecord {
  return {
    id: product.id,
    nome: product.nome,
    categoria: product.categoria,
    unidade: product.unidade,
    estoque_atual: product.estoqueAtual,
    estoque_minimo: product.estoqueMinimo,
    custo_medio: product.custoMedio,
    ultimo_custo: product.ultimoCusto,
    preco_venda: product.precoVenda,
    ativo: product.ativo,
    atualizado_em: product.atualizadoEm,
  };
}

export function mapBasketToRemote(basket: Basket, items: BasketItem[]): {
  basket: RawRecord;
  items: RawRecord[];
} {
  return {
    basket: {
      id: basket.id,
      nome: basket.nome,
      descricao: basket.descricao,
      preco_venda: basket.precoVenda,
      ativo: basket.ativo,
    },
    items: items.map((it) => ({
      cesta_id: it.cestaId,
      produto_id: it.produtoId,
      quantidade: it.quantidade,
    })),
  };
}

export function mapPurchaseToRemote(input: NewPurchaseInput): RawRecord {
  return {
    purchase: {
      data: input.data,
      fornecedor: input.fornecedor,
      observacao: input.observacao,
      origem: input.origem,
    },
    photoBase64: input.photoBase64,
    photoMimeType: input.photoMimeType,
    items: input.items.map((it) => ({
      produto_id: it.produtoId,
      produto_nome: it.produtoNome,
      quantidade: it.quantidade,
      custo_unitario: it.custoUnitario,
    })),
  };
}

export function mapSaleToRemote(input: NewSaleInput): RawRecord {
  return {
    sale: {
      data: input.data,
      cliente_nome: input.clienteNome,
      cliente_telefone: input.clienteTelefone,
      forma_pagamento: input.formaPagamento,
      valor_pago: input.formaPagamento === 'fiado' ? input.valorPagoInicial : undefined,
      observacao: input.observacao,
      origem: input.origem,
    },
    photoBase64: input.photoBase64,
    photoMimeType: input.photoMimeType,
    items: input.items.map((it) => ({
      tipo: it.tipo,
      item_id: it.itemId,
      item_nome: it.itemNome,
      quantidade: it.quantidade,
      preco_unitario: it.precoUnitario,
    })),
    installments: (input.parcelas ?? []).map((p, idx) => ({
      numero_parcela: idx + 1,
      data_prevista: p.dataPrevista,
      valor_previsto: p.valorPrevisto,
    })),
  };
}

interface AppsScriptResponse extends RawRecord {
  ok: boolean;
  error?: string;
  data?: RemoteSnapshotRaw;
  extracted?: OcrExtractionResult;
  companyName?: string;
  spreadsheetUrl?: string;
  driveFolderUrl?: string;
}

async function postToAppsScript(
  settings: AppSettings,
  action: string,
  body: RawRecord = {}
): Promise<AppsScriptResponse> {
  if (!settings.appsScriptUrl.trim()) {
    throw new Error('URL do Google Apps Script não configurada.');
  }

  // Envia como text/plain para evitar preflight CORS (OPTIONS) no Google Apps Script
  const response = await fetch(settings.appsScriptUrl.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action,
      pin: settings.pin,
      ...body,
    }),
  });

  if (!response.ok) {
    throw new Error(`Erro de conexão (${response.status}).`);
  }

  const json = (await response.json()) as AppsScriptResponse;
  if (!json.ok) {
    throw new Error(json.error || 'Erro retornado pelo Google Apps Script.');
  }
  return json;
}

export async function pingAppsScript(settings: AppSettings): Promise<{
  companyName?: string;
  spreadsheetUrl?: string;
  driveFolderUrl?: string;
}> {
  const res = await postToAppsScript(settings, 'ping');
  return {
    companyName: res.companyName,
    spreadsheetUrl: res.spreadsheetUrl,
    driveFolderUrl: res.driveFolderUrl,
  };
}

export async function fetchSnapshot(settings: AppSettings): Promise<AppSnapshot> {
  if (settings.mode === 'demo') {
    return loadDemoSnapshot();
  }
  const res = await postToAppsScript(settings, 'syncAll');
  return mapRemoteSnapshotToApp(res.data ?? {});
}

export async function persistProduct(
  settings: AppSettings,
  current: AppSnapshot,
  product: Product
): Promise<AppSnapshot> {
  if (settings.mode === 'demo') {
    const exists = current.products.some((p) => p.id === product.id);
    const products = exists
      ? current.products.map((p) => (p.id === product.id ? product : p))
      : [...current.products, product];
    const next = { ...current, products };
    saveDemoSnapshot(next);
    return next;
  }
  const res = await postToAppsScript(settings, 'saveProduct', {
    product: mapProductToRemote(product),
  });
  return mapRemoteSnapshotToApp(res.data ?? {});
}

export async function persistBasket(
  settings: AppSettings,
  current: AppSnapshot,
  basket: Basket,
  items: BasketItem[]
): Promise<AppSnapshot> {
  if (settings.mode === 'demo') {
    const exists = current.baskets.some((b) => b.id === basket.id);
    const baskets = exists
      ? current.baskets.map((b) => (b.id === basket.id ? basket : b))
      : [...current.baskets, basket];
    const basketItems = [
      ...current.basketItems.filter((bi) => bi.cestaId !== basket.id),
      ...items,
    ];
    const next = { ...current, baskets, basketItems };
    saveDemoSnapshot(next);
    return next;
  }
  const res = await postToAppsScript(
    settings,
    'saveBasket',
    mapBasketToRemote(basket, items)
  );
  return mapRemoteSnapshotToApp(res.data ?? {});
}

export async function persistPurchase(
  settings: AppSettings,
  current: AppSnapshot,
  input: NewPurchaseInput
): Promise<AppSnapshot> {
  if (settings.mode === 'demo') {
    const compraId = createId('comp');
    const newItems = input.items.map((item) => ({
      id: createId('ci'),
      compraId,
      produtoId: item.produtoId,
      produtoNome: item.produtoNome,
      quantidade: item.quantidade,
      custoUnitario: roundMoney(item.custoUnitario),
      subtotal: roundMoney(item.quantidade * item.custoUnitario),
    }));
    const valorTotal = roundMoney(newItems.reduce((s, i) => s + i.subtotal, 0));

    const updatedProducts = applyPurchaseToProducts(
      current.products,
      input.items,
      input.data
    );

    const next: AppSnapshot = {
      ...current,
      products: updatedProducts,
      purchases: [
        {
          id: compraId,
          data: input.data,
          fornecedor: input.fornecedor || 'Fornecedor avulso',
          valorTotal,
          observacao: input.observacao,
          origem: input.origem,
        },
        ...current.purchases,
      ],
      purchaseItems: [...newItems, ...current.purchaseItems],
    };
    saveDemoSnapshot(next);
    return next;
  }

  const res = await postToAppsScript(
    settings,
    'recordPurchase',
    mapPurchaseToRemote(input)
  );
  return mapRemoteSnapshotToApp(res.data ?? {});
}

export async function persistSale(
  settings: AppSettings,
  current: AppSnapshot,
  input: NewSaleInput
): Promise<AppSnapshot> {
  if (settings.mode === 'demo') {
    const vendaId = createId('vnd');
    const applied = applySaleToProducts(
      current.products,
      input.items,
      current.basketItems,
      input.data
    );
    const valorTotal = roundMoney(
      applied.computedItems.reduce((s, i) => s + i.subtotal, 0)
    );

    const isFiado = input.formaPagamento === 'fiado';
    const valorPago = isFiado
      ? roundMoney(Math.min(valorTotal, input.valorPagoInicial))
      : valorTotal;
    let statusPagamento: SalePaymentStatus = 'pago';
    if (isFiado) {
      if (valorPago <= 0) statusPagamento = 'pendente';
      else if (valorPago + 0.01 < valorTotal) statusPagamento = 'parcial';
    }

    const newSaleItems = applied.computedItems.map((ci) => ({
      id: createId('vi'),
      vendaId,
      ...ci,
    }));

    const today = getTodayISO();
    const newInstallments = isFiado
      ? (input.parcelas && input.parcelas.length > 0
          ? input.parcelas
          : [
              {
                dataPrevista: input.data,
                valorPrevisto: roundMoney(valorTotal - valorPago),
              },
            ]
        ).map((p, idx) => ({
          id: createId('fp'),
          vendaId,
          clienteNome: input.clienteNome || 'Cliente sem nome',
          clienteTelefone: input.clienteTelefone,
          numeroParcela: idx + 1,
          dataPrevista: p.dataPrevista,
          valorPrevisto: roundMoney(p.valorPrevisto),
          valorPago: 0,
          dataPagamento: '',
          status: (p.dataPrevista < today ? 'Atrasado' : 'Pendente') as
            | 'Atrasado'
            | 'Pendente',
        }))
      : [];

    const next: AppSnapshot = {
      ...current,
      products: applied.updatedProducts,
      sales: [
        {
          id: vendaId,
          data: input.data,
          clienteNome: input.clienteNome || 'Consumidor Final',
          clienteTelefone: input.clienteTelefone,
          formaPagamento: input.formaPagamento,
          valorTotal,
          valorPago,
          custoTotal: applied.custoTotal,
          lucroTotal: applied.lucroTotal,
          statusPagamento,
          observacao: input.observacao,
          origem: input.origem,
        },
        ...current.sales,
      ],
      saleItems: [...newSaleItems, ...current.saleItems],
      installments: [...newInstallments, ...current.installments],
    };
    saveDemoSnapshot(next);
    return next;
  }

  const res = await postToAppsScript(settings, 'recordSale', mapSaleToRemote(input));
  return mapRemoteSnapshotToApp(res.data ?? {});
}

export async function persistInstallmentPayment(
  settings: AppSettings,
  current: AppSnapshot,
  installmentId: string,
  amountPaidNow: number,
  paymentDateISO: string
): Promise<AppSnapshot> {
  if (settings.mode === 'demo') {
    const today = getTodayISO();
    let targetVendaId = '';
    const updatedInstallments = current.installments.map((inst) => {
      if (inst.id !== installmentId) return inst;
      targetVendaId = inst.vendaId;
      return applyInstallmentPayment(inst, amountPaidNow, paymentDateISO, today);
    });

    const updatedSales = current.sales.map((sale) => {
      if (sale.id !== targetVendaId) return sale;
      const saleInsts = updatedInstallments.filter((i) => i.vendaId === sale.id);
      const pending = roundMoney(
        saleInsts.reduce((sum, i) => sum + Math.max(0, i.valorPrevisto - i.valorPago), 0)
      );
      const valorPago = roundMoney(Math.max(0, sale.valorTotal - pending));
      const statusPagamento: SalePaymentStatus =
        pending <= 0.01 ? 'pago' : valorPago > 0 ? 'parcial' : 'pendente';
      return { ...sale, valorPago, statusPagamento };
    });

    const next: AppSnapshot = {
      ...current,
      installments: updatedInstallments,
      sales: updatedSales,
    };
    saveDemoSnapshot(next);
    return next;
  }

  const res = await postToAppsScript(settings, 'payInstallment', {
    installmentId,
    amount: amountPaidNow,
    dataPagamento: paymentDateISO,
  });
  return mapRemoteSnapshotToApp(res.data ?? {});
}

export async function runImageExtraction(
  settings: AppSettings,
  current: AppSnapshot,
  mode: 'venda' | 'compra',
  base64: string,
  mimeType: string
): Promise<OcrExtractionResult> {
  if (settings.mode === 'demo') {
    await new Promise((r) => setTimeout(r, 700));
    return simulateDemoOcrExtraction(mode, current.products, current.baskets);
  }

  const res = await postToAppsScript(settings, 'extractFromImage', {
    modeHint: mode,
    imageBase64: base64,
    mimeType,
  });

  if (!res.extracted) {
    throw new Error('Resposta inválida da leitura por imagem.');
  }

  return {
    ...res.extracted,
    items: (res.extracted.items ?? []).map((item) => ({
      ...item,
      matchedId: item.matchedId ?? '',
    })),
  };
}
