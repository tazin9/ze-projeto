import { describe, expect, it } from 'vitest';
import { createAppsScriptHarness } from './appsScriptHarness';
import {
  applyInstallmentDeltaToSalePaid,
  validateInstallmentPlan,
} from '../lib/calculations';
import {
  DEFAULT_SETTINGS,
  persistInstallmentPayment,
  persistSale,
} from '../services/storageService';
import { DEFAULT_CITIES } from '../lib/cities';
import type { AppSnapshot, CreditInstallment, NewSaleInput, Sale } from '../types';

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
];

function newHarness(extraSheets: Record<string, Record<string, unknown>[]> = {}) {
  return createAppsScriptHarness({ sheets: { Produtos: baseProducts, ...extraSheets } });
}

/** Venda fiado de R$ 100 (2x arroz a R$ 50) com entrada e parcelas configuráveis. */
function salePayload(valorPago: number | undefined, installments: Record<string, unknown>[], extra = {}) {
  return {
    sale: {
      id: 'vnd_parc1',
      data: '2026-01-15',
      cliente_nome: 'Maria',
      forma_pagamento: 'fiado',
      valor_pago: valorPago,
    },
    photoBase64: PHOTO_BASE64,
    photoMimeType: 'image/jpeg',
    items: [{ tipo: 'produto', item_id: 'prod_arroz', quantidade: 2, preco_unitario: 50 }],
    installments,
    ...extra,
  };
}

function expectNothingWritten(h: ReturnType<typeof newHarness>) {
  expect(h.readSheet('Vendas')).toHaveLength(0);
  expect(h.readSheet('VendaItens')).toHaveLength(0);
  expect(h.readSheet('FiadoParcelas')).toHaveLength(0);
  expect(h.readSheet('Clientes')).toHaveLength(0);
  expect(h.readSheet('Produtos')[0].estoque_atual).toBe(10);
  // Só o arquivo da própria planilha (criado pelo harness): nenhuma foto salva no Drive
  expect([...h.drive.files.values()].map((f) => f.getName())).toEqual(['CestaGestão (teste)']);
}

