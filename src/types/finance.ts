export const VALIDATION_LIMITS = {
  ID_MAX: 128,
  NAME_MAX: 140,
  SHORT_TEXT_MAX: 120,
  DOC_MAX: 30,
  PHONE_MAX: 30,
  ADDRESS_MAX: 240,
  NOTES_MAX: 500,
  EMAIL_MAX: 200,
  SKU_MAX: 40,
  BARCODE_MAX: 64,
  SIZE_MAX: 40,
  COLOR_MAX: 40,
  MAX_AMOUNT: 100_000_000,
  MAX_INSTALLMENTS: 120,
  ID_REGEX: /^[a-zA-Z0-9_\-]+$/,
  DATE_REGEX: /^\d{4}-\d{2}-\d{2}$/,
} as const;

export const MAX_BOUTIQUE_SELLERS = 5;

export type ThemeVariant = 'obsidian_rubi_ouro' | 'branco_ouro_rubi';
export type UserRoleMode = 'dono_gestor' | 'gerente' | 'vendedora' | 'caixa';
export type SellerStaffRole = 'dono_gestor' | 'gerente' | 'vendedora' | 'caixa';
export type SellerAccessStatus = 'pendente' | 'aprovado' | 'bloqueado';

export type AuditActionType =
  | 'CRIADO'
  | 'ATUALIZADO'
  | 'EXCLUIDO'
  | 'BAIXA'
  | 'ESTORNO'
  | 'LOGIN'
  | 'BLOQUEIO'
  | 'APROVACAO'
  | 'EXPORTACAO';

export type ClientScoreTier =
  | 'diamante_vip'
  | 'ouro_fiel'
  | 'prata_regular'
  | 'atencao_restrito'
  | 'risco_critico';

export interface ClientScoreFactor {
  label: string;
  impact: number;
  detail: string;
}

export interface ClientScoreSummary {
  clientId?: string;
  clientName: string;
  score: number; // 0..1000
  tier: ClientScoreTier;
  tierLabel: string;
  recommendedLimitBRL: number;
  punctualityPct: number;
  lifetimePurchasedBRL: number;
  openBalanceBRL: number;
  overdueBalanceBRL: number;
  maxDaysOverdue: number;
  factors: ClientScoreFactor[];
}

