import { describe, expect, it } from 'vitest';
import {
  applyInstallmentPayment,
  applyPurchaseToProducts,
  applySaleToProducts,
  buildPresetInstallmentSchedule,
  buildWhatsAppReminderUrl,
  calculateBasketCost,
  calculateBuildableBaskets,
  calculateWeightedAverageCost,
  compareMonths,
  computeCityBreakdown,
  computeClientSummaries,
  computeDashboardMetrics,
  computeInstallmentStatus,
  computePaymentMethodBreakdown,
  computePeriodHighlights,
  computeProductProfitRanking,
  computeSeasonalitySeries,
  computeSupplierSummaries,
  computeTypeSplit,
} from './calculations';
import { DEFAULT_CITIES } from './cities';
import type {
  BasketItem,
  ClientRecord,
  CreditInstallment,
  Product,
  Purchase,
  PurchaseItem,
  Sale,
  SaleItem,
} from '../types';

const sampleProducts: Product[] = [
  {
    id: 'p_arroz',
    nome: 'Arroz 5kg',
    categoria: 'Grãos',
    unidade: 'un',
    estoqueAtual: 10,
    estoqueMinimo: 5,
    custoMedio: 20,
    ultimoCusto: 20,
    precoVenda: 28,
    ativo: true,
    atualizadoEm: '2026-10-01',
  },
  {
    id: 'p_feijao',
    nome: 'Feijão 1kg',
    categoria: 'Grãos',
    unidade: 'un',
    estoqueAtual: 20,
    estoqueMinimo: 8,
    custoMedio: 6,
    ultimoCusto: 6,
    precoVenda: 9,
    ativo: true,
    atualizadoEm: '2026-10-01',
  },
  {
    id: 'p_oleo',
    nome: 'Óleo 900ml',
    categoria: 'Mercearia',
    unidade: 'un',
    estoqueAtual: 3,
    estoqueMinimo: 5,
    custoMedio: 5.5,
    ultimoCusto: 5.5,
    precoVenda: 8,
    ativo: true,
    atualizadoEm: '2026-10-01',
  },
];

const sampleBasketItems: BasketItem[] = [
  { cestaId: 'c_basica', produtoId: 'p_arroz', quantidade: 2 },
  { cestaId: 'c_basica', produtoId: 'p_feijao', quantidade: 3 },
  { cestaId: 'c_basica', produtoId: 'p_oleo', quantidade: 1 },
];

describe('calculateWeightedAverageCost', () => {
  it('calcula média ponderada corretamente quando há estoque positivo', () => {
    // 10 un a R$20 + 10 un a R$24 = 440 / 20 = R$22
    expect(calculateWeightedAverageCost(10, 20, 10, 24)).toBe(22);
  });

  it('usa o novo custo diretamente quando estoque atual é zero ou negativo', () => {
    expect(calculateWeightedAverageCost(0, 18, 5, 25)).toBe(25);
    expect(calculateWeightedAverageCost(-2, 18, 5, 25)).toBe(25);
  });
});

