import type {
  AppSettings,
  AppSnapshot,
  Basket,
  BasketItem,
  CityColor,
  CityConfig,
  ClientRecord,
  ClientSyncHistoryMode,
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
  applyInstallmentDeltaToSalePaid,
  applySaleToProducts,
  computeInstallmentStatus,
  resolveSalePaymentStatus,
  roundMoney,
  validateInstallmentPlan,
} from '../lib/calculations';
import {
  AVAILABLE_CITY_COLORS,
  DEFAULT_CITIES,
  resolveCityId,
  resolveCityName,
  sameCity,
} from '../lib/cities';
import { createId, getTodayISO } from '../lib/formatters';
import { createDemoSnapshot, simulateDemoOcrExtraction } from '../data/demoData';

const SETTINGS_KEY = 'cestagestao_settings_v1';
const DEMO_DATA_KEY = 'cestagestao_demo_data_v3';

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
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }
}

export function loadDemoSnapshot(): AppSnapshot {
  try {
    const raw = localStorage.getItem(DEMO_DATA_KEY);
    if (!raw) {
      const fresh = createDemoSnapshot();
      localStorage.setItem(DEMO_DATA_KEY, JSON.stringify(fresh));
      return fresh;
    }
    const parsed = JSON.parse(raw) as Partial<AppSnapshot>;
    const fallback = createDemoSnapshot();
    return {
      ...fallback,
      ...parsed,
      cities:
        Array.isArray(parsed.cities) && parsed.cities.length > 0
          ? parsed.cities
          : fallback.cities,
      clients: Array.isArray(parsed.clients) ? parsed.clients : fallback.clients,
    };
  } catch {
    const fresh = createDemoSnapshot();
    localStorage.setItem(DEMO_DATA_KEY, JSON.stringify(fresh));
    return fresh;
  }
}

export function saveDemoSnapshot(snapshot: AppSnapshot): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(DEMO_DATA_KEY, JSON.stringify(snapshot));
  }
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

