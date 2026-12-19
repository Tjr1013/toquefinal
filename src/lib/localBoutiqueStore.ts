import {
  AcquirerReconciliation,
  ApprovalRequest,
  AuditActionType,
  AuditLogEntry,
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueConsignment,
  BoutiqueLegalTerm,
  BoutiqueLookbookItem,
  BoutiqueProduct,
  BoutiqueQuote,
  BoutiqueSeller,
  CashRegisterShift,
  ClientRegistrationRecord,
  FinancialAccount,
  FinancialTransaction,
  GiftCardRecord,
  Installment,
  MAX_BOUTIQUE_SELLERS,
  NotificationAutomationConfig,
  PhysicalCountSession,
  ProductKit,
  PromissoryNote,
  PromoCampaign,
  PurchaseOrder,
  RecurringFinancialEntry,
  SaleReturnExchange,
  SaleTransactionRecord,
  StockMovementEntry,
  StockReservation,
  StoreCreditEntry,
  SupplierRecord,
  UserProfile,
  UserRoleMode,
  WhatsappDispatchLog,
  WishlistItem,
} from '../types/finance';
import { addDaysISO, addMonthsISO, todayISO } from './financeEngine';

const LOCAL_DB_STORAGE_KEY = 'toque_final_local_db_v1';
const NOTIF_AUTOMATION_KEY = 'toque_final_notif_automation_v1';

export interface LocalBoutiqueState {
  profile: UserProfile;
  accounts: FinancialAccount[];
  products: BoutiqueProduct[];
  notes: PromissoryNote[];
  installments: Installment[];
  transactions: FinancialTransaction[];
  clients: BoutiqueClient[];
  clientRecords: ClientRegistrationRecord[];
  appointments: BoutiqueAppointment[];
  whatsappLogs: WhatsappDispatchLog[];
  sellers: BoutiqueSeller[];
  auditLogs: AuditLogEntry[];
  quotes: BoutiqueQuote[];
  legalTerms: BoutiqueLegalTerm[];
  lookbooks: BoutiqueLookbookItem[];
  consignments: BoutiqueConsignment[];
  stockMovements: StockMovementEntry[];
  suppliers: SupplierRecord[];
  purchaseOrders: PurchaseOrder[];
  stockReservations: StockReservation[];
  productKits: ProductKit[];
  physicalCounts: PhysicalCountSession[];
  saleRecords: SaleTransactionRecord[];
  salesReturns: SaleReturnExchange[];
  cashShifts: CashRegisterShift[];
  storeCredits: StoreCreditEntry[];
  giftCards: GiftCardRecord[];
  wishlistItems: WishlistItem[];
  approvalRequests: ApprovalRequest[];
  reconciliations: AcquirerReconciliation[];
  recurringEntries: RecurringFinancialEntry[];
  promoCampaigns: PromoCampaign[];
}