export interface AuthorizedSellerAccount {
  id: string;
  ownerId: string;
  name: string;
  email: string;
  role: UserRoleMode;
  status: SellerAccessStatus;
  passwordSalt?: string;
  passwordHash?: string;
  pinSalt?: string;
  pinHash?: string;
  pinEnabled?: boolean;
  sellerProfileId?: string;
  commissionPercent: number;
  monthlyGoal: number;
  whatsapp: string;
  approvedByEmail: string;
  approvedAt: string;
  lastLoginAt: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OperatorSession {
  email: string;
  displayName: string;
  role: UserRoleMode;
  isMaster: boolean;
  authMode: 'google_cloud' | 'workspace_local';
  sessionId?: string;
  sellerAccountId?: string;
  authenticatedAt: string;
}

export type ActiveTab =
  | 'overview'
  | 'annual'
  | 'sales_receipts'
  | 'sellers'
  | 'attendance'
  | 'catalog'
  | 'quotes'
  | 'pricing'
  | 'stock'
  | 'clients'
  | 'legal'
  | 'appointments'
  | 'notes'
  | 'consignments'
  | 'alerts'
  | 'accounts'
  | 'whatsapp'
  | 'import'
  | 'reports'
  | 'backup_vault'
  | 'governance'
  | 'structural_settings'
  | 'lookbook';

export type AccountType = 'caixa' | 'corrente' | 'poupanca' | 'investimento';
export type NoteStatus = 'ativa' | 'quitada' | 'cancelada';
export type NoteSource = 'manual' | 'excel';
export type InstallmentStatus = 'pendente' | 'pago' | 'parcial';
export type TransactionType = 'receita' | 'despesa';
export type CostType = 'fixo' | 'variavel' | 'financeiro';
export type TransactionStatus = 'pendente' | 'pago';

export type ClientStatus = 'ativo' | 'vip' | 'inadimplente' | 'inativo';
export type VipLoyaltyTier = 'padrao' | 'prata' | 'ouro' | 'diamante';
export type ClientRecordType = 'cadastro' | 'prova' | 'atendimento' | 'cobranca' | 'pos_venda';
export type AppointmentStatus = 'agendado' | 'confirmado' | 'concluido' | 'faltou' | 'cancelado';
export type WhatsappLogCategory =
  | 'cobranca_30_45'
  | 'lembrete_provador'
  | 'pos_venda'
  | 'colecao_nova'
  | 'consignado_retorno'
  | 'aviso_vencimento'
  | 'novidades_vip';

export type NotificationChannel = 'whatsapp' | 'email';

export type ConsignmentStatus =
  | 'em_aberto'
  | 'devolvido_parcial'
  | 'convertido_venda'
  | 'devolvido_total'
  | 'atrasado';

export interface BoutiqueSeller {
  id: string;
  ownerId: string;
  name: string;
  role: SellerStaffRole;
  commissionPercent: number;
  monthlyGoal: number;
  roomAssigned: string;
  whatsapp: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLogEntry {
  id: string;
  ownerId: string;
  actorUid?: string;
  actorName: string;
  actorEmail?: string;
  actorRole: UserRoleMode;
  action: string;
  actionType?: AuditActionType;
  entity: string;
  entityId: string;
  targetLabel?: string;
  summary: string;
  details?: string;
  status: 'sucesso' | 'alerta' | 'bloqueado';
  occurredAt: string;
  createdAt?: unknown;
}

export type FitPreference =
  | 'justo_slim'
  | 'classico_reto'
  | 'solto_oversized'
  | 'sob_medida';

export interface ClientMeasurementEntry {
  id: string;
  date: string; // YYYY-MM-DD
  bustCm: number;
  waistCm: number;
  hipCm: number;
  heightCm: number;
  shoulderCm: number;
  lengthCm: number;
  shoeSize: string;
  fitPreference: FitPreference;
  recordedBy: string;
  notes: string;
}

export interface BoutiqueClient {
  id: string;
  ownerId: string;
  recordCode: string;
  name: string;
  cpfCnpj: string;
  whatsapp: string;
  email: string;
  birthDate: string; // YYYY-MM-DD or ''
  address: string;
  preferredSize: string;
  preferredStyle: string;
  measurements: string;
  fitPreference?: FitPreference;
  measurementHistory?: ClientMeasurementEntry[];
  creditLimit: number;
  status: ClientStatus;
  notes: string;
  lgpdOptInWhatsapp?: boolean;
  lgpdOptInEmail?: boolean;
  lgpdConsentDate?: string;
  lgpdRetentionUntil?: string;
  loyaltyPoints?: number;
  vipTier?: VipLoyaltyTier;
  vipDiscountPercent?: number;
  storeCreditBalance?: number;
  lastPurchaseDate?: string;
  totalPurchasesCount?: number;
  totalSpentBRL?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClientRegistrationRecord {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  date: string; // YYYY-MM-DD
  sellerName: string;
  recordType: ClientRecordType;
  summary: string;
  piecesOfInterest: string;
  measurementsNote: string;
  nextFollowUpDate: string; // YYYY-MM-DD or ''
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BoutiqueAppointment {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  clientWhatsapp: string;
  sellerName: string;
  roomLabel: string;
  serviceType: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  durationMinutes: number;
  status: AppointmentStatus;
  estimatedValue: number;
  whatsappNotifiedAt: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WhatsappDispatchLog {
  id: string;
  ownerId: string;
  clientName: string;
  clientWhatsapp: string;
  channel?: NotificationChannel;
  recipientEmail?: string;
  subject?: string;
  category: WhatsappLogCategory;
  message: string;
  sentDate: string;
  relatedId: string;
  createdAt?: unknown;
}

export interface BoutiqueConsignment {
  id: string;
  ownerId: string;
  consignmentCode: string;
  clientId: string;
  clientName: string;
  clientWhatsapp: string;
  clientEmail: string;
  sellerName: string;
  itemsSummary: string;
  totalItemsCount: number;
  returnedItemsCount: number;
  convertedItemsCount: number;
  totalValue: number;
  convertedValue: number;
  withdrawnDate: string; // YYYY-MM-DD
  returnDueDate: string; // YYYY-MM-DD
  status: ConsignmentStatus;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationAutomationConfig {
  autoDebtWhatsappEnabled: boolean;
  autoDebtEmailEnabled: boolean;
  autoPreDueDays: number;
  autoConsignmentReminderEnabled: boolean;
  autoNewsWhatsappEnabled: boolean;
  autoNewsEmailEnabled: boolean;
  debtTemplate: string;
  preDueTemplate: string;
  consignmentTemplate: string;
  newsSubject: string;
  newsTemplate: string;
  updatedAt: string;
}

export interface BoutiqueProduct {
  id: string;
  ownerId: string;
  sku: string;
  barcode?: string;
  name: string;
  brand?: string;
  collection?: string;
  season?: string;
  category: string;
  size: string;
  color: string;
  supplier: string;
  costPrice: number;
  salePrice: number;
  stockQty: number;
  minStockQty: number;
  variantGroupId?: string;
  avgCostPrice?: number;
  lastPurchaseDate?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BoutiqueInventoryMetrics {
  totalSkus: number;
  totalPiecesInStock: number;
  lowStockCount: number;
  outOfStockCount: number;
  inventoryCostValue: number;
  inventoryRetailValue: number;
  potentialGrossProfit: number;
  averageMarkupPct: number;
  averageGrossMarginPct: number;
  replenishmentTotalCost: number;
  stockHealthPct: number;
}

export interface StockControlRow {
  product: BoutiqueProduct;
  stockStatus: 'esgotado' | 'critico' | 'baixo' | 'saudavel';
  deficitQty: number;
  replenishmentCost: number;
  coveragePct: number;
  markupPct: number;
  marginPct: number;
}

export interface RoomGoalConfig {
  roomLabel: string;
  revenueGoal: number;
  occupancyGoalPercent: number;
}

export interface StoreStructuralSettings {
  // Custos Fixos Mensais (R$)
  rentBRL: number;
  utilitiesBRL: number;
  internetPhoneBRL: number;
  erpSoftwareBRL: number;
  accountingBRL: number;
  fixedPayrollBRL: number;
  proLaboreBRL: number;
  cleaningMaintenanceBRL: number;
  fixedMarketingBRL: number;
  insuranceOtherBRL: number;
  // Custos Variáveis & Taxas (%) / por venda (R$)
  taxPercent: number;
  debitFeePercent: number;
  creditCashFeePercent: number;
  creditInstallmentFeePercent: number;
  avgCommissionPercent: number;
  packagingPerSaleBRL: number;
  freightPerSaleBRL: number;
  expectedDelinquencyPercent: number;
  emergencyReservePercent: number;
  desiredNetMarginPercent: number;
  estimatedCmvPercent: number;
  defaultInterestRateMonthly: number;
  // Metas Editáveis
  monthlyRevenueGoal: number;
  minSurvivalGoalBRL: number;
  idealGoalBRL: number;
  stretchGoalBRL: number;
  dailyRevenueGoalBRL: number;
  targetAvgTicketBRL: number;
  targetPiecesPerTicket: number;
  targetConversionPct: number;
  maxDelinquencyPct: number;
  updatedAt?: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  businessName: string;
  defaultInterestRate: number;
  alertMinDays: number;
  alertMaxDays: number;
  monthlyRevenueGoal?: number;
  defaultCardFeePercent?: number;
  defaultTaxPercent?: number;
  defaultCommissionPercent?: number;
  defaultDesiredMarginPercent?: number;
  storeMonthlyHours?: number;
  storeWhatsappNumber?: string;
  themeMode?: ThemeVariant;
  activeRole?: UserRoleMode;
  fittingRoomsCount?: number;
  roomGoals?: RoomGoalConfig[];
  structuralSettings?: StoreStructuralSettings;
  pinEnabled?: boolean;
  pinCodeHash?: string;
  autoBackupReminderDays?: number;
  lastAuditConsultedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FinancialAccount {
  id: string;
  ownerId: string;
  name: string;
  type: AccountType;
  institution: string;
  initialBalance: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PromissoryNote {
  id: string;
  ownerId: string;
  clientName: string;
  clientDocument: string;
  clientPhone: string;
  openingDate: string; // YYYY-MM-DD
  firstDueDate: string; // YYYY-MM-DD
  totalAmount: number;
  installmentsCount: number;
  interestRateMonthly: number;
  accountId: string;
  sellerName?: string;
  roomLabel?: string;
  status: NoteStatus;
  source: NoteSource;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Installment {
  id: string;
  ownerId: string;
  noteId: string;
  clientName: string;
  openingDate: string; // YYYY-MM-DD
  installmentNumber: number;
  totalInstallments: number;
  amount: number;
  paidAmount: number;
  dueDate: string; // YYYY-MM-DD
  paidDate: string; // YYYY-MM-DD or ''
  status: InstallmentStatus;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FinancialTransaction {
  id: string;
  ownerId: string;
  type: TransactionType;
  costType: CostType;
  category: string;
  description: string;
  counterparty: string;
  sellerName?: string;
  accountId: string;
  noteId: string;
  installmentId: string;
  amount: number;
  dueDate: string; // YYYY-MM-DD
  paidDate: string; // YYYY-MM-DD or ''
  status: TransactionStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AgingBucket =
  | 'quitada'
  | 'a_vencer'
  | 'atraso_1_29'
  | 'alerta_30_45'
  | 'critico_45_plus';

export interface InstallmentComputed extends Installment {
  remainingAmount: number;
  daysOverdue: number;
  agingBucket: AgingBucket;
  interestRateMonthly: number;
  accruedInterest: number;
  updatedAmountDue: number;
  clientPhone: string;
  clientDocument: string;
  noteStatus: NoteStatus;
  sellerName: string;
  roomLabel: string;
}

export interface ClientSummary {
  clientName: string;
  clientPhone: string;
  clientDocument: string;
  notesCount: number;
  firstOpeningDate: string;
  lastOpeningDate: string;
  totalIssued: number;
  totalPaid: number;
  totalOpen: number;
  overdueAmount: number;
  alert30to45Count: number;
  alert30to45Amount: number;
  maxDaysOverdue: number;
}

export interface AccountBalanceSummary {
  account: FinancialAccount;
  inflows: number;
  outflows: number;
  currentBalance: number;
  pendingInflows: number;
  pendingOutflows: number;
}

export interface FinancialMetrics {
  totalNotesCount: number;
  activeNotesCount: number;
  settledNotesCount: number;
  totalIssued: number;
  totalReceivedFromNotes: number;
  totalOpenFromNotes: number;
  recoveryRatePct: number;
  averageNoteTicket: number;
  averageInstallmentTicket: number;

  totalOverdueAmount: number;
  totalOverdueCount: number;
  defaultRatePct: number;
  alert30to45Amount: number;
  alert30to45Count: number;
  criticalOver45Amount: number;
  criticalOver45Count: number;
  earlyOverdue1to29Amount: number;
  earlyOverdue1to29Count: number;
  accruedInterestTotal: number;

  pmrDays: number;
  pmpDays: number;
  dsoDays: number;
  forecast30Days: number;
  forecast60Days: number;
  forecast90Days: number;

  consolidatedBalance: number;
  totalRevenuePaid: number;
  totalRevenuePending: number;
  totalExpensePaid: number;
  totalExpensePending: number;
  fixedCostsTotal: number;
  variableCostsTotal: number;
  financialCostsTotal: number;
  netResultPaid: number;
  netMarginPct: number;
  breakEvenPoint: number;
}

export interface ThreeMonthCashFlowPoint {
  monthKey: string;
  monthLabel: string;
  projectedInflows: number;
  projectedOutflows: number;
  netCashFlow: number;
  cumulativeBalance: number;
  notesInstallmentsCount: number;
}

export interface FinancialHealthMonthPoint {
  monthKey: string;
  shortLabel: string;
  fullLabel: string;
  revenue: number;
  expenses: number;
  fixedExpenses: number;
  variableExpenses: number;
  financialExpenses: number;
  netProfit: number;
  profitMarginPct: number;
  cumulativeCashFlow: number;
  momRevenueDeltaPct: number | null;
}

export interface SellerPerformancePoint {
  sellerName: string;
  completedAppointments: number;
  totalAppointments: number;
  estimatedRevenue: number;
  realizedSalesRevenue: number;
  notesIssuedValue: number;
  commissionValue: number;
  commissionPercent: number;
  monthlyGoal: number;
  goalAttainmentPct: number;
  recordsCount: number;
}

export interface RoomOccupancySummary {
  roomLabel: string;
  activeCount: number;
  completedCount: number;
  confirmedCount: number;
  noShowCount: number;
  bookedMinutes: number;
  bookedHoursLabel: string;
  occupancyPercent: number;
  estimatedRevenue: number;
  status: 'livre' | 'moderada' | 'alta' | 'lotada';
}

export interface ExpenseCategorySlice {
  category: string;
  amount: number;
  sharePct: number;
  color: string;
}

export interface BoutiquePricingCalculation {
  costPrice: number;
  packagingAndTags: number;
  allocatedStoreOverhead: number;
  baseCost: number;
  deductionsPercentTotal: number;
  effectiveMultiplier: number;
  suggestedSalePrice: number;
  markupFactor: number;
  markupPercent: number;
  grossMarginPercent: number;
  netProfitPerPiece: number;
  netMarginPercent: number;
  taxValue: number;
  cardFeeValue: number;
  commissionValue: number;
}

export interface EfficiencyTipItem {
  id: string;
  category: string;
  costType: CostType;
  actionType: 'renegociar' | 'cortar' | 'otimizar_contrato';
  priority: 'alta' | 'media' | 'baixa';
  currentMonthlyCost: number;
  estimatedMonthlySavings: number;
  estimatedAnnualSavings: number;
  rationale: string;
  negotiationScript: string;
}

export type DelinquencyRiskLevel = 'critico' | 'moderado' | 'baixo';

export interface ClientDelinquencyRiskItem {
  key: string;
  clientId?: string;
  clientName: string;
  clientPhone: string;
  recordCode: string;
  riskScore: number;
  riskLevel: DelinquencyRiskLevel;
  openAmount: number;
  overdueAmount: number;
  alert30to45Amount: number;
  maxDaysOverdue: number;
  noShowCount: number;
  nextAppointment: BoutiqueAppointment | null;
  hasUnconfirmedUpcoming: boolean;
  reasons: string[];
}

export interface DelinquencyRiskSummary {
  items: ClientDelinquencyRiskItem[];
  confirmationQueue: ClientDelinquencyRiskItem[];
  highRiskCount: number;
  mediumRiskCount: number;
  lowRiskCount: number;
  totalExposedAmount: number;
  totalOverdueAmount: number;
  averageRiskScore: number;
  tierChartData: {
    tier: DelinquencyRiskLevel;
    label: string;
    clientes: number;
    valorExposto: number;
    aguardandoConfirmacao: number;
  }[];
}

export type ExcelImportMode =
  | 'notes_summary'
  | 'installments_detailed'
  | 'transactions'
  | 'products'
  | 'clients'
  | 'appointments'
  | 'sellers';

export interface ExcelColumnMapping {
  clientName: string;
  clientDocument: string;
  clientPhone: string;
  openingDate: string;
  firstDueDate: string;
  amount: string;
  paidAmount: string;
  installmentsCount: string;
  installmentNumber: string;
  paidDate: string;
  status: string;
  interestRateMonthly: string;
  notes: string;
  // Transaction specific
  txType: string;
  txCostType: string;
  txCategory: string;
  txDescription: string;
  // Boutique product specific
  prodSku: string;
  prodBarcode: string;
  prodName: string;
  prodBrand: string;
  prodCollection: string;
  prodSeason: string;
  prodCategory: string;
  prodSize: string;
  prodColor: string;
  prodSupplier: string;
  prodCostPrice: string;
  prodSalePrice: string;
  prodStockQty: string;
  prodMinStockQty: string;
  // Client specific
  clientEmail: string;
  clientSize: string;
  clientStyle: string;
  clientAddress: string;
  // Seller / Appointment specific
  sellerName: string;
  roomLabel: string;
  startTime: string;
  serviceType: string;
  commissionPercent: string;
}

export interface ParsedProductPreview {
  tempId: string;
  sku: string;
  barcode: string;
  name: string;
  brand?: string;
  collection?: string;
  season?: string;
  category: string;
  size: string;
  color: string;
  supplier: string;
  costPrice: number;
  salePrice: number;
  stockQty: number;
  minStockQty: number;
}

export interface ParsedClientPreview {
  tempId: string;
  recordCode: string;
  name: string;
  cpfCnpj: string;
  whatsapp: string;
  email: string;
  preferredSize: string;
  preferredStyle: string;
  address: string;
  creditLimit: number;
  notes: string;
}

export interface ParsedAppointmentPreview {
  tempId: string;
  clientName: string;
  clientWhatsapp: string;
  sellerName: string;
  roomLabel: string;
  serviceType: string;
  date: string;
  startTime: string;
  durationMinutes: number;
  estimatedValue: number;
  notes: string;
}

export interface ParsedSellerPreview {
  tempId: string;
  name: string;
  role: SellerStaffRole;
  commissionPercent: number;
  monthlyGoal: number;
  roomAssigned: string;
  whatsapp: string;
}

export interface ParsedNotePreview {
  tempId: string;
  clientName: string;
  clientDocument: string;
  clientPhone: string;
  openingDate: string;
  firstDueDate: string;
  totalAmount: number;
  installmentsCount: number;
  interestRateMonthly: number;
  sellerName: string;
  notes: string;
  installments: {
    installmentNumber: number;
    totalInstallments: number;
    amount: number;
    paidAmount: number;
    dueDate: string;
    paidDate: string;
    status: InstallmentStatus;
    notes: string;
  }[];
  hasAlert30to45: boolean;
  maxOverdueDays: number;
  warnings: string[];
}

export interface ParsedTransactionPreview {
  tempId: string;
  type: TransactionType;
  costType: CostType;
  category: string;
  description: string;
  counterparty: string;
  sellerName: string;
  amount: number;
  dueDate: string;
  paidDate: string;
  status: TransactionStatus;
  warnings: string[];
}

export type QuoteStatus = 'rascunho' | 'enviado' | 'aprovado' | 'convertido' | 'recusado';

export interface QuoteLineItem {
  productId: string;
  sku: string;
  name: string;
  brand: string;
  size: string;
  quantity: number;
  unitPrice: number;
}

export interface BoutiqueQuote {
  id: string;
  ownerId: string;
  quoteCode: string;
  clientId: string;
  clientName: string;
  clientWhatsapp: string;
  sellerName: string;
  roomLabel: string;
  collectionName: string;
  isCondicional: boolean;
  itemsSummary: string;
  itemsCount: number;
  subtotalAmount: number;
  discountAmount: number;
  totalAmount: number;
  paymentPlan: 'avista' | 'cartao' | 'promissoria';
  installmentsCount: number;
  validUntil: string; // YYYY-MM-DD
  status: QuoteStatus;
  notes: string;
  createdDate: string; // YYYY-MM-DD
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type LegalTermType =
  | 'termo_crediario_promissoria'
  | 'termo_retirada_condicional'
  | 'autorizacao_lgpd_whatsapp'
  | 'politica_troca_boutique'
  | 'termo_direito_imagem';

export interface BoutiqueLegalTerm {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  clientDocument: string;
  termType: LegalTermType;
  title: string;
  relatedRef: string;
  amountDeclared: number;
  signedByClient: boolean;
  signatureDataUrl: string;
  signedDate: string; // YYYY-MM-DD
  witnessSellerName: string;
  integrityHash: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BoutiqueRetailKpis {
  totalSoldPiecesEstimate: number;
  totalTicketsCount: number;
  piecesPerTicketPA: number;
  averageTicketBRL: number;
  vipConversionRatePct: number;
  byBrand: {
    brand: string;
    skus: number;
    units: number;
    costValue: number;
    retailValue: number;
    avgMarkupPct: number;
    lowStockCount: number;
  }[];
  abcCurve: {
    productId: string;
    sku: string;
    name: string;
    brand: string;
    collection: string;
    category: string;
    size: string;
    stockQty: number;
    retailTotal: number;
    sharePct: number;
    cumulativePct: number;
    abcClass: 'A' | 'B' | 'C';
    markdownSuggestion: string;
  }[];
  sizeGridBreaks: {
    size: string;
    skusCount: number;
    totalUnits: number;
    zeroedSkus: number;
    lowSkus: number;
    healthLabel: 'equilibrada' | 'alerta_ruptura' | 'ruptura_critica';
  }[];
}

export type LookbookStage = 'sugestao_look' | 'prova_vip' | 'aprovado_final';

export interface BoutiqueLookbookItem {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  collectionName: string;
  stage: LookbookStage;
  title: string;
  size: string;
  estimatedValue: number;
  sellerName: string;
  date: string; // YYYY-MM-DD
  imageDataUrl: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DailyComparisonPoint {
  date: string; // YYYY-MM-DD
  dateLabel: string; // DD/MM
  weekday: string;
  prevYearDate: string;
  currentRevenue: number;
  prevYearRevenue: number;
  currentIssued: number;
  prevYearIssued: number;
  currentExpenses: number;
  currentProfit: number;
  prevYearExpenses: number;
  prevYearProfit: number;
  salesCount: number;
  prevYearSalesCount: number;
  avgTicketDay: number;
  prevYearAvgTicketDay: number;
  deltaRevenueBRL: number;
  deltaRevenuePct: number | null;
}

export interface MonthlyYoYComparisonPoint {
  monthIndex: number; // 1..12
  monthShort: string;
  monthFull: string;
  currentYearKey: string;
  prevYearKey: string;
  currentRevenue: number;
  prevYearRevenue: number;
  currentExpenses: number;
  prevYearExpenses: number;
  currentNetProfit: number;
  prevYearNetProfit: number;
  currentMarginPct: number;
  prevYearMarginPct: number;
  currentNotesIssued: number;
  prevYearNotesIssued: number;
  momDeltaPct: number | null;
  yoyRevenueDeltaPct: number | null;
  yoyProfitDeltaPct: number | null;
}

export interface AnnualYearComparisonRow {
  year: number;
  revenuePaid: number;
  revenuePending: number;
  fixedExpenses: number;
  variableExpenses: number;
  financialExpenses: number;
  totalExpenses: number;
  netResult: number;
  netMarginPct: number;
  notesIssuedTotal: number;
  notesCount: number;
  notesReceived: number;
  notesOpen: number;
  recoveryRatePct: number;
  avgTicketBRL: number;
  completedAppointments: number;
  consignmentsConvertedBRL: number;
  yoyRevenueDeltaPct: number | null;
  yoyProfitDeltaPct: number | null;
}

export interface BoutiqueEnterpriseKpis {
  gmroi: number;
  sellThroughPct: number;
  inventoryTurnover: number;
  daysInventoryOnHand: number;
  contributionMarginBRL: number;
  contributionMarginPct: number;
  fixedCostRatioPct: number;
  cashConversionCycleDays: number;
  cashRunwayMonths: number;
  averageClientLtvBRL: number;
  activeClientsCount: number;
  repeatPurchaseClientPct: number;
  quotesConversionPct: number;
  consignmentConversionPct: number;
  revenuePerHourBRL: number;
  profitPerHourBRL: number;
}

export type BoutiqueAuditSeverity = 'critico' | 'alerta' | 'oportunidade';

export type BoutiqueAuditDomain =
  | 'clientes'
  | 'valores'
  | 'estoque'
  | 'crediario'
  | 'consignado'
  | 'financeiro'
  | 'seguranca';

export interface BoutiqueAuditIssue {
  id: string;
  severity: BoutiqueAuditSeverity;
  domain: BoutiqueAuditDomain;
  title: string;
  description: string;
  recommendation: string;
  affectedCount: number;
  affectedExamples: string[];
  targetTab: ActiveTab;
}

export type StockMovementType =
  | 'compra'
  | 'venda'
  | 'troca'
  | 'devolucao'
  | 'avaria'
  | 'ajuste'
  | 'consignacao';

export interface StockMovementEntry {
  id: string;
  ownerId: string;
  productId: string;
  sku: string;
  productName: string;
  size: string;
  color: string;
  movementType: StockMovementType;
  quantityDelta: number;
  balanceBefore: number;
  balanceAfter: number;
  unitCostBRL: number;
  operatorName: string;
  operatorEmail: string;
  reason: string;
  relatedRef?: string;
  occurredAt: string;
}

export interface SupplierRecord {
  id: string;
  ownerId: string;
  name: string;
  cnpj: string;
  contactName: string;
  whatsapp: string;
  email: string;
  leadTimeDays: number;
  qualityScore: number; // 1..5
  paymentTerms: string;
  brandsSupplied: string;
  notes: string;
  createdAt: string;
}

export interface PurchaseOrderLine {
  productId: string;
  sku: string;
  productName: string;
  size: string;
  color: string;
  orderedQty: number;
  receivedQty: number;
  unitCostBRL: number;
}

export interface PurchaseOrderReceipt {
  id: string;
  receivedAt: string;
  operatorName: string;
  freightAppliedBRL: number;
  itemsReceived: { productId: string; qty: number; effectiveUnitCostBRL: number }[];
  notes: string;
}

export type PurchaseOrderStatus =
  | 'rascunho'
  | 'enviado'
  | 'recebido_parcial'
  | 'recebido_total'
  | 'cancelado';

export interface PurchaseOrder {
  id: string;
  ownerId: string;
  poCode: string;
  supplierId: string;
  supplierName: string;
  orderDate: string;
  expectedDeliveryDate: string;
  status: PurchaseOrderStatus;
  freightCostBRL: number;
  extraCostsBRL: number;
  subtotalCostBRL: number;
  totalCostBRL: number;
  lines: PurchaseOrderLine[];
  receipts: PurchaseOrderReceipt[];
  notes: string;
}

export type StockReservationStatus = 'ativa' | 'convertida' | 'expirada' | 'cancelada';

export interface StockReservation {
  id: string;
  ownerId: string;
  productId: string;
  sku: string;
  productName: string;
  quantity: number;
  clientId: string;
  clientName: string;
  sellerName: string;
  reservedAt: string;
  expiresAt: string;
  status: StockReservationStatus;
  notes: string;
}

export interface ProductKitItem {
  productId: string;
  sku: string;
  productName: string;
  quantity: number;
}

export interface ProductKit {
  id: string;
  ownerId: string;
  kitSku: string;
  name: string;
  items: ProductKitItem[];
  regularPriceTotal: number;
  kitSalePrice: number;
  active: boolean;
  createdAt: string;
}

export interface PhysicalCountItem {
  productId: string;
  sku: string;
  productName: string;
  size: string;
  color: string;
  systemQty: number;
  countedQty: number;
  delta: number;
  applied: boolean;
}

export interface PhysicalCountSession {
  id: string;
  ownerId: string;
  countCode: string;
  countDate: string;
  operatorName: string;
  blindMode: boolean;
  status: 'em_andamento' | 'concluida';
  items: PhysicalCountItem[];
  totalDivergenceUnits: number;
  notes: string;
}

export type SalePaymentMethod = 'avista' | 'pix' | 'cartao_debito' | 'cartao' | 'promissoria' | 'credito_loja' | 'gift_card';

export interface SaleLineSnapshot {
  productId: string;
  sku: string;
  name: string;
  brand: string;
  size: string;
  color: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
}

export interface SaleTransactionRecord {
  id: string;
  ownerId: string;
  saleCode: string;
  saleDate: string;
  createdAt: string;
  clientId: string;
  clientName: string;
  clientDocument: string;
  clientPhone: string;
  sellerName: string;
  paymentMethod: SalePaymentMethod;
  accountId: string;
  noteId?: string;
  shiftId?: string;
  items: SaleLineSnapshot[];
  subtotalBRL: number;
  discountBRL: number;
  storeCreditUsedBRL: number;
  giftCardUsedBRL: number;
  finalTotalBRL: number;
  estimatedCostBRL: number;
  estimatedFeesAndCommissionBRL: number;
  estimatedNetProfitBRL: number;
  status: 'concluida' | 'parcial_devolvida' | 'devolvida' | 'cancelada';
  notes: string;
}

export interface ReturnedSaleItem {
  productId: string;
  sku: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  condition: 'revenda' | 'avaria';
}

export interface SaleReturnExchange {
  id: string;
  ownerId: string;
  returnCode: string;
  originalSaleId: string;
  originalSaleCode: string;
  clientId: string;
  clientName: string;
  sellerName: string;
  type: 'troca' | 'devolucao';
  resolution: 'credito_loja' | 'reembolso' | 'troca_peca';
  returnedItems: ReturnedSaleItem[];
  totalReturnedBRL: number;
  commissionDeductedBRL: number;
  operatorName: string;
  reason: string;
  createdAt: string;
}

export interface CashShiftMovement {
  id: string;
  type: 'suprimento' | 'sangria';
  amountBRL: number;
  reason: string;
  operatorName: string;
  occurredAt: string;
}

export interface CashRegisterShift {
  id: string;
  ownerId: string;
  shiftCode: string;
  operatorName: string;
  openedAt: string;
  closedAt: string;
  status: 'aberto' | 'fechado';
  openingFloatBRL: number;
  movements: CashShiftMovement[];
  expectedCashBRL: number;
  expectedPixBRL: number;
  expectedDebitBRL: number;
  expectedCreditBRL: number;
  countedCashBRL: number;
  countedPixBRL: number;
  countedDebitBRL: number;
  countedCreditBRL: number;
  divergenceTotalBRL: number;
  notes: string;
}

export interface StoreCreditEntry {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  type: 'credito' | 'debito';
  amountBRL: number;
  originRef: string;
  notes: string;
  createdAt: string;
}

export interface GiftCardRecord {
  id: string;
  ownerId: string;
  code: string;
  initialAmountBRL: number;
  balanceBRL: number;
  recipientName: string;
  purchaserName: string;
  expiresAt: string;
  status: 'ativo' | 'utilizado' | 'expirado';
  createdAt: string;
}

export interface WishlistItem {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  clientWhatsapp: string;
  productId?: string;
  desiredBrand: string;
  desiredDescription: string;
  desiredSize: string;
  desiredColor: string;
  notifiedOnRestock: boolean;
  createdAt: string;
}

export interface ApprovalRequest {
  id: string;
  ownerId: string;
  requestType: 'desconto_acima_alcada' | 'estorno_venda' | 'cancelamento_nota' | 'ajuste_estoque';
  requestedByName: string;
  requestedByRole: UserRoleMode;
  summary: string;
  details: string;
  requestedValueBRL: number;
  requestedPercent?: number;
  status: 'pendente' | 'aprovado' | 'rejeitado';
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface AcquirerReconciliation {
  id: string;
  ownerId: string;
  date: string;
  channel: 'pix' | 'debito' | 'credito';
  acquirerName: string;
  grossSystemBRL: number;
  grossStatementBRL: number;
  feeBRL: number;
  netReceivedBRL: number;
  status: 'conciliado' | 'divergente';
  notes: string;
}

export interface RecurringFinancialEntry {
  id: string;
  ownerId: string;
  type: TransactionType;
  costType: CostType;
  category: string;
  description: string;
  counterparty: string;
  accountId: string;
  amount: number;
  dayOfMonth: number;
  active: boolean;
  lastGeneratedMonth: string; // YYYY-MM
  attachmentRef?: string;
}

export interface PromoCampaign {
  id: string;
  ownerId: string;
  name: string;
  brandFilter: string;
  categoryFilter: string;
  discountPercent: number;
  minPieces: number;
  validFrom: string;
  validUntil: string;
  active: boolean;
}

export interface OfflineQueuedAction {
  id: string;
  actionType: string;
  entity: string;
  summary: string;
  payload: Record<string, unknown>;
  queuedAt: string;
  status: 'pendente' | 'conflito' | 'sincronizado';
  conflictMessage?: string;
}

