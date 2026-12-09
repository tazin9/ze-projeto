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
import { CityBadge } from '../components/ui/CityBadge';
import { EmptyState } from '../components/ui/EmptyState';
import { DetailModal } from '../components/ui/DetailModal';
import {
  filterInstallmentsByCity,
  filterSaleItemsBySales,
  filterSalesByCity,
  normalizeCityKey,
} from '../lib/cities';
import type { PurchaseItem, SaleItem } from '../types';

export function HistoryPage() {
  const { snapshot, settings, showToast, activeCity, activeCityConfig } = useApp();
  const [tab, setTab] = useState<'vendas' | 'compras'>('vendas');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [detailEntry, setDetailEntry] = useState<
    | { kind: 'sale'; item: SaleItem; saleDate: string; party: string }
    | { kind: 'purchase'; item: PurchaseItem; purchaseDate: string; party: string }
    | null
  >(null);

  const scopedSales = useMemo(
    () => filterSalesByCity(snapshot.sales, activeCity, snapshot.cities),
    [snapshot.sales, activeCity, snapshot.cities]
  );

  const scopedSaleItems = useMemo(
    () => filterSaleItemsBySales(snapshot.saleItems, scopedSales),
    [snapshot.saleItems, scopedSales]
  );

  const scopedInstallments = useMemo(
    () => filterInstallmentsByCity(snapshot.installments, snapshot.sales, activeCity, snapshot.cities),
    [snapshot.installments, snapshot.sales, activeCity, snapshot.cities]
  );

  const availableMonths = useMemo(
    () => getAvailableMonths(scopedSales, snapshot.purchases),
    [scopedSales, snapshot.purchases]
  );
  const [selectedMonth, setSelectedMonth] = useState<string>(() => availableMonths[0] ?? 'all');

  const activeClosingPeriod =
    selectedMonth === 'all' || availableMonths.includes(selectedMonth)
      ? selectedMonth
      : availableMonths[0] ?? 'all';

  const cityLabel = activeCity === 'all' ? undefined : activeCityConfig?.nome ?? activeCity;

  function handleExportCsv() {
    const data = buildMonthlyClosingData(
      scopedSales,
      scopedSaleItems,
      snapshot.purchases,
      scopedInstallments,
      activeClosingPeriod,
      undefined,
      cityLabel
    );
    const csv = buildMonthlyClosingCsv(data);
    const citySlug = cityLabel
      ? `-${normalizeCityKey(cityLabel).replace(/\s+/g, '-')}`
      : '';
    downloadCsvFile(`fechamento-${activeClosingPeriod}${citySlug}.csv`, csv);
    showToast('Planilha CSV de fechamento exportada.');
  }

  function handlePrintReport() {
    const data = buildMonthlyClosingData(
      scopedSales,
      scopedSaleItems,
      snapshot.purchases,
      scopedInstallments,
      activeClosingPeriod,
      undefined,
      cityLabel
    );
    const html = buildMonthlyClosingHtml(settings.companyName, data);
    const opened = openPrintableReport(html);
    if (!opened) {
      showToast('Permita pop-ups no navegador para abrir o PDF/Impressão.');
    }
  }

  const filteredSales = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...scopedSales]
      .sort((a, b) => b.data.localeCompare(a.data))
      .filter((s) => {
        if (!q) return true;
        return (
          s.clienteNome.toLowerCase().includes(q) ||
          s.formaPagamento.toLowerCase().includes(q) ||
          s.observacao.toLowerCase().includes(q) ||
          s.cidade.toLowerCase().includes(q)
        );
      });
  }, [scopedSales, search]);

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
            Vendas ({scopedSales.length})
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
                        <CityBadge city={sale.cidade} cities={snapshot.cities} compact />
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
                            <tr
                              key={item.id}
                              onClick={() =>
                                setDetailEntry({
                                  kind: 'sale',
                                  item,
                                  saleDate: sale.data,
                                  party: sale.clienteNome,
                                })
                              }
                              className="cursor-pointer transition hover:bg-emerald-50/50 dark:hover:bg-slate-800/50"
                            >
                              <td className="py-2 font-medium text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-400">
                                {item.itemNome}
                              </td>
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
      ) : (
        <div className="space-y-3">
          {activeCity !== 'all' ? (
            <div className="rounded-xl border border-sky-200/80 bg-sky-50/70 px-3.5 py-2 text-xs text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-200">
              Compras abastecem o estoque central para todas as cidades (mostrando todas as entradas).
            </div>
          ) : null}
          {filteredPurchases.length === 0 ? (
            <EmptyState
              icon={<History className="h-6 w-6" />}
              title="Nenhuma compra encontrada"
              description="Registre uma nova compra para abastecer o estoque."
            />
          ) : (
            filteredPurchases.map((purchase) => {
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
                          <tr
                            key={item.id}
                            onClick={() =>
                              setDetailEntry({
                                kind: 'purchase',
                                item,
                                purchaseDate: purchase.data,
                                party: purchase.fornecedor,
                              })
                            }
                            className="cursor-pointer transition hover:bg-emerald-50/50 dark:hover:bg-slate-800/50"
                          >
                            <td className="py-2 font-medium text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-400">
                              {item.produtoNome}
                            </td>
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
          })
          )}
        </div>
      )}

      <DetailModal
        open={Boolean(detailEntry)}
        onClose={() => setDetailEntry(null)}
        title={
          detailEntry?.kind === 'sale'
            ? detailEntry.item.itemNome
            : detailEntry?.kind === 'purchase'
            ? detailEntry.item.produtoNome
            : ''
        }
        subtitle={
          detailEntry?.kind === 'sale'
            ? `Venda para ${detailEntry.party} em ${formatDateBR(detailEntry.saleDate)}`
            : detailEntry?.kind === 'purchase'
            ? `Compra de ${detailEntry.party} em ${formatDateBR(detailEntry.purchaseDate)}`
            : undefined
        }
        badge={
          detailEntry?.kind === 'sale' ? (
            <StatusBadge
              label={detailEntry.item.tipo === 'cesta' ? 'Cesta' : 'Avulso'}
              variant={detailEntry.item.tipo === 'cesta' ? 'blue' : 'slate'}
            />
          ) : detailEntry?.kind === 'purchase' ? (
            <StatusBadge label="Entrada de Estoque" variant="emerald" />
          ) : null
        }
      >
        {detailEntry?.kind === 'sale' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Quantidade</p>
                <p className="mt-1 font-bold tabular-nums">
                  {formatNumber(detailEntry.item.quantidade)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Preço Un. / Subtotal</p>
                <p className="mt-1 font-bold tabular-nums">
                  {formatCurrency(detailEntry.item.precoUnitario)} /{' '}
                  {formatCurrency(detailEntry.item.subtotal)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Custo Congelado na Venda</p>
                <p className="mt-1 font-bold tabular-nums">
                  {formatCurrency(detailEntry.item.custoUnitarioSnapshot)}
                </p>
              </div>
              <div className="rounded-xl bg-emerald-50/70 p-3 dark:bg-emerald-950/40">
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                  Lucro do Item
                </p>
                <p className="mt-1 font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                  {formatCurrency(detailEntry.item.lucroItem)}
                </p>
              </div>
            </div>
            {(() => {
              if (detailEntry.item.tipo === 'produto') {
                const prod = snapshot.products.find(
                  (p) => p.id === detailEntry.item.itemId
                );
                return prod ? (
                  <p className="text-xs text-slate-500">
                    Estoque atual no catálogo:{' '}
                    <strong>
                      {prod.estoqueAtual} {prod.unidade}
                    </strong>{' '}
                    (Custo médio atual: {formatCurrency(prod.custoMedio)}).
                  </p>
                ) : null;
              }
              const comp = snapshot.basketItems.filter(
                (bi) => bi.cestaId === detailEntry.item.itemId
              );
              return comp.length > 0 ? (
                <div className="rounded-xl border border-slate-100 p-3 dark:border-slate-800">
                  <p className="mb-1.5 text-[11px] font-semibold text-slate-500">
                    Composição da Cesta
                  </p>
                  <ul className="space-y-1">
                    {comp.map((c) => {
                      const prod = snapshot.products.find((p) => p.id === c.produtoId);
                      return (
                        <li key={c.produtoId} className="flex justify-between">
                          <span>{prod?.nome ?? c.produtoId}</span>
                          <span className="font-semibold tabular-nums">
                            {c.quantidade} {prod?.unidade ?? 'un'}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null;
            })()}
          </div>
        ) : null}

        {detailEntry?.kind === 'purchase' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Quantidade</p>
                <p className="mt-1 font-bold tabular-nums">
                  {formatNumber(detailEntry.item.quantidade)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Custo Unitário</p>
                <p className="mt-1 font-bold tabular-nums">
                  {formatCurrency(detailEntry.item.custoUnitario)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Subtotal</p>
                <p className="mt-1 font-bold tabular-nums">
                  {formatCurrency(detailEntry.item.subtotal)}
                </p>
              </div>
            </div>
            {(() => {
              const prod = snapshot.products.find(
                (p) => p.id === detailEntry.item.produtoId
              );
              return prod ? (
                <p className="text-xs text-slate-500">
                  Situação atual no estoque:{' '}
                  <strong>
                    {prod.estoqueAtual} {prod.unidade}
                  </strong>{' '}
                  · Custo médio atual: <strong>{formatCurrency(prod.custoMedio)}</strong>.
                </p>
              ) : null;
            })()}
          </div>
        ) : null}
      </DetailModal>
    </div>
  );
}
