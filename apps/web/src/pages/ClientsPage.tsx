import { useMemo, useState, type FormEvent } from 'react';
import {
  Edit3,
  MessageCircle,
  Search,
  ShoppingBag,
  Tag,
  TrendingUp,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  buildWhatsAppReminderUrl,
  computeClientSummaries,
  type ClientSummary,
} from '../lib/calculations';
import { CITY_COLOR_META, findCityById } from '../lib/cities';
import {
  createId,
  formatCurrency,
  formatDateBR,
  formatNumber,
  getTodayISO,
} from '../lib/formatters';
import type { ClientSyncHistoryMode } from '../types';
import { KpiCard } from '../components/ui/KpiCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { CityBadge } from '../components/ui/CityBadge';
import { EmptyState } from '../components/ui/EmptyState';
import { DetailModal } from '../components/ui/DetailModal';

type ClientSort = 'spent' | 'profit' | 'count' | 'credit';

interface ClientEditorState {
  id: string;
  previousName: string;
  nome: string;
  telefone: string;
  cidadeId: string;
  observacao: string;
  salesCount: number;
  untaggedSalesCount: number;
  syncHistoryMode: ClientSyncHistoryMode;
  error: string | null;
}

export function ClientsPage() {
  const { snapshot, settings, activeCity, activeCityConfig, saveClient, isSaving } = useApp();
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<ClientSort>('spent');
  const [onlyUntagged, setOnlyUntagged] = useState(false);
  const [selectedClient, setSelectedClient] = useState<ClientSummary | null>(null);
  const [editor, setEditor] = useState<ClientEditorState | null>(null);

  const todayISO = getTodayISO();
  const activeCityName = activeCityConfig?.nome ?? activeCity;
  const activeCities = useMemo(
    () => snapshot.cities.filter((c) => c.ativa),
    [snapshot.cities]
  );

  const allClients = useMemo(
    () =>
      computeClientSummaries(
        snapshot.sales,
        snapshot.saleItems,
        snapshot.installments,
        todayISO,
        snapshot.clients,
        snapshot.cities
      ),
    [
      snapshot.sales,
      snapshot.saleItems,
      snapshot.installments,
      todayISO,
      snapshot.clients,
      snapshot.cities,
    ]
  );

  const untaggedClientsCount = useMemo(
    () => allClients.filter((c) => !c.cidadeId).length,
    [allClients]
  );

  const scopedClients = useMemo(() => {
    if (activeCity === 'all') {
      return onlyUntagged ? allClients.filter((c) => !c.cidadeId) : allClients;
    }
    return allClients.filter((c) => c.cidadeId === activeCity);
  }, [allClients, activeCity, onlyUntagged]);

  const visibleClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = scopedClients.filter((c) => {
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.cidade.toLowerCase().includes(q)
      );
    });
    return filtered.slice().sort((a, b) => {
      if (sortBy === 'profit') return b.totalProfit - a.totalProfit;
      if (sortBy === 'count') return b.salesCount - a.salesCount;
      if (sortBy === 'credit') return b.openCredit - a.openCredit;
      return b.totalSpent - a.totalSpent || a.name.localeCompare(b.name);
    });
  }, [scopedClients, search, sortBy]);

  const topClient = scopedClients[0] ?? null;

  function openNewClientModal() {
    setEditor({
      id: createId('cli'),
      previousName: '',
      nome: '',
      telefone: '',
      cidadeId: activeCity !== 'all' ? activeCity : activeCities[0]?.id ?? '',
      observacao: '',
      salesCount: 0,
      untaggedSalesCount: 0,
      syncHistoryMode: 'none',
      error: null,
    });
  }

  function openEditClientModal(client: ClientSummary) {
    const defaultMode: ClientSyncHistoryMode =
      client.untaggedSalesCount > 0 ? 'missing_only' : 'none';
    setEditor({
      id: client.id || createId('cli'),
      previousName: client.name,
      nome: client.name,
      telefone: client.phone,
      cidadeId: client.cidadeId,
      observacao: client.observacao,
      salesCount: client.salesCount,
      untaggedSalesCount: client.untaggedSalesCount,
      syncHistoryMode: defaultMode,
      error: null,
    });
  }

  async function handleSaveClient(e: FormEvent) {
    e.preventDefault();
    if (!editor || !editor.nome.trim()) return;
    const chosenCity = findCityById(editor.cidadeId, snapshot.cities);
    try {
      await saveClient(
        {
          id: editor.id,
          nome: editor.nome.trim(),
          telefone: editor.telefone.trim(),
          cidadeId: chosenCity?.id ?? '',
          cidade: chosenCity?.nome ?? '',
          observacao: editor.observacao.trim(),
          atualizadoEm: todayISO,
        },
        editor.salesCount > 0 ? editor.syncHistoryMode : 'none',
        editor.previousName || undefined
      );
      setEditor(null);
      setSelectedClient(null);
    } catch (err) {
      setEditor((prev) =>
        prev
          ? {
              ...prev,
              error: err instanceof Error ? err.message : 'Erro ao salvar cliente.',
            }
          : null
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
            {activeCity === 'all' ? 'Clientes' : `Clientes — ${activeCityName}`}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Organize os clientes por tag de cidade, acompanhe faturamento/lucro e edite cadastros com ID único.
          </p>
        </div>

        <button
          type="button"
          onClick={openNewClientModal}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
        >
          <UserPlus className="h-3.5 w-3.5" />
          Novo Cliente
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <KpiCard
          label="Total de Clientes"
          value={String(scopedClients.length)}
          hint={activeCity === 'all' ? 'Todas as cidades' : `Frente ${activeCityName}`}
          icon={<Users className="h-5 w-5" />}
          tone="neutral"
        />
        <KpiCard
          label="Mais Compras"
          value={
            scopedClients.length > 0
              ? `${Math.max(...scopedClients.map((c) => c.salesCount))}x`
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
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative min-w-56 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar cliente, telefone ou cidade..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs dark:border-slate-800 dark:bg-slate-900"
            />
          </div>

          {activeCity === 'all' && untaggedClientsCount > 0 ? (
            <button
              type="button"
              onClick={() => setOnlyUntagged((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                onlyUntagged
                  ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              <Tag className="h-3.5 w-3.5" />
              Sem cidade ({untaggedClientsCount})
            </button>
          ) : null}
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
          description="Ajuste a busca, troque a frente de cidade ou cadastre um novo cliente."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
              <tr>
                <th className="px-3 py-3 font-semibold sm:px-4">Cliente & Cidade</th>
                <th className="hidden px-4 py-3 font-semibold sm:table-cell">Compras</th>
                <th className="px-3 py-3 text-right font-semibold sm:px-4 sm:text-left">Total Gasto</th>
                <th className="px-3 py-3 text-right font-semibold sm:px-4 sm:text-left">Lucro</th>
                <th className="hidden px-4 py-3 font-semibold sm:table-cell">Fiado Aberto</th>
                <th className="hidden px-4 py-3 text-right font-semibold sm:table-cell">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleClients.map((c) => (
                <tr
                  key={c.key}
                  onClick={() => setSelectedClient(c)}
                  className="cursor-pointer transition hover:bg-emerald-50/50 dark:hover:bg-slate-800/40"
                >
                  <td className="px-3 py-3 sm:px-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {c.name}
                      </p>
                      <CityBadge city={c.cidade} cities={snapshot.cities} compact />
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {c.phone || 'Sem telefone'}
                      {c.lastPurchaseDate ? ` · Última ${formatDateBR(c.lastPurchaseDate)}` : ''}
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
                  <td className="hidden px-4 py-3 text-right sm:table-cell">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditClientModal(c);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Edit3 className="h-3 w-3" />
                      Editar / Tag
                    </button>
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
            ? `${selectedClient.salesCount} compra(s)${
                selectedClient.lastPurchaseDate
                  ? ` · Última em ${formatDateBR(selectedClient.lastPurchaseDate)}`
                  : ''
              }`
            : undefined
        }
        badge={
          selectedClient ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <CityBadge city={selectedClient.cidade} cities={snapshot.cities} />
              {selectedClient.openCredit > 0 ? (
                <StatusBadge
                  label={`Fiado ${formatCurrency(selectedClient.openCredit)}`}
                  variant={selectedClient.overdueCredit > 0 ? 'rose' : 'amber'}
                />
              ) : (
                <StatusBadge label="Em dia" variant="emerald" />
              )}
            </div>
          ) : null
        }
        footer={
          selectedClient ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openEditClientModal(selectedClient)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Editar Cliente / Tag
              </button>
              {selectedClient.phone ? (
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
              ) : null}
            </div>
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

            {selectedClient.observacao ? (
              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300">
                <span className="font-semibold">Observação:</span> {selectedClient.observacao}
              </div>
            ) : null}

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
              {selectedClient.sales.length === 0 ? (
                <p className="text-slate-500">Cliente cadastrado sem vendas registradas ainda.</p>
              ) : (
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
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold">
                              {formatDateBR(sale.data)} · {sale.formaPagamento.toUpperCase()}
                            </span>
                            <CityBadge city={sale.cidade} cities={snapshot.cities} compact />
                          </div>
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
              )}
            </div>
          </div>
        ) : null}
      </DetailModal>

      {/* Modal de Cadastro / Edição de Cliente & Tag de Cidade */}
      {editor ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Cadastro de cliente"
        >
          <form
            onSubmit={handleSaveClient}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                {editor.previousName ? 'Editar Cliente & Tag' : 'Novo Cliente'}
              </h2>
              <button
                type="button"
                onClick={() => setEditor(null)}
                aria-label="Fechar"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editor.error ? (
              <div
                role="alert"
                className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/50 dark:text-rose-200"
              >
                {editor.error}
              </div>
            ) : null}

            <div className="space-y-3 text-xs">
              <div>
                <label htmlFor="cli-name" className="block font-medium">
                  Nome do Cliente
                </label>
                <input
                  id="cli-name"
                  type="text"
                  required
                  value={editor.nome}
                  onChange={(e) =>
                    setEditor({ ...editor, nome: e.target.value, error: null })
                  }
                  placeholder="Ex: Maria Silva"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label htmlFor="cli-phone" className="block font-medium">
                  WhatsApp / Telefone
                </label>
                <input
                  id="cli-phone"
                  type="tel"
                  value={editor.telefone}
                  onChange={(e) => setEditor({ ...editor, telefone: e.target.value })}
                  placeholder="(35) 99999-8888"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <span className="block font-medium">Tag de Cidade</span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {activeCities.map((city) => {
                    const selected = editor.cidadeId === city.id;
                    const meta = CITY_COLOR_META[city.cor] ?? CITY_COLOR_META.slate;
                    return (
                      <button
                        key={city.id}
                        type="button"
                        onClick={() =>
                          setEditor({ ...editor, cidadeId: city.id, error: null })
                        }
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                          selected ? meta.pillActiveClass : meta.pillIdleClass
                        }`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${
                            selected ? 'bg-white/90' : meta.dotClass
                          }`}
                        />
                        {city.nome}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setEditor({ ...editor, cidadeId: '', error: null })}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      !editor.cidadeId
                        ? CITY_COLOR_META.slate.pillActiveClass
                        : CITY_COLOR_META.slate.pillIdleClass
                    }`}
                  >
                    Sem cidade
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="cli-obs" className="block font-medium">
                  Observação / Referência (opcional)
                </label>
                <input
                  id="cli-obs"
                  type="text"
                  value={editor.observacao}
                  onChange={(e) => setEditor({ ...editor, observacao: e.target.value })}
                  placeholder="Ex: Entrega próxima à praça central"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              {editor.salesCount > 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
                  <p className="font-semibold text-slate-700 dark:text-slate-200">
                    Histórico de vendas deste cliente ({editor.salesCount})
                  </p>
                  <div className="mt-2 space-y-1.5 text-[11px]">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="syncHistoryMode"
                        checked={editor.syncHistoryMode === 'missing_only'}
                        onChange={() =>
                          setEditor({ ...editor, syncHistoryMode: 'missing_only' })
                        }
                      />
                      <span>
                        Preencher vendas/fiados sem cidade ({editor.untaggedSalesCount})
                      </span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="syncHistoryMode"
                        checked={editor.syncHistoryMode === 'all'}
                        onChange={() => setEditor({ ...editor, syncHistoryMode: 'all' })}
                      />
                      <span>Atualizar todo o histórico para a tag selecionada</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="syncHistoryMode"
                        checked={editor.syncHistoryMode === 'none'}
                        onChange={() => setEditor({ ...editor, syncHistoryMode: 'none' })}
                      />
                      <span>Não alterar vendas antigas (aplicar só daqui para frente)</span>
                    </label>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditor(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {isSaving ? 'Salvando...' : 'Salvar Cliente'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
