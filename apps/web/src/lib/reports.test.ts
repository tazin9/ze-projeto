import { describe, expect, it } from 'vitest';
import {
  buildMonthlyClosingCsv,
  buildMonthlyClosingData,
  buildMonthlyClosingHtml,
  getAvailableMonths,
} from './reports';
import type { CreditInstallment, Purchase, Sale, SaleItem } from '../types';

const sales: Sale[] = [
  {
    id: 'v1',
    data: '2026-11-10',
    clienteNome: 'Maria; Souza',
    clienteTelefone: '11999998888',
    formaPagamento: 'pix',
    valorTotal: 150,
    valorPago: 150,
    custoTotal: 100,
    lucroTotal: 50,
    statusPagamento: 'pago',
    observacao: '',
    origem: 'manual',
    cidade: 'Cássia',
  },
  {
    id: 'v2',
    data: '2026-12-05',
    clienteNome: 'João <Teste>',
    clienteTelefone: '11988887777',
    formaPagamento: 'fiado',
    valorTotal: 200,
    valorPago: 50,
    custoTotal: 140,
    lucroTotal: 60,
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
    tipo: 'cesta',
    itemId: 'c1',
    itemNome: 'Cesta P',
    quantidade: 2,
    precoUnitario: 75,
    custoUnitarioSnapshot: 50,
    subtotal: 150,
    lucroItem: 50,
  },
  {
    id: 'vi2',
    vendaId: 'v2',
    tipo: 'produto',
    itemId: 'p1',
    itemNome: 'Arroz 5kg',
    quantidade: 5,
    precoUnitario: 40,
    custoUnitarioSnapshot: 28,
    subtotal: 200,
    lucroItem: 60,
  },
];

const purchases: Purchase[] = [
  {
    id: 'c1',
    data: '2026-12-02',
    fornecedor: 'Atacadão',
    valorTotal: 420,
    observacao: '',
    origem: 'manual',
  },
];

const installments: CreditInstallment[] = [
  {
    id: 'fp1',
    vendaId: 'v2',
    clienteNome: 'João <Teste>',
    clienteTelefone: '11988887777',
    numeroParcela: 1,
    dataPrevista: '2026-12-06',
    valorPrevisto: 150,
    valorPago: 0,
    dataPagamento: '',
    status: 'Pendente',
    cidade: 'Ibiraci',
  },
];

describe('Relatórios de fechamento mensal (CSV e PDF/HTML)', () => {
  it('lista meses disponíveis em ordem decrescente', () => {
    expect(getAvailableMonths(sales, purchases)).toEqual(['2026-12', '2026-11']);
  });

  it('filtra métricas do mês selecionado corretamente', () => {
    const dec = buildMonthlyClosingData(
      sales,
      saleItems,
      purchases,
      installments,
      '2026-12',
      '2026-12-09'
    );
    expect(dec.totalSalesCount).toBe(1);
    expect(dec.totalRevenue).toBe(200);
    expect(dec.totalProfit).toBe(60);
    expect(dec.totalPurchasesValue).toBe(420);
    expect(dec.openCreditTotal).toBe(150);
    expect(dec.overdueCreditTotal).toBe(150);
  });

  it('gera CSV UTF-8 com BOM, separador ponto-e-vírgula, coluna Cidade e escape de aspas/ponto-e-vírgula', () => {
    const all = buildMonthlyClosingData(
      sales,
      saleItems,
      purchases,
      installments,
      'all',
      '2026-12-09',
      'Ibiraci'
    );
    const csv = buildMonthlyClosingCsv(all);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Frente: Ibiraci');
    expect(csv).toContain('Data;Cidade;Cliente;');
    expect(csv).toContain('Faturamento Total (R$);350,00');
    expect(csv).toContain('Lucro Líquido (R$);110,00');
    expect(csv).toContain('"Maria; Souza"');
  });

  it('gera HTML imprimível com escape XSS, frente selecionada e botão de impressão', () => {
    const all = buildMonthlyClosingData(
      sales,
      saleItems,
      purchases,
      installments,
      'all',
      '2026-12-09',
      'Cássia'
    );
    const html = buildMonthlyClosingHtml('Empresa <Boa>', all);
    expect(html).toContain('Empresa &lt;Boa&gt;');
    expect(html).toContain('Frente: Cássia');
    expect(html).toContain('João &lt;Teste&gt;');
    expect(html).toContain('window.print()');
  });
});
