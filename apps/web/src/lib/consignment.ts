/**
 * Regras do estoque consignado (espelhadas em backend/apps-script/Code.gs).
 *
 * O consignado vive num livro de movimentos (ConsignadoMovimentos). Cada retirada é um
 * "lote" com preço de repasse fixo; vendas e devoluções baixam dos lotes, do mais antigo
 * para o mais novo. Saldos e dívidas são sempre somas desse livro.
 */
import type {
  BasketItem,
  ConsignmentMove,
  ConsignmentSettlement,
  Product,
  SettlementStatus,
  StockSource,
  Supplier,
} from '../types';
import { MONEY_TOLERANCE, roundMoney } from './calculations';

const QTY_EPSILON = 1e-9;

function roundQty(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

export interface ConsignmentLot {
  loteId: string;
  fornecedorId: string;
  fornecedorNome: string;
  produtoId: string;
  produtoNome: string;
  data: string;
  precoRepasse: number;
  quantidadeInicial: number;
  saldo: number;
  /** Ordem da retirada no livro, para desempate quando a data é a mesma. */
  ordem: number;
}

/** Monta os lotes (retiradas) com o saldo que ainda está com o cliente. */
export function computeConsignmentLots(moves: ConsignmentMove[]): ConsignmentLot[] {
  const lots = new Map<string, ConsignmentLot>();
  moves.forEach((m, idx) => {
    if (m.tipo !== 'retirada') return;
    const loteId = m.loteId || m.id;
    lots.set(loteId, {
      loteId,
      fornecedorId: m.fornecedorId,
      fornecedorNome: m.fornecedorNome,
      produtoId: m.produtoId,
      produtoNome: m.produtoNome,
      data: m.data,
      precoRepasse: m.precoRepasse,
      quantidadeInicial: m.quantidade,
      saldo: m.quantidade,
      ordem: idx,
    });
  });
  for (const m of moves) {
    if (m.tipo === 'retirada') continue;
    const lot = lots.get(m.loteId);
    if (lot) lot.saldo = roundQty(lot.saldo + m.quantidade);
  }
  return [...lots.values()].sort((a, b) =>
    a.data === b.data ? a.ordem - b.ordem : a.data < b.data ? -1 : 1
  );
}

export interface LotAllocation {
  lot: ConsignmentLot;
  quantidade: number;
}

/**
 * Baixa `quantidade` do produto dos lotes com saldo, do mais antigo para o mais novo.
 * Altera `lot.saldo` nos lotes recebidos (passe uma cópia se precisar do original).
 */
export function allocateFromLots(
  lots: ConsignmentLot[],
  produtoId: string,
  quantidade: number,
  fornecedorId?: string
): { allocations: LotAllocation[]; restante: number } {
  let restante = quantidade;
  const allocations: LotAllocation[] = [];
  for (const lot of lots) {
    if (restante <= QTY_EPSILON) break;
    if (lot.produtoId !== produtoId || lot.saldo <= QTY_EPSILON) continue;
    if (fornecedorId && lot.fornecedorId !== fornecedorId) continue;
    const take = Math.min(lot.saldo, restante);
    lot.saldo = roundQty(lot.saldo - take);
    restante = roundQty(restante - take);
    allocations.push({ lot, quantidade: roundQty(take) });
  }
  return { allocations, restante: Math.max(0, restante) };
}

export function cloneLots(lots: ConsignmentLot[]): ConsignmentLot[] {
  return lots.map((l) => ({ ...l }));
}

/** Quanto de cada produto está consignado com o cliente, no total e por fornecedor. */
export interface ConsignedStock {
  total: number;
  porFornecedor: Array<{ fornecedorId: string; fornecedorNome: string; quantidade: number }>;
}

export function computeConsignedStockByProduct(
  moves: ConsignmentMove[]
): Map<string, ConsignedStock> {
  const result = new Map<string, ConsignedStock>();
  for (const lot of computeConsignmentLots(moves)) {
    if (lot.saldo <= QTY_EPSILON) continue;
    const entry = result.get(lot.produtoId) ?? { total: 0, porFornecedor: [] };
    entry.total = roundQty(entry.total + lot.saldo);
    const forn = entry.porFornecedor.find((f) => f.fornecedorId === lot.fornecedorId);
    if (forn) forn.quantidade = roundQty(forn.quantidade + lot.saldo);
    else
      entry.porFornecedor.push({
        fornecedorId: lot.fornecedorId,
        fornecedorNome: lot.fornecedorNome,
        quantidade: lot.saldo,
      });
    result.set(lot.produtoId, entry);
  }
  return result;
}

/** Produtos com o estoque disponível somado (próprio + consignado), para telas de disponibilidade. */
export function withConsignedStock(products: Product[], moves: ConsignmentMove[]): Product[] {
  if (moves.length === 0) return products;
  const consigned = computeConsignedStockByProduct(moves);
  return products.map((p) => {
    const c = consigned.get(p.id);
    return c ? { ...p, estoqueAtual: roundQty(p.estoqueAtual + c.total) } : p;
  });
}

/* ============================================================================
 * Venda: de qual estoque sai cada item
 * ============================================================================ */

export interface StockPlanInputItem {
  tipo: 'produto' | 'cesta';
  itemId: string;
  quantidade: number;
  estoqueOrigem?: StockSource;
  fornecedorId?: string;
}

export interface ProductDraw {
  produtoId: string;
  /** Total do produto que sai nesta linha (para cesta: componentes × quantidade). */
  quantidade: number;
  doProprio: number;
  consignado: LotAllocation[];
}

export interface StockPlanLine {
  draws: ProductDraw[];
  /** Custo total da linha: consignado ao preço de repasse + próprio ao custo médio. */
  custoTotal: number;
}

/**
 * Decide de onde sai cada unidade de uma linha de venda e calcula o custo real.
 * Altera os lotes recebidos (saldo) para que linhas seguintes da mesma venda vejam a baixa.
 */
export function planSaleLineStock(
  item: StockPlanInputItem,
  productsById: Map<string, Product>,
  basketItems: BasketItem[],
  lots: ConsignmentLot[]
): StockPlanLine {
  const needs: Array<{ produtoId: string; quantidade: number }> =
    item.tipo === 'produto'
      ? [{ produtoId: item.itemId, quantidade: item.quantidade }]
      : basketItems
          .filter((bi) => bi.cestaId === item.itemId)
          .map((bi) => ({ produtoId: bi.produtoId, quantidade: bi.quantidade * item.quantidade }));

  const origem: StockSource = item.estoqueOrigem ?? 'auto';
  let custoTotal = 0;
  const draws: ProductDraw[] = [];

  for (const need of needs) {
    const prod = productsById.get(need.produtoId);
    let consignado: LotAllocation[] = [];
    let doProprio = need.quantidade;
    if (origem !== 'proprio') {
      const res = allocateFromLots(
        lots,
        need.produtoId,
        need.quantidade,
        origem === 'fornecedor' ? item.fornecedorId : undefined
      );
      consignado = res.allocations;
      doProprio = res.restante;
    }
    for (const a of consignado) custoTotal += a.quantidade * a.lot.precoRepasse;
    custoTotal += doProprio * (prod?.custoMedio ?? 0);
    draws.push({ produtoId: need.produtoId, quantidade: need.quantidade, doProprio, consignado });
  }

  return { draws, custoTotal };
}

/** Linhas do livro geradas por uma venda (uma por lote baixado). */
export function buildSaleConsignmentMoves(
  vendaId: string,
  data: string,
  lines: StockPlanLine[],
  productsById: Map<string, Product>,
  makeId: () => string
): ConsignmentMove[] {
  const moves: ConsignmentMove[] = [];
  for (const line of lines) {
    for (const draw of line.draws) {
      for (const a of draw.consignado) {
        moves.push({
          id: makeId(),
          registroId: vendaId,
          data,
          tipo: 'venda',
          fornecedorId: a.lot.fornecedorId,
          fornecedorNome: a.lot.fornecedorNome,
          produtoId: draw.produtoId,
          produtoNome: productsById.get(draw.produtoId)?.nome ?? a.lot.produtoNome,
          quantidade: -a.quantidade,
          precoRepasse: a.lot.precoRepasse,
          valorDevido: roundMoney(a.quantidade * a.lot.precoRepasse),
          vendaId,
          loteId: a.lot.loteId,
          observacao: '',
        });
      }
    }
  }
  return moves;
}

/* ============================================================================
 * Retirada e devolução
 * ============================================================================ */

export function buildPickupMoves(
  input: {
    id: string;
    data: string;
    fornecedor: Pick<Supplier, 'id' | 'nome'>;
    observacao: string;
    items: Array<{ produtoId: string; produtoNome: string; quantidade: number; precoRepasse: number }>;
  },
  makeId: () => string
): ConsignmentMove[] {
  return input.items.map((it) => {
    const id = makeId();
    return {
      id,
      registroId: input.id,
      data: input.data,
      tipo: 'retirada' as const,
      fornecedorId: input.fornecedor.id,
      fornecedorNome: input.fornecedor.nome,
      produtoId: it.produtoId,
      produtoNome: it.produtoNome,
      quantidade: roundQty(it.quantidade),
      precoRepasse: roundMoney(it.precoRepasse),
      valorDevido: 0,
      vendaId: '',
      loteId: id,
      observacao: input.observacao,
    };
  });
}

/**
 * Devolução ao fornecedor: baixa dos lotes daquele fornecedor, do mais antigo primeiro.
 * Lança erro se ele não tiver saldo suficiente do produto.
 */
export function buildReturnMoves(
  input: {
    id: string;
    data: string;
    fornecedor: Pick<Supplier, 'id' | 'nome'>;
    observacao: string;
    items: Array<{ produtoId: string; produtoNome: string; quantidade: number }>;
  },
  existingMoves: ConsignmentMove[],
  makeId: () => string
): ConsignmentMove[] {
  const lots = computeConsignmentLots(existingMoves);
  const moves: ConsignmentMove[] = [];
  for (const it of input.items) {
    const { allocations, restante } = allocateFromLots(
      lots,
      it.produtoId,
      it.quantidade,
      input.fornecedor.id
    );
    if (restante > QTY_EPSILON) {
      const disponivel = roundQty(it.quantidade - restante);
      throw new Error(
        `Não dá para devolver ${it.quantidade} de ${it.produtoNome}: só ${disponivel} está consignado com ${input.fornecedor.nome}.`
      );
    }
    for (const a of allocations) {
      moves.push({
        id: makeId(),
        registroId: input.id,
        data: input.data,
        tipo: 'devolucao',
        fornecedorId: input.fornecedor.id,
        fornecedorNome: input.fornecedor.nome,
        produtoId: it.produtoId,
        produtoNome: it.produtoNome,
        quantidade: -a.quantidade,
        precoRepasse: a.lot.precoRepasse,
        valorDevido: 0,
        vendaId: '',
        loteId: a.lot.loteId,
        observacao: input.observacao,
      });
    }
  }
  return moves;
}

/** Último preço de repasse usado para o produto com aquele fornecedor (para preencher o formulário). */
export function lastPickupPrice(
  moves: ConsignmentMove[],
  fornecedorId: string,
  produtoId: string
): number | undefined {
  for (let i = moves.length - 1; i >= 0; i--) {
    const m = moves[i];
    if (m.tipo === 'retirada' && m.fornecedorId === fornecedorId && m.produtoId === produtoId) {
      return m.precoRepasse;
    }
  }
  return undefined;
}

/* ============================================================================
 * Acertos e extrato por fornecedor
 * ============================================================================ */

export function resolveSettlementStatus(
  valorPrevisto: number,
  valorPago: number,
  current?: SettlementStatus
): SettlementStatus {
  if (current === 'cancelado') return 'cancelado';
  if (valorPago > 0 && valorPago >= valorPrevisto - MONEY_TOLERANCE) return 'pago';
  if (valorPago > 0) return 'parcial';
  return 'agendado';
}

export interface SupplierConsignmentSummary {
  fornecedorId: string;
  fornecedorNome: string;
  pegou: number;
  vendeu: number;
  devolveu: number;
  /** Unidades que ainda estão com o cliente. */
  comigo: number;
  /** Valor (ao preço de repasse) do que ainda está com o cliente. */
  valorComigo: number;
  /** Total que virou dívida por causa das vendas. */
  devidoTotal: number;
  pago: number;
  /** O que falta pagar ao fornecedor. */
  deve: number;
  /** Parte do que deve que já tem data marcada. */
  agendado: number;
  proximoAcerto?: ConsignmentSettlement;
}

export function settlementRemaining(s: ConsignmentSettlement): number {
  if (s.status === 'cancelado') return 0;
  return roundMoney(Math.max(0, s.valorPrevisto - s.valorPago));
}

export function computeSupplierConsignmentSummaries(
  suppliers: Supplier[],
  moves: ConsignmentMove[],
  settlements: ConsignmentSettlement[]
): SupplierConsignmentSummary[] {
  const byId = new Map<string, SupplierConsignmentSummary>();
  const ensure = (id: string, nome: string) => {
    let entry = byId.get(id);
    if (!entry) {
      entry = {
        fornecedorId: id,
        fornecedorNome: nome,
        pegou: 0,
        vendeu: 0,
        devolveu: 0,
        comigo: 0,
        valorComigo: 0,
        devidoTotal: 0,
        pago: 0,
        deve: 0,
        agendado: 0,
      };
      byId.set(id, entry);
    }
    return entry;
  };

  suppliers.forEach((s) => ensure(s.id, s.nome));

  for (const m of moves) {
    const e = ensure(m.fornecedorId, m.fornecedorNome);
    if (m.tipo === 'retirada') e.pegou = roundQty(e.pegou + m.quantidade);
    if (m.tipo === 'venda' || m.tipo === 'estorno') e.vendeu = roundQty(e.vendeu - m.quantidade);
    if (m.tipo === 'devolucao') e.devolveu = roundQty(e.devolveu - m.quantidade);
    e.comigo = roundQty(e.comigo + m.quantidade);
    e.devidoTotal = roundMoney(e.devidoTotal + m.valorDevido);
  }

  for (const lot of computeConsignmentLots(moves)) {
    const e = ensure(lot.fornecedorId, lot.fornecedorNome);
    e.valorComigo = roundMoney(e.valorComigo + lot.saldo * lot.precoRepasse);
  }

  for (const s of settlements) {
    if (s.status === 'cancelado') continue;
    const e = ensure(s.fornecedorId, s.fornecedorNome);
    e.pago = roundMoney(e.pago + s.valorPago);
    const remaining = settlementRemaining(s);
    if (remaining > 0) {
      e.agendado = roundMoney(e.agendado + remaining);
      if (!e.proximoAcerto || s.dataPrevista < e.proximoAcerto.dataPrevista) e.proximoAcerto = s;
    }
  }

  for (const e of byId.values()) {
    e.deve = roundMoney(e.devidoTotal - e.pago);
  }

  return [...byId.values()].sort((a, b) => b.deve - a.deve || a.fornecedorNome.localeCompare(b.fornecedorNome));
}

/** Validação de um novo agendamento (mesma regra do Code.gs). Retorna a mensagem de erro, ou null. */
export function validateSettlementSchedule(
  summary: Pick<SupplierConsignmentSummary, 'deve' | 'agendado'>,
  valorPrevisto: number
): string | null {
  if (!(valorPrevisto > 0)) return 'O valor do acerto precisa ser maior que zero.';
  const livre = roundMoney(summary.deve - summary.agendado);
  if (valorPrevisto > livre + MONEY_TOLERANCE) {
    return livre > MONEY_TOLERANCE
      ? `Só falta agendar ${livre.toFixed(2).replace('.', ',')} para este fornecedor.`
      : 'Não há valor devido sem data para agendar com este fornecedor.';
  }
  return null;
}

/**
 * Validação de um pagamento (mesma regra do Code.gs). `pagoAntesNesteAcerto` é o valor que o
 * acerto já tinha (0 num pagamento novo), pois o pagamento informa o total do acerto.
 */
export function validateSettlementPayment(
  summary: Pick<SupplierConsignmentSummary, 'deve'>,
  valorPago: number,
  pagoAntesNesteAcerto: number
): string | null {
  if (!(valorPago > 0)) return 'O valor pago precisa ser maior que zero.';
  const delta = roundMoney(valorPago - pagoAntesNesteAcerto);
  if (delta > summary.deve + MONEY_TOLERANCE) {
    return `O pagamento passa do que é devido ao fornecedor (deve ${summary.deve
      .toFixed(2)
      .replace('.', ',')}).`;
  }
  return null;
}

/** Acertos em aberto que vencem até `todayISO` (hoje ou atrasados). */
export function dueSettlements(
  settlements: ConsignmentSettlement[],
  todayISO: string
): ConsignmentSettlement[] {
  return settlements
    .filter((s) => settlementRemaining(s) > 0 && s.dataPrevista <= todayISO)
    .sort((a, b) => (a.dataPrevista < b.dataPrevista ? -1 : 1));
}

export interface AppliedSaleWithConsignment {
  updatedProducts: Product[];
  computedItems: Array<{
    tipo: 'produto' | 'cesta';
    itemId: string;
    itemNome: string;
    quantidade: number;
    precoUnitario: number;
    custoUnitarioSnapshot: number;
    subtotal: number;
    lucroItem: number;
  }>;
  custoTotal: number;
  lucroTotal: number;
  consignmentMoves: ConsignmentMove[];
}

/**
 * Versão da baixa de venda que considera o consignado: cada unidade sai do consignado
 * (lote mais antigo) ou do próprio conforme `estoqueOrigem`, e o custo da linha mistura
 * o preço de repasse com o custo médio. Só o que sai do próprio mexe em `estoqueAtual`.
 */
export function applySaleToStock(
  products: Product[],
  saleItems: Array<StockPlanInputItem & { itemNome: string; precoUnitario: number }>,
  basketItems: BasketItem[],
  moves: ConsignmentMove[],
  sale: { vendaId: string; data: string; timestampISO: string },
  makeId: () => string
): AppliedSaleWithConsignment {
  const updated = products.map((p) => ({ ...p }));
  const byId = new Map(updated.map((p) => [p.id, p]));
  const lots = computeConsignmentLots(moves);

  const computedItems: AppliedSaleWithConsignment['computedItems'] = [];
  const lines: StockPlanLine[] = [];
  let custoTotal = 0;
  let lucroTotal = 0;

  for (const item of saleItems) {
    if (item.estoqueOrigem === 'fornecedor' && !item.fornecedorId) {
      throw new Error(`Escolha o fornecedor do consignado para ${item.itemNome}.`);
    }
    const line = planSaleLineStock(item, byId, basketItems, lots);
    lines.push(line);
    for (const draw of line.draws) {
      const prod = byId.get(draw.produtoId);
      if (prod && draw.doProprio > 0) {
        prod.estoqueAtual = roundMoney(Math.max(0, prod.estoqueAtual - draw.doProprio));
        prod.atualizadoEm = sale.timestampISO;
      }
    }

    const unitCost = item.quantidade > 0 ? line.custoTotal / item.quantidade : 0;
    const subtotal = roundMoney(item.quantidade * item.precoUnitario);
    const totalItemCost = roundMoney(line.custoTotal);
    const lucroItem = roundMoney(subtotal - totalItemCost);
    custoTotal = roundMoney(custoTotal + totalItemCost);
    lucroTotal = roundMoney(lucroTotal + lucroItem);

    computedItems.push({
      tipo: item.tipo,
      itemId: item.itemId,
      itemNome: item.itemNome,
      quantidade: item.quantidade,
      precoUnitario: roundMoney(item.precoUnitario),
      custoUnitarioSnapshot: roundMoney(unitCost),
      subtotal,
      lucroItem,
    });
  }

  return {
    updatedProducts: updated,
    computedItems,
    custoTotal,
    lucroTotal,
    consignmentMoves: buildSaleConsignmentMoves(sale.vendaId, sale.data, lines, byId, makeId),
  };
}
