import { useMemo, useState } from 'react';
import { ExternalLink, PackageCheck, Search, Truck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  computeSupplierSummaries,
  type SupplierSummary,
} from '../lib/calculations';
import { formatCurrency, formatDateBR, formatNumber } from '../lib/formatters';
import { KpiCard } from '../components/ui/KpiCard';
import { EmptyState } from '../components/ui/EmptyState';
import { DetailModal } from '../components/ui/DetailModal';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ConsignmentPanel } from '../components/consignment/ConsignmentPanel';

type SupplierSort = 'total' | 'count' | 'recent';

export function SuppliersPage() {
  const { snapshot } = useApp();
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SupplierSort>('total');
  const [selectedSupplier, setSelectedSupplier] =
    useState<SupplierSummary | null>(null);

  const allSuppliers = useMemo(
    () =>
      computeSupplierSummaries(snapshot.purchases, snapshot.purchaseItems),
    [snapshot.purchases, snapshot.purchaseItems]
  );

  const visibleSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = allSuppliers.filter((s) =>
      q ? s.name.toLowerCase().includes(q) : true
    );
    return filtered.slice().sort((a, b) => {
      if (sortBy === 'count') return b.purchaseCount - a.purchaseCount;
      if (sortBy === 'recent')
        return b.lastPurchaseDate.localeCompare(a.lastPurchaseDate);
      return b.totalPurchased - a.totalPurchased;
    });
  }, [allSuppliers, search, sortBy]);

  const topSupplier = allSuppliers[0] ?? null;
  const grandTotalPurchased = allSuppliers.reduce(
    (s, x) => s + x.totalPurchased,
    0
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
          Fornecedores
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Consignado por fornecedor, compras de estoque próprio e histórico de notas.
        </p>
      </div>

      <ConsignmentPanel />

      <h2 className="pt-2 text-base font-bold text-slate-900 dark:text-slate-50">Compras (estoque próprio)</h2>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <KpiCard
          label="Fornecedores"
          value={String(allSuppliers.length)}
          hint="Com compras"
          icon={<Truck className="h-5 w-5" />}
          tone="neutral"
        />
        <KpiCard
          label="Total Comprado"
          value={formatCurrency(grandTotalPurchased)}
          hint={`${snapshot.purchases.length} nota(s)`}
          icon={<Truck className="h-5 w-5" />}
          tone="neutral"
        />
        <div className="col-span-2 sm:col-span-1">
          <KpiCard
            label="Principal Fornecedor"
            value={topSupplier ? formatCurrency(topSupplier.totalPurchased) : 'R$ 0,00'}
            hint={topSupplier ? topSupplier.name : 'Sem compras'}
            icon={<PackageCheck className="h-5 w-5" />}
            tone="emerald"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-56 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar fornecedor..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs dark:border-slate-800 dark:bg-slate-900"
          />
        </div>

        <select
          aria-label="Ordenar fornecedores"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SupplierSort)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium dark:border-slate-800 dark:bg-slate-900"
        >
          <option value="total">Maior valor comprado</option>
          <option value="count">Mais compras</option>
          <option value="recent">Compra mais recente</option>
        </select>
      </div>

      {visibleSuppliers.length === 0 ? (
        <EmptyState
          icon={<Truck className="h-6 w-6" />}
          title="Nenhum fornecedor encontrado"
          description="Registre uma nova compra de estoque para listar fornecedores."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
              <tr>
                <th className="px-3 py-3 font-semibold sm:px-4">Fornecedor</th>
                <th className="px-3 py-3 text-center font-semibold sm:px-4 sm:text-left">Compras</th>
                <th className="hidden px-4 py-3 font-semibold sm:table-cell">Ticket Médio</th>
                <th className="px-3 py-3 text-right font-semibold sm:px-4 sm:text-left">Total Comprado</th>
                <th className="hidden px-4 py-3 text-right font-semibold sm:table-cell">Última Compra</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleSuppliers.map((sup) => (
                <tr
                  key={sup.name}
                  onClick={() => setSelectedSupplier(sup)}
                  className="cursor-pointer transition hover:bg-emerald-50/50 dark:hover:bg-slate-800/40"
                >
                  <td className="px-3 py-3 font-semibold text-slate-900 sm:px-4 dark:text-slate-100">
                    {sup.name}
                  </td>
                  <td className="px-3 py-3 text-center whitespace-nowrap tabular-nums sm:px-4 sm:text-left">
                    {sup.purchaseCount}x
                  </td>
                  <td className="hidden px-4 py-3 tabular-nums sm:table-cell">
                    {formatCurrency(sup.avgTicket)}
                  </td>
                  <td className="px-3 py-3 text-right font-bold whitespace-nowrap tabular-nums text-slate-900 sm:px-4 sm:text-left dark:text-slate-50">
                    {formatCurrency(sup.totalPurchased)}
                  </td>
                  <td className="hidden px-4 py-3 text-right tabular-nums text-slate-500 sm:table-cell">
                    {formatDateBR(sup.lastPurchaseDate)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <DetailModal
        open={Boolean(selectedSupplier)}
        onClose={() => setSelectedSupplier(null)}
        title={selectedSupplier?.name ?? ''}
        subtitle={
          selectedSupplier
            ? `${selectedSupplier.purchaseCount} compra(s) · Última em ${formatDateBR(
                selectedSupplier.lastPurchaseDate
              )}`
            : undefined
        }
        badge={
          selectedSupplier ? (
            <StatusBadge
              label={formatCurrency(selectedSupplier.totalPurchased)}
              variant="emerald"
            />
          ) : null
        }
      >
        {selectedSupplier ? (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Total Comprado</p>
                <p className="mt-1 font-bold tabular-nums">
                  {formatCurrency(selectedSupplier.totalPurchased)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Qtd. Compras</p>
                <p className="mt-1 font-bold tabular-nums">
                  {selectedSupplier.purchaseCount}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Ticket Médio</p>
                <p className="mt-1 font-bold tabular-nums">
                  {formatCurrency(selectedSupplier.avgTicket)}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-100 p-3 dark:border-slate-800">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Produtos Mais Comprados
              </p>
              {selectedSupplier.topItems.length === 0 ? (
                <p className="text-slate-500">Sem itens registrados.</p>
              ) : (
                <ul className="space-y-1.5">
                  {selectedSupplier.topItems.map((it) => (
                    <li
                      key={it.produtoId}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="truncate font-medium">{it.produtoNome}</span>
                      <span className="shrink-0 tabular-nums text-slate-600 dark:text-slate-300">
                        {formatNumber(it.quantidade)}x · Méd{' '}
                        {formatCurrency(it.avgUnitCost)} ·{' '}
                        <strong>{formatCurrency(it.subtotal)}</strong>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-slate-100 p-3 dark:border-slate-800">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Histórico de Notas ({selectedSupplier.purchases.length})
              </p>
              <div className="space-y-2">
                {selectedSupplier.purchases.map((p) => {
                  const items = snapshot.purchaseItems.filter(
                    (pi) => pi.compraId === p.id
                  );
                  return (
                    <div
                      key={p.id}
                      className="rounded-lg bg-slate-50/80 p-2.5 dark:bg-slate-950/60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{formatDateBR(p.data)}</span>
                        <span className="font-bold tabular-nums">
                          {formatCurrency(p.valorTotal)}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {items
                          .map((i) => `${formatNumber(i.quantidade)}x ${i.produtoNome}`)
                          .join(', ')}
                      </p>
                      {p.fotoUrl ? (
                        <a
                          href={p.fotoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 hover:underline"
                        >
                          Ver foto no Drive
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}
      </DetailModal>
    </div>
  );
}
