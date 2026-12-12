import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { computeConsignedStockByProduct, lastPickupPrice } from '../../lib/consignment';
import { roundMoney } from '../../lib/calculations';
import { createId, formatCurrency, formatNumber, getTodayISO } from '../../lib/formatters';

interface DraftItem {
  key: string;
  produtoId: string;
  quantidade: number;
  precoRepasse: number;
}

const inputClass =
  'mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900';

/**
 * Lançar > Consignado: registra a mercadoria pega do fornecedor (retirada) ou a sobra
 * devolvida (devolução). Nada aqui é dívida: a dívida nasce quando o item é vendido.
 */
export function ConsignmentEntryForm() {
  const { snapshot, recordConsignment, saveSupplier, isSaving, setActiveTab } = useApp();
  const [tipo, setTipo] = useState<'retirada' | 'devolucao'>('retirada');
  const [fornecedorId, setFornecedorId] = useState(
    () => snapshot.suppliers.find((s) => s.ativo)?.id ?? ''
  );
  const [data, setData] = useState(getTodayISO());
  const [observacao, setObservacao] = useState('');
  const [items, setItems] = useState<DraftItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [newSupplierName, setNewSupplierName] = useState<string | null>(null);
  const pendingIdRef = useRef<string | null>(null);
  const submittingRef = useRef(false);

  const activeSuppliers = snapshot.suppliers.filter((s) => s.ativo);
  const activeProducts = snapshot.products.filter((p) => p.ativo);
  const consigned = useMemo(
    () => computeConsignedStockByProduct(snapshot.consignmentMoves),
    [snapshot.consignmentMoves]
  );
  const withSupplier = (produtoId: string) =>
    consigned.get(produtoId)?.porFornecedor.find((f) => f.fornecedorId === fornecedorId)?.quantidade ?? 0;

  const returnableProducts = activeProducts.filter((p) => withSupplier(p.id) > 0);
  const productOptions = tipo === 'retirada' ? activeProducts : returnableProducts;

  function defaultPrice(produtoId: string) {
    return (
      lastPickupPrice(snapshot.consignmentMoves, fornecedorId, produtoId) ??
      snapshot.products.find((p) => p.id === produtoId)?.ultimoCusto ??
      0
    );
  }

  function resetEntryId() {
    pendingIdRef.current = null;
  }

  function addItem() {
    const first = productOptions.find((p) => !items.some((i) => i.produtoId === p.id)) ?? productOptions[0];
    if (!first) return;
    resetEntryId();
    setItems((prev) => [
      ...prev,
      {
        key: createId('ci'),
        produtoId: first.id,
        quantidade: tipo === 'devolucao' ? withSupplier(first.id) : 1,
        precoRepasse: defaultPrice(first.id),
      },
    ]);
  }

  function updateItem(key: string, patch: Partial<DraftItem>) {
    resetEntryId();
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  }

  const total = roundMoney(items.reduce((s, i) => s + i.quantidade * i.precoRepasse, 0));

  async function handleCreateSupplier() {
    const nome = (newSupplierName ?? '').trim();
    if (!nome) return;
    try {
      await saveSupplier({ id: createId('forn'), nome, telefone: '', observacao: '', ativo: true, atualizadoEm: '' });
      setNewSupplierName(null);
    } catch {
      // erro exibido pelo AppContext
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!fornecedorId) return setError('Escolha o fornecedor.');
    const valid = items.filter((i) => i.produtoId && i.quantidade > 0);
    if (valid.length === 0) return setError('Adicione ao menos um item com quantidade.');
    if (tipo === 'retirada' && valid.some((i) => !(i.precoRepasse > 0))) {
      return setError('Informe o preço de repasse de cada item.');
    }
    if (tipo === 'devolucao') {
      const over = valid.find((i) => i.quantidade > withSupplier(i.produtoId) + 1e-9);
      if (over) {
        const nome = snapshot.products.find((p) => p.id === over.produtoId)?.nome ?? '';
        return setError(`Só ${formatNumber(withSupplier(over.produtoId))} de ${nome} está consignado com este fornecedor.`);
      }
    }
    if (submittingRef.current) return;
    submittingRef.current = true;
    if (!pendingIdRef.current) pendingIdRef.current = createId('csg');
    try {
      await recordConsignment({
        id: pendingIdRef.current,
        tipo,
        data,
        fornecedorId,
        observacao,
        items: valid.map((i) => ({
          produtoId: i.produtoId,
          produtoNome: snapshot.products.find((p) => p.id === i.produtoId)?.nome ?? '',
          quantidade: i.quantidade,
          precoRepasse: i.precoRepasse,
        })),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar.');
      return;
    } finally {
      submittingRef.current = false;
    }
    pendingIdRef.current = null;
    setItems([]);
    setObservacao('');
    setActiveTab('suppliers');
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="inline-flex rounded-xl border border-slate-200 p-1 dark:border-slate-800">
          {(['retirada', 'devolucao'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                resetEntryId();
                setTipo(t);
                setItems([]);
              }}
              className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                tipo === t ? 'bg-amber-600 text-white' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t === 'retirada' ? 'Peguei do fornecedor' : 'Devolvi ao fornecedor'}
            </button>
          ))}
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tipo === 'retirada'
            ? 'A mercadoria entra no estoque consignado. Você só passa a dever ao fornecedor quando vender.'
            : 'A sobra sai do estoque consignado e não gera dívida.'}
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">Fornecedor</label>
            {newSupplierName === null ? (
              <div className="flex gap-2">
                <select
                  value={fornecedorId}
                  onChange={(e) => {
                    resetEntryId();
                    setFornecedorId(e.target.value);
                    setItems([]);
                  }}
                  className={inputClass}
                >
                  <option value="">-- Escolha --</option>
                  {activeSuppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nome}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setNewSupplierName('')}
                  className="mt-1 shrink-0 rounded-lg border border-slate-300 px-2.5 text-xs font-semibold dark:border-slate-700"
                >
                  Novo
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input
                  autoFocus
                  value={newSupplierName}
                  onChange={(e) => setNewSupplierName(e.target.value)}
                  placeholder="Nome do novo fornecedor"
                  className={inputClass}
                />
                <button
                  type="button"
                  disabled={isSaving || !newSupplierName.trim()}
                  onClick={() => void handleCreateSupplier()}
                  className="mt-1 shrink-0 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  Salvar
                </button>
                <button
                  type="button"
                  onClick={() => setNewSupplierName(null)}
                  className="mt-1 shrink-0 rounded-lg border border-slate-300 px-2.5 text-xs dark:border-slate-700"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
          <div>
            <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">Data</label>
            <input type="date" value={data} onChange={(e) => { resetEntryId(); setData(e.target.value); }} className={inputClass} />
          </div>
          <div className="sm:col-span-3">
            <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">Observação</label>
            <input value={observacao} onChange={(e) => { resetEntryId(); setObservacao(e.target.value); }} className={inputClass} />
          </div>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-bold">Itens</span>
          <button
            type="button"
            onClick={addItem}
            disabled={!fornecedorId || productOptions.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 px-3 py-1.5 text-xs font-semibold text-emerald-700 disabled:opacity-40 dark:text-emerald-400"
          >
            <Plus className="h-3.5 w-3.5" />
            Adicionar item
          </button>
        </div>
        {!fornecedorId ? (
          <p className="text-xs text-slate-500">Escolha o fornecedor para adicionar itens.</p>
        ) : tipo === 'devolucao' && returnableProducts.length === 0 ? (
          <p className="text-xs text-slate-500">Nada consignado com este fornecedor para devolver.</p>
        ) : items.length === 0 ? (
          <p className="text-xs text-slate-500">Nenhum item ainda.</p>
        ) : null}

        {items.map((item) => (
          <div key={item.key} className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-12 sm:items-end dark:border-slate-800 dark:bg-slate-950/50">
            <div className="col-span-2 sm:col-span-5">
              <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">Produto</label>
              <select
                value={item.produtoId}
                onChange={(e) =>
                  updateItem(item.key, {
                    produtoId: e.target.value,
                    precoRepasse: defaultPrice(e.target.value),
                    quantidade: tipo === 'devolucao' ? withSupplier(e.target.value) : item.quantidade,
                  })
                }
                className={inputClass}
              >
                {productOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                    {withSupplier(p.id) > 0 ? ` (com você: ${formatNumber(withSupplier(p.id))})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">Qtd</label>
              <input
                type="number"
                min="0.01"
                step="any"
                value={item.quantidade}
                onChange={(e) => updateItem(item.key, { quantidade: Number(e.target.value) })}
                className={inputClass}
              />
            </div>
            {tipo === 'retirada' ? (
              <div className="sm:col-span-2">
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">Repasse un. (R$)</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={item.precoRepasse}
                  onChange={(e) => updateItem(item.key, { precoRepasse: Number(e.target.value) })}
                  className={inputClass}
                />
              </div>
            ) : null}
            <div className={`flex items-center justify-between gap-2 ${tipo === 'retirada' ? 'col-span-2 sm:col-span-3' : 'sm:col-span-5'}`}>
              {tipo === 'retirada' ? (
                <div>
                  <p className="text-[11px] text-slate-500">Valor</p>
                  <p className="text-sm font-bold tabular-nums">{formatCurrency(item.quantidade * item.precoRepasse)}</p>
                </div>
              ) : (
                <span />
              )}
              <button
                type="button"
                aria-label="Remover item"
                onClick={() => {
                  resetEntryId();
                  setItems((prev) => prev.filter((i) => i.key !== item.key));
                }}
                className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </section>

      {error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/50 dark:text-rose-200">
          {error}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
        {tipo === 'retirada' ? (
          <div>
            <p className="text-[11px] text-slate-500">Valor da mercadoria (a pagar só se vender)</p>
            <p className="text-lg font-extrabold tabular-nums">{formatCurrency(total)}</p>
          </div>
        ) : (
          <span />
        )}
        <button
          type="submit"
          disabled={isSaving || items.length === 0}
          className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:opacity-50 sm:text-sm"
        >
          {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {tipo === 'retirada' ? 'Salvar retirada' : 'Salvar devolução'}
        </button>
      </div>
    </form>
  );
}
