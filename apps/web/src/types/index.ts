export type AppMode = 'demo' | 'sheets';

export type NavTab =
  | 'dashboard'
  | 'entry'
  | 'inventory'
  | 'credit'
  | 'history'
  | 'summaries'
  | 'clients'
  | 'suppliers'
  | 'settings';

export type EntryOrigin = 'manual' | 'foto';

export type PaymentMethod = 'dinheiro' | 'pix' | 'cartao' | 'fiado';

export type SalePaymentStatus = 'pago' | 'parcial' | 'pendente';

export type InstallmentStatus = 'Pago' | 'Parcial' | 'Pendente' | 'Atrasado';

export interface Product {
  id: string;
  nome: string;
  categoria: string;
  unidade: string;
  estoqueAtual: number;
  estoqueMinimo: number;
  custoMedio: number;
  ultimoCusto: number;
  precoVenda: number;
  ativo: boolean;
  atualizadoEm: string;
}

export interface Basket {
  id: string;
  nome: string;
  descricao: string;
  precoVenda: number;
  ativo: boolean;
}

export interface BasketItem {
  cestaId: string;
  produtoId: string;
  quantidade: number;
}

export interface Purchase {
  id: string;
  data: string; // YYYY-MM-DD
  fornecedor: string;
  valorTotal: number;
  observacao: string;
  origem: EntryOrigin;
  fotoUrl?: string;
}

export interface PurchaseItem {
  id: string;
  compraId: string;
  produtoId: string;
  produtoNome: string;
  quantidade: number;
  custoUnitario: number;
  subtotal: number;
}

export type CityColor =
  | 'emerald'
  | 'blue'
  | 'amber'
  | 'purple'
  | 'rose'
  | 'teal'
  | 'indigo'
  | 'slate';

export interface CityConfig {
  id: string;
  nome: string;
  cor: CityColor;
  ativa: boolean;
}

export interface ClientRecord {
  id: string;
  nome: string;
  telefone: string;
  cidadeId: string;
  cidade: string;
  observacao: string;
  atualizadoEm: string;
}

export type ClientSyncHistoryMode = 'none' | 'missing_only' | 'all';

export interface Sale {
  id: string;
  data: string; // YYYY-MM-DD
  clienteId?: string;
  clienteNome: string;
  clienteTelefone: string;
  formaPagamento: PaymentMethod;
  valorTotal: number;
  valorPago: number;
  custoTotal: number;
  lucroTotal: number;
  statusPagamento: SalePaymentStatus;
  observacao: string;
  origem: EntryOrigin;
  fotoUrl?: string;
  cidadeId?: string;
  cidade: string;
}

export interface SaleItem {
  id: string;
  vendaId: string;
  tipo: 'produto' | 'cesta';
  itemId: string;
  itemNome: string;
  quantidade: number;
  precoUnitario: number;
  custoUnitarioSnapshot: number;
  subtotal: number;
  lucroItem: number;
}

export interface CreditInstallment {
  id: string;
  vendaId: string;
  clienteId?: string;
  clienteNome: string;
  clienteTelefone: string;
  numeroParcela: number;
  dataPrevista: string; // YYYY-MM-DD
  valorPrevisto: number;
  valorPago: number;
  dataPagamento: string;
  status: InstallmentStatus;
  cidadeId?: string;
  cidade: string;
}

/* ============================================================================
 * Consignado: mercadoria pega do fornecedor e paga só depois de vendida
 * ============================================================================ */

export interface Supplier {
  id: string;
  nome: string;
  telefone: string;
  observacao: string;
  ativo: boolean;
  atualizadoEm: string;
}

export type ConsignmentMoveType = 'retirada' | 'venda' | 'devolucao' | 'ajuste' | 'estorno';

/** Uma linha do livro de movimentos do consignado (aba ConsignadoMovimentos). */
export interface ConsignmentMove {
  id: string;
  /** Id do lançamento (retirada/devolução/venda) que gerou a linha; usado na idempotência. */
  registroId: string;
  data: string; // YYYY-MM-DD
  tipo: ConsignmentMoveType;
  fornecedorId: string;
  fornecedorNome: string;
  produtoId: string;
  produtoNome: string;
  /** Positivo entra (retirada), negativo sai (venda, devolução). */
  quantidade: number;
  precoRepasse: number;
  /** Só em vendas (e estornos): quantidade vendida × preço de repasse. */
  valorDevido: number;
  vendaId: string;
  /** Retirada de origem. Numa retirada, é o próprio id. */
  loteId: string;
  observacao: string;
}