function normalizeCityColor(val: unknown): CityColor {
  const raw = str(val).trim().toLowerCase() as CityColor;
  return AVAILABLE_CITY_COLORS.includes(raw) ? raw : 'slate';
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
  clients?: RawRecord[];
  cities?: RawRecord[];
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

  const rawCities = (raw.cities ?? []).map((r) => ({
    id: str(r.id),
    nome: str(r.nome).trim(),
    cor: normalizeCityColor(r.cor),
    ativa: bool(r.ativa, true),
  })).filter((c) => c.nome !== '');

  const cities: CityConfig[] =
    rawCities.length > 0 ? rawCities : DEFAULT_CITIES.map((c) => ({ ...c }));

  const sales: Sale[] = (raw.sales ?? []).map((r) => {
    const rawCity = str(r.cidade).trim();
    const rawCityId = str(r.cidade_id ?? r.cidadeId).trim();
    const cidadeId = resolveCityId(rawCityId, rawCity, cities);
    const cidade = resolveCityName(cidadeId, rawCity, cities);
    return {
      id: str(r.id),
      data: str(r.data),
      clienteId: str(r.cliente_id ?? r.clienteId).trim() || undefined,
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
      cidadeId: cidadeId || undefined,
      cidade,
    };
  });

  const saleById = new Map(sales.map((s) => [s.id, s]));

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
    const vendaId = str(r.venda_id ?? r.vendaId);
    const parentSale = saleById.get(vendaId);
    const valorPrevisto = num(r.valor_previsto ?? r.valorPrevisto);
    const valorPago = num(r.valor_pago ?? r.valorPago);
    const dataPrevista = str(r.data_prevista ?? r.dataPrevista);
    const rawCity = str(r.cidade).trim() || parentSale?.cidade || '';
    const rawCityId = str(r.cidade_id ?? r.cidadeId).trim() || parentSale?.cidadeId || '';
    const cidadeId = resolveCityId(rawCityId, rawCity, cities);
    const cidade = resolveCityName(cidadeId, rawCity, cities);
    const clienteId = str(r.cliente_id ?? r.clienteId).trim() || parentSale?.clienteId || undefined;
    return {
      id: str(r.id),
      vendaId,
      clienteId,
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
      cidadeId: cidadeId || undefined,
      cidade,
    };
  });

  const clients: ClientRecord[] = (raw.clients ?? []).map((r) => {
    const rawCity = str(r.cidade).trim();
    const rawCityId = str(r.cidade_id ?? r.cidadeId).trim();
    const cidadeId = resolveCityId(rawCityId, rawCity, cities);
    const cidade = resolveCityName(cidadeId, rawCity, cities);
    return {
      id: str(r.id),
      nome: str(r.nome).trim(),
      telefone: str(r.telefone).trim(),
      cidadeId,
      cidade,
      observacao: str(r.observacao).trim(),
      atualizadoEm: str(r.atualizado_em ?? r.atualizadoEm),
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
    clients,
    cities,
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
      id: input.id || undefined,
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
      id: input.id || undefined,
      data: input.data,
      cliente_id: input.clienteId || '',
      cliente_nome: input.clienteNome,
      cliente_telefone: input.clienteTelefone,
      cidade_id: input.cidadeId || '',
      cidade: input.cidade,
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
  /** true quando o Apps Script reconheceu um reenvio de venda/compra já gravada. */
  duplicate?: boolean;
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

export const DUPLICATE_ENTRY_MESSAGE =
  'Este lançamento já tinha sido registrado. Nada foi gravado de novo.';

export interface PersistEntryOptions {
  /** Chamado quando o lançamento (mesmo id) já existia e nada foi gravado de novo. */
  onDuplicate?: () => void;
}

export async function persistPurchase(
  settings: AppSettings,
  current: AppSnapshot,
  input: NewPurchaseInput,
  options: PersistEntryOptions = {}
): Promise<AppSnapshot> {
  if (settings.mode === 'demo') {
    const compraId = input.id?.trim() || createId('comp');
    // Idempotência: reenvio do mesmo lançamento não grava nem movimenta estoque de novo
    if (current.purchases.some((p) => p.id === compraId)) {
      options.onDuplicate?.();
      return current;
    }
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
  if (res.duplicate) options.onDuplicate?.();
  return mapRemoteSnapshotToApp(res.data ?? {});
}

export async function persistSale(
  settings: AppSettings,
  current: AppSnapshot,
  input: NewSaleInput,
  options: PersistEntryOptions = {}
): Promise<AppSnapshot> {
  if (settings.mode === 'demo') {
    const vendaId = input.id?.trim() || createId('vnd');
    // Idempotência: reenvio da mesma venda não grava nem baixa estoque de novo
    if (current.sales.some((s) => s.id === vendaId)) {
      options.onDuplicate?.();
      return current;
    }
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
    if (isFiado && input.valorPagoInicial < 0) {
      throw new Error('O valor pago (entrada) não pode ser negativo.');
    }
    const valorPago = isFiado
      ? roundMoney(Math.min(valorTotal, input.valorPagoInicial))
      : valorTotal;
    // Mesma regra do Code.gs: parcelas precisam fechar com o saldo (total − entrada).
    const installmentsError = validateInstallmentPlan(valorTotal, valorPago, input.parcelas ?? []);
    if (installmentsError) {
      throw new Error(installmentsError);
    }
    const statusPagamento: SalePaymentStatus = resolveSalePaymentStatus(valorTotal, valorPago);
    const saldoAReceber = roundMoney(Math.max(0, valorTotal - valorPago));

    const newSaleItems = applied.computedItems.map((ci) => ({
      id: createId('vi'),
      vendaId,
      ...ci,
    }));

    const today = getTodayISO();
    const saleCityId = resolveCityId(input.cidadeId, input.cidade, current.cities);
    const saleCity = resolveCityName(saleCityId, input.cidade, current.cities);
    const clienteNome = input.clienteNome.trim() || 'Consumidor Final';
    const clienteTelefone = input.clienteTelefone.trim();

    let nextClients = current.clients;
    let resolvedClientId = input.clienteId?.trim() || '';
    const normalizedName = clienteNome.toLowerCase();

    if (
      normalizedName &&
      normalizedName !== 'consumidor final' &&
      normalizedName !== 'cliente avulso'
    ) {
      let existingIdx = resolvedClientId
        ? current.clients.findIndex((c) => c.id === resolvedClientId)
        : -1;
      if (existingIdx < 0) {
        existingIdx = current.clients.findIndex(
          (c) =>
            c.nome.trim().toLowerCase() === normalizedName &&
            (c.cidadeId === saleCityId || !c.cidadeId)
        );
      }
      if (existingIdx < 0) {
        resolvedClientId = resolvedClientId || createId('cli');
        nextClients = [
          ...current.clients,
          {
            id: resolvedClientId,
            nome: clienteNome,
            telefone: clienteTelefone,
            cidadeId: saleCityId,
            cidade: saleCity,
            observacao: '',
            atualizadoEm: today,
          },
        ];
      } else {
        resolvedClientId = current.clients[existingIdx].id;
        nextClients = current.clients.map((c, idx) => {
          if (idx !== existingIdx) return c;
          const nextCityId = c.cidadeId || saleCityId;
          const nextCityName = resolveCityName(nextCityId, c.cidade || saleCity, current.cities);
          return {
            ...c,
            telefone: c.telefone || clienteTelefone,
            cidadeId: nextCityId,
            cidade: nextCityName,
            atualizadoEm: today,
          };
        });
      }
    }

    const newInstallments = isFiado
      ? (input.parcelas && input.parcelas.length > 0
          ? input.parcelas
          : saldoAReceber > 0.009
          ? [
              {
                dataPrevista: input.data,
                valorPrevisto: saldoAReceber,
              },
            ]
          : []
        ).map((p, idx) => ({
          id: createId('fp'),
          vendaId,
          clienteId: resolvedClientId || undefined,
          clienteNome: clienteNome || 'Cliente sem nome',
          clienteTelefone,
          numeroParcela: idx + 1,
          dataPrevista: p.dataPrevista,
          valorPrevisto: roundMoney(p.valorPrevisto),
          valorPago: 0,
          dataPagamento: '',
          status: (p.dataPrevista < today ? 'Atrasado' : 'Pendente') as
            | 'Atrasado'
            | 'Pendente',
          cidadeId: saleCityId || undefined,
          cidade: saleCity,
        }))
      : [];

    const next: AppSnapshot = {
      ...current,
      products: applied.updatedProducts,
      sales: [
        {
          id: vendaId,
          data: input.data,
          clienteId: resolvedClientId || undefined,
          clienteNome,
          clienteTelefone,
          formaPagamento: input.formaPagamento,
          valorTotal,
          valorPago,
          custoTotal: applied.custoTotal,
          lucroTotal: applied.lucroTotal,
          statusPagamento,
          observacao: input.observacao,
          origem: input.origem,
          cidadeId: saleCityId || undefined,
          cidade: saleCity,
        },
        ...current.sales,
      ],
      saleItems: [...newSaleItems, ...current.saleItems],
      installments: [...newInstallments, ...current.installments],
      clients: nextClients,
    };
    saveDemoSnapshot(next);
    return next;
  }

  const res = await postToAppsScript(settings, 'recordSale', mapSaleToRemote(input));
  if (res.duplicate) options.onDuplicate?.();
  return mapRemoteSnapshotToApp(res.data ?? {});
}

export async function persistClient(
  settings: AppSettings,
  current: AppSnapshot,
  client: ClientRecord,
  syncHistoryMode: ClientSyncHistoryMode = 'none',
  previousName?: string
): Promise<AppSnapshot> {
  const cleanName = client.nome.trim();
  if (!cleanName) {
    throw new Error('Nome do cliente é obrigatório.');
  }
  const cleanCityId = resolveCityId(client.cidadeId, client.cidade, current.cities);
  const cleanCity = resolveCityName(cleanCityId, client.cidade, current.cities);
  const cleanPhone = client.telefone.trim();
  const cleanObs = client.observacao.trim();
  const today = getTodayISO();

  if (settings.mode === 'demo') {
    const duplicate = current.clients.find(
      (c) =>
        c.id !== client.id &&
        c.nome.trim().toLowerCase() === cleanName.toLowerCase() &&
        resolveCityId(c.cidadeId, c.cidade, current.cities) === cleanCityId
    );
    if (duplicate) {
      throw new Error(
        cleanCity
          ? `Já existe um cliente chamado "${cleanName}" em ${cleanCity}.`
          : `Já existe um cliente chamado "${cleanName}".`
      );
    }

    const matchKey = (previousName?.trim() || cleanName).toLowerCase();
    let existingIdx = client.id
      ? current.clients.findIndex((c) => c.id === client.id)
      : -1;
    if (existingIdx < 0) {
      existingIdx = current.clients.findIndex(
        (c) =>
          c.nome.trim().toLowerCase() === matchKey &&
          resolveCityId(c.cidadeId, c.cidade, current.cities) === cleanCityId
      );
    }

    const savedClient: ClientRecord = {
      id: client.id || (existingIdx >= 0 ? current.clients[existingIdx].id : createId('cli')),
      nome: cleanName,
      telefone: cleanPhone,
      cidadeId: cleanCityId,
      cidade: cleanCity,
      observacao: cleanObs,
      atualizadoEm: today,
    };

    const nextClients =
      existingIdx >= 0
        ? current.clients.map((c, idx) => (idx === existingIdx ? savedClient : c))
        : [...current.clients, savedClient];

    const targetKeys = new Set([cleanName.toLowerCase()]);
    if (previousName?.trim()) targetKeys.add(previousName.trim().toLowerCase());

    const matchesSale = (s: { clienteId?: string; clienteNome: string }) =>
      s.clienteId
        ? s.clienteId === savedClient.id
        : targetKeys.has(s.clienteNome.trim().toLowerCase());

    let nextSales = current.sales;
    let nextInstallments = current.installments;

    if (syncHistoryMode === 'missing_only' || syncHistoryMode === 'all') {
      nextSales = current.sales.map((s) => {
        if (!matchesSale(s)) return s;
        if (syncHistoryMode === 'all') {
          return {
            ...s,
            clienteId: savedClient.id,
            clienteNome: cleanName,
            clienteTelefone: cleanPhone || s.clienteTelefone,
            cidadeId: cleanCityId || undefined,
            cidade: cleanCity,
          };
        }
        if (!resolveCityId(s.cidadeId, s.cidade, current.cities) && cleanCityId) {
          return {
            ...s,
            clienteId: s.clienteId || savedClient.id,
            cidadeId: cleanCityId,
            cidade: cleanCity,
          };
        }
        return s;
      });

      nextInstallments = current.installments.map((inst) => {
        if (!matchesSale(inst)) return inst;
        if (syncHistoryMode === 'all') {
          return {
            ...inst,
            clienteId: savedClient.id,
            clienteNome: cleanName,
            clienteTelefone: cleanPhone || inst.clienteTelefone,
            cidadeId: cleanCityId || undefined,
            cidade: cleanCity,
          };
        }
        if (!resolveCityId(inst.cidadeId, inst.cidade, current.cities) && cleanCityId) {
          return {
            ...inst,
            clienteId: inst.clienteId || savedClient.id,
            cidadeId: cleanCityId,
            cidade: cleanCity,
          };
        }
        return inst;
      });
    }

    const next: AppSnapshot = {
      ...current,
      clients: nextClients,
      sales: nextSales,
      installments: nextInstallments,
    };
    saveDemoSnapshot(next);
    return next;
  }

  const res = await postToAppsScript(settings, 'saveClient', {
    client: {
      id: client.id,
      nome: cleanName,
      telefone: cleanPhone,
      cidade_id: cleanCityId,
      cidade: cleanCity,
      observacao: cleanObs,
    },
    syncHistoryMode,
    previousName: previousName?.trim() || '',
  });
  return mapRemoteSnapshotToApp(res.data ?? {});
}

export async function persistCities(
  settings: AppSettings,
  current: AppSnapshot,
  cities: CityConfig[]
): Promise<AppSnapshot> {
  const seen = new Set<string>();
  const sanitized = cities
    .map((c) => ({
      ...c,
      id: c.id || createId('cid'),
      nome: c.nome.trim(),
    }))
    .filter((c) => {
      if (!c.nome) return false;
      const exists = Array.from(seen).some((n) => sameCity(n, c.nome));
      if (exists) return false;
      seen.add(c.nome);
      return true;
    });

  if (settings.mode === 'demo') {
    const next: AppSnapshot = {
      ...current,
      cities: sanitized,
    };
    saveDemoSnapshot(next);
    return next;
  }

  const res = await postToAppsScript(settings, 'saveCities', {
    cities: sanitized,
  });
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
    let installmentPaidBefore = 0;
    let installmentPaidAfter = 0;
    const updatedInstallments = current.installments.map((inst) => {
      if (inst.id !== installmentId) return inst;
      targetVendaId = inst.vendaId;
      const paid = applyInstallmentPayment(inst, amountPaidNow, paymentDateISO, today);
      installmentPaidBefore = inst.valorPago;
      installmentPaidAfter = paid.valorPago;
      return paid;
    });

    // Mesma regra do Code.gs: soma só a diferença paga nesta parcela ao valor pago da venda.
    const updatedSales = current.sales.map((sale) => {
      if (sale.id !== targetVendaId) return sale;
      const valorPago = applyInstallmentDeltaToSalePaid(
        sale.valorTotal,
        sale.valorPago,
        installmentPaidBefore,
        installmentPaidAfter
      );
      return { ...sale, valorPago, statusPagamento: resolveSalePaymentStatus(sale.valorTotal, valorPago) };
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
