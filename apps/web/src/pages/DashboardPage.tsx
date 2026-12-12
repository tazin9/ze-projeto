import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Camera,
  ChevronDown,
  DollarSign,
  HandCoins,
  MessageCircle,
  PackageOpen,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import {
  buildWhatsAppReminderUrl,
  calculateBasketCost,
  calculateBuildableBaskets,
  computeCityBreakdown,
  computeDashboardMetrics,
  computeInstallmentStatus,
  computeProductProfitRanking,
  computeSeasonalitySeries,
  roundMoney,
  type ProductProfitRow,
} from '../lib/calculations';
import {
  CITY_COLOR_META,
  filterInstallmentsByCity,
  filterSaleItemsBySales,
  filterSalesByCity,
  resolveInstallmentCityName,
} from '../lib/cities';
import {
  formatCurrency,
  formatDateBR,
  formatMonthLabel,
  formatNumber,
  formatPercent,
  getTodayISO,
} from '../lib/formatters';
import type { CreditInstallment, Product } from '../types';
import { KpiCard } from '../components/ui/KpiCard';
import {
  computeSupplierConsignmentSummaries,
  dueSettlements,
  settlementRemaining,
  withConsignedStock,
} from '../lib/consignment';
import { StatusBadge } from '../components/ui/StatusBadge';
import { CityBadge } from '../components/ui/CityBadge';
import { DetailModal } from '../components/ui/DetailModal';
import { PeriodSelector } from '../components/ui/PeriodSelector';

type PeriodFilter = 'today' | '7d' | '30d' | '90d' | '180d' | '365d' | 'all';

type DashboardDetail =
  | { kind: 'profit'; row: ProductProfitRow }
  | {
      kind: 'credit';
      inst: CreditInstallment & {
        computedStatus: ReturnType<typeof computeInstallmentStatus>;
        remaining: number;
      };
    }
  | { kind: 'stock'; product: Product }
  | null;