describe('recordSale: parcelas validadas contra o saldo (Code.gs)', () => {
  it('recusa parcelas cuja soma não fecha com total − entrada, sem gravar nada', () => {
    const h = newHarness();
    const res = h.action(
      'recordSale',
      salePayload(20, [
        { numero_parcela: 1, data_prevista: '2026-02-15', valor_previsto: 30 },
        { numero_parcela: 2, data_prevista: '2026-03-15', valor_previsto: 30 },
      ])
    );
    expect(res.ok).toBe(false);
    expect(res.error).toContain('soma das parcelas');
    expect(res.error).toContain('R$ 60,00');
    expect(res.error).toContain('R$ 80,00');
    expectNothingWritten(h);
  });

  it('recusa parcela com valor zero/negativo e parcela que já vem com valor pago', () => {
    const h = newHarness();
    const zero = h.action(
      'recordSale',
      salePayload(0, [
        { valor_previsto: 100, data_prevista: '2026-02-15' },
        { valor_previsto: 0, data_prevista: '2026-03-15' },
      ])
    );
    expect(zero.ok).toBe(false);
    expect(zero.error).toContain('parcela 2 precisa ter valor maior que zero');

    const negative = h.action(
      'recordSale',
      salePayload(0, [
        { valor_previsto: 110, data_prevista: '2026-02-15' },
        { valor_previsto: -10, data_prevista: '2026-03-15' },
      ])
    );
    expect(negative.ok).toBe(false);

    const prepaid = h.action(
      'recordSale',
      salePayload(0, [{ valor_previsto: 100, valor_pago: 40, data_prevista: '2026-02-15' }])
    );
    expect(prepaid.ok).toBe(false);
    expect(prepaid.error).toContain('entrada');
    expectNothingWritten(h);
  });

  it('recusa entrada negativa', () => {
    const h = newHarness();
    const res = h.action('recordSale', salePayload(-5, []));
    expect(res.ok).toBe(false);
    expect(res.error).toContain('negativo');
    expectNothingWritten(h);
  });

  it('recusa parcelas quando não há saldo (venda à vista ou entrada >= total)', () => {
    const h = newHarness();
    const avista = h.action('recordSale', {
      ...salePayload(undefined, [{ valor_previsto: 50, data_prevista: '2026-02-15' }]),
      sale: { id: 'vnd_pix', data: '2026-01-15', cliente_nome: 'Maria', forma_pagamento: 'pix' },
    });
    expect(avista.ok).toBe(false);
    expect(avista.error).toContain('totalmente paga');

    const overpaid = h.action(
      'recordSale',
      salePayload(150, [{ valor_previsto: 10, data_prevista: '2026-02-15' }])
    );
    expect(overpaid.ok).toBe(false);
    expectNothingWritten(h);
  });

  it('entrada maior que o total sem parcelas continua aceita (limitada ao total, venda quitada)', () => {
    const h = newHarness();
    const res = h.action('recordSale', salePayload(150, []));
    expect(res.ok).toBe(true);
    expect(h.readSheet('Vendas')[0]).toMatchObject({ valor_total: 100, valor_pago: 100, status_pagamento: 'pago' });
    expect(h.readSheet('FiadoParcelas')).toHaveLength(0);
  });

  it('aceita soma exata com centavos (33,33 + 33,33 + 33,34) e tolerância de 1 centavo', () => {
    const h = newHarness();
    const exact = h.action(
      'recordSale',
      salePayload(0, [
        { valor_previsto: 33.33, data_prevista: '2026-02-15' },
        { valor_previsto: 33.33, data_prevista: '2026-03-15' },
        { valor_previsto: 33.34, data_prevista: '2026-04-15' },
      ])
    );
    expect(exact.ok).toBe(true);
    const parcelas = h.readSheet('FiadoParcelas');
    expect(parcelas.map((p) => p.valor_previsto)).toEqual([33.33, 33.33, 33.34]);
    expect(parcelas.every((p) => p.valor_pago === 0 && p.status === 'pendente' && p.data_pagamento === '')).toBe(true);
    expect(h.readSheet('Vendas')[0]).toMatchObject({ valor_pago: 0, status_pagamento: 'pendente' });

    const withinTolerance = h.action('recordSale', {
      ...salePayload(0, [
        { valor_previsto: 33.33, data_prevista: '2026-02-15' },
        { valor_previsto: 33.33, data_prevista: '2026-03-15' },
        { valor_previsto: 33.33, data_prevista: '2026-04-15' },
      ]),
      sale: { id: 'vnd_parc2', data: '2026-01-15', cliente_nome: 'Maria', forma_pagamento: 'fiado', valor_pago: 0 },
    });
    expect(withinTolerance.ok).toBe(true);

    const outsideTolerance = h.action('recordSale', {
      ...salePayload(0, [
        { valor_previsto: 33.33, data_prevista: '2026-02-15' },
        { valor_previsto: 33.33, data_prevista: '2026-03-15' },
        { valor_previsto: 33.32, data_prevista: '2026-04-15' },
      ]),
      sale: { id: 'vnd_parc3', data: '2026-01-15', cliente_nome: 'Maria', forma_pagamento: 'fiado', valor_pago: 0 },
    });
    expect(outsideTolerance.ok).toBe(false);
    expect(h.readSheet('Vendas')).toHaveLength(2);
  });

  it('fiado sem parcelas informadas continua gerando 1 parcela de 30 dias com o saldo', () => {
    const h = newHarness();
    const res = h.action('recordSale', salePayload(25, []));
    expect(res.ok).toBe(true);
    const [inst] = h.readSheet('FiadoParcelas');
    expect(inst).toMatchObject({ valor_previsto: 75, valor_pago: 0, status: 'pendente', data_prevista: '2026-02-14' });
  });
});