describe('Cestas básicas (custo, montáveis e baixa automática)', () => {
  it('calcula custo da cesta somando custo médio dos componentes', () => {
    // 2*20 + 3*6 + 1*5.5 = 40 + 18 + 5.5 = 63.5
    expect(calculateBasketCost('c_basica', sampleBasketItems, sampleProducts)).toBe(63.5);
  });

  it('calcula quantas cestas podem ser montadas pelo ingrediente limitante', () => {
    // Arroz: 10/2 = 5, Feijão: 20/3 = 6, Óleo: 3/1 = 3 -> gargalo = 3
    expect(calculateBuildableBaskets('c_basica', sampleBasketItems, sampleProducts)).toBe(3);
  });

  it('retorna 0 cestas montáveis se qualquer ingrediente estiver zerado', () => {
    const outOfStock = sampleProducts.map((p) =>
      p.id === 'p_oleo' ? { ...p, estoqueAtual: 0 } : p
    );
    expect(calculateBuildableBaskets('c_basica', sampleBasketItems, outOfStock)).toBe(0);
  });

  it('dá baixa nos ingredientes da cesta e congela custo na venda', () => {
    const result = applySaleToProducts(
      sampleProducts,
      [
        {
          tipo: 'cesta',
          itemId: 'c_basica',
          itemNome: 'Cesta Básica P',
          quantidade: 2,
          precoUnitario: 95,
        },
      ],
      sampleBasketItems,
      '2026-10-05'
    );

    const arroz = result.updatedProducts.find((p) => p.id === 'p_arroz')!;
    const feijao = result.updatedProducts.find((p) => p.id === 'p_feijao')!;
    const oleo = result.updatedProducts.find((p) => p.id === 'p_oleo')!;

    expect(arroz.estoqueAtual).toBe(6); // 10 - 2*2
    expect(feijao.estoqueAtual).toBe(14); // 20 - 2*3
    expect(oleo.estoqueAtual).toBe(1); // 3 - 2*1
    expect(result.custoTotal).toBe(127); // 2 * 63.5
    expect(result.lucroTotal).toBe(63); // 190 - 127
    expect(result.computedItems[0].custoUnitarioSnapshot).toBe(63.5);
  });
});

describe('applyPurchaseToProducts', () => {
  it('atualiza estoque, custo médio e último custo', () => {
    const next = applyPurchaseToProducts(
      sampleProducts,
      [{ produtoId: 'p_arroz', quantidade: 10, custoUnitario: 24 }],
      '2026-10-06'
    );
    const arroz = next.find((p) => p.id === 'p_arroz')!;
    expect(arroz.estoqueAtual).toBe(20);
    expect(arroz.custoMedio).toBe(22);
    expect(arroz.ultimoCusto).toBe(24);
  });
});

describe('Fiado e parcelas', () => {
  const baseInstallment: CreditInstallment = {
    id: 'fp_1',
    vendaId: 'v_1',
    clienteNome: 'Maria Silva',
    clienteTelefone: '11999998888',
    numeroParcela: 1,
    dataPrevista: '2026-10-15',
    valorPrevisto: 100,
    valorPago: 0,
    dataPagamento: '',
    status: 'Pendente',
    cidade: 'Cássia',
  };

  it('identifica status Pendente, Parcial, Atrasado e Pago corretamente', () => {
    expect(computeInstallmentStatus(baseInstallment, '2026-10-10')).toBe('Pendente');
    expect(computeInstallmentStatus(baseInstallment, '2026-10-20')).toBe('Atrasado');

    const partial = applyInstallmentPayment(baseInstallment, 40, '2026-10-10', '2026-10-10');
    expect(partial.valorPago).toBe(40);
    expect(partial.status).toBe('Parcial');

    const paid = applyInstallmentPayment(partial, 60, '2026-10-12', '2026-10-20');
    expect(paid.valorPago).toBe(100);
    expect(paid.status).toBe('Pago');
  });

  it('gera link de lembrete do WhatsApp com DDI 55 e mensagem codificada', () => {
    const url = buildWhatsAppReminderUrl(
      '(11) 99999-8888',
      'Maria Silva',
      60,
      '2026-10-15',
      'CestaGestão'
    );
    expect(url.startsWith('https://wa.me/5511999998888?text=')).toBe(true);
    expect(decodeURIComponent(url)).toContain('Maria Silva');
    expect(decodeURIComponent(url)).toContain('15/10/2026');
  });
});

