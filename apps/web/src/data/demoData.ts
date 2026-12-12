import type {
  AppSnapshot,
  Basket,
  BasketItem,
  ClientRecord,
  CreditInstallment,
  OcrExtractionResult,
  Product,
  Purchase,
  PurchaseItem,
  Sale,
  SaleItem,
} from '../types';
import { applySaleToProducts, roundMoney } from '../lib/calculations';
import { DEFAULT_CITIES } from '../lib/cities';

function offsetMonthISO(monthsAgo: number, day: number): string {
  const base = new Date();
  const d = new Date(base.getFullYear(), base.getMonth() - monthsAgo, day);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

function offsetDayISO(daysDelta: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysDelta);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export function createDemoSnapshot(): AppSnapshot {
  const initialProducts: Product[] = [
    {
      id: 'prod_arroz_5',
      nome: 'Arroz Tipo 1 (5kg)',
      categoria: 'Grãos',
      unidade: 'un',
      estoqueAtual: 42,
      estoqueMinimo: 15,
      custoMedio: 21.5,
      ultimoCusto: 22.0,
      precoVenda: 29.9,
      ativo: true,
      atualizadoEm: offsetDayISO(-2),
    },
    {
      id: 'prod_feijao_1',
      nome: 'Feijão Carioca (1kg)',
      categoria: 'Grãos',
      unidade: 'un',
      estoqueAtual: 68,
      estoqueMinimo: 25,
      custoMedio: 6.2,
      ultimoCusto: 6.5,
      precoVenda: 9.5,
      ativo: true,
      atualizadoEm: offsetDayISO(-2),
    },
    {
      id: 'prod_oleo_900',
      nome: 'Óleo de Soja (900ml)',
      categoria: 'Mercearia',
      unidade: 'un',
      estoqueAtual: 11,
      estoqueMinimo: 15,
      custoMedio: 5.4,
      ultimoCusto: 5.8,
      precoVenda: 8.2,
      ativo: true,
      atualizadoEm: offsetDayISO(-3),
    },
    {
      id: 'prod_acucar_5',
      nome: 'Açúcar Cristal (5kg)',
      categoria: 'Mercearia',
      unidade: 'un',
      estoqueAtual: 26,
      estoqueMinimo: 10,
      custoMedio: 15.0,
      ultimoCusto: 15.2,
      precoVenda: 21.0,
      ativo: true,
      atualizadoEm: offsetDayISO(-5),
    },
    {
      id: 'prod_cafe_500',
      nome: 'Café Torrado (500g)',
      categoria: 'Matinais',
      unidade: 'un',
      estoqueAtual: 14,
      estoqueMinimo: 18,
      custoMedio: 14.5,
      ultimoCusto: 15.8,
      precoVenda: 22.5,
      ativo: true,
      atualizadoEm: offsetDayISO(-1),
    },
    {
      id: 'prod_macarrao_500',
      nome: 'Macarrão Espaguete (500g)',
      categoria: 'Massas',
      unidade: 'un',
      estoqueAtual: 54,
      estoqueMinimo: 20,
      custoMedio: 3.1,
      ultimoCusto: 3.2,
      precoVenda: 5.2,
      ativo: true,
      atualizadoEm: offsetDayISO(-4),
    },
    {
      id: 'prod_farinha_1',
      nome: 'Farinha de Trigo (1kg)',
      categoria: 'Mercearia',
      unidade: 'un',
      estoqueAtual: 30,
      estoqueMinimo: 12,
      custoMedio: 3.9,
      ultimoCusto: 4.0,
      precoVenda: 6.5,
      ativo: true,
      atualizadoEm: offsetDayISO(-6),
    },
    {
      id: 'prod_molho_300',
      nome: 'Molho de Tomate (300g)',
      categoria: 'Conservas',
      unidade: 'un',
      estoqueAtual: 60,
      estoqueMinimo: 20,
      custoMedio: 1.85,
      ultimoCusto: 1.9,
      precoVenda: 3.5,
      ativo: true,
      atualizadoEm: offsetDayISO(-6),
    },
    {
      id: 'prod_sal_1',
      nome: 'Sal Refinado (1kg)',
      categoria: 'Temperos',
      unidade: 'un',
      estoqueAtual: 35,
      estoqueMinimo: 10,
      custoMedio: 1.9,
      ultimoCusto: 2.0,
      precoVenda: 3.5,
      ativo: true,
      atualizadoEm: offsetDayISO(-10),
    },
    {
      id: 'prod_sabao_barra',
      nome: 'Sabão em Barra (5 un)',
      categoria: 'Limpeza',
      unidade: 'pct',
      estoqueAtual: 8,
      estoqueMinimo: 10,
      custoMedio: 7.4,
      ultimoCusto: 7.6,
      precoVenda: 12.0,
      ativo: true,
      atualizadoEm: offsetDayISO(-3),
    },
  ];

  const baskets: Basket[] = [
    {
      id: 'cesta_p',
      nome: 'Cesta Básica Econômica (P)',
      descricao: 'Essenciais para 1–2 pessoas (9 itens)',
      precoVenda: 89.0,
      ativo: true,
    },
    {
      id: 'cesta_m',
      nome: 'Cesta Básica Família (M)',
      descricao: 'Kit completo mais vendido do mês (14 itens)',
      precoVenda: 138.0,
      ativo: true,
    },
    {
      id: 'cesta_g',
      nome: 'Cesta Super Completa (G)',
      descricao: 'Alimentos + café + limpeza reforçada (21 itens)',
      precoVenda: 198.0,
      ativo: true,
    },
  ];

  const basketItems: BasketItem[] = [
    // Cesta P
    { cestaId: 'cesta_p', produtoId: 'prod_arroz_5', quantidade: 1 },
    { cestaId: 'cesta_p', produtoId: 'prod_feijao_1', quantidade: 2 },
    { cestaId: 'cesta_p', produtoId: 'prod_oleo_900', quantidade: 1 },
    { cestaId: 'cesta_p', produtoId: 'prod_macarrao_500', quantidade: 2 },
    { cestaId: 'cesta_p', produtoId: 'prod_molho_300', quantidade: 2 },
    { cestaId: 'cesta_p', produtoId: 'prod_sal_1', quantidade: 1 },
    // Cesta M
    { cestaId: 'cesta_m', produtoId: 'prod_arroz_5', quantidade: 2 },
    { cestaId: 'cesta_m', produtoId: 'prod_feijao_1', quantidade: 3 },
    { cestaId: 'cesta_m', produtoId: 'prod_oleo_900', quantidade: 2 },
    { cestaId: 'cesta_m', produtoId: 'prod_acucar_5', quantidade: 1 },
    { cestaId: 'cesta_m', produtoId: 'prod_cafe_500', quantidade: 1 },
    { cestaId: 'cesta_m', produtoId: 'prod_macarrao_500', quantidade: 2 },
    { cestaId: 'cesta_m', produtoId: 'prod_molho_300', quantidade: 2 },
    { cestaId: 'cesta_m', produtoId: 'prod_sal_1', quantidade: 1 },
    // Cesta G
    { cestaId: 'cesta_g', produtoId: 'prod_arroz_5', quantidade: 3 },
    { cestaId: 'cesta_g', produtoId: 'prod_feijao_1', quantidade: 4 },
    { cestaId: 'cesta_g', produtoId: 'prod_oleo_900', quantidade: 3 },
    { cestaId: 'cesta_g', produtoId: 'prod_acucar_5', quantidade: 1 },
    { cestaId: 'cesta_g', produtoId: 'prod_cafe_500', quantidade: 2 },
    { cestaId: 'cesta_g', produtoId: 'prod_macarrao_500', quantidade: 3 },
    { cestaId: 'cesta_g', produtoId: 'prod_farinha_1', quantidade: 2 },
    { cestaId: 'cesta_g', produtoId: 'prod_molho_300', quantidade: 2 },
    { cestaId: 'cesta_g', produtoId: 'prod_sabao_barra', quantidade: 1 },
  ];

  const purchases: Purchase[] = [
    {
      id: 'comp_1',
      data: offsetMonthISO(2, 4),
      fornecedor: 'Atacadão Distribuidora',
      valorTotal: 1580.0,
      observacao: 'Reposição mensal de grãos e óleo',
      origem: 'foto',
    },
    {
      id: 'comp_2',
      data: offsetMonthISO(1, 7),
      fornecedor: 'Assaí Atacadista',
      valorTotal: 1126.0,
      observacao: 'Compra quinzenal de café, açúcar e massas',
      origem: 'manual',
    },
    {
      id: 'comp_3',
      data: offsetDayISO(-5),
      fornecedor: 'Distribuidora São Jorge',
      valorTotal: 896.0,
      observacao: 'Reforço de estoque para pico do mês',
      origem: 'foto',
    },
  ];

  const purchaseItems: PurchaseItem[] = [
    {
      id: 'ci_1',
      compraId: 'comp_1',
      produtoId: 'prod_arroz_5',
      produtoNome: 'Arroz Tipo 1 (5kg)',
      quantidade: 40,
      custoUnitario: 21.0,
      subtotal: 840.0,
    },
    {
      id: 'ci_2',
      compraId: 'comp_1',
      produtoId: 'prod_feijao_1',
      produtoNome: 'Feijão Carioca (1kg)',
      quantidade: 80,
      custoUnitario: 6.0,
      subtotal: 480.0,
    },
    {
      id: 'ci_3',
      compraId: 'comp_1',
      produtoId: 'prod_oleo_900',
      produtoNome: 'Óleo de Soja (900ml)',
      quantidade: 50,
      custoUnitario: 5.2,
      subtotal: 260.0,
    },
    {
      id: 'ci_4',
      compraId: 'comp_2',
      produtoId: 'prod_acucar_5',
      produtoNome: 'Açúcar Cristal (5kg)',
      quantidade: 30,
      custoUnitario: 15.2,
      subtotal: 456.0,
    },
    {
      id: 'ci_5',
      compraId: 'comp_2',
      produtoId: 'prod_cafe_500',
      produtoNome: 'Café Torrado (500g)',
      quantidade: 30,
      custoUnitario: 15.8,
      subtotal: 474.0,
    },
    {
      id: 'ci_6',
      compraId: 'comp_2',
      produtoId: 'prod_macarrao_500',
      produtoNome: 'Macarrão Espaguete (500g)',
      quantidade: 60,
      custoUnitario: 3.2,
      subtotal: 196.0,
    },
    {
      id: 'ci_7',
      compraId: 'comp_3',
      produtoId: 'prod_arroz_5',
      produtoNome: 'Arroz Tipo 1 (5kg)',
      quantidade: 24,
      custoUnitario: 22.0,
      subtotal: 528.0,
    },
    {
      id: 'ci_8',
      compraId: 'comp_3',
      produtoId: 'prod_feijao_1',
      produtoNome: 'Feijão Carioca (1kg)',
      quantidade: 40,
      custoUnitario: 6.5,
      subtotal: 260.0,
    },
    {
      id: 'ci_9',
      compraId: 'comp_3',
      produtoId: 'prod_sabao_barra',
      produtoNome: 'Sabão em Barra (5 un)',
      quantidade: 14,
      custoUnitario: 7.7,
      subtotal: 108.0,
    },
  ];

  // Sazonalidade de 6 meses com vendas avulsas, cestas e fiados
  const seedSalesSpec: Array<{
    id: string;
    data: string;
    clienteNome: string;
    clienteTelefone: string;
    cidade: string;
    formaPagamento: Sale['formaPagamento'];
    origem: Sale['origem'];
    observacao: string;
    items: Array<{
      tipo: 'produto' | 'cesta';
      itemId: string;
      itemNome: string;
      quantidade: number;
      precoUnitario: number;
    }>;
    fiado?: Array<{ dataPrevista: string; valorPrevisto: number; valorPago: number; dataPagamento: string }>;
  }> = [
    {
      id: 'vnd_1',
      data: offsetMonthISO(5, 8),
      clienteNome: 'Mercadinho Esperança',
      clienteTelefone: '35988112233',
      cidade: 'Cássia',
      formaPagamento: 'pix',
      origem: 'manual',
      observacao: 'Pedido quinzenal',
      items: [
        { tipo: 'cesta', itemId: 'cesta_m', itemNome: 'Cesta Básica Família (M)', quantidade: 4, precoUnitario: 138 },
        { tipo: 'produto', itemId: 'prod_arroz_5', itemNome: 'Arroz Tipo 1 (5kg)', quantidade: 5, precoUnitario: 29.9 },
      ],
    },
    {
      id: 'vnd_2',
      data: offsetMonthISO(5, 21),
      clienteNome: 'Carlos Eduardo',
      clienteTelefone: '35991234567',
      cidade: 'Ibiraci',
      formaPagamento: 'dinheiro',
      origem: 'foto',
      observacao: 'Anotação de caderno',
      items: [
        { tipo: 'cesta', itemId: 'cesta_p', itemNome: 'Cesta Básica Econômica (P)', quantidade: 3, precoUnitario: 89 },
        { tipo: 'produto', itemId: 'prod_cafe_500', itemNome: 'Café Torrado (500g)', quantidade: 4, precoUnitario: 22.5 },
      ],
    },
    {
      id: 'vnd_3',
      data: offsetMonthISO(4, 10),
      clienteNome: 'Construtora Silva Ltda',
      clienteTelefone: '35987654321',
      cidade: 'Delfinópolis',
      formaPagamento: 'pix',
      origem: 'manual',
      observacao: 'Cestas para equipe da obra',
      items: [
        { tipo: 'cesta', itemId: 'cesta_m', itemNome: 'Cesta Básica Família (M)', quantidade: 6, precoUnitario: 135 },
      ],
    },
    {
      id: 'vnd_4',
      data: offsetMonthISO(4, 24),
      clienteNome: 'Dona Lúcia Mendes',
      clienteTelefone: '35977445566',
      cidade: 'Pratápolis',
      formaPagamento: 'cartao',
      origem: 'foto',
      observacao: '',
      items: [
        { tipo: 'cesta', itemId: 'cesta_g', itemNome: 'Cesta Super Completa (G)', quantidade: 2, precoUnitario: 198 },
        { tipo: 'produto', itemId: 'prod_acucar_5', itemNome: 'Açúcar Cristal (5kg)', quantidade: 3, precoUnitario: 21 },
      ],
    },
    {
      id: 'vnd_5',
      data: offsetMonthISO(3, 6),
      clienteNome: 'Oficina Central',
      clienteTelefone: '35996543210',
      cidade: 'Cássia',
      formaPagamento: 'pix',
      origem: 'manual',
      observacao: 'Vale alimentação dos funcionários',
      items: [
        { tipo: 'cesta', itemId: 'cesta_m', itemNome: 'Cesta Básica Família (M)', quantidade: 8, precoUnitario: 138 },
        { tipo: 'cesta', itemId: 'cesta_p', itemNome: 'Cesta Básica Econômica (P)', quantidade: 3, precoUnitario: 89 },
      ],
    },
    {
      id: 'vnd_6',
      data: offsetMonthISO(3, 19),
      clienteNome: 'Roberto Almeida',
      clienteTelefone: '35993334444',
      cidade: 'Ibiraci',
      formaPagamento: 'fiado',
      origem: 'foto',
      observacao: 'Quitado em dia',
      items: [
        { tipo: 'cesta', itemId: 'cesta_g', itemNome: 'Cesta Super Completa (G)', quantidade: 2, precoUnitario: 198 },
      ],
      fiado: [
        { dataPrevista: offsetMonthISO(2, 5), valorPrevisto: 396, valorPago: 396, dataPagamento: offsetMonthISO(2, 5) },
      ],
    },
    {
      id: 'vnd_7',
      data: offsetMonthISO(2, 9),
      clienteNome: 'Igreja Comunidade Viva',
      clienteTelefone: '35992221111',
      cidade: 'Cássia',
      formaPagamento: 'pix',
      origem: 'manual',
      observacao: 'Ação social mensal',
      items: [
        { tipo: 'cesta', itemId: 'cesta_p', itemNome: 'Cesta Básica Econômica (P)', quantidade: 10, precoUnitario: 87 },
        { tipo: 'cesta', itemId: 'cesta_m', itemNome: 'Cesta Básica Família (M)', quantidade: 5, precoUnitario: 138 },
      ],
    },
    {
      id: 'vnd_8',
      data: offsetMonthISO(2, 22),
      clienteNome: 'Fernanda Costa',
      clienteTelefone: '35985556677',
      cidade: 'Delfinópolis',
      formaPagamento: 'dinheiro',
      origem: 'foto',
      observacao: '',
      items: [
        { tipo: 'produto', itemId: 'prod_arroz_5', itemNome: 'Arroz Tipo 1 (5kg)', quantidade: 8, precoUnitario: 29.9 },
        { tipo: 'produto', itemId: 'prod_feijao_1', itemNome: 'Feijão Carioca (1kg)', quantidade: 12, precoUnitario: 9.5 },
        { tipo: 'produto', itemId: 'prod_oleo_900', itemNome: 'Óleo de Soja (900ml)', quantidade: 6, precoUnitario: 8.2 },
      ],
    },
    {
      id: 'vnd_9',
      data: offsetMonthISO(1, 5),
      clienteNome: 'Transportadora Rápido Sul',
      clienteTelefone: '35981119999',
      cidade: 'Pratápolis',
      formaPagamento: 'pix',
      origem: 'manual',
      observacao: 'Pico início de mês',
      items: [
        { tipo: 'cesta', itemId: 'cesta_g', itemNome: 'Cesta Super Completa (G)', quantidade: 7, precoUnitario: 198 },
        { tipo: 'cesta', itemId: 'cesta_m', itemNome: 'Cesta Básica Família (M)', quantidade: 6, precoUnitario: 138 },
      ],
    },
    {
      id: 'vnd_10',
      data: offsetMonthISO(1, 16),
      clienteNome: 'Mariana Oliveira',
      clienteTelefone: '35994448888',
      cidade: 'Ibiraci',
      formaPagamento: 'fiado',
      origem: 'foto',
      observacao: 'Parcelado em 2x no caderno',
      items: [
        { tipo: 'cesta', itemId: 'cesta_m', itemNome: 'Cesta Básica Família (M)', quantidade: 2, precoUnitario: 138 },
        { tipo: 'produto', itemId: 'prod_cafe_500', itemNome: 'Café Torrado (500g)', quantidade: 2, precoUnitario: 22.5 },
      ],
      fiado: [
        { dataPrevista: offsetDayISO(-8), valorPrevisto: 160.5, valorPago: 100.0, dataPagamento: offsetDayISO(-7) },
        { dataPrevista: offsetDayISO(6), valorPrevisto: 160.5, valorPago: 0, dataPagamento: '' },
      ],
    },
    {
      id: 'vnd_11',
      data: offsetDayISO(-11),
      clienteNome: 'José Ferreira',
      clienteTelefone: '35997776655',
      cidade: 'Delfinópolis',
      formaPagamento: 'fiado',
      origem: 'foto',
      observacao: 'Combinou pagar no 5º dia útil',
      items: [
        { tipo: 'cesta', itemId: 'cesta_g', itemNome: 'Cesta Super Completa (G)', quantidade: 1, precoUnitario: 198 },
        { tipo: 'produto', itemId: 'prod_sabao_barra', itemNome: 'Sabão em Barra (5 un)', quantidade: 2, precoUnitario: 12 },
      ],
      fiado: [
        { dataPrevista: offsetDayISO(-3), valorPrevisto: 222, valorPago: 0, dataPagamento: '' },
      ],
    },
    {
      id: 'vnd_12',
      data: offsetDayISO(-4),
      clienteNome: 'Padaria Pão Quente',
      clienteTelefone: '35983332211',
      cidade: 'Pratápolis',
      formaPagamento: 'pix',
      origem: 'manual',
      observacao: 'Compra avulsa semanal',
      items: [
        { tipo: 'produto', itemId: 'prod_farinha_1', itemNome: 'Farinha de Trigo (1kg)', quantidade: 15, precoUnitario: 6.5 },
        { tipo: 'produto', itemId: 'prod_acucar_5', itemNome: 'Açúcar Cristal (5kg)', quantidade: 6, precoUnitario: 21 },
        { tipo: 'produto', itemId: 'prod_oleo_900', itemNome: 'Óleo de Soja (900ml)', quantidade: 8, precoUnitario: 8.2 },
      ],
    },
    {
      id: 'vnd_13',
      data: offsetDayISO(-1),
      clienteNome: 'Patrícia Santos',
      clienteTelefone: '35995551234',
      cidade: 'Cássia',
      formaPagamento: 'fiado',
      origem: 'foto',
      observacao: 'Entrega residencial',
      items: [
        { tipo: 'cesta', itemId: 'cesta_m', itemNome: 'Cesta Básica Família (M)', quantidade: 1, precoUnitario: 138 },
        { tipo: 'produto', itemId: 'prod_arroz_5', itemNome: 'Arroz Tipo 1 (5kg)', quantidade: 2, precoUnitario: 29.9 },
      ],
      fiado: [
        { dataPrevista: offsetDayISO(4), valorPrevisto: 197.8, valorPago: 0, dataPagamento: '' },
      ],
    },
  ];

  // Calcula lucros históricos sem alterar o estoque inicial realista cadastrado acima
  const cityIdByName = new Map(DEFAULT_CITIES.map((c) => [c.nome, c.id]));
  const sales: Sale[] = [];
  const saleItems: SaleItem[] = [];
  const installments: CreditInstallment[] = [];

  seedSalesSpec.forEach((spec, specIdx) => {
    const clientId = `cli_${specIdx + 1}`;
    const cidadeId = cityIdByName.get(spec.cidade) ?? '';
    const applied = applySaleToProducts(initialProducts, spec.items, basketItems, spec.data);
    const valorTotal = roundMoney(
      applied.computedItems.reduce((sum, item) => sum + item.subtotal, 0)
    );

    let valorPago = valorTotal;
    let statusPagamento: Sale['statusPagamento'] = 'pago';

    if (spec.formaPagamento === 'fiado' && spec.fiado) {
      valorPago = roundMoney(spec.fiado.reduce((s, p) => s + p.valorPago, 0));
      if (valorPago <= 0) statusPagamento = 'pendente';
      else if (valorPago + 0.01 < valorTotal) statusPagamento = 'parcial';
      else statusPagamento = 'pago';

      spec.fiado.forEach((p, idx) => {
        const today = offsetDayISO(0);
        let status: CreditInstallment['status'] = 'Pendente';
        if (p.valorPago + 0.01 >= p.valorPrevisto) status = 'Pago';
        else if (p.dataPrevista < today) status = 'Atrasado';
        else if (p.valorPago > 0) status = 'Parcial';

        installments.push({
          id: `fp_${spec.id}_${idx + 1}`,
          vendaId: spec.id,
          clienteId: clientId,
          clienteNome: spec.clienteNome,
          clienteTelefone: spec.clienteTelefone,
          numeroParcela: idx + 1,
          dataPrevista: p.dataPrevista,
          valorPrevisto: roundMoney(p.valorPrevisto),
          valorPago: roundMoney(p.valorPago),
          dataPagamento: p.dataPagamento,
          status,
          cidadeId,
          cidade: spec.cidade,
        });
      });
    }

    sales.push({
      id: spec.id,
      data: spec.data,
      clienteId: clientId,
      clienteNome: spec.clienteNome,
      clienteTelefone: spec.clienteTelefone,
      formaPagamento: spec.formaPagamento,
      valorTotal,
      valorPago,
      custoTotal: applied.custoTotal,
      lucroTotal: applied.lucroTotal,
      statusPagamento,
      observacao: spec.observacao,
      origem: spec.origem,
      cidadeId,
      cidade: spec.cidade,
    });

    applied.computedItems.forEach((item, idx) => {
      saleItems.push({
        id: `vi_${spec.id}_${idx + 1}`,
        vendaId: spec.id,
        ...item,
      });
    });
  });

  const clients: ClientRecord[] = seedSalesSpec.map((spec, idx) => ({
    id: `cli_${idx + 1}`,
    nome: spec.clienteNome,
    telefone: spec.clienteTelefone,
    cidadeId: cityIdByName.get(spec.cidade) ?? '',
    cidade: spec.cidade,
    observacao: spec.observacao,
    atualizadoEm: spec.data,
  }));

  return {
    products: initialProducts,
    baskets,
    basketItems,
    purchases,
    purchaseItems,
    sales,
    saleItems,
    installments,
    clients,
    cities: DEFAULT_CITIES.map((c) => ({ ...c })),
    suppliers: [
      {
        id: 'forn_boa_safra',
        nome: 'Distribuidora Boa Safra',
        telefone: '(35) 99876-5432',
        observacao: 'Consignado: acerto quando quiser',
        ativo: true,
        atualizadoEm: offsetDayISO(-5),
      },
    ],
    consignmentMoves: [
      {
        id: 'cmov_demo_arroz',
        registroId: 'csg_demo_1',
        data: offsetDayISO(-5),
        tipo: 'retirada',
        fornecedorId: 'forn_boa_safra',
        fornecedorNome: 'Distribuidora Boa Safra',
        produtoId: 'prod_arroz_5',
        produtoNome: 'Arroz Tipo 1 (5kg)',
        quantidade: 30,
        precoRepasse: 20,
        valorDevido: 0,
        vendaId: '',
        loteId: 'cmov_demo_arroz',
        observacao: 'Exemplo de retirada consignada',
      },
      {
        id: 'cmov_demo_feijao',
        registroId: 'csg_demo_1',
        data: offsetDayISO(-5),
        tipo: 'retirada',
        fornecedorId: 'forn_boa_safra',
        fornecedorNome: 'Distribuidora Boa Safra',
        produtoId: 'prod_feijao_1',
        produtoNome: 'Feijão Carioca (1kg)',
        quantidade: 20,
        precoRepasse: 6.5,
        valorDevido: 0,
        vendaId: '',
        loteId: 'cmov_demo_feijao',
        observacao: 'Exemplo de retirada consignada',
      },
    ],
    settlements: [],
  };
}

/**
 * Simula a resposta da IA Gemini Vision no Modo Demo para que o usuário teste
 * o fluxo completo de leitura de foto e tela de revisão sem precisar de API Key.
 */
export function simulateDemoOcrExtraction(
  mode: 'venda' | 'compra',
  products: Product[],
  baskets: Basket[]
): OcrExtractionResult {
  const today = offsetDayISO(0);
  if (mode === 'compra') {
    const arroz = products[0];
    const feijao = products[1];
    const oleo = products[2];
    const items = [
      {
        matchedType: 'produto' as const,
        matchedId: arroz?.id ?? '',
        rawName: arroz?.nome ?? 'Arroz 5kg',
        quantity: 20,
        unitPrice: 21.8,
        confidence: 0.96,
      },
      {
        matchedType: 'produto' as const,
        matchedId: feijao?.id ?? '',
        rawName: feijao?.nome ?? 'Feijão 1kg',
        quantity: 30,
        unitPrice: 6.3,
        confidence: 0.93,
      },
      {
        matchedType: 'produto' as const,
        matchedId: oleo?.id ?? '',
        rawName: oleo?.nome ?? 'Óleo 900ml',
        quantity: 24,
        unitPrice: 5.5,
        confidence: 0.91,
      },
    ];
    const total = roundMoney(items.reduce((s, i) => s + i.quantity * i.unitPrice, 0));
    return {
      mode: 'compra',
      date: today,
      partyName: 'Atacadão Distribuidora',
      partyPhone: '',
      paymentMethod: 'pix',
      totalAmount: total,
      paidAmount: total,
      dueDates: [],
      notes: 'Leitura simulada no Modo Demo — revise os itens antes de confirmar.',
      items,
    };
  }

  const cestaM = baskets[1] ?? baskets[0];
  const cafe = products.find((p) => p.id.includes('cafe')) ?? products[0];
  const items = [
    {
      matchedType: 'cesta' as const,
      matchedId: cestaM?.id ?? '',
      rawName: cestaM?.nome ?? 'Cesta Básica Família (M)',
      quantity: 2,
      unitPrice: cestaM?.precoVenda ?? 138,
      confidence: 0.95,
    },
    {
      matchedType: 'produto' as const,
      matchedId: cafe?.id ?? '',
      rawName: cafe?.nome ?? 'Café 500g',
      quantity: 3,
      unitPrice: cafe?.precoVenda ?? 22.5,
      confidence: 0.89,
    },
    {
      matchedType: 'novo' as const,
      matchedId: '',
      rawName: 'Biscoito Cream Cracker 400g',
      quantity: 2,
      unitPrice: 6.5,
      confidence: 0.86,
    },
  ];
  const total = roundMoney(items.reduce((s, i) => s + i.quantity * i.unitPrice, 0));
  const half = roundMoney(total / 2);
  return {
    mode: 'venda',
    date: today,
    partyName: 'Cláudio Pereira (Anotação Foto)',
    partyPhone: '35998765432',
    city: 'Cássia',
    paymentMethod: 'fiado',
    totalAmount: total,
    paidAmount: 0,
    dueDates: [
      { date: offsetDayISO(10), amount: half },
      { date: offsetDayISO(25), amount: roundMoney(total - half) },
    ],
    notes: 'Leitura simulada no Modo Demo — confira cliente, datas do fiado e preços.',
    items,
  };
}