describe('payInstallment: valor pago da venda por diferença (Code.gs)', () => {
  it('pagamento parcial e total atualizam valor_pago e status da parcela e da venda', () => {
    const h = newHarness();
    h.action(
      'recordSale',
      salePayload(20, [
        { valor_previsto: 40, data_prevista: '2026-02-15' },
        { valor_previsto: 40, data_prevista: '2026-03-15' },
      ])
    );
    const [p1, p2] = h.readSheet('FiadoParcelas');

    expect(h.action('payInstallment', { installmentId: p1.id, amount: 15 }).ok).toBe(true);
    expect(h.readSheet('FiadoParcelas')[0]).toMatchObject({ valor_pago: 15, status: 'parcial' });
    expect(h.readSheet('Vendas')[0]).toMatchObject({ valor_pago: 35, status_pagamento: 'parcial' });

    // Sem valor: quita o restante da parcela 1
    h.action('payInstallment', { installmentId: p1.id });
    expect(h.readSheet('FiadoParcelas')[0]).toMatchObject({ valor_pago: 40, status: 'pago' });
    expect(h.readSheet('Vendas')[0]).toMatchObject({ valor_pago: 60, status_pagamento: 'parcial' });

    // Pagar a mais é limitado ao valor da parcela
    h.action('payInstallment', { installmentId: p2.id, amount: 100 });
    expect(h.readSheet('FiadoParcelas')[1]).toMatchObject({ valor_pago: 40, status: 'pago' });
    expect(h.readSheet('Vendas')[0]).toMatchObject({ valor_pago: 100, status_pagamento: 'pago' });

    // Pagar de novo uma parcela já quitada não altera a venda
    h.action('payInstallment', { installmentId: p2.id, amount: 10 });
    expect(h.readSheet('Vendas')[0]).toMatchObject({ valor_pago: 100, status_pagamento: 'pago' });
  });

  it('correção para baixo (valorPago menor) reduz o pago da venda pela diferença', () => {
    const h = newHarness();
    h.action('recordSale', salePayload(0, [{ valor_previsto: 100, data_prevista: '2026-02-15' }]));
    const [inst] = h.readSheet('FiadoParcelas');
    h.action('payInstallment', { installmentId: inst.id, valorPago: 70 });
    expect(h.readSheet('Vendas')[0]).toMatchObject({ valor_pago: 70, status_pagamento: 'parcial' });
    h.action('payInstallment', { installmentId: inst.id, valorPago: 30 });
    expect(h.readSheet('Vendas')[0]).toMatchObject({ valor_pago: 30, status_pagamento: 'parcial' });
  });

  it('dado legado com parcelas somando menos que o saldo não infla o valor pago da venda', () => {
    // Venda antiga de R$ 100 sem entrada, mas com uma única parcela de R$ 60 (não fechava com o saldo).
    // Antes: upfrontPaid = 100 − 60 = 40 → ao pagar os 60 a venda virava R$ 100 "pago".
    const h = newHarness({
      Vendas: [
        {
          id: 'vnd_legado',
          data: '2025-10-01',
          cliente_nome: 'João',
          forma_pagamento: 'fiado',
          valor_total: 100,
          valor_pago: 0,
          custo_total: 40,
          lucro_total: 60,
          status_pagamento: 'pendente',
        },
      ],
      FiadoParcelas: [
        {
          id: 'parc_legado',
          venda_id: 'vnd_legado',
          cliente_nome: 'João',
          numero_parcela: 1,
          data_prevista: '2025-11-01',
          valor_previsto: 60,
          valor_pago: 0,
          status: 'pendente',
        },
      ],
    });

    const res = h.action('payInstallment', { installmentId: 'parc_legado' });
    expect(res.ok).toBe(true);
    expect(h.readSheet('FiadoParcelas')[0]).toMatchObject({ valor_pago: 60, status: 'pago' });
    expect(h.readSheet('Vendas')[0]).toMatchObject({ valor_pago: 60, status_pagamento: 'parcial' });
  });

  it('dado legado com entrada preservada continua fechando a venda', () => {
    const h = newHarness({
      Vendas: [
        {
          id: 'vnd_legado2',
          data: '2025-10-01',
          cliente_nome: 'João',
          forma_pagamento: 'fiado',
          valor_total: 100,
          valor_pago: 20,
          status_pagamento: 'parcial',
        },
      ],
      FiadoParcelas: [
        { id: 'parc_l2', venda_id: 'vnd_legado2', numero_parcela: 1, valor_previsto: 80, valor_pago: 0, status: 'pendente' },
      ],
    });
    h.action('payInstallment', { installmentId: 'parc_l2' });
    expect(h.readSheet('Vendas')[0]).toMatchObject({ valor_pago: 100, status_pagamento: 'pago' });
  });
});

