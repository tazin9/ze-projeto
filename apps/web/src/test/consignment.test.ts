import { describe, expect, it } from 'vitest';
import { createAppsScriptHarness } from './appsScriptHarness';
import {
  DEFAULT_SETTINGS,
  mapRemoteSnapshotToApp,
  persistCancelSettlement,
  persistConsignment,
  persistPaySettlement,
  persistSale,
  persistScheduleSettlement,
  persistSupplier,
} from '../services/storageService';
import {
  computeConsignedStockByProduct,
  computeSupplierConsignmentSummaries,
  dueSettlements,
} from '../lib/consignment';
import type { AppSettings, AppSnapshot, NewSaleInput } from '../types';

/* ----------------------------------------------------------------------------
 * Cenário comum: arroz (próprio: 5 a R$ 18) e feijão (próprio: 10 a R$ 7),
 * cesta P = 1 arroz + 2 feijão; fornecedor A e B.
 * -------------------------------------------------------------------------- */

const products = [
  {
    id: 'prod_arroz',
    nome: 'Arroz 5kg',
    categoria: 'Grãos',
    unidade: 'un',
    estoque_atual: 5,
    estoque_minimo: 1,
    custo_medio: 18,
    ultimo_custo: 18,
    preco_venda: 27,
    ativo: true,
    atualizado_em: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'prod_feijao',
    nome: 'Feijão 1kg',
    categoria: 'Grãos',
    unidade: 'un',
    estoque_atual: 10,
    estoque_minimo: 1,
    custo_medio: 7,
    ultimo_custo: 7,
    preco_venda: 10,
    ativo: true,
    atualizado_em: '2026-01-01T00:00:00.000Z',
  },
];
const baskets = [{ id: 'cesta_p', nome: 'Cesta P', descricao: '', preco_venda: 50, ativo: true }];
const basketItems = [
  { cesta_id: 'cesta_p', produto_id: 'prod_arroz', quantidade: 1 },
  { cesta_id: 'cesta_p', produto_id: 'prod_feijao', quantidade: 2 },
];
const suppliers = [
  { id: 'forn_a', nome: 'Fornecedor A', telefone: '', observacao: '', ativo: true, atualizado_em: '' },
  { id: 'forn_b', nome: 'Fornecedor B', telefone: '', observacao: '', ativo: true, atualizado_em: '' },
];

function newHarness() {
  return createAppsScriptHarness({
    sheets: {
      Produtos: products,
      Cestas: baskets,
      CestaItens: basketItems,
      Fornecedores: suppliers,
    },
  });
}

type Harness = ReturnType<typeof newHarness>;

function pickup(h: Harness, id: string, fornecedorId: string, items: Array<[string, number, number]>, data = '2026-01-10') {
  return h.action('recordConsignment', {
    entry: { id, tipo: 'retirada', data, fornecedor_id: fornecedorId, observacao: '' },
    items: items.map(([produto_id, quantidade, preco_repasse]) => ({ produto_id, quantidade, preco_repasse })),
  });
}

function sell(h: Harness, id: string, items: Array<Record<string, unknown>>) {
  return h.action('recordSale', {
    sale: { id, data: '2026-01-15', cliente_nome: 'Consumidor Final', forma_pagamento: 'pix' },
    items,
  });
}

function ownStock(h: Harness, id: string) {
  return Number(h.readSheet('Produtos').find((p) => p.id === id)?.estoque_atual);
}

function summaries(h: Harness) {
  const snap = mapRemoteSnapshotToApp(h.action('syncAll').data, '2026-01-15');
  return computeSupplierConsignmentSummaries(snap.suppliers, snap.consignmentMoves, snap.settlements);
}

function summaryOf(h: Harness, id: string) {
  return summaries(h).find((s) => s.fornecedorId === id)!;
}

