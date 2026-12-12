import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppsScriptHarness, TEST_PIN } from './appsScriptHarness';
import {
  DEFAULT_SETTINGS,
  mapPurchaseToRemote,
  mapSaleToRemote,
  persistPurchase,
  persistSale,
} from '../services/storageService';
import { DEFAULT_CITIES } from '../lib/cities';
import type { AppSettings, AppSnapshot, NewPurchaseInput, NewSaleInput } from '../types';

const PHOTO_BASE64 = 'aGVsbG8='; // "hello"

const baseProducts = [
  {
    id: 'prod_arroz',
    nome: 'Arroz 5kg',
    categoria: 'Grãos',
    unidade: 'un',
    estoque_atual: 10,
    estoque_minimo: 2,
    custo_medio: 20,
    ultimo_custo: 20,
    preco_venda: 30,
    ativo: true,
    atualizado_em: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'prod_feijao',
    nome: 'Feijão 1kg',
    categoria: 'Grãos',
    unidade: 'un',
    estoque_atual: 20,
    estoque_minimo: 2,
    custo_medio: 8,
    ultimo_custo: 8,
    preco_venda: 12,
    ativo: true,
    atualizado_em: '2026-01-01T00:00:00.000Z',
  },
];

const baseBaskets = [{ id: 'cesta_p', nome: 'Cesta P', descricao: '', preco_venda: 80, ativo: true }];
const baseBasketItems = [
  { cesta_id: 'cesta_p', produto_id: 'prod_arroz', quantidade: 1 },
  { cesta_id: 'cesta_p', produto_id: 'prod_feijao', quantidade: 2 },
];

function newHarness() {
  return createAppsScriptHarness({
    sheets: { Produtos: baseProducts, Cestas: baseBaskets, CestaItens: baseBasketItems },
  });
}

function stock(h: ReturnType<typeof newHarness>, id: string) {
  return h.readSheet('Produtos').find((p) => p.id === id)?.estoque_atual;
}

describe('Idempotência no Code.gs', () => {
  const salePayload = {
    sale: {
      id: 'vnd_abc123',
      data: '2026-01-15',
      cliente_nome: 'Maria',
      forma_pagamento: 'fiado',
      valor_pago: 10,
    },
    photoBase64: PHOTO_BASE64,
    photoMimeType: 'image/jpeg',
    items: [
      { tipo: 'produto', item_id: 'prod_arroz', quantidade: 2, preco_unitario: 30 },
      { tipo: 'cesta', item_id: 'cesta_p', quantidade: 1, preco_unitario: 80 },
    ],
    installments: [
      { numero_parcela: 1, data_prevista: '2026-02-15', valor_previsto: 65 },
      { numero_parcela: 2, data_prevista: '2026-03-15', valor_previsto: 65 },
    ],
  };

  it('mesma venda enviada 2x grava uma vez, baixa estoque uma vez e responde duplicate', () => {
    const h = newHarness();
    const first = h.action('recordSale', salePayload);
    expect(first.ok).toBe(true);
    expect(first.saleId).toBe('vnd_abc123');
    expect(first.duplicate).toBeUndefined();

    const filesAfterFirst = h.drive.files.size;
    const clientsAfterFirst = h.readSheetValues('Clientes');
    expect(stock(h, 'prod_arroz')).toBe(7); // 10 - 2 - 1 (cesta)
    expect(stock(h, 'prod_feijao')).toBe(18); // 20 - 2 (cesta)

    const second = h.action('recordSale', salePayload);
    expect(second.ok).toBe(true);
    expect(second.duplicate).toBe(true);
    expect(second.saleId).toBe('vnd_abc123');
    expect(second.data.sales).toHaveLength(1);

    expect(h.readSheet('Vendas')).toHaveLength(1);
    expect(h.readSheet('VendaItens')).toHaveLength(2);
    expect(h.readSheet('FiadoParcelas')).toHaveLength(2);
    expect(stock(h, 'prod_arroz')).toBe(7);
    expect(stock(h, 'prod_feijao')).toBe(18);
    // Nada de foto nova no Drive nem alteração em Clientes
    expect(h.drive.files.size).toBe(filesAfterFirst);
    expect(h.readSheetValues('Clientes')).toEqual(clientsAfterFirst);
  });

  it('vendas com ids diferentes continuam sendo gravadas normalmente', () => {
    const h = newHarness();
    h.action('recordSale', salePayload);
    const other = h.action('recordSale', { ...salePayload, sale: { ...salePayload.sale, id: 'vnd_outra' } });
    expect(other.ok).toBe(true);
    expect(other.duplicate).toBeUndefined();
    expect(h.readSheet('Vendas')).toHaveLength(2);
    expect(stock(h, 'prod_arroz')).toBe(4);
  });

  it('venda sem id (cliente antigo) continua gerando id no servidor', () => {
    const h = newHarness();
    const { id: _ignored, ...saleWithoutId } = salePayload.sale;
    void _ignored;
    const res = h.action('recordSale', { ...salePayload, sale: saleWithoutId });
    expect(res.ok).toBe(true);
    expect(String(res.saleId)).toMatch(/^venda/);
    expect(h.readSheet('Vendas')).toHaveLength(1);
  });

  it('mesma compra enviada 2x grava uma vez e aplica estoque/custo médio uma vez', () => {
    const h = newHarness();
    const payload = {
      purchase: { id: 'comp_xyz789', data: '2026-01-15', fornecedor: 'Atacadão' },
      photoBase64: PHOTO_BASE64,
      photoMimeType: 'image/jpeg',
      items: [{ produto_id: 'prod_arroz', quantidade: 10, custo_unitario: 30 }],
    };

    const first = h.action('recordPurchase', payload);
    expect(first.ok).toBe(true);
    expect(first.duplicate).toBeUndefined();
    const filesAfterFirst = h.drive.files.size;
    const productsAfterFirst = h.readSheetValues('Produtos');
    expect(stock(h, 'prod_arroz')).toBe(20);
    expect(h.readSheet('Produtos').find((p) => p.id === 'prod_arroz')?.custo_medio).toBe(25);

    const second = h.action('recordPurchase', payload);
    expect(second.ok).toBe(true);
    expect(second.duplicate).toBe(true);
    expect(second.purchaseId).toBe('comp_xyz789');

    expect(h.readSheet('Compras')).toHaveLength(1);
    expect(h.readSheet('CompraItens')).toHaveLength(1);
    expect(h.readSheetValues('Produtos')).toEqual(productsAfterFirst);
    expect(h.drive.files.size).toBe(filesAfterFirst);
  });
});