describe('Regras compartilhadas do front (calculations)', () => {
  it('validateInstallmentPlan segue a mesma regra do Code.gs', () => {
    expect(validateInstallmentPlan(100, 20, [])).toBeNull();
    expect(validateInstallmentPlan(100, 20, [{ valorPrevisto: 40 }, { valorPrevisto: 40 }])).toBeNull();
    expect(validateInstallmentPlan(100, 0, [{ valorPrevisto: 33.33 }, { valorPrevisto: 33.33 }, { valorPrevisto: 33.33 }])).toBeNull();
    expect(validateInstallmentPlan(100, 20, [{ valorPrevisto: 30 }, { valorPrevisto: 30 }])).toContain('soma das parcelas');
    expect(validateInstallmentPlan(100, 0, [{ valorPrevisto: 100 }, { valorPrevisto: 0 }])).toContain('parcela 2');
    expect(validateInstallmentPlan(100, 100, [{ valorPrevisto: 10 }])).toContain('totalmente paga');
  });

  it('applyInstallmentDeltaToSalePaid soma só a diferença, limitada a [0, total]', () => {
    expect(applyInstallmentDeltaToSalePaid(100, 20, 0, 40)).toBe(60);
    expect(applyInstallmentDeltaToSalePaid(100, 90, 0, 40)).toBe(100);
    expect(applyInstallmentDeltaToSalePaid(100, 10, 50, 0)).toBe(0);
    expect(applyInstallmentDeltaToSalePaid(100, 0.1, 0.1, 0.3)).toBe(0.3);
  });
});

describe('Modo demo: mesma regra de parcelas e pagamento por diferença', () => {
  const emptySnapshot: AppSnapshot = {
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
        precoVenda: 50,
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

  const fiadoInput: NewSaleInput = {
    id: 'vnd_demo_parc',
    data: '2026-12-09',
    clienteNome: 'João',
    clienteTelefone: '',
    cidadeId: 'cid_cassia',
    cidade: 'Cássia',
    formaPagamento: 'fiado',
    valorPagoInicial: 20,
    observacao: '',
    origem: 'manual',
    items: [{ tipo: 'produto', itemId: 'p1', itemNome: 'Arroz', quantidade: 2, precoUnitario: 50 }],
  };

  it('persistSale recusa parcelas que não fecham com o saldo', async () => {
    await expect(
      persistSale(DEFAULT_SETTINGS, emptySnapshot, {
        ...fiadoInput,
        parcelas: [
          { dataPrevista: '2027-01-08', valorPrevisto: 30 },
          { dataPrevista: '2027-02-07', valorPrevisto: 30 },
        ],
      })
    ).rejects.toThrow(/soma das parcelas/);
  });

  it('persistSale aceita parcelas corretas e não cria parcela zerada quando a entrada quita tudo', async () => {
    const ok = await persistSale(DEFAULT_SETTINGS, emptySnapshot, {
      ...fiadoInput,
      parcelas: [
        { dataPrevista: '2027-01-08', valorPrevisto: 40 },
        { dataPrevista: '2027-02-07', valorPrevisto: 40 },
      ],
    });
    expect(ok.installments).toHaveLength(2);
    expect(ok.sales[0]).toMatchObject({ valorPago: 20, statusPagamento: 'parcial' });

    const quitada = await persistSale(DEFAULT_SETTINGS, emptySnapshot, {
      ...fiadoInput,
      id: 'vnd_demo_quitada',
      valorPagoInicial: 100,
    });
    expect(quitada.installments).toHaveLength(0);
    expect(quitada.sales[0]).toMatchObject({ valorPago: 100, statusPagamento: 'pago' });
  });

  it('persistInstallmentPayment não infla venda legada com parcelas menores que o saldo', async () => {
    const legacySale: Sale = {
      id: 'vnd_leg',
      data: '2026-10-01',
      clienteNome: 'João',
      clienteTelefone: '',
      formaPagamento: 'fiado',
      valorTotal: 100,
      valorPago: 0,
      custoTotal: 40,
      lucroTotal: 60,
      statusPagamento: 'pendente',
      observacao: '',
      origem: 'manual',
      cidade: '',
    };
    const legacyInst: CreditInstallment = {
      id: 'fp_leg',
      vendaId: 'vnd_leg',
      clienteNome: 'João',
      clienteTelefone: '',
      numeroParcela: 1,
      dataPrevista: '2026-11-01',
      valorPrevisto: 60,
      valorPago: 0,
      dataPagamento: '',
      status: 'Pendente',
      cidade: '',
    };
    const snap: AppSnapshot = { ...emptySnapshot, sales: [legacySale], installments: [legacyInst] };

    const partial = await persistInstallmentPayment(DEFAULT_SETTINGS, snap, 'fp_leg', 25, '2026-12-09');
    expect(partial.sales[0]).toMatchObject({ valorPago: 25, statusPagamento: 'parcial' });

    const full = await persistInstallmentPayment(DEFAULT_SETTINGS, partial, 'fp_leg', 100, '2026-12-10');
    expect(full.installments[0]).toMatchObject({ valorPago: 60, status: 'Pago' });
    expect(full.sales[0]).toMatchObject({ valorPago: 60, statusPagamento: 'parcial' });
  });
});