describe('Consignado no Code.gs: retirada e devolução', () => {
  it('retirada cria lotes, não mexe no estoque próprio e é idempotente', () => {
    const h = newHarness();
    const res = pickup(h, 'csg_1', 'forn_a', [['prod_arroz', 30, 20]]);
    expect(res.ok).toBe(true);
    expect(ownStock(h, 'prod_arroz')).toBe(5);

    const again = pickup(h, 'csg_1', 'forn_a', [['prod_arroz', 30, 20]]);
    expect(again.ok).toBe(true);
    expect(again.duplicate).toBe(true);
    expect(h.readSheet('ConsignadoMovimentos')).toHaveLength(1);

    const s = summaryOf(h, 'forn_a');
    expect(s).toMatchObject({ pegou: 30, comigo: 30, vendeu: 0, deve: 0, valorComigo: 600 });
  });

  it('recusa retirada sem preço de repasse e de fornecedor inexistente', () => {
    const h = newHarness();
    expect(pickup(h, 'csg_x', 'forn_a', [['prod_arroz', 3, 0]]).ok).toBe(false);
    expect(pickup(h, 'csg_y', 'forn_zz', [['prod_arroz', 3, 20]]).ok).toBe(false);
    expect(h.readSheet('ConsignadoMovimentos')).toHaveLength(0);
  });

  it('devolução baixa do lote do fornecedor e recusa devolver mais do que está com ele', () => {
    const h = newHarness();
    pickup(h, 'csg_1', 'forn_a', [['prod_arroz', 10, 20]]);
    pickup(h, 'csg_2', 'forn_b', [['prod_arroz', 10, 22]]);

    const tooMuch = h.action('recordConsignment', {
      entry: { id: 'dev_1', tipo: 'devolucao', data: '2026-01-20', fornecedor_id: 'forn_a' },
      items: [{ produto_id: 'prod_arroz', quantidade: 12 }],
    });
    expect(tooMuch.ok).toBe(false);
    expect(tooMuch.error).toContain('só 10');

    const ok = h.action('recordConsignment', {
      entry: { id: 'dev_2', tipo: 'devolucao', data: '2026-01-20', fornecedor_id: 'forn_a' },
      items: [{ produto_id: 'prod_arroz', quantidade: 4 }],
    });
    expect(ok.ok).toBe(true);
    expect(summaryOf(h, 'forn_a')).toMatchObject({ pegou: 10, devolveu: 4, comigo: 6, deve: 0 });
    expect(summaryOf(h, 'forn_b')).toMatchObject({ comigo: 10 });
  });
});

