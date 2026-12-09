import type {
  CreditInstallment,
  Purchase,
  Sale,
  SaleItem,
} from '../types';
import { computeInstallmentStatus, roundMoney } from './calculations';
import {
  formatCurrency,
  formatDateBR,
  formatMonthLabel,
  formatNumber,
  formatPercent,
  getTodayISO,
} from './formatters';

export interface MonthlyClosingData {
  periodKey: string; // 'YYYY-MM' ou 'all'
  periodLabel: string;
  cityLabel?: string;
  totalSalesCount: number;
  totalRevenue: number;
  totalCost: number;
  totalProfit: number;
  marginPercent: number;
  cashAndPixRevenue: number;
  fiadoRevenue: number;
  totalPurchasesCount: number;
  totalPurchasesValue: number;
  openCreditTotal: number;
  overdueCreditTotal: number;
  sales: Sale[];
  saleItemsByVendaId: Map<string, SaleItem[]>;
}

export function getAvailableMonths(sales: Sale[], purchases: Purchase[]): string[] {
  const months = new Set<string>();
  for (const s of sales) {
    if (s.data && s.data.length >= 7) months.add(s.data.slice(0, 7));
  }
  for (const p of purchases) {
    if (p.data && p.data.length >= 7) months.add(p.data.slice(0, 7));
  }
  return Array.from(months).sort((a, b) => b.localeCompare(a));
}

export function buildMonthlyClosingData(
  sales: Sale[],
  saleItems: SaleItem[],
  purchases: Purchase[],
  installments: CreditInstallment[],
  periodKey: string,
  todayISO = getTodayISO(),
  cityLabel?: string
): MonthlyClosingData {
  const isAll = periodKey === 'all';
  const filteredSales = (
    isAll ? sales : sales.filter((s) => s.data.startsWith(periodKey))
  )
    .slice()
    .sort((a, b) => a.data.localeCompare(b.data));

  const filteredPurchases = isAll
    ? purchases
    : purchases.filter((p) => p.data.startsWith(periodKey));

  const totalRevenue = roundMoney(
    filteredSales.reduce((sum, s) => sum + s.valorTotal, 0)
  );
  const totalCost = roundMoney(
    filteredSales.reduce((sum, s) => sum + s.custoTotal, 0)
  );
  const totalProfit = roundMoney(
    filteredSales.reduce((sum, s) => sum + s.lucroTotal, 0)
  );
  const marginPercent =
    totalRevenue > 0 ? roundMoney((totalProfit / totalRevenue) * 100) : 0;

  const fiadoRevenue = roundMoney(
    filteredSales
      .filter((s) => s.formaPagamento === 'fiado')
      .reduce((sum, s) => sum + s.valorTotal, 0)
  );
  const cashAndPixRevenue = roundMoney(totalRevenue - fiadoRevenue);

  const totalPurchasesValue = roundMoney(
    filteredPurchases.reduce((sum, p) => sum + p.valorTotal, 0)
  );

  let openCreditTotal = 0;
  let overdueCreditTotal = 0;
  const filteredSaleIds = new Set(filteredSales.map((s) => s.id));

  for (const inst of installments) {
    if (!isAll && !filteredSaleIds.has(inst.vendaId)) continue;
    const pending = roundMoney(Math.max(0, inst.valorPrevisto - inst.valorPago));
    if (pending <= 0.01) continue;
    openCreditTotal = roundMoney(openCreditTotal + pending);
    if (computeInstallmentStatus(inst, todayISO) === 'Atrasado') {
      overdueCreditTotal = roundMoney(overdueCreditTotal + pending);
    }
  }

  const saleItemsByVendaId = new Map<string, SaleItem[]>();
  for (const item of saleItems) {
    if (!filteredSaleIds.has(item.vendaId)) continue;
    const list = saleItemsByVendaId.get(item.vendaId) ?? [];
    list.push(item);
    saleItemsByVendaId.set(item.vendaId, list);
  }

  return {
    periodKey,
    periodLabel: isAll ? 'Todo o Período' : formatMonthLabel(periodKey),
    cityLabel,
    totalSalesCount: filteredSales.length,
    totalRevenue,
    totalCost,
    totalProfit,
    marginPercent,
    cashAndPixRevenue,
    fiadoRevenue,
    totalPurchasesCount: filteredPurchases.length,
    totalPurchasesValue,
    openCreditTotal,
    overdueCreditTotal,
    sales: filteredSales,
    saleItemsByVendaId,
  };
}

function csvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(';') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function fmtDec(value: number): string {
  return roundMoney(value).toFixed(2).replace('.', ',');
}

export function buildMonthlyClosingCsv(data: MonthlyClosingData): string {
  const rows: string[] = [];
  const pushRow = (cols: Array<string | number>) => {
    rows.push(cols.map(csvCell).join(';'));
  };

  pushRow([
    'Fechamento Mensal - CestaGestão',
    data.periodLabel,
    data.cityLabel ? `Frente: ${data.cityLabel}` : 'Todas as Cidades',
  ]);
  pushRow([]);
  pushRow(['Indicador', 'Valor']);
  pushRow(['Quantidade de Vendas', data.totalSalesCount]);
  pushRow(['Faturamento Total (R$)', fmtDec(data.totalRevenue)]);
  pushRow(['Custo dos Produtos/Cestas (R$)', fmtDec(data.totalCost)]);
  pushRow(['Lucro Líquido (R$)', fmtDec(data.totalProfit)]);
  pushRow(['Margem Média (%)', data.marginPercent.toFixed(1).replace('.', ',')]);
  pushRow(['Vendas à Vista/Pix/Cartão (R$)', fmtDec(data.cashAndPixRevenue)]);
  pushRow(['Vendas Fiado (R$)', fmtDec(data.fiadoRevenue)]);
  pushRow(['Compras Registradas', data.totalPurchasesCount]);
  pushRow(['Total em Compras (R$)', fmtDec(data.totalPurchasesValue)]);
  pushRow(['Fiado em Aberto do Período (R$)', fmtDec(data.openCreditTotal)]);
  pushRow(['Fiado em Atraso do Período (R$)', fmtDec(data.overdueCreditTotal)]);
  pushRow([]);
  pushRow([
    'Data',
    'Cidade',
    'Cliente',
    'Forma Pagamento',
    'Status',
    'Item',
    'Tipo',
    'Qtd',
    'Preço Un. (R$)',
    'Custo Un. (R$)',
    'Subtotal (R$)',
    'Lucro Item (R$)',
  ]);

  for (const sale of data.sales) {
    const items = data.saleItemsByVendaId.get(sale.id) ?? [];
    const saleCity = sale.cidade || 'Sem cidade';
    if (items.length === 0) {
      pushRow([
        formatDateBR(sale.data),
        saleCity,
        sale.clienteNome,
        sale.formaPagamento,
        sale.statusPagamento,
        '-',
        '-',
        0,
        '0,00',
        '0,00',
        fmtDec(sale.valorTotal),
        fmtDec(sale.lucroTotal),
      ]);
      continue;
    }
    for (const item of items) {
      pushRow([
        formatDateBR(sale.data),
        saleCity,
        sale.clienteNome,
        sale.formaPagamento,
        sale.statusPagamento,
        item.itemNome,
        item.tipo,
        item.quantidade,
        fmtDec(item.precoUnitario),
        fmtDec(item.custoUnitarioSnapshot),
        fmtDec(item.subtotal),
        fmtDec(item.lucroItem),
      ]);
    }
  }

  // BOM UTF-8 garante acentuação correta ao abrir direto no Excel Windows
  return `\uFEFF${rows.join('\r\n')}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildMonthlyClosingHtml(
  companyName: string,
  data: MonthlyClosingData
): string {
  const safeCompany = escapeHtml(companyName || 'CestaGestão');
  const safePeriod = escapeHtml(data.periodLabel);
  const safeCity = data.cityLabel ? escapeHtml(data.cityLabel) : 'Todas as Cidades';

  const salesRowsHtml = data.sales
    .map((sale) => {
      const items = data.saleItemsByVendaId.get(sale.id) ?? [];
      const summaryText = items
        .map((i) => `${formatNumber(i.quantidade)}x ${escapeHtml(i.itemNome)}`)
        .join(', ');
      const saleCity = escapeHtml(sale.cidade || 'Sem cidade');
      return `
        <tr>
          <td>${escapeHtml(formatDateBR(sale.data))}</td>
          <td>
            <strong>${escapeHtml(sale.clienteNome)}</strong> <span class="sub">(${saleCity})</span>
            ${summaryText ? `<div class="sub">${summaryText}</div>` : ''}
          </td>
          <td>${escapeHtml(sale.formaPagamento.toUpperCase())}</td>
          <td class="num">${escapeHtml(formatCurrency(sale.valorTotal))}</td>
          <td class="num profit">${escapeHtml(formatCurrency(sale.lucroTotal))}</td>
        </tr>
      `;
    })
    .join('');

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Fechamento ${safePeriod} — ${safeCompany}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: Inter, system-ui, -apple-system, sans-serif; color: #0f172a; margin: 28px; font-size: 13px; }
    header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #059669; padding-bottom: 12px; margin-bottom: 20px; }
    h1 { margin: 0; font-size: 20px; }
    .meta { color: #475569; font-size: 12px; margin-top: 4px; }
    .btn-print { background: #059669; color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; font-weight: 600; cursor: pointer; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 22px; }
    .card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; background: #f8fafc; }
    .card .lbl { font-size: 11px; color: #64748b; }
    .card .val { font-size: 17px; font-weight: 700; margin-top: 4px; }
    .profit { color: #047857; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 8px 6px; text-align: left; vertical-align: top; }
    th { font-size: 11px; text-transform: uppercase; color: #475569; background: #f8fafc; }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
    .sub { font-size: 11px; color: #64748b; margin-top: 2px; }
    @media print { .btn-print { display: none; } body { margin: 12px; } }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>${safeCompany} — Fechamento (${safePeriod})</h1>
      <div class="meta">Frente: ${safeCity} · Gerado em ${escapeHtml(formatDateBR(getTodayISO()))} · ${data.totalSalesCount} venda(s) e ${data.totalPurchasesCount} compra(s)</div>
    </div>
    <button class="btn-print" onclick="window.print()">Imprimir / Salvar PDF</button>
  </header>

  <section class="grid">
    <div class="card">
      <div class="lbl">Faturamento</div>
      <div class="val">${escapeHtml(formatCurrency(data.totalRevenue))}</div>
    </div>
    <div class="card">
      <div class="lbl">Lucro Líquido (${escapeHtml(formatPercent(data.marginPercent))})</div>
      <div class="val profit">${escapeHtml(formatCurrency(data.totalProfit))}</div>
    </div>
    <div class="card">
      <div class="lbl">Compras de Estoque</div>
      <div class="val">${escapeHtml(formatCurrency(data.totalPurchasesValue))}</div>
    </div>
    <div class="card">
      <div class="lbl">Fiado em Aberto</div>
      <div class="val">${escapeHtml(formatCurrency(data.openCreditTotal))}</div>
    </div>
  </section>

  <table>
    <thead>
      <tr>
        <th>Data</th>
        <th>Cliente & Itens</th>
        <th>Pagamento</th>
        <th class="num">Total</th>
        <th class="num">Lucro</th>
      </tr>
    </thead>
    <tbody>
      ${salesRowsHtml || '<tr><td colspan="5">Nenhuma venda registrada neste período.</td></tr>'}
    </tbody>
  </table>
</body>
</html>`;
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function openPrintableReport(htmlContent: string): boolean {
  const popup = window.open('', '_blank', 'width=960,height=720');
  if (!popup) return false;
  popup.document.open();
  popup.document.write(htmlContent);
  popup.document.close();
  return true;
}
