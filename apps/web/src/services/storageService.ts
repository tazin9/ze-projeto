import type {
  AppSettings,
  AppSnapshot,
  Basket,
  BasketItem,
  NewPurchaseInput,
  NewSaleInput,
  OcrExtractionResult,
  Product,
} from '../types';
import {
  applyInstallmentPayment,
  applyPurchaseToProducts,
  applySaleToProducts,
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

async function postToAppsScript<T>(
  settings: AppSettings,
  action: string,
  payload: Record<string, unknown> = {}
): Promise<T> {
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
      payload,
    }),
  });

  if (!response.ok) {
    throw new Error(`Erro de conexão (${response.status}).`);
  }

  const json = (await response.json()) as { ok: boolean; error?: string; data?: T };
  if (!json.ok) {
    throw new Error(json.error || 'Erro retornado pelo Google Apps Script.');
  }
  return json.data as T;
}

export async function pingAppsScript(settings: AppSettings): Promise<{
  companyName?: string;
  spreadsheetUrl?: string;
  driveFolderUrl?: string;
}> {
  return postToAppsScript(settings, 'ping');
}

export async function fetchSnapshot(settings: AppSettings): Promise<AppSnapshot> {
  if (settings.mode === 'demo') {
    return loadDemoSnapshot();
  }
  return postToAppsScript<AppSnapshot>(settings, 'syncAll');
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
  return postToAppsScript<AppSnapshot>(settings, 'saveProduct', { product });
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
  return postToAppsScript<AppSnapshot>(settings, 'saveBasket', { basket, items });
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

  return postToAppsScript<AppSnapshot>(settings, 'recordPurchase', {
    purchase: input,
  });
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
    const valorPago = isFiado ? roundMoney(Math.min(valorTotal, input.valorPagoInicial)) : valorTotal;
    let statusPagamento: 'pago' | 'parcial' | 'pendente' = 'pago';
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
          : [{ dataPrevista: input.data, valorPrevisto: roundMoney(valorTotal - valorPago) }]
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
          status: (p.dataPrevista < today ? 'Atrasado' : 'Pendente') as 'Atrasado' | 'Pendente',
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

  return postToAppsScript<AppSnapshot>(settings, 'recordSale', {
    sale: input,
  });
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
      const statusPagamento: 'pago' | 'parcial' | 'pendente' =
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

  return postToAppsScript<AppSnapshot>(settings, 'payInstallment', {
    installmentId,
    amountPaidNow,
    paymentDateISO,
  });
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

  return postToAppsScript<OcrExtractionResult>(settings, 'extractFromImage', {
    mode,
    base64,
    mimeType,
    catalog: {
      products: current.products
        .filter((p) => p.ativo)
        .map((p) => ({ id: p.id, nome: p.nome, unidade: p.unidade, precoVenda: p.precoVenda })),
      baskets: current.baskets
        .filter((b) => b.ativo)
        .map((b) => ({ id: b.id, nome: b.nome, precoVenda: b.precoVenda })),
    },
  });
}
