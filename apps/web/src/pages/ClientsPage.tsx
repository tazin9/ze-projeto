import { useMemo, useState } from 'react';
import { MessageCircle, Search, ShoppingBag, TrendingUp, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  buildWhatsAppReminderUrl,
  computeClientSummaries,
  type ClientSummary,
} from '../lib/calculations';
import {
  formatCurrency,
  formatDateBR,
  formatNumber,
  getTodayISO,
} from '../lib/formatters';
import { KpiCard } from '../components/ui/KpiCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState } from '../components/ui/EmptyState';
import { DetailModal } from '../components/ui/DetailModal';

type ClientSort = 'spent' | 'profit' | 'count' | 'credit';

export function ClientsPage() {
  const { snapshot, settings } = useApp();
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<ClientSort>('spent');
  const [selectedClient, setSelectedClient] = useState<ClientSummary | null>(null);

  const todayISO = getTodayISO();

  const allClients = useMemo(
    () =>
      computeClientSummaries(
        snapshot.sales,
        snapshot.saleItems,
        snapshot.installments,
        todayISO
      ),
    [snapshot.sales, snapshot.saleItems, snapshot.installments, todayISO]
  );

  const visibleClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = allClients.filter((c) => {
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
      );
    });
    return filtered.slice().sort((a, b) => {
      if (sortBy === 'profit') return b.totalProfit - a.totalProfit;
      if (sortBy === 'count') return b.salesCount - a.salesCount;
      if (sortBy === 'credit') return b.openCredit - a.openCredit;
      return b.totalSpent - a.totalSpent;
    });
  }, [allClients, search, sortBy]);

  const topClient = allClients[0] ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
          Clientes
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Descubra quem traz mais faturamento e lucro. Clique em qualquer cliente para ver compras e itens favoritos.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <KpiCard
          label="Total de Clientes"
          value={String(allClients.length)}
          hint="Com vendas"
          icon={<Users className="h-5 w-5" />}
          tone="neutral"
        />
        <KpiCard
          label="Mais Compras"
          value={
            allClients.length > 0
              ? `${Math.max(...allClients.map((c) => c.salesCount))}x`
              : '0x'
          }
          hint="Maior recorrência"
          icon={<ShoppingBag className="h-5 w-5" />}
          tone="neutral"
        />
        <div className="col-span-2 sm:col-span-1">
          <KpiCard
            label="Melhor Cliente"
            value={topClient ? formatCurrency(topClient.totalSpent) : 'R$ 0,00'}
            hint={topClient ? topClient.name : 'Sem vendas'}
            icon={<TrendingUp className="h-5 w-5" />}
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
            placeholder="Buscar cliente ou telefone..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs dark:border-slate-800 dark:bg-slate-900"
          />
        </div>

        <select
          aria-label="Ordenar clientes"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as ClientSort)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium dark:border-slate-800 dark:bg-slate-900"
        >
          <option value="spent">Maior faturamento</option>
          <option value="profit">Maior lucro gerado</option>
          <option value="count">Mais compras</option>
          <option value="credit">Maior fiado em aberto</option>
        </select>
      </div>

      {visibleClients.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="Nenhum cliente encontrado"
          description="Ajuste a busca ou registre uma nova venda."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
              <tr>
                <th className="px-3 py-3 font-semibold sm:px-4">Cliente</th>
                <th className="hidden px-4 py-3 font-semibold sm:table-cell">Compras</th>
                <th className="px-3 py-3 text-right font-semibold sm:px-4 sm:text-left">Total Gasto</th>
                <th className="px-3 py-3 text-right font-semibold sm:px-4 sm:text-left">Lucro</th>
                <th className="hidden px-4 py-3 font-semibold sm:table-cell">Fiado Aberto</th>
                <th className="hidden px-4 py-3 text-right font-semibold sm:table-cell">Última Compra</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleClients.map((c) => (
                <tr
                  key={c.name}
                  onClick={() => setSelectedClient(c)}
                  className="cursor-pointer transition hover:bg-emerald-50/50 dark:hover:bg-slate-800/40"
                >
                  <td className="px-3 py-3 sm:px-4">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {c.name}
                    </p>
                    <p className="hidden text-[11px] text-slate-500 sm:block">
                      {c.phone || 'Sem telefone'}
                    </p>
                  </td>
                  <td className="hidden px-4 py-3 tabular-nums sm:table-cell">
                    {c.salesCount}x · Ticket {formatCurrency(c.avgTicket)}
                  </td>
                  <td className="px-3 py-3 text-right font-bold whitespace-nowrap tabular-nums sm:px-4 sm:text-left">
                    {formatCurrency(c.totalSpent)}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold whitespace-nowrap tabular-nums text-emerald-700 sm:px-4 sm:text-left dark:text-emerald-400">
                    {formatCurrency(c.totalProfit)}
                  </td>
                  <td className="hidden px-4 py-3 tabular-nums sm:table-cell">
                    {c.openCredit > 0 ? (
                      <StatusBadge
                        label={formatCurrency(c.openCredit)}
                        variant={c.overdueCredit > 0 ? 'rose' : 'amber'}
                      />
                    ) : (
                      <span className="text-slate-400">Quitado</span>
                    )}
                  </td>
                  <td className="hidden px-4 py-3 text-right tabular-nums text-slate-500 sm:table-cell">
                    {formatDateBR(c.lastPurchaseDate)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <DetailModal
        open={Boolean(selectedClient)}
        onClose={() => setSelectedClient(null)}
        title={selectedClient?.name ?? ''}
        subtitle={
          selectedClient
            ? `${selectedClient.salesCount} compra(s) · Última em ${formatDateBR(
                selectedClient.lastPurchaseDate
              )}`
            : undefined
        }
        badge={
          selectedClient && selectedClient.openCredit > 0 ? (
            <StatusBadge
              label={`Fiado ${formatCurrency(selectedClient.openCredit)}`}
              variant={selectedClient.overdueCredit > 0 ? 'rose' : 'amber'}
            />
          ) : (
            <StatusBadge label="Em dia" variant="emerald" />
          )
        }
        footer={
          selectedClient?.phone ? (
            <a
              href={
                selectedClient.openCredit > 0
                  ? buildWhatsAppReminderUrl(
                      selectedClient.phone,
                      selectedClient.name,
                      selectedClient.openCredit,
                      todayISO,
                      settings.companyName
                    )
                  : `https://wa.me/55${selectedClient.phone.replace(/\D/g, '')}`
              }
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              Conversar no WhatsApp
            </a>
          ) : null
        }
      >
        {selectedClient ? (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Total Gasto</p>
                <p className="mt-1 font-bold tabular-nums">
                  {formatCurrency(selectedClient.totalSpent)}
                </p>
              </div>
              <div className="rounded-xl bg-emerald-50/70 p-3 dark:bg-emerald-950/40">
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                  Lucro Gerado
                </p>
                <p className="mt-1 font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                  {formatCurrency(selectedClient.totalProfit)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Ticket Médio</p>
                <p className="mt-1 font-bold tabular-nums">
                  {formatCurrency(selectedClient.avgTicket)}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-100 p-3 dark:border-slate-800">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                O que mais comprou
              </p>
              {selectedClient.topItems.length === 0 ? (
                <p className="text-slate-500">Sem itens registrados.</p>
              ) : (
                <ul className="space-y-1.5">
                  {selectedClient.topItems.slice(0, 6).map((it) => (
                    <li
                      key={`${it.tipo}:${it.itemId}`}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="truncate font-medium">{it.itemNome}</span>
                      <span className="shrink-0 tabular-nums text-slate-600 dark:text-slate-300">
                        {formatNumber(it.quantidade)}x · {formatCurrency(it.subtotal)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-slate-100 p-3 dark:border-slate-800">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Histórico de Compras ({selectedClient.sales.length})
              </p>
              <div className="space-y-2">
                {selectedClient.sales.map((sale) => {
                  const items = snapshot.saleItems.filter(
                    (si) => si.vendaId === sale.id
                  );
                  return (
                    <div
                      key={sale.id}
                      className="rounded-lg bg-slate-50/80 p-2.5 dark:bg-slate-950/60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">
                          {formatDateBR(sale.data)} · {sale.formaPagamento.toUpperCase()}
                        </span>
                        <span className="font-bold tabular-nums">
                          {formatCurrency(sale.valorTotal)}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {items
                          .map((i) => `${formatNumber(i.quantidade)}x ${i.itemNome}`)
                          .join(', ')}
                      </p>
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
