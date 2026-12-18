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

export function saveLocalBoutiqueState(state: LocalBoutiqueState): void {
  try {
    localStorage.setItem(LOCAL_DB_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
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
  const acc1Id = makeLocalId('acc');
  const acc2Id = makeLocalId('acc');
  const accounts: FinancialAccount[] = [
    ...prev.accounts,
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

  const c1Id = makeLocalId('cli');
  const c2Id = makeLocalId('cli');
  const c3Id = makeLocalId('cli');
  const clients: BoutiqueClient[] = [
    ...prev.clients,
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
      notes: 'Cliente VIP assídua de lançamentos de coleção.',
    },
  ];

  const products: BoutiqueProduct[] = [
    ...prev.products,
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

  const n1Id = makeLocalId('not');
  const n2Id = makeLocalId('not');
  const n3Id = makeLocalId('not');
  const notes: PromissoryNote[] = [
    ...prev.notes,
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

  const installments: Installment[] = [
    ...prev.installments,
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

  const appointments: BoutiqueAppointment[] = [
    ...prev.appointments,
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

  const transactions: FinancialTransaction[] = [
    ...prev.transactions,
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

  const consignments: BoutiqueConsignment[] = [
    ...prev.consignments,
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

  return {
    ...prev,
    accounts,
    clients,
    products,
    sellers,
    notes,
    installments,
    appointments,
    transactions,
    consignments,
  };
}

const SAMPLE_CLIENT_CODES = new Set(['TF-001', 'TF-002', 'TF-003']);
const SAMPLE_CLIENT_NAMES = new Set([
  'Fernanda Albuquerque Costa',
  'Camila Mendes Pereira',
  'Juliana Vasconcelos Lima',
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
  count += state.transactions.filter((t) => SAMPLE_TRANSACTION_DESCRIPTIONS.has(t.description)).length;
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
  const transactions = prev.transactions.filter(
    (t) => !SAMPLE_TRANSACTION_DESCRIPTIONS.has(t.description)
  );
  const sellers = prev.sellers.filter((s) => !SAMPLE_SELLER_NAMES.has(s.name));
  const clientRecords = prev.clientRecords.filter(
    (r) => !sampleClientIds.has(r.clientId) && !SAMPLE_CLIENT_NAMES.has(r.clientName)
  );
  const legalTerms = prev.legalTerms.filter(
    (lt) => !sampleClientIds.has(lt.clientId) && !SAMPLE_CLIENT_NAMES.has(lt.clientName)
  );

  const beforeTotal =
    prev.clients.length +
    prev.products.length +
    prev.accounts.length +
    prev.notes.length +
    prev.installments.length +
    prev.appointments.length +
    prev.consignments.length +
    prev.quotes.length +
    prev.transactions.length +
    prev.sellers.length +
    prev.clientRecords.length +
    prev.legalTerms.length;
  const afterTotal =
    clients.length +
    products.length +
    accounts.length +
    notes.length +
    installments.length +
    appointments.length +
    consignments.length +
    quotes.length +
    transactions.length +
    sellers.length +
    clientRecords.length +
    legalTerms.length;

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
      legalTerms,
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

