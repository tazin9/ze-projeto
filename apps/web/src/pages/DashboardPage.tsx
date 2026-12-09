import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Camera,
  ChevronDown,
  DollarSign,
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
  computeDashboardMetrics,
  computeInstallmentStatus,
  computeProductProfitRanking,
  computeSeasonalitySeries,
  roundMoney,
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
import type { CreditInstallment, Product } from '../types';
import { KpiCard } from '../components/ui/KpiCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { DetailModal } from '../components/ui/DetailModal';

type PeriodFilter = 'today' | '7d' | '30d' | '90d' | '180d' | 'all';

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
    period === '7d' ? 7 : period === '30d' ? 30 : period === '90d' ? 90 : 180;
  const d = new Date();
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export function DashboardPage() {
  const { snapshot, settings, setActiveTab } = useApp();
  const [period, setPeriod] = useState<PeriodFilter>('180d');
  const [openAccordions, setOpenAccordions] = useState({
    ranking: false,
    credit: false,
    stock: false,
  });
  const [selectedDetail, setSelectedDetail] = useState<DashboardDetail>(null);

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
    () =>
      computeProductProfitRanking(
        snapshot.saleItems,
        snapshot.sales,
        periodStartISO
      ).slice(0, 8),
    [snapshot.saleItems, snapshot.sales, periodStartISO]
  );

  const lowStockProducts = useMemo(
    () =>
      snapshot.products
        .filter((p) => p.ativo && p.estoqueAtual <= p.estoqueMinimo)
        .sort((a, b) => a.estoqueAtual - b.estoqueAtual),
    [snapshot.products]
  );

  const urgentInstallments = useMemo(() => {
    return snapshot.installments
      .map((inst) => ({
        ...inst,
        computedStatus: computeInstallmentStatus(inst, todayISO),
        remaining: roundMoney(Math.max(0, inst.valorPrevisto - inst.valorPago)),
      }))
      .filter((inst) => inst.computedStatus !== 'Pago' && inst.remaining > 0.01)
      .sort((a, b) => a.dataPrevista.localeCompare(b.dataPrevista));
  }, [snapshot.installments, todayISO]);

  function toggleAccordion(key: keyof typeof openAccordions) {
    setOpenAccordions((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  return (
    <div className="space-y-5">
      {/* Header & Period Switcher */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
            Visão Geral do Negócio
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Acompanhe vendas, lucro, fiado e reposição de forma limpa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filtro de período"
            className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900"
          >
            {(
              [
                ['today', 'Hoje'],
                ['7d', 'Últ. semana'],
                ['30d', 'Últ. mês'],
                ['90d', '3 meses'],
                ['180d', '6 meses'],
                ['all', 'Tudo'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setPeriod(value)}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition sm:text-xs ${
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
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4 dark:border-slate-800 dark:bg-slate-900">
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
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl sm:h-10 sm:w-10 ${
                  metrics.atrasado > 0
                    ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                    : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                <CalendarClock className="h-4 w-4 sm:h-5 sm:w-5" />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4 dark:border-slate-800 dark:bg-slate-900">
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
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl sm:h-10 sm:w-10 ${
                  metrics.estoqueBaixoCount > 0
                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                }`}
              >
                <PackageOpen className="h-4 w-4 sm:h-5 sm:w-5" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Gráfico de Sazonalidade */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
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
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {inst.clienteNome}
                        </p>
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
                      snapshot.products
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