describe('Consignado no Code.gs: venda', () => {
  it('padrão: sai primeiro do consignado, o resto do próprio, com custo misto e dívida no fornecedor', () => {
    const h = newHarness();
    pickup(h, 'csg_1', 'forn_a', [['prod_arroz', 10, 20]]);

    const res = sell(h, 'vnd_1', [{ tipo: 'produto', item_id: 'prod_arroz', quantidade: 12, preco_unitario: 27 }]);
    expect(res.ok).toBe(true);

    // 10 do consignado (R$ 20) + 2 do próprio (R$ 18) → custo 236, lucro 324 − 236 = 88
    const sale = h.readSheet('Vendas')[0];
    expect(Number(sale.custo_total)).toBe(236);
    expect(Number(sale.lucro_total)).toBe(88);
    const item = h.readSheet('VendaItens')[0];
    expect(Number(item.custo_unitario_snapshot)).toBeCloseTo(19.6667, 4);

    expect(ownStock(h, 'prod_arroz')).toBe(3);
    const moves = h.readSheet('ConsignadoMovimentos').filter((m) => m.tipo === 'venda');
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ venda_id: 'vnd_1', fornecedor_id: 'forn_a', quantidade: -10, valor_devido: 200 });

    expect(summaryOf(h, 'forn_a')).toMatchObject({ pegou: 10, vendeu: 10, comigo: 0, devidoTotal: 200, deve: 200 });
  });

  it('baixa do lote mais antigo primeiro, cada parte com o preço e fornecedor do seu lote', () => {
    const h = newHarness();
    pickup(h, 'csg_b', 'forn_b', [['prod_arroz', 3, 22]], '2026-01-12');
    pickup(h, 'csg_a', 'forn_a', [['prod_arroz', 5, 20]], '2026-01-10');

    sell(h, 'vnd_1', [{ tipo: 'produto', item_id: 'prod_arroz', quantidade: 7, preco_unitario: 27 }]);
    expect(summaryOf(h, 'forn_a')).toMatchObject({ vendeu: 5, deve: 100 });
    expect(summaryOf(h, 'forn_b')).toMatchObject({ vendeu: 2, deve: 44, comigo: 1 });
    expect(ownStock(h, 'prod_arroz')).toBe(5);
  });

  it('"só estoque próprio" ignora o consignado', () => {
    const h = newHarness();
    pickup(h, 'csg_1', 'forn_a', [['prod_arroz', 10, 20]]);
    sell(h, 'vnd_1', [
      { tipo: 'produto', item_id: 'prod_arroz', quantidade: 2, preco_unitario: 27, origem_estoque: 'proprio' },
    ]);
    expect(ownStock(h, 'prod_arroz')).toBe(3);
    expect(summaryOf(h, 'forn_a')).toMatchObject({ comigo: 10, deve: 0 });
    expect(Number(h.readSheet('Vendas')[0].custo_total)).toBe(36);
  });

  it('fornecedor específico baixa só daquele fornecedor', () => {
    const h = newHarness();
    pickup(h, 'csg_a', 'forn_a', [['prod_arroz', 5, 20]], '2026-01-10');
    pickup(h, 'csg_b', 'forn_b', [['prod_arroz', 5, 22]], '2026-01-12');
    sell(h, 'vnd_1', [
      { tipo: 'produto', item_id: 'prod_arroz', quantidade: 3, preco_unitario: 27, origem_estoque: 'fornecedor', fornecedor_id: 'forn_b' },
    ]);
    expect(summaryOf(h, 'forn_a')).toMatchObject({ comigo: 5, deve: 0 });
    expect(summaryOf(h, 'forn_b')).toMatchObject({ comigo: 2, deve: 66 });
  });

  it('cesta: cada componente segue a regra (arroz consignado, feijão próprio)', () => {
    const h = newHarness();
    pickup(h, 'csg_1', 'forn_a', [['prod_arroz', 10, 20]]);
    sell(h, 'vnd_1', [{ tipo: 'cesta', item_id: 'cesta_p', quantidade: 2, preco_unitario: 50 }]);
    // 2 arroz consignados (40) + 4 feijões próprios (28) = 68
    expect(Number(h.readSheet('Vendas')[0].custo_total)).toBe(68);
    expect(ownStock(h, 'prod_arroz')).toBe(5);
    expect(ownStock(h, 'prod_feijao')).toBe(6);
    expect(summaryOf(h, 'forn_a')).toMatchObject({ vendeu: 2, deve: 40 });
  });

  it('venda sem consignado continua igual ao comportamento anterior', () => {
    const h = newHarness();
    sell(h, 'vnd_1', [{ tipo: 'produto', item_id: 'prod_arroz', quantidade: 2, preco_unitario: 27 }]);
    expect(Number(h.readSheet('Vendas')[0].custo_total)).toBe(36);
    expect(Number(h.readSheet('VendaItens')[0].custo_unitario_snapshot)).toBe(18);
    expect(ownStock(h, 'prod_arroz')).toBe(3);
  });

  it('venda reenviada não baixa o consignado duas vezes', () => {
    const h = newHarness();
    pickup(h, 'csg_1', 'forn_a', [['prod_arroz', 10, 20]]);
    const item = { tipo: 'produto', item_id: 'prod_arroz', quantidade: 4, preco_unitario: 27 };
    sell(h, 'vnd_1', [item]);
    expect(sell(h, 'vnd_1', [item]).duplicate).toBe(true);
    expect(summaryOf(h, 'forn_a')).toMatchObject({ vendeu: 4, deve: 80 });
  });

  it('venda recusada (parcelas erradas) não grava movimento do consignado', () => {
    const h = newHarness();
    pickup(h, 'csg_1', 'forn_a', [['prod_arroz', 10, 20]]);
    const res = h.action('recordSale', {
      sale: { id: 'vnd_x', data: '2026-01-15', cliente_nome: 'Maria', forma_pagamento: 'fiado', valor_pago: 0 },
      items: [{ tipo: 'produto', item_id: 'prod_arroz', quantidade: 2, preco_unitario: 27 }],
      installments: [{ numero_parcela: 1, data_prevista: '2026-02-15', valor_previsto: 10 }],
    });
    expect(res.ok).toBe(false);
    expect(h.readSheet('ConsignadoMovimentos').filter((m) => m.tipo === 'venda')).toHaveLength(0);
  });
});