describe('Sazonalidade, KPIs e Ranking de Lucro', () => {
  const sales: Sale[] = [
    {
      id: 'v1',
      data: '2026-08-12',
      clienteNome: 'João',
      clienteTelefone: '',
      formaPagamento: 'pix',
      valorTotal: 200,
      valorPago: 200,
      custoTotal: 140,
      lucroTotal: 60,
      statusPagamento: 'pago',
      observacao: '',
      origem: 'manual',
      cidade: 'Cássia',
    },
    {
      id: 'v2',
      data: '2026-09-05',
      clienteNome: 'Ana',
      clienteTelefone: '',
      formaPagamento: 'fiado',
      valorTotal: 300,
      valorPago: 100,
      custoTotal: 210,
      lucroTotal: 90,
      statusPagamento: 'parcial',
      observacao: '',
      origem: 'foto',
      cidade: 'Ibiraci',
    },
  ];

  const saleItems: SaleItem[] = [
    {
      id: 'vi1',
      vendaId: 'v1',
      tipo: 'produto',
      itemId: 'p_arroz',
      itemNome: 'Arroz 5kg',
      quantidade: 5,
      precoUnitario: 40,
      custoUnitarioSnapshot: 28,
      subtotal: 200,
      lucroItem: 60,
    },
    {
      id: 'vi2',
      vendaId: 'v2',
      tipo: 'cesta',
      itemId: 'c_basica',
      itemNome: 'Cesta Básica P',
      quantidade: 3,
      precoUnitario: 100,
      custoUnitarioSnapshot: 70,
      subtotal: 300,
      lucroItem: 90,
    },
  ];

  it('agrupa sazonalidade por mês em ordem cronológica', () => {
    const series = computeSeasonalitySeries(sales);
    expect(series).toEqual([
      { yearMonth: '2026-08', faturamento: 200, lucro: 60, vendas: 1 },
      { yearMonth: '2026-09', faturamento: 300, lucro: 90, vendas: 1 },
    ]);
  });

  it('ordena ranking de produtos por lucro líquido', () => {
    const ranking = computeProductProfitRanking(saleItems);
    expect(ranking[0].itemId).toBe('c_basica');
    expect(ranking[0].margemPercent).toBe(30);
    expect(ranking[1].itemId).toBe('p_arroz');
  });

  it('calcula métricas gerais e estoque baixo', () => {
    const metrics = computeDashboardMetrics(sales, [], sampleProducts, null, '2026-10-01');
    expect(metrics.faturamento).toBe(500);
    expect(metrics.lucroLiquido).toBe(150);
    expect(metrics.margemMedia).toBe(30);
    expect(metrics.estoqueBaixoCount).toBe(1); // Óleo 3 <= 5
  });

  it('agrupa formas de pagamento, split cestas vs avulsos e comparação entre meses', () => {
    const breakdown = computePaymentMethodBreakdown(sales);
    expect(breakdown).toHaveLength(2);
    expect(breakdown.find((b) => b.method === 'pix')?.percent).toBe(40);
    expect(breakdown.find((b) => b.method === 'fiado')?.percent).toBe(60);

    const split = computeTypeSplit(saleItems);
    expect(split.cestas).toEqual({ receita: 300, lucro: 90, qtd: 3 });
    expect(split.produtos).toEqual({ receita: 200, lucro: 60, qtd: 5 });

    const cmp = compareMonths(sales, '2026-09', '2026-08');
    expect(cmp.monthA.faturamento).toBe(300);
    expect(cmp.monthB.faturamento).toBe(200);
    expect(cmp.revenueDeltaPct).toBe(50);
    expect(cmp.profitDeltaPct).toBe(50);
  });

  it('agrega clientes, fornecedores e destaques do período', () => {
    const clients = computeClientSummaries(sales, saleItems, [], '2026-10-01');
    expect(clients[0].name).toBe('Ana');
    expect(clients[0].totalSpent).toBe(300);
    expect(clients[0].topItems[0].itemNome).toBe('Cesta Básica P');

    const purchases: Purchase[] = [
      {
        id: 'c1',
        data: '2026-09-01',
        fornecedor: 'Atacadão',
        valorTotal: 400,
        observacao: '',
        origem: 'manual',
      },
    ];
    const purchaseItems: PurchaseItem[] = [
      {
        id: 'ci1',
        compraId: 'c1',
        produtoId: 'p_arroz',
        produtoNome: 'Arroz 5kg',
        quantidade: 20,
        custoUnitario: 20,
        subtotal: 400,
      },
    ];
    const suppliers = computeSupplierSummaries(purchases, purchaseItems);
    expect(suppliers[0].name).toBe('Atacadão');
    expect(suppliers[0].totalPurchased).toBe(400);
    expect(suppliers[0].topItems[0].avgUnitCost).toBe(20);

    const highlights = computePeriodHighlights(sales, saleItems, null);
    expect(highlights.bestSellingByQty?.itemId).toBe('p_arroz');
    expect(highlights.highestProfit?.itemId).toBe('c_basica');
    expect(highlights.worstProduct?.itemId).toBe('p_arroz');
    expect(highlights.bestClient?.name).toBe('Ana');
  });

  it('gera datas predefinidas (30/60/90 dias) por parcela corretamente', () => {
    const sched2x = buildPresetInstallmentSchedule('2026-12-09', 2, 30, 200);
    expect(sched2x).toHaveLength(2);
    expect(sched2x[0]).toMatchObject({
      numeroParcela: 1,
      presetDays: 30,
      dataPrevista: '2027-01-08',
      valorPrevisto: 100,
    });
    expect(sched2x[1]).toMatchObject({
      numeroParcela: 2,
      presetDays: 60,
      dataPrevista: '2027-02-07',
      valorPrevisto: 100,
    });

    const sched3x = buildPresetInstallmentSchedule('2026-12-09', 3, 30, 100);
    expect(sched3x.map((s) => s.presetDays)).toEqual([30, 60, 90]);
    expect(sched3x.reduce((s, x) => s + x.valorPrevisto, 0)).toBe(100);
  });

  it('consolida breakdown por cidade incluindo vendas sem cidade e mescla clientes cadastrados', () => {
    const extraSales: Sale[] = [
      ...sales,
      {
        id: 'v3',
        data: '2026-09-12',
        clienteNome: 'João',
        clienteTelefone: '',
        formaPagamento: 'pix',
        valorTotal: 100,
        valorPago: 100,
        custoTotal: 70,
        lucroTotal: 30,
        statusPagamento: 'pago',
        observacao: '',
        origem: 'manual',
        cidade: '',
      },
    ];
    const openInst: CreditInstallment = {
      id: 'fp_ib',
      vendaId: 'v2',
      clienteNome: 'Ana',
      clienteTelefone: '35999998888',
      numeroParcela: 1,
      dataPrevista: '2026-09-20',
      valorPrevisto: 200,
      valorPago: 0,
      dataPagamento: '',
      status: 'Pendente',
      cidade: 'Ibiraci',
    };

    const cityRows = computeCityBreakdown(
      extraSales,
      [openInst],
      DEFAULT_CITIES,
      null,
      '2026-10-01'
    );
    expect(cityRows.find((r) => r.city === 'Ibiraci')).toMatchObject({
      faturamento: 300,
      lucro: 90,
      aReceber: 200,
      atrasado: 200,
    });
    expect(cityRows.find((r) => r.city === 'Cássia')).toMatchObject({
      faturamento: 200,
      lucro: 60,
    });
    const untagged = cityRows.find((r) => r.isUntagged);
    expect(untagged).toMatchObject({
      label: 'Sem cidade',
      faturamento: 100,
      vendas: 1,
    });

    const registeredClients: ClientRecord[] = [
      {
        id: 'cli_joao',
        nome: 'João',
        telefone: '35999990000',
        cidadeId: 'cid_cassia',
        cidade: 'Cássia',
        observacao: 'Cliente antigo',
        atualizadoEm: '2026-09-12',
      },
      {
        id: 'cli_novo',
        nome: 'Novo Sem Compra',
        telefone: '',
        cidadeId: 'cid_pratapolis',
        cidade: 'Pratápolis',
        observacao: '',
        atualizadoEm: '2026-10-01',
      },
    ];
    const mergedClients = computeClientSummaries(
      extraSales,
      saleItems,
      [openInst],
      '2026-10-01',
      registeredClients,
      DEFAULT_CITIES
    );
    const joao = mergedClients.find((c) => c.name === 'João')!;
    expect(joao.cidadeId).toBe('cid_cassia');
    expect(joao.cidade).toBe('Cássia');
    expect(joao.untaggedSalesCount).toBe(1);
    const novo = mergedClients.find((c) => c.name === 'Novo Sem Compra')!;
    expect(novo.cidadeId).toBe('cid_pratapolis');
    expect(novo.cidade).toBe('Pratápolis');
    expect(novo.salesCount).toBe(0);
  });

  it('isola clientes homônimos por clienteId e agrupa cidades por cidadeId mesmo se renomeada', () => {
    const homonymClients: ClientRecord[] = [
      {
        id: 'cli_maria_cassia',
        nome: 'Maria Aparecida',
        telefone: '35911111111',
        cidadeId: 'cid_cassia',
        cidade: 'Cássia',
        observacao: '',
        atualizadoEm: '2026-12-01',
      },
      {
        id: 'cli_maria_ibiraci',
        nome: 'Maria Aparecida',
        telefone: '35922222222',
        cidadeId: 'cid_ibiraci',
        cidade: 'Ibiraci',
        observacao: '',
        atualizadoEm: '2026-12-01',
      },
    ];
    const homonymSales: Sale[] = [
      {
        id: 'vh_1',
        data: '2026-12-01',
        clienteId: 'cli_maria_cassia',
        clienteNome: 'Maria Aparecida',
        clienteTelefone: '35911111111',
        formaPagamento: 'pix',
        valorTotal: 150,
        valorPago: 150,
        custoTotal: 100,
        lucroTotal: 50,
        statusPagamento: 'pago',
        observacao: '',
        origem: 'manual',
        cidadeId: 'cid_cassia',
        cidade: 'Cassia', // nome antigo sem acento deve consolidar em cid_cassia
      },
      {
        id: 'vh_2',
        data: '2026-12-02',
        clienteId: 'cli_maria_ibiraci',
        clienteNome: 'Maria Aparecida',
        clienteTelefone: '35922222222',
        formaPagamento: 'fiado',
        valorTotal: 300,
        valorPago: 0,
        custoTotal: 200,
        lucroTotal: 100,
        statusPagamento: 'pendente',
        observacao: '',
        origem: 'manual',
        cidadeId: 'cid_ibiraci',
        cidade: 'Ibiraci',
      },
    ];
    const homonymInsts: CreditInstallment[] = [
      {
        id: 'fp_h2',
        vendaId: 'vh_2',
        clienteId: 'cli_maria_ibiraci',
        clienteNome: 'Maria Aparecida',
        clienteTelefone: '35922222222',
        numeroParcela: 1,
        dataPrevista: '2026-12-20',
        valorPrevisto: 300,
        valorPago: 0,
        dataPagamento: '',
        status: 'Pendente',
        cidadeId: 'cid_ibiraci',
        cidade: 'Ibiraci',
      },
    ];

    const summaries = computeClientSummaries(
      homonymSales,
      [],
      homonymInsts,
      '2026-12-09',
      homonymClients,
      DEFAULT_CITIES
    );
    expect(summaries).toHaveLength(2);
    const mariaCassia = summaries.find((c) => c.id === 'cli_maria_cassia')!;
    const mariaIbiraci = summaries.find((c) => c.id === 'cli_maria_ibiraci')!;
    expect(mariaCassia.totalSpent).toBe(150);
    expect(mariaCassia.openCredit).toBe(0);
    expect(mariaIbiraci.totalSpent).toBe(300);
    expect(mariaIbiraci.openCredit).toBe(300);

    const cityRows = computeCityBreakdown(
      homonymSales,
      homonymInsts,
      DEFAULT_CITIES,
      null,
      '2026-12-09'
    );
    expect(cityRows.find((r) => r.cityId === 'cid_cassia')?.faturamento).toBe(150);
    expect(cityRows.find((r) => r.cityId === 'cid_ibiraci')?.faturamento).toBe(300);
  });
});
