import { useMemo, useState, type FormEvent } from 'react';
import { Edit3, Package, Plus, Search, ShoppingBasket, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  calculateBasketCost,
  calculateBuildableBaskets,
  roundMoney,
} from '../lib/calculations';
import { createId, formatCurrency, formatDateBR, formatNumber, formatPercent, getTodayISO } from '../lib/formatters';
import type { Basket, BasketItem, Product } from '../types';
import { StatusBadge } from '../components/ui/StatusBadge';
import { computeConsignedStockByProduct, withConsignedStock } from '../lib/consignment';
import { DetailModal } from '../components/ui/DetailModal';

export function InventoryPage() {
  const { snapshot, saveProduct, saveBasket, isSaving } = useApp();
  const [subTab, setSubTab] = useState<'products' | 'baskets'>('products');
  const [search, setSearch] = useState('');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [stockFilter, setStockFilter] = useState<'todos' | 'consignado' | 'proprio'>('todos');

  // Consignado: quanto de cada produto está com o cliente, por fornecedor.
  const consignedByProduct = useMemo(
    () => computeConsignedStockByProduct(snapshot.consignmentMoves),
    [snapshot.consignmentMoves]
  );
  // Produtos com estoque disponível somado (próprio + consignado), para montar cestas.
  const availableProducts = useMemo(
    () => withConsignedStock(snapshot.products, snapshot.consignmentMoves),
    [snapshot.products, snapshot.consignmentMoves]
  );
  const consignedQty = (id: string) => consignedByProduct.get(id)?.total ?? 0;

  // Product modal state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);

  // Basket modal state
  const [editingBasket, setEditingBasket] = useState<Basket | null>(null);
  const [editingBasketLines, setEditingBasketLines] = useState<BasketItem[]>([]);
  const [isBasketModalOpen, setIsBasketModalOpen] = useState(false);

  // Detail modal state
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [detailBasket, setDetailBasket] = useState<Basket | null>(null);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.products.filter((p) => {
      if (onlyLowStock && p.estoqueAtual + consignedQty(p.id) > p.estoqueMinimo) return false;
      if (stockFilter === 'consignado' && consignedQty(p.id) <= 0) return false;
      if (stockFilter === 'proprio' && p.estoqueAtual <= 0) return false;
      if (!q) return true;
      return (
        p.nome.toLowerCase().includes(q) ||
        p.categoria.toLowerCase().includes(q)
      );
    });
  }, [snapshot.products, search, onlyLowStock, stockFilter, consignedByProduct]);

  function openNewProductModal() {
    setEditingProduct({
      id: createId('prod'),
      nome: '',
      categoria: 'Mercearia',
      unidade: 'un',
      estoqueAtual: 0,
      estoqueMinimo: 10,
      custoMedio: 0,
      ultimoCusto: 0,
      precoVenda: 0,
      ativo: true,
      atualizadoEm: getTodayISO(),
    });
    setIsProductModalOpen(true);
  }

  function openEditProductModal(product: Product) {
    setEditingProduct({ ...product });
    setIsProductModalOpen(true);
  }

  async function handleProductSubmit(e: FormEvent) {
    e.preventDefault();
    if (!editingProduct || !editingProduct.nome.trim()) return;
    await saveProduct({
      ...editingProduct,
      nome: editingProduct.nome.trim(),
      atualizadoEm: getTodayISO(),
    });
    setIsProductModalOpen(false);
  }

  function openNewBasketModal() {
    const id = createId('cesta');
    const firstProd = snapshot.products[0];
    setEditingBasket({
      id,
      nome: '',
      descricao: '',
      precoVenda: 0,
      ativo: true,
    });
    setEditingBasketLines(
      firstProd ? [{ cestaId: id, produtoId: firstProd.id, quantidade: 1 }] : []
    );
    setIsBasketModalOpen(true);
  }

  function openEditBasketModal(basket: Basket) {
    setEditingBasket({ ...basket });
    setEditingBasketLines(
      snapshot.basketItems
        .filter((bi) => bi.cestaId === basket.id)
        .map((bi) => ({ ...bi }))
    );
    setIsBasketModalOpen(true);
  }

  async function handleBasketSubmit(e: FormEvent) {
    e.preventDefault();
    if (!editingBasket || !editingBasket.nome.trim()) return;
    const cleanLines = editingBasketLines.filter(
      (l) => l.produtoId && l.quantidade > 0
    );
    await saveBasket(
      { ...editingBasket, nome: editingBasket.nome.trim() },
      cleanLines
    );
    setIsBasketModalOpen(false);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
            Estoque & Cestas Básicas
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Controle de custo médio ponderado, margem por item e kits com baixa automática.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setSubTab('products')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                subTab === 'products'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              Produtos ({snapshot.products.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('baskets')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                subTab === 'baskets'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <ShoppingBasket className="h-3.5 w-3.5" />
              Cestas / Kits ({snapshot.baskets.length})
            </button>
          </div>

          <button
            type="button"
            onClick={subTab === 'products' ? openNewProductModal : openNewBasketModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            {subTab === 'products' ? 'Novo Produto' : 'Nova Cesta'}
          </button>
        </div>
      </div>

      {subTab === 'products' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-56">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nome ou categoria..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs dark:border-slate-800 dark:bg-slate-900"
              />
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium dark:border-slate-800 dark:bg-slate-900">
              <input
                type="checkbox"
                checked={onlyLowStock}
                onChange={(e) => setOnlyLowStock(e.target.checked)}
                className="accent-emerald-600"
              />
              Somente estoque baixo
            </label>

            <select
              aria-label="Filtrar por tipo de estoque"
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value as typeof stockFilter)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium dark:border-slate-800 dark:bg-slate-900"
            >
              <option value="todos">Próprio e consignado</option>
              <option value="consignado">Com consignado</option>
              <option value="proprio">Com estoque próprio</option>
            </select>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-3 font-semibold sm:px-4">Produto</th>
                  <th className="px-3 py-3 font-semibold sm:px-4">Estoque</th>
                  <th className="hidden px-4 py-3 font-semibold md:table-cell">Custo Médio</th>
                  <th className="hidden px-4 py-3 font-semibold lg:table-cell">Último Custo</th>
                  <th className="px-3 py-3 text-right font-semibold sm:px-4 sm:text-left">Preço Venda</th>
                  <th className="hidden px-4 py-3 font-semibold md:table-cell">Lucro Un.</th>
                  <th className="hidden px-4 py-3 text-right font-semibold sm:table-cell">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredProducts.map((p) => {
                  const unitProfit = roundMoney(p.precoVenda - p.custoMedio);
                  const margin =
                    p.precoVenda > 0 ? (unitProfit / p.precoVenda) * 100 : 0;
                  const consig = consignedByProduct.get(p.id);
                  const totalDisp = p.estoqueAtual + (consig?.total ?? 0);
                  const low = totalDisp <= p.estoqueMinimo;
                  return (
                    <tr
                      key={p.id}
                      onClick={() => setDetailProduct(p)}
                      className="cursor-pointer transition hover:bg-emerald-50/50 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-3 py-3 sm:px-4">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {p.nome}
                        </p>
                        <p className="text-[11px] text-slate-500">{p.categoria}</p>
                      </td>
                      <td className="px-3 py-3 sm:px-4">
                        <StatusBadge
                          label={`${p.estoqueAtual} ${p.unidade}${consig ? ' próprio' : ''}`}
                          variant={totalDisp === 0 ? 'rose' : low ? 'amber' : 'emerald'}
                        />
                        {consig ? (
                          <p
                            className="mt-1 text-[10px] font-semibold text-amber-700 dark:text-amber-400"
                            title={consig.porFornecedor
                              .map((f) => `${f.quantidade} de ${f.fornecedorNome}`)
                              .join(', ')}
                          >
                            + {formatNumber(consig.total)} consignado
                            {consig.porFornecedor.length === 1
                              ? ` (${consig.porFornecedor[0].fornecedorNome})`
                              : ` (${consig.porFornecedor.length} fornecedores)`}
                          </p>
                        ) : null}
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          Mín: {p.estoqueMinimo}
                        </p>
                      </td>
                      <td className="hidden px-4 py-3 font-medium tabular-nums md:table-cell">
                        {formatCurrency(p.custoMedio)}
                      </td>
                      <td className="hidden px-4 py-3 tabular-nums text-slate-500 lg:table-cell">
                        {formatCurrency(p.ultimoCusto)}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums sm:px-4 sm:text-left">
                        <p className="font-semibold">{formatCurrency(p.precoVenda)}</p>
                        <p className="text-[10px] font-medium text-emerald-700 md:hidden dark:text-emerald-400">
                          Lucro {formatCurrency(unitProfit)}
                        </p>
                      </td>
                      <td className="hidden px-4 py-3 tabular-nums md:table-cell">
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatCurrency(unitProfit)}
                        </span>
                        <span className="ml-1 text-[11px] text-slate-400">
                          ({formatPercent(margin)})
                        </span>
                      </td>
                      <td className="hidden px-4 py-3 text-right sm:table-cell">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditProductModal(p);
                          }}
                          aria-label={`Editar ${p.nome}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="h-3 w-3" />
                          Editar
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {snapshot.baskets.map((basket) => {
            const cost = calculateBasketCost(
              basket.id,
              snapshot.basketItems,
              snapshot.products
            );
            const buildable = calculateBuildableBaskets(
              basket.id,
              snapshot.basketItems,
              availableProducts
            );
            const profit = roundMoney(basket.precoVenda - cost);
            const margin =
              basket.precoVenda > 0 ? (profit / basket.precoVenda) * 100 : 0;
            const comp = snapshot.basketItems.filter(
              (bi) => bi.cestaId === basket.id
            );

            return (
              <div
                key={basket.id}
                onClick={() => setDetailBasket(basket)}
                className="flex cursor-pointer flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                        {basket.nome}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {basket.descricao}
                      </p>
                    </div>
                    <StatusBadge
                      label={`Monta ${buildable}`}
                      variant={buildable <= 3 ? 'amber' : 'emerald'}
                    />
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center dark:bg-slate-950/60">
                    <div>
                      <p className="text-[10px] text-slate-500">Custo Real</p>
                      <p className="text-xs font-bold tabular-nums">
                        {formatCurrency(cost)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">Venda</p>
                      <p className="text-xs font-bold tabular-nums">
                        {formatCurrency(basket.precoVenda)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">Lucro</p>
                      <p className="text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(profit)} ({formatPercent(margin)})
                      </p>
                    </div>
                  </div>

                  <div className="mt-4">
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Composição ({comp.length} itens)
                    </p>
                    <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {comp.map((c) => {
                        const prod = snapshot.products.find(
                          (p) => p.id === c.produtoId
                        );
                        return (
                          <li key={c.produtoId} className="flex justify-between">
                            <span className="truncate">{prod?.nome ?? c.produtoId}</span>
                            <span className="font-semibold tabular-nums">
                              {c.quantidade} {prod?.unidade ?? 'un'}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openEditBasketModal(basket);
                  }}
                  className="mt-5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Editar Composição e Preço
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Product Modal */}
      {isProductModalOpen && editingProduct ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleProductSubmit}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold">Cadastro de Produto</h2>
              <button
                type="button"
                onClick={() => setIsProductModalOpen(false)}
                aria-label="Fechar"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="font-medium">Nome do Produto</label>
                <input
                  required
                  value={editingProduct.nome}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, nome: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="font-medium">Categoria</label>
                <input
                  value={editingProduct.categoria}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, categoria: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="font-medium">Unidade</label>
                <input
                  value={editingProduct.unidade}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, unidade: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="font-medium">Estoque Atual</label>
                <input
                  type="number"
                  step="any"
                  value={editingProduct.estoqueAtual}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      estoqueAtual: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="font-medium">Estoque Mínimo</label>
                <input
                  type="number"
                  step="any"
                  value={editingProduct.estoqueMinimo}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      estoqueMinimo: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="font-medium">Custo Médio (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editingProduct.custoMedio}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      custoMedio: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="font-medium">Preço Venda (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editingProduct.precoVenda}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      precoVenda: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsProductModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Salvar Produto
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Basket Modal */}
      {isBasketModalOpen && editingBasket ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleBasketSubmit}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold">Montar / Editar Cesta Básica</h2>
              <button
                type="button"
                onClick={() => setIsBasketModalOpen(false)}
                aria-label="Fechar"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-medium">Nome da Cesta</label>
                <input
                  required
                  value={editingBasket.nome}
                  onChange={(e) =>
                    setEditingBasket({ ...editingBasket, nome: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-medium">Descrição</label>
                  <input
                    value={editingBasket.descricao}
                    onChange={(e) =>
                      setEditingBasket({ ...editingBasket, descricao: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="font-medium">Preço de Venda (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingBasket.precoVenda}
                    onChange={(e) =>
                      setEditingBasket({
                        ...editingBasket,
                        precoVenda: Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="pt-2">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold">Ingredientes da Cesta</span>
                  <button
                    type="button"
                    onClick={() => {
                      const first = snapshot.products[0];
                      if (!first) return;
                      setEditingBasketLines((prev) => [
                        ...prev,
                        {
                          cestaId: editingBasket.id,
                          produtoId: first.id,
                          quantidade: 1,
                        },
                      ]);
                    }}
                    className="text-xs font-semibold text-emerald-600 hover:underline"
                  >
                    + Adicionar Ingrediente
                  </button>
                </div>

                <div className="space-y-2">
                  {editingBasketLines.map((line, idx) => (
                    <div key={`${line.produtoId}_${idx}`} className="flex items-center gap-2">
                      <select
                        value={line.produtoId}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditingBasketLines((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, produtoId: val } : row
                            )
                          );
                        }}
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                      >
                        {snapshot.products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nome}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        value={line.quantidade}
                        onChange={(e) => {
                          const q = Number(e.target.value);
                          setEditingBasketLines((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, quantidade: q } : row
                            )
                          );
                        }}
                        className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditingBasketLines((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        className="text-rose-600 hover:underline"
                      >
                        Remover
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsBasketModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Salvar Cesta
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Detail Modal do Produto */}
      <DetailModal
        open={Boolean(detailProduct)}
        onClose={() => setDetailProduct(null)}
        title={detailProduct?.nome ?? ''}
        subtitle={
          detailProduct
            ? `${detailProduct.categoria} · Atualizado em ${formatDateBR(
                detailProduct.atualizadoEm
              )}`
            : undefined
        }
        badge={
          detailProduct ? (
            <StatusBadge
              label={`${detailProduct.estoqueAtual} ${detailProduct.unidade}`}
              variant={
                detailProduct.estoqueAtual === 0
                  ? 'rose'
                  : detailProduct.estoqueAtual <= detailProduct.estoqueMinimo
                  ? 'amber'
                  : 'emerald'
              }
            />
          ) : null
        }
        footer={
          detailProduct ? (
            <button
              type="button"
              onClick={() => {
                const target = detailProduct;
                setDetailProduct(null);
                openEditProductModal(target);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Editar Produto
            </button>
          ) : null
        }
      >
        {detailProduct ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Estoque Próprio / Mínimo</p>
                <p className="mt-1 font-bold tabular-nums">
                  {formatNumber(detailProduct.estoqueAtual)} /{' '}
                  {formatNumber(detailProduct.estoqueMinimo)} {detailProduct.unidade}
                </p>
              </div>
              {consignedByProduct.get(detailProduct.id) ? (
                <div className="col-span-2 rounded-xl bg-amber-50 p-3 dark:bg-amber-950/30">
                  <p className="text-[11px] text-amber-800 dark:text-amber-300">
                    Consignado (paga ao fornecedor só se vender)
                  </p>
                  <p className="mt-1 font-bold tabular-nums">
                    {consignedByProduct
                      .get(detailProduct.id)!
                      .porFornecedor.map(
                        (f) => `${formatNumber(f.quantidade)} ${detailProduct.unidade} de ${f.fornecedorNome}`
                      )
                      .join(' · ')}
                  </p>
                </div>
              ) : null}
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Capital em Estoque</p>
                <p className="mt-1 font-bold tabular-nums">
                  {formatCurrency(
                    roundMoney(detailProduct.estoqueAtual * detailProduct.custoMedio)
                  )}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <p className="text-[11px] text-slate-500">Custo Médio / Último</p>
                <p className="mt-1 font-bold tabular-nums">
                  {formatCurrency(detailProduct.custoMedio)} /{' '}
                  {formatCurrency(detailProduct.ultimoCusto)}
                </p>
              </div>
              <div className="rounded-xl bg-emerald-50/70 p-3 dark:bg-emerald-950/40">
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                  Venda / Lucro Un.
                </p>
                <p className="mt-1 font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                  {formatCurrency(detailProduct.precoVenda)} (
                  {formatCurrency(
                    roundMoney(detailProduct.precoVenda - detailProduct.custoMedio)
                  )}
                  )
                </p>
              </div>
            </div>

            {(() => {
              const relatedBaskets = snapshot.basketItems
                .filter((bi) => bi.produtoId === detailProduct.id)
                .map((bi) => {
                  const b = snapshot.baskets.find((x) => x.id === bi.cestaId);
                  return b ? { nome: b.nome, qtd: bi.quantidade } : null;
                })
                .filter((x): x is { nome: string; qtd: number } => Boolean(x));

              return relatedBaskets.length > 0 ? (
                <div className="rounded-xl border border-slate-100 p-3 dark:border-slate-800">
                  <p className="mb-1.5 text-[11px] font-semibold text-slate-500">
                    Presente nas Cestas Básicas
                  </p>
                  <ul className="space-y-1">
                    {relatedBaskets.map((rb) => (
                      <li key={rb.nome} className="flex justify-between">
                        <span>{rb.nome}</span>
                        <span className="font-semibold tabular-nums">
                          {rb.qtd} {detailProduct.unidade} por cesta
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null;
            })()}
          </div>
        ) : null}
      </DetailModal>

      {/* Detail Modal da Cesta */}
      <DetailModal
        open={Boolean(detailBasket)}
        onClose={() => setDetailBasket(null)}
        title={detailBasket?.nome ?? ''}
        subtitle={detailBasket?.descricao || 'Kit de Cesta Básica'}
        badge={
          detailBasket ? (
            <StatusBadge
              label={`Monta ${calculateBuildableBaskets(
                detailBasket.id,
                snapshot.basketItems,
                availableProducts
              )}`}
              variant="emerald"
            />
          ) : null
        }
        footer={
          detailBasket ? (
            <button
              type="button"
              onClick={() => {
                const target = detailBasket;
                setDetailBasket(null);
                openEditBasketModal(target);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Editar Cesta
            </button>
          ) : null
        }
      >
        {detailBasket
          ? (() => {
              const cost = calculateBasketCost(
                detailBasket.id,
                snapshot.basketItems,
                snapshot.products
              );
              const profit = roundMoney(detailBasket.precoVenda - cost);
              const margin =
                detailBasket.precoVenda > 0
                  ? (profit / detailBasket.precoVenda) * 100
                  : 0;
              const comp = snapshot.basketItems.filter(
                (bi) => bi.cestaId === detailBasket.id
              );

              return (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                      <p className="text-[11px] text-slate-500">Custo Real</p>
                      <p className="mt-1 font-bold tabular-nums">
                        {formatCurrency(cost)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                      <p className="text-[11px] text-slate-500">Preço Venda</p>
                      <p className="mt-1 font-bold tabular-nums">
                        {formatCurrency(detailBasket.precoVenda)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-emerald-50/70 p-3 dark:bg-emerald-950/40">
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                        Lucro ({formatPercent(margin)})
                      </p>
                      <p className="mt-1 font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                        {formatCurrency(profit)}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-100 p-3 dark:border-slate-800">
                    <p className="mb-1.5 text-[11px] font-semibold text-slate-500">
                      Ingredientes & Disponibilidade no Estoque
                    </p>
                    <ul className="space-y-1.5">
                      {comp.map((c) => {
                        const prod = availableProducts.find(
                          (p) => p.id === c.produtoId
                        );
                        const possible =
                          prod && c.quantidade > 0
                            ? Math.floor(prod.estoqueAtual / c.quantidade)
                            : 0;
                        return (
                          <li key={c.produtoId} className="flex justify-between gap-2">
                            <span className="truncate">{prod?.nome ?? c.produtoId}</span>
                            <span className="shrink-0 tabular-nums text-slate-500">
                              {c.quantidade} {prod?.unidade ?? 'un'} (dá p/ {possible})
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              );
            })()
          : null}
      </DetailModal>
    </div>
  );
}