export type SettlementStatus = 'agendado' | 'parcial' | 'pago' | 'cancelado';

/** Acerto com o fornecedor: pagamento agendado ou já feito (aba ConsignadoAcertos). */
export interface ConsignmentSettlement {
  id: string;
  fornecedorId: string;
  fornecedorNome: string;
  dataPrevista: string;
  valorPrevisto: number;
  valorPago: number;
  dataPagamento: string;
  status: SettlementStatus;
  formaPagamento: string;
  observacao: string;
}

/**
 * De qual estoque sai um item vendido:
 * - 'auto': consignado primeiro (lote mais antigo), o que faltar sai do próprio (padrão);
 * - 'proprio': só do estoque próprio;
 * - 'fornecedor': consignado só do fornecedor indicado, o que faltar sai do próprio.
 */
export type StockSource = 'auto' | 'proprio' | 'fornecedor';

export interface AppSnapshot {
  products: Product[];
  baskets: Basket[];
  basketItems: BasketItem[];
  purchases: Purchase[];
  purchaseItems: PurchaseItem[];
  sales: Sale[];
  saleItems: SaleItem[];
  installments: CreditInstallment[];
  clients: ClientRecord[];
  cities: CityConfig[];
  suppliers: Supplier[];
  consignmentMoves: ConsignmentMove[];
  settlements: ConsignmentSettlement[];
}

export interface AppSettings {
  mode: AppMode;
  companyName: string;
  appsScriptUrl: string;
  pin: string;
  darkMode: boolean;
}

export interface OcrExtractedItem {
  matchedType: 'produto' | 'cesta' | 'novo';
  matchedId: string;
  rawName: string;
  quantity: number;
  unitPrice: number;
  confidence: number;
}

export interface OcrDueDate {
  date: string;
  amount: number;
}

export interface OcrExtractionResult {
  mode: 'venda' | 'compra';
  date: string;
  partyName: string;
  partyPhone: string;
  city?: string;
  paymentMethod: PaymentMethod;
  totalAmount: number;
  paidAmount: number;
  dueDates: OcrDueDate[];
  notes: string;
  items: OcrExtractedItem[];
}

export interface NewPurchaseInput {
  /** Id gerado no cliente; mantido estável em reenvios do mesmo lançamento (idempotência). */
  id?: string;
  data: string;
  fornecedor: string;
  observacao: string;
  origem: EntryOrigin;
  photoBase64?: string;
  photoMimeType?: string;
  items: Array<{
    produtoId: string;
    produtoNome: string;
    quantidade: number;
    custoUnitario: number;
  }>;
}

export interface NewSaleInput {
  /** Id gerado no cliente; mantido estável em reenvios do mesmo lançamento (idempotência). */
  id?: string;
  data: string;
  clienteId?: string;
  clienteNome: string;
  clienteTelefone: string;
  cidadeId?: string;
  cidade: string;
  formaPagamento: PaymentMethod;
  valorPagoInicial: number;
  observacao: string;
  origem: EntryOrigin;
  photoBase64?: string;
  photoMimeType?: string;
  items: Array<{
    tipo: 'produto' | 'cesta';
    itemId: string;
    itemNome: string;
    quantidade: number;
    precoUnitario: number;
    /** De qual estoque sai. Padrão: 'auto' (consignado primeiro). */
    estoqueOrigem?: StockSource;
    /** Obrigatório quando estoqueOrigem = 'fornecedor'. */
    fornecedorId?: string;
  }>;
  parcelas?: Array<{
    dataPrevista: string;
    valorPrevisto: number;
  }>;
}

export interface NewConsignmentInput {
  /** Id do lançamento, gerado no cliente (idempotência). */
  id: string;
  tipo: 'retirada' | 'devolucao';
  data: string;
  fornecedorId: string;
  observacao: string;
  items: Array<{
    produtoId: string;
    produtoNome: string;
    quantidade: number;
    /** Usado na retirada; na devolução o preço vem do lote. */
    precoRepasse: number;
  }>;
}

export interface ScheduleSettlementInput {
  id: string;
  fornecedorId: string;
  dataPrevista: string;
  valorPrevisto: number;
  observacao: string;
}

export interface PaySettlementInput {
  /** Id de um acerto agendado, ou um id novo para pagamento direto. */
  id: string;
  fornecedorId: string;
  /** Total pago neste acerto (valor absoluto, não soma ao anterior). */
  valorPago: number;
  dataPagamento: string;
  formaPagamento: string;
  observacao: string;
}