describe('Idempotência no front (mapeamento e modo demo)', () => {
  const snapshot: AppSnapshot = {
    products: [
      {
        id: 'p1',
        nome: 'Arroz',
        categoria: 'Grãos',
        unidade: 'un',
        estoqueAtual: 10,
        estoqueMinimo: 2,
        custoMedio: 20,
        ultimoCusto: 20,
        precoVenda: 30,
        ativo: true,
        atualizadoEm: '2026-12-09',
      },
    ],
    baskets: [],
    basketItems: [],
    purchases: [],
    purchaseItems: [],
    sales: [],
    saleItems: [],
    installments: [],
    clients: [],
    cities: DEFAULT_CITIES,
    suppliers: [],
    consignmentMoves: [],
    settlements: [],
  };

  const saleInput: NewSaleInput = {
    id: 'vnd_demo1',
    data: '2026-12-09',
    clienteNome: 'João',
    clienteTelefone: '',
    cidadeId: 'cid_cassia',
    cidade: 'Cássia',
    formaPagamento: 'fiado',
    valorPagoInicial: 0,
    observacao: '',
    origem: 'manual',
    items: [{ tipo: 'produto', itemId: 'p1', itemNome: 'Arroz', quantidade: 2, precoUnitario: 30 }],
  };

  const purchaseInput: NewPurchaseInput = {
    id: 'comp_demo1',
    data: '2026-12-09',
    fornecedor: 'Atacadão',
    observacao: '',
    origem: 'manual',
    items: [{ produtoId: 'p1', produtoNome: 'Arroz', quantidade: 10, custoUnitario: 30 }],
  };

  it('envia o id gerado no cliente para o Apps Script', () => {
    expect((mapSaleToRemote(saleInput).sale as Record<string, unknown>).id).toBe('vnd_demo1');
    expect((mapPurchaseToRemote(purchaseInput).purchase as Record<string, unknown>).id).toBe('comp_demo1');
  });

  it('demo: venda reenviada com o mesmo id não duplica nem baixa estoque de novo', async () => {
    const once = await persistSale(DEFAULT_SETTINGS, snapshot, saleInput);
    expect(once.sales).toHaveLength(1);
    expect(once.sales[0].id).toBe('vnd_demo1');
    expect(once.products[0].estoqueAtual).toBe(8);

    const twice = await persistSale(DEFAULT_SETTINGS, once, saleInput);
    expect(twice.sales).toHaveLength(1);
    expect(twice.saleItems).toHaveLength(once.saleItems.length);
    expect(twice.installments).toHaveLength(once.installments.length);
    expect(twice.products[0].estoqueAtual).toBe(8);
  });

  it('demo: compra reenviada com o mesmo id não duplica nem aplica estoque de novo', async () => {
    const once = await persistPurchase(DEFAULT_SETTINGS, snapshot, purchaseInput);
    expect(once.purchases).toHaveLength(1);
    expect(once.purchases[0].id).toBe('comp_demo1');
    expect(once.products[0].estoqueAtual).toBe(20);
    expect(once.products[0].custoMedio).toBe(25);

    const twice = await persistPurchase(DEFAULT_SETTINGS, once, purchaseInput);
    expect(twice.purchases).toHaveLength(1);
    expect(twice.purchaseItems).toHaveLength(1);
    expect(twice.products[0]).toEqual(once.products[0]);
  });

  it('demo: sem id continua gerando um id novo a cada lançamento', async () => {
    const { id: _ignored, ...withoutId } = saleInput;
    void _ignored;
    const once = await persistSale(DEFAULT_SETTINGS, snapshot, withoutId);
    const twice = await persistSale(DEFAULT_SETTINGS, once, withoutId);
    expect(twice.sales).toHaveLength(2);
    expect(twice.sales[0].id).not.toBe(twice.sales[1].id);
  });

  it('demo: avisa (onDuplicate) só quando o lançamento já existia', async () => {
    const onDuplicate = vi.fn();
    const once = await persistSale(DEFAULT_SETTINGS, snapshot, saleInput, { onDuplicate });
    expect(onDuplicate).not.toHaveBeenCalled();
    await persistSale(DEFAULT_SETTINGS, once, saleInput, { onDuplicate });
    expect(onDuplicate).toHaveBeenCalledTimes(1);

    const onPurchaseDuplicate = vi.fn();
    const p1 = await persistPurchase(DEFAULT_SETTINGS, snapshot, purchaseInput, { onDuplicate: onPurchaseDuplicate });
    expect(onPurchaseDuplicate).not.toHaveBeenCalled();
    await persistPurchase(DEFAULT_SETTINGS, p1, purchaseInput, { onDuplicate: onPurchaseDuplicate });
    expect(onPurchaseDuplicate).toHaveBeenCalledTimes(1);
  });
});

