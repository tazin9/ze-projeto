import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  PieChart as PieChartIcon,
  TrendingUp,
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
import {
  calculateBasketCost,
  calculateBuildableBaskets,
  compareMonths,
  computePaymentMethodBreakdown,
  computeProductProfitRanking,
  computeSeasonalitySeries,
  computeTypeSplit,
  type ProductProfitRow,
} from '../lib/calculations';
import {
  formatCurrency,
  formatMonthLabel,
  formatNumber,
  formatPercent,
} from '../lib/formatters';
import { getAvailableMonths } from '../lib/reports';
import { StatusBadge } from '../components/ui/StatusBadge';
import { DetailModal } from '../components/ui/DetailModal';

const PIE_COLORS = ['#059669', '#0f172a', '#0284c7', '#d97706'];

export function SummariesPage() {
  const { snapshot, setActiveTab } = useApp();

  const availableMonths = useMemo(
    () => getAvailableMonths(snapshot.sales, snapshot.purchases),
    [snapshot.sales, snapshot.purchases]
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
    () => compareMonths(snapshot.sales, resolvedMonthA, resolvedMonthB),
    [snapshot.sales, resolvedMonthA, resolvedMonthB]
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

  const allRanking = useMemo(
    () => computeProductProfitRanking(snapshot.saleItems),
    [snapshot.saleItems]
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

  const paymentBreakdown = useMemo(
    () => computePaymentMethodBreakdown(snapshot.sales),
    [snapshot.sales]
  );

  const typeSplit = useMemo(
    () => computeTypeSplit(snapshot.saleItems),
    [snapshot.saleItems]
  );

  const marginTrend = useMemo(() => {
    return computeSeasonalitySeries(snapshot.sales).map((pt) => ({
      label: formatMonthLabel(pt.yearMonth),
      margem:
        pt.faturamento > 0
          ? Math.round((pt.lucro / pt.faturamento) * 1000) / 10
          : 0,
      vendas: pt.vendas,
    }));
  }, [snapshot.sales]);

  const [detailItem, setDetailItem] = useState<ProductProfitRow | null>(null);

  function toggleCompareItem(key: string) {
    setSelectedKeys((prev) => {
      if (prev.includes(key)) {
        return prev.length > 1 ? prev.filter((k) => k !== key) : prev;
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), key];
      }
      return [...prev, key];
    });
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

  const detailCatalogInfo = useMemo(() => {
    if (!detailItem) return null;
    if (detailItem.tipo === 'produto') {
      const p = snapshot.products.find((x) => x.id === detailItem.itemId);
      return { kind: 'produto' as const, product: p };
    }
    const b = snapshot.baskets.find((x) => x.id === detailItem.itemId);
    const cost = b
      ? calculateBasketCost(b.id, snapshot.basketItems, snapshot.products)
      : 0;
    const buildable = b
      ? calculateBuildableBaskets(b.id, snapshot.basketItems, snapshot.products)
      : 0;
    return { kind: 'cesta' as const, basket: b, cost, buildable };
  }, [detailItem, snapshot.basketItems, snapshot.baskets, snapshot.products]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
          Resumos & Comparações
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Compare meses, confronte produtos e cestas, veja formas de pagamento e evolução da margem.
        </p>
      </div>

      {/* Bloco 1: Comparação entre 2 meses */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
              Comparar Meses
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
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
                Ref ({formatMonthLabel(resolvedMonthB)}):{' '}
                {formatCurrency(monthComparison.monthB.faturamento)}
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
                Ref ({formatMonthLabel(resolvedMonthB)}):{' '}
                {formatCurrency(monthComparison.monthB.lucro)}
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
                Ref: {monthComparison.monthB.vendas} vendas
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
                <Bar dataKey="faturamento" name="faturamento" fill="#334155" radius={[6, 6, 0, 0]} />
                <Bar dataKey="lucro" name="lucro" fill="#059669" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Bloco 2: Comparar Produtos e Cestas */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-emerald-600" />
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
              Comparar Produtos e Cestas (selecione até 4)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Clique nos itens abaixo para comparar e clique em qualquer linha da tabela para ver detalhes.
            </p>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap gap-1.5">
          {allRanking.map((row) => {
            const selected = activeSelectedKeys.includes(row.key);
            return (
              <button
                key={row.key}
                type="button"
                onClick={() => toggleCompareItem(row.key)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  selected
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                {row.itemNome}
              </button>
            );
          })}
        </div>

        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={comparedItems.map((c) => ({
                nome: c.itemNome.length > 18 ? `${c.itemNome.slice(0, 16)}…` : c.itemNome,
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
                  onClick={() => setDetailItem(row)}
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
      </section>

      {/* Bloco 3 e 4: Formas de Pagamento + Cestas vs Avulsos & Evolução da Margem */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center gap-2">
            <PieChartIcon className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
              Formas de Pagamento
            </h2>
          </div>

          <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={paymentBreakdown}
                    dataKey="total"
                    nameKey="label"
                    innerRadius={42}
                    outerRadius={72}
                    paddingAngle={3}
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
                <div
                  key={item.method}
                  className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-950/60"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: PIE_COLORS[index % PIE_COLORS.length] }}
                    />
                    <span className="font-semibold">{item.label}</span>
                    <span className="text-[11px] text-slate-400">({item.count})</span>
                  </div>
                  <div className="text-right tabular-nums">
                    <span className="font-bold">{formatCurrency(item.total)}</span>
                    <span className="ml-1.5 text-[11px] text-slate-500">
                      {formatPercent(item.percent)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
              Cestas vs. Avulsos & Margem Mensal (%)
            </h2>
          </div>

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

          <div className="h-36 w-full">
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
        </section>
      </div>

      {/* Modal de Detalhe ao clicar na tabela */}
      <DetailModal
        open={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        title={detailItem?.itemNome ?? ''}
        subtitle={
          detailItem?.tipo === 'cesta' ? 'Cesta Básica (Kit)' : 'Produto Avulso'
        }
        badge={
          detailItem ? (
            <StatusBadge
              label={`Margem ${formatPercent(detailItem.margemPercent)}`}
              variant="emerald"
            />
          ) : null
        }
        footer={
          <button
            type="button"
            onClick={() => {
              setDetailItem(null);
              setActiveTab('inventory');
            }}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            Ver no Estoque
          </button>
        }
      >
        {detailItem ? (
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
              <p className="text-[11px] text-slate-500">Quantidade Vendida</p>
              <p className="mt-1 text-sm font-bold tabular-nums">
                {formatNumber(detailItem.quantidadeVendida)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
              <p className="text-[11px] text-slate-500">Receita Gerada</p>
              <p className="mt-1 text-sm font-bold tabular-nums">
                {formatCurrency(detailItem.receitaTotal)}
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50/70 p-3 dark:bg-emerald-950/40">
              <p className="text-[11px] text-emerald-700 dark:text-emerald-300">Lucro Total</p>
              <p className="mt-1 text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                {formatCurrency(detailItem.lucroTotal)}
              </p>
            </div>
            {detailCatalogInfo?.kind === 'produto' && detailCatalogInfo.product ? (
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Estoque Atual / Custo Médio</p>
                <p className="mt-1 text-sm font-bold tabular-nums">
                  {detailCatalogInfo.product.estoqueAtual}{' '}
                  {detailCatalogInfo.product.unidade} ·{' '}
                  {formatCurrency(detailCatalogInfo.product.custoMedio)}
                </p>
              </div>
            ) : detailCatalogInfo?.kind === 'cesta' ? (
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Montáveis / Custo Atual</p>
                <p className="mt-1 text-sm font-bold tabular-nums">
                  {detailCatalogInfo.buildable} cestas ·{' '}
                  {formatCurrency(detailCatalogInfo.cost)}
                </p>
              </div>
            ) : null}
          </div>
        ) : null}
      </DetailModal>
    </div>
  );
}