describe('Consignado no Code.gs: acertos', () => {
  function withDebt() {
    const h = newHarness();
    pickup(h, 'csg_1', 'forn_a', [['prod_arroz', 10, 20]]);
    sell(h, 'vnd_1', [{ tipo: 'produto', item_id: 'prod_arroz', quantidade: 10, preco_unitario: 27 }]);
    return h; // deve R$ 200
  }

  it('agenda um acerto na data escolhida e recusa agendar mais do que deve', () => {
    const h = withDebt();
    const ok = h.action('scheduleSettlement', {
      settlement: { id: 'ac_1', fornecedor_id: 'forn_a', data_prevista: '2026-01-31', valor_previsto: 150 },
    });
    expect(ok.ok).toBe(true);
    const tooMuch = h.action('scheduleSettlement', {
      settlement: { id: 'ac_2', fornecedor_id: 'forn_a', data_prevista: '2026-02-05', valor_previsto: 60 },
    });
    expect(tooMuch.ok).toBe(false);
    expect(tooMuch.error).toContain('50,00');
    expect(summaryOf(h, 'forn_a')).toMatchObject({ deve: 200, agendado: 150 });
  });

  it('pagar acerto agendado grava o valor absoluto (reenviar não soma 2x)', () => {
    const h = withDebt();
    h.action('scheduleSettlement', {
      settlement: { id: 'ac_1', fornecedor_id: 'forn_a', data_prevista: '2026-01-31', valor_previsto: 200 },
    });
    const pay = { settlement: { id: 'ac_1', valor_pago: 200, data_pagamento: '2026-01-31', forma_pagamento: 'pix' } };
    expect(h.action('paySettlement', pay).ok).toBe(true);
    expect(h.action('paySettlement', pay).duplicate).toBe(true);
    expect(summaryOf(h, 'forn_a')).toMatchObject({ pago: 200, deve: 0, agendado: 0 });
    expect(h.readSheet('ConsignadoAcertos')[0].status).toBe('pago');
  });

  it('pagamento parcial e depois o resto', () => {
    const h = withDebt();
    h.action('scheduleSettlement', {
      settlement: { id: 'ac_1', fornecedor_id: 'forn_a', data_prevista: '2026-01-31', valor_previsto: 200 },
    });
    h.action('paySettlement', { settlement: { id: 'ac_1', valor_pago: 80, data_pagamento: '2026-01-31' } });
    expect(h.readSheet('ConsignadoAcertos')[0].status).toBe('parcial');
    expect(summaryOf(h, 'forn_a')).toMatchObject({ pago: 80, deve: 120, agendado: 120 });
    h.action('paySettlement', { settlement: { id: 'ac_1', valor_pago: 200, data_pagamento: '2026-02-01' } });
    expect(summaryOf(h, 'forn_a')).toMatchObject({ pago: 200, deve: 0 });
  });

  it('pagamento direto sem agendar e recusa pagar mais do que deve', () => {
    const h = withDebt();
    const over = h.action('paySettlement', {
      settlement: { id: 'pg_1', fornecedor_id: 'forn_a', valor_pago: 250, data_pagamento: '2026-01-16' },
    });
    expect(over.ok).toBe(false);
    const ok = h.action('paySettlement', {
      settlement: { id: 'pg_2', fornecedor_id: 'forn_a', valor_pago: 120, data_pagamento: '2026-01-16' },
    });
    expect(ok.ok).toBe(true);
    expect(h.action('paySettlement', {
      settlement: { id: 'pg_2', fornecedor_id: 'forn_a', valor_pago: 120, data_pagamento: '2026-01-16' },
    }).duplicate).toBe(true);
    expect(summaryOf(h, 'forn_a')).toMatchObject({ pago: 120, deve: 80 });
  });

  it('cancela acerto agendado sem pagamento', () => {
    const h = withDebt();
    h.action('scheduleSettlement', {
      settlement: { id: 'ac_1', fornecedor_id: 'forn_a', data_prevista: '2026-01-31', valor_previsto: 100 },
    });
    expect(h.action('cancelSettlement', { settlement: { id: 'ac_1' } }).ok).toBe(true);
    expect(summaryOf(h, 'forn_a')).toMatchObject({ deve: 200, agendado: 0 });
  });

  it('as ações novas exigem PIN', () => {
    const h = withDebt();
    const res = h.action(
      'paySettlement',
      { settlement: { id: 'pg_1', fornecedor_id: 'forn_a', valor_pago: 10 } },
      { pin: 'errado' }
    );
    expect(res.ok).toBe(false);
    expect(h.readSheet('ConsignadoAcertos')).toHaveLength(0);
  });
});

