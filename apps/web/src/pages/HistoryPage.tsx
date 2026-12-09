import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileSpreadsheet,
  History,
  Printer,
  Search,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  formatCurrency,
  formatDateBR,
  formatMonthLabel,
  formatNumber,
} from '../lib/formatters';
import {
  buildMonthlyClosingCsv,
  buildMonthlyClosingData,
  buildMonthlyClosingHtml,
  downloadCsvFile,
  getAvailableMonths,
  openPrintableReport,
} from '../lib/reports';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState } from '../components/ui/EmptyState';

export function HistoryPage() {
  const { snapshot, settings, showToast } = useApp();
  const [tab, setTab] = useState<'vendas' | 'compras'>('vendas');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const availableMonths = useMemo(
    () => getAvailableMonths(snapshot.sales, snapshot.purchases),
    [snapshot.sales, snapshot.purchases]
  );
  const [selectedMonth, setSelectedMonth] = useState<string>(() => availableMonths[0] ?? 'all');

  const activeClosingPeriod =
    selectedMonth === 'all' || availableMonths.includes(selectedMonth)
      ? selectedMonth
      : availableMonths[0] ?? 'all';

  function handleExportCsv() {
    const data = buildMonthlyClosingData(
      snapshot.sales,
      snapshot.saleItems,
      snapshot.purchases,
      snapshot.installments,
      activeClosingPeriod
    );
    const csv = buildMonthlyClosingCsv(data);
    downloadCsvFile(`fechamento-${activeClosingPeriod}.csv`, csv);
    showToast('Planilha CSV de fechamento exportada.');
  }

  function handlePrintReport() {
    const data = buildMonthlyClosingData(
      snapshot.sales,
      snapshot.saleItems,
      snapshot.purchases,
      snapshot.installments,
      activeClosingPeriod
    );
    const html = buildMonthlyClosingHtml(settings.companyName, data);
    const opened = openPrintableReport(html);
    if (!opened) {
      showToast('Permita pop-ups no navegador para abrir o PDF/Impressão.');
    }
  }

  const filteredSales = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...snapshot.sales]
      .sort((a, b) => b.data.localeCompare(a.data))
      .filter((s) => {
        if (!q) return true;
        return (
          s.clienteNome.toLowerCase().includes(q) ||
          s.formaPagamento.toLowerCase().includes(q) ||
          s.observacao.toLowerCase().includes(q)
        );
      });
  }, [snapshot.sales, search]);

  const filteredPurchases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...snapshot.purchases]
      .sort((a, b) => b.data.localeCompare(a.data))
      .filter((p) => {
        if (!q) return true;
        return (
          p.fornecedor.toLowerCase().includes(q) ||
          p.observacao.toLowerCase().includes(q)
        );
      });
  }, [snapshot.purchases, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
            Histórico Itemizado
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Clique em qualquer venda ou compra para conferir todos os itens, custos e lucros.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setTab('vendas')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === 'vendas'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Vendas ({snapshot.sales.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('compras')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === 'compras'
                ? 'bg-slate-900 text-white dark:bg-emerald-600'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Compras ({snapshot.purchases.length})
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-56 flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === 'vendas' ? 'Buscar por cliente ou forma...' : 'Buscar por fornecedor...'
            }
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs dark:border-slate-800 dark:bg-slate-900"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Mês do fechamento"
            value={activeClosingPeriod}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium dark:border-slate-800 dark:bg-slate-900"
          >
            {availableMonths.map((ym) => (
              <option key={ym} value={ym}>
                Fechamento: {formatMonthLabel(ym)}
              </option>
            ))}
            <option value="all">Fechamento: Todo o período</option>
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
            Exportar CSV (Excel)
          </button>

          <button
            type="button"
            onClick={handlePrintReport}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700"
          >
            <Printer className="h-3.5 w-3.5" />
            Relatório PDF / Imprimir
          </button>
        </div>
      </div>

      {tab === 'vendas' ? (
        filteredSales.length === 0 ? (
          <EmptyState
            icon={<History className="h-6 w-6" />}
            title="Nenhuma venda encontrada"
            description="Registre uma nova venda ou ajuste a busca."
          />
        ) : (
          <div className="space-y-3">
            {filteredSales.map((sale) => {
              const isOpen = expandedId === sale.id;
              const items = snapshot.saleItems.filter((i) => i.vendaId === sale.id);
              return (
                <div
                  key={sale.id}
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : sale.id)}
                    className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-50">
                          {sale.clienteNome}
                        </span>
                        <StatusBadge
                          label={sale.formaPagamento.toUpperCase()}
                          variant={sale.formaPagamento === 'fiado' ? 'amber' : 'slate'}
                        />
                        <StatusBadge
                          label={sale.origem === 'foto' ? 'Via Foto' : 'Manual'}
                          variant="blue"
                        />
                      </div>
                      <p className="text-xs text-slate-500">
                        {formatDateBR(sale.data)} · {items.length} item(ns)
                        {sale.observacao ? ` · ${sale.observacao}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <p className="text-sm font-extrabold tabular-nums">
                          {formatCurrency(sale.valorTotal)}
                        </p>
                        <p className="text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                          Lucro: {formatCurrency(sale.lucroTotal)}
                        </p>
                      </div>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-400" />
                      )}
                    </div>
                  </button>

                  {isOpen ? (
                    <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-950/50">
                      <table className="w-full text-left">
                        <thead>
                          <tr className="text-slate-500">
                            <th className="py-1.5 font-medium">Item</th>
                            <th className="py-1.5 font-medium">Qtd</th>
                            <th className="py-1.5 font-medium">Preço Un.</th>
                            <th className="py-1.5 font-medium">Custo Un.</th>
                            <th className="py-1.5 font-medium text-right">Lucro</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                          {items.map((item) => (
                            <tr key={item.id}>
                              <td className="py-2 font-medium">{item.itemNome}</td>
                              <td className="py-2 tabular-nums">
                                {formatNumber(item.quantidade)}
                              </td>
                              <td className="py-2 tabular-nums">
                                {formatCurrency(item.precoUnitario)}
                              </td>
                              <td className="py-2 tabular-nums text-slate-500">
                                {formatCurrency(item.custoUnitarioSnapshot)}
                              </td>
                              <td className="py-2 text-right font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                                {formatCurrency(item.lucroItem)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      {sale.fotoUrl ? (
                        <a
                          href={sale.fotoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:underline"
                        >
                          Ver foto da anotação no Google Drive
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )
      ) : filteredPurchases.length === 0 ? (
        <EmptyState
          icon={<History className="h-6 w-6" />}
          title="Nenhuma compra encontrada"
          description="Registre uma nova compra para abastecer o estoque."
        />
      ) : (
        <div className="space-y-3">
          {filteredPurchases.map((purchase) => {
            const isOpen = expandedId === purchase.id;
            const items = snapshot.purchaseItems.filter(
              (i) => i.compraId === purchase.id
            );
            return (
              <div
                key={purchase.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : purchase.id)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-50">
                        {purchase.fornecedor}
                      </span>
                      <StatusBadge
                        label={purchase.origem === 'foto' ? 'Via Foto' : 'Manual'}
                        variant="blue"
                      />
                    </div>
                    <p className="text-xs text-slate-500">
                      {formatDateBR(purchase.data)} · {items.length} item(ns)
                      {purchase.observacao ? ` · ${purchase.observacao}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-sm font-extrabold tabular-nums">
                      {formatCurrency(purchase.valorTotal)}
                    </span>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    )}
                  </div>
                </button>

                {isOpen ? (
                  <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-950/50">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="text-slate-500">
                          <th className="py-1.5 font-medium">Produto</th>
                          <th className="py-1.5 font-medium">Qtd</th>
                          <th className="py-1.5 font-medium">Custo Un.</th>
                          <th className="py-1.5 font-medium text-right">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                        {items.map((item) => (
                          <tr key={item.id}>
                            <td className="py-2 font-medium">{item.produtoNome}</td>
                            <td className="py-2 tabular-nums">
                              {formatNumber(item.quantidade)}
                            </td>
                            <td className="py-2 tabular-nums">
                              {formatCurrency(item.custoUnitario)}
                            </td>
                            <td className="py-2 text-right font-semibold tabular-nums">
                              {formatCurrency(item.subtotal)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {purchase.fotoUrl ? (
                      <a
                        href={purchase.fotoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:underline"
                      >
                        Ver foto da nota no Google Drive
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
