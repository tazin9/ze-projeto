import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  BarChart3,
  ChevronDown,
  Flame,
  MapPin,
  Percent,
  PieChart as PieChartIcon,
  TrendingDown,
  TrendingUp,
  UserCheck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import { withConsignedStock } from '../lib/consignment';
import {
  calculateBasketCost,
  calculateBuildableBaskets,
  compareMonths,
  computeCityBreakdown,
  computePaymentMethodBreakdown,
  computePeriodHighlights,
  computeProductProfitRanking,
  computeSeasonalitySeries,
  computeTypeSplit,
  type PaymentBreakdownItem,
  type ProductProfitRow,
} from '../lib/calculations';
import {
  formatCurrency,
  formatDateBR,
  formatMonthLabel,
  formatNumber,
  formatPercent,
  getTodayISO,
} from '../lib/formatters';
import {
  CITY_COLOR_META,
  filterSaleItemsBySales,
  filterSalesByCity,
} from '../lib/cities';
import { getAvailableMonths } from '../lib/reports';
import type { Sale } from '../types';
import { StatusBadge } from '../components/ui/StatusBadge';
import { DetailModal } from '../components/ui/DetailModal';
import { PeriodSelector } from '../components/ui/PeriodSelector';

type SummaryPeriod = 'today' | '7d' | '30d' | '90d' | '180d' | '365d' | 'all';

type SummaryModalState =
  | { kind: 'item'; row: ProductProfitRow }
  | { kind: 'payment'; method: Sale['formaPagamento']; label: string }
  | { kind: 'client'; name: string }
  | null;

const PIE_COLORS = ['#059669', '#0f172a', '#0284c7', '#d97706'];