describe('Consignado no modo demo segue as mesmas regras do Code.gs', () => {
  const settings: AppSettings = { ...DEFAULT_SETTINGS, mode: 'demo' };
  const saleInput: NewSaleInput = {
    id: 'vnd_1',
    data: '2026-01-15',
    clienteNome: 'Consumidor Final',
    clienteTelefone: '',
    cidade: '',
    formaPagamento: 'pix',
    valorPagoInicial: 0,
    observacao: '',
    origem: 'manual',
    items: [
      { tipo: 'produto', itemId: 'prod_arroz', itemNome: 'Arroz 5kg', quantidade: 12, precoUnitario: 27 },
      { tipo: 'cesta', itemId: 'cesta_p', itemNome: 'Cesta P', quantidade: 1, precoUnitario: 50 },
    ],
  };

  it('mesmo cenário gera mesmo custo, estoque e dívida nos dois lados', async () => {
    // Code.gs
    const h = newHarness();
    pickup(h, 'csg_1', 'forn_a', [['prod_arroz', 10, 20], ['prod_feijao', 1, 6.5]]);
    sell(h, 'vnd_1', [
      { tipo: 'produto', item_id: 'prod_arroz', quantidade: 12, preco_unitario: 27 },
      { tipo: 'cesta', item_id: 'cesta_p', quantidade: 1, preco_unitario: 50 },
    ]);
    const remote = mapRemoteSnapshotToApp(h.action('syncAll').data, '2026-01-15');

    // Demo (localStorage ausente no teste: saveDemoSnapshot vira no-op)
    let demo: AppSnapshot = mapRemoteSnapshotToApp(
      newHarness().action('syncAll').data,
      '2026-01-15'
    );
    demo = await persistConsignment(settings, demo, {
      id: 'csg_1',
      tipo: 'retirada',
      data: '2026-01-10',
      fornecedorId: 'forn_a',
      observacao: '',
      items: [
        { produtoId: 'prod_arroz', produtoNome: 'Arroz 5kg', quantidade: 10, precoRepasse: 20 },
        { produtoId: 'prod_feijao', produtoNome: 'Feijão 1kg', quantidade: 1, precoRepasse: 6.5 },
      ],
    });
    demo = await persistSale(settings, demo, saleInput);

    expect(demo.sales[0].custoTotal).toBe(remote.sales[0].custoTotal);
    expect(demo.sales[0].lucroTotal).toBe(remote.sales[0].lucroTotal);
    for (const id of ['prod_arroz', 'prod_feijao']) {
      expect(demo.products.find((p) => p.id === id)?.estoqueAtual).toBe(
        remote.products.find((p) => p.id === id)?.estoqueAtual
      );
    }
    const sumOf = (snap: AppSnapshot) =>
      computeSupplierConsignmentSummaries(snap.suppliers, snap.consignmentMoves, snap.settlements)[0];
    expect(sumOf(demo)).toMatchObject({
      deve: sumOf(remote).deve,
      vendeu: sumOf(remote).vendeu,
      comigo: sumOf(remote).comigo,
    });
    // 12 arroz: 10 consignados (200) + 2 próprios (36); cesta: 1 arroz próprio (18)
    // + 2 feijões (1 consignado 6,50 + 1 próprio 7) → custo 267,50
    expect(demo.sales[0].custoTotal).toBe(267.5);
  });

  it('fluxo completo de acerto no demo: agendar, pagar, cancelar e validações', async () => {
    let demo: AppSnapshot = mapRemoteSnapshotToApp(newHarness().action('syncAll').data, '2026-01-15');
    demo = await persistSupplier(settings, demo, {
      id: '',
      nome: 'Fornecedor C',
      telefone: '',
      observacao: '',
      ativo: true,
      atualizadoEm: '',
    });
    await expect(
      persistSupplier(settings, demo, { id: '', nome: 'fornecedor c', telefone: '', observacao: '', ativo: true, atualizadoEm: '' })
    ).rejects.toThrow('Já existe');

    demo = await persistConsignment(settings, demo, {
      id: 'csg_1', tipo: 'retirada', data: '2026-01-10', fornecedorId: 'forn_a', observacao: '',
      items: [{ produtoId: 'prod_arroz', produtoNome: 'Arroz 5kg', quantidade: 10, precoRepasse: 20 }],
    });
    demo = await persistSale(settings, demo, {
      ...saleInput,
      items: [{ tipo: 'produto', itemId: 'prod_arroz', itemNome: 'Arroz 5kg', quantidade: 10, precoUnitario: 27 }],
    });
    expect(computeConsignedStockByProduct(demo.consignmentMoves).get('prod_arroz')).toBeUndefined();

    await expect(
      persistScheduleSettlement(settings, demo, { id: 'ac_1', fornecedorId: 'forn_a', dataPrevista: '2026-01-20', valorPrevisto: 250, observacao: '' })
    ).rejects.toThrow();
    demo = await persistScheduleSettlement(settings, demo, {
      id: 'ac_1', fornecedorId: 'forn_a', dataPrevista: '2026-01-14', valorPrevisto: 200, observacao: '',
    });
    expect(dueSettlements(demo.settlements, '2026-01-15').map((s) => s.id)).toEqual(['ac_1']);

    demo = await persistPaySettlement(settings, demo, {
      id: 'ac_1', fornecedorId: 'forn_a', valorPago: 200, dataPagamento: '2026-01-15', formaPagamento: 'pix', observacao: '',
    });
    expect(dueSettlements(demo.settlements, '2026-01-15')).toHaveLength(0);
    const sum = computeSupplierConsignmentSummaries(demo.suppliers, demo.consignmentMoves, demo.settlements).find(
      (s) => s.fornecedorId === 'forn_a'
    );
    expect(sum).toMatchObject({ deve: 0, pago: 200 });
    await expect(persistCancelSettlement(settings, demo, 'ac_1')).rejects.toThrow('já tem pagamento');
  });
});