export function makeLocalId(prefix = 'loc'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createDefaultLocalProfile(ownerUid: string, email: string, displayName: string): UserProfile {
  return {
    uid: ownerUid,
    email,
    displayName,
    businessName: 'Toque Final Boutique',
    defaultInterestRate: 2.0,
    alertMinDays: 30,
    alertMaxDays: 45,
    monthlyRevenueGoal: 45000,
    defaultCardFeePercent: 3.5,
    defaultTaxPercent: 6.0,
    defaultCommissionPercent: 5.0,
    defaultDesiredMarginPercent: 35.0,
    storeMonthlyHours: 176,
    storeWhatsappNumber: '',
    themeMode: 'obsidian_rubi_ouro',
    activeRole: 'dono_gestor',
    pinEnabled: false,
    pinCodeHash: '',
    autoBackupReminderDays: 7,
    lastAuditConsultedAt: '',
  };
}

export function normalizeLocalBoutiqueState(
  rawState: Partial<LocalBoutiqueState> | null | undefined,
  ownerUid: string,
  email: string,
  displayName: string
): LocalBoutiqueState {
  const parsed = rawState || {};
  return {
    profile: parsed.profile || createDefaultLocalProfile(ownerUid, email, displayName),
    accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
    products: Array.isArray(parsed.products) ? parsed.products : [],
    notes: Array.isArray(parsed.notes) ? parsed.notes : [],
    installments: Array.isArray(parsed.installments) ? parsed.installments : [],
    transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
    clients: Array.isArray(parsed.clients) ? parsed.clients : [],
    clientRecords: Array.isArray(parsed.clientRecords) ? parsed.clientRecords : [],
    appointments: Array.isArray(parsed.appointments) ? parsed.appointments : [],
    whatsappLogs: Array.isArray(parsed.whatsappLogs) ? parsed.whatsappLogs : [],
    sellers: Array.isArray(parsed.sellers) ? parsed.sellers.slice(0, MAX_BOUTIQUE_SELLERS) : [],
    auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    quotes: Array.isArray(parsed.quotes) ? parsed.quotes : [],
    legalTerms: Array.isArray(parsed.legalTerms) ? parsed.legalTerms : [],
    lookbooks: Array.isArray(parsed.lookbooks) ? parsed.lookbooks : [],
    consignments: Array.isArray(parsed.consignments) ? parsed.consignments : [],
    stockMovements: Array.isArray(parsed.stockMovements) ? parsed.stockMovements : [],
    suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
    purchaseOrders: Array.isArray(parsed.purchaseOrders) ? parsed.purchaseOrders : [],
    stockReservations: Array.isArray(parsed.stockReservations) ? parsed.stockReservations : [],
    productKits: Array.isArray(parsed.productKits) ? parsed.productKits : [],
    physicalCounts: Array.isArray(parsed.physicalCounts) ? parsed.physicalCounts : [],
    saleRecords: Array.isArray(parsed.saleRecords) ? parsed.saleRecords : [],
    salesReturns: Array.isArray(parsed.salesReturns) ? parsed.salesReturns : [],
    cashShifts: Array.isArray(parsed.cashShifts) ? parsed.cashShifts : [],
    storeCredits: Array.isArray(parsed.storeCredits) ? parsed.storeCredits : [],
    giftCards: Array.isArray(parsed.giftCards) ? parsed.giftCards : [],
    wishlistItems: Array.isArray(parsed.wishlistItems) ? parsed.wishlistItems : [],
    approvalRequests: Array.isArray(parsed.approvalRequests) ? parsed.approvalRequests : [],
    reconciliations: Array.isArray(parsed.reconciliations) ? parsed.reconciliations : [],
    recurringEntries: Array.isArray(parsed.recurringEntries) ? parsed.recurringEntries : [],
    promoCampaigns: Array.isArray(parsed.promoCampaigns) ? parsed.promoCampaigns : [],
  };
}

export function loadLocalBoutiqueState(ownerUid: string, email: string, displayName: string): LocalBoutiqueState {
  try {
    const raw = localStorage.getItem(LOCAL_DB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalBoutiqueState>;
      return normalizeLocalBoutiqueState(parsed, ownerUid, email, displayName);
    }
  } catch {
    // Fallback to clean state
  }
  return normalizeLocalBoutiqueState(null, ownerUid, email, displayName);
}

export function saveLocalBoutiqueState(state: LocalBoutiqueState): boolean {
  try {
    localStorage.setItem(LOCAL_DB_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export interface SeedVerificationCounts {
  accounts: number;
  clients: number;
  products: number;
  stockUnits: number;
  notes: number;
  installments: number;
  transactions: number;
  receipts: number;
  saleRecords: number;
  consignments: number;
  quotes: number;
  lookbooks: number;
  legalTerms: number;
  auditLogs: number;
}

export function getSeedVerificationCounts(state: LocalBoutiqueState): SeedVerificationCounts {
  const stockUnits = state.products.reduce((sum, p) => sum + Math.max(0, Number(p.stockQty) || 0), 0);
  const receipts = state.transactions.filter((t) => t.type === 'receita' && t.status === 'pago').length;
  return {
    accounts: state.accounts.length,
    clients: state.clients.length,
    products: state.products.length,
    stockUnits,
    notes: state.notes.length,
    installments: state.installments.length,
    transactions: state.transactions.length,
    receipts,
    saleRecords: state.saleRecords.length,
    consignments: state.consignments.length,
    quotes: state.quotes.length,
    lookbooks: state.lookbooks.length,
    legalTerms: state.legalTerms.length,
    auditLogs: state.auditLogs.length,
  };
}

export function createDefaultNotificationAutomation(businessName: string): NotificationAutomationConfig {
  return {
    autoDebtWhatsappEnabled: true,
    autoDebtEmailEnabled: true,
    autoPreDueDays: 3,
    autoConsignmentReminderEnabled: true,
    autoNewsWhatsappEnabled: true,
    autoNewsEmailEnabled: true,
    debtTemplate:
      `Olá {{cliente}}, aqui é da ${businessName}. Identificamos uma parcela em aberto ({{parcela}}) no valor de {{valor}} com vencimento em {{vencimento}}. Deseja receber o PIX para quitação ou reagendar seu atendimento?`,
    preDueTemplate:
      `Olá {{cliente}}! Lembrete gentil da ${businessName}: sua parcela ({{parcela}}) no valor de {{valor}} vence em {{vencimento}}. Conte com nossa equipe para qualquer dúvida.`,
    consignmentTemplate:
      `Olá {{cliente}}, aqui é da ${businessName}. Seu consignado ({{codigo}}) com {{pecas}} peça(s) tem retorno previsto para {{prazo}}. Já escolheu suas peças favoritas ou prefere agendar a devolução?`,
    newsSubject: `Novidades Exclusivas & Nova Coleção · ${businessName}`,
    newsTemplate:
      `Olá {{cliente}}! Acabaram de chegar novidades exclusivas Colcci, Reserva e Atelier na ${businessName} selecionadas no seu estilo ({{estilo}}). Venha conferir antes que esgotem!`,
    updatedAt: new Date().toISOString(),
  };
}

export function loadNotificationAutomationConfig(businessName: string): NotificationAutomationConfig {
  try {
    const raw = localStorage.getItem(NOTIF_AUTOMATION_KEY);
    if (raw) {
      return {
        ...createDefaultNotificationAutomation(businessName),
        ...(JSON.parse(raw) as Partial<NotificationAutomationConfig>),
      };
    }
  } catch {
    // Fallback
  }
  return createDefaultNotificationAutomation(businessName);
}

export function saveNotificationAutomationConfig(config: NotificationAutomationConfig): void {
  try {
    localStorage.setItem(NOTIF_AUTOMATION_KEY, JSON.stringify(config));
  } catch {
    // Ignore
  }
}

export function buildLocalAuditEntry(
  ownerId: string,
  input: {
    actorName: string;
    actorEmail?: string;
    actorRole: UserRoleMode;
    action: string;
    actionType?: AuditActionType;
    entity: string;
    entityId?: string;
    targetLabel?: string;
    summary: string;
    details?: string;
    status?: 'sucesso' | 'alerta' | 'bloqueado';
    occurredAt?: string;
  }
): AuditLogEntry {
  return {
    id: makeLocalId('aud'),
    ownerId,
    actorUid: ownerId,
    actorName: input.actorName,
    actorEmail: input.actorEmail,
    actorRole: input.actorRole,
    action: input.action,
    actionType: input.actionType,
    entity: input.entity,
    entityId: input.entityId || '',
    targetLabel: input.targetLabel,
    summary: input.summary,
    details: input.details,
    status: input.status || 'sucesso',
    occurredAt: input.occurredAt || new Date().toISOString(),
  };
}

export function buildLocalSeedState(
  prev: LocalBoutiqueState,
  ownerId: string
): LocalBoutiqueState {
  const today = todayISO();
  const existingAcc1 = prev.accounts.find((a) => a.name === 'Conta Corrente Toque Final');
  const existingAcc2 = prev.accounts.find((a) => a.name === 'Caixa Loja Boutique');
  const acc1Id = existingAcc1?.id || makeLocalId('acc');
  const acc2Id = existingAcc2?.id || makeLocalId('acc');
  const seedAccounts: FinancialAccount[] = [
    {
      id: acc1Id,
      ownerId,
      name: 'Conta Corrente Toque Final',
      type: 'corrente',
      institution: 'Banco Itaú Empresas',
      initialBalance: 18400,
    },
    {
      id: acc2Id,
      ownerId,
      name: 'Caixa Loja Boutique',
      type: 'caixa',
      institution: 'PDV Loja Física',
      initialBalance: 3250,
    },
  ];
  const existingAccountNames = new Set(prev.accounts.map((a) => a.name));
  const accounts: FinancialAccount[] = [
    ...prev.accounts,
    ...seedAccounts.filter((a) => !existingAccountNames.has(a.name)),
  ];

  const existingC1 = prev.clients.find((c) => c.recordCode === 'TF-001');
  const existingC2 = prev.clients.find((c) => c.recordCode === 'TF-002');
  const existingC3 = prev.clients.find((c) => c.recordCode === 'TF-003');
  const c1Id = existingC1?.id || makeLocalId('cli');
  const c2Id = existingC2?.id || makeLocalId('cli');
  const c3Id = existingC3?.id || makeLocalId('cli');
  const existingClientCodes = new Set(prev.clients.map((c) => c.recordCode));
  const seedClients: BoutiqueClient[] = [
    {
      id: c1Id,
      ownerId,
      recordCode: 'TF-001',
      name: 'Fernanda Albuquerque Costa',
      cpfCnpj: '312.445.890-12',
      whatsapp: '(11) 98451-2209',
      email: 'fernanda.costa@email.com',
      birthDate: '1991-05-14',
      address: 'Alameda Lorena, 880 - Jardins',
      preferredSize: 'M / 38',
      preferredStyle: 'Alfaiataria Clássica & Tons Neutros',
      measurements: 'Busto 90cm · Cintura 70cm · Quadril 98cm',
      fitPreference: 'classico_reto',
      creditLimit: 3500,
      status: 'inadimplente',
      vipTier: 'prata',
      vipDiscountPercent: 5,
      loyaltyPoints: 420,
      lgpdOptInWhatsapp: true,
      lgpdOptInEmail: true,
      lgpdConsentDate: addDaysISO(today, -90),
      notes: 'Prefere vestidos midi em linho e blazers estruturados.',
    },
    {
      id: c2Id,
      ownerId,
      recordCode: 'TF-002',
      name: 'Camila Mendes Pereira',
      cpfCnpj: '490.112.334-55',
      whatsapp: '(11) 97110-8834',
      email: 'camila.mendes@email.com',
      birthDate: '1988-11-22',
      address: 'Rua Augusta, 2140 - Cerqueira César',
      preferredSize: 'P / 36',
      preferredStyle: 'Festa, Seda & Moda Executiva',
      measurements: 'Busto 86cm · Cintura 66cm · Quadril 94cm',
      fitPreference: 'justo_slim',
      creditLimit: 2500,
      status: 'inadimplente',
      vipTier: 'padrao',
      vipDiscountPercent: 0,
      loyaltyPoints: 180,
      lgpdOptInWhatsapp: true,
      lgpdOptInEmail: false,
      lgpdConsentDate: addDaysISO(today, -120),
      notes: 'Possui parcela de crediário em atraso (42 dias).',
    },
    {
      id: c3Id,
      ownerId,
      recordCode: 'TF-003',
      name: 'Juliana Vasconcelos Lima',
      cpfCnpj: '221.908.111-04',
      whatsapp: '(11) 99801-3342',
      email: 'juliana.lima@email.com',
      birthDate: '1994-03-08',
      address: 'Rua Haddock Lobo, 1120',
      preferredSize: 'G / 42',
      preferredStyle: 'Resort Chic & Jeans Premium',
      measurements: 'Busto 98cm · Cintura 78cm · Quadril 106cm',
      fitPreference: 'classico_reto',
      creditLimit: 5000,
      status: 'vip',
      vipTier: 'ouro',
      vipDiscountPercent: 10,
      loyaltyPoints: 1240,
      lgpdOptInWhatsapp: true,
      lgpdOptInEmail: true,
      lgpdConsentDate: addDaysISO(today, -60),
      notes: 'Cliente VIP assídua de lançamentos de coleção.',
    },
    {
      id: makeLocalId('cli'),
      ownerId,
      recordCode: 'TF-004',
      name: 'Helena Duarte Monteiro',
      cpfCnpj: '612.845.320-19',
      whatsapp: '(11) 98840-5512',
      email: 'helena.monteiro@email.com',
      birthDate: '1985-09-17',
      address: 'Rua Oscar Freire, 1455 - Jardins',
      preferredSize: 'M / 40',
      preferredStyle: 'Noite, Alta Costura & Seda',
      measurements: 'Busto 92cm · Cintura 72cm · Quadril 100cm',
      fitPreference: 'sob_medida',
      creditLimit: 8500,
      status: 'vip',
      vipTier: 'diamante',
      vipDiscountPercent: 15,
      loyaltyPoints: 2680,
      lgpdOptInWhatsapp: true,
      lgpdOptInEmail: true,
      lgpdConsentDate: addDaysISO(today, -45),
      notes: 'Cliente Diamante com preferência por looks exclusivos e malinha VIP.',
    },
  ];
  const clients: BoutiqueClient[] = [
    ...prev.clients,
    ...seedClients.filter((c) => !existingClientCodes.has(c.recordCode)),
  ];

  const existingProductSkus = new Set(prev.products.map((p) => p.sku));
  const seedProducts: BoutiqueProduct[] = [
    {
      id: makeLocalId('prd'),
      ownerId,
      sku: 'CLC-VES-01',
      barcode: '7898600100011',
      name: 'Vestido Midi Linho Rubi',
      brand: 'Colcci',
      collection: 'Alto Verão & Festas',
      season: 'Primavera / Verão',
      category: 'Vestidos',
      size: 'M',
      color: 'Vermelho Rubi',
      supplier: 'Colcci Oficial',
      costPrice: 240,
      salePrice: 589,
      stockQty: 6,
      minStockQty: 2,
    },
    {
      id: makeLocalId('prd'),
      ownerId,
      sku: 'RSV-BLZ-02',
      barcode: '7898600100028',
      name: 'Blazer Alfaiataria Obsidian Gold',
      brand: 'Reserva',
      collection: 'Executiva Gold',
      season: 'Outono / Inverno',
      category: 'Alfaiataria',
      size: '38',
      color: 'Preto Ônix',
      supplier: 'Reserva Boutique',
      costPrice: 310,
      salePrice: 749,
      stockQty: 4,
      minStockQty: 2,
    },
    {
      id: makeLocalId('prd'),
      ownerId,
      sku: 'TFB-CAM-03',
      barcode: '7898600100035',
      name: 'Camisa Seda Pura Champagne',
      brand: 'Toque Final',
      collection: 'Atelier Privé',
      season: 'Atemporal',
      category: 'Blusas & Camisas',
      size: 'G',
      color: 'Dourado Champagne',
      supplier: 'Atelier Toque Final',
      costPrice: 165,
      salePrice: 419,
      stockQty: 1,
      minStockQty: 3,
    },
    {
      id: makeLocalId('prd'),
      ownerId,
      sku: 'TF-ALF-05',
      barcode: '7898600100042',
      name: 'Calça Alfaiataria Cintura Alta Ônix',
      brand: 'Toque Final',
      collection: 'Executiva Gold',
      season: 'Atemporal',
      category: 'Alfaiataria',
      size: '38',
      color: 'Preto Ônix',
      supplier: 'Atelier Toque Final',
      costPrice: 185,
      salePrice: 469,
      stockQty: 5,
      minStockQty: 2,
    },
  ];
  const products: BoutiqueProduct[] = [
    ...prev.products,
    ...seedProducts.filter((p) => !existingProductSkus.has(p.sku)),
  ];

  const sellers: BoutiqueSeller[] = prev.sellers.length > 0
    ? prev.sellers
    : [
        {
          id: makeLocalId('sel'),
          ownerId,
          name: 'Amanda Ribeiro',
          role: 'vendedora',
          commissionPercent: 6,
          monthlyGoal: 22000,
          roomAssigned: 'Balcão Principal',
          whatsapp: '(11) 98210-4401',
          active: true,
        },
        {
          id: makeLocalId('sel'),
          ownerId,
          name: 'Beatriz Nogueira',
          role: 'gerente',
          commissionPercent: 7.5,
          monthlyGoal: 28000,
          roomAssigned: 'Balcão Principal',
          whatsapp: '(11) 98210-9910',
          active: true,
        },
      ];

  const existingN1 = prev.notes.find(
    (n) => n.clientName === 'Fernanda Albuquerque Costa' && n.totalAmount === 1360
  );
  const existingN2 = prev.notes.find(
    (n) => n.clientName === 'Camila Mendes Pereira' && n.totalAmount === 980
  );
  const existingN3 = prev.notes.find(
    (n) => n.clientName === 'Juliana Vasconcelos Lima' && n.totalAmount === 1450
  );
  const n1Id = existingN1?.id || makeLocalId('not');
  const n2Id = existingN2?.id || makeLocalId('not');
  const n3Id = existingN3?.id || makeLocalId('not');
  const seedNotes: PromissoryNote[] = [
    {
      id: n1Id,
      ownerId,
      clientName: 'Fernanda Albuquerque Costa',
      clientDocument: '312.445.890-12',
      clientPhone: '(11) 98451-2209',
      openingDate: addDaysISO(today, -65),
      firstDueDate: addDaysISO(today, -35),
      totalAmount: 1360,
      installmentsCount: 2,
      interestRateMonthly: 2,
      accountId: acc1Id,
      sellerName: 'Amanda Ribeiro',
      roomLabel: 'Balcão Principal',
      status: 'ativa',
      source: 'manual',
      notes: 'Vestido Midi Rubi + Blazer Alfaiataria',
    },
    {
      id: n2Id,
      ownerId,
      clientName: 'Camila Mendes Pereira',
      clientDocument: '490.112.334-55',
      clientPhone: '(11) 97110-8834',
      openingDate: addDaysISO(today, -72),
      firstDueDate: addDaysISO(today, -42),
      totalAmount: 980,
      installmentsCount: 2,
      interestRateMonthly: 2,
      accountId: acc1Id,
      sellerName: 'Amanda Ribeiro',
      roomLabel: 'Balcão Principal',
      status: 'ativa',
      source: 'manual',
      notes: 'Moda Festa Reserva/Colcci',
    },
    {
      id: n3Id,
      ownerId,
      clientName: 'Juliana Vasconcelos Lima',
      clientDocument: '221.908.111-04',
      clientPhone: '(11) 99801-3342',
      openingDate: addDaysISO(today, -15),
      firstDueDate: addDaysISO(today, 15),
      totalAmount: 1450,
      installmentsCount: 3,
      interestRateMonthly: 2,
      accountId: acc1Id,
      sellerName: 'Beatriz Nogueira',
      roomLabel: 'Balcão Principal',
      status: 'ativa',
      source: 'manual',
      notes: 'Coleção Alto Inverno VIP',
    },
  ];
  const existingNoteIds = new Set(prev.notes.map((n) => n.id));
  const notes: PromissoryNote[] = [
    ...prev.notes,
    ...seedNotes.filter((n) => !existingNoteIds.has(n.id)),
  ];

  const seedInstallments: Installment[] = [
    {
      id: makeLocalId('ins'),
      ownerId,
      noteId: n1Id,
      clientName: 'Fernanda Albuquerque Costa',
      openingDate: addDaysISO(today, -65),
      installmentNumber: 1,
      totalInstallments: 2,
      amount: 680,
      paidAmount: 0,
      dueDate: addDaysISO(today, -35),
      paidDate: '',
      status: 'pendente',
      notes: '',
    },
    {
      id: makeLocalId('ins'),
      ownerId,
      noteId: n1Id,
      clientName: 'Fernanda Albuquerque Costa',
      openingDate: addDaysISO(today, -65),
      installmentNumber: 2,
      totalInstallments: 2,
      amount: 680,
      paidAmount: 0,
      dueDate: addDaysISO(today, 15),
      paidDate: '',
      status: 'pendente',
      notes: '',
    },
    {
      id: makeLocalId('ins'),
      ownerId,
      noteId: n2Id,
      clientName: 'Camila Mendes Pereira',
      openingDate: addDaysISO(today, -72),
      installmentNumber: 1,
      totalInstallments: 2,
      amount: 490,
      paidAmount: 0,
      dueDate: addDaysISO(today, -42),
      paidDate: '',
      status: 'pendente',
      notes: '',
    },
    {
      id: makeLocalId('ins'),
      ownerId,
      noteId: n2Id,
      clientName: 'Camila Mendes Pereira',
      openingDate: addDaysISO(today, -72),
      installmentNumber: 2,
      totalInstallments: 2,
      amount: 490,
      paidAmount: 0,
      dueDate: addDaysISO(today, 10),
      paidDate: '',
      status: 'pendente',
      notes: '',
    },
    {
      id: makeLocalId('ins'),
      ownerId,
      noteId: n3Id,
      clientName: 'Juliana Vasconcelos Lima',
      openingDate: addDaysISO(today, -15),
      installmentNumber: 1,
      totalInstallments: 3,
      amount: 483.33,
      paidAmount: 483.33,
      dueDate: addDaysISO(today, -2),
      paidDate: addDaysISO(today, -2),
      status: 'pago',
      notes: 'Entrada quitada no balcão',
    },
    {
      id: makeLocalId('ins'),
      ownerId,
      noteId: n3Id,
      clientName: 'Juliana Vasconcelos Lima',
      openingDate: addDaysISO(today, -15),
      installmentNumber: 2,
      totalInstallments: 3,
      amount: 483.33,
      paidAmount: 0,
      dueDate: addMonthsISO(today, 1),
      paidDate: '',
      status: 'pendente',
      notes: '',
    },
    {
      id: makeLocalId('ins'),
      ownerId,
      noteId: n3Id,
      clientName: 'Juliana Vasconcelos Lima',
      openingDate: addDaysISO(today, -15),
      installmentNumber: 3,
      totalInstallments: 3,
      amount: 483.34,
      paidAmount: 0,
      dueDate: addMonthsISO(today, 2),
      paidDate: '',
      status: 'pendente',
      notes: '',
    },
  ];
  const existingInstKeys = new Set(prev.installments.map((i) => `${i.noteId}::${i.installmentNumber}`));
  const installments: Installment[] = [
    ...prev.installments,
    ...seedInstallments.filter((i) => !existingInstKeys.has(`${i.noteId}::${i.installmentNumber}`)),
  ];

  const seedAppointments: BoutiqueAppointment[] = [
    {
      id: makeLocalId('apt'),
      ownerId,
      clientId: c1Id,
      clientName: 'Fernanda Albuquerque Costa',
      clientWhatsapp: '(11) 98451-2209',
      sellerName: 'Amanda Ribeiro',
      roomLabel: 'Atendimento Boutique',
      serviceType: 'Acerto Crediário & Consultoria',
      date: addDaysISO(today, 1),
      startTime: '14:30',
      durationMinutes: 45,
      status: 'agendado',
      estimatedValue: 680,
      whatsappNotifiedAt: '',
      notes: 'Cliente sinalizou interesse em quitar parcela 1 na visita.',
    },
    {
      id: makeLocalId('apt'),
      ownerId,
      clientId: c3Id,
      clientName: 'Juliana Vasconcelos Lima',
      clientWhatsapp: '(11) 99801-3342',
      sellerName: 'Beatriz Nogueira',
      roomLabel: 'Consultoria Privativa',
      serviceType: 'Consultoria de Estilo Privativa',
      date: today,
      startTime: '16:00',
      durationMinutes: 60,
      status: 'confirmado',
      estimatedValue: 1450,
      whatsappNotifiedAt: today,
      notes: 'Separar peças tamanho G em preto e vermelho rubi.',
    },
  ];
  const existingAptKeys = new Set(prev.appointments.map((a) => `${a.clientName}::${a.serviceType}`));
  const appointments: BoutiqueAppointment[] = [
    ...prev.appointments,
    ...seedAppointments.filter((a) => !existingAptKeys.has(`${a.clientName}::${a.serviceType}`)),
  ];

  const seedTransactions: FinancialTransaction[] = [
    {
      id: makeLocalId('trx'),
      ownerId,
      type: 'receita',
      costType: 'variavel',
      category: 'Venda à Vista Boutique',
      description: 'Venda Balcão — Conjunto Alfaiataria',
      counterparty: 'Juliana Vasconcelos Lima',
      sellerName: 'Beatriz Nogueira',
      accountId: acc1Id,
      noteId: '',
      installmentId: '',
      amount: 1420,
      dueDate: addDaysISO(today, -3),
      paidDate: addDaysISO(today, -3),
      status: 'pago',
    },
    {
      id: makeLocalId('trx'),
      ownerId,
      type: 'despesa',
      costType: 'fixo',
      category: 'Aluguel & Condomínio Loja',
      description: 'Aluguel Boutique Jardins',
      counterparty: 'Administradora Predial',
      sellerName: '',
      accountId: acc1Id,
      noteId: '',
      installmentId: '',
      amount: 4200,
      dueDate: addDaysISO(today, -5),
      paidDate: addDaysISO(today, -5),
      status: 'pago',
    },
    {
      id: makeLocalId('trx'),
      ownerId,
      type: 'receita',
      costType: 'variavel',
      category: 'Venda à Vista Boutique',
      description: 'Vendas Balcão — Mesmo Mês Ano Anterior',
      counterparty: 'Clientes Balcão Boutique',
      sellerName: 'Amanda Ribeiro',
      accountId: acc1Id,
      noteId: '',
      installmentId: '',
      amount: 1840,
      dueDate: addDaysISO(today, -365),
      paidDate: addDaysISO(today, -365),
      status: 'pago',
    },
    {
      id: makeLocalId('trx'),
      ownerId,
      type: 'receita',
      costType: 'variavel',
      category: 'Venda Cartão Boutique',
      description: 'Coleção Alto Verão — Ano Anterior',
      counterparty: 'Operadora Cartão',
      sellerName: 'Beatriz Nogueira',
      accountId: acc1Id,
      noteId: '',
      installmentId: '',
      amount: 11200,
      dueDate: addDaysISO(today, -395),
      paidDate: addDaysISO(today, -395),
      status: 'pago',
    },
    {
      id: makeLocalId('trx'),
      ownerId,
      type: 'despesa',
      costType: 'fixo',
      category: 'Aluguel & Condomínio Loja',
      description: 'Aluguel Boutique Jardins (Ano Anterior)',
      counterparty: 'Administradora Predial',
      sellerName: '',
      accountId: acc1Id,
      noteId: '',
      installmentId: '',
      amount: 3900,
      dueDate: addDaysISO(today, -370),
      paidDate: addDaysISO(today, -370),
      status: 'pago',
    },
    {
      id: makeLocalId('trx'),
      ownerId,
      type: 'receita',
      costType: 'variavel',
      category: 'Venda Cartão Boutique',
      description: 'Faturamento Cartão Coleção Inverno — Ano Anterior',
      counterparty: 'Operadora Cartão',
      sellerName: 'Amanda Ribeiro',
      accountId: acc1Id,
      noteId: '',
      installmentId: '',
      amount: 9850,
      dueDate: addDaysISO(today, -335),
      paidDate: addDaysISO(today, -335),
      status: 'pago',
    },
  ];
  const existingBaseTxDesc = new Set(prev.transactions.map((t) => t.description));
  const transactions: FinancialTransaction[] = [
    ...prev.transactions,
    ...seedTransactions.filter((t) => !existingBaseTxDesc.has(t.description)),
  ];

  const seedConsignments: BoutiqueConsignment[] = [
    {
      id: makeLocalId('con'),
      ownerId,
      consignmentCode: 'CON-2026-001',
      clientId: c3Id,
      clientName: 'Juliana Vasconcelos Lima',
      clientWhatsapp: '(11) 99801-3342',
      clientEmail: 'juliana.lima@email.com',
      sellerName: 'Beatriz Nogueira',
      itemsSummary: '2x Vestido Midi Linho Rubi (G) · 1x Blazer Alfaiataria Obsidian Gold (42)',
      totalItemsCount: 3,
      returnedItemsCount: 0,
      convertedItemsCount: 0,
      totalValue: 1927,
      convertedValue: 0,
      withdrawnDate: addDaysISO(today, -2),
      returnDueDate: addDaysISO(today, 3),
      status: 'em_aberto',
      notes: 'Cliente levou seleção para prova em evento de sábado.',
    },
    {
      id: makeLocalId('con'),
      ownerId,
      consignmentCode: 'CON-2026-002',
      clientId: c1Id,
      clientName: 'Fernanda Albuquerque Costa',
      clientWhatsapp: '(11) 98451-2209',
      clientEmail: 'fernanda.costa@email.com',
      sellerName: 'Amanda Ribeiro',
      itemsSummary: '1x Camisa Seda Pura Champagne (M) · 1x Calça Alfaiataria Preta (38)',
      totalItemsCount: 2,
      returnedItemsCount: 0,
      convertedItemsCount: 0,
      totalValue: 940,
      convertedValue: 0,
      withdrawnDate: addDaysISO(today, -8),
      returnDueDate: addDaysISO(today, -2),
      status: 'atrasado',
      notes: 'Prazo de retorno vencido há 2 dias — enviar lembrete automático.',
    },
  ];
  const existingConsignmentCodes = new Set(prev.consignments.map((c) => c.consignmentCode));
  const consignments: BoutiqueConsignment[] = [
    ...prev.consignments,
    ...seedConsignments.filter((c) => !existingConsignmentCodes.has(c.consignmentCode)),
  ];

  const sampleSaleDates = [
    today,
    addDaysISO(today, -1),
    addDaysISO(today, -2),
    addDaysISO(today, -4),
    addDaysISO(today, -6),
    addDaysISO(today, -9),
    addDaysISO(today, -12),
  ];
  const sampleSales = [
    {
      id: makeLocalId('vnd'),
      ownerId,
      saleCode: 'VND-SEED-001',
      saleDate: sampleSaleDates[0],
      createdAt: `${sampleSaleDates[0]}T14:25:00.000Z`,
      clientId: c3Id,
      clientName: 'Juliana Vasconcelos Lima',
      clientDocument: '908.334.112-77',
      clientPhone: '(11) 99801-3342',
      sellerName: 'Beatriz Nogueira',
      paymentMethod: 'pix' as const,
      accountId: acc1Id,
      items: [
        {
          productId: products[products.length - 3]?.id || 'prd-seed-1',
          sku: 'CLC-VES-01',
          name: 'Vestido Midi Linho Rubi',
          brand: 'Colcci',
          size: 'M',
          color: 'Vermelho Rubi',
          quantity: 1,
          unitPrice: 589,
          unitCost: 240,
        },
        {
          productId: products[products.length - 1]?.id || 'prd-seed-3',
          sku: 'TFB-CAM-03',
          name: 'Camisa Seda Pura Champagne',
          brand: 'Toque Final',
          size: 'G',
          color: 'Dourado Champagne',
          quantity: 1,
          unitPrice: 419,
          unitCost: 165,
        },
      ],
      subtotalBRL: 1008,
      discountBRL: 100.8,
      storeCreditUsedBRL: 0,
      giftCardUsedBRL: 0,
      finalTotalBRL: 907.2,
      estimatedCostBRL: 405,
      estimatedFeesAndCommissionBRL: 99.79,
      estimatedNetProfitBRL: 402.41,
      status: 'concluida' as const,
      notes: 'Desconto VIP Ouro 10% aplicado automaticamente · PIX confirmado',
    },
    {
      id: makeLocalId('vnd'),
      ownerId,
      saleCode: 'VND-SEED-002',
      saleDate: sampleSaleDates[1],
      createdAt: `${sampleSaleDates[1]}T16:40:00.000Z`,
      clientId: c1Id,
      clientName: 'Fernanda Albuquerque Costa',
      clientDocument: '312.640.889-12',
      clientPhone: '(11) 98451-2209',
      sellerName: 'Amanda Ribeiro',
      paymentMethod: 'cartao' as const,
      accountId: acc1Id,
      items: [
        {
          productId: products[products.length - 2]?.id || 'prd-seed-2',
          sku: 'RSV-BLZ-02',
          name: 'Blazer Alfaiataria Obsidian Gold',
          brand: 'Reserva',
          size: '38',
          color: 'Preto Ônix',
          quantity: 1,
          unitPrice: 749,
          unitCost: 310,
        },
      ],
      subtotalBRL: 749,
      discountBRL: 37.45,
      storeCreditUsedBRL: 0,
      giftCardUsedBRL: 0,
      finalTotalBRL: 711.55,
      estimatedCostBRL: 310,
      estimatedFeesAndCommissionBRL: 103.17,
      estimatedNetProfitBRL: 298.38,
      status: 'concluida' as const,
      notes: 'Desconto VIP Prata 5% · NSU 882419',
    },
    {
      id: makeLocalId('vnd'),
      ownerId,
      saleCode: 'VND-SEED-003',
      saleDate: sampleSaleDates[2],
      createdAt: `${sampleSaleDates[2]}T11:15:00.000Z`,
      clientId: c2Id,
      clientName: 'Camila Mendes Pereira',
      clientDocument: '458.912.304-55',
      clientPhone: '(11) 97220-8814',
      sellerName: 'Amanda Ribeiro',
      paymentMethod: 'promissoria' as const,
      accountId: acc1Id,
      noteId: n2Id,
      items: [
        {
          productId: products[products.length - 3]?.id || 'prd-seed-1',
          sku: 'CLC-VES-01',
          name: 'Vestido Midi Linho Rubi',
          brand: 'Colcci',
          size: 'M',
          color: 'Vermelho Rubi',
          quantity: 1,
          unitPrice: 589,
          unitCost: 240,
        },
        {
          productId: products[products.length - 1]?.id || 'prd-seed-3',
          sku: 'TFB-CAM-03',
          name: 'Camisa Seda Pura Champagne',
          brand: 'Toque Final',
          size: 'G',
          color: 'Dourado Champagne',
          quantity: 1,
          unitPrice: 391,
          unitCost: 165,
        },
      ],
      subtotalBRL: 980,
      discountBRL: 0,
      storeCreditUsedBRL: 0,
      giftCardUsedBRL: 0,
      finalTotalBRL: 980,
      estimatedCostBRL: 405,
      estimatedFeesAndCommissionBRL: 107.8,
      estimatedNetProfitBRL: 467.2,
      status: 'concluida' as const,
      notes: 'Crediário 2x sem juros · Vinculado à promissória modelo',
    },
    {
      id: makeLocalId('vnd'),
      ownerId,
      saleCode: 'VND-SEED-004',
      saleDate: sampleSaleDates[3],
      createdAt: `${sampleSaleDates[3]}T17:10:00.000Z`,
      clientId: c3Id,
      clientName: 'Juliana Vasconcelos Lima',
      clientDocument: '908.334.112-77',
      clientPhone: '(11) 99801-3342',
      sellerName: 'Beatriz Nogueira',
      paymentMethod: 'avista' as const,
      accountId: acc2Id,
      items: [
        {
          productId: products[products.length - 2]?.id || 'prd-seed-2',
          sku: 'RSV-BLZ-02',
          name: 'Blazer Alfaiataria Obsidian Gold',
          brand: 'Reserva',
          size: '38',
          color: 'Preto Ônix',
          quantity: 1,
          unitPrice: 749,
          unitCost: 310,
        },
      ],
      subtotalBRL: 749,
      discountBRL: 74.9,
      storeCreditUsedBRL: 0,
      giftCardUsedBRL: 0,
      finalTotalBRL: 674.1,
      estimatedCostBRL: 310,
      estimatedFeesAndCommissionBRL: 74.15,
      estimatedNetProfitBRL: 289.95,
      status: 'concluida' as const,
      notes: 'Pagamento em espécie no balcão',
    },
    {
      id: makeLocalId('vnd'),
      ownerId,
      saleCode: 'VND-SEED-005',
      saleDate: sampleSaleDates[4],
      createdAt: `${sampleSaleDates[4]}T13:50:00.000Z`,
      clientId: c1Id,
      clientName: 'Fernanda Albuquerque Costa',
      clientDocument: '312.640.889-12',
      clientPhone: '(11) 98451-2209',
      sellerName: 'Amanda Ribeiro',
      paymentMethod: 'cartao_debito' as const,
      accountId: acc1Id,
      items: [
        {
          productId: products[products.length - 3]?.id || 'prd-seed-1',
          sku: 'CLC-VES-01',
          name: 'Vestido Midi Linho Rubi',
          brand: 'Colcci',
          size: 'M',
          color: 'Vermelho Rubi',
          quantity: 1,
          unitPrice: 589,
          unitCost: 240,
        },
      ],
      subtotalBRL: 589,
      discountBRL: 0,
      storeCreditUsedBRL: 0,
      giftCardUsedBRL: 0,
      finalTotalBRL: 589,
      estimatedCostBRL: 240,
      estimatedFeesAndCommissionBRL: 73.04,
      estimatedNetProfitBRL: 275.96,
      status: 'concluida' as const,
      notes: 'Débito aprovado na loja',
    },
    {
      id: makeLocalId('vnd'),
      ownerId,
      saleCode: 'VND-SEED-006',
      saleDate: sampleSaleDates[5],
      createdAt: `${sampleSaleDates[5]}T15:05:00.000Z`,
      clientId: c3Id,
      clientName: 'Juliana Vasconcelos Lima',
      clientDocument: '908.334.112-77',
      clientPhone: '(11) 99801-3342',
      sellerName: 'Beatriz Nogueira',
      paymentMethod: 'pix' as const,
      accountId: acc1Id,
      items: [
        {
          productId: products[products.length - 3]?.id || 'prd-seed-1',
          sku: 'CLC-VES-01',
          name: 'Vestido Midi Linho Rubi',
          brand: 'Colcci',
          size: 'M',
          color: 'Vermelho Rubi',
          quantity: 2,
          unitPrice: 589,
          unitCost: 240,
        },
      ],
      subtotalBRL: 1178,
      discountBRL: 117.8,
      storeCreditUsedBRL: 0,
      giftCardUsedBRL: 0,
      finalTotalBRL: 1060.2,
      estimatedCostBRL: 480,
      estimatedFeesAndCommissionBRL: 116.62,
      estimatedNetProfitBRL: 463.58,
      status: 'concluida' as const,
      notes: 'Desconto VIP Ouro 10% · Compra dupla',
    },
    {
      id: makeLocalId('vnd'),
      ownerId,
      saleCode: 'VND-SEED-007',
      saleDate: sampleSaleDates[6],
      createdAt: `${sampleSaleDates[6]}T18:20:00.000Z`,
      clientId: c2Id,
      clientName: 'Camila Mendes Pereira',
      clientDocument: '458.912.304-55',
      clientPhone: '(11) 97220-8814',
      sellerName: 'Amanda Ribeiro',
      paymentMethod: 'pix' as const,
      accountId: acc1Id,
      items: [
        {
          productId: products[products.length - 1]?.id || 'prd-seed-3',
          sku: 'TFB-CAM-03',
          name: 'Camisa Seda Pura Champagne',
          brand: 'Toque Final',
          size: 'G',
          color: 'Dourado Champagne',
          quantity: 1,
          unitPrice: 419,
          unitCost: 165,
        },
      ],
      subtotalBRL: 419,
      discountBRL: 0,
      storeCreditUsedBRL: 0,
      giftCardUsedBRL: 0,
      finalTotalBRL: 419,
      estimatedCostBRL: 165,
      estimatedFeesAndCommissionBRL: 46.09,
      estimatedNetProfitBRL: 207.91,
      status: 'concluida' as const,
      notes: 'Venda direta vitrine',
    },
  ];
  const existingSaleCodes = new Set(prev.saleRecords.map((s) => s.saleCode));
  const saleRecords = [
    ...sampleSales.filter((s) => !existingSaleCodes.has(s.saleCode)),
    ...prev.saleRecords,
  ];

  const todaySeedTx: FinancialTransaction[] = transactions.some((t) =>
    t.description.includes('VND-SEED-001')
  )
    ? transactions
    : [
        {
          id: makeLocalId('trx'),
          ownerId,
          type: 'receita',
          costType: 'variavel',
          category: 'Venda Pix Boutique',
          description: 'Venda VND-SEED-001: Vestido Midi Linho Rubi + Camisa Seda Pura Champagne',
          counterparty: 'Juliana Vasconcelos Lima',
          sellerName: 'Beatriz Nogueira',
          accountId: acc1Id,
          noteId: '',
          installmentId: '',
          amount: 907.2,
          dueDate: today,
          paidDate: today,
          status: 'pago',
        },
        ...transactions,
      ];

  // Seed monthly transactions & sales across earlier months of the current year for Jan-Dez & seller margin charts
  const currentYear = Number(today.slice(0, 4));
  const currentMonthNum = Number(today.slice(5, 7));
  const monthlySeedTx: FinancialTransaction[] = [];
  const monthlySeedSales: SaleTransactionRecord[] = [];
  const existingTxDescriptions = new Set(todaySeedTx.map((t) => t.description));
  const existingSeedSaleCodes = new Set(saleRecords.map((s) => s.saleCode));

  for (let m = 1; m <= currentMonthNum; m += 1) {
    const mm = String(m).padStart(2, '0');
    const dayStr = m === currentMonthNum ? today.slice(8, 10) : '15';
    const dStr = `${currentYear}-${mm}-${dayStr}`;
    const descRevA = `[MODELO] Fechamento Vendas ${mm}/${currentYear} — Beatriz`;
    const descRevB = `[MODELO] Fechamento Vendas ${mm}/${currentYear} — Amanda`;
    const descExp = `[MODELO] Custos Operacionais Loja ${mm}/${currentYear}`;
    const saleCodeA = `VND-SEED-M${mm}A`;
    const saleCodeB = `VND-SEED-M${mm}B`;

    const grossA = 3400 + m * 220;
    const costA = Math.round(grossA * 0.42);
    const feesA = Number((grossA * 0.115).toFixed(2));
    const netA = Number((grossA - costA - feesA).toFixed(2));

    const grossB = 2600 + m * 160;
    const costB = Math.round(grossB * 0.44);
    const feesB = Number((grossB * 0.105).toFixed(2));
    const netB = Number((grossB - costB - feesB).toFixed(2));

    if (!existingSeedSaleCodes.has(saleCodeA)) {
      monthlySeedSales.push({
        id: makeLocalId('vnd'),
        ownerId,
        saleCode: saleCodeA,
        saleDate: dStr,
        createdAt: `${dStr}T15:00:00.000Z`,
        clientId: c3Id,
        clientName: 'Juliana Vasconcelos Lima',
        clientDocument: '221.908.111-04',
        clientPhone: '(11) 99801-3342',
        sellerName: 'Beatriz Nogueira',
        paymentMethod: m % 2 === 0 ? 'pix' : 'cartao',
        accountId: acc1Id,
        items: [
          {
            productId: products[products.length - 4]?.id || 'prd-seed-1',
            sku: 'CLC-VES-01',
            name: 'Vestido Midi Linho Rubi',
            brand: 'Colcci',
            size: 'M',
            color: 'Vermelho Rubi',
            quantity: 2,
            unitPrice: 589,
            unitCost: 240,
          },
        ],
        subtotalBRL: grossA,
        discountBRL: Number((grossA * 0.05).toFixed(2)),
        storeCreditUsedBRL: 0,
        giftCardUsedBRL: 0,
        finalTotalBRL: Number((grossA * 0.95).toFixed(2)),
        estimatedCostBRL: costA,
        estimatedFeesAndCommissionBRL: feesA,
        estimatedNetProfitBRL: netA,
        status: 'concluida',
        notes: `Venda mensal modelo (${mm}/${currentYear})`,
      });
    }

    if (!existingSeedSaleCodes.has(saleCodeB)) {
      monthlySeedSales.push({
        id: makeLocalId('vnd'),
        ownerId,
        saleCode: saleCodeB,
        saleDate: dStr,
        createdAt: `${dStr}T17:20:00.000Z`,
        clientId: c1Id,
        clientName: 'Fernanda Albuquerque Costa',
        clientDocument: '312.445.890-12',
        clientPhone: '(11) 98451-2209',
        sellerName: 'Amanda Ribeiro',
        paymentMethod: m % 3 === 0 ? 'avista' : 'cartao_debito',
        accountId: acc1Id,
        items: [
          {
            productId: products[products.length - 3]?.id || 'prd-seed-2',
            sku: 'RSV-BLZ-02',
            name: 'Blazer Alfaiataria Obsidian Gold',
            brand: 'Reserva',
            size: '38',
            color: 'Preto Ônix',
            quantity: 1,
            unitPrice: 749,
            unitCost: 310,
          },
        ],
        subtotalBRL: grossB,
        discountBRL: 0,
        storeCreditUsedBRL: 0,
        giftCardUsedBRL: 0,
        finalTotalBRL: grossB,
        estimatedCostBRL: costB,
        estimatedFeesAndCommissionBRL: feesB,
        estimatedNetProfitBRL: netB,
        status: 'concluida',
        notes: `Venda mensal modelo (${mm}/${currentYear})`,
      });
    }

    if (m < currentMonthNum && !existingTxDescriptions.has(descRevA)) {
      monthlySeedTx.push(
        {
          id: makeLocalId('trx'),
          ownerId,
          type: 'receita',
          costType: 'variavel',
          category: 'Venda Cartão Boutique',
          description: descRevA,
          counterparty: 'Clientes VIP Boutique',
          sellerName: 'Beatriz Nogueira',
          accountId: acc1Id,
          noteId: '',
          installmentId: '',
          amount: Number((grossA * 0.95).toFixed(2)),
          dueDate: dStr,
          paidDate: dStr,
          status: 'pago',
        },
        {
          id: makeLocalId('trx'),
          ownerId,
          type: 'receita',
          costType: 'variavel',
          category: 'Venda à Vista Boutique',
          description: descRevB,
          counterparty: 'Clientes Balcão Boutique',
          sellerName: 'Amanda Ribeiro',
          accountId: acc1Id,
          noteId: '',
          installmentId: '',
          amount: grossB,
          dueDate: dStr,
          paidDate: dStr,
          status: 'pago',
        },
        {
          id: makeLocalId('trx'),
          ownerId,
          type: 'despesa',
          costType: 'fixo',
          category: 'Aluguel & Condomínio Loja',
          description: descExp,
          counterparty: 'Fornecedores & Estrutura',
          sellerName: '',
          accountId: acc1Id,
          noteId: '',
          installmentId: '',
          amount: 2150 + (m % 3) * 180,
          dueDate: dStr,
          paidDate: dStr,
          status: 'pago',
        }
      );
    }
  }

  const seedQuotes: BoutiqueQuote[] = [
    {
      id: makeLocalId('orc'),
      ownerId,
      quoteCode: 'ORC-101',
      clientId: c3Id,
      clientName: 'Juliana Vasconcelos Lima',
      clientWhatsapp: '(11) 99801-3342',
      sellerName: 'Beatriz Nogueira',
      roomLabel: 'Consultoria Privativa',
      collectionName: 'Alto Verão & Festas',
      isCondicional: true,
      itemsSummary: '1x Vestido Midi Linho Rubi (M) · 1x Camisa Seda Pura Champagne (G)',
      itemsCount: 2,
      subtotalAmount: 1008,
      discountAmount: 100.8,
      totalAmount: 907.2,
      paymentPlan: 'promissoria',
      installmentsCount: 3,
      validUntil: addDaysISO(today, 7),
      status: 'enviado',
      notes: 'Condicional VIP com 10% de desconto fidelidade.',
      createdDate: addDaysISO(today, -1),
    },
    {
      id: makeLocalId('orc'),
      ownerId,
      quoteCode: 'ORC-102',
      clientId: c1Id,
      clientName: 'Fernanda Albuquerque Costa',
      clientWhatsapp: '(11) 98451-2209',
      sellerName: 'Amanda Ribeiro',
      roomLabel: 'Balcão Principal',
      collectionName: 'Executiva Gold',
      isCondicional: false,
      itemsSummary: '1x Blazer Alfaiataria Obsidian Gold (38) · 1x Calça Alfaiataria Ônix (38)',
      itemsCount: 2,
      subtotalAmount: 1218,
      discountAmount: 60.9,
      totalAmount: 1157.1,
      paymentPlan: 'cartao',
      installmentsCount: 4,
      validUntil: addDaysISO(today, 5),
      status: 'rascunho',
      notes: 'Aguardando confirmação da cliente para envio ao caixa.',
      createdDate: today,
    },
  ];
  const existingQuoteCodes = new Set(prev.quotes.map((q) => q.quoteCode));
  const quotes = [
    ...seedQuotes.filter((q) => !existingQuoteCodes.has(q.quoteCode)),
    ...prev.quotes,
  ];

  const svgLook1 = `data:image/svg+xml;utf8,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 460"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1a0b0e"/><stop offset="55%" stop-color="#7f1d1d"/><stop offset="100%" stop-color="#09090b"/></linearGradient></defs><rect width="360" height="460" fill="url(#g)"/><rect x="22" y="22" width="316" height="416" rx="18" fill="none" stroke="#f59e0b" stroke-opacity="0.55" stroke-width="2"/><text x="180" y="190" fill="#fbbf24" font-family="serif" font-size="22" text-anchor="middle" letter-spacing="3">TOQUE FINAL</text><text x="180" y="232" fill="#f4f4f5" font-family="sans-serif" font-size="16" text-anchor="middle">Look Gala Rubi &amp; Ouro</text><text x="180" y="264" fill="#d4d4d8" font-family="sans-serif" font-size="12" text-anchor="middle">Vestido Midi Linho · Colcci</text><text x="180" y="388" fill="#fbbf24" font-family="monospace" font-size="11" text-anchor="middle">COLEÇÃO ALTO VERÃO</text></svg>'
  )}`;
  const svgLook2 = `data:image/svg+xml;utf8,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 460"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#09090b"/><stop offset="60%" stop-color="#27272a"/><stop offset="100%" stop-color="#78350f"/></linearGradient></defs><rect width="360" height="460" fill="url(#g)"/><rect x="22" y="22" width="316" height="416" rx="18" fill="none" stroke="#fbbf24" stroke-opacity="0.55" stroke-width="2"/><text x="180" y="190" fill="#fbbf24" font-family="serif" font-size="22" text-anchor="middle" letter-spacing="3">ATELIER PRIVÉ</text><text x="180" y="232" fill="#f4f4f5" font-family="sans-serif" font-size="16" text-anchor="middle">Alfaiataria Obsidian Gold</text><text x="180" y="264" fill="#d4d4d8" font-family="sans-serif" font-size="12" text-anchor="middle">Blazer + Calça Cintura Alta</text><text x="180" y="388" fill="#fbbf24" font-family="monospace" font-size="11" text-anchor="middle">EXECUTIVA GOLD</text></svg>'
  )}`;
  const seedLookbooks: BoutiqueLookbookItem[] = [
    {
      id: makeLocalId('lkb'),
      ownerId,
      clientId: c3Id,
      clientName: 'Juliana Vasconcelos Lima',
      collectionName: 'Alto Verão & Festas',
      stage: 'aprovado_final',
      title: '[MODELO] Look Gala Rubi & Ouro',
      size: 'G',
      estimatedValue: 1008,
      sellerName: 'Beatriz Nogueira',
      date: addDaysISO(today, -3),
      imageDataUrl: svgLook1,
      notes: 'Look aprovado para evento noturno — inclui acessório dourado.',
    },
    {
      id: makeLocalId('lkb'),
      ownerId,
      clientId: c1Id,
      clientName: 'Fernanda Albuquerque Costa',
      collectionName: 'Executiva Gold',
      stage: 'prova_vip',
      title: '[MODELO] Alfaiataria Obsidian Gold',
      size: '38',
      estimatedValue: 1218,
      sellerName: 'Amanda Ribeiro',
      date: today,
      imageDataUrl: svgLook2,
      notes: 'Agendado para ajuste de barra e prova final na boutique.',
    },
  ];
  const existingLookTitles = new Set(prev.lookbooks.map((l) => l.title));
  const lookbooks = [
    ...seedLookbooks.filter((l) => !existingLookTitles.has(l.title)),
    ...prev.lookbooks,
  ];

  const seedLegalTerms: BoutiqueLegalTerm[] = [
    {
      id: makeLocalId('trm'),
      ownerId,
      clientId: c3Id,
      clientName: 'Juliana Vasconcelos Lima',
      clientDocument: '221.908.111-04',
      termType: 'termo_direito_imagem',
      title: 'Termo de Direito de Imagem (LGPD)',
      relatedRef: 'IMG-CLI-v1.0-LGPD-2026',
      amountDeclared: 0,
      signedByClient: true,
      signatureDataUrl: '',
      signedDate: addDaysISO(today, -12),
      witnessSellerName: 'Beatriz Nogueira',
      integrityHash: 'a94f3c8e21b7d05f4c12e9a87b34c5612f809d34e5a1b2c3d4e5f60718293a4b',
      notes: 'Titular: Cliente · Versão v1.0-LGPD-2026 · Autorização para lookbook e redes sociais da boutique.',
    },
    {
      id: makeLocalId('trm'),
      ownerId,
      clientId: 'seller-amanda',
      clientName: 'Amanda Ribeiro',
      clientDocument: '388.210.445-09',
      termType: 'termo_direito_imagem',
      title: 'Termo de Direito de Imagem (LGPD)',
      relatedRef: 'IMG-VEN-v1.0-LGPD-2026',
      amountDeclared: 0,
      signedByClient: true,
      signatureDataUrl: '',
      signedDate: addDaysISO(today, -20),
      witnessSellerName: 'Beatriz Nogueira',
      integrityHash: 'b71e4d9f12c8a06e5d23f0b98c45d6723a910e45f6b2c3d4e5f60718293a5c6d',
      notes: 'Titular: Vendedora · Versão v1.0-LGPD-2026 · Autorização institucional de imagem para campanhas.',
    },
    {
      id: makeLocalId('trm'),
      ownerId,
      clientId: c1Id,
      clientName: 'Fernanda Albuquerque Costa',
      clientDocument: '312.445.890-12',
      termType: 'autorizacao_lgpd_whatsapp',
      title: 'Autorização LGPD & Mensagens VIP',
      relatedRef: 'LGPD-WA-2026-001',
      amountDeclared: 0,
      signedByClient: true,
      signatureDataUrl: '',
      signedDate: addDaysISO(today, -30),
      witnessSellerName: 'Amanda Ribeiro',
      integrityHash: 'c82a5e0d34f1b97c6e34a1c09d56e7834b021f56a7c3d4e5f60718293a6d7e8f',
      notes: 'Aceite registrado para alertas de vencimento e novidades VIP.',
    },
  ];
  const existingTermRefs = new Set(prev.legalTerms.map((t) => t.relatedRef));
  const legalTerms = [
    ...seedLegalTerms.filter((t) => !existingTermRefs.has(t.relatedRef)),
    ...prev.legalTerms,
  ];

  const seedStockMovements: StockMovementEntry[] = [
    {
      id: makeLocalId('kdx'),
      ownerId,
      productId: products[products.length - 4]?.id || 'prd-seed-1',
      sku: 'CLC-VES-01',
      productName: 'Vestido Midi Linho Rubi',
      size: 'M',
      color: 'Vermelho Rubi',
      movementType: 'compra',
      quantityDelta: 8,
      balanceBefore: 0,
      balanceAfter: 8,
      unitCostBRL: 240,
      operatorName: 'Beatriz Nogueira',
      operatorEmail: 'beatriz@toquefinal.local',
      reason: 'Entrada inicial nota fiscal fornecedor Colcci',
      relatedRef: 'NF-SEED-101',
      occurredAt: `${addDaysISO(today, -15)}T10:00:00.000Z`,
    },
    {
      id: makeLocalId('kdx'),
      ownerId,
      productId: products[products.length - 4]?.id || 'prd-seed-1',
      sku: 'CLC-VES-01',
      productName: 'Vestido Midi Linho Rubi',
      size: 'M',
      color: 'Vermelho Rubi',
      movementType: 'venda',
      quantityDelta: -2,
      balanceBefore: 8,
      balanceAfter: 6,
      unitCostBRL: 240,
      operatorName: 'Amanda Ribeiro',
      operatorEmail: 'amanda@toquefinal.local',
      reason: 'Baixa automática por vendas da coleção',
      relatedRef: 'VND-SEED-001',
      occurredAt: `${today}T14:25:00.000Z`,
    },
    {
      id: makeLocalId('kdx'),
      ownerId,
      productId: products[products.length - 3]?.id || 'prd-seed-2',
      sku: 'RSV-BLZ-02',
      productName: 'Blazer Alfaiataria Obsidian Gold',
      size: '38',
      color: 'Preto Ônix',
      movementType: 'compra',
      quantityDelta: 5,
      balanceBefore: 0,
      balanceAfter: 5,
      unitCostBRL: 310,
      operatorName: 'Beatriz Nogueira',
      operatorEmail: 'beatriz@toquefinal.local',
      reason: 'Reposição Executiva Gold',
      relatedRef: 'NF-SEED-102',
      occurredAt: `${addDaysISO(today, -10)}T11:30:00.000Z`,
    },
  ];
  const existingKdxRefs = new Set(prev.stockMovements.map((k) => k.relatedRef || ''));
  const stockMovements = [
    ...seedStockMovements.filter((k) => !existingKdxRefs.has(k.relatedRef || '')),
    ...prev.stockMovements,
  ];

  const seedSuppliers: SupplierRecord[] = [
    {
      id: makeLocalId('sup'),
      ownerId,
      name: 'Colcci Oficial Distribuidora',
      cnpj: '83.488.882/0001-23',
      contactName: 'Mariana Souza',
      whatsapp: '(47) 99120-3400',
      email: 'atacado@colcci-exemplo.com',
      leadTimeDays: 7,
      qualityScore: 5,
      paymentTerms: '30/60/90 dias',
      brandsSupplied: 'Colcci',
      notes: 'Fornecedor modelo de alto giro verão e festa.',
      createdAt: `${addDaysISO(today, -60)}T12:00:00.000Z`,
    },
    {
      id: makeLocalId('sup'),
      ownerId,
      name: 'Atelier Toque Final Tecidos',
      cnpj: '14.229.018/0001-65',
      contactName: 'Renata Campos',
      whatsapp: '(11) 98400-1122',
      email: 'producao@atelier-exemplo.com',
      leadTimeDays: 10,
      qualityScore: 5,
      paymentTerms: 'Entrada + 30 dias',
      brandsSupplied: 'Toque Final, Reserva',
      notes: 'Produção exclusiva de peças de seda e alfaiataria.',
      createdAt: `${addDaysISO(today, -45)}T12:00:00.000Z`,
    },
  ];
  const existingSupplierNames = new Set(prev.suppliers.map((s) => s.name));
  const suppliers = [
    ...seedSuppliers.filter((s) => !existingSupplierNames.has(s.name)),
    ...prev.suppliers,
  ];

  const seedKits: ProductKit[] = [
    {
      id: makeLocalId('kit'),
      ownerId,
      kitSku: 'KIT-VIP-01',
      name: 'Combo Executiva Gold (Blazer + Calça)',
      items: [
        {
          productId: products[products.length - 3]?.id || 'prd-seed-2',
          sku: 'RSV-BLZ-02',
          productName: 'Blazer Alfaiataria Obsidian Gold',
          quantity: 1,
        },
        {
          productId: products[products.length - 1]?.id || 'prd-seed-4',
          sku: 'TF-ALF-05',
          productName: 'Calça Alfaiataria Cintura Alta Ônix',
          quantity: 1,
        },
      ],
      regularPriceTotal: 1218,
      kitSalePrice: 1090,
      active: true,
      createdAt: `${today}T12:00:00.000Z`,
    },
  ];
  const existingKitSkus = new Set(prev.productKits.map((k) => k.kitSku));
  const productKits = [
    ...seedKits.filter((k) => !existingKitSkus.has(k.kitSku)),
    ...prev.productKits,
  ];

  const seedCampaigns: PromoCampaign[] = [
    {
      id: makeLocalId('cmp'),
      ownerId,
      name: 'Semana VIP Alto Verão',
      brandFilter: 'Colcci',
      categoryFilter: 'Vestidos',
      discountPercent: 10,
      minPieces: 2,
      validFrom: addDaysISO(today, -5),
      validUntil: addDaysISO(today, 25),
      active: true,
    },
  ];
  const existingCampaignNames = new Set(prev.promoCampaigns.map((c) => c.name));
  const promoCampaigns = [
    ...seedCampaigns.filter((c) => !existingCampaignNames.has(c.name)),
    ...prev.promoCampaigns,
  ];

  return {
    ...prev,
    accounts,
    clients,
    products,
    sellers,
    notes,
    installments,
    appointments,
    transactions: [...monthlySeedTx, ...todaySeedTx],
    consignments,
    saleRecords: [...monthlySeedSales, ...saleRecords],
    quotes,
    lookbooks,
    legalTerms,
    stockMovements,
    suppliers,
    productKits,
    promoCampaigns,
  };
}

const SAMPLE_CLIENT_CODES = new Set(['TF-001', 'TF-002', 'TF-003', 'TF-004']);
const SAMPLE_CLIENT_NAMES = new Set([
  'Fernanda Albuquerque Costa',
  'Camila Mendes Pereira',
  'Juliana Vasconcelos Lima',
  'Helena Duarte Monteiro',
]);
const SAMPLE_PRODUCT_SKUS = new Set([
  'CLC-VES-01',
  'CLC-JNS-02',
  'RSV-BLZ-02',
  'TFB-CAM-03',
  'RSV-CAM-03',
  'RSV-CAL-04',
  'TF-ALF-05',
  'TF-ACE-06',
]);
const SAMPLE_ACCOUNT_NAMES = new Set(['Conta Corrente Toque Final', 'Caixa Loja Boutique']);
const SAMPLE_CONSIGNMENT_CODES = new Set(['CON-2026-001', 'CON-2026-002']);
const SAMPLE_QUOTE_CODES = new Set(['ORC-101', 'ORC-102']);
const SAMPLE_LEGAL_REFS = new Set([
  'IMG-CLI-v1.0-LGPD-2026',
  'IMG-VEN-v1.0-LGPD-2026',
  'LGPD-WA-2026-001',
]);
const SAMPLE_SUPPLIER_NAMES = new Set([
  'Colcci Oficial Distribuidora',
  'Atelier Toque Final Tecidos',
]);
const SAMPLE_KIT_SKUS = new Set(['KIT-VIP-01']);
const SAMPLE_CAMPAIGN_NAMES = new Set(['Semana VIP Alto Verão']);
const SAMPLE_KARDEX_REFS = new Set(['NF-SEED-101', 'NF-SEED-102', 'VND-SEED-001']);
const SAMPLE_TRANSACTION_DESCRIPTIONS = new Set([
  'Venda Balcão — Conjunto Alfaiataria',
  'Aluguel Boutique Jardins',
  'Vendas Balcão — Mesmo Mês Ano Anterior',
  'Coleção Alto Verão — Ano Anterior',
  'Aluguel Boutique Jardins (Ano Anterior)',
  'Faturamento Cartão Coleção Inverno — Ano Anterior',
  'Aluguel mensal ponto comercial Toque Final Boutique',
  'Salário fixo + comissão vendedoras da loja',
  'Reposição Coleção Outono + Sacolas Personalizadas',
  'Vendas diretas vitrine (PIX e Débito)',
  'Faturamento Cartão de Crédito Boutique (mês anterior)',
  'Aluguel loja física (mês anterior)',
  'Vendas Balcão — Mesmo Dia do Ano Anterior',
  'Faturamento Cartão Boutique — Ano Anterior (-13M)',
  'Aluguel loja física — Ano Anterior',
]);
const SAMPLE_SELLER_NAMES = new Set(['Amanda Ribeiro', 'Beatriz Nogueira', 'Carla Mendes']);

export function countSampleModelRecords(state: LocalBoutiqueState): number {
  let count = 0;
  count += state.clients.filter(
    (c) => SAMPLE_CLIENT_CODES.has(c.recordCode) || SAMPLE_CLIENT_NAMES.has(c.name)
  ).length;
  count += state.products.filter((p) => SAMPLE_PRODUCT_SKUS.has(p.sku)).length;
  count += state.accounts.filter((a) => SAMPLE_ACCOUNT_NAMES.has(a.name)).length;
  count += state.notes.filter((n) => SAMPLE_CLIENT_NAMES.has(n.clientName)).length;
  count += state.installments.filter((i) => SAMPLE_CLIENT_NAMES.has(i.clientName)).length;
  count += state.appointments.filter((a) => SAMPLE_CLIENT_NAMES.has(a.clientName)).length;
  count += state.consignments.filter((c) => SAMPLE_CONSIGNMENT_CODES.has(c.consignmentCode)).length;
  count += state.quotes.filter((q) => SAMPLE_QUOTE_CODES.has(q.quoteCode)).length;
  count += state.lookbooks.filter((l) => l.title.startsWith('[MODELO]')).length;
  count += state.legalTerms.filter((t) => SAMPLE_LEGAL_REFS.has(t.relatedRef)).length;
  count += state.stockMovements.filter((k) => SAMPLE_KARDEX_REFS.has(k.relatedRef || '')).length;
  count += state.suppliers.filter((s) => SAMPLE_SUPPLIER_NAMES.has(s.name)).length;
  count += state.productKits.filter((k) => SAMPLE_KIT_SKUS.has(k.kitSku)).length;
  count += state.promoCampaigns.filter((c) => SAMPLE_CAMPAIGN_NAMES.has(c.name)).length;
  count += state.transactions.filter(
    (t) =>
      SAMPLE_TRANSACTION_DESCRIPTIONS.has(t.description) ||
      t.description.includes('VND-SEED-') ||
      t.description.startsWith('[MODELO]')
  ).length;
  count += state.saleRecords.filter((s) => s.saleCode.startsWith('VND-SEED-')).length;
  count += state.sellers.filter((s) => SAMPLE_SELLER_NAMES.has(s.name)).length;
  return count;
}

export function clearSampleModelState(prev: LocalBoutiqueState): {
  nextState: LocalBoutiqueState;
  removedCount: number;
} {
  const sampleNoteIds = new Set(
    prev.notes.filter((n) => SAMPLE_CLIENT_NAMES.has(n.clientName)).map((n) => n.id)
  );
  const sampleClientIds = new Set(
    prev.clients
      .filter((c) => SAMPLE_CLIENT_CODES.has(c.recordCode) || SAMPLE_CLIENT_NAMES.has(c.name))
      .map((c) => c.id)
  );

  const clients = prev.clients.filter((c) => !sampleClientIds.has(c.id));
  const products = prev.products.filter((p) => !SAMPLE_PRODUCT_SKUS.has(p.sku));
  const accounts = prev.accounts.filter((a) => !SAMPLE_ACCOUNT_NAMES.has(a.name));
  const notes = prev.notes.filter((n) => !sampleNoteIds.has(n.id));
  const installments = prev.installments.filter(
    (i) => !sampleNoteIds.has(i.noteId) && !SAMPLE_CLIENT_NAMES.has(i.clientName)
  );
  const appointments = prev.appointments.filter(
    (a) => !sampleClientIds.has(a.clientId) && !SAMPLE_CLIENT_NAMES.has(a.clientName)
  );
  const consignments = prev.consignments.filter(
    (c) => !SAMPLE_CONSIGNMENT_CODES.has(c.consignmentCode) && !sampleClientIds.has(c.clientId)
  );
  const quotes = prev.quotes.filter(
    (q) => !SAMPLE_QUOTE_CODES.has(q.quoteCode) && !sampleClientIds.has(q.clientId)
  );
  const lookbooks = prev.lookbooks.filter(
    (l) => !l.title.startsWith('[MODELO]') && !sampleClientIds.has(l.clientId)
  );
  const transactions = prev.transactions.filter(
    (t) =>
      !SAMPLE_TRANSACTION_DESCRIPTIONS.has(t.description) &&
      !t.description.includes('VND-SEED-') &&
      !t.description.startsWith('[MODELO]')
  );
  const sellers = prev.sellers.filter((s) => !SAMPLE_SELLER_NAMES.has(s.name));
  const clientRecords = prev.clientRecords.filter(
    (r) => !sampleClientIds.has(r.clientId) && !SAMPLE_CLIENT_NAMES.has(r.clientName)
  );
  const legalTerms = prev.legalTerms.filter(
    (lt) =>
      !SAMPLE_LEGAL_REFS.has(lt.relatedRef) &&
      !sampleClientIds.has(lt.clientId) &&
      !SAMPLE_CLIENT_NAMES.has(lt.clientName)
  );
  const stockMovements = prev.stockMovements.filter(
    (k) => !SAMPLE_KARDEX_REFS.has(k.relatedRef || '')
  );
  const suppliers = prev.suppliers.filter((s) => !SAMPLE_SUPPLIER_NAMES.has(s.name));
  const productKits = prev.productKits.filter((k) => !SAMPLE_KIT_SKUS.has(k.kitSku));
  const promoCampaigns = prev.promoCampaigns.filter((c) => !SAMPLE_CAMPAIGN_NAMES.has(c.name));

  const saleRecords = prev.saleRecords.filter((s) => !s.saleCode.startsWith('VND-SEED-'));
  const beforeTotal =
    prev.clients.length +
    prev.products.length +
    prev.accounts.length +
    prev.notes.length +
    prev.installments.length +
    prev.appointments.length +
    prev.consignments.length +
    prev.quotes.length +
    prev.lookbooks.length +
    prev.transactions.length +
    prev.sellers.length +
    prev.clientRecords.length +
    prev.legalTerms.length +
    prev.stockMovements.length +
    prev.suppliers.length +
    prev.productKits.length +
    prev.promoCampaigns.length +
    prev.saleRecords.length;
  const afterTotal =
    clients.length +
    products.length +
    accounts.length +
    notes.length +
    installments.length +
    appointments.length +
    consignments.length +
    quotes.length +
    lookbooks.length +
    transactions.length +
    sellers.length +
    clientRecords.length +
    legalTerms.length +
    stockMovements.length +
    suppliers.length +
    productKits.length +
    promoCampaigns.length +
    saleRecords.length;

  return {
    nextState: {
      ...prev,
      accounts,
      clients,
      clientRecords,
      products,
      sellers,
      notes,
      installments,
      appointments,
      transactions,
      consignments,
      quotes,
      lookbooks,
      legalTerms,
      stockMovements,
      suppliers,
      productKits,
      promoCampaigns,
      saleRecords,
    },
    removedCount: Math.max(0, beforeTotal - afterTotal),
  };
}

export function buildCleanBlankBoutiqueState(prev: LocalBoutiqueState): LocalBoutiqueState {
  return {
    ...normalizeLocalBoutiqueState(
      null,
      prev.profile.uid,
      prev.profile.email,
      prev.profile.displayName
    ),
    profile: prev.profile,
    auditLogs: prev.auditLogs,
  };
}

