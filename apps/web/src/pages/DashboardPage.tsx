import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  Camera,
  DollarSign,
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
  computeDashboardMetrics,
  computeInstallmentStatus,
  computeProductProfitRanking,
  computeSeasonalitySeries,
} from '../lib/calculations';
import {
  formatCurrency,
  formatDateBR,
  formatMonthLabel,
  formatNumber,
  formatPercent,
  getTodayISO,
} from '../lib/formatters';
import { KpiCard } from '../components/ui/KpiCard';
import { StatusBadge } from '../components/ui/StatusBadge';

type PeriodFilter = '30d' | '90d' | '180d' | 'all';

function getPeriodStartISO(period: PeriodFilter): string | null {
  if (period === 'all') return null;
  const days = period === '30d' ? 30 : period === '90d' ? 90 : 180;
  const d = new Date();
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export function DashboardPage() {
  const { snapshot, setActiveTab } = useApp();
  const [period, setPeriod] = useState<PeriodFilter>('180d');
  const todayISO = getTodayISO();

  const periodStartISO = useMemo(() => getPeriodStartISO(period), [period]);

  const metrics = useMemo(
    () =>
      computeDashboardMetrics(
        snapshot.sales,
        snapshot.installments,
        snapshot.products,
        periodStartISO,
        todayISO
      ),
    [snapshot.sales, snapshot.installments, snapshot.products, periodStartISO, todayISO]
  );

  const seasonality = useMemo(() => {
    const raw = computeSeasonalitySeries(snapshot.sales);
    return raw.map((point) => ({
      ...point,
      label: formatMonthLabel(point.yearMonth),
    }));
  }, [snapshot.sales]);

  const peakMonth = useMemo(() => {
    if (seasonality.length === 0) return null;
    return seasonality.reduce((best, curr) =>
      curr.faturamento > best.faturamento ? curr : best
    );
  }, [seasonality]);

  const ranking = useMemo(
    () => computeProductProfitRanking(snapshot.saleItems, snapshot.sales, periodStartISO).slice(0, 6),
    [snapshot.saleItems, snapshot.sales, periodStartISO]
  );

  const lowStockProducts = useMemo(
    () =>
      snapshot.products
        .filter((p) => p.ativo && p.estoqueAtual <= p.estoqueMinimo)
        .sort((a, b) => a.estoqueAtual - b.estoqueAtual)
        .slice(0, 5),
    [snapshot.products]
  );

  const urgentInstallments = useMemo(() => {
    return snapshot.installments
      .map((inst) => ({
        ...inst,
        computedStatus: computeInstallmentStatus(inst, todayISO),
        remaining: Math.max(0, inst.valorPrevisto - inst.valorPago),
      }))
      .filter((inst) => inst.computedStatus !== 'Pago' && inst.remaining > 0.01)
      .sort((a, b) => a.dataPrevista.localeCompare(b.dataPrevista))
      .slice(0, 5);
  }, [snapshot.installments, todayISO]);

  return (
    <div className="space-y-6">
      {/* Header & Period Switcher */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
            Visão Geral do Negócio
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Acompanhe vendas, lucro por produto, sazonalidade e recebimentos fiado.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filtro de período"
            className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900"
          >
            {(
              [
                ['30d', '30 dias'],
                ['90d', '3 meses'],
                ['180d', '6 meses'],
                ['all', 'Tudo'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setPeriod(value)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  period === value
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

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

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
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
        <KpiCard
          label="A Receber (Fiado)"
          value={formatCurrency(metrics.aReceber)}
          hint={
            metrics.atrasado > 0
              ? `${formatCurrency(metrics.atrasado)} em atraso`
              : 'Nenhuma parcela vencida'
          }
          icon={<CalendarClock className="h-5 w-5" />}
          tone={metrics.atrasado > 0 ? 'rose' : 'amber'}
        />
        <KpiCard
          label="Alertas de Estoque"
          value={String(metrics.estoqueBaixoCount)}
          hint={
            metrics.estoqueBaixoCount > 0
              ? 'Itens abaixo ou no mínimo'
              : 'Estoque saudável'
          }
          icon={<PackageOpen className="h-5 w-5" />}
          tone={metrics.estoqueBaixoCount > 0 ? 'amber' : 'emerald'}
        />
      </div>

      {/* Seasonality Chart + Profit Ranking */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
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

          <div className="h-64 w-full">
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

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                Lucro por Produto & Cesta
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ranking de itens que geram mais retorno.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('inventory')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
            >
              Ver estoque
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-3">
            {ranking.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Nenhuma venda registrada neste período.
              </p>
            ) : (
              ranking.map((row) => (
                <div
                  key={row.key}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/50"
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
                    <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      {formatPercent(row.margemPercent)}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Actionable Panels: Fiado & Low Stock */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
              Fiados Próximos / Atrasados
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('credit')}
              className="text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              Gerenciar fiados
            </button>
          </div>
          {urgentInstallments.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              Nenhum pagamento pendente no momento.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {urgentInstallments.map((inst) => (
                <div key={inst.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {inst.clienteNome}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Parcela {inst.numeroParcela} · Vence em {formatDateBR(inst.dataPrevista)}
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
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-50">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              Produtos para Reposição
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('inventory')}
              className="text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              Ver todos
            </button>
          </div>
          {lowStockProducts.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              Todos os produtos estão acima do estoque mínimo.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {lowStockProducts.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 py-2.5">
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
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
