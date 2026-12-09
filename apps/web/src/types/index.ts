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

export interface Sale {
  id: string;
  data: string; // YYYY-MM-DD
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
  clienteNome: string;
  clienteTelefone: string;
  numeroParcela: number;
  dataPrevista: string; // YYYY-MM-DD
  valorPrevisto: number;
  valorPago: number;
  dataPagamento: string;
  status: InstallmentStatus;
}

export interface AppSnapshot {
  products: Product[];
  baskets: Basket[];
  basketItems: BasketItem[];
  purchases: Purchase[];
  purchaseItems: PurchaseItem[];
  sales: Sale[];
  saleItems: SaleItem[];
  installments: CreditInstallment[];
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
  paymentMethod: PaymentMethod;
  totalAmount: number;
  paidAmount: number;
  dueDates: OcrDueDate[];
  notes: string;
  items: OcrExtractedItem[];
}

export interface NewPurchaseInput {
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
  data: string;
  clienteNome: string;
  clienteTelefone: string;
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
  }>;
  parcelas?: Array<{
    dataPrevista: string;
    valorPrevisto: number;
  }>;
}