function getSummaryStartISO(period: SummaryPeriod): string | null {
  if (period === 'all') return null;
  if (period === 'today') return getTodayISO();
  const days =
    period === '7d'
      ? 7
      : period === '30d'
      ? 30
      : period === '90d'
      ? 90
      : period === '180d'
      ? 180
      : 365;
  const d = new Date();
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export function SummariesPage() {
  const { snapshot, setActiveTab, activeCity, activeCityConfig, setActiveCity } = useApp();

  const [period, setPeriod] = useState<SummaryPeriod>('180d');
  const periodStartISO = useMemo(() => getSummaryStartISO(period), [period]);
  const todayISO = getTodayISO();
  const activeCityName = activeCityConfig?.nome ?? activeCity;

  const [openAccordions, setOpenAccordions] = useState({
    cities: true,
    months: false,
    compareItems: false,
    payments: false,
    margin: false,
  });

  const [openSelectorMenu, setOpenSelectorMenu] = useState<'cestas' | 'produtos' | null>(
    null
  );
  const [modalState, setModalState] = useState<SummaryModalState>(null);

  const scopedSales = useMemo(
    () => filterSalesByCity(snapshot.sales, activeCity, snapshot.cities),
    [snapshot.sales, activeCity, snapshot.cities]
  );

  const scopedSaleItems = useMemo(
    () => filterSaleItemsBySales(snapshot.saleItems, scopedSales),
    [snapshot.saleItems, scopedSales]
  );

  const periodSales = useMemo(
    () =>
      periodStartISO
        ? scopedSales.filter((s) => s.data >= periodStartISO)
        : scopedSales,
    [scopedSales, periodStartISO]
  );

  const periodSaleItems = useMemo(() => {
    if (!periodStartISO) return scopedSaleItems;
    const ids = new Set(periodSales.map((s) => s.id));
    return scopedSaleItems.filter((si) => ids.has(si.vendaId));
  }, [scopedSaleItems, periodSales, periodStartISO]);

  const highlights = useMemo(
    () =>
      computePeriodHighlights(scopedSales, scopedSaleItems, periodStartISO),
    [scopedSales, scopedSaleItems, periodStartISO]
  );

  const cityComparison = useMemo(() => {
    if (activeCity !== 'all') return [];
    return computeCityBreakdown(
      snapshot.sales,
      snapshot.installments,
      snapshot.cities,
      periodStartISO,
      todayISO
    );
  }, [activeCity, snapshot.sales, snapshot.installments, snapshot.cities, periodStartISO, todayISO]);

  // Bloco: Comparar Meses
  const availableMonths = useMemo(
    () => getAvailableMonths(scopedSales, snapshot.purchases),
    [scopedSales, snapshot.purchases]
  );
  const [monthA, setMonthA] = useState<string>(() => availableMonths[0] ?? '');
  const [monthB, setMonthB] = useState<string>(
    () => availableMonths[1] ?? availableMonths[0] ?? ''
  );

  const resolvedMonthA = availableMonths.includes(monthA)
    ? monthA
    : availableMonths[0] ?? '';
  const resolvedMonthB = availableMonths.includes(monthB)
    ? monthB
    : availableMonths[1] ?? availableMonths[0] ?? '';

  const monthComparison = useMemo(
    () => compareMonths(scopedSales, resolvedMonthA, resolvedMonthB),
    [scopedSales, resolvedMonthA, resolvedMonthB]
  );

  const monthChartData = useMemo(() => {
    if (!resolvedMonthA && !resolvedMonthB) return [];
    return [
      {
        name: formatMonthLabel(resolvedMonthB || '-'),
        faturamento: monthComparison.monthB.faturamento,
        lucro: monthComparison.monthB.lucro,
      },
      {
        name: formatMonthLabel(resolvedMonthA || '-'),
        faturamento: monthComparison.monthA.faturamento,
        lucro: monthComparison.monthA.lucro,
      },
    ];
  }, [monthComparison, resolvedMonthA, resolvedMonthB]);

  // Bloco: Comparar Produtos e Cestas (com menus separados para Cestas e Produtos)
  const allRanking = useMemo(
    () => computeProductProfitRanking(scopedSaleItems),
    [scopedSaleItems]
  );
  const basketRanking = useMemo(
    () => allRanking.filter((r) => r.tipo === 'cesta'),
    [allRanking]
  );
  const productRanking = useMemo(
    () => allRanking.filter((r) => r.tipo === 'produto'),
    [allRanking]
  );

  const [selectedKeys, setSelectedKeys] = useState<string[]>(() =>
    allRanking.slice(0, 4).map((r) => r.key)
  );
  const activeSelectedKeys = useMemo(() => {
    const valid = selectedKeys.filter((k) => allRanking.some((r) => r.key === k));
    return valid.length > 0 ? valid : allRanking.slice(0, 4).map((r) => r.key);
  }, [allRanking, selectedKeys]);

  const comparedItems = useMemo(
    () => allRanking.filter((r) => activeSelectedKeys.includes(r.key)),
    [allRanking, activeSelectedKeys]
  );

  function toggleCompareItem(key: string) {
    setSelectedKeys((prev) => {
      if (prev.includes(key)) {
        return prev.length > 1 ? prev.filter((k) => k !== key) : prev;
      }
      if (prev.length >= 6) {
        return [...prev.slice(1), key];
      }
      return [...prev, key];
    });
  }

  // Bloco: Formas de Pagamento (do período)
  const paymentBreakdown = useMemo(
    () => computePaymentMethodBreakdown(periodSales),
    [periodSales]
  );

  // Bloco: Cestas vs Avulsos & Margem Mensal
  const typeSplit = useMemo(
    () => computeTypeSplit(periodSaleItems),
    [periodSaleItems]
  );

  const marginTrend = useMemo(() => {
    return computeSeasonalitySeries(scopedSales).map((pt) => ({
      label: formatMonthLabel(pt.yearMonth),
      margem:
        pt.faturamento > 0
          ? Math.round((pt.lucro / pt.faturamento) * 1000) / 10
          : 0,
    }));
  }, [scopedSales]);

  function toggleAccordion(key: keyof typeof openAccordions) {
    setOpenAccordions((prev) => ({ ...prev, [key]: !prev[key] }));
    setOpenSelectorMenu(null);
  }

  function renderDeltaBadge(delta: number | null) {
    if (delta === null) return <StatusBadge label="Sem base" variant="slate" />;
    const sign = delta > 0 ? '+' : '';
    return (
      <StatusBadge
        label={`${sign}${delta.toFixed(1).replace('.', ',')}%`}
        variant={delta >= 0 ? 'emerald' : 'rose'}
      />
    );
  }

  function openPaymentDrilldown(item: PaymentBreakdownItem) {
    setModalState({ kind: 'payment', method: item.method, label: item.label });
  }

  const paymentModalSales = useMemo(() => {
    if (modalState?.kind !== 'payment') return [];
    return periodSales
      .filter((s) => s.formaPagamento === modalState.method)
      .slice()
      .sort((a, b) => b.data.localeCompare(a.data));
  }, [modalState, periodSales]);

  const clientModalSales = useMemo(() => {
    if (modalState?.kind !== 'client') return [];
    const target = modalState.name.toLowerCase();
    return periodSales
      .filter((s) => (s.clienteNome.trim() || 'Consumidor Final').toLowerCase() === target)
      .slice()
      .sort((a, b) => b.data.localeCompare(a.data));
  }, [modalState, periodSales]);

  const detailCatalogInfo = useMemo(() => {
    if (modalState?.kind !== 'item') return null;
    const row = modalState.row;
    if (row.tipo === 'produto') {
      const p = snapshot.products.find((x) => x.id === row.itemId);
      return { kind: 'produto' as const, product: p };
    }
    const b = snapshot.baskets.find((x) => x.id === row.itemId);
    const cost = b
      ? calculateBasketCost(b.id, snapshot.basketItems, snapshot.products)
      : 0;
    const buildable = b
      ? calculateBuildableBaskets(
          b.id,
          snapshot.basketItems,
          withConsignedStock(snapshot.products, snapshot.consignmentMoves)
        )
      : 0;
    return { kind: 'cesta' as const, basket: b, cost, buildable };
  }, [modalState, snapshot.basketItems, snapshot.baskets, snapshot.products]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
          {activeCity === 'all'
            ? 'Resumos & Comparações'
            : `Resumos — ${activeCityName}`}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {activeCity === 'all'
            ? 'Destaques globais, comparativo entre cidades, meses e produtos.'
            : `Análise de vendas, produtos e pagamentos na frente ${activeCityName}.`}
        </p>
      </div>

      {/* 1º Card: Filtro de Período + Cards Pequenos de Destaques */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
              Destaques do Período
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {highlights.salesCount} venda(s) · Total {formatCurrency(highlights.faturamento)} · Lucro {formatCurrency(highlights.lucro)}
            </p>
          </div>

          <PeriodSelector
            value={period}
            onChange={setPeriod}
            ariaLabel="Filtro de período dos resumos"
            primaryOptions={[
              { value: 'today', label: 'Hoje' },
              { value: '7d', label: 'Semana' },
              { value: '30d', label: 'Mês' },
            ]}
            moreOptions={[
              { value: '90d', label: '3 meses' },
              { value: '180d', label: '6 meses' },
              { value: '365d', label: '1 ano' },
              { value: 'all', label: 'Tudo' },
            ]}
          />
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {/* Card 1: Mais Vendido */}
          <button
            type="button"
            disabled={!highlights.bestSellingByQty}
            onClick={() =>
              highlights.bestSellingByQty &&
              setModalState({ kind: 'item', row: highlights.bestSellingByQty })
            }
            className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 text-left transition hover:border-emerald-300 disabled:cursor-default dark:border-slate-800 dark:bg-slate-950/60"
          >
            <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-slate-500">
              <span>Mais Vendido</span>
              <Flame className="h-3.5 w-3.5 text-amber-500" />
            </div>
            <p className="mt-1 truncate text-xs font-bold text-slate-900 sm:text-sm dark:text-slate-100">
              {highlights.bestSellingByQty?.itemNome ?? 'Sem vendas'}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
              {highlights.bestSellingByQty
                ? `${formatNumber(highlights.bestSellingByQty.quantidadeVendida)} un · ${formatCurrency(
                    highlights.bestSellingByQty.receitaTotal
                  )}`
                : '-'}
            </p>
          </button>

          {/* Card 2: Maior Lucro */}
          <button
            type="button"
            disabled={!highlights.highestProfit}
            onClick={() =>
              highlights.highestProfit &&
              setModalState({ kind: 'item', row: highlights.highestProfit })
            }
            className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3 text-left transition hover:border-emerald-300 disabled:cursor-default dark:border-emerald-900/40 dark:bg-emerald-950/25"
          >
            <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              <span>Maior Lucro</span>
              <Award className="h-3.5 w-3.5" />
            </div>
            <p className="mt-1 truncate text-xs font-bold text-slate-900 sm:text-sm dark:text-slate-100">
              {highlights.highestProfit?.itemNome ?? 'Sem vendas'}
            </p>
            <p className="mt-0.5 text-[11px] font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
              {highlights.highestProfit
                ? `${formatCurrency(highlights.highestProfit.lucroTotal)} (${formatPercent(
                    highlights.highestProfit.margemPercent
                  )})`
                : '-'}
            </p>
          </button>

          {/* Card 3: Maior Margem % */}
          <button
            type="button"
            disabled={!highlights.highestMargin}
            onClick={() =>
              highlights.highestMargin &&
              setModalState({ kind: 'item', row: highlights.highestMargin })
            }
            className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 text-left transition hover:border-emerald-300 disabled:cursor-default dark:border-slate-800 dark:bg-slate-950/60"
          >
            <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-slate-500">
              <span>Maior Margem</span>
              <Percent className="h-3.5 w-3.5 text-emerald-600" />
            </div>
            <p className="mt-1 truncate text-xs font-bold text-slate-900 sm:text-sm dark:text-slate-100">
              {highlights.highestMargin?.itemNome ?? 'Sem vendas'}
            </p>
            <p className="mt-0.5 text-[11px] text-emerald-700 tabular-nums dark:text-emerald-400">
              {highlights.highestMargin
                ? `${formatPercent(highlights.highestMargin.margemPercent)} de margem`
                : '-'}
            </p>
          </button>

          {/* Card 4: Pior Produto */}
          <button
            type="button"
            disabled={!highlights.worstProduct}
            onClick={() =>
              highlights.worstProduct &&
              setModalState({ kind: 'item', row: highlights.worstProduct })
            }
            className="rounded-xl border border-rose-100 bg-rose-50/40 p-3 text-left transition hover:border-rose-300 disabled:cursor-default dark:border-rose-900/40 dark:bg-rose-950/20"
          >
            <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-rose-700 dark:text-rose-300">
              <span>Menor Retorno</span>
              <TrendingDown className="h-3.5 w-3.5" />
            </div>
            <p className="mt-1 truncate text-xs font-bold text-slate-900 sm:text-sm dark:text-slate-100">
              {highlights.worstProduct?.itemNome ?? 'Sem vendas'}
            </p>
            <p className="mt-0.5 text-[11px] text-rose-700 tabular-nums dark:text-rose-300">
              {highlights.worstProduct
                ? `${formatCurrency(highlights.worstProduct.lucroTotal)} (${formatPercent(
                    highlights.worstProduct.margemPercent
                  )})`
                : '-'}
            </p>
          </button>

          {/* Card 5: Melhor Cliente */}
          <button
            type="button"
            disabled={!highlights.bestClient}
            onClick={() =>
              highlights.bestClient &&
              setModalState({ kind: 'client', name: highlights.bestClient.name })
            }
            className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 text-left transition hover:border-emerald-300 disabled:cursor-default dark:border-slate-800 dark:bg-slate-950/60"
          >
            <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-slate-500">
              <span>Melhor Cliente</span>
              <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
            </div>
            <p className="mt-1 truncate text-xs font-bold text-slate-900 sm:text-sm dark:text-slate-100">
              {highlights.bestClient?.name ?? 'Sem vendas'}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
              {highlights.bestClient
                ? `${formatCurrency(highlights.bestClient.totalSpent)} (${highlights.bestClient.salesCount}x)`
                : '-'}
            </p>
          </button>

          {/* Card 6: Ticket & Margem */}
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-slate-500">
              <span>Ticket Médio</span>
              <TrendingUp className="h-3.5 w-3.5 text-slate-500" />
            </div>
            <p className="mt-1 text-xs font-bold tabular-nums text-slate-900 sm:text-sm dark:text-slate-100">
              {formatCurrency(highlights.avgTicket)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
              Margem geral: {formatPercent(highlights.overallMargin)}
            </p>
          </div>
        </div>
      </section>

      {/* Gráficos em Menus Sanfona */}
      <div className="space-y-3">
        {activeCity === 'all' && cityComparison.length > 0 ? (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              aria-expanded={openAccordions.cities}
              onClick={() => toggleAccordion('cities')}
              className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
            >
              <div className="flex items-center gap-2.5">
                <MapPin className="h-4 w-4 text-emerald-600" />
                <span className="text-sm font-bold">Comparativo entre Cidades</span>
                <StatusBadge label={`${cityComparison.length}`} variant="emerald" />
              </div>
              <ChevronDown
                className={`h-4 w-4 text-slate-400 transition-transform ${
                  openAccordions.cities ? 'rotate-180' : ''
                }`}
              />
            </button>

            {openAccordions.cities ? (
              <div className="border-t border-slate-100 p-5 dark:border-slate-800">
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                  <div className="h-56 lg:col-span-5">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={cityComparison}
                        margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 11, fill: '#64748b' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fontSize: 11, fill: '#64748b' }}
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(v) => `R$${Math.round(Number(v))}`}
                        />
                        <Tooltip
                          formatter={(value, name) => [
                            formatCurrency(Number(value)),
                            name === 'faturamento' ? 'Faturamento' : 'Lucro',
                          ]}
                        />
                        <Bar dataKey="faturamento" fill="#334155" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="lucro" fill="#059669" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="overflow-x-auto lg:col-span-7">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                        <tr>
                          <th className="py-2 pr-3 font-semibold">Cidade</th>
                          <th className="py-2 px-2 font-semibold">Vendas</th>
                          <th className="py-2 px-2 font-semibold">Faturamento</th>
                          <th className="py-2 px-2 font-semibold">Lucro</th>
                          <th className="py-2 pl-2 text-right font-semibold">Fiado Aberto</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {cityComparison.map((row) => {
                          const meta = CITY_COLOR_META[row.color] ?? CITY_COLOR_META.slate;
                          return (
                            <tr
                              key={row.cityId}
                              onClick={() => {
                                if (!row.isUntagged) setActiveCity(row.cityId);
                              }}
                              className={
                                row.isUntagged
                                  ? 'text-slate-500'
                                  : 'cursor-pointer transition hover:bg-emerald-50/50 dark:hover:bg-slate-800/40'
                              }
                            >
                              <td className="py-2.5 pr-3 font-semibold">
                                <span className="inline-flex items-center gap-1.5">
                                  <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                                  {row.label}
                                </span>
                              </td>
                              <td className="py-2.5 px-2 tabular-nums">{row.vendas}</td>
                              <td className="py-2.5 px-2 font-semibold tabular-nums">
                                {formatCurrency(row.faturamento)}
                              </td>
                              <td className="py-2.5 px-2 font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                                {formatCurrency(row.lucro)} ({formatPercent(row.margem)})
                              </td>
                              <td className="py-2.5 pl-2 text-right tabular-nums">
                                {row.aReceber > 0 ? formatCurrency(row.aReceber) : '-'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* Sanfona 1: Comparar Meses */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            aria-expanded={openAccordions.months}
            onClick={() => toggleAccordion('months')}
            className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
          >
            <div className="flex items-center gap-2.5">
              <ArrowLeftRight className="h-4 w-4 text-emerald-600" />
              <span className="text-sm font-bold">Comparar Meses</span>
              {resolvedMonthA && resolvedMonthB ? (
                <StatusBadge
                  label={`${formatMonthLabel(resolvedMonthA)} vs ${formatMonthLabel(resolvedMonthB)}`}
                  variant="slate"
                />
              ) : null}
            </div>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform ${
                openAccordions.months ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openAccordions.months ? (
            <div className="border-t border-slate-100 p-5 dark:border-slate-800">
              <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
                <select
                  aria-label="Mês principal"
                  value={resolvedMonthA}
                  onChange={(e) => setMonthA(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium dark:border-slate-700 dark:bg-slate-950"
                >
                  {availableMonths.map((ym) => (
                    <option key={ym} value={ym}>
                      {formatMonthLabel(ym)}
                    </option>
                  ))}
                </select>
                <span className="text-slate-400">vs.</span>
                <select
                  aria-label="Mês de referência"
                  value={resolvedMonthB}
                  onChange={(e) => setMonthB(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium dark:border-slate-700 dark:bg-slate-950"
                >
                  {availableMonths.map((ym) => (
                    <option key={ym} value={ym}>
                      {formatMonthLabel(ym)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="grid grid-cols-2 gap-3 lg:col-span-5">
                  <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] text-slate-500">Faturamento</span>
                      {renderDeltaBadge(monthComparison.revenueDeltaPct)}
                    </div>
                    <p className="mt-1.5 text-base font-bold tabular-nums">
                      {formatCurrency(monthComparison.monthA.faturamento)}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      Ref: {formatCurrency(monthComparison.monthB.faturamento)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] text-slate-500">Lucro</span>
                      {renderDeltaBadge(monthComparison.profitDeltaPct)}
                    </div>
                    <p className="mt-1.5 text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(monthComparison.monthA.lucro)}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      Ref: {formatCurrency(monthComparison.monthB.lucro)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                    <span className="text-[11px] text-slate-500">Margem Média</span>
                    <p className="mt-1 text-base font-bold tabular-nums">
                      {formatPercent(monthComparison.monthA.margem)}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      Ref: {formatPercent(monthComparison.monthB.margem)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                    <span className="text-[11px] text-slate-500">Qtd. Vendas</span>
                    <p className="mt-1 text-base font-bold tabular-nums">
                      {monthComparison.monthA.vendas}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      Ref: {monthComparison.monthB.vendas}
                    </p>
                  </div>
                </div>

                <div className="h-56 w-full lg:col-span-7">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthChartData} margin={{ top: 8, right: 16, left: -10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} tickFormatter={(v) => `R$${Math.round(Number(v))}`} />
                      <Tooltip formatter={(v, n) => [formatCurrency(Number(v)), n === 'faturamento' ? 'Faturamento' : 'Lucro']} />
                      <Bar dataKey="faturamento" fill="#334155" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="lucro" fill="#059669" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          ) : null}
        </section>

        {/* Sanfona 2: Comparar Produtos e Cestas (2 menus: Cestas e Produtos) */}
        <section className="overflow-visible rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            aria-expanded={openAccordions.compareItems}
            onClick={() => toggleAccordion('compareItems')}
            className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
          >
            <div className="flex items-center gap-2.5">
              <BarChart3 className="h-4 w-4 text-emerald-600" />
              <span className="text-sm font-bold">Comparar Produtos e Cestas</span>
              <StatusBadge label={`${comparedItems.length} selecionados`} variant="emerald" />
            </div>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform ${
                openAccordions.compareItems ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openAccordions.compareItems ? (
            <div className="border-t border-slate-100 p-5 dark:border-slate-800">
              {/* Dois menus dropdown separados: Cestas e Produtos */}
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenSelectorMenu((prev) =>
                        prev === 'cestas' ? null : 'cestas'
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    Selecionar Cestas ({basketRanking.length})
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                  {openSelectorMenu === 'cestas' ? (
                    <div className="absolute left-0 z-30 mt-1.5 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                      {basketRanking.length === 0 ? (
                        <p className="p-2 text-xs text-slate-500">Nenhuma cesta vendida.</p>
                      ) : (
                        basketRanking.map((row) => (
                          <label
                            key={row.key}
                            className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <input
                              type="checkbox"
                              checked={activeSelectedKeys.includes(row.key)}
                              onChange={() => toggleCompareItem(row.key)}
                              className="accent-emerald-600"
                            />
                            <span className="truncate">{row.itemNome}</span>
                          </label>
                        ))
                      )}
                    </div>
                  ) : null}
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenSelectorMenu((prev) =>
                        prev === 'produtos' ? null : 'produtos'
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    Selecionar Produtos ({productRanking.length})
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                  {openSelectorMenu === 'produtos' ? (
                    <div className="absolute left-0 z-30 mt-1.5 max-h-60 w-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                      {productRanking.length === 0 ? (
                        <p className="p-2 text-xs text-slate-500">Nenhum produto vendido.</p>
                      ) : (
                        productRanking.map((row) => (
                          <label
                            key={row.key}
                            className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <input
                              type="checkbox"
                              checked={activeSelectedKeys.includes(row.key)}
                              onChange={() => toggleCompareItem(row.key)}
                              className="accent-emerald-600"
                            />
                            <span className="truncate">{row.itemNome}</span>
                          </label>
                        ))
                      )}
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={comparedItems.map((c) => ({
                      nome:
                        c.itemNome.length > 18
                          ? `${c.itemNome.slice(0, 16)}…`
                          : c.itemNome,
                      receita: c.receitaTotal,
                      lucro: c.lucroTotal,
                    }))}
                    margin={{ top: 8, right: 16, left: -10, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="nome" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} tickFormatter={(v) => `R$${Math.round(Number(v))}`} />
                    <Tooltip formatter={(v, n) => [formatCurrency(Number(v)), n === 'receita' ? 'Receita' : 'Lucro']} />
                    <Bar dataKey="receita" fill="#64748b" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="lucro" fill="#059669" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <tr>
                      <th className="py-2 pr-3 font-semibold">Item</th>
                      <th className="py-2 px-3 font-semibold">Qtd</th>
                      <th className="py-2 px-3 font-semibold">Receita</th>
                      <th className="py-2 px-3 font-semibold">Lucro</th>
                      <th className="py-2 pl-3 font-semibold text-right">Margem</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {comparedItems.map((row) => (
                      <tr
                        key={row.key}
                        onClick={() => setModalState({ kind: 'item', row })}
                        className="cursor-pointer transition hover:bg-emerald-50/50 dark:hover:bg-slate-800/50"
                      >
                        <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-slate-100">
                          {row.itemNome}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums">
                          {formatNumber(row.quantidadeVendida)}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums">
                          {formatCurrency(row.receitaTotal)}
                        </td>
                        <td className="py-2.5 px-3 font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(row.lucroTotal)}
                        </td>
                        <td className="py-2.5 pl-3 text-right tabular-nums">
                          {formatPercent(row.margemPercent)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </section>

        {/* Sanfona 3: Formas de Pagamento (clique na fatia ou legenda abre clientes) */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            aria-expanded={openAccordions.payments}
            onClick={() => toggleAccordion('payments')}
            className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
          >
            <div className="flex items-center gap-2.5">
              <PieChartIcon className="h-4 w-4 text-emerald-600" />
              <span className="text-sm font-bold">Formas de Pagamento (clique p/ ver clientes)</span>
              <StatusBadge label={`${paymentBreakdown.length} modos`} variant="slate" />
            </div>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform ${
                openAccordions.payments ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openAccordions.payments ? (
            <div className="border-t border-slate-100 p-5 dark:border-slate-800">
              {paymentBreakdown.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  Nenhuma venda neste período.
                </p>
              ) : (
                <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={paymentBreakdown}
                          dataKey="total"
                          nameKey="label"
                          innerRadius={44}
                          outerRadius={76}
                          paddingAngle={3}
                          onClick={(_, idx) => {
                            const entry = paymentBreakdown[idx];
                            if (entry) openPaymentDrilldown(entry);
                          }}
                          className="cursor-pointer"
                        >
                          {paymentBreakdown.map((entry, index) => (
                            <Cell
                              key={entry.method}
                              fill={PIE_COLORS[index % PIE_COLORS.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip formatter={(v) => formatCurrency(Number(v))} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="space-y-2 text-xs">
                    {paymentBreakdown.map((item, index) => (
                      <button
                        key={item.method}
                        type="button"
                        onClick={() => openPaymentDrilldown(item)}
                        className="flex w-full items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5 text-left transition hover:bg-emerald-50/70 dark:bg-slate-950/60 dark:hover:bg-slate-800"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: PIE_COLORS[index % PIE_COLORS.length] }}
                          />
                          <span className="font-semibold">{item.label}</span>
                          <span className="text-[11px] text-slate-400">
                            ({item.count} vendas)
                          </span>
                        </div>
                        <div className="text-right tabular-nums">
                          <span className="font-bold">{formatCurrency(item.total)}</span>
                          <span className="ml-1.5 text-[11px] text-slate-500">
                            {formatPercent(item.percent)}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </section>

        {/* Sanfona 4: Cestas vs Avulsos & Evolução da Margem */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            aria-expanded={openAccordions.margin}
            onClick={() => toggleAccordion('margin')}
            className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
          >
            <div className="flex items-center gap-2.5">
              <TrendingUp className="h-4 w-4 text-emerald-600" />
              <span className="text-sm font-bold">Cestas vs. Avulsos & Evolução da Margem (%)</span>
            </div>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform ${
                openAccordions.margin ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openAccordions.margin ? (
            <div className="border-t border-slate-100 p-5 dark:border-slate-800">
              <div className="mb-4 grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-sky-50/70 p-3 dark:bg-sky-950/30">
                  <p className="text-[11px] text-sky-700 dark:text-sky-300">Cestas Básicas</p>
                  <p className="mt-1 font-bold tabular-nums">
                    {formatCurrency(typeSplit.cestas.receita)}
                  </p>
                  <p className="text-[11px] text-emerald-700 tabular-nums dark:text-emerald-400">
                    Lucro: {formatCurrency(typeSplit.cestas.lucro)}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-100/80 p-3 dark:bg-slate-800/60">
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">Produtos Avulsos</p>
                  <p className="mt-1 font-bold tabular-nums">
                    {formatCurrency(typeSplit.produtos.receita)}
                  </p>
                  <p className="text-[11px] text-emerald-700 tabular-nums dark:text-emerald-400">
                    Lucro: {formatCurrency(typeSplit.produtos.lucro)}
                  </p>
                </div>
              </div>

              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={marginTrend} margin={{ top: 6, right: 16, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}%`} />
                    <Tooltip formatter={(v) => [`${v}%`, 'Margem']} />
                    <Line type="monotone" dataKey="margem" stroke="#059669" strokeWidth={2.5} dot={{ r: 3.5 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      {/* DetailModal unificado (Produto/Cesta, Pagamento -> Clientes, Melhor Cliente) */}
      <DetailModal
        open={Boolean(modalState)}
        onClose={() => setModalState(null)}
        title={
          modalState?.kind === 'item'
            ? modalState.row.itemNome
            : modalState?.kind === 'payment'
            ? `Vendas via ${modalState.label}`
            : modalState?.kind === 'client'
            ? modalState.name
            : ''
        }
        subtitle={
          modalState?.kind === 'item'
            ? modalState.row.tipo === 'cesta'
              ? 'Cesta Básica (Kit)'
              : 'Produto Avulso'
            : modalState?.kind === 'payment'
            ? `${paymentModalSales.length} venda(s) no período selecionado`
            : modalState?.kind === 'client'
            ? `${clientModalSales.length} compra(s) no período selecionado`
            : undefined
        }
        badge={
          modalState?.kind === 'item' ? (
            <StatusBadge
              label={`Margem ${formatPercent(modalState.row.margemPercent)}`}
              variant="emerald"
            />
          ) : null
        }
        footer={
          modalState?.kind === 'item' ? (
            <button
              type="button"
              onClick={() => {
                setModalState(null);
                setActiveTab('inventory');
              }}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Ver no Estoque
            </button>
          ) : modalState?.kind === 'client' ? (
            <button
              type="button"
              onClick={() => {
                setModalState(null);
                setActiveTab('clients');
              }}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Abrir Aba Clientes
            </button>
          ) : null
        }
      >
        {modalState?.kind === 'item' ? (
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
              <p className="text-[11px] text-slate-500">Quantidade Vendida</p>
              <p className="mt-1 text-sm font-bold tabular-nums">
                {formatNumber(modalState.row.quantidadeVendida)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
              <p className="text-[11px] text-slate-500">Receita Gerada</p>
              <p className="mt-1 text-sm font-bold tabular-nums">
                {formatCurrency(modalState.row.receitaTotal)}
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50/70 p-3 dark:bg-emerald-950/40">
              <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                Lucro Total
              </p>
              <p className="mt-1 text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                {formatCurrency(modalState.row.lucroTotal)}
              </p>
            </div>
            {detailCatalogInfo?.kind === 'produto' && detailCatalogInfo.product ? (
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Estoque / Custo Médio</p>
                <p className="mt-1 text-sm font-bold tabular-nums">
                  {detailCatalogInfo.product.estoqueAtual}{' '}
                  {detailCatalogInfo.product.unidade} ·{' '}
                  {formatCurrency(detailCatalogInfo.product.custoMedio)}
                </p>
              </div>
            ) : detailCatalogInfo?.kind === 'cesta' ? (
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Montáveis / Custo</p>
                <p className="mt-1 text-sm font-bold tabular-nums">
                  {detailCatalogInfo.buildable} cestas ·{' '}
                  {formatCurrency(detailCatalogInfo.cost)}
                </p>
              </div>
            ) : null}
          </div>
        ) : null}

        {modalState?.kind === 'payment' ? (
          <div className="space-y-2">
            {paymentModalSales.map((sale) => {
              const items = snapshot.saleItems.filter((si) => si.vendaId === sale.id);
              return (
                <div
                  key={sale.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {sale.clienteNome}
                    </span>
                    <span className="font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(sale.valorTotal)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {formatDateBR(sale.data)} ·{' '}
                    {items.map((i) => `${formatNumber(i.quantidade)}x ${i.itemNome}`).join(', ')}
                  </p>
                </div>
              );
            })}
          </div>
        ) : null}

        {modalState?.kind === 'client' ? (
          <div className="space-y-2">
            {clientModalSales.map((sale) => {
              const items = snapshot.saleItems.filter((si) => si.vendaId === sale.id);
              return (
                <div
                  key={sale.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">
                      {formatDateBR(sale.data)} · {sale.formaPagamento.toUpperCase()}
                    </span>
                    <span className="font-bold tabular-nums">
                      {formatCurrency(sale.valorTotal)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {items.map((i) => `${formatNumber(i.quantidade)}x ${i.itemNome}`).join(', ')}
                  </p>
                </div>
              );
            })}
          </div>
        ) : null}
      </DetailModal>
    </div>
  );
}
