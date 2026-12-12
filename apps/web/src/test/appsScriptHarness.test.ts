import { describe, expect, it } from 'vitest';
import { createAppsScriptHarness, DEFAULT_TEST_NOW, TEST_PIN } from './appsScriptHarness';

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

describe('Harness do Code.gs (sanidade)', () => {
  it('syncAll devolve os dados injetados nas abas', () => {
    const h = createAppsScriptHarness({ sheets: { Produtos: baseProducts } });
    const res = h.action('syncAll');
    expect(res.ok).toBe(true);
    expect(res.data.products).toHaveLength(1);
    expect(res.data.products[0]).toMatchObject({ id: 'prod_arroz', estoque_atual: 10, ativo: true });
    expect(res.data.cities.length).toBeGreaterThan(0);
  });

  it('recordPurchase grava compra/itens e aplica custo médio ponderado', () => {
    const h = createAppsScriptHarness({ sheets: { Produtos: baseProducts } });
    const res = h.action('recordPurchase', {
      purchase: { id: 'comp_1', data: '2026-01-15', fornecedor: 'Atacadão' },
      items: [{ produto_id: 'prod_arroz', quantidade: 10, custo_unitario: 30 }],
    });
    expect(res.ok).toBe(true);
    expect(h.readSheet('Compras')).toHaveLength(1);
    expect(h.readSheet('CompraItens')).toHaveLength(1);
    const [product] = h.readSheet('Produtos');
    expect(product.estoque_atual).toBe(20);
    expect(product.custo_medio).toBe(25);
  });

  it('recordSale fiado gera parcela e payInstallment quita', () => {
    const h = createAppsScriptHarness({ sheets: { Produtos: baseProducts } });
    const sale = h.action('recordSale', {
      sale: { id: 'venda_1', data: '2026-01-15', cliente_nome: 'Maria', forma_pagamento: 'fiado' },
      items: [{ tipo: 'produto', item_id: 'prod_arroz', quantidade: 2, preco_unitario: 30 }],
    });
    expect(sale.ok).toBe(true);
    expect(h.readSheet('Vendas')).toHaveLength(1);
    expect(h.readSheet('VendaItens')).toHaveLength(1);
    expect(h.readSheet('Produtos')[0].estoque_atual).toBe(8);
    expect(h.readSheet('Clientes')).toHaveLength(1);

    const [inst] = h.readSheet('FiadoParcelas');
    expect(inst).toMatchObject({ venda_id: 'venda_1', valor_previsto: 60, status: 'pendente' });
    expect(inst.data_prevista).toBe('2026-02-14');

    const paid = h.action('payInstallment', { installmentId: inst.id });
    expect(paid.ok).toBe(true);
    expect(h.readSheet('FiadoParcelas')[0]).toMatchObject({ valor_pago: 60, status: 'pago' });
    expect(h.readSheet('Vendas')[0]).toMatchObject({ valor_pago: 60, status_pagamento: 'pago' });
  });

  it('controla o relógio do script e a expiração do cache', () => {
    const h = createAppsScriptHarness();
    expect(h.evaluate<number>('Date.now()')).toBe(DEFAULT_TEST_NOW);
    expect(h.evaluate<string>('new Date().toISOString()')).toBe(new Date(DEFAULT_TEST_NOW).toISOString());
    h.cache.put('k', 'v', 60);
    h.clock.advanceSeconds(59);
    expect(h.cache.get('k')).toBe('v');
    h.clock.advanceSeconds(1);
    expect(h.cache.get('k')).toBeNull();
  });

  it('setupPlanilha cria as abas numa planilha vazia', () => {
    const h = createAppsScriptHarness({ createSchemaSheets: false });
    h.run('setupPlanilha');
    expect(h.spreadsheet.getSheets().map((s) => s.getName())).toEqual(Object.keys(h.schemas));
    expect(h.readSheet('Cidades').length).toBe(4);
    expect(h.properties.getProperty('APP_PIN')).toBe(TEST_PIN);
  });
});