function getPeriodStartISO(period: PeriodFilter): string | null {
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

export function DashboardPage() {
  const { snapshot, settings, setActiveTab, activeCity, activeCityConfig, setActiveCity } = useApp();
  const [period, setPeriod] = useState<PeriodFilter>('180d');
  const [openAccordions, setOpenAccordions] = useState({
    ranking: false,
    credit: false,
    stock: false,
  });
  const [selectedDetail, setSelectedDetail] = useState<DashboardDetail>(null);

  const todayISO = getTodayISO();
  const periodStartISO = useMemo(() => getPeriodStartISO(period), [period]);
  const activeCityName = activeCityConfig?.nome ?? activeCity;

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

  const saleById = useMemo(
    () => new Map(snapshot.sales.map((s) => [s.id, s])),
    [snapshot.sales]
  );

  // Estoque disponível = próprio + consignado (alertas de reposição e cestas montáveis).
  const availableProducts = useMemo(
    () => withConsignedStock(snapshot.products, snapshot.consignmentMoves),
    [snapshot.products, snapshot.consignmentMoves]
  );

  const metrics = useMemo(
    () =>
      computeDashboardMetrics(
        scopedSales,
        scopedInstallments,
        availableProducts,
        periodStartISO,
        todayISO
      ),
    [scopedSales, scopedInstallments, availableProducts, periodStartISO, todayISO]
  );

  // Consignado: quanto falta repassar aos fornecedores e acertos que vencem hoje/atrasados.
  const consignment = useMemo(() => {
    const summaries = computeSupplierConsignmentSummaries(
      snapshot.suppliers,
      snapshot.consignmentMoves,
      snapshot.settlements
    );
    const due = dueSettlements(snapshot.settlements, todayISO);
    return {
      hasData: snapshot.suppliers.length > 0 || snapshot.consignmentMoves.length > 0,
      deve: roundMoney(summaries.reduce((s, x) => s + Math.max(0, x.deve), 0)),
      fornecedoresDevendo: summaries.filter((x) => x.deve > 0.01).length,
      due,
      dueTotal: roundMoney(due.reduce((s, x) => s + settlementRemaining(x), 0)),
      overdue: due.some((d) => d.dataPrevista < todayISO),
    };
  }, [snapshot.suppliers, snapshot.consignmentMoves, snapshot.settlements, todayISO]);

  const cityBreakdown = useMemo(() => {
    if (activeCity !== 'all') return [];
    return computeCityBreakdown(
      snapshot.sales,
      snapshot.installments,
      snapshot.cities,
      periodStartISO,
      todayISO
    );
  }, [activeCity, snapshot.sales, snapshot.installments, snapshot.cities, periodStartISO, todayISO]);

  const seasonality = useMemo(() => {
    const raw = computeSeasonalitySeries(scopedSales);
    return raw.map((point) => ({
      ...point,
      label: formatMonthLabel(point.yearMonth),
    }));
  }, [scopedSales]);

  const peakMonth = useMemo(() => {
    if (seasonality.length === 0) return null;
    return seasonality.reduce((best, curr) =>
      curr.faturamento > best.faturamento ? curr : best
    );
  }, [seasonality]);

  const ranking = useMemo(
    () =>
      computeProductProfitRanking(
        scopedSaleItems,
        scopedSales,
        periodStartISO
      ).slice(0, 8),
    [scopedSaleItems, scopedSales, periodStartISO]
  );

  const lowStockProducts = useMemo(
    () =>
      availableProducts
        .filter((p) => p.ativo && p.estoqueAtual <= p.estoqueMinimo)
        .sort((a, b) => a.estoqueAtual - b.estoqueAtual),
    [availableProducts]
  );

  const urgentInstallments = useMemo(() => {
    return scopedInstallments
      .map((inst) => ({
        ...inst,
        computedStatus: computeInstallmentStatus(inst, todayISO),
        remaining: roundMoney(Math.max(0, inst.valorPrevisto - inst.valorPago)),
      }))
      .filter((inst) => inst.computedStatus !== 'Pago' && inst.remaining > 0.01)
      .sort((a, b) => a.dataPrevista.localeCompare(b.dataPrevista));
  }, [scopedInstallments, todayISO]);

  function toggleAccordion(key: keyof typeof openAccordions) {
    setOpenAccordions((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  return (
    <div className="space-y-5">
      {/* Header & Period Switcher */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
            {activeCity === 'all'
              ? 'Visão Geral do Negócio'
              : `Visão Geral — ${activeCityName}`}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {activeCity === 'all'
              ? 'Índices globais consolidados de todas as cidades.'
              : `Indicadores isolados da frente ${activeCityName} (estoque global compartilhado).`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PeriodSelector
            value={period}
            onChange={setPeriod}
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

          <button
            type="button"
            onClick={() => setActiveTab('entry')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 lg:hidden"
          >
            <Camera className="h-3.5 w-3.5" />
            Nova Nota
          </button>
        </div>
      </div>

      {/* KPIs: 1x1 para Faturamento & Lucro, 2x2 para A Receber & Alertas de Estoque */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <KpiCard
            label="Faturamento no Período"
            value={formatCurrency(metrics.faturamento)}
            hint={`${metrics.totalVendas} venda(s) · Ticket ${formatCurrency(metrics.ticketMedio)}`}
            icon={<DollarSign className="h-5 w-5" />}
            tone="neutral"
          />
          <KpiCard
            label="Lucro Líquido Estimado"
            value={formatCurrency(metrics.lucroLiquido)}
            hint={`Margem média de ${formatPercent(metrics.margemMedia)}`}
            icon={<TrendingUp className="h-5 w-5" />}
            tone="emerald"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_rgba(15,23,42,0.03)] sm:p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-500 sm:text-xs dark:text-slate-400">
                  A Receber (Fiado)
                </p>
                <p className="mt-1 text-lg font-bold tracking-tight text-slate-900 tabular-nums sm:text-2xl dark:text-slate-50">
                  {formatCurrency(metrics.aReceber)}
                </p>
                <p className="mt-1 truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {metrics.atrasado > 0
                    ? `${formatCurrency(metrics.atrasado)} atraso`
                    : 'Em dia'}
                </p>
              </div>
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset sm:h-10 sm:w-10 ${
                  metrics.atrasado > 0
                    ? 'bg-rose-50 text-rose-700 ring-rose-600/15 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-400/20'
                    : 'bg-amber-50 text-amber-700 ring-amber-600/15 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-400/20'
                }`}
              >
                <CalendarClock className="h-4 w-4 sm:h-5 sm:w-5" />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_rgba(15,23,42,0.03)] sm:p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-500 sm:text-xs dark:text-slate-400">
                  Alertas de Estoque
                </p>
                <p className="mt-1 text-lg font-bold tracking-tight text-slate-900 tabular-nums sm:text-2xl dark:text-slate-50">
                  {metrics.estoqueBaixoCount}
                </p>
                <p className="mt-1 truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {metrics.estoqueBaixoCount > 0 ? 'Itens p/ repor' : 'Estoque OK'}
                </p>
              </div>
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset sm:h-10 sm:w-10 ${
                  metrics.estoqueBaixoCount > 0
                    ? 'bg-amber-50 text-amber-700 ring-amber-600/15 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-400/20'
                    : 'bg-emerald-50 text-emerald-700 ring-emerald-600/15 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-400/20'
                }`}
              >
                <PackageOpen className="h-4 w-4 sm:h-5 sm:w-5" />
              </div>
            </div>
          </div>
        </div>

        {consignment.hasData ? (
          <button
            type="button"
            onClick={() => setActiveTab('suppliers')}
            className="flex w-full items-start justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white p-3.5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_rgba(15,23,42,0.03)] transition hover:border-amber-300 sm:p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500 sm:text-xs dark:text-slate-400">
                A Repassar (Consignado)
              </p>
              <p className="mt-1 text-lg font-bold tracking-tight text-slate-900 tabular-nums sm:text-2xl dark:text-slate-50">
                {formatCurrency(consignment.deve)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {consignment.due.length > 0
                  ? `${consignment.due.length} acerto(s) ${
                      consignment.overdue ? 'atrasado(s) ou para hoje' : 'para hoje'
                    }: ${formatCurrency(consignment.dueTotal)}`
                  : consignment.fornecedoresDevendo > 0
                  ? `Vendido e ainda não pago a ${consignment.fornecedoresDevendo} fornecedor(es)`
                  : 'Nada a repassar'}
              </p>
            </div>
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset sm:h-10 sm:w-10 ${
                consignment.overdue
                  ? 'bg-rose-50 text-rose-700 ring-rose-600/15 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-400/20'
                  : 'bg-amber-50 text-amber-700 ring-amber-600/15 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-400/20'
              }`}
            >
              <HandCoins className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
          </button>
        ) : null}
      </div>

      {/* Desempenho por Cidade (apenas na visão Global) */}
      {activeCity === 'all' && cityBreakdown.length > 0 ? (
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                Desempenho por Cidade
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Toque em uma cidade para isolar vendas, fiado e clientes daquela frente.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {cityBreakdown.map((row) => {
              const meta = CITY_COLOR_META[row.color] ?? CITY_COLOR_META.slate;
              return (
                <button
                  key={row.cityId}
                  type="button"
                  disabled={row.isUntagged}
                  onClick={() => {
                    if (!row.isUntagged) setActiveCity(row.cityId);
                  }}
                  className={`rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-left transition dark:border-slate-800 dark:bg-slate-950/50 ${
                    row.isUntagged
                      ? 'opacity-80 cursor-default'
                      : 'hover:border-emerald-300 hover:bg-white dark:hover:border-emerald-700 dark:hover:bg-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                      <span className={`h-2.5 w-2.5 rounded-full ${meta.dotClass}`} />
                      {row.label}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                      {formatPercent(row.sharePercent)}
                    </span>
                  </div>

                  <p className="mt-2 text-base font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-50">
                    {formatCurrency(row.faturamento)}
                  </p>

                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full ${meta.dotClass}`}
                      style={{ width: `${Math.min(100, Math.max(4, row.sharePercent))}%` }}
                    />
                  </div>

                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      Lucro {formatCurrency(row.lucro)}
                    </span>
                    <span className="tabular-nums">{row.vendas} venda(s)</span>
                  </div>
                  {row.aReceber > 0 ? (
                    <p className="mt-1 text-[10px] text-amber-700 dark:text-amber-400">
                      Fiado aberto: {formatCurrency(row.aReceber)}
                    </p>
                  ) : null}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Gráfico de Sazonalidade */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
              Sazonalidade: Vendas vs. Lucro
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Identifique os meses de maior procura e margem.
            </p>
          </div>
          {peakMonth ? (
            <StatusBadge
              label={`Pico: ${peakMonth.label} (${formatCurrency(peakMonth.faturamento)})`}
              variant="emerald"
            />
          ) : null}
        </div>

        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={seasonality} margin={{ top: 8, right: 24, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0f172a" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#0f172a" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="profGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#059669" stopOpacity={0.32} />
                  <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                </linearGradient>
              </defs>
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
                contentStyle={{
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  fontSize: '12px',
                }}
              />
              <Area
                type="monotone"
                dataKey="faturamento"
                stroke="#334155"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#revGrad)"
              />
              <Area
                type="monotone"
                dataKey="lucro"
                stroke="#059669"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#profGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Menus Sanfona (Accordions) */}
      <div className="space-y-3">
        {/* Sanfona 1: Lucro por Produto & Cesta */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            aria-expanded={openAccordions.ranking}
            onClick={() => toggleAccordion('ranking')}
            className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
          >
            <div className="flex items-center gap-2.5">
              <TrendingUp className="h-4 w-4 text-emerald-600" />
              <span className="text-sm font-bold text-slate-900 dark:text-slate-50">
                Lucro por Produto & Cesta
              </span>
              <StatusBadge label={`${ranking.length}`} variant="emerald" />
            </div>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform ${
                openAccordions.ranking ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openAccordions.ranking ? (
            <div className="border-t border-slate-100 px-5 py-3 dark:border-slate-800">
              {ranking.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  Nenhuma venda registrada neste período.
                </p>
              ) : (
                <div className="space-y-2">
                  {ranking.map((row) => (
                    <button
                      key={row.key}
                      type="button"
                      onClick={() => setSelectedDetail({ kind: 'profit', row })}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5 text-left transition hover:border-emerald-200 hover:bg-emerald-50/40 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:bg-slate-800/60"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {row.itemNome}
                          </p>
                          <StatusBadge
                            label={row.tipo === 'cesta' ? 'Cesta' : 'Avulso'}
                            variant={row.tipo === 'cesta' ? 'blue' : 'slate'}
                          />
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {formatNumber(row.quantidadeVendida)} vendidos · Receita{' '}
                          {formatCurrency(row.receitaTotal)}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                          {formatCurrency(row.lucroTotal)}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {formatPercent(row.margemPercent)}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </section>

        {/* Sanfona 2: Fiados Próximos / Atrasados */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            aria-expanded={openAccordions.credit}
            onClick={() => toggleAccordion('credit')}
            className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
          >
            <div className="flex items-center gap-2.5">
              <CalendarClock className="h-4 w-4 text-amber-600" />
              <span className="text-sm font-bold text-slate-900 dark:text-slate-50">
                Fiados Próximos / Atrasados
              </span>
              <StatusBadge
                label={`${urgentInstallments.length}`}
                variant={urgentInstallments.length > 0 ? 'amber' : 'slate'}
              />
            </div>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform ${
                openAccordions.credit ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openAccordions.credit ? (
            <div className="border-t border-slate-100 px-5 py-3 dark:border-slate-800">
              {urgentInstallments.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  Nenhum pagamento pendente no momento.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {urgentInstallments.map((inst) => (
                    <button
                      key={inst.id}
                      type="button"
                      onClick={() => setSelectedDetail({ kind: 'credit', inst })}
                      className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {inst.clienteNome}
                          </p>
                          {activeCity === 'all' ? (
                            <CityBadge
                              city={resolveInstallmentCityName(inst, saleById, snapshot.cities)}
                              cities={snapshot.cities}
                              compact
                            />
                          ) : null}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Parcela {inst.numeroParcela} · Vence em{' '}
                          {formatDateBR(inst.dataPrevista)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatCurrency(inst.remaining)}
                        </span>
                        <StatusBadge
                          label={inst.computedStatus}
                          variant={
                            inst.computedStatus === 'Atrasado'
                              ? 'rose'
                              : inst.computedStatus === 'Parcial'
                              ? 'amber'
                              : 'slate'
                          }
                        />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </section>

        {/* Sanfona 3: Produtos para Reposição */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            aria-expanded={openAccordions.stock}
            onClick={() => toggleAccordion('stock')}
            className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
          >
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              <span className="text-sm font-bold text-slate-900 dark:text-slate-50">
                Produtos para Reposição
              </span>
              <StatusBadge
                label={`${lowStockProducts.length}`}
                variant={lowStockProducts.length > 0 ? 'amber' : 'emerald'}
              />
            </div>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform ${
                openAccordions.stock ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openAccordions.stock ? (
            <div className="border-t border-slate-100 px-5 py-3 dark:border-slate-800">
              {lowStockProducts.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  Todos os produtos estão acima do estoque mínimo.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {lowStockProducts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedDetail({ kind: 'stock', product: p })}
                      className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {p.nome}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Mínimo ideal: {p.estoqueMinimo} {p.unidade} · Último custo:{' '}
                          {formatCurrency(p.ultimoCusto)}
                        </p>
                      </div>
                      <StatusBadge
                        label={`${p.estoqueAtual} ${p.unidade}`}
                        variant={p.estoqueAtual === 0 ? 'rose' : 'amber'}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </section>
      </div>

      {/* Detail Modal para qualquer item clicado */}
      <DetailModal
        open={Boolean(selectedDetail)}
        onClose={() => setSelectedDetail(null)}
        title={
          selectedDetail?.kind === 'profit'
            ? selectedDetail.row.itemNome
            : selectedDetail?.kind === 'credit'
            ? selectedDetail.inst.clienteNome
            : selectedDetail?.kind === 'stock'
            ? selectedDetail.product.nome
            : ''
        }
        subtitle={
          selectedDetail?.kind === 'profit'
            ? selectedDetail.row.tipo === 'cesta'
              ? 'Desempenho da Cesta Básica'
              : 'Desempenho do Produto Avulso'
            : selectedDetail?.kind === 'credit'
            ? `Parcela ${selectedDetail.inst.numeroParcela} · Vence em ${formatDateBR(
                selectedDetail.inst.dataPrevista
              )}`
            : selectedDetail?.kind === 'stock'
            ? `${selectedDetail.product.categoria} · Alerta de reposição`
            : undefined
        }
        badge={
          selectedDetail?.kind === 'profit' ? (
            <StatusBadge
              label={`Margem ${formatPercent(selectedDetail.row.margemPercent)}`}
              variant="emerald"
            />
          ) : selectedDetail?.kind === 'credit' ? (
            <StatusBadge
              label={selectedDetail.inst.computedStatus}
              variant={
                selectedDetail.inst.computedStatus === 'Atrasado'
                  ? 'rose'
                  : selectedDetail.inst.computedStatus === 'Parcial'
                  ? 'amber'
                  : 'slate'
              }
            />
          ) : selectedDetail?.kind === 'stock' ? (
            <StatusBadge
              label={`${selectedDetail.product.estoqueAtual} ${selectedDetail.product.unidade}`}
              variant={selectedDetail.product.estoqueAtual === 0 ? 'rose' : 'amber'}
            />
          ) : null
        }
        footer={
          selectedDetail?.kind === 'credit' ? (
            <>
              <a
                href={buildWhatsAppReminderUrl(
                  selectedDetail.inst.clienteTelefone,
                  selectedDetail.inst.clienteNome,
                  selectedDetail.inst.remaining,
                  selectedDetail.inst.dataPrevista,
                  settings.companyName
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Lembrar no WhatsApp
              </a>
              <button
                type="button"
                onClick={() => {
                  setSelectedDetail(null);
                  setActiveTab('credit');
                }}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Abrir Fiado
              </button>
            </>
          ) : selectedDetail?.kind === 'stock' ? (
            <button
              type="button"
              onClick={() => {
                setSelectedDetail(null);
                setActiveTab('entry');
              }}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Registrar Compra
            </button>
          ) : selectedDetail?.kind === 'profit' ? (
            <button
              type="button"
              onClick={() => {
                setSelectedDetail(null);
                setActiveTab('inventory');
              }}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Ver no Estoque
            </button>
          ) : null
        }
      >
        {selectedDetail?.kind === 'profit' ? (
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
              <p className="text-[11px] text-slate-500">Quantidade Vendida</p>
              <p className="mt-1 text-sm font-bold tabular-nums">
                {formatNumber(selectedDetail.row.quantidadeVendida)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
              <p className="text-[11px] text-slate-500">Receita no Período</p>
              <p className="mt-1 text-sm font-bold tabular-nums">
                {formatCurrency(selectedDetail.row.receitaTotal)}
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50/70 p-3 dark:bg-emerald-950/40">
              <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                Lucro Gerado
              </p>
              <p className="mt-1 text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                {formatCurrency(selectedDetail.row.lucroTotal)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
              <p className="text-[11px] text-slate-500">
                {selectedDetail.row.tipo === 'cesta'
                  ? 'Cestas Montáveis / Custo'
                  : 'Estoque Atual / Custo'}
              </p>
              <p className="mt-1 text-sm font-bold tabular-nums">
                {selectedDetail.row.tipo === 'cesta'
                  ? `${calculateBuildableBaskets(
                      selectedDetail.row.itemId,
                      snapshot.basketItems,
                      availableProducts
                    )} un · ${formatCurrency(
                      calculateBasketCost(
                        selectedDetail.row.itemId,
                        snapshot.basketItems,
                        snapshot.products
                      )
                    )}`
                  : (() => {
                      const prod = snapshot.products.find(
                        (x) => x.id === selectedDetail.row.itemId
                      );
                      return prod
                        ? `${prod.estoqueAtual} ${prod.unidade} · ${formatCurrency(
                            prod.custoMedio
                          )}`
                        : '-';
                    })()}
              </p>
            </div>
          </div>
        ) : null}

        {selectedDetail?.kind === 'credit' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Previsto</p>
                <p className="mt-1 font-bold tabular-nums">
                  {formatCurrency(selectedDetail.inst.valorPrevisto)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Já Pago</p>
                <p className="mt-1 font-bold tabular-nums">
                  {formatCurrency(selectedDetail.inst.valorPago)}
                </p>
              </div>
              <div className="rounded-xl bg-amber-50/80 p-3 dark:bg-amber-950/40">
                <p className="text-[11px] text-amber-800 dark:text-amber-300">Restante</p>
                <p className="mt-1 font-bold tabular-nums text-amber-800 dark:text-amber-300">
                  {formatCurrency(selectedDetail.inst.remaining)}
                </p>
              </div>
            </div>
            <div className="rounded-xl border border-slate-100 p-3 dark:border-slate-800">
              <p className="mb-1.5 text-[11px] font-semibold text-slate-500">
                Itens dessa venda
              </p>
              <ul className="space-y-1">
                {snapshot.saleItems
                  .filter((si) => si.vendaId === selectedDetail.inst.vendaId)
                  .map((si) => (
                    <li key={si.id} className="flex justify-between">
                      <span>
                        {formatNumber(si.quantidade)}x {si.itemNome}
                      </span>
                      <span className="font-semibold tabular-nums">
                        {formatCurrency(si.subtotal)}
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          </div>
        ) : null}

        {selectedDetail?.kind === 'stock' ? (
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
              <p className="text-[11px] text-slate-500">Estoque Atual / Mínimo</p>
              <p className="mt-1 font-bold tabular-nums">
                {selectedDetail.product.estoqueAtual} /{' '}
                {selectedDetail.product.estoqueMinimo} {selectedDetail.product.unidade}
              </p>
            </div>
            <div className="rounded-xl bg-amber-50/80 p-3 dark:bg-amber-950/40">
              <p className="text-[11px] text-amber-800 dark:text-amber-300">
                Sugestão de Reposição
              </p>
              <p className="mt-1 font-bold tabular-nums text-amber-800 dark:text-amber-300">
                +
                {Math.max(
                  1,
                  selectedDetail.product.estoqueMinimo * 2 -
                    selectedDetail.product.estoqueAtual
                )}{' '}
                {selectedDetail.product.unidade}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
              <p className="text-[11px] text-slate-500">Custo Médio / Último</p>
              <p className="mt-1 font-bold tabular-nums">
                {formatCurrency(selectedDetail.product.custoMedio)} /{' '}
                {formatCurrency(selectedDetail.product.ultimoCusto)}
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50/70 p-3 dark:bg-emerald-950/40">
              <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                Preço Venda (Lucro Un.)
              </p>
              <p className="mt-1 font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                {formatCurrency(selectedDetail.product.precoVenda)} (
                {formatCurrency(
                  roundMoney(
                    selectedDetail.product.precoVenda -
                      selectedDetail.product.custoMedio
                  )
                )}
                )
              </p>
            </div>
          </div>
        ) : null}
      </DetailModal>
    </div>
  );
}
