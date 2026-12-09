import { describe, expect, it } from 'vitest';
import {
  mapBasketToRemote,
  mapProductToRemote,
  mapPurchaseToRemote,
  mapRemoteSnapshotToApp,
  mapSaleToRemote,
} from './storageService';
import type { Basket, BasketItem, NewPurchaseInput, NewSaleInput, Product } from '../types';

describe('Mapeamento snake_case (Apps Script) <-> camelCase (Front-end)', () => {
  it('converte snapshot remoto completo do Code.gs para AppSnapshot', () => {
    const app = mapRemoteSnapshotToApp(
      {
        products: [
          {
            id: 'prod_1',
            nome: 'Arroz 5kg',
            categoria: 'Grãos',
            unidade: 'un',
            estoque_atual: 12,
            estoque_minimo: 5,
            custo_medio: 21.5,
            ultimo_custo: 22.0,
            preco_venda: 29.9,
            ativo: true,
            atualizado_em: '2026-12-09T10:00:00Z',
          },
        ],
        baskets: [
          {
            id: 'cesta_1',
            nome: 'Cesta P',
            descricao: 'Básica',
            preco_venda: 89,
            ativo: true,
          },
        ],
        basketItems: [{ cesta_id: 'cesta_1', produto_id: 'prod_1', quantidade: 2 }],
        purchases: [
          {
            id: 'comp_1',
            data: '2026-12-01',
            fornecedor: 'Atacadão',
            valor_total: 220,
            observacao: 'NF 10',
            origem: 'foto_ia',
            foto_url: 'https://drive.google.com/file/d/abc/view',
          },
        ],
        purchaseItems: [
          {
            id: 'ci_1',
            compra_id: 'comp_1',
            produto_id: 'prod_1',
            produto_nome: 'Arroz 5kg',
            quantidade: 10,
            custo_unitario: 22,
            subtotal: 220,
          },
        ],
        sales: [
          {
            id: 'vnd_1',
            data: '2026-12-05',
            cliente_nome: 'Maria',
            cliente_telefone: '11999998888',
            forma_pagamento: 'fiado',
            valor_total: 100,
            valor_pago: 40,
            custo_total: 70,
            lucro_total: 30,
            status_pagamento: 'parcial',
            observacao: '',
            origem: 'manual',
            foto_url: '',
          },
        ],
        saleItems: [
          {
            id: 'vi_1',
            venda_id: 'vnd_1',
            tipo: 'cesta',
            item_id: 'cesta_1',
            item_nome: 'Cesta P',
            quantidade: 1,
            preco_unitario: 100,
            custo_unitario_snapshot: 70,
            subtotal: 100,
            lucro_item: 30,
          },
        ],
        installments: [
          {
            id: 'parc_1',
            venda_id: 'vnd_1',
            cliente_nome: 'Maria',
            cliente_telefone: '11999998888',
            numero_parcela: 1,
            data_prevista: '2026-12-01',
            valor_previsto: 60,
            valor_pago: 0,
            data_pagamento: '',
            status: 'pendente',
          },
        ],
      },
      '2026-12-09'
    );

    expect(app.products[0]).toMatchObject({
      id: 'prod_1',
      estoqueAtual: 12,
      estoqueMinimo: 5,
      custoMedio: 21.5,
      ultimoCusto: 22.0,
      precoVenda: 29.9,
      ativo: true,
    });
    expect(app.purchases[0]).toMatchObject({
      origem: 'foto',
      valorTotal: 220,
      fotoUrl: 'https://drive.google.com/file/d/abc/view',
    });
    expect(app.sales[0]).toMatchObject({
      clienteNome: 'Maria',
      formaPagamento: 'fiado',
      valorTotal: 100,
      valorPago: 40,
      lucroTotal: 30,
      statusPagamento: 'parcial',
    });
    expect(app.saleItems[0].custoUnitarioSnapshot).toBe(70);
    // Parcela com vencimento 2026-12-01 comparada a hoje 2026-12-09 vira Atrasado
    expect(app.installments[0].status).toBe('Atrasado');
  });

  it('mapeia produto, cesta, compra e venda para formato snake_case esperado pelo Code.gs', () => {
    const prod: Product = {
      id: 'p1',
      nome: 'Feijão',
      categoria: 'Grãos',
      unidade: 'kg',
      estoqueAtual: 10,
      estoqueMinimo: 3,
      custoMedio: 6,
      ultimoCusto: 6.5,
      precoVenda: 9.5,
      ativo: true,
      atualizadoEm: '2026-12-09',
    };
    expect(mapProductToRemote(prod)).toMatchObject({
      estoque_atual: 10,
      estoque_minimo: 3,
      custo_medio: 6,
      ultimo_custo: 6.5,
      preco_venda: 9.5,
    });

    const basket: Basket = {
      id: 'b1',
      nome: 'Cesta M',
      descricao: 'Família',
      precoVenda: 138,
      ativo: true,
    };
    const basketItems: BasketItem[] = [
      { cestaId: 'b1', produtoId: 'p1', quantidade: 3 },
    ];
    expect(mapBasketToRemote(basket, basketItems)).toEqual({
      basket: {
        id: 'b1',
        nome: 'Cesta M',
        descricao: 'Família',
        preco_venda: 138,
        ativo: true,
      },
      items: [{ cesta_id: 'b1', produto_id: 'p1', quantidade: 3 }],
    });

    const purchaseInput: NewPurchaseInput = {
      data: '2026-12-09',
      fornecedor: 'Atacadão',
      observacao: 'Teste',
      origem: 'foto',
      photoBase64: 'abc123',
      photoMimeType: 'image/jpeg',
      items: [
        {
          produtoId: 'p1',
          produtoNome: 'Feijão',
          quantidade: 10,
          custoUnitario: 6.5,
        },
      ],
    };
    expect(mapPurchaseToRemote(purchaseInput)).toEqual({
      purchase: {
        data: '2026-12-09',
        fornecedor: 'Atacadão',
        observacao: 'Teste',
        origem: 'foto',
      },
      photoBase64: 'abc123',
      photoMimeType: 'image/jpeg',
      items: [
        {
          produto_id: 'p1',
          produto_nome: 'Feijão',
          quantidade: 10,
          custo_unitario: 6.5,
        },
      ],
    });

    const saleInput: NewSaleInput = {
      data: '2026-12-09',
      clienteNome: 'João',
      clienteTelefone: '11999990000',
      formaPagamento: 'fiado',
      valorPagoInicial: 50,
      observacao: 'Entrada + 1x',
      origem: 'manual',
      items: [
        {
          tipo: 'cesta',
          itemId: 'b1',
          itemNome: 'Cesta M',
          quantidade: 1,
          precoUnitario: 138,
        },
      ],
      parcelas: [{ dataPrevista: '2027-01-10', valorPrevisto: 88 }],
    };
    expect(mapSaleToRemote(saleInput)).toEqual({
      sale: {
        data: '2026-12-09',
        cliente_nome: 'João',
        cliente_telefone: '11999990000',
        forma_pagamento: 'fiado',
        valor_pago: 50,
        observacao: 'Entrada + 1x',
        origem: 'manual',
      },
      photoBase64: undefined,
      photoMimeType: undefined,
      items: [
        {
          tipo: 'cesta',
          item_id: 'b1',
          item_nome: 'Cesta M',
          quantidade: 1,
          preco_unitario: 138,
        },
      ],
      installments: [
        {
          numero_parcela: 1,
          data_prevista: '2027-01-10',
          valor_previsto: 88,
        },
      ],
    });
  });
});