describe('Aviso de lançamento repetido (planilha)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('repassa duplicate:true do Apps Script para onDuplicate (venda e compra)', async () => {
    const h = newHarness();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: { body: string }) => ({
        ok: true,
        status: 200,
        json: async () => h.postRaw(init.body),
      }))
    );
    const sheetsSettings: AppSettings = {
      ...DEFAULT_SETTINGS,
      mode: 'sheets',
      appsScriptUrl: 'https://script.google.com/macros/s/teste/exec',
      pin: TEST_PIN,
    };
    const empty = snapshotForSheets();

    const sale: NewSaleInput = {
      id: 'vnd_sheets1',
      data: '2026-12-09',
      clienteNome: 'Consumidor Final',
      clienteTelefone: '',
      cidadeId: 'cid_cassia',
      cidade: 'Cássia',
      formaPagamento: 'pix',
      valorPagoInicial: 30,
      observacao: '',
      origem: 'manual',
      items: [{ tipo: 'produto', itemId: 'prod_arroz', itemNome: 'Arroz 5kg', quantidade: 1, precoUnitario: 30 }],
    };
    const onSaleDuplicate = vi.fn();
    await persistSale(sheetsSettings, empty, sale, { onDuplicate: onSaleDuplicate });
    expect(onSaleDuplicate).not.toHaveBeenCalled();
    await persistSale(sheetsSettings, empty, sale, { onDuplicate: onSaleDuplicate });
    expect(onSaleDuplicate).toHaveBeenCalledTimes(1);
    expect(h.readSheet('Vendas')).toHaveLength(1);

    const purchase: NewPurchaseInput = {
      id: 'comp_sheets1',
      data: '2026-12-09',
      fornecedor: 'Atacadão',
      observacao: '',
      origem: 'manual',
      items: [{ produtoId: 'prod_arroz', produtoNome: 'Arroz 5kg', quantidade: 5, custoUnitario: 20 }],
    };
    const onPurchaseDuplicate = vi.fn();
    await persistPurchase(sheetsSettings, empty, purchase, { onDuplicate: onPurchaseDuplicate });
    expect(onPurchaseDuplicate).not.toHaveBeenCalled();
    await persistPurchase(sheetsSettings, empty, purchase, { onDuplicate: onPurchaseDuplicate });
    expect(onPurchaseDuplicate).toHaveBeenCalledTimes(1);
    expect(h.readSheet('Compras')).toHaveLength(1);
  });
});

function snapshotForSheets(): AppSnapshot {
  return {
    products: [],
    baskets: [],
    basketItems: [],
    purchases: [],
    purchaseItems: [],
    sales: [],
    saleItems: [],
    installments: [],
    clients: [],
    cities: DEFAULT_CITIES,
    suppliers: [],
    consignmentMoves: [],
    settlements: [],
  };
}
