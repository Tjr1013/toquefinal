import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Award,
  BarChart3,
  BellRing,
  Boxes,
  Calculator,
  CalendarRange,
  Camera,
  CheckCircle2,
  ClipboardList,
  Cloud,
  Clock3,
  DollarSign,
  Download,
  FileSignature,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Keyboard,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  PackageCheck,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './lib/firebase';
import {
  addMonthsISO,
  buildAgingChart,
  buildEfficiencyTips,
  buildMonthlyCashFlowChart,
  computeAccountBalances,
  computeBoutiqueInventoryMetrics,
  computeClientSummaries,
  computeDelinquencyRiskSummary,
  computeFinancialMetrics,
  computeInstallments,
  computeMonthlyHealthSeries,
  computeSellerPerformance,
  computeStockControlRows,
  computeThreeMonthCashFlowProjection,
  formatCurrencyBRL,
  todayISO,
} from './lib/financeEngine';
import { computeAllClientScores } from './lib/clientScoreEngine';
import { resolveStructuralSettings } from './lib/structuralFinance';
import { BoutiqueSecurityDiagnostic, runBoutiqueSecurityDiagnostic } from './lib/auditEngine';
import {
  computeProductAvailableStock,
  createPhysicalCountSession,
  createStockMovementEntry,
  expireStaleReservations,
  getAdjustedStockQuantity,
  recalculateWeightedAverageCost,
  validateStockAdjustment,
} from './lib/inventoryEngine';
import {
  BoutiqueSaleInput,
  calculateReturnExchangeTotals,
  prepareBoutiqueSale,
} from './lib/salesEngine';
import {
  enqueueOfflineAction,
  loadOfflineQueue,
  saveOfflineQueue,
} from './lib/offlineQueue';
import {
  BackupRestoreReport,
  getLastRollbackSnapshotMeta,
  loadRollbackSnapshotState,
  saveRollbackSnapshot,
} from './lib/backupVault';
import {
  InactivityLockMinutes,
  loadInactivityLockMinutes,
  saveInactivityLockMinutes,
  startInactivityLock,
} from './lib/inactivityLock';
import {
  createSellerAccessPayload,
  loadLocalSellerAccessAccounts,
  saveLocalSellerAccessAccounts,
} from './lib/authRegistry';
import {
  buildCleanBlankBoutiqueState,
  buildLocalAuditEntry,
  buildLocalSeedState,
  clearSampleModelState,
  createDefaultLocalProfile,
  getSeedVerificationCounts,
  loadLocalBoutiqueState,
  LocalBoutiqueState,
  makeLocalId,
  normalizeLocalBoutiqueState,
  saveLocalBoutiqueState,
} from './lib/localBoutiqueStore';
import {
  clearLocalAttendanceSample,
  seedLocalAttendanceSample,
} from './lib/localAttendanceStore';
import {
  createWorkspaceStaff,
  deleteWorkspaceStaff,
  fetchCurrentWorkspaceUser,
  fetchWorkspaceSessions,
  fetchWorkspaceStaff,
  fetchWorkspaceState,
  logoutWorkspaceAccount,
  revokeWorkspaceSession,
  saveWorkspaceStateRemote,
  updateWorkspaceStaff,
  verifyWorkspaceMasterPin,
  WorkspacePublicSession,
} from './lib/workspaceAuthClient';
import {
  clearSamplePortfolio,
  createAccount,
  createAppointment,
  createClient,
  createClientRecord,
  createConsignment,
  createLegalTerm,
  createLookbookItem,
  createProduct,
  createPromissoryNoteWithInstallments,
  createQuote,
  createSeller,
  createSellerAccessAccount,
  createTransaction,
  adjustProductStock,
  deleteAccount,
  deleteClientCascade,
  deleteClientRecord,
  deleteConsignment,
  deleteLegalTerm,
  deleteLookbookItem,
  deleteProduct,
  deletePromissoryNoteCascade,
  deleteQuote,
  deleteSeller,
  deleteSellerAccessAccount,
  deleteTransaction,
  ensureUserProfile,
  importAppointmentsBatch,
  importClientsBatch,
  importNotesBatch,
  importProductsBatch,
  importSellersBatch,
  importTransactionsBatch,
  logWhatsappDispatch,
  queryAuditLogsByDateRange,
  recordAuditLog,
  recordBoutiqueSale,
  resolveCloudOperatorAccess,
  resolveEmployeeClockAccess,
  recordInstallmentPayment,
  revertInstallmentPayment,
  seedSamplePortfolio,
  toggleTransactionPaid,
  updateClient,
  updateClientMeasurements,
  updateConsignment,
  updateLookbookStage,
  updateProduct,
  updateQuoteStatus,
  updateSeller,
  updateSellerAccessStatus,
  updateUserSettings,
} from './lib/firestoreService';
import {
  ALL_SELLERS_FILTER,
  evaluateAuditReviewStatus,
  filterAppointmentsByGlobalScope,
  filterInstallmentsByGlobalScope,
  filterNotesByGlobalScope,
  filterTransactionsByGlobalScope,
  getRoleCapabilities,
  getRoleDisplayLabel,
  isTabAllowedForRole,
  MAX_BOUTIQUE_SELLERS,
  normalizeFilterKey,
  resolveUniqueSellersList,
} from './lib/rbac';
import {
  AcquirerReconciliation,
  ActiveTab,
  ApprovalRequest,
  AuditActionType,
  AuditLogEntry,
  AuthorizedSellerAccount,
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueConsignment,
  BoutiqueLegalTerm,
  BoutiqueLookbookItem,
  BoutiqueProduct,
  BoutiqueQuote,
  BoutiqueSeller,
  CashRegisterShift,
  ClientMeasurementEntry,
  ClientRegistrationRecord,
  FinancialAccount,
  FinancialTransaction,
  FitPreference,
  GiftCardRecord,
  Installment,
  InstallmentComputed,
  InstallmentStatus,
  OfflineQueuedAction,
  OperatorSession,
  PhysicalCountSession,
  ProductKit,
  PromissoryNote,
  PromoCampaign,
  PurchaseOrder,
  PurchaseOrderLine,
  RecurringFinancialEntry,
  ReturnedSaleItem,
  SaleReturnExchange,
  SaleTransactionRecord,
  SellerAccessStatus,
  StockMovementEntry,
  StockMovementType,
  StockReservation,
  StoreCreditEntry,
  SupplierRecord,
  ThemeVariant,
  UserProfile,
  UserRoleMode,
  WhatsappDispatchLog,
  WishlistItem,
} from './types/finance';
import { EmployeeClockAccess } from './types/attendance';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate, WorkspaceAuthSuccessPayload } from './components/AuthGate';
import { OverviewDashboard } from './components/OverviewDashboard';
import { AnnualReportsView } from './components/AnnualReportsView';
import { SellersAndRoomsView } from './components/SellersAndRoomsView';
import { StockControlView } from './components/StockControlView';
import { AdminGovernanceView } from './components/AdminGovernanceView';
import { ClientsView } from './components/ClientsView';
import { CatalogSalesView } from './components/CatalogSalesView';
import { PromissoryNotesView } from './components/PromissoryNotesView';
import { AlertsView } from './components/AlertsView';
import { AccountsControlView } from './components/AccountsControlView';
import { WhatsappHubView } from './components/WhatsappHubView';
import { ExcelImportView } from './components/ExcelImportView';
import { ReportsView } from './components/ReportsView';
import { GlobalSearchBar } from './components/GlobalSearchBar';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { TopBarFilters } from './components/TopBarFilters';
import { PinLockOverlay } from './components/PinLockOverlay';
import { BoutiqueSettingsModal } from './components/BoutiqueSettingsModal';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';
import { UnifiedClientDossierModal } from './components/UnifiedClientDossierModal';
import { QuotesView } from './components/QuotesView';
import { LegalTermsView } from './components/LegalTermsView';
import { LookbookMediaView } from './components/LookbookMediaView';
import { AuditReviewReminderAlert } from './components/AuditReviewReminderAlert';
import { ConsignmentView } from './components/ConsignmentView';
import { PricingView } from './components/PricingView';
import { EmployeeTimeClock } from './components/EmployeeTimeClock';
import { AttendanceWorkspaceView } from './components/AttendanceWorkspaceView';
import { AiBoutiqueCopilotDrawer } from './components/AiBoutiqueCopilotDrawer';
import { BackupsMemoryHubView } from './components/BackupsMemoryHubView';
import { QuickSaleModal } from './components/QuickSaleModal';
import { QuickReceiptModal, QuickReceiptPayload } from './components/QuickReceiptModal';
import { SalesReceiptsView } from './components/SalesReceiptsView';
import { StructuralSettingsView } from './components/StructuralSettingsView';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const TAB_LABELS: Record<ActiveTab, string> = {
  overview: 'Visão Geral & Indicadores',
  sales_receipts: 'Vendas & Recebimentos',
  annual: 'Relatórios Anuais (12 Meses)',
  sellers: 'Vendedoras & Metas (Máx. 5)',
  attendance: 'Ponto & Banco de Horas',
  catalog: 'Catálogo, PDV & Código de Barras',
  stock: 'Controle de Estoque & Reposição',
  clients: 'Registro Geral & Ficha de Clientes',
  appointments: 'Atendimentos & Agenda VIP',
  lookbook: 'Lookbook VIP & Mídia',
  quotes: 'Orçamentos & Condicional',
  legal: 'Termos Jurídicos & LGPD',
  notes: 'Notas Promissórias & Registro de Compras',
  consignments: 'Consignado & Retorno de Peças',
  alerts: 'Alertas de Cobrança (30–45d)',
  accounts: 'Despesas, Custos & Contas (DRE)',
  pricing: 'Precificação, Custo-Hora & Margem',
  structural_settings: 'Custos Estruturais & Metas',
  whatsapp: 'Notificações Automáticas (WhatsApp & E-mail)',
  import: 'Transferir Planilhas Excel',
  reports: 'Relatórios, Auditoria & Exportação',
  backup_vault: 'Backups, Memória & Auditoria',
  governance: 'Conta Mestre, Cofre, PIN & Auditoria',
};

interface NavItemDef {
  id: ActiveTab;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

interface NavGroupDef {
  title: string;
  items: NavItemDef[];
}

const DEFAULT_DIAGNOSTIC: BoutiqueSecurityDiagnostic = {
  healthScorePct: 100,
  issues: [],
  fingerprintSha256: 'calculando...',
  generatedAt: '',
  metrics: {
    totalClients: 0,
    totalProducts: 0,
    totalNotes: 0,
    overdueCriticalCount: 0,
    belowCostProductsCount: 0,
    stockoutCount: 0,
    sellerCount: 0,
    approvedSellerAccountsCount: 0,
    maxSellers: MAX_BOUTIQUE_SELLERS,
    blockedLoginsCount: 0,
    unconfirmedAppointmentsCount: 0,
    checkpointAgeDays: null,
    pinEnabled: false,
  },
};

function AppContent() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [operatorSession, setOperatorSession] = useState<OperatorSession | null>(null);
  const [clockOnlyAccess, setClockOnlyAccess] = useState<EmployeeClockAccess | null>(null);
  const [sellerAccessAccounts, setSellerAccessAccounts] = useState<AuthorizedSellerAccount[]>(() =>
    loadLocalSellerAccessAccounts()
  );
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [products, setProducts] = useState<BoutiqueProduct[]>([]);
  const [notes, setNotes] = useState<PromissoryNote[]>([]);
  const [installments, setInstallments] = useState<Installment[]>([]);
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);
  const [clients, setClients] = useState<BoutiqueClient[]>([]);
  const [clientRecords, setClientRecords] = useState<ClientRegistrationRecord[]>([]);
  const [appointments, setAppointments] = useState<BoutiqueAppointment[]>([]);
  const [whatsappLogs, setWhatsappLogs] = useState<WhatsappDispatchLog[]>([]);
  const [sellers, setSellers] = useState<BoutiqueSeller[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [quotes, setQuotes] = useState<BoutiqueQuote[]>([]);
  const [legalTerms, setLegalTerms] = useState<BoutiqueLegalTerm[]>([]);
  const [lookbooks, setLookbooks] = useState<BoutiqueLookbookItem[]>([]);
  const [consignments, setConsignments] = useState<BoutiqueConsignment[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovementEntry[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [stockReservations, setStockReservations] = useState<StockReservation[]>([]);
  const [productKits, setProductKits] = useState<ProductKit[]>([]);
  const [physicalCounts, setPhysicalCounts] = useState<PhysicalCountSession[]>([]);
  const [saleRecords, setSaleRecords] = useState<SaleTransactionRecord[]>([]);
  const [salesReturns, setSalesReturns] = useState<SaleReturnExchange[]>([]);
  const [cashShifts, setCashShifts] = useState<CashRegisterShift[]>([]);
  const [storeCredits, setStoreCredits] = useState<StoreCreditEntry[]>([]);
  const [giftCards, setGiftCards] = useState<GiftCardRecord[]>([]);
  const [wishlistItems, setWishlistItems] = useState<WishlistItem[]>([]);
  const [approvalRequests, setApprovalRequests] = useState<ApprovalRequest[]>([]);
  const [reconciliations, setReconciliations] = useState<AcquirerReconciliation[]>([]);
  const [recurringEntries, setRecurringEntries] = useState<RecurringFinancialEntry[]>([]);
  const [promoCampaigns, setPromoCampaigns] = useState<PromoCampaign[]>([]);
  const [workspaceSessions, setWorkspaceSessions] = useState<WorkspacePublicSession[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [sellerFilter, setSellerFilter] = useState<string>(ALL_SELLERS_FILTER);
  const [isNewNoteModalOpen, setIsNewNoteModalOpen] = useState(false);
  const [isQuickSaleModalOpen, setIsQuickSaleModalOpen] = useState(false);
  const [isQuickReceiptModalOpen, setIsQuickReceiptModalOpen] = useState(false);
  const [masterPreviewRole, setMasterPreviewRole] = useState<UserRoleMode | null>(null);
  const [prefillNoteClient, setPrefillNoteClient] = useState<BoutiqueClient | null>(null);
  const [prefillConsignmentClient, setPrefillConsignmentClient] = useState<BoutiqueClient | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [pinLocked, setPinLocked] = useState(false);
  const [inactivityLockMinutes, setInactivityLockMinutes] = useState<InactivityLockMinutes>(() =>
    loadInactivityLockMinutes()
  );
  const [pendingRoleAfterPin, setPendingRoleAfterPin] = useState<UserRoleMode | null>(null);
  const [stockScannerOpen, setStockScannerOpen] = useState(false);
  const [overviewDossierClientName, setOverviewDossierClientName] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [diagnostic, setDiagnostic] = useState<BoutiqueSecurityDiagnostic>(DEFAULT_DIAGNOSTIC);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedAction[]>(() => loadOfflineQueue());
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [pwaInstallPrompt, setPwaInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const isAuthenticated = Boolean(
    operatorSession && (operatorSession.authMode === 'workspace_local' || user)
  );
  const isMasterSession = Boolean(isAuthenticated && operatorSession?.isMaster);
  const activeRole: UserRoleMode = isMasterSession
    ? masterPreviewRole || 'dono_gestor'
    : operatorSession?.role || 'vendedora';
  const themeMode: ThemeVariant = profile?.themeMode || 'obsidian_rubi_ouro';
  const capabilities = useMemo(
    () => getRoleCapabilities(activeRole, isMasterSession),
    [activeRole, isMasterSession]
  );

  const activeUid =
    user?.uid ||
    (operatorSession?.authMode === 'workspace_local' ? 'workspace_boutique' : '');
  const operatorEmail = operatorSession?.email || user?.email || '';
  const operatorDisplayName = operatorSession?.displayName || profile?.displayName || operatorEmail;
  const dataSellerFilter = capabilities.canAccessAllSellersFilter
    ? sellerFilter
    : operatorDisplayName || '__unassigned_seller__';
  const backupScopeId = profile?.uid || operatorEmail || activeUid || 'boutique';
  const [lastRollbackMeta, setLastRollbackMeta] = useState<{
    id: string;
    createdAt: string;
    reason: string;
  } | null>(() => getLastRollbackSnapshotMeta(backupScopeId));

  useEffect(() => {
    setLastRollbackMeta(getLastRollbackSnapshotMeta(backupScopeId));
  }, [backupScopeId]);

  const latestLocalDbRef = useRef<LocalBoutiqueState | null>(null);
  const localMutationVersionRef = useRef(0);
  const seedingRef = useRef(false);
  const toastTimersRef = useRef<Map<string, number>>(new Map());

  const [toasts, setToasts] = useState<
    Array<{ id: string; key: string; type: 'success' | 'error' | 'warn'; message: string }>
  >([]);
  const showToast = (
    type: 'success' | 'error' | 'warn',
    message: string,
    dedupeKey?: string
  ) => {
    const key = dedupeKey || `${type}::${message}`;
    const existingTimer = toastTimersRef.current.get(key);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
    }
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => {
      const filtered = prev.filter((t) => t.key !== key);
      return [...filtered.slice(-2), { id, key, type, message }];
    });
    const timerId = window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
      toastTimersRef.current.delete(key);
    }, 4500);
    toastTimersRef.current.set(key, timerId);
  };

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
    };
  }, []);

  const auditReviewedStorageKey = `tf_last_audit_reviewed_at::${backupScopeId}`;
  const [localLastAuditReviewedAt, setLocalLastAuditReviewedAt] = useState<string>(() => {
    try {
      return localStorage.getItem(`tf_last_audit_reviewed_at::${backupScopeId}`) || '';
    } catch {
      return '';
    }
  });
  useEffect(() => {
    try {
      setLocalLastAuditReviewedAt(localStorage.getItem(auditReviewedStorageKey) || '');
    } catch {
      setLocalLastAuditReviewedAt('');
    }
  }, [auditReviewedStorageKey]);

  const effectiveLastAuditConsultedAt = useMemo(() => {
    const remote = profile?.lastAuditConsultedAt || '';
    const local = localLastAuditReviewedAt || '';
    if (!remote) return local || undefined;
    if (!local) return remote;
    return Date.parse(local) >= Date.parse(remote) ? local : remote;
  }, [profile?.lastAuditConsultedAt, localLastAuditReviewedAt]);

  const hydrateFromBoutiqueState = (loaded: LocalBoutiqueState) => {
    latestLocalDbRef.current = loaded;
    setProfile(loaded.profile);
    setAccounts(loaded.accounts);
    setProducts(loaded.products);
    setNotes(loaded.notes);
    setInstallments(loaded.installments);
    setTransactions(loaded.transactions);
    setClients(loaded.clients);
    setClientRecords(loaded.clientRecords);
    setAppointments(loaded.appointments);
    setWhatsappLogs(loaded.whatsappLogs);
    setSellers(loaded.sellers);
    setAuditLogs(loaded.auditLogs);
    setQuotes(loaded.quotes);
    setLegalTerms(loaded.legalTerms);
    setLookbooks(loaded.lookbooks);
    setConsignments(loaded.consignments);
    setStockMovements(loaded.stockMovements);
    setSuppliers(loaded.suppliers);
    setPurchaseOrders(loaded.purchaseOrders);
    setStockReservations(expireStaleReservations(loaded.stockReservations));
    setProductKits(loaded.productKits);
    setPhysicalCounts(loaded.physicalCounts);
    setSaleRecords(loaded.saleRecords);
    setSalesReturns(loaded.salesReturns);
    setCashShifts(loaded.cashShifts);
    setStoreCredits(loaded.storeCredits);
    setGiftCards(loaded.giftCards);
    setWishlistItems(loaded.wishlistItems);
    setApprovalRequests(loaded.approvalRequests);
    setReconciliations(loaded.reconciliations);
    setRecurringEntries(loaded.recurringEntries);
    setPromoCampaigns(loaded.promoCampaigns);
  };

  const buildCurrentBoutiqueState = (): LocalBoutiqueState => ({
    profile: profile || createDefaultLocalProfile(activeUid || 'workspace_boutique', operatorEmail, operatorDisplayName),
    accounts,
    products,
    notes,
    installments,
    transactions,
    clients,
    clientRecords,
    appointments,
    whatsappLogs,
    sellers,
    auditLogs,
    quotes,
    legalTerms,
    lookbooks,
    consignments,
    stockMovements,
    suppliers,
    purchaseOrders,
    stockReservations,
    productKits,
    physicalCounts,
    saleRecords,
    salesReturns,
    cashShifts,
    storeCredits,
    giftCards,
    wishlistItems,
    approvalRequests,
    reconciliations,
    recurringEntries,
    promoCampaigns,
  });

  // Persist local/workspace state atomically using latestLocalDbRef to avoid stale React closure overwrites
  const updateLocalDb = (updater: (prev: LocalBoutiqueState) => LocalBoutiqueState) => {
    const scopeUid = activeUid || 'workspace_boutique';
    const base =
      latestLocalDbRef.current ||
      loadLocalBoutiqueState(scopeUid, operatorEmail, operatorDisplayName);
    const next = normalizeLocalBoutiqueState(
      updater(base),
      scopeUid,
      operatorEmail,
      operatorDisplayName
    );
    localMutationVersionRef.current += 1;
    latestLocalDbRef.current = next;
    const savedOk = saveLocalBoutiqueState(next);
    if (!savedOk) {
      showToast(
        'error',
        'Armazenamento local cheio! Faça backup e compacte a memória antes de continuar.',
        'storage-quota'
      );
    }
    hydrateFromBoutiqueState(next);
    if (operatorSession?.authMode === 'workspace_local' && isOnline) {
      const mutationAtStart = localMutationVersionRef.current;
      void saveWorkspaceStateRemote(next as unknown as Record<string, unknown>).catch(() => {
        if (localMutationVersionRef.current !== mutationAtStart) return;
        const nextQueue = enqueueOfflineAction({
          actionType: 'SYNC_WORKSPACE_STATE',
          entity: 'workspaceState',
          summary: 'Atualização pendente de sincronização com o servidor da loja.',
          payload: { timestamp: new Date().toISOString() },
        });
        setOfflineQueue(nextQueue);
      });
    }
  };

  // Apply active color theme
  useEffect(() => {
    document.documentElement.setAttribute('data-tf-theme', themeMode);
  }, [themeMode]);

  // Monitor online/offline status, auto-sync offline queue on reconnect, and PWA installability
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (loadOfflineQueue().length > 0) {
        void saveWorkspaceStateRemote(
          buildCurrentBoutiqueState() as unknown as Record<string, unknown>
        )
          .then(() => {
            saveOfflineQueue([]);
            setOfflineQueue([]);
          })
          .catch(() => {
            // Keep pending queue for manual retry
          });
      }
    };
    const handleOffline = () => setIsOnline(false);
    const handleInstallPrompt = (e: Event) => {
      e.preventDefault();
      setPwaInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeinstallprompt', handleInstallPrompt);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleInstallPrompt);
    };
  }, []);

  // Redirect away from admin-only tabs when in restricted roles
  useEffect(() => {
    if (!isTabAllowedForRole(activeTab, activeRole)) {
      setActiveTab('overview');
    }
  }, [activeTab, activeRole]);

  // Global keyboard shortcuts (Alt+1..5 and ?)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === '1') {
          e.preventDefault();
          setActiveTab('overview');
        } else if (e.key === '2') {
          e.preventDefault();
          setActiveTab('clients');
        } else if (e.key === '3') {
          e.preventDefault();
          setActiveTab('notes');
        } else if (e.key === '4') {
          e.preventDefault();
          setActiveTab('alerts');
        } else if (e.key === '5') {
          e.preventDefault();
          setActiveTab('catalog');
        }
      } else if (e.key === '?' && !isInput) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setShortcutsOpen(false);
        setSettingsOpen(false);
        setCopilotOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Subscribe to Firebase Auth state and enforce Master / Approved Seller authorization
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        let access: Awaited<ReturnType<typeof resolveCloudOperatorAccess>>;
        try {
          access = await resolveCloudOperatorAccess();
        } catch (error) {
          try {
            const clockAccess = await resolveEmployeeClockAccess();
            setClockOnlyAccess(clockAccess);
            setAuthError(null);
            setUser(null);
            setOperatorSession(null);
            setAuthReady(true);
            return;
          } catch {
            // Fall through to the standard access-denied state when clock-only access is not granted.
          }
          setAuthError(error instanceof Error ? error.message : 'Esta conta não possui acesso liberado.');
          await signOut(auth);
          setUser(null);
          setOperatorSession(null);
          setClockOnlyAccess(null);
          setAuthReady(true);
          return;
        }
        setClockOnlyAccess(null);
        const operator: OperatorSession = {
          email: access.actorEmail,
          displayName: access.actorName,
          role: access.actorRole,
          isMaster: access.actorRole === 'dono_gestor',
          authMode: 'google_cloud',
          sellerAccountId: access.sellerAccessId || undefined,
          authenticatedAt: new Date().toISOString(),
        };
        setAuthError(null);
        setUser(firebaseUser);
        setOperatorSession(operator);
        setMasterPreviewRole(null);
        try {
          const p = await ensureUserProfile(
            firebaseUser.uid,
            firebaseUser.email || '',
            firebaseUser.displayName || ''
          );
          if (operator.isMaster && p.activeRole && p.activeRole !== 'dono_gestor') {
            setProfile({ ...p, activeRole: 'dono_gestor' });
            void updateUserSettings(firebaseUser.uid, { activeRole: 'dono_gestor' }).catch(() => {});
          } else {
            setProfile(p);
          }
          await recordAuditLog(firebaseUser.uid, {
            actorName: access.actorName,
            actorEmail: access.actorEmail,
            actorRole: access.actorRole,
            action: 'SESSAO_GOOGLE_AUTENTICADA',
            actionType: 'LOGIN',
            entity: 'seguranca',
            summary: `Sessão Firebase individual autenticada para ${access.actorName}.`,
            status: 'sucesso',
          });
          setAuthReady(true);
        } catch (error) {
          setAuthError(error instanceof Error ? error.message : 'Não foi possível registrar a sessão com segurança.');
          setProfile(null);
          setUser(null);
          setOperatorSession(null);
          await signOut(auth);
          setAuthReady(true);
          return;
        }
      } else {
        setUser(null);
        try {
          const ws = await fetchCurrentWorkspaceUser();
          if (ws) {
            setOperatorSession({
              email: ws.user.email,
              displayName: ws.user.name,
              role: ws.user.role,
              isMaster: ws.user.isMaster,
              authMode: 'workspace_local',
              sellerAccountId: ws.user.id,
              authenticatedAt: ws.session.createdAt,
            });
            setAuthReady(true);
            return;
          }
        } catch {
          // No active in-memory workspace session
        }
        setOperatorSession(null);
        setClockOnlyAccess(null);
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // Load Shared Workspace / Local State when authenticated via independent store login
  useEffect(() => {
    if (!authReady || user) return;
    if (!operatorSession) {
      hydrateFromBoutiqueState(normalizeLocalBoutiqueState(null, '', '', ''));
      setDataLoading(false);
      return;
    }

    let cancelled = false;
    setDataLoading(true);
    const localSeededFallback = loadLocalBoutiqueState(
      'workspace_boutique',
      operatorSession.email,
      operatorSession.displayName
    );
    hydrateFromBoutiqueState(localSeededFallback);
    const versionBeforeFetch = localMutationVersionRef.current;

    void (async () => {
      try {
        const remote = await fetchWorkspaceState();
        if (cancelled) return;
        // Never let a stale initial remote snapshot overwrite newer local mutations (e.g., immediate seed)
        if (remote && localMutationVersionRef.current === versionBeforeFetch) {
          const normalized = normalizeLocalBoutiqueState(
            remote as Partial<LocalBoutiqueState>,
            'workspace_boutique',
            operatorSession.email,
            operatorSession.displayName
          );
          const localHasData =
            localSeededFallback.clients.length > 0 ||
            localSeededFallback.products.length > 0 ||
            localSeededFallback.notes.length > 0 ||
            localSeededFallback.saleRecords.length > 0;
          const remoteHasData =
            normalized.clients.length > 0 ||
            normalized.products.length > 0 ||
            normalized.notes.length > 0 ||
            normalized.saleRecords.length > 0;
          if (remoteHasData || !localHasData) {
            saveLocalBoutiqueState(normalized);
            hydrateFromBoutiqueState(normalized);
          }
        }
        if (operatorSession.isMaster) {
          const [staff, sessions] = await Promise.all([
            fetchWorkspaceStaff('workspace_boutique'),
            fetchWorkspaceSessions(),
          ]);
          if (!cancelled) {
            setSellerAccessAccounts(staff);
            saveLocalSellerAccessAccounts(staff);
            setWorkspaceSessions(sessions);
          }
        }
      } catch {
        // Fallback already hydrated cleanly
      } finally {
        if (!cancelled) setDataLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user, operatorSession]);

  // Subscribe to Firestore collections strictly gated on authReady && uid
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    setDataLoading(true);

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, `users/${uid}`)
    );

    const unsubAccounts = onSnapshot(
      query(collection(db, 'accounts'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        setAccounts(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as FinancialAccount));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'accounts')
    );

    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        setProducts(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as BoutiqueProduct));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'products')
    );

    const unsubNotes = onSnapshot(
      query(collection(db, 'promissoryNotes'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        setNotes(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as PromissoryNote));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'promissoryNotes')
    );

    const unsubInstallments = onSnapshot(
      query(collection(db, 'installments'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        setInstallments(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Installment));
        setDataLoading(false);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'installments')
    );

    const unsubTx = onSnapshot(
      query(collection(db, 'transactions'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        setTransactions(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as FinancialTransaction));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'transactions')
    );

    const unsubClients = onSnapshot(
      query(collection(db, 'clients'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        setClients(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as BoutiqueClient));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'clients')
    );

    const unsubClientRecords = onSnapshot(
      query(collection(db, 'clientRecords'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        setClientRecords(
          snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ClientRegistrationRecord)
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'clientRecords')
    );

    const unsubAppointments = onSnapshot(
      query(collection(db, 'appointments'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        setAppointments(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as BoutiqueAppointment));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'appointments')
    );

    const unsubWhatsappLogs = onSnapshot(
      query(collection(db, 'whatsappLogs'), where('ownerId', '==', uid), limit(300)),
      (snap) => {
        setWhatsappLogs(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as WhatsappDispatchLog));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'whatsappLogs')
    );

    const unsubSellers = onSnapshot(
      query(collection(db, 'sellers'), where('ownerId', '==', uid), limit(20)),
      (snap) => {
        setSellers(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as BoutiqueSeller));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'sellers')
    );

    const unsubSellerAccess = onSnapshot(
      query(collection(db, 'sellerAccess'), where('ownerId', '==', uid), limit(20)),
      (snap) => {
        const list = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() }) as AuthorizedSellerAccount
        );
        setSellerAccessAccounts(list);
        saveLocalSellerAccessAccounts(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'sellerAccess')
    );

    const unsubAuditLogs = onSnapshot(
      query(collection(db, 'auditLogs'), where('ownerId', '==', uid), limit(400)),
      (snap) => {
        setAuditLogs(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as AuditLogEntry));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'auditLogs')
    );

    const unsubQuotes = onSnapshot(
      query(collection(db, 'quotes'), where('ownerId', '==', uid), limit(300)),
      (snap) => {
        setQuotes(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as BoutiqueQuote));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'quotes')
    );

    const unsubLegalTerms = onSnapshot(
      query(collection(db, 'legalTerms'), where('ownerId', '==', uid), limit(300)),
      (snap) => {
        setLegalTerms(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as BoutiqueLegalTerm));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'legalTerms')
    );

    const unsubLookbooks = onSnapshot(
      query(collection(db, 'lookbooks'), where('ownerId', '==', uid), limit(300)),
      (snap) => {
        setLookbooks(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as BoutiqueLookbookItem));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'lookbooks')
    );

    const unsubConsignments = onSnapshot(
      query(collection(db, 'consignments'), where('ownerId', '==', uid), limit(300)),
      (snap) => {
        setConsignments(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as BoutiqueConsignment));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'consignments')
    );

    return () => {
      unsubProfile();
      unsubAccounts();
      unsubProducts();
      unsubNotes();
      unsubInstallments();
      unsubTx();
      unsubClients();
      unsubClientRecords();
      unsubAppointments();
      unsubWhatsappLogs();
      unsubSellers();
      unsubSellerAccess();
      unsubAuditLogs();
      unsubQuotes();
      unsubLegalTerms();
      unsubLookbooks();
      unsubConsignments();
    };
  }, [authReady, uid]);

  const alertMinDays = profile?.alertMinDays ?? 30;
  const alertMaxDays = profile?.alertMaxDays ?? 45;
  const defaultInterestRate = profile?.defaultInterestRate ?? 2.0;
  const monthlyRevenueGoal = profile?.monthlyRevenueGoal ?? 45000;
  const storeMonthlyHours = profile?.storeMonthlyHours ?? 176;
  const businessName = profile?.businessName ?? 'Toque Final Boutique';
  const structuralSettings = useMemo(() => resolveStructuralSettings(profile), [profile]);

  const sellersList = useMemo(
    () => resolveUniqueSellersList({ sellers, appointments, notes, transactions }),
    [sellers, appointments, notes, transactions]
  );
  const scopedSellersList = capabilities.canAccessAllSellersFilter
    ? sellersList
    : operatorDisplayName
      ? [operatorDisplayName]
      : [];

  const notesMap = useMemo(() => {
    const m = new Map<string, PromissoryNote>();
    notes.forEach((n) => m.set(n.id, n));
    return m;
  }, [notes]);

  const computedInstallments = useMemo(
    () => computeInstallments(installments, notes, alertMinDays, alertMaxDays),
    [installments, notes, alertMinDays, alertMaxDays]
  );

  // Scoped datasets filtered exclusively by Vendedora
  const scopedNotes = useMemo(
    () => filterNotesByGlobalScope(notes, dataSellerFilter, capabilities.canAccessAllSellersFilter),
    [notes, dataSellerFilter, capabilities.canAccessAllSellersFilter]
  );

  const scopedInstallments = useMemo(
    () => filterInstallmentsByGlobalScope(
      computedInstallments,
      notesMap,
      dataSellerFilter,
      capabilities.canAccessAllSellersFilter
    ),
    [computedInstallments, notesMap, dataSellerFilter, capabilities.canAccessAllSellersFilter]
  );

  const scopedAppointments = useMemo(
    () => filterAppointmentsByGlobalScope(
      appointments,
      dataSellerFilter,
      capabilities.canAccessAllSellersFilter
    ),
    [appointments, dataSellerFilter, capabilities.canAccessAllSellersFilter]
  );

  const scopedTransactions = useMemo(
    () => filterTransactionsByGlobalScope(
      transactions,
      dataSellerFilter,
      notesMap,
      capabilities.canAccessAllSellersFilter
    ),
    [transactions, dataSellerFilter, notesMap, capabilities.canAccessAllSellersFilter]
  );

  const scopedClientRecords = useMemo(() => {
    const sKey = normalizeFilterKey(dataSellerFilter);
    if (capabilities.canAccessAllSellersFilter && (!sKey || sKey === ALL_SELLERS_FILTER)) return clientRecords;
    return clientRecords.filter((record) => normalizeFilterKey(record.sellerName) === sKey);
  }, [capabilities.canAccessAllSellersFilter, clientRecords, dataSellerFilter]);

  const scopedConsignments = useMemo(() => {
    const sKey = normalizeFilterKey(dataSellerFilter);
    if (capabilities.canAccessAllSellersFilter && (!sKey || sKey === ALL_SELLERS_FILTER)) return consignments;
    return consignments.filter((c) => normalizeFilterKey(c.sellerName) === sKey);
  }, [capabilities.canAccessAllSellersFilter, consignments, dataSellerFilter]);

  const scopedQuotes = useMemo(() => {
    const sKey = normalizeFilterKey(dataSellerFilter);
    if (capabilities.canAccessAllSellersFilter && (!sKey || sKey === ALL_SELLERS_FILTER)) return quotes;
    return quotes.filter((quote) => normalizeFilterKey(quote.sellerName) === sKey);
  }, [capabilities.canAccessAllSellersFilter, quotes, dataSellerFilter]);

  const scopedLookbooks = useMemo(() => {
    const sKey = normalizeFilterKey(dataSellerFilter);
    if (capabilities.canAccessAllSellersFilter && (!sKey || sKey === ALL_SELLERS_FILTER)) return lookbooks;
    return lookbooks.filter((item) => normalizeFilterKey(item.sellerName) === sKey);
  }, [capabilities.canAccessAllSellersFilter, dataSellerFilter, lookbooks]);

  const scopedLegalTerms = useMemo(() => {
    const sKey = normalizeFilterKey(dataSellerFilter);
    if (capabilities.canAccessAllSellersFilter && (!sKey || sKey === ALL_SELLERS_FILTER)) return legalTerms;
    return legalTerms.filter((term) => normalizeFilterKey(term.witnessSellerName) === sKey);
  }, [capabilities.canAccessAllSellersFilter, dataSellerFilter, legalTerms]);

  const scopedClients = useMemo(() => {
    const scopedClientIds = new Set([
      ...scopedAppointments.map((appointment) => appointment.clientId),
      ...scopedClientRecords.map((record) => record.clientId),
      ...scopedConsignments.map((consignment) => consignment.clientId),
      ...scopedQuotes.map((quote) => quote.clientId),
      ...scopedLookbooks.map((item) => item.clientId),
      ...scopedLegalTerms.map((term) => term.clientId),
    ]);
    const scopedClientNames = new Set(scopedNotes.map((note) => normalizeFilterKey(note.clientName)));
    if (capabilities.canAccessAllSellersFilter && dataSellerFilter === ALL_SELLERS_FILTER) {
      return clients;
    }
    const clientNameCounts = new Map<string, number>();
    for (const client of clients) {
      const key = normalizeFilterKey(client.name);
      clientNameCounts.set(key, (clientNameCounts.get(key) || 0) + 1);
    }
    return clients.filter((client) => (
      scopedClientIds.has(client.id) ||
      (scopedClientNames.has(normalizeFilterKey(client.name)) &&
        clientNameCounts.get(normalizeFilterKey(client.name)) === 1)
    ));
  }, [
    capabilities.canAccessAllSellersFilter,
    clients,
    dataSellerFilter,
    scopedAppointments,
    scopedClientRecords,
    scopedConsignments,
    scopedLegalTerms,
    scopedLookbooks,
    scopedNotes,
    scopedQuotes,
  ]);

  const scopedWhatsappLogs = useMemo(() => {
    if (capabilities.canAccessAllSellersFilter && dataSellerFilter === ALL_SELLERS_FILTER) {
      return whatsappLogs;
    }
    const clientNameCounts = new Map<string, number>();
    const clientPhoneCounts = new Map<string, number>();
    for (const client of clients) {
      const nameKey = normalizeFilterKey(client.name);
      const phoneKey = client.whatsapp.replace(/\D/g, '');
      clientNameCounts.set(nameKey, (clientNameCounts.get(nameKey) || 0) + 1);
      if (phoneKey) clientPhoneCounts.set(phoneKey, (clientPhoneCounts.get(phoneKey) || 0) + 1);
    }
    const clientNames = new Set(
      scopedClients
        .map((client) => normalizeFilterKey(client.name))
        .filter((name) => clientNameCounts.get(name) === 1)
    );
    const clientPhones = new Set(
      scopedClients
        .map((client) => client.whatsapp.replace(/\D/g, ''))
        .filter((phone) => phone && clientPhoneCounts.get(phone) === 1)
    );
    return whatsappLogs.filter((log) => (
      clientNames.has(normalizeFilterKey(log.clientName)) ||
      clientPhones.has(log.clientWhatsapp.replace(/\D/g, ''))
    ));
  }, [capabilities.canAccessAllSellersFilter, clients, dataSellerFilter, scopedClients, whatsappLogs]);

  const activeConsignmentsCount = useMemo(
    () =>
      scopedConsignments.filter(
        (c) => c.status === 'em_aberto' || c.status === 'devolvido_parcial' || c.status === 'atrasado'
      ).length,
    [scopedConsignments]
  );

  const alerts30to45 = useMemo(
    () => scopedInstallments.filter((i) => i.agingBucket === 'alerta_30_45'),
    [scopedInstallments]
  );

  const accountBalances = useMemo(
    () => computeAccountBalances(accounts, transactions),
    [accounts, transactions]
  );

  const clientSummaries = useMemo(
    () => computeClientSummaries(scopedNotes, scopedInstallments),
    [scopedNotes, scopedInstallments]
  );

  const clientScoresResult = useMemo(
    () =>
      computeAllClientScores({
        clients: scopedClients,
        notes: scopedNotes,
        installments: scopedInstallments,
        appointments: scopedAppointments,
      }),
    [scopedClients, scopedNotes, scopedInstallments, scopedAppointments]
  );

  const inventoryMetrics = useMemo(
    () => computeBoutiqueInventoryMetrics(products),
    [products]
  );

  const dashboardInventoryMetrics = useMemo(
    () => capabilities.canViewCostData
      ? inventoryMetrics
      : {
          ...inventoryMetrics,
          inventoryCostValue: 0,
          inventoryRetailValue: 0,
          potentialGrossProfit: 0,
          averageMarkupPct: 0,
          averageGrossMarginPct: 0,
          replenishmentTotalCost: 0,
        },
    [capabilities.canViewCostData, inventoryMetrics]
  );

  const stockRows = useMemo(
    () => computeStockControlRows(products),
    [products]
  );

  const metrics = useMemo(
    () => computeFinancialMetrics(
      scopedNotes,
      scopedInstallments,
      capabilities.canViewCostData ? accounts : [],
      scopedTransactions
    ),
    [scopedNotes, scopedInstallments, capabilities.canViewCostData, accounts, scopedTransactions]
  );

  const monthlyData = useMemo(
    () => buildMonthlyCashFlowChart(scopedNotes, scopedInstallments, scopedTransactions),
    [scopedNotes, scopedInstallments, scopedTransactions]
  );

  const agingData = useMemo(
    () => buildAgingChart(scopedInstallments),
    [scopedInstallments]
  );

  const monthlyHealthSeries = useMemo(
    () => computeMonthlyHealthSeries(scopedInstallments, scopedTransactions, 6),
    [scopedInstallments, scopedTransactions]
  );

  const annualHealthSeries = useMemo(
    () => computeMonthlyHealthSeries(scopedInstallments, scopedTransactions, 12),
    [scopedInstallments, scopedTransactions]
  );

  const threeMonthProjection = useMemo(
    () =>
      computeThreeMonthCashFlowProjection(
        scopedInstallments,
        scopedTransactions,
        metrics.consolidatedBalance
      ),
    [scopedInstallments, scopedTransactions, metrics.consolidatedBalance]
  );

  const sellerPerformance = useMemo(
    () => computeSellerPerformance(scopedAppointments, scopedNotes, scopedTransactions, sellers),
    [scopedAppointments, scopedNotes, scopedTransactions, sellers]
  );

  const efficiencyTips = useMemo(
    () => buildEfficiencyTips(scopedTransactions),
    [scopedTransactions]
  );

  const delinquencyRisk = useMemo(
    () =>
      computeDelinquencyRiskSummary({
        clients: scopedClients,
        notes: scopedNotes,
        installments: scopedInstallments,
        appointments: scopedAppointments,
      }),
    [scopedClients, scopedNotes, scopedInstallments, scopedAppointments]
  );

  const completedAppointmentsCount = useMemo(
    () => scopedAppointments.filter((a) => a.status === 'concluido').length,
    [scopedAppointments]
  );

  const auditEvaluation = useMemo(
    () =>
      evaluateAuditReviewStatus(
        auditLogs,
        effectiveLastAuditConsultedAt,
        profile?.autoBackupReminderDays ?? 7
      ),
    [auditLogs, effectiveLastAuditConsultedAt, profile?.autoBackupReminderDays]
  );

  // Recompute Security Health Diagnostic asynchronously whenever key datasets update
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    void runBoutiqueSecurityDiagnostic({
      checkpointScopeId: profile?.uid || operatorEmail || 'boutique',
      profile,
      clients,
      products,
      notes,
      installments: computedInstallments,
      accounts,
      transactions,
      appointments,
      consignments,
      sellers,
      sellerAccessAccounts,
      auditLogs,
    }).then((res) => {
      if (!cancelled) setDiagnostic(res);
    });
    return () => {
      cancelled = true;
    };
  }, [
    isAuthenticated,
    profile,
    operatorEmail,
    clients,
    products,
    notes,
    computedInstallments,
    accounts,
    transactions,
    appointments,
    consignments,
    sellers,
    sellerAccessAccounts,
    auditLogs,
  ]);

  const overviewDossierClient = useMemo((): BoutiqueClient | null => {
    if (!overviewDossierClientName) return null;
    const targetKey = overviewDossierClientName.trim().toLowerCase();
    const existing = scopedClients.find((c) => c.name.trim().toLowerCase() === targetKey);
    if (existing) return existing;
    const noteMatch = scopedNotes.find((n) => n.clientName.trim().toLowerCase() === targetKey);
    const aptMatch = scopedAppointments.find((a) => a.clientName.trim().toLowerCase() === targetKey);
    return {
      id: `note-client-${targetKey}`,
      ownerId: activeUid,
      recordCode: `TF-${(Math.abs(targetKey.length * 107) % 900) + 100}`,
      name: overviewDossierClientName,
      cpfCnpj: noteMatch?.clientDocument || '',
      whatsapp: noteMatch?.clientPhone || aptMatch?.clientWhatsapp || '',
      email: '',
      birthDate: '',
      address: '',
      preferredSize: 'Sob consulta',
      preferredStyle: '',
      measurements: '',
      creditLimit: 3000,
      status: 'ativo',
      notes: 'Cliente localizada pelo crediário / promissórias.',
      createdAt: noteMatch?.openingDate || '',
      updatedAt: noteMatch?.openingDate || '',
    };
  }, [overviewDossierClientName, scopedClients, scopedNotes, scopedAppointments, activeUid]);

  const logAudit = async (input: {
    action: string;
    actionType?: AuditActionType;
    entity: string;
    entityId?: string;
    targetLabel?: string;
    summary: string;
    details?: string;
    status?: 'sucesso' | 'alerta' | 'bloqueado';
  }) => {
    if (!isAuthenticated) {
      throw new Error('Uma sessão autenticada é necessária para registrar a auditoria.');
    }
    const actorPayload = {
      actorName: operatorDisplayName || 'Operador Boutique',
      actorEmail: operatorEmail,
      actorRole: activeRole,
      ...input,
    };
    if (user) {
      await recordAuditLog(user.uid, actorPayload);
      return;
    }
    const entry = buildLocalAuditEntry(activeUid || 'workspace_boutique', actorPayload);
    updateLocalDb((prev) => ({
      ...prev,
      auditLogs: [entry, ...prev.auditLogs].slice(0, 400),
    }));
  };

  const handleWorkspaceAuthenticated = async (payload: WorkspaceAuthSuccessPayload) => {
    setAuthError(null);
    setClockOnlyAccess(null);
    setMasterPreviewRole(null);
    setOperatorSession({
      email: payload.user.email,
      displayName: payload.user.name,
      role: payload.user.role,
      isMaster: payload.user.isMaster,
      authMode: 'workspace_local',
      sellerAccountId: payload.user.id,
      authenticatedAt: payload.session.createdAt,
    });
    const loginAudit = buildLocalAuditEntry('workspace_boutique', {
      actorName: payload.user.name,
      actorEmail: payload.user.email,
      actorRole: payload.user.role,
      action: 'LOGIN_PROPRIO_AUTENTICADO',
      actionType: 'LOGIN',
      entity: 'seguranca',
      targetLabel: payload.user.email,
      summary: `Acesso próprio autenticado (${payload.user.role}) para ${payload.user.name}.`,
      status: 'sucesso',
    });
    try {
      const remote = await fetchWorkspaceState();
      const baseState = normalizeLocalBoutiqueState(
        (remote as Partial<LocalBoutiqueState> | null) ??
          loadLocalBoutiqueState('workspace_boutique', payload.user.email, payload.user.name),
        'workspace_boutique',
        payload.user.email,
        payload.user.name
      );
      const nextState: LocalBoutiqueState = {
        ...baseState,
        profile: payload.user.isMaster
          ? { ...baseState.profile, activeRole: 'dono_gestor' }
          : baseState.profile,
        auditLogs: [loginAudit, ...baseState.auditLogs].slice(0, 400),
      };
      saveLocalBoutiqueState(nextState);
      hydrateFromBoutiqueState(nextState);
      if (payload.user.isMaster) {
        const [staff, sessions] = await Promise.all([
          fetchWorkspaceStaff('workspace_boutique'),
          fetchWorkspaceSessions(),
        ]);
        setSellerAccessAccounts(staff);
        saveLocalSellerAccessAccounts(staff);
        setWorkspaceSessions(sessions);
      }
      void saveWorkspaceStateRemote(nextState as unknown as Record<string, unknown>).catch(() => {});
    } catch {
      const local = loadLocalBoutiqueState('workspace_boutique', payload.user.email, payload.user.name);
      hydrateFromBoutiqueState({
        ...local,
        auditLogs: [loginAudit, ...local.auditLogs].slice(0, 400),
      });
    }
  };

  const handleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? `Falha ao autenticar: ${err.message}`
          : 'Não foi possível concluir o login com Google.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await logAudit({
        action: 'LOGOUT_OPERADOR',
        actionType: 'LOGIN',
        entity: 'seguranca',
        targetLabel: operatorEmail,
        summary: `Sessão encerrada por ${operatorDisplayName} (${operatorEmail}).`,
        status: 'sucesso',
      });
    } catch {
      // Proceed cleanly with sign-out
    } finally {
      if (operatorSession?.authMode === 'workspace_local') {
        await logoutWorkspaceAccount();
      }
      setOperatorSession(null);
      setMasterPreviewRole(null);
      setWorkspaceSessions([]);
      setPinLocked(false);
      setAuthError(null);
      if (user) {
        await signOut(auth);
      }
    }
  };

  const handleSecureLock = () => {
    setPendingRoleAfterPin(null);
    if (user && !profile?.pinEnabled) {
      void handleSignOut().catch((error) => {
        setAuthError(error instanceof Error ? error.message : 'Falha ao encerrar a sessão.');
      });
      return;
    }
    setPinLocked(true);
  };

  useEffect(() => {
    if (!isAuthenticated || pinLocked || !profile?.pinEnabled || inactivityLockMinutes <= 0) {
      return;
    }
    return startInactivityLock(inactivityLockMinutes * 60_000, () => {
      setPendingRoleAfterPin(null);
      setPinLocked(true);
    });
  }, [isAuthenticated, pinLocked, profile?.pinEnabled, inactivityLockMinutes]);

  const handleChangeInactivityLockMinutes = (minutes: InactivityLockMinutes) => {
    setInactivityLockMinutes(minutes);
    saveInactivityLockMinutes(minutes);
  };

  const persistProfilePatch = async (data: Partial<UserProfile>) => {
    const safePatch: Partial<UserProfile> = { ...data };
    if (isMasterSession) {
      delete safePatch.email;
      delete safePatch.uid;
    }
    if (safePatch.lastAuditConsultedAt) {
      setLocalLastAuditReviewedAt(safePatch.lastAuditConsultedAt);
      try {
        localStorage.setItem(auditReviewedStorageKey, safePatch.lastAuditConsultedAt);
      } catch {
        // ignore storage quota errors
      }
      setProfile((prev) =>
        prev ? { ...prev, lastAuditConsultedAt: safePatch.lastAuditConsultedAt } : prev
      );
    }
    if (user) {
      await updateUserSettings(user.uid, safePatch);
    } else {
      updateLocalDb((prev) => ({
        ...prev,
        profile: { ...prev.profile, ...safePatch },
      }));
    }
  };

  const handleMarkAuditReviewed = async () => {
    try {
      await logAudit({
        action: 'AUDITORIA_REVISADA',
        actionType: 'APROVACAO',
        entity: 'auditoria',
        summary: 'Revisão periódica de auditoria e segurança confirmada pelo painel rápido.',
        status: 'sucesso',
      });
    } catch {
      // proceed to hide banner locally even if remote audit write fails
    }
    const reviewedAt = new Date(Date.now() + 1000).toISOString();
    setLocalLastAuditReviewedAt(reviewedAt);
    try {
      localStorage.setItem(auditReviewedStorageKey, reviewedAt);
    } catch {
      // ignore storage errors
    }
    setProfile((prev) =>
      prev ? { ...prev, lastAuditConsultedAt: reviewedAt } : prev
    );
    try {
      await persistProfilePatch({ lastAuditConsultedAt: reviewedAt });
      showToast('success', 'Auditoria marcada como revisada agora.');
    } catch {
      showToast('warn', 'Revisão salva localmente. Sincronize quando estiver online.');
    }
  };

  const handleRoleSwitch = (nextRole: UserRoleMode) => {
    if (!isAuthenticated || !isMasterSession || nextRole === activeRole) return;
    if (nextRole === 'dono_gestor' && profile?.pinEnabled && profile?.pinCodeHash) {
      setPendingRoleAfterPin('dono_gestor');
      setPinLocked(true);
      return;
    }
    setMasterPreviewRole(nextRole === 'dono_gestor' ? null : nextRole);
    void logAudit({
      action: 'TROCA_PERFIL',
      actionType: 'ATUALIZADO',
      entity: 'seguranca',
      targetLabel: nextRole,
      summary: `Visão do perfil Mestre alternada temporariamente para "${nextRole}".`,
      status: 'sucesso',
    });
  };

  const safeNavigateTab = (tab: ActiveTab) => {
    if (!isTabAllowedForRole(tab, activeRole)) {
      showToast('warn', 'Acesso restrito: seu perfil não tem permissão para abrir esta aba.', 'rbac-blocked');
      if (!isMasterSession) {
        void logAudit({
          action: 'ACESSO_ABA_BLOQUEADO',
          actionType: 'ATUALIZADO',
          entity: 'seguranca',
          targetLabel: tab,
          summary: `Tentativa bloqueada de acessar a aba "${tab}" pelo perfil ${getRoleDisplayLabel(activeRole)}.`,
          status: 'bloqueado',
        });
      }
      return;
    }
    setActiveTab(tab);
  };

  const handleCreateProduct = async (input: Omit<BoutiqueProduct, 'id' | 'ownerId'>) => {
    if (!capabilities.canManageCatalog) {
      showToast('warn', 'Apenas gerência ou conta Mestre podem cadastrar novas peças.', 'rbac-product-blocked');
      throw new Error('Permissão insuficiente para cadastrar peças.');
    }
    const prodId = user ? await createProduct(user.uid, input) : makeLocalId('prd');
    if (!user) {
      const createdProd: BoutiqueProduct = { id: prodId, ownerId: activeUid, ...input };
      const mov =
        input.stockQty > 0
          ? [
              createStockMovementEntry({
                ownerId: activeUid,
                product: createdProd,
                movementType: 'compra',
                quantityDelta: input.stockQty,
                balanceBefore: 0,
                balanceAfter: input.stockQty,
                operatorName: operatorDisplayName,
                operatorEmail,
                reason: 'Cadastro inicial de peça no estoque/catálogo',
              }),
            ]
          : [];
      updateLocalDb((prev) => ({
        ...prev,
        products: [createdProd, ...prev.products],
        stockMovements: [...mov, ...prev.stockMovements],
      }));
    }
    await logAudit({
      action: 'CADASTRAR_PECA',
      actionType: 'CRIADO',
      entity: 'products',
      targetLabel: `${input.name} (${input.sku})`,
      summary: `Peça "${input.name}" (${input.sku}) cadastrada com estoque ${input.stockQty}.`,
    });
  };

  const handleToggleTheme = () => {
    if (!isAuthenticated) return;
    const nextTheme: ThemeVariant =
      themeMode === 'obsidian_rubi_ouro' ? 'branco_ouro_rubi' : 'obsidian_rubi_ouro';
    void persistProfilePatch({ themeMode: nextTheme });
  };

  const handleSaveClientMeasurements = async (
    client: BoutiqueClient,
    input: {
      fitPreference: FitPreference;
      measurementHistory: ClientMeasurementEntry[];
      measurements: string;
      preferredSize: string;
    }
  ) => {
    if (!isAuthenticated) return;
    if (client.id.startsWith('note-client-')) {
      const payload = {
        recordCode: client.recordCode,
        name: client.name,
        cpfCnpj: client.cpfCnpj,
        whatsapp: client.whatsapp,
        email: client.email,
        birthDate: client.birthDate,
        address: client.address,
        preferredSize: input.preferredSize || client.preferredSize,
        preferredStyle: client.preferredStyle,
        measurements: input.measurements,
        fitPreference: input.fitPreference,
        measurementHistory: input.measurementHistory,
        creditLimit: client.creditLimit,
        status: client.status,
        notes: client.notes,
      };
      if (user) {
        await createClient(user.uid, payload);
      } else {
        updateLocalDb((prev) => ({
          ...prev,
          clients: [{ id: makeLocalId('cli'), ownerId: activeUid, ...payload }, ...prev.clients],
        }));
      }
      await logAudit({
        action: 'CADASTRAR_MEDIDAS_CLIENTE',
        actionType: 'CRIADO',
        entity: 'clients',
        targetLabel: client.name,
        summary: `Ficha de medidas e caimento (${input.fitPreference}) criada para ${client.name}.`,
      });
      return;
    }

    if (user) {
      await updateClientMeasurements(client.id, input);
    } else {
      updateLocalDb((prev) => ({
        ...prev,
        clients: prev.clients.map((c) => (c.id === client.id ? { ...c, ...input } : c)),
      }));
    }
    await logAudit({
      action: 'ATUALIZAR_MEDIDAS_CLIENTE',
      actionType: 'ATUALIZADO',
      entity: 'clients',
      entityId: client.id,
      targetLabel: client.name,
      summary: `Medidas corporais e caimento (${input.fitPreference}) atualizados para ${client.name}.`,
    });
  };

  // Master-only Staff Access Management Handlers
  const handleCreateSellerAccess = async (input: {
    name: string;
    email: string;
    password?: string;
    role?: Exclude<UserRoleMode, 'dono_gestor'>;
    pin?: string;
    commissionPercent: number;
    monthlyGoal: number;
    whatsapp: string;
    initialStatus: SellerAccessStatus;
    notes: string;
  }) => {
    if (!isMasterSession) {
      throw new Error('Apenas a Conta Mestre pode cadastrar e liberar acessos.');
    }
    const staffRole: Exclude<UserRoleMode, 'dono_gestor'> = input.role || 'vendedora';

    if (operatorSession?.authMode === 'workspace_local' && !user) {
      if (!input.password || input.password.trim().length < 6) {
        throw new Error('Defina uma senha inicial de pelo menos 6 caracteres para o login próprio.');
      }
      const created = await createWorkspaceStaff(
        {
          name: input.name,
          email: input.email,
          password: input.password,
          role: staffRole,
          pin: input.pin,
          commissionPercent: input.commissionPercent,
          monthlyGoal: input.monthlyGoal,
          whatsapp: input.whatsapp,
          status: input.initialStatus,
          notes: input.notes,
        },
        activeUid
      );
      const nextAccounts = [...sellerAccessAccounts, created];
      setSellerAccessAccounts(nextAccounts);
      saveLocalSellerAccessAccounts(nextAccounts);
      const hasSellerProfile = sellers.some(
        (s) => s.name.trim().toLowerCase() === created.name.trim().toLowerCase()
      );
      if (!hasSellerProfile && sellers.length < MAX_BOUTIQUE_SELLERS) {
        updateLocalDb((prev) => ({
          ...prev,
          sellers: [
            ...prev.sellers,
            {
              id: makeLocalId('sel'),
              ownerId: activeUid,
              name: created.name,
              role: staffRole,
              commissionPercent: created.commissionPercent,
              monthlyGoal: created.monthlyGoal,
              roomAssigned: staffRole === 'caixa' ? 'Frente de Caixa' : 'Balcão Principal',
              whatsapp: created.whatsapp,
              active: created.status === 'aprovado',
            },
          ],
        }));
      }
      await logAudit({
        action:
          created.status === 'aprovado'
            ? 'LIBERAR_ACESSO_EQUIPE'
            : 'CADASTRAR_ACESSO_PENDENTE',
        actionType: created.status === 'aprovado' ? 'APROVACAO' : 'CRIADO',
        entity: 'sellerAccess',
        targetLabel: `${created.name} (${created.email})`,
        summary: `Conta Mestre cadastrou acesso ${staffRole} para ${created.name} (${created.status}).`,
        status: 'sucesso',
      });
      return;
    }

    const payload = await createSellerAccessPayload({
      ownerId: activeUid,
      name: input.name,
      email: input.email,
      commissionPercent: input.commissionPercent,
      monthlyGoal: input.monthlyGoal,
      whatsapp: input.whatsapp,
      approvedByEmail: operatorEmail,
      initialStatus: input.initialStatus,
      existingAccountsCount: sellerAccessAccounts.length,
      notes: input.notes,
    });

    if (user) {
      const id = await createSellerAccessAccount(user.uid, payload);
      const created: AuthorizedSellerAccount = { id, ...payload };
      saveLocalSellerAccessAccounts([...sellerAccessAccounts, created]);
      const hasSellerProfile = sellers.some(
        (s) => s.name.trim().toLowerCase() === payload.name.trim().toLowerCase()
      );
      if (!hasSellerProfile && sellers.length < MAX_BOUTIQUE_SELLERS) {
        await createSeller(user.uid, {
          name: payload.name,
          role: staffRole,
          commissionPercent: payload.commissionPercent,
          monthlyGoal: payload.monthlyGoal,
          roomAssigned: 'Balcão Principal',
          whatsapp: payload.whatsapp,
          active: payload.status === 'aprovado',
        });
      }
    } else {
      const created: AuthorizedSellerAccount = { id: makeLocalId('acc'), ...payload };
      const nextAccounts = [...sellerAccessAccounts, created];
      setSellerAccessAccounts(nextAccounts);
      saveLocalSellerAccessAccounts(nextAccounts);
    }

    await logAudit({
      action:
        payload.status === 'aprovado'
          ? 'LIBERAR_ACESSO_VENDEDORA'
          : 'CADASTRAR_VENDEDORA_PENDENTE',
      actionType: payload.status === 'aprovado' ? 'APROVACAO' : 'CRIADO',
      entity: 'sellerAccess',
      targetLabel: `${payload.name} (${payload.email})`,
      summary: `Conta Mestre cadastrou ${payload.name} (${payload.email}) com status "${payload.status}".`,
      details: `Comissão ${payload.commissionPercent}% · Meta R$ ${payload.monthlyGoal}`,
      status: 'sucesso',
    });
  };

  const handleUpdateSellerAccessStatus = async (accessId: string, status: SellerAccessStatus) => {
    if (!isMasterSession) return;
    const target = sellerAccessAccounts.find((a) => a.id === accessId);
    const nowIso = status === 'aprovado' ? new Date().toISOString() : '';
    if (operatorSession?.authMode === 'workspace_local' && !user) {
      await updateWorkspaceStaff(accessId, { status }, activeUid);
    } else if (user) {
      await updateSellerAccessStatus(accessId, status, operatorEmail);
    }
    const nextAccounts = sellerAccessAccounts.map((a) =>
      a.id === accessId
        ? { ...a, status, approvedByEmail: operatorEmail, approvedAt: nowIso }
        : a
    );
    setSellerAccessAccounts(nextAccounts);
    saveLocalSellerAccessAccounts(nextAccounts);

    await logAudit({
      action: status === 'aprovado' ? 'APROVAR_VENDEDORA' : 'BLOQUEAR_VENDEDORA',
      actionType: status === 'aprovado' ? 'APROVACAO' : 'BLOQUEIO',
      entity: 'sellerAccess',
      entityId: accessId,
      targetLabel: target ? `${target.name} (${target.email})` : accessId,
      summary: `Acesso de ${target?.name || accessId} alterado para "${status.toUpperCase()}" pela Conta Mestre.`,
      status: status === 'bloqueado' ? 'alerta' : 'sucesso',
    });
  };

  const handleDeleteSellerAccess = async (accessId: string) => {
    if (!isMasterSession) return;
    const target = sellerAccessAccounts.find((a) => a.id === accessId);
    if (operatorSession?.authMode === 'workspace_local' && !user) {
      await deleteWorkspaceStaff(accessId);
    } else if (user) {
      await deleteSellerAccessAccount(accessId);
    }
    const nextAccounts = sellerAccessAccounts.filter((a) => a.id !== accessId);
    setSellerAccessAccounts(nextAccounts);
    saveLocalSellerAccessAccounts(nextAccounts);

    await logAudit({
      action: 'EXCLUIR_ACESSO_VENDEDORA',
      actionType: 'EXCLUIDO',
      entity: 'sellerAccess',
      entityId: accessId,
      targetLabel: target ? `${target.name} (${target.email})` : accessId,
      summary: `Acesso da colaboradora ${target?.name || accessId} (${target?.email || ''}) excluído pela Conta Mestre.`,
      status: 'alerta',
    });
  };

  const handleSyncOfflineQueue = async () => {
    if (!isOnline || syncingOffline) {
      if (!isOnline) {
        showToast('warn', 'Sem conexão. A fila offline será mantida com segurança.');
      }
      return;
    }
    setSyncingOffline(true);
    try {
      if (operatorSession?.authMode === 'workspace_local') {
        await saveWorkspaceStateRemote(
          buildCurrentBoutiqueState() as unknown as Record<string, unknown>
        );
      }
      const syncedCount = offlineQueue.length;
      saveOfflineQueue([]);
      setOfflineQueue([]);
      await logAudit({
        action: 'SINCRONIZAR_FILA_OFFLINE',
        actionType: 'ATUALIZADO',
        entity: 'sistema',
        summary: 'Ações armazenadas offline sincronizadas com sucesso.',
      });
      showToast(
        'success',
        syncedCount > 0
          ? `${syncedCount} ação(ões) da fila offline sincronizada(s)!`
          : 'Fila offline já estava sincronizada.'
      );
    } catch (err) {
      showToast(
        'error',
        `Erro ao sincronizar fila offline: ${err instanceof Error ? err.message : 'tente novamente.'}`
      );
    } finally {
      setSyncingOffline(false);
    }
  };

  // --- Extended Retail, Inventory, Cash Shifts, CRM & Restore Handlers ---
  const handleCreateSupplier = async (input: Omit<SupplierRecord, 'id' | 'ownerId' | 'createdAt'>) => {
    const newSup: SupplierRecord = {
      id: makeLocalId('sup'),
      ownerId: activeUid,
      createdAt: todayISO(),
      ...input,
    };
    updateLocalDb((prev) => ({ ...prev, suppliers: [newSup, ...prev.suppliers] }));
    await logAudit({
      action: 'CADASTRAR_FORNECEDOR',
      actionType: 'CRIADO',
      entity: 'suppliers',
      targetLabel: input.name,
      summary: `Fornecedor "${input.name}" cadastrado (lead time ${input.leadTimeDays}d).`,
    });
  };

  const handleCreatePurchaseOrder = async (input: {
    supplierId: string;
    expectedDeliveryDate: string;
    freightCostBRL: number;
    extraCostsBRL: number;
    lines: PurchaseOrderLine[];
    notes: string;
  }) => {
    const sup = suppliers.find((s) => s.id === input.supplierId);
    const itemsSubtotalBRL = Number(
      input.lines.reduce((sum, l) => sum + l.orderedQty * l.unitCostBRL, 0).toFixed(2)
    );
    const totalCostBRL = Number((itemsSubtotalBRL + input.freightCostBRL + input.extraCostsBRL).toFixed(2));
    const po: PurchaseOrder = {
      id: makeLocalId('po'),
      ownerId: activeUid,
      poCode: `PO-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(purchaseOrders.length + 1).padStart(3, '0')}`,
      supplierId: input.supplierId,
      supplierName: sup?.name || 'Fornecedor Boutique',
      orderDate: todayISO(),
      expectedDeliveryDate: input.expectedDeliveryDate || todayISO(),
      status: 'enviado',
      freightCostBRL: input.freightCostBRL,
      extraCostsBRL: input.extraCostsBRL,
      subtotalCostBRL: itemsSubtotalBRL,
      totalCostBRL,
      lines: input.lines,
      receipts: [],
      notes: input.notes,
    };
    updateLocalDb((prev) => ({ ...prev, purchaseOrders: [po, ...prev.purchaseOrders] }));
    await logAudit({
      action: 'EMITIR_PEDIDO_COMPRA',
      actionType: 'CRIADO',
      entity: 'purchaseOrders',
      targetLabel: po.poCode,
      summary: `Pedido de compra ${po.poCode} (${po.supplierName}) emitido no valor total de R$ ${po.totalCostBRL.toFixed(2)}.`,
    });
  };

  const handleReceivePurchaseOrder = async (params: {
    poId: string;
    freightAppliedBRL: number;
    receivedByProductId: Record<string, number>;
    notes: string;
  }) => {
    const po = purchaseOrders.find((p) => p.id === params.poId);
    if (!po) throw new Error('Pedido de compra não encontrado.');
    const totalUnitsNow = Object.values(params.receivedByProductId).reduce(
      (sum, q) => sum + Math.max(0, Math.floor(q)),
      0
    );
    if (totalUnitsNow <= 0) {
      throw new Error('Informe ao menos 1 unidade recebida.');
    }
    const freightPerUnit = params.freightAppliedBRL / totalUnitsNow;
    const newMovs: StockMovementEntry[] = [];
    let batchCostBRL = 0;

    updateLocalDb((prev) => {
      const updatedProducts = prev.products.map((prod) => {
        const recQty = Math.max(0, Math.floor(params.receivedByProductId[prod.id] || 0));
        if (recQty <= 0) return prod;
        const poLine = po.lines.find((l) => l.productId === prod.id);
        const unitBaseCost = poLine?.unitCostBRL ?? prod.costPrice;
        const unitCostWithFreight = Number((unitBaseCost + freightPerUnit).toFixed(2));
        batchCostBRL += recQty * unitCostWithFreight;
        const nextAvgCost = recalculateWeightedAverageCost({
          currentQty: prod.stockQty,
          currentUnitCost: prod.avgCostPrice ?? prod.costPrice,
          receivedQty: recQty,
          receivedUnitCostWithFreight: unitCostWithFreight,
        });
        const nextQty = prod.stockQty + recQty;
        newMovs.push(
          createStockMovementEntry({
            ownerId: activeUid,
            product: prod,
            movementType: 'compra',
            quantityDelta: recQty,
            balanceBefore: prod.stockQty,
            balanceAfter: nextQty,
            unitCostBRL: unitCostWithFreight,
            operatorName: operatorDisplayName,
            operatorEmail,
            reason: `Recebimento ${po.poCode} (frete rateado R$ ${freightPerUnit.toFixed(2)}/un) · ${params.notes}`.trim(),
            relatedRef: po.poCode,
          })
        );
        return {
          ...prod,
          stockQty: nextQty,
          costPrice: unitBaseCost,
          avgCostPrice: nextAvgCost,
        };
      });

      const updatedPOs = prev.purchaseOrders.map((cur) => {
        if (cur.id !== po.id) return cur;
        const updatedLines = cur.lines.map((line) => {
          const recNow = Math.max(0, Math.floor(params.receivedByProductId[line.productId] || 0));
          return {
            ...line,
            receivedQty: Math.min(line.orderedQty, line.receivedQty + recNow),
          };
        });
        const allComplete = updatedLines.every((l) => l.receivedQty >= l.orderedQty);
        const receiptEntry = {
          id: makeLocalId('rcp'),
          receivedAt: new Date().toISOString(),
          operatorName: operatorDisplayName,
          freightAppliedBRL: params.freightAppliedBRL,
          itemsReceived: Object.entries(params.receivedByProductId)
            .filter(([, q]) => q > 0)
            .map(([productId, qty]) => {
              const lineMatch = cur.lines.find((l) => l.productId === productId);
              return {
                productId,
                qty: Math.floor(qty),
                effectiveUnitCostBRL: Number(
                  ((lineMatch?.unitCostBRL ?? 0) + freightPerUnit).toFixed(2)
                ),
              };
            }),
          notes: params.notes,
        };
        return {
          ...cur,
          lines: updatedLines,
          status: allComplete ? ('recebido_total' as const) : ('recebido_parcial' as const),
          receipts: [...cur.receipts, receiptEntry],
        };
      });

      const payableTx: FinancialTransaction = {
        id: makeLocalId('trx'),
        ownerId: activeUid,
        type: 'despesa',
        costType: 'variavel',
        category: 'Compra de Mercadoria (Fornecedor)',
        description: `Recebimento ${po.poCode} — ${po.supplierName} (${totalUnitsNow} un.)`,
        counterparty: po.supplierName,
        sellerName: '',
        accountId: accounts[0]?.id || '',
        noteId: '',
        installmentId: '',
        amount: Number(batchCostBRL.toFixed(2)),
        dueDate: todayISO(),
        paidDate: '',
        status: 'pendente',
      };

      return {
        ...prev,
        products: updatedProducts,
        purchaseOrders: updatedPOs,
        stockMovements: [...newMovs, ...prev.stockMovements],
        transactions: [payableTx, ...prev.transactions],
      };
    });

    await logAudit({
      action: 'RECEBER_PEDIDO_COMPRA',
      actionType: 'CRIADO',
      entity: 'purchaseOrders',
      entityId: po.id,
      targetLabel: po.poCode,
      summary: `Recebimento de ${totalUnitsNow} peça(s) do pedido ${po.poCode} (${po.supplierName}) com custo médio recalculado.`,
    });
  };

  const handleStartPhysicalCount = async (blindMode: boolean, countNotes: string) => {
    const session = createPhysicalCountSession({
      ownerId: activeUid,
      products,
      operatorName: operatorDisplayName,
      blindMode,
      notes: countNotes,
    });
    updateLocalDb((prev) => ({ ...prev, physicalCounts: [session, ...prev.physicalCounts] }));
    await logAudit({
      action: 'INICIAR_INVENTARIO_FISICO',
      actionType: 'CRIADO',
      entity: 'physicalCounts',
      targetLabel: session.countCode,
      summary: `Inventário ${session.countCode} iniciado (${blindMode ? 'Contagem Cega' : 'Guiada'}).`,
    });
  };

  const handleUpdatePhysicalCountItem = async (countId: string, productId: string, countedQty: number) => {
    updateLocalDb((prev) => ({
      ...prev,
      physicalCounts: prev.physicalCounts.map((cnt) => {
        if (cnt.id !== countId) return cnt;
        const nextItems = cnt.items.map((it) =>
          it.productId === productId
            ? { ...it, countedQty: Math.max(0, Math.floor(countedQty)), delta: Math.max(0, Math.floor(countedQty)) - it.systemQty }
            : it
        );
        return {
          ...cnt,
          items: nextItems,
          totalDivergenceUnits: nextItems.reduce((s, it) => s + Math.abs(it.delta), 0),
        };
      }),
    }));
  };

  const handleApplyPhysicalCount = async (countId: string) => {
    const target = physicalCounts.find((c) => c.id === countId);
    if (!target || target.status === 'concluida') return;
    const adjMovs: StockMovementEntry[] = [];
    updateLocalDb((prev) => {
      const updatedProducts = prev.products.map((p) => {
        const line = target.items.find((it) => it.productId === p.id);
        if (!line || line.countedQty === p.stockQty) return p;
        const delta = line.countedQty - p.stockQty;
        adjMovs.push(
          createStockMovementEntry({
            ownerId: activeUid,
            product: p,
            movementType: 'ajuste',
            quantityDelta: delta,
            balanceBefore: p.stockQty,
            balanceAfter: line.countedQty,
            operatorName: operatorDisplayName,
            operatorEmail,
            reason: `Inventário físico ${target.countCode}`,
            relatedRef: target.countCode,
          })
        );
        return { ...p, stockQty: line.countedQty };
      });
      return {
        ...prev,
        products: updatedProducts,
        stockMovements: [...adjMovs, ...prev.stockMovements],
        physicalCounts: prev.physicalCounts.map((c) =>
          c.id === countId
            ? {
                ...c,
                status: 'concluida' as const,
                items: c.items.map((it) => ({ ...it, applied: true })),
              }
            : c
        ),
      };
    });
    await logAudit({
      action: 'APLICAR_INVENTARIO_FISICO',
      actionType: 'ATUALIZADO',
      entity: 'physicalCounts',
      entityId: countId,
      targetLabel: target.countCode,
      summary: `Inventário ${target.countCode} aplicado ao estoque (${adjMovs.length} ajuste(s)).`,
    });
  };

  const handleCreateReservation = async (input: {
    productId: string;
    quantity: number;
    clientId: string;
    clientName: string;
    hoursValid: number;
    notes: string;
  }) => {
    const prod = products.find((p) => p.id === input.productId);
    if (!prod) throw new Error('Peça não encontrada.');
    const avail = computeProductAvailableStock(prod, stockReservations).availableQty;
    if (input.quantity > avail) {
      throw new Error(`Saldo disponível insuficiente para reserva (${avail} un. livres).`);
    }
    const now = new Date();
    const expires = new Date(now.getTime() + Math.max(1, input.hoursValid) * 3_600_000);
    const res: StockReservation = {
      id: makeLocalId('res'),
      ownerId: activeUid,
      productId: prod.id,
      sku: prod.sku,
      productName: prod.name,
      quantity: input.quantity,
      clientId: input.clientId,
      clientName: input.clientName,
      sellerName: operatorDisplayName,
      reservedAt: now.toISOString(),
      expiresAt: expires.toISOString(),
      status: 'ativa',
      notes: input.notes,
    };
    updateLocalDb((prev) => ({ ...prev, stockReservations: [res, ...prev.stockReservations] }));
    await logAudit({
      action: 'RESERVAR_PECA',
      actionType: 'CRIADO',
      entity: 'stockReservations',
      targetLabel: `${prod.name} · ${input.clientName}`,
      summary: `Reserva de ${input.quantity}x ${prod.name} (${prod.size}) por ${input.hoursValid}h para ${input.clientName}.`,
    });
  };

  const handleUpdateReservationStatus = async (
    reservationId: string,
    status: StockReservation['status']
  ) => {
    updateLocalDb((prev) => ({
      ...prev,
      stockReservations: prev.stockReservations.map((r) =>
        r.id === reservationId ? { ...r, status } : r
      ),
    }));
    await logAudit({
      action: 'ATUALIZAR_RESERVA',
      actionType: 'ATUALIZADO',
      entity: 'stockReservations',
      entityId: reservationId,
      summary: `Status da reserva atualizado para "${status}".`,
    });
  };

  const handleCreateProductKit = async (input: {
    kitSku: string;
    name: string;
    items: { productId: string; quantity: number }[];
    kitSalePrice: number;
  }) => {
    const kitItems = input.items.map((it) => {
      const prod = products.find((p) => p.id === it.productId);
      return {
        productId: it.productId,
        sku: prod?.sku || '',
        productName: prod?.name || 'Peça',
        quantity: it.quantity,
        unitSalePrice: prod?.salePrice || 0,
      };
    });
    const regularPriceTotal = Number(
      kitItems.reduce((sum, item) => sum + item.unitSalePrice * item.quantity, 0).toFixed(2)
    );
    const kit: ProductKit = {
      id: makeLocalId('kit'),
      ownerId: activeUid,
      kitSku: input.kitSku.trim().toUpperCase(),
      name: input.name.trim(),
      items: kitItems.map(({ unitSalePrice: _unit, ...rest }) => rest),
      regularPriceTotal,
      kitSalePrice: Number(input.kitSalePrice.toFixed(2)),
      active: true,
      createdAt: new Date().toISOString(),
    };
    updateLocalDb((prev) => ({ ...prev, productKits: [kit, ...prev.productKits] }));
    await logAudit({
      action: 'CRIAR_KIT_COMBO',
      actionType: 'CRIADO',
      entity: 'productKits',
      targetLabel: kit.name,
      summary: `Kit "${kit.name}" (${kit.kitSku}) criado por R$ ${kit.kitSalePrice.toFixed(2)}.`,
    });
  };

  const handleToggleProductKit = async (kitId: string, active: boolean) => {
    updateLocalDb((prev) => ({
      ...prev,
      productKits: prev.productKits.map((k) => (k.id === kitId ? { ...k, active } : k)),
    }));
  };

  const handleRecordReturnExchange = async (input: {
    originalSale: SaleTransactionRecord;
    type: 'troca' | 'devolucao';
    resolution: 'credito_loja' | 'reembolso' | 'troca_peca';
    returnedItems: ReturnedSaleItem[];
    reason: string;
  }) => {
    const sellerObj = sellers.find(
      (s) => s.name.trim().toLowerCase() === input.originalSale.sellerName.trim().toLowerCase()
    );
    const totals = calculateReturnExchangeTotals({
      originalSale: input.originalSale,
      returnedItems: input.returnedItems,
      sellerCommissionPercent: sellerObj?.commissionPercent ?? profile?.defaultCommissionPercent ?? 5,
    });
    const entry: SaleReturnExchange = {
      id: makeLocalId('ret'),
      ownerId: activeUid,
      returnCode: `DEV-${Date.now().toString(36).slice(-4).toUpperCase()}`,
      originalSaleId: input.originalSale.id,
      originalSaleCode: input.originalSale.saleCode,
      clientId: input.originalSale.clientId,
      clientName: input.originalSale.clientName,
      sellerName: input.originalSale.sellerName,
      type: input.type,
      resolution: input.resolution,
      returnedItems: input.returnedItems,
      totalReturnedBRL: totals.totalReturnedBRL,
      commissionDeductedBRL: totals.commissionDeductedBRL,
      operatorName: operatorDisplayName,
      reason: input.reason,
      createdAt: new Date().toISOString(),
    };

    const movs: StockMovementEntry[] = [];
    updateLocalDb((prev) => {
      const updatedProducts = prev.products.map((p) => {
        const retItemsForProd = input.returnedItems.filter((it) => it.productId === p.id);
        if (retItemsForProd.length === 0) return p;
        let currentQty = p.stockQty;
        retItemsForProd.forEach((it) => {
          if (it.condition === 'revenda') {
            const afterQty = currentQty + it.quantity;
            movs.push(
              createStockMovementEntry({
                ownerId: activeUid,
                product: p,
                movementType: input.type,
                quantityDelta: it.quantity,
                balanceBefore: currentQty,
                balanceAfter: afterQty,
                operatorName: operatorDisplayName,
                operatorEmail,
                reason: `${input.type === 'troca' ? 'Troca' : 'Devolução'} (${input.originalSale.saleCode}): ${input.reason}`,
                relatedRef: input.originalSale.saleCode,
              })
            );
            currentQty = afterQty;
          } else {
            movs.push(
              createStockMovementEntry({
                ownerId: activeUid,
                product: p,
                movementType: 'avaria',
                quantityDelta: 0,
                balanceBefore: currentQty,
                balanceAfter: currentQty,
                operatorName: operatorDisplayName,
                operatorEmail,
                reason: `Avaria em ${input.type} (${input.originalSale.saleCode}): ${input.reason}`,
                relatedRef: input.originalSale.saleCode,
              })
            );
          }
        });
        return { ...p, stockQty: currentQty };
      });

      const nextCredits =
        input.resolution === 'credito_loja'
          ? [
              {
                id: makeLocalId('crd'),
                ownerId: activeUid,
                clientId: input.originalSale.clientId,
                clientName: input.originalSale.clientName,
                type: 'credito' as const,
                amountBRL: totals.totalReturnedBRL,
                originRef: `RET-${input.originalSale.saleCode}`,
                notes: `${input.type === 'troca' ? 'Troca' : 'Devolução'}: ${input.reason}`,
                createdAt: new Date().toISOString(),
              },
              ...prev.storeCredits,
            ]
          : prev.storeCredits;

      const nextTx =
        input.resolution === 'reembolso'
          ? [
              {
                id: makeLocalId('trx'),
                ownerId: activeUid,
                type: 'despesa' as const,
                costType: 'variavel' as const,
                category: 'Estorno & Reembolso de Venda',
                description: `Reembolso ${input.originalSale.saleCode} (${input.originalSale.clientName})`,
                counterparty: input.originalSale.clientName,
                sellerName: input.originalSale.sellerName,
                accountId: accounts[0]?.id || '',
                noteId: '',
                installmentId: '',
                amount: totals.totalReturnedBRL,
                dueDate: todayISO(),
                paidDate: todayISO(),
                status: 'pago' as const,
              },
              ...prev.transactions,
            ]
          : prev.transactions;

      return {
        ...prev,
        products: updatedProducts,
        stockMovements: [...movs, ...prev.stockMovements],
        salesReturns: [entry, ...prev.salesReturns],
        storeCredits: nextCredits,
        transactions: nextTx,
      };
    });

    await logAudit({
      action: input.type === 'troca' ? 'REGISTRAR_TROCA' : 'REGISTRAR_DEVOLUCAO',
      actionType: 'ESTORNO',
      entity: 'salesReturns',
      targetLabel: `${input.originalSale.saleCode} · ${input.originalSale.clientName}`,
      summary: `${input.type.toUpperCase()} de R$ ${totals.totalReturnedBRL.toFixed(2)} (${input.resolution}) · comissão deduzida R$ ${totals.commissionDeductedBRL.toFixed(2)}.`,
      status: 'alerta',
    });
  };

  const handleOpenCashShift = async (openingFloatBRL: number, shiftNotes: string) => {
    const newShift: CashRegisterShift = {
      id: makeLocalId('shf'),
      ownerId: activeUid,
      shiftCode: `CX-${todayISO().replace(/-/g, '')}-${String(cashShifts.length + 1).padStart(2, '0')}`,
      operatorName: operatorDisplayName,
      openedAt: new Date().toISOString(),
      closedAt: '',
      status: 'aberto',
      openingFloatBRL,
      movements: [],
      expectedCashBRL: openingFloatBRL,
      expectedPixBRL: 0,
      expectedDebitBRL: 0,
      expectedCreditBRL: 0,
      countedCashBRL: 0,
      countedPixBRL: 0,
      countedDebitBRL: 0,
      countedCreditBRL: 0,
      divergenceTotalBRL: 0,
      notes: shiftNotes,
    };
    updateLocalDb((prev) => ({ ...prev, cashShifts: [newShift, ...prev.cashShifts] }));
    await logAudit({
      action: 'ABRIR_TURNO_CAIXA',
      actionType: 'CRIADO',
      entity: 'cashShifts',
      summary: `Turno de caixa aberto com fundo de troco R$ ${openingFloatBRL.toFixed(2)} por ${operatorDisplayName}.`,
    });
  };

  const handleAddCashShiftMovement = async (
    shiftId: string,
    type: 'suprimento' | 'sangria',
    amountBRL: number,
    reason: string
  ) => {
    updateLocalDb((prev) => ({
      ...prev,
      cashShifts: prev.cashShifts.map((s) => {
        if (s.id !== shiftId) return s;
        const mov = {
          id: makeLocalId('cmv'),
          type,
          amountBRL,
          reason,
          operatorName: operatorDisplayName,
          occurredAt: new Date().toISOString(),
        };
        const delta = type === 'suprimento' ? amountBRL : -amountBRL;
        return {
          ...s,
          movements: [...s.movements, mov],
          expectedCashBRL: Number((s.expectedCashBRL + delta).toFixed(2)),
        };
      }),
    }));
    await logAudit({
      action: type === 'sangria' ? 'REGISTRAR_SANGRIA' : 'REGISTRAR_SUPRIMENTO',
      actionType: type === 'sangria' ? 'BAIXA' : 'CRIADO',
      entity: 'cashShifts',
      entityId: shiftId,
      summary: `${type.toUpperCase()} de R$ ${amountBRL.toFixed(2)} no caixa (${reason}).`,
      status: type === 'sangria' ? 'alerta' : 'sucesso',
    });
  };

  const handleCloseCashShift = async (params: {
    shiftId: string;
    countedCashBRL: number;
    countedPixBRL: number;
    countedDebitBRL: number;
    countedCreditBRL: number;
    notes: string;
  }) => {
    const target = cashShifts.find((s) => s.id === params.shiftId);
    if (!target) return;
    const expectedTotal =
      target.expectedCashBRL + target.expectedPixBRL + target.expectedDebitBRL + target.expectedCreditBRL;
    const countedTotal =
      params.countedCashBRL +
      params.countedPixBRL +
      params.countedDebitBRL +
      params.countedCreditBRL;
    const divergenceTotalBRL = Number((countedTotal - expectedTotal).toFixed(2));

    updateLocalDb((prev) => ({
      ...prev,
      cashShifts: prev.cashShifts.map((s) =>
        s.id === params.shiftId
          ? {
              ...s,
              closedAt: new Date().toISOString(),
              countedCashBRL: params.countedCashBRL,
              countedPixBRL: params.countedPixBRL,
              countedDebitBRL: params.countedDebitBRL,
              countedCreditBRL: params.countedCreditBRL,
              divergenceTotalBRL,
              status: 'fechado' as const,
              notes: [s.notes, params.notes].filter(Boolean).join(' · '),
            }
          : s
      ),
    }));
    await logAudit({
      action: 'FECHAR_TURNO_CAIXA',
      actionType: 'APROVACAO',
      entity: 'cashShifts',
      entityId: params.shiftId,
      summary: `Turno fechado por ${operatorDisplayName}. Esperado R$ ${expectedTotal.toFixed(2)} · Contado R$ ${countedTotal.toFixed(2)} · Divergência R$ ${divergenceTotalBRL.toFixed(2)}.`,
      status: Math.abs(divergenceTotalBRL) > 0.01 ? 'alerta' : 'sucesso',
    });
  };

  const handleCreateReconciliation = async (
    input: Omit<AcquirerReconciliation, 'id' | 'ownerId' | 'status'>
  ) => {
    const div = Number((input.netReceivedBRL - (input.grossStatementBRL - input.feeBRL)).toFixed(2));
    const entry: AcquirerReconciliation = {
      id: makeLocalId('recn'),
      ownerId: activeUid,
      ...input,
      status: Math.abs(div) <= 0.5 ? 'conciliado' : 'divergente',
    };
    updateLocalDb((prev) => ({ ...prev, reconciliations: [entry, ...prev.reconciliations] }));
    await logAudit({
      action: 'CONCILIAR_MAQUININHA_PIX',
      actionType: 'CRIADO',
      entity: 'reconciliations',
      targetLabel: input.acquirerName,
      summary: `Conciliação ${input.acquirerName} (${input.date}): extrato R$ ${input.grossStatementBRL.toFixed(2)} · líquido R$ ${input.netReceivedBRL.toFixed(2)}.`,
    });
  };

  const handleCreateRecurringEntry = async (
    input: Omit<RecurringFinancialEntry, 'id' | 'ownerId' | 'lastGeneratedMonth'>
  ) => {
    const rec: RecurringFinancialEntry = {
      id: makeLocalId('rcr'),
      ownerId: activeUid,
      lastGeneratedMonth: '',
      ...input,
    };
    updateLocalDb((prev) => ({ ...prev, recurringEntries: [rec, ...prev.recurringEntries] }));
  };

  const handleGenerateRecurringForMonth = async (entryId: string) => {
    const rec = recurringEntries.find((r) => r.id === entryId);
    if (!rec) return;
    const monthKey = todayISO().slice(0, 7);
    const dueDate = `${monthKey}-${String(Math.min(28, Math.max(1, rec.dayOfMonth))).padStart(2, '0')}`;
    const newTx: FinancialTransaction = {
      id: makeLocalId('trx'),
      ownerId: activeUid,
      type: rec.type,
      costType: rec.costType,
      category: rec.category,
      description: `${rec.description} (${monthKey})`,
      counterparty: rec.counterparty,
      sellerName: '',
      accountId: rec.accountId || accounts[0]?.id || '',
      noteId: '',
      installmentId: '',
      amount: rec.amount,
      dueDate,
      paidDate: '',
      status: 'pendente',
    };
    updateLocalDb((prev) => ({
      ...prev,
      transactions: [newTx, ...prev.transactions],
      recurringEntries: prev.recurringEntries.map((r) =>
        r.id === entryId ? { ...r, lastGeneratedMonth: monthKey } : r
      ),
    }));
  };

  const handleToggleRecurringEntry = async (entryId: string, active: boolean) => {
    updateLocalDb((prev) => ({
      ...prev,
      recurringEntries: prev.recurringEntries.map((r) => (r.id === entryId ? { ...r, active } : r)),
    }));
  };

  const handleAddStoreCredit = async (input: {
    clientId: string;
    clientName: string;
    type: 'credito' | 'debito';
    amountBRL: number;
    originRef: string;
    notes: string;
  }) => {
    const entry: StoreCreditEntry = {
      id: makeLocalId('crd'),
      ownerId: activeUid,
      ...input,
      createdAt: new Date().toISOString(),
    };
    updateLocalDb((prev) => ({ ...prev, storeCredits: [entry, ...prev.storeCredits] }));
    await logAudit({
      action: input.type === 'credito' ? 'LANCAR_CREDITO_LOJA' : 'ABATER_CREDITO_LOJA',
      actionType: input.type === 'credito' ? 'CRIADO' : 'BAIXA',
      entity: 'storeCredits',
      targetLabel: input.clientName,
      summary: `${input.type.toUpperCase()} em loja de R$ ${input.amountBRL.toFixed(2)} para ${input.clientName}.`,
    });
  };

  const handleIssueGiftCard = async (input: {
    code: string;
    initialAmountBRL: number;
    recipientName: string;
    purchaserName: string;
    expiresAt: string;
  }) => {
    const card: GiftCardRecord = {
      id: makeLocalId('gfc'),
      ownerId: activeUid,
      code: input.code.trim().toUpperCase(),
      initialAmountBRL: input.initialAmountBRL,
      balanceBRL: input.initialAmountBRL,
      recipientName: input.recipientName.trim(),
      purchaserName: input.purchaserName.trim(),
      expiresAt: input.expiresAt,
      status: 'ativo',
      createdAt: new Date().toISOString(),
    };
    updateLocalDb((prev) => ({ ...prev, giftCards: [card, ...prev.giftCards] }));
    await logAudit({
      action: 'EMITIR_VALE_PRESENTE',
      actionType: 'CRIADO',
      entity: 'giftCards',
      targetLabel: card.code,
      summary: `Vale-presente ${card.code} emitido no valor de R$ ${card.initialAmountBRL.toFixed(2)} para ${card.recipientName || 'Portador'}.`,
    });
  };

  const handleCreateWishlistItem = async (input: {
    clientId: string;
    clientName: string;
    clientWhatsapp: string;
    desiredBrand: string;
    desiredDescription: string;
    desiredSize: string;
    desiredColor: string;
  }) => {
    const item: WishlistItem = {
      id: makeLocalId('wsh'),
      ownerId: activeUid,
      ...input,
      notifiedOnRestock: false,
      createdAt: new Date().toISOString(),
    };
    updateLocalDb((prev) => ({ ...prev, wishlistItems: [item, ...prev.wishlistItems] }));
  };

  const handleMarkWishlistNotified = async (wishlistId: string) => {
    updateLocalDb((prev) => ({
      ...prev,
      wishlistItems: prev.wishlistItems.map((w) =>
        w.id === wishlistId ? { ...w, notifiedOnRestock: true } : w
      ),
    }));
  };

  const handleUpdateClientLgpd = async (
    client: BoutiqueClient,
    patch: {
      lgpdOptInWhatsapp: boolean;
      lgpdOptInEmail: boolean;
      lgpdConsentDate?: string;
      lgpdRetentionUntil?: string;
      anonymize?: boolean;
    }
  ) => {
    const updatedFields: Partial<BoutiqueClient> = patch.anonymize
      ? {
          name: `Cliente Anonimizada #${client.recordCode || client.id.slice(-4)}`,
          cpfCnpj: '',
          whatsapp: '',
          email: '',
          address: '',
          birthDate: '',
          measurements: '',
          notes: 'Dados pessoais anonimizados a pedido LGPD.',
          status: 'inativo',
          lgpdOptInWhatsapp: false,
          lgpdOptInEmail: false,
          lgpdConsentDate: todayISO(),
        }
      : {
          lgpdOptInWhatsapp: patch.lgpdOptInWhatsapp,
          lgpdOptInEmail: patch.lgpdOptInEmail,
          lgpdConsentDate: patch.lgpdConsentDate || todayISO(),
          lgpdRetentionUntil: patch.lgpdRetentionUntil || client.lgpdRetentionUntil || '',
        };
    updateLocalDb((prev) => ({
      ...prev,
      clients: prev.clients.map((c) => (c.id === client.id ? { ...c, ...updatedFields } : c)),
    }));
    await logAudit({
      action: patch.anonymize ? 'ANONIMIZAR_CLIENTE_LGPD' : 'ATUALIZAR_LGPD_CLIENTE',
      actionType: patch.anonymize ? 'EXCLUIDO' : 'ATUALIZADO',
      entity: 'clients',
      entityId: client.id,
      targetLabel: client.name,
      summary: patch.anonymize
        ? `Dados pessoais da ficha ${client.recordCode} anonimizados conforme LGPD.`
        : `Preferências LGPD atualizadas para ${client.name}.`,
      status: patch.anonymize ? 'alerta' : 'sucesso',
    });
  };

  const handleRequestApproval = async (
    input: Omit<ApprovalRequest, 'id' | 'ownerId' | 'status' | 'createdAt'>
  ) => {
    const req: ApprovalRequest = {
      id: makeLocalId('apr'),
      ownerId: activeUid,
      ...input,
      status: 'pendente',
      createdAt: new Date().toISOString(),
    };
    updateLocalDb((prev) => ({ ...prev, approvalRequests: [req, ...prev.approvalRequests] }));
    await logAudit({
      action: 'SOLICITAR_ALCADA_APROVACAO',
      actionType: 'APROVACAO',
      entity: 'approvalRequests',
      targetLabel: input.summary,
      summary: `Solicitação de alçada (${input.requestType}) enviada por ${input.requestedByName}: ${input.summary}.`,
      status: 'alerta',
    });
  };

  const handleResolveApproval = async (approvalId: string, decision: 'aprovado' | 'rejeitado') => {
    const target = approvalRequests.find((a) => a.id === approvalId);
    updateLocalDb((prev) => ({
      ...prev,
      approvalRequests: prev.approvalRequests.map((a) =>
        a.id === approvalId
          ? {
              ...a,
              status: decision,
              reviewedBy: operatorEmail,
              reviewedAt: new Date().toISOString(),
            }
          : a
      ),
    }));
    await logAudit({
      action: decision === 'aprovado' ? 'APROVAR_ALCADA' : 'REJEITAR_ALCADA',
      actionType: decision === 'aprovado' ? 'APROVACAO' : 'BLOQUEIO',
      entity: 'approvalRequests',
      entityId: approvalId,
      targetLabel: target?.summary || approvalId,
      summary: `Solicitação "${target?.requestType || approvalId}" marcada como ${decision.toUpperCase()} pela gestão.`,
      status: decision === 'aprovado' ? 'sucesso' : 'alerta',
    });
  };

  const handleCreatePromoCampaign = async (input: Omit<PromoCampaign, 'id' | 'ownerId'>) => {
    const camp: PromoCampaign = {
      id: makeLocalId('prm'),
      ownerId: activeUid,
      ...input,
    };
    updateLocalDb((prev) => ({ ...prev, promoCampaigns: [camp, ...prev.promoCampaigns] }));
  };

  const handleTogglePromoCampaign = async (campaignId: string, active: boolean) => {
    updateLocalDb((prev) => ({
      ...prev,
      promoCampaigns: prev.promoCampaigns.map((c) => (c.id === campaignId ? { ...c, active } : c)),
    }));
  };

  const handleApplyRestoredState = async (
    nextState: LocalBoutiqueState,
    report: BackupRestoreReport
  ) => {
    const auditEntry = buildLocalAuditEntry(activeUid || 'workspace_boutique', {
      actorName: operatorDisplayName,
      actorEmail: operatorEmail,
      actorRole: activeRole,
      action: 'RESTAURAR_BACKUP_COFRE',
      actionType: 'APROVACAO',
      entity: 'backup',
      summary: `Restauração (${report.mode}) aplicada com ${report.totalAfterRecords} registro(s). Snapshot rollback: ${report.rollbackSnapshotId}.`,
      status: 'sucesso',
    });
    const finalState: LocalBoutiqueState = {
      ...normalizeLocalBoutiqueState(
        nextState,
        activeUid || 'workspace_boutique',
        operatorEmail,
        operatorDisplayName
      ),
      auditLogs: [auditEntry, ...nextState.auditLogs].slice(0, 400),
    };
    saveLocalBoutiqueState(finalState);
    hydrateFromBoutiqueState(finalState);
    setLastRollbackMeta(getLastRollbackSnapshotMeta(backupScopeId));
    if (operatorSession?.authMode === 'workspace_local') {
      await saveWorkspaceStateRemote(finalState as unknown as Record<string, unknown>);
    }
  };

  const handleRollbackLastRestore = async () => {
    const snapshot = loadRollbackSnapshotState(backupScopeId);
    if (!snapshot) {
      throw new Error('Nenhum ponto de rollback pré-restauração encontrado.');
    }
    const auditEntry = buildLocalAuditEntry(activeUid || 'workspace_boutique', {
      actorName: operatorDisplayName,
      actorEmail: operatorEmail,
      actorRole: activeRole,
      action: 'ROLLBACK_BACKUP_ANTERIOR',
      actionType: 'ESTORNO',
      entity: 'backup',
      summary: `Estado revertido ao snapshot automático "${snapshot.id}" (${snapshot.reason}).`,
      status: 'alerta',
    });
    const rolled: LocalBoutiqueState = {
      ...normalizeLocalBoutiqueState(
        snapshot.state,
        activeUid || 'workspace_boutique',
        operatorEmail,
        operatorDisplayName
      ),
      auditLogs: [auditEntry, ...(snapshot.state.auditLogs || [])].slice(0, 400),
    };
    saveLocalBoutiqueState(rolled);
    hydrateFromBoutiqueState(rolled);
    if (operatorSession?.authMode === 'workspace_local') {
      await saveWorkspaceStateRemote(rolled as unknown as Record<string, unknown>);
    }
  };

  const handleSeedSampleFromHub = async (): Promise<boolean> => {
    if (!isMasterSession || !capabilities.canSeedModelData) {
      showToast('error', 'Somente a Conta Mestre pode gerar dados modelo.', 'seed-boutique');
      return false;
    }
    if (seedingRef.current) {
      return false;
    }
    seedingRef.current = true;
    setSeeding(true);
    try {
      const scopeUid = activeUid || 'workspace_boutique';
      // Ensure Master immediately sees all seeded data without stale seller filter hiding KPIs
      setSellerFilter(ALL_SELLERS_FILTER);

      if (user) {
        const cloudResult = await seedSamplePortfolio(user.uid);
        await seedLocalAttendanceSample(user.uid);
        if (
          cloudResult.clients === 0 ||
          cloudResult.products === 0 ||
          cloudResult.notes === 0 ||
          cloudResult.transactions === 0
        ) {
          throw new Error(
            'A base em nuvem retornou contadores zerados após o carregamento dos dados modelo.'
          );
        }
        showToast(
          'success',
          `Dados modelo carregados: ${cloudResult.clients} clientes, ${cloudResult.products} peças, ${cloudResult.notes} notas e ${cloudResult.transactions} lançamentos.`,
          'seed-boutique'
        );
        return true;
      }

      // Local / Workspace mode: build seed + audit entry in ONE atomic transition
      const baseState =
        latestLocalDbRef.current ||
        loadLocalBoutiqueState(scopeUid, operatorEmail, operatorDisplayName);
      const seededState = buildLocalSeedState(baseState, scopeUid);
      const countsBeforeAudit = getSeedVerificationCounts(seededState);
      const auditEntry = buildLocalAuditEntry(scopeUid, {
        actorName: operatorDisplayName,
        actorEmail: operatorEmail,
        actorRole: activeRole,
        action: 'POPULAR_BASE_MODELO',
        actionType: 'CRIADO',
        entity: 'sistema',
        summary: `Dados modelo completos gerados: ${countsBeforeAudit.clients} clientes, ${countsBeforeAudit.products} SKUs (${countsBeforeAudit.stockUnits} un.), ${countsBeforeAudit.notes} notas, ${countsBeforeAudit.saleRecords} vendas, ${countsBeforeAudit.receipts} recebimentos.`,
      });
      const finalState = normalizeLocalBoutiqueState(
        {
          ...seededState,
          auditLogs: [auditEntry, ...seededState.auditLogs].slice(0, 400),
        },
        scopeUid,
        operatorEmail,
        operatorDisplayName
      );

      localMutationVersionRef.current += 1;
      latestLocalDbRef.current = finalState;
      const savedOk = saveLocalBoutiqueState(finalState);
      if (!savedOk) {
        throw new Error(
          'Armazenamento local cheio! Não foi possível persistir os dados modelo. Limpe snapshots antigos no Hub de Backups.'
        );
      }

      // Update React UI synchronously so OverviewDashboard / SalesReceiptsView never stay at R$ 0,00
      hydrateFromBoutiqueState(finalState);
      await seedLocalAttendanceSample(scopeUid);

      if (operatorSession?.authMode === 'workspace_local' && isOnline) {
        await saveWorkspaceStateRemote(finalState as unknown as Record<string, unknown>).catch(() => {
          const nextQueue = enqueueOfflineAction({
            actionType: 'SYNC_WORKSPACE_STATE',
            entity: 'workspaceState',
            summary: 'Base modelo gerada localmente; sincronizar quando online.',
            payload: { timestamp: new Date().toISOString() },
          });
          setOfflineQueue(nextQueue);
        });
      }

      const counts = getSeedVerificationCounts(finalState);
      if (
        counts.clients <= 0 ||
        counts.products <= 0 ||
        counts.stockUnits <= 0 ||
        counts.notes <= 0 ||
        counts.saleRecords <= 0 ||
        counts.receipts <= 0 ||
        counts.auditLogs <= 0
      ) {
        throw new Error(
          `Verificação pós-seed falhou (clientes: ${counts.clients}, peças: ${counts.stockUnits}, notas: ${counts.notes}, vendas: ${counts.saleRecords}, recebimentos: ${counts.receipts}).`
        );
      }

      showToast(
        'success',
        `Dados modelo prontos: ${counts.clients} clientes, ${counts.stockUnits} peças, ${counts.notes} notas, ${counts.saleRecords} vendas e ${counts.receipts} recebimentos.`,
        'seed-boutique'
      );
      return true;
    } catch (err) {
      showToast(
        'error',
        `Não foi possível gerar os dados modelo: ${err instanceof Error ? err.message : 'erro inesperado.'}`,
        'seed-boutique'
      );
      throw err;
    } finally {
      seedingRef.current = false;
      setSeeding(false);
    }
  };

  const handleClearSampleModel = async (): Promise<number> => {
    if (!isMasterSession || !capabilities.canResetModelData) {
      showToast('error', 'Somente a Conta Mestre pode limpar os dados modelo.');
      throw new Error('Somente o proprietário pode limpar os dados modelo.');
    }
    const currentSnapshot = buildCurrentBoutiqueState();
    saveRollbackSnapshot(
      backupScopeId,
      currentSnapshot,
      'Snapshot automático pré-limpeza de dados modelo'
    );
    setLastRollbackMeta(getLastRollbackSnapshotMeta(backupScopeId));

    let removedCount = 0;
    if (user) {
      removedCount = await clearSamplePortfolio(user.uid);
    } else {
      const { nextState, removedCount: localRemoved } = clearSampleModelState(currentSnapshot);
      removedCount = localRemoved;
      const auditEntry = buildLocalAuditEntry(activeUid || 'workspace_boutique', {
        actorName: operatorDisplayName,
        actorEmail: operatorEmail,
        actorRole: activeRole,
        action: 'ZERAR_DADOS_MODELO',
        actionType: 'EXCLUIDO',
        entity: 'sistema',
        summary: `${removedCount} registro(s) de demonstração removidos mantendo os dados reais.`,
        status: 'alerta',
      });
      const finalState: LocalBoutiqueState = {
        ...normalizeLocalBoutiqueState(
          nextState,
          activeUid || 'workspace_boutique',
          operatorEmail,
          operatorDisplayName
        ),
        auditLogs: [auditEntry, ...nextState.auditLogs].slice(0, 400),
      };
      localMutationVersionRef.current += 1;
      latestLocalDbRef.current = finalState;
      saveLocalBoutiqueState(finalState);
      hydrateFromBoutiqueState(finalState);
      if (operatorSession?.authMode === 'workspace_local') {
        await saveWorkspaceStateRemote(finalState as unknown as Record<string, unknown>);
      }
    }
    const attendanceRemoved = clearLocalAttendanceSample();
    removedCount += attendanceRemoved;
    if (user) {
      await logAudit({
        action: 'ZERAR_DADOS_MODELO',
        actionType: 'EXCLUIDO',
        entity: 'sistema',
        summary: `${removedCount} registro(s) modelo removidos com preservação da base real.`,
        status: 'alerta',
      });
    }
    return removedCount;
  };

  const handleResetAllSandbox = async (): Promise<void> => {
    if (!isMasterSession || !capabilities.canResetModelData) {
      showToast('error', 'Somente a Conta Mestre pode zerar a base completa de testes.');
      throw new Error('Somente o proprietário pode zerar a base completa de testes.');
    }
    const currentSnapshot = buildCurrentBoutiqueState();
    saveRollbackSnapshot(
      backupScopeId,
      currentSnapshot,
      'Snapshot automático antes de zerar sandbox completa'
    );
    setLastRollbackMeta(getLastRollbackSnapshotMeta(backupScopeId));

    if (user) {
      await clearSamplePortfolio(user.uid);
      await logAudit({
        action: 'ZERAR_DADOS_MODELO',
        actionType: 'EXCLUIDO',
        entity: 'sistema',
        summary: 'Dados modelo removidos da base em nuvem.',
        status: 'alerta',
      });
      return;
    }

    const blank = buildCleanBlankBoutiqueState(currentSnapshot);
    const auditEntry = buildLocalAuditEntry(activeUid || 'workspace_boutique', {
      actorName: operatorDisplayName,
      actorEmail: operatorEmail,
      actorRole: activeRole,
      action: 'LIMPAR_SANDBOX_TOTAL',
      actionType: 'EXCLUIDO',
      entity: 'sistema',
      summary: 'Sandbox local zerada para início em produção limpa (rollback salvo automaticamente).',
      status: 'alerta',
    });
    const finalState: LocalBoutiqueState = {
      ...blank,
      auditLogs: [auditEntry, ...blank.auditLogs].slice(0, 400),
    };
    localMutationVersionRef.current += 1;
    latestLocalDbRef.current = finalState;
    saveLocalBoutiqueState(finalState);
    hydrateFromBoutiqueState(finalState);
    if (operatorSession?.authMode === 'workspace_local') {
      await saveWorkspaceStateRemote(finalState as unknown as Record<string, unknown>);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#09090B] flex items-center justify-center text-sm text-zinc-400">
        Carregando Gestão Toque Final...
      </div>
    );
  }

  if (clockOnlyAccess) {
    return (
      <EmployeeTimeClock
        employeeName={clockOnlyAccess.employeeName}
        onSignOut={async () => {
          await signOut(auth);
          setClockOnlyAccess(null);
        }}
      />
    );
  }

  if (!isAuthenticated) {
    return (
      <AuthGate
        onSignIn={handleSignIn}
        onWorkspaceAuthenticated={handleWorkspaceAuthenticated}
        loading={authLoading}
        error={authError}
      />
    );
  }

  const rawNavGroups: NavGroupDef[] = [
    {
      title: 'Painel Executivo',
      items: [
        { id: 'overview', label: 'Visão Geral', icon: <LayoutDashboard className="w-4 h-4" /> },
        { id: 'sales_receipts', label: 'Vendas & Recebimentos', icon: <DollarSign className="w-4 h-4" /> },
        { id: 'annual', label: 'Relatórios Anuais', icon: <CalendarRange className="w-4 h-4" /> },
      ],
    },
    {
      title: 'Clientes & Atendimento',
      items: [
        { id: 'clients', label: 'Registro Geral Clientes', icon: <Users className="w-4 h-4" /> },
        {
          id: 'lookbook',
          label: 'Lookbook & Mídia',
          icon: <Camera className="w-4 h-4" />,
          badge: lookbooks.length,
        },
        { id: 'legal', label: 'Termos & LGPD', icon: <FileSignature className="w-4 h-4" /> },
      ],
    },
    {
      title: 'Pendências & Crediário',
      items: [
        { id: 'notes', label: 'Promissórias & Compras', icon: <FileText className="w-4 h-4" /> },
        {
          id: 'consignments',
          label: 'Consignado',
          icon: <PackageCheck className="w-4 h-4" />,
          badge: activeConsignmentsCount,
        },
        {
          id: 'alerts',
          label: `Alertas ${alertMinDays}–${alertMaxDays}d`,
          icon: <BellRing className="w-4 h-4" />,
          badge: alerts30to45.length,
        },
      ],
    },
    {
      title: 'Financeiro',
      items: [
        {
          id: 'quotes',
          label: 'Orçamentos',
          icon: <ClipboardList className="w-4 h-4" />,
          badge: quotes.filter((q) => q.status === 'enviado' || q.status === 'aprovado').length,
        },
        { id: 'accounts', label: 'Despesas & Custos', icon: <Landmark className="w-4 h-4" /> },
        { id: 'pricing', label: 'Precificação', icon: <Calculator className="w-4 h-4" /> },
        { id: 'reports', label: 'Relatórios & Auditoria', icon: <BarChart3 className="w-4 h-4" /> },
        { id: 'whatsapp', label: 'Notificações Auto', icon: <MessageCircle className="w-4 h-4" /> },
      ],
    },
    {
      title: 'Operação & Estoque',
      items: [
        { id: 'catalog', label: 'Catálogo, PDV & Barras', icon: <ShoppingBag className="w-4 h-4" /> },
        {
          id: 'stock',
          label: 'Controle de Estoque',
          icon: <Boxes className="w-4 h-4" />,
          badge: inventoryMetrics.lowStockCount,
        },
        { id: 'import', label: 'Transferir Excel', icon: <FileSpreadsheet className="w-4 h-4" /> },
      ],
    },
    {
      title: 'Administrativo',
      items: [
        {
          id: 'sellers',
          label: `Vendedoras (${sellers.length}/${MAX_BOUTIQUE_SELLERS})`,
          icon: <Award className="w-4 h-4" />,
        },
        { id: 'attendance', label: 'Ponto & Banco de Horas', icon: <Clock3 className="w-4 h-4" /> },
        { id: 'structural_settings', label: 'Custos & Metas', icon: <SlidersHorizontal className="w-4 h-4" /> },
        { id: 'backup_vault', label: 'Backups, Memória & Dados', icon: <HardDrive className="w-4 h-4" /> },
        { id: 'governance', label: 'Mestre, Cofre & Auditoria', icon: <ShieldCheck className="w-4 h-4" /> },
      ],
    },
  ];

  const handleStockAdjustment = async (
    product: BoutiqueProduct,
    delta: number,
    reason: string,
    movementType: StockMovementType = 'ajuste',
    relatedRef = ''
  ) => {
    const cleanReason = validateStockAdjustment(delta, reason);
    const currentProduct = products.find((item) => item.id === product.id);
    if (!currentProduct) throw new Error('A peça não existe mais no catálogo.');
    const nextQty = getAdjustedStockQuantity(currentProduct.stockQty, delta);
    const movEntry = createStockMovementEntry({
      ownerId: activeUid || 'workspace_boutique',
      product: currentProduct,
      movementType,
      quantityDelta: delta,
      balanceBefore: currentProduct.stockQty,
      balanceAfter: nextQty,
      operatorName: operatorDisplayName || 'Operadora',
      operatorEmail,
      reason: cleanReason,
      relatedRef,
    });

    if (user) {
      await adjustProductStock(user.uid, product.id, delta, reason);
      await logAudit({
        action: 'AJUSTAR_ESTOQUE',
        actionType: delta < 0 ? 'BAIXA' : 'CRIADO',
        entity: 'products',
        entityId: product.id,
        targetLabel: product.name,
        summary: `Estoque de "${product.name}" ajustado (${currentProduct.stockQty} → ${nextQty}).`,
        details: `Motivo: ${cleanReason}; variação: ${delta > 0 ? '+' : ''}${delta}.`,
      });
      return;
    }

    const auditEntry = buildLocalAuditEntry(activeUid || 'workspace_boutique', {
      actorName: operatorDisplayName || 'Operador Boutique',
      actorEmail: operatorEmail,
      actorRole: activeRole,
      action: 'AJUSTAR_ESTOQUE',
      actionType: delta < 0 ? ('BAIXA' as const) : ('CRIADO' as const),
      entity: 'products',
      entityId: product.id,
      targetLabel: currentProduct.name,
      summary: `Estoque de "${currentProduct.name}" ajustado de ${currentProduct.stockQty} para ${nextQty}.`,
      details: `Motivo: ${cleanReason}; variação: ${delta > 0 ? '+' : ''}${delta}.`,
      status: 'sucesso' as const,
    });
    updateLocalDb((prev) => ({
      ...prev,
      products: prev.products.map((item) =>
        item.id === product.id ? { ...item, stockQty: nextQty } : item
      ),
      stockMovements: [movEntry, ...prev.stockMovements],
      auditLogs: [auditEntry, ...prev.auditLogs].slice(0, 400),
    }));
  };

  const handleRecordBoutiqueSale = async (input: BoutiqueSaleInput) => {
    const prepared = prepareBoutiqueSale(input, activeUid);
    const saleCode = `VND-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${String(saleRecords.length + 1).padStart(3, '0')}`;
    if (user) {
      await recordBoutiqueSale(user.uid, input);
    } else {
      const today = todayISO();
      const nowIso = new Date().toISOString();
      const finalTotal = prepared.finalTotal;
      const summaryText = prepared.summaryText;
      updateLocalDb((prev) => {
        const newMovs: StockMovementEntry[] = [];
        const updatedProducts = prev.products.map((p) => {
          const sold = prepared.items.find((i) => i.product.id === p.id);
          if (!sold) return p;
          const afterQty = Math.max(0, p.stockQty - sold.quantity);
          newMovs.push(
            createStockMovementEntry({
              ownerId: activeUid,
              product: p,
              movementType: 'venda',
              quantityDelta: -sold.quantity,
              balanceBefore: p.stockQty,
              balanceAfter: afterQty,
              operatorName: operatorDisplayName,
              operatorEmail,
              reason: `Venda PDV ${saleCode} (${input.clientName})`,
              relatedRef: saleCode,
            })
          );
          return { ...p, stockQty: afterQty };
        });

        const openShift = prev.cashShifts.find((s) => s.status === 'aberto');
        const saleRecord: SaleTransactionRecord = {
          id: makeLocalId('vnd'),
          ownerId: activeUid,
          saleCode,
          saleDate: today,
          createdAt: nowIso,
          clientId: input.clientId || '',
          clientName: input.clientName,
          clientDocument: input.clientDocument,
          clientPhone: input.clientPhone,
          sellerName: input.sellerName || operatorDisplayName,
          paymentMethod: input.paymentMethod,
          accountId: input.accountId,
          shiftId: openShift?.id,
          items: prepared.items.map((it) => ({
            productId: it.product.id,
            sku: it.product.sku,
            name: it.product.name,
            brand: it.product.brand || 'Boutique',
            size: it.product.size,
            color: it.product.color,
            quantity: it.quantity,
            unitPrice: it.unitPrice,
            unitCost: it.product.avgCostPrice ?? it.product.costPrice ?? 0,
          })),
          subtotalBRL: prepared.subtotal,
          discountBRL: prepared.discount,
          storeCreditUsedBRL: prepared.storeCreditUsedBRL,
          giftCardUsedBRL: prepared.giftCardUsedBRL,
          finalTotalBRL: prepared.finalTotal,
          estimatedCostBRL: prepared.estimatedCostBRL,
          estimatedFeesAndCommissionBRL: prepared.estimatedFeesAndCommissionBRL,
          estimatedNetProfitBRL: prepared.estimatedNetProfitBRL,
          status: 'concluida',
          notes: input.notes,
        };

        const nextCredits =
          prepared.storeCreditUsedBRL > 0
            ? [
                {
                  id: makeLocalId('crd'),
                  ownerId: activeUid,
                  clientId: input.clientId || '',
                  clientName: input.clientName,
                  type: 'debito' as const,
                  amountBRL: prepared.storeCreditUsedBRL,
                  originRef: saleCode,
                  notes: `Uso em venda PDV ${saleCode}`,
                  createdAt: nowIso,
                },
                ...prev.storeCredits,
              ]
            : prev.storeCredits;

        const nextShifts = openShift
          ? prev.cashShifts.map((s) => {
              if (s.id !== openShift.id) return s;
              const cashDelta = input.paymentMethod === 'avista' ? finalTotal : 0;
              const pixDelta = input.paymentMethod === 'pix' ? finalTotal : 0;
              const debitDelta = input.paymentMethod === 'cartao_debito' ? finalTotal : 0;
              const creditDelta = input.paymentMethod === 'cartao' ? finalTotal : 0;
              return {
                ...s,
                expectedCashBRL: Number((s.expectedCashBRL + cashDelta).toFixed(2)),
                expectedPixBRL: Number((s.expectedPixBRL + pixDelta).toFixed(2)),
                expectedDebitBRL: Number((s.expectedDebitBRL + debitDelta).toFixed(2)),
                expectedCreditBRL: Number((s.expectedCreditBRL + creditDelta).toFixed(2)),
              };
            })
          : prev.cashShifts;

        const pts = Math.floor(prepared.subtotal / 10);
        const updatedClients = prev.clients.map((c) =>
          (input.clientId && c.id === input.clientId) ||
          c.name.trim().toLowerCase() === input.clientName.trim().toLowerCase()
            ? { ...c, loyaltyPoints: (c.loyaltyPoints || 0) + pts }
            : c
        );

        if (input.paymentMethod === 'promissoria') {
          const noteId = makeLocalId('not');
          const count = Math.max(1, input.installmentsCount);
          const per = Number((finalTotal / count).toFixed(2));
          const newNote: PromissoryNote = {
            id: noteId,
            ownerId: activeUid,
            clientName: input.clientName,
            clientDocument: input.clientDocument,
            clientPhone: input.clientPhone,
            openingDate: today,
            firstDueDate: input.firstDueDate || addMonthsISO(today, 1),
            totalAmount: finalTotal,
            installmentsCount: count,
            interestRateMonthly: input.interestRateMonthly,
            accountId: input.accountId,
            sellerName: input.sellerName,
            roomLabel: input.roomLabel || 'Balcão Principal',
            status: 'ativa',
            source: 'manual',
            notes: [
              summaryText,
              prepared.discount > 0 ? `Desconto: R$ ${prepared.discount.toFixed(2)}` : '',
              input.notes,
            ].filter(Boolean).join(' · '),
          };
          const newInsts: Installment[] = Array.from({ length: count }, (_, i) => ({
            id: makeLocalId('ins'),
            ownerId: activeUid,
            noteId,
            clientName: input.clientName,
            openingDate: today,
            installmentNumber: i + 1,
            totalInstallments: count,
            amount: i === count - 1 ? Number((finalTotal - per * (count - 1)).toFixed(2)) : per,
            paidAmount: 0,
            dueDate: addMonthsISO(newNote.firstDueDate, i),
            paidDate: '',
            status: 'pendente',
            notes: '',
          }));
          return {
            ...prev,
            products: updatedProducts,
            clients: updatedClients,
            stockMovements: [...newMovs, ...prev.stockMovements],
            saleRecords: [saleRecord, ...prev.saleRecords],
            storeCredits: nextCredits,
            cashShifts: nextShifts,
            notes: [newNote, ...prev.notes],
            installments: [...prev.installments, ...newInsts],
          };
        }

        const newTx: FinancialTransaction = {
          id: makeLocalId('trx'),
          ownerId: activeUid,
          type: 'receita',
          costType: 'variavel',
          category:
            input.paymentMethod === 'cartao' || input.paymentMethod === 'cartao_debito'
              ? 'Venda Cartão Boutique'
              : input.paymentMethod === 'pix'
                ? 'Venda Pix Boutique'
                : 'Venda à Vista Boutique',
          description: `Venda ${saleCode}: ${summaryText}; subtotal R$ ${prepared.subtotal.toFixed(2)}; desconto R$ ${prepared.discount.toFixed(2)}`,
          counterparty: input.clientName,
          sellerName: input.sellerName,
          accountId: input.accountId,
          noteId: '',
          installmentId: '',
          amount: finalTotal,
          dueDate: today,
          paidDate: today,
          status: 'pago',
        };
        return {
          ...prev,
          products: updatedProducts,
          clients: updatedClients,
          stockMovements: [...newMovs, ...prev.stockMovements],
          saleRecords: [saleRecord, ...prev.saleRecords],
          storeCredits: nextCredits,
          cashShifts: nextShifts,
          transactions: [newTx, ...prev.transactions],
        };
      });
    }
    await logAudit({
      action: 'VENDA_PDV',
      actionType: 'CRIADO',
      entity: 'sales',
      targetLabel: `${saleCode} · ${input.clientName}`,
      summary: `Venda PDV ${saleCode} (${input.paymentMethod}) para ${input.clientName}: subtotal R$ ${prepared.subtotal.toFixed(2)}, desconto R$ ${prepared.discount.toFixed(2)}, líquido R$ ${prepared.finalTotal.toFixed(2)}.`,
      details: prepared.summaryText,
    });
    showToast(
      'success',
      `Venda ${saleCode} registrada (${formatCurrencyBRL(prepared.finalTotal)})!`
    );
  };

  const handleRevertInstallmentEntry = async (inst: Installment) => {
    if (user) {
      await revertInstallmentPayment(inst);
    } else {
      updateLocalDb((prev) => ({
        ...prev,
        installments: prev.installments.map((item) =>
          item.id === inst.id ? { ...item, paidAmount: 0, paidDate: '', status: 'pendente' } : item
        ),
        notes: prev.notes.map((n) =>
          n.id === inst.noteId ? { ...n, status: 'ativa' } : n
        ),
      }));
    }
    await logAudit({
      action: 'ESTORNO_PARCELA',
      actionType: 'ESTORNO',
      entity: 'installments',
      entityId: inst.id,
      targetLabel: inst.clientName,
      summary: `Pagamento da parcela ${inst.installmentNumber}/${inst.totalInstallments} de ${inst.clientName} estornado.`,
      status: 'alerta',
    });
    showToast(
      'warn',
      `Estorno auditado concluído: parcela ${inst.installmentNumber}/${inst.totalInstallments} de ${inst.clientName}.`
    );
  };

  const handleSubmitQuickReceipt = async (payload: QuickReceiptPayload) => {
    const netReceived = Number(
      Math.max(0, payload.amountReceived + payload.interestOrPenalty - payload.discount).toFixed(2)
    );
    const methodLabel =
      payload.paymentMethod === 'pix'
        ? 'PIX'
        : payload.paymentMethod === 'cartao_debito'
          ? 'Cartão Débito'
          : payload.paymentMethod === 'cartao'
            ? 'Cartão Crédito'
            : payload.paymentMethod === 'credito_loja'
              ? 'Crédito Loja'
              : payload.paymentMethod === 'gift_card'
                ? 'Gift Card'
                : 'Dinheiro';
    const metaSuffix = [
      payload.interestOrPenalty > 0 ? `Juros/Multa: R$ ${payload.interestOrPenalty.toFixed(2)}` : '',
      payload.discount > 0 ? `Desconto: R$ ${payload.discount.toFixed(2)}` : '',
      payload.receiptRef ? `Comp.: ${payload.receiptRef}` : '',
      payload.notes,
    ].filter(Boolean).join(' · ');

    if (payload.mode === 'parcela' && payload.installment) {
      const inst = payload.installment;
      const allNoteInsts = installments.filter((i) => i.noteId === inst.noteId);
      const totalPaidPrincipal = Number(
        Math.min(inst.amount, Math.max(0, inst.paidAmount + payload.amountReceived)).toFixed(2)
      );
      if (user) {
        await recordInstallmentPayment(user.uid, inst, allNoteInsts, {
          paidAmount: totalPaidPrincipal,
          paidDate: payload.paidDate,
          accountId: payload.accountId,
          createCashTransaction: Boolean(payload.accountId),
        });
      } else {
        const isFull = totalPaidPrincipal >= inst.amount - 0.01;
        const newStatus: InstallmentStatus = isFull
          ? 'pago'
          : totalPaidPrincipal > 0
            ? 'parcial'
            : 'pendente';
        updateLocalDb((prev) => {
          const updatedInsts = prev.installments.map((item) =>
            item.id === inst.id
              ? {
                  ...item,
                  paidAmount: totalPaidPrincipal,
                  paidDate: payload.paidDate,
                  status: newStatus,
                  notes: metaSuffix || item.notes,
                }
              : item
          );
          const allPaidAfter = allNoteInsts.every((item) =>
            item.id === inst.id ? newStatus === 'pago' : item.status === 'pago'
          );
          const updatedNotes = prev.notes.map((n) =>
            n.id === inst.noteId
              ? { ...n, status: allPaidAfter ? ('quitada' as const) : ('ativa' as const) }
              : n
          );
          const newTx: FinancialTransaction = {
            id: makeLocalId('trx'),
            ownerId: activeUid,
            type: 'receita',
            costType: 'financeiro',
            category: `Recebimento de Promissória (${methodLabel})`,
            description: `Parcela ${inst.installmentNumber}/${inst.totalInstallments} - ${inst.clientName}${metaSuffix ? ` · ${metaSuffix}` : ''}`,
            counterparty: inst.clientName,
            sellerName: payload.sellerName || inst.sellerName,
            accountId: payload.accountId,
            noteId: inst.noteId,
            installmentId: inst.id,
            amount: netReceived,
            dueDate: inst.dueDate,
            paidDate: payload.paidDate,
            status: 'pago',
          };
          return {
            ...prev,
            installments: updatedInsts,
            notes: updatedNotes,
            transactions: [newTx, ...prev.transactions],
          };
        });
      }
      await logAudit({
        action: 'RECEBIMENTO_RAPIDO_PARCELA',
        actionType: 'BAIXA',
        entity: 'installments',
        entityId: inst.id,
        targetLabel: inst.clientName,
        summary: `Recebido R$ ${netReceived.toFixed(2)} (${methodLabel}) na parcela ${inst.installmentNumber}/${inst.totalInstallments} de ${inst.clientName}.`,
        details: metaSuffix,
      });
      showToast(
        'success',
        `Recebimento registrado: ${formatCurrencyBRL(netReceived)} (${methodLabel}).`
      );
      return;
    }

    if (payload.mode === 'consignado' && payload.consignment) {
      const cons = payload.consignment;
      const nextConverted = Number(
        Math.min(cons.totalValue, cons.convertedValue + payload.amountReceived).toFixed(2)
      );
      const isFull = nextConverted >= cons.totalValue - 0.01;
      const nextStatus = isFull ? ('convertido_venda' as const) : ('devolvido_parcial' as const);
      if (user) {
        await updateConsignment(cons.id, {
          ...cons,
          convertedValue: nextConverted,
          status: nextStatus,
        });
        if (payload.accountId) {
          await createTransaction(user.uid, {
            type: 'receita',
            costType: 'variavel',
            category: `Recebimento Consignado (${methodLabel})`,
            description: `Consignado ${cons.consignmentCode} - ${cons.clientName}${metaSuffix ? ` · ${metaSuffix}` : ''}`,
            counterparty: cons.clientName,
            accountId: payload.accountId,
            amount: netReceived,
            dueDate: payload.paidDate,
            paidDate: payload.paidDate,
            status: 'pago',
          });
        }
      } else {
        const newTx: FinancialTransaction = {
          id: makeLocalId('trx'),
          ownerId: activeUid,
          type: 'receita',
          costType: 'variavel',
          category: `Recebimento Consignado (${methodLabel})`,
          description: `Consignado ${cons.consignmentCode} - ${cons.clientName}${metaSuffix ? ` · ${metaSuffix}` : ''}`,
          counterparty: cons.clientName,
          sellerName: payload.sellerName || cons.sellerName,
          accountId: payload.accountId,
          noteId: '',
          installmentId: '',
          amount: netReceived,
          dueDate: payload.paidDate,
          paidDate: payload.paidDate,
          status: 'pago',
        };
        updateLocalDb((prev) => ({
          ...prev,
          consignments: prev.consignments.map((c) =>
            c.id === cons.id
              ? { ...c, convertedValue: nextConverted, status: nextStatus }
              : c
          ),
          transactions: [newTx, ...prev.transactions],
        }));
      }
      await logAudit({
        action: 'RECEBIMENTO_RAPIDO_CONSIGNADO',
        actionType: 'BAIXA',
        entity: 'consignments',
        entityId: cons.id,
        targetLabel: cons.clientName,
        summary: `Recebido R$ ${netReceived.toFixed(2)} (${methodLabel}) do consignado ${cons.consignmentCode} (${cons.clientName}).`,
        details: metaSuffix,
      });
      showToast(
        'success',
        `Baixa de consignado registrada: ${formatCurrencyBRL(netReceived)}.`
      );
      return;
    }

    // Standalone receipt (avulso)
    const cp = payload.counterparty || 'Cliente Balcão';
    const cat = payload.category || `Recebimento Avulso (${methodLabel})`;
    if (user) {
      await createTransaction(user.uid, {
        type: 'receita',
        costType: 'variavel',
        category: cat,
        description: `Recebimento avulso (${methodLabel}) - ${cp}${metaSuffix ? ` · ${metaSuffix}` : ''}`,
        counterparty: cp,
        accountId: payload.accountId,
        amount: netReceived,
        dueDate: payload.paidDate,
        paidDate: payload.paidDate,
        status: 'pago',
      });
    } else {
      const newTx: FinancialTransaction = {
        id: makeLocalId('trx'),
        ownerId: activeUid,
        type: 'receita',
        costType: 'variavel',
        category: cat,
        description: `Recebimento avulso (${methodLabel}) - ${cp}${metaSuffix ? ` · ${metaSuffix}` : ''}`,
        counterparty: cp,
        sellerName: payload.sellerName,
        accountId: payload.accountId,
        noteId: '',
        installmentId: '',
        amount: netReceived,
        dueDate: payload.paidDate,
        paidDate: payload.paidDate,
        status: 'pago',
      };
      updateLocalDb((prev) => ({
        ...prev,
        transactions: [newTx, ...prev.transactions],
      }));
    }
    await logAudit({
      action: 'RECEBIMENTO_AVULSO',
      actionType: 'CRIADO',
      entity: 'transactions',
      targetLabel: cp,
      summary: `Recebimento avulso de R$ ${netReceived.toFixed(2)} (${methodLabel}) registrado para ${cp}.`,
      details: metaSuffix,
    });
    showToast(
      'success',
      `Recebimento avulso registrado: ${formatCurrencyBRL(netReceived)} (${methodLabel}).`
    );
  };

  const navGroups = rawNavGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => isTabAllowedForRole(item.id, activeRole)),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="tf-shell min-h-screen bg-[#09090B] text-zinc-100 flex">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#111114] border-r border-zinc-800 z-30">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-red-600 border border-amber-400/60 flex items-center justify-center shrink-0 font-display font-bold text-white text-sm tf-keep-white shadow-sm">
            TF
          </div>
          <div className="min-w-0">
            <span className="font-display text-base font-bold tracking-tight text-white block truncate">
              Gestão Toque Final
            </span>
            <span className="text-[10px] uppercase tracking-widest text-amber-400 font-semibold block">
              Boutique · Ouro &amp; Rubi
            </span>
          </div>
        </div>

        <nav className="flex-1 px-3 py-3 space-y-4 overflow-y-auto">
          {navGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              <p className="px-3 text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                {group.title}
              </p>
              {group.items.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => safeNavigateTab(item.id)}
                    className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-red-600 text-white border border-amber-400/40'
                        : 'text-zinc-400 hover:text-white hover:bg-[#18181B]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span
                        className={`font-mono tabular-nums text-[11px] font-bold px-1.5 py-0.5 rounded ${
                          active ? 'bg-black/30 text-white' : 'bg-red-950 text-red-400'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-zinc-800 space-y-2.5">
          <div className="text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-white truncate">{businessName}</p>
              <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30 shrink-0">
                {isMasterSession ? 'Mestre' : getRoleDisplayLabel(activeRole)}
              </span>
            </div>
            <p className="text-zinc-500 truncate mt-0.5">{operatorEmail}</p>
          </div>
          {!user && isMasterSession && (
            <button
              type="button"
              onClick={() => void handleSignIn()}
              disabled={authLoading}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-amber-300 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-lg transition-colors"
            >
              <Cloud className="w-3.5 h-3.5" />
              {authLoading ? 'Conectando...' : 'Conectar Nuvem Google'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-zinc-300 bg-[#18181B] border border-zinc-800 hover:border-red-500 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 text-red-400" />
            Sair
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/75" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-72 max-w-full bg-[#111114] h-full flex flex-col border-r border-zinc-800 z-10">
            <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
              <span className="font-display text-base font-bold text-white">Gestão Toque Final</span>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-1 text-zinc-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-4 overflow-y-auto">
              {navGroups.map((group) => (
                <div key={group.title} className="space-y-1">
                  <p className="px-3 text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                    {group.title}
                  </p>
                  {group.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        safeNavigateTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold rounded-lg ${
                        activeTab === item.id ? 'bg-red-600 text-white' : 'text-zinc-300 hover:bg-[#18181B]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        {item.icon}
                        <span>{item.label}</span>
                      </span>
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span className="font-mono text-xs font-bold text-amber-300">{item.badge}</span>
                      )}
                    </button>
                  ))}
                </div>
              ))}
            </nav>
            <div className="p-4 border-t border-zinc-800 space-y-2">
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-zinc-300 bg-[#18181B] border border-zinc-800 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5 text-red-400" />
                Sair
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-20 bg-[#111114]/95 backdrop-blur-xs border-b border-zinc-800 px-5 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-zinc-300 hover:text-white rounded-lg border border-zinc-800 bg-[#18181B]"
              aria-label="Abrir menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-amber-400 font-semibold hidden xl:inline truncate">{businessName}</span>
              <span className="text-zinc-600 hidden xl:inline">/</span>
              <h1 className="font-display font-semibold text-white truncate">
                {TAB_LABELS[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <GlobalSearchBar
              clients={scopedClients}
              notes={scopedNotes}
              products={products}
              appointments={scopedAppointments}
              consignments={scopedConsignments}
              onNavigateTab={safeNavigateTab}
            />
            {pwaInstallPrompt && (
              <button
                type="button"
                onClick={async () => {
                  await pwaInstallPrompt.prompt();
                  const choice = await pwaInstallPrompt.userChoice;
                  if (choice.outcome === 'accepted') {
                    setPwaInstallPrompt(null);
                  }
                }}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-300 bg-[#18181B] border border-emerald-500/40 hover:border-emerald-400 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Instalar App
              </button>
            )}
            <button
              type="button"
              onClick={() => setCopilotOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-300 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Copiloto IA</span>
            </button>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              title="Atalhos de teclado (?)"
              className="hidden md:inline-flex items-center justify-center p-2 text-zinc-400 hover:text-white bg-[#18181B] border border-zinc-800 rounded-lg"
            >
              <Keyboard className="w-4 h-4" />
            </button>
            {isTabAllowedForRole('import', activeRole) && capabilities.canManageCostsAndDre && (
              <button
                type="button"
                onClick={() => safeNavigateTab('import')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-200 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-amber-400" />
                Excel
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsQuickSaleModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-zinc-900 border border-red-500/60 hover:bg-red-600/20 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-red-400" />
              Nova Venda
            </button>
            <button
              type="button"
              onClick={() => setIsQuickReceiptModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-black bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Novo Recebimento
            </button>
            <button
              type="button"
              onClick={() => {
                setPrefillNoteClient(null);
                setActiveTab('notes');
                setIsNewNoteModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Nova Promissória
            </button>
          </div>
        </header>

        {(!isOnline || offlineQueue.length > 0) && (
          <div className="bg-amber-950/50 border-b border-amber-700/40 px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
            <span className="inline-flex items-center gap-2">
              <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              {!isOnline
                ? `Modo offline ativo — operações salvas localmente (${offlineQueue.length} pendente(s) de sincronização).`
                : `${offlineQueue.length} ação(ões) offline aguardando sincronização com a loja.`}
            </span>
            {isOnline && offlineQueue.length > 0 && (
              <button
                type="button"
                onClick={() => void handleSyncOfflineQueue()}
                disabled={syncingOffline}
                className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-500 text-black font-semibold rounded-lg text-[11px] hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-3 h-3 ${syncingOffline ? 'animate-spin' : ''}`} />
                {syncingOffline ? 'Sincronizando...' : 'Sincronizar Fila Offline'}
              </button>
            )}
          </div>
        )}

        {/* Sub-Header Filter Bar (Vendedora Only, Role Switcher, Theme Toggle, PIN Lock, Settings) */}
        <TopBarFilters
          sellersList={scopedSellersList}
          sellerFilter={dataSellerFilter}
          activeRole={activeRole}
          canAccessAllSellersFilter={capabilities.canAccessAllSellersFilter}
          canSwitchRole={isMasterSession}
          isMasterSession={isMasterSession}
          operatorLabel={operatorDisplayName}
          themeMode={themeMode}
          pinEnabled={Boolean(profile?.pinEnabled)}
          onChangeSellerFilter={setSellerFilter}
          onChangeRole={handleRoleSwitch}
          onToggleTheme={handleToggleTheme}
          onLockScreen={handleSecureLock}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <main className="flex-1 p-5 sm:p-6 max-w-7xl w-full mx-auto">
          {dataLoading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((k) => (
                  <div key={k} className="h-28 bg-[#111114] border border-zinc-800 rounded-xl animate-pulse" />
                ))}
              </div>
              <div className="h-80 bg-[#111114] border border-zinc-800 rounded-xl animate-pulse" />
            </div>
          ) : (
            <>
              {capabilities.canManageBackupAndAudit && activeTab !== 'governance' && (
                <div className="mb-6">
                  <AuditReviewReminderAlert
                    businessName={businessName}
                    evaluation={auditEvaluation}
                    onOpenAudit={() => safeNavigateTab('governance')}
                    onMarkReviewed={handleMarkAuditReviewed}
                  />
                </div>
              )}

              <div key={activeTab} className="tf-tab-enter space-y-6">
              {activeTab === 'overview' && (
                <OverviewDashboard
                  metrics={metrics}
                  inventoryMetrics={dashboardInventoryMetrics}
                  monthlyData={monthlyData}
                  agingData={agingData}
                  accountBalances={capabilities.canViewCostData ? accountBalances : []}
                  clientSummaries={clientSummaries}
                  notes={scopedNotes}
                  installments={scopedInstallments}
                  products={products}
                  transactions={scopedTransactions}
                  appointments={scopedAppointments}
                  alerts30to45={alerts30to45}
                  alertMinDays={alertMinDays}
                  alertMaxDays={alertMaxDays}
                  monthlyRevenueGoal={monthlyRevenueGoal}
                  monthlyHealthSeries={monthlyHealthSeries}
                  threeMonthProjection={threeMonthProjection}
                  sellerPerformance={sellerPerformance}
                  efficiencyTips={efficiencyTips}
                  delinquencyRisk={delinquencyRisk}
                  clientScores={clientScoresResult.byNameMap}
                  activeRole={activeRole}
                  canViewCostData={capabilities.canViewCostData}
                  sellerFilter={dataSellerFilter}
                  storeMonthlyHours={storeMonthlyHours}
                  appointmentsCount={scopedAppointments.length}
                  completedAppointmentsCount={completedAppointmentsCount}
                  clients={scopedClients}
                  seeding={seeding}
                  canSeedSample={isMasterSession && capabilities.canSeedModelData}
                  onSeedSample={() => {
                    void handleSeedSampleFromHub().catch(() => {
                      // Error toast already displayed by handleSeedSampleFromHub
                    });
                  }}
                  onUpdateMonthlyGoal={async (goal) => {
                    await persistProfilePatch({ monthlyRevenueGoal: goal });
                    await logAudit({
                      action: 'ATUALIZAR_META_MENSAL',
                      actionType: 'ATUALIZADO',
                      entity: 'settings',
                      targetLabel: `R$ ${goal.toFixed(2)}`,
                      summary: `Meta mensal da boutique ajustada para R$ ${goal.toFixed(2)}.`,
                    });
                  }}
                  onOpenNewNote={() => {
                    setPrefillNoteClient(null);
                    setActiveTab('notes');
                    setIsNewNoteModalOpen(true);
                  }}
                  onNavigate={safeNavigateTab}
                  onOpenClientDossier={(clientName) => setOverviewDossierClientName(clientName)}
                />
              )}

              {activeTab === 'sales_receipts' && (
                <SalesReceiptsView
                  businessName={businessName}
                  products={products}
                  clients={scopedClients}
                  accounts={accounts}
                  sellersList={scopedSellersList}
                  activeSellerDefault={dataSellerFilter !== ALL_SELLERS_FILTER ? dataSellerFilter : ''}
                  saleRecords={saleRecords}
                  transactions={scopedTransactions}
                  installments={scopedInstallments}
                  consignments={scopedConsignments}
                  auditLogs={auditLogs}
                  offlineQueue={offlineQueue}
                  isOnline={isOnline}
                  syncingOffline={syncingOffline}
                  defaultInterestRate={defaultInterestRate}
                  defaultCardFeePercent={profile?.defaultCardFeePercent}
                  defaultTaxPercent={profile?.defaultTaxPercent}
                  defaultCommissionPercent={profile?.defaultCommissionPercent}
                  maxDiscountPercent={capabilities.maxDiscountPercent}
                  canProcessReturns={capabilities.canProcessReturns}
                  onSyncOfflineQueue={handleSyncOfflineQueue}
                  onRecordSale={handleRecordBoutiqueSale}
                  onSubmitReceipt={handleSubmitQuickReceipt}
                  onRevertInstallmentPayment={handleRevertInstallmentEntry}
                />
              )}

              {activeTab === 'annual' && isTabAllowedForRole('annual', activeRole) && capabilities.canViewAdminSection && (
                <AnnualReportsView
                  businessName={businessName}
                  annualHealthSeries={annualHealthSeries}
                  transactions={scopedTransactions}
                  notes={scopedNotes}
                  installments={scopedInstallments}
                  appointments={scopedAppointments}
                  consignments={scopedConsignments}
                  metrics={metrics}
                  storeMonthlyHours={storeMonthlyHours}
                  monthlyRevenueGoal={monthlyRevenueGoal}
                  saleRecords={saleRecords}
                  sellers={sellers}
                />
              )}

              {activeTab === 'sellers' && isTabAllowedForRole('sellers', activeRole) && capabilities.canViewAdminSection && (
                <SellersAndRoomsView
                  sellers={sellers}
                  sellerPerformance={sellerPerformance}
                  returnExchanges={salesReturns}
                  salesRecords={saleRecords}
                  canManageSellers={capabilities.canManageSellersAndGoals}
                  onCreateSeller={async (input) => {
                    if (sellers.length >= MAX_BOUTIQUE_SELLERS) {
                      throw new Error(`Limite máximo de ${MAX_BOUTIQUE_SELLERS} vendedoras atingido.`);
                    }
                    if (user) {
                      await createSeller(user.uid, input);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        sellers: [...prev.sellers, { id: makeLocalId('sel'), ownerId: activeUid, ...input }],
                      }));
                    }
                    await logAudit({
                      action: 'CRIAR_VENDEDORA',
                      actionType: 'CRIADO',
                      entity: 'sellers',
                      targetLabel: input.name,
                      summary: `Vendedora "${input.name}" cadastrada (${input.commissionPercent}% comissão).`,
                    });
                  }}
                  onUpdateSeller={async (id, input) => {
                    if (user) {
                      await updateSeller(id, input);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        sellers: prev.sellers.map((s) => (s.id === id ? { ...s, ...input } : s)),
                      }));
                    }
                    await logAudit({
                      action: 'ATUALIZAR_VENDEDORA',
                      actionType: 'ATUALIZADO',
                      entity: 'sellers',
                      entityId: id,
                      targetLabel: input.name,
                      summary: `Cadastro de "${input.name}" atualizado (meta R$ ${input.monthlyGoal}).`,
                    });
                  }}
                  onDeleteSeller={async (id) => {
                    const target = sellers.find((s) => s.id === id);
                    if (user) {
                      await deleteSeller(id);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        sellers: prev.sellers.filter((s) => s.id !== id),
                      }));
                    }
                    await logAudit({
                      action: 'REMOVER_VENDEDORA',
                      actionType: 'EXCLUIDO',
                      entity: 'sellers',
                      entityId: id,
                      targetLabel: target?.name || id,
                      summary: `Vendedora "${target?.name || id}" removida da equipe.`,
                      status: 'alerta',
                    });
                  }}
                  onOpenExcelImport={() => safeNavigateTab('import')}
                  onOpenAccessManager={() => safeNavigateTab('governance')}
                />
              )}

              {activeTab === 'catalog' && (
                <CatalogSalesView
                  products={products}
                  inventoryMetrics={dashboardInventoryMetrics}
                  stockRows={stockRows}
                  clients={scopedClients}
                  accounts={accounts}
                  sellersList={scopedSellersList}
                  activeSellerDefault={dataSellerFilter !== ALL_SELLERS_FILTER ? dataSellerFilter : ''}
                  defaultInterestRate={defaultInterestRate}
                  defaultCardFeePercent={profile?.defaultCardFeePercent}
                  defaultTaxPercent={profile?.defaultTaxPercent}
                  defaultCommissionPercent={profile?.defaultCommissionPercent}
                  defaultDesiredMarginPercent={profile?.defaultDesiredMarginPercent}
                  fixedMonthlyCosts={metrics.fixedCostsTotal}
                  canManageProducts={capabilities.canManageCatalog}
                  canViewCostData={capabilities.canViewCostData}
                  canProcessReturns={capabilities.canProcessReturns}
                  maxDiscountPercent={capabilities.maxDiscountPercent}
                  operatorRole={activeRole}
                  operatorName={operatorDisplayName}
                  salesRecords={saleRecords}
                  returnExchanges={salesReturns}
                  reservations={stockReservations}
                  productKits={productKits}
                  promoCampaigns={promoCampaigns}
                  storeCredits={storeCredits}
                  giftCards={giftCards}
                  businessName={businessName}
                  onCreateProduct={handleCreateProduct}
                  onUpdateProduct={async (productId, input) => {
                    const previous = products.find((product) => product.id === productId);
                    const details = previous
                      ? (
                          [
                            ['Nome', previous.name, input.name],
                            ['SKU', previous.sku, input.sku],
                            ['Tamanho', previous.size, input.size],
                            ['Cor', previous.color, input.color],
                            ['Fornecedor', previous.supplier, input.supplier],
                            ['Custo', previous.costPrice, input.costPrice],
                            ['Preço', previous.salePrice, input.salePrice],
                            ['Estoque', previous.stockQty, input.stockQty],
                            ['Mínimo', previous.minStockQty, input.minStockQty],
                          ] as [string, string | number, string | number][]
                        )
                          .filter(([, before, after]) => before !== after)
                          .map(([label, before, after]) => `${label}: ${before} → ${after}`)
                          .join('; ')
                          .slice(0, 500)
                      : 'Registro anterior indisponível no momento da alteração.';
                    if (user) {
                      await updateProduct(productId, input);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        products: prev.products.map((p) => (p.id === productId ? { ...p, ...input } : p)),
                      }));
                    }
                    await logAudit({
                      action: 'ATUALIZAR_PECA',
                      actionType: 'ATUALIZADO',
                      entity: 'products',
                      entityId: productId,
                      targetLabel: `${input.name} (${input.sku})`,
                      summary: `Peça "${input.name}" atualizada.${details ? ` Alterações: ${details}` : ''}`,
                      details,
                    });
                  }}
                  onDeleteProduct={async (productId) => {
                    const target = products.find((p) => p.id === productId);
                    if (user) {
                      await deleteProduct(productId);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        products: prev.products.filter((p) => p.id !== productId),
                      }));
                    }
                    await logAudit({
                      action: 'EXCLUIR_PECA',
                      actionType: 'EXCLUIDO',
                      entity: 'products',
                      entityId: productId,
                      targetLabel: target?.name || productId,
                      summary: `Peça "${target?.name || productId}" removida do catálogo.`,
                      status: 'alerta',
                    });
                  }}
                  onAdjustStock={handleStockAdjustment}
                  onRecordSale={handleRecordBoutiqueSale}
                  onRecordReturnExchange={handleRecordReturnExchange}
                  onCreateReservation={handleCreateReservation}
                  onRequestApproval={handleRequestApproval}
                  onCreatePromoCampaign={handleCreatePromoCampaign}
                  onTogglePromoCampaign={handleTogglePromoCampaign}
                />
              )}

              {activeTab === 'stock' && (
                <StockControlView
                  products={products}
                  inventoryMetrics={dashboardInventoryMetrics}
                  stockRows={stockRows}
                  notes={scopedNotes}
                  transactions={scopedTransactions}
                  appointments={scopedAppointments}
                  clients={scopedClients}
                  stockMovements={stockMovements}
                  suppliers={suppliers}
                  purchaseOrders={purchaseOrders}
                  reservations={stockReservations}
                  productKits={productKits}
                  physicalCounts={physicalCounts}
                  businessName={businessName}
                  canViewCostData={capabilities.canViewCostData}
                  canManageProducts={capabilities.canManageCatalog}
                  canManagePurchases={capabilities.canManagePurchases}
                  onAdjustStock={handleStockAdjustment}
                  onCreateProduct={capabilities.canManageCatalog ? handleCreateProduct : undefined}
                  onOpenBarcodeLookup={() => setStockScannerOpen(true)}
                  onOpenImportProducts={() => safeNavigateTab('import')}
                  onCreateSupplier={handleCreateSupplier}
                  onCreatePurchaseOrder={handleCreatePurchaseOrder}
                  onReceivePurchaseOrder={handleReceivePurchaseOrder}
                  onStartPhysicalCount={handleStartPhysicalCount}
                  onUpdatePhysicalCountItem={handleUpdatePhysicalCountItem}
                  onApplyPhysicalCount={handleApplyPhysicalCount}
                  onCreateReservation={handleCreateReservation}
                  onUpdateReservationStatus={handleUpdateReservationStatus}
                  onCreateProductKit={handleCreateProductKit}
                  onToggleProductKit={handleToggleProductKit}
                />
              )}

              {activeTab === 'clients' && (
                <ClientsView
                  businessName={businessName}
                  clients={scopedClients}
                  clientRecords={scopedClientRecords}
                  notes={scopedNotes}
                  installments={scopedInstallments}
                  appointments={scopedAppointments}
                  consignments={scopedConsignments}
                  transactions={scopedTransactions}
                  saleRecords={saleRecords}
                  salesReturns={salesReturns}
                  quotes={scopedQuotes}
                  legalTerms={scopedLegalTerms}
                  lookbooks={scopedLookbooks}
                  stockReservations={stockReservations}
                  whatsappLogs={scopedWhatsappLogs}
                  products={products}
                  storeCredits={storeCredits}
                  giftCards={giftCards}
                  wishlistItems={wishlistItems}
                  sellersList={scopedSellersList}
                  clientSummaries={clientSummaries}
                  clientScores={clientScoresResult.byNameMap}
                  canDeleteCriticalRecords={capabilities.canDeleteCriticalRecords}
                  canViewSensitiveClientPii={capabilities.canViewSensitiveClientPii}
                  onAddStoreCredit={handleAddStoreCredit}
                  onIssueGiftCard={handleIssueGiftCard}
                  onCreateWishlistItem={handleCreateWishlistItem}
                  onMarkWishlistNotified={handleMarkWishlistNotified}
                  onUpdateClientLgpd={handleUpdateClientLgpd}
                  onOpenAppointmentsForClient={() => setActiveTab('clients')}
                  onCreateClient={async (input) => {
                    let clientId: string;
                    if (user) {
                      clientId = await createClient(user.uid, input);
                    } else {
                      clientId = makeLocalId('cli');
                      updateLocalDb((prev) => ({
                        ...prev,
                        clients: [{ id: clientId, ownerId: activeUid, ...input }, ...prev.clients],
                      }));
                    }
                    if (!capabilities.canAccessAllSellersFilter) {
                      const sellerRecord = {
                        clientId,
                        clientName: input.name,
                        date: todayISO(),
                        sellerName: operatorDisplayName,
                        recordType: 'cadastro' as const,
                        summary: `Cliente incluída na carteira de ${operatorDisplayName}.`,
                        piecesOfInterest: '',
                        measurementsNote: '',
                        nextFollowUpDate: '',
                      };
                      if (user) {
                        await createClientRecord(user.uid, sellerRecord);
                      } else {
                        updateLocalDb((prev) => ({
                          ...prev,
                          clientRecords: [
                            { id: makeLocalId('rec'), ownerId: activeUid, ...sellerRecord },
                            ...prev.clientRecords,
                          ],
                        }));
                      }
                    }
                    await logAudit({
                      action: 'CADASTRAR_CLIENTE',
                      actionType: 'CRIADO',
                      entity: 'clients',
                      targetLabel: input.name,
                      summary: `Cliente "${input.name}" (${input.recordCode}) cadastrada com limite R$ ${input.creditLimit}.`,
                    });
                  }}
                  onUpdateClient={async (clientId, input) => {
                    if (user) {
                      await updateClient(clientId, input);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        clients: prev.clients.map((c) => (c.id === clientId ? { ...c, ...input } : c)),
                      }));
                    }
                    await logAudit({
                      action: 'ATUALIZAR_CLIENTE',
                      actionType: 'ATUALIZADO',
                      entity: 'clients',
                      entityId: clientId,
                      targetLabel: input.name,
                      summary: `Cadastro de "${input.name}" atualizado (status: ${input.status}).`,
                    });
                  }}
                  onSaveClientMeasurements={handleSaveClientMeasurements}
                  onDeleteClient={async (clientId) => {
                    if (!capabilities.canDeleteCriticalRecords) {
                      throw new Error('Somente o perfil proprietário pode excluir cadastros de clientes.');
                    }
                    const target = scopedClients.find((c) => c.id === clientId);
                    if (user) {
                      await deleteClientCascade(user.uid, clientId);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        clients: prev.clients.filter((c) => c.id !== clientId),
                        clientRecords: prev.clientRecords.filter((r) => r.clientId !== clientId),
                      }));
                    }
                    await logAudit({
                      action: 'EXCLUIR_CLIENTE',
                      actionType: 'EXCLUIDO',
                      entity: 'clients',
                      entityId: clientId,
                      targetLabel: target?.name || clientId,
                      summary: `Cliente "${target?.name || clientId}" e fichas vinculadas removidas.`,
                      status: 'alerta',
                    });
                  }}
                  onCreateRecord={async (input) => {
                    if (user) {
                      await createClientRecord(user.uid, input);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        clientRecords: [{ id: makeLocalId('rec'), ownerId: activeUid, ...input }, ...prev.clientRecords],
                      }));
                    }
                    await logAudit({
                      action: 'ADICIONAR_FICHA_ATENDIMENTO',
                      actionType: 'CRIADO',
                      entity: 'clientRecords',
                      targetLabel: input.clientName,
                      summary: `Ficha (${input.recordType}) registrada para ${input.clientName} por ${input.sellerName}.`,
                    });
                  }}
                  onDeleteRecord={async (recordId) => {
                    if (!capabilities.canDeleteCriticalRecords) {
                      throw new Error('Somente o perfil proprietário pode excluir fichas de clientes.');
                    }
                    if (user) {
                      await deleteClientRecord(recordId);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        clientRecords: prev.clientRecords.filter((r) => r.id !== recordId),
                      }));
                    }
                    await logAudit({
                      action: 'EXCLUIR_FICHA_CLIENTE',
                      actionType: 'EXCLUIDO',
                      entity: 'clientRecords',
                      entityId: recordId,
                      summary: 'Registro de ficha de atendimento removido.',
                      status: 'alerta',
                    });
                  }}
                  onOpenNewNoteForClient={(client) => {
                    setPrefillNoteClient(client);
                    setActiveTab('notes');
                    setIsNewNoteModalOpen(true);
                  }}
                  onOpenConsignmentsForClient={(client) => {
                    setPrefillConsignmentClient(client);
                    setActiveTab('consignments');
                  }}
                  onOpenExcelImport={() => safeNavigateTab('import')}
                />
              )}

              {activeTab === 'lookbook' && (
                <LookbookMediaView
                  businessName={businessName}
                  lookbooks={scopedLookbooks}
                  clients={scopedClients}
                  sellersList={scopedSellersList}
                  onCreateLook={async (input) => {
                    if (user) {
                      await createLookbookItem(user.uid, input);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        lookbooks: [{ id: makeLocalId('lbk'), ownerId: activeUid, ...input }, ...prev.lookbooks],
                      }));
                    }
                    await logAudit({
                      action: 'CRIAR_LOOKBOOK_VIP',
                      actionType: 'CRIADO',
                      entity: 'lookbooks',
                      targetLabel: input.clientName,
                      summary: `Look "${input.title}" registrado para ${input.clientName} (${input.stage}).`,
                    });
                  }}
                  onUpdateStage={async (lookId, stage) => {
                    if (user) {
                      await updateLookbookStage(lookId, stage);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        lookbooks: prev.lookbooks.map((l) => (l.id === lookId ? { ...l, stage } : l)),
                      }));
                    }
                    await logAudit({
                      action: 'ATUALIZAR_LOOKBOOK_VIP',
                      actionType: 'ATUALIZADO',
                      entity: 'lookbooks',
                      entityId: lookId,
                      summary: `Etapa do look atualizada para "${stage}".`,
                    });
                  }}
                  onDeleteLook={async (lookId) => {
                    if (user) {
                      await deleteLookbookItem(lookId);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        lookbooks: prev.lookbooks.filter((l) => l.id !== lookId),
                      }));
                    }
                    await logAudit({
                      action: 'EXCLUIR_LOOKBOOK_VIP',
                      actionType: 'EXCLUIDO',
                      entity: 'lookbooks',
                      entityId: lookId,
                      summary: 'Item do Lookbook VIP removido.',
                      status: 'alerta',
                    });
                  }}
                />
              )}

              {activeTab === 'quotes' && (
                <QuotesView
                  businessName={businessName}
                  quotes={scopedQuotes}
                  clients={scopedClients}
                  products={products}
                  sellersList={scopedSellersList}
                  activeSellerDefault={dataSellerFilter !== ALL_SELLERS_FILTER ? dataSellerFilter : ''}
                  onCreateQuote={async (input) => {
                    if (user) {
                      await createQuote(user.uid, input);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        quotes: [{ id: makeLocalId('qte'), ownerId: activeUid, ...input }, ...prev.quotes],
                      }));
                    }
                    await logAudit({
                      action: 'CRIAR_ORCAMENTO',
                      actionType: 'CRIADO',
                      entity: 'quotes',
                      targetLabel: `${input.quoteCode} - ${input.clientName}`,
                      summary: `${input.isCondicional ? 'Malinha VIP' : 'Orçamento'} ${input.quoteCode} para ${input.clientName} (${input.itemsCount} peça(s)).`,
                    });
                  }}
                  onUpdateStatus={async (quoteId, status) => {
                    if (user) {
                      await updateQuoteStatus(quoteId, status);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        quotes: prev.quotes.map((q) => (q.id === quoteId ? { ...q, status } : q)),
                      }));
                    }
                    await logAudit({
                      action: 'STATUS_ORCAMENTO',
                      actionType: 'ATUALIZADO',
                      entity: 'quotes',
                      entityId: quoteId,
                      summary: `Status do orçamento alterado para "${status}".`,
                    });
                  }}
                  onDeleteQuote={async (quoteId) => {
                    if (user) {
                      await deleteQuote(quoteId);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        quotes: prev.quotes.filter((q) => q.id !== quoteId),
                      }));
                    }
                    await logAudit({
                      action: 'EXCLUIR_ORCAMENTO',
                      actionType: 'EXCLUIDO',
                      entity: 'quotes',
                      entityId: quoteId,
                      summary: 'Orçamento / Malinha VIP excluído.',
                      status: 'alerta',
                    });
                  }}
                  onConvertQuoteToNote={(quote) => {
                    const matchedClient =
                      scopedClients.find((c) => c.id === quote.clientId) ||
                      scopedClients.find(
                        (c) => c.name.trim().toLowerCase() === quote.clientName.trim().toLowerCase()
                      ) || {
                        id: quote.clientId || '',
                        ownerId: activeUid,
                        recordCode: quote.quoteCode,
                        name: quote.clientName,
                        cpfCnpj: '',
                        whatsapp: quote.clientWhatsapp,
                        email: '',
                        birthDate: '',
                        address: '',
                        preferredSize: '',
                        preferredStyle: quote.collectionName,
                        measurements: '',
                        creditLimit: quote.totalAmount,
                        status: 'ativo' as const,
                        notes: `Convertido de ${quote.quoteCode}: ${quote.itemsSummary}`,
                        createdAt: todayISO(),
                        updatedAt: todayISO(),
                      };
                    if (user) {
                      void updateQuoteStatus(quote.id, 'convertido');
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        quotes: prev.quotes.map((q) => (q.id === quote.id ? { ...q, status: 'convertido' } : q)),
                      }));
                    }
                    setPrefillNoteClient(matchedClient);
                    setActiveTab('notes');
                    setIsNewNoteModalOpen(true);
                  }}
                  onScheduleFittingFromQuote={async (quote) => {
                    const aptPayload = {
                      clientId: quote.clientId,
                      clientName: quote.clientName,
                      clientWhatsapp: quote.clientWhatsapp,
                      sellerName: quote.sellerName,
                      roomLabel: quote.roomLabel || 'Balcão Principal',
                      serviceType: quote.isCondicional
                        ? `Retorno Malinha VIP (${quote.quoteCode})`
                        : `Consultoria Orçamento (${quote.quoteCode})`,
                      date: todayISO(),
                      startTime: '15:00',
                      durationMinutes: 45,
                      status: 'agendado' as const,
                      estimatedValue: quote.totalAmount,
                      whatsappNotifiedAt: '',
                      notes: quote.itemsSummary,
                    };
                    if (user) {
                      await createAppointment(user.uid, aptPayload);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        appointments: [{ id: makeLocalId('apt'), ownerId: activeUid, ...aptPayload }, ...prev.appointments],
                      }));
                    }
                    await logAudit({
                      action: 'AGENDAR_ATENDIMENTO_ORCAMENTO',
                      actionType: 'CRIADO',
                      entity: 'appointments',
                      targetLabel: quote.clientName,
                      summary: `Atendimento VIP agendado a partir do orçamento ${quote.quoteCode} (${quote.clientName}).`,
                    });
                    setActiveTab('consignments');
                  }}
                />
              )}

              {activeTab === 'legal' && (
                <LegalTermsView
                  businessName={businessName}
                  clients={scopedClients}
                  legalTerms={scopedLegalTerms}
                  sellersList={scopedSellersList}
                  canDeleteTerm={isMasterSession}
                  onCreateTerm={async (input) => {
                    if (user) {
                      await createLegalTerm(user.uid, input);
                    } else {
                      const rawPayload = JSON.stringify({
                        clientName: input.clientName,
                        clientDocument: input.clientDocument,
                        termType: input.termType,
                        relatedRef: input.relatedRef,
                        amountDeclared: Number(Math.max(0, input.amountDeclared || 0).toFixed(2)),
                        signedDate: input.signedDate,
                      });
                      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawPayload));
                      const integrityHash = Array.from(new Uint8Array(digest))
                        .map((b) => b.toString(16).padStart(2, '0'))
                        .join('');
                      updateLocalDb((prev) => ({
                        ...prev,
                        legalTerms: [
                          { id: makeLocalId('trm'), ownerId: activeUid, integrityHash, ...input },
                          ...prev.legalTerms,
                        ],
                      }));
                    }
                    await logAudit({
                      action: 'ASSINAR_TERMO_JURIDICO',
                      actionType: 'CRIADO',
                      entity: 'legalTerms',
                      targetLabel: input.clientName,
                      summary: `Termo "${input.title}" registrado para ${input.clientName} (assinado: ${input.signedByClient ? 'Sim' : 'Pendente'}).`,
                    });
                  }}
                  onDeleteTerm={async (termId) => {
                    if (user) {
                      await deleteLegalTerm(termId);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        legalTerms: prev.legalTerms.filter((t) => t.id !== termId),
                      }));
                    }
                    await logAudit({
                      action: 'EXCLUIR_TERMO_JURIDICO',
                      actionType: 'EXCLUIDO',
                      entity: 'legalTerms',
                      entityId: termId,
                      summary: 'Termo jurídico/LGPD removido do repositório.',
                      status: 'alerta',
                    });
                  }}
                />
              )}

              {activeTab === 'notes' && (
                <PromissoryNotesView
                  notes={scopedNotes}
                  installments={scopedInstallments}
                  accounts={accounts}
                  clients={scopedClients}
                  transactions={scopedTransactions}
                  sellersList={scopedSellersList}
                  activeSellerDefault={dataSellerFilter !== ALL_SELLERS_FILTER ? dataSellerFilter : ''}
                  prefillClient={prefillNoteClient}
                  defaultInterestRate={defaultInterestRate}
                  alertMinDays={alertMinDays}
                  alertMaxDays={alertMaxDays}
                  isModalOpen={isNewNoteModalOpen}
                  onSetModalOpen={(open) => {
                    setIsNewNoteModalOpen(open);
                    if (!open) setPrefillNoteClient(null);
                  }}
                  onCreateNote={async (input) => {
                    if (user) {
                      await createPromissoryNoteWithInstallments(user.uid, input);
                    } else {
                      const noteId = makeLocalId('not');
                      const count = Math.max(1, input.installmentsCount);
                      const per = Number((input.totalAmount / count).toFixed(2));
                      const newNote: PromissoryNote = {
                        id: noteId,
                        ownerId: activeUid,
                        clientName: input.clientName,
                        clientDocument: input.clientDocument,
                        clientPhone: input.clientPhone,
                        openingDate: input.openingDate,
                        firstDueDate: input.firstDueDate,
                        totalAmount: input.totalAmount,
                        installmentsCount: count,
                        interestRateMonthly: input.interestRateMonthly,
                        accountId: input.accountId,
                        sellerName: input.sellerName,
                        roomLabel: input.roomLabel || 'Balcão Principal',
                        status: 'ativa',
                        source: 'manual',
                        notes: input.notes,
                      };
                      const newInsts: Installment[] = Array.from({ length: count }, (_, idx) => ({
                        id: makeLocalId('ins'),
                        ownerId: activeUid,
                        noteId,
                        clientName: input.clientName,
                        openingDate: input.openingDate,
                        installmentNumber: idx + 1,
                        totalInstallments: count,
                        amount: idx === count - 1 ? Number((input.totalAmount - per * (count - 1)).toFixed(2)) : per,
                        paidAmount: 0,
                        dueDate: addMonthsISO(input.firstDueDate, idx),
                        paidDate: '',
                        status: 'pendente',
                        notes: '',
                      }));
                      updateLocalDb((prev) => ({
                        ...prev,
                        notes: [newNote, ...prev.notes],
                        installments: [...prev.installments, ...newInsts],
                      }));
                    }
                    await logAudit({
                      action: 'EMITIR_PROMISSORIA',
                      actionType: 'CRIADO',
                      entity: 'promissoryNotes',
                      targetLabel: input.clientName,
                      summary: `Nota promissória de R$ ${input.totalAmount.toFixed(2)} emitida para ${input.clientName} (${input.installmentsCount}x).`,
                    });
                  }}
                  onPayInstallment={async (inst, allNoteInsts, paidAmount, paidDate, accountId) => {
                    if (user) {
                      await recordInstallmentPayment(user.uid, inst, allNoteInsts, {
                        paidAmount,
                        paidDate,
                        accountId,
                        createCashTransaction: Boolean(accountId),
                      });
                    } else {
                      const newPaid = Number(Math.min(inst.amount, Math.max(0, paidAmount)).toFixed(2));
                      const isFull = newPaid >= inst.amount - 0.01;
                      const newStatus: InstallmentStatus = isFull ? 'pago' : newPaid > 0 ? 'parcial' : 'pendente';
                      const finalPaidDate = newPaid > 0 ? paidDate || todayISO() : '';
                      updateLocalDb((prev) => {
                        const updatedInsts = prev.installments.map((item) =>
                          item.id === inst.id
                            ? { ...item, paidAmount: newPaid, paidDate: finalPaidDate, status: newStatus }
                            : item
                        );
                        const allPaidAfter = allNoteInsts.every((item) =>
                          item.id === inst.id ? newStatus === 'pago' : item.status === 'pago'
                        );
                        const updatedNotes = prev.notes.map((n) =>
                          n.id === inst.noteId ? { ...n, status: allPaidAfter ? ('quitada' as const) : ('ativa' as const) } : n
                        );
                        const nextTx =
                          accountId && newPaid > 0
                            ? [
                                {
                                  id: makeLocalId('trx'),
                                  ownerId: activeUid,
                                  type: 'receita' as const,
                                  costType: 'financeiro' as const,
                                  category: 'Recebimento de Promissória',
                                  description: `Parcela ${inst.installmentNumber}/${inst.totalInstallments} - ${inst.clientName}`,
                                  counterparty: inst.clientName,
                                  accountId,
                                  noteId: inst.noteId,
                                  installmentId: inst.id,
                                  amount: newPaid,
                                  dueDate: inst.dueDate,
                                  paidDate: finalPaidDate,
                                  status: 'pago' as const,
                                },
                                ...prev.transactions,
                              ]
                            : prev.transactions;
                        return { ...prev, installments: updatedInsts, notes: updatedNotes, transactions: nextTx };
                      });
                    }
                    await logAudit({
                      action: 'BAIXA_PARCELA',
                      actionType: 'BAIXA',
                      entity: 'installments',
                      entityId: inst.id,
                      targetLabel: inst.clientName,
                      summary: `Recebido R$ ${paidAmount.toFixed(2)} da parcela ${inst.installmentNumber}/${inst.totalInstallments} de ${inst.clientName}.`,
                    });
                  }}
                  onRevertInstallment={handleRevertInstallmentEntry}
                  onDeleteNote={async (noteId) => {
                    const target = notes.find((n) => n.id === noteId);
                    if (user) {
                      await deletePromissoryNoteCascade(user.uid, noteId);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        notes: prev.notes.filter((n) => n.id !== noteId),
                        installments: prev.installments.filter((i) => i.noteId !== noteId),
                      }));
                    }
                    await logAudit({
                      action: 'EXCLUIR_PROMISSORIA',
                      actionType: 'EXCLUIDO',
                      entity: 'promissoryNotes',
                      entityId: noteId,
                      targetLabel: target?.clientName || noteId,
                      summary: `Nota promissória de "${target?.clientName || noteId}" excluída em cascata.`,
                      status: 'alerta',
                    });
                  }}
                />
              )}

              {activeTab === 'consignments' && (
                <ConsignmentView
                  businessName={businessName}
                  consignments={scopedConsignments}
                  clients={scopedClients}
                  products={products}
                  sellersList={scopedSellersList}
                  activeSellerDefault={dataSellerFilter !== ALL_SELLERS_FILTER ? dataSellerFilter : ''}
                  prefillClient={prefillConsignmentClient}
                  onCreateConsignment={async (input) => {
                    if (user) {
                      await createConsignment(user.uid, input);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        consignments: [
                          { id: makeLocalId('con'), ownerId: activeUid, ...input },
                          ...prev.consignments,
                        ],
                      }));
                    }
                    setPrefillConsignmentClient(null);
                    await logAudit({
                      action: 'CRIAR_CONSIGNADO',
                      actionType: 'CRIADO',
                      entity: 'consignments',
                      targetLabel: `${input.consignmentCode} - ${input.clientName}`,
                      summary: `Consignado ${input.consignmentCode} aberto para ${input.clientName} (${input.totalItemsCount} peças · R$ ${input.totalValue.toFixed(2)}).`,
                    });
                  }}
                  onUpdateConsignment={async (consignmentId, patch) => {
                    const target = consignments.find((c) => c.id === consignmentId);
                    if (user) {
                      await updateConsignment(consignmentId, patch);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        consignments: prev.consignments.map((c) =>
                          c.id === consignmentId ? { ...c, ...patch } : c
                        ),
                      }));
                    }
                    await logAudit({
                      action: 'ATUALIZAR_CONSIGNADO',
                      actionType: 'ATUALIZADO',
                      entity: 'consignments',
                      entityId: consignmentId,
                      targetLabel: target ? `${target.consignmentCode} - ${target.clientName}` : consignmentId,
                      summary: `Acerto de consignado atualizado para status "${patch.status || target?.status || ''}".`,
                    });
                  }}
                  onDeleteConsignment={async (consignmentId) => {
                    const target = consignments.find((c) => c.id === consignmentId);
                    if (user) {
                      await deleteConsignment(consignmentId);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        consignments: prev.consignments.filter((c) => c.id !== consignmentId),
                      }));
                    }
                    await logAudit({
                      action: 'EXCLUIR_CONSIGNADO',
                      actionType: 'EXCLUIDO',
                      entity: 'consignments',
                      entityId: consignmentId,
                      targetLabel: target?.consignmentCode || consignmentId,
                      summary: `Consignado "${target?.consignmentCode || consignmentId}" removido do histórico.`,
                      status: 'alerta',
                    });
                  }}
                  onConvertConsignmentToNote={(consignment) => {
                    const matchedClient =
                      scopedClients.find((c) => c.id === consignment.clientId) ||
                      scopedClients.find(
                        (c) =>
                          c.name.trim().toLowerCase() === consignment.clientName.trim().toLowerCase()
                      ) || {
                        id: consignment.clientId || `con-cli-${consignment.id}`,
                        ownerId: activeUid,
                        recordCode: consignment.consignmentCode,
                        name: consignment.clientName,
                        cpfCnpj: '',
                        whatsapp: consignment.clientWhatsapp,
                        email: consignment.clientEmail,
                        birthDate: '',
                        address: '',
                        preferredSize: 'Sob consulta',
                        preferredStyle: '',
                        measurements: '',
                        creditLimit: Math.max(consignment.totalValue, 3000),
                        status: 'ativo' as const,
                        notes: `Convertido do consignado ${consignment.consignmentCode}: ${consignment.itemsSummary}`,
                      };
                    setPrefillNoteClient(matchedClient);
                    setActiveTab('notes');
                    setIsNewNoteModalOpen(true);
                  }}
                  onLogNotification={async (input) => {
                    if (user) {
                      await logWhatsappDispatch(user.uid, input);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        whatsappLogs: [
                          {
                            id: makeLocalId('wpp'),
                            ownerId: activeUid,
                            sentDate: todayISO(),
                            relatedId: input.relatedId || '',
                            ...input,
                          },
                          ...prev.whatsappLogs,
                        ],
                      }));
                    }
                  }}
                />
              )}

              {activeTab === 'alerts' && (
                <AlertsView
                  installments={scopedInstallments}
                  accounts={accounts}
                  alertMinDays={alertMinDays}
                  alertMaxDays={alertMaxDays}
                  defaultInterestRate={defaultInterestRate}
                  monthlyRevenueGoal={monthlyRevenueGoal}
                  businessName={businessName}
                  onUpdateAlertWindow={async (data) => {
                    await persistProfilePatch(data);
                  }}
                  onQuickPay={async (inst, allNoteInsts, paidAmount, paidDate, accountId) => {
                    if (user) {
                      await recordInstallmentPayment(user.uid, inst, allNoteInsts, {
                        paidAmount,
                        paidDate,
                        accountId,
                        createCashTransaction: Boolean(accountId),
                      });
                    } else {
                      const newPaid = Number(Math.min(inst.amount, Math.max(0, paidAmount)).toFixed(2));
                      const isFull = newPaid >= inst.amount - 0.01;
                      const newStatus: InstallmentStatus = isFull ? 'pago' : newPaid > 0 ? 'parcial' : 'pendente';
                      const finalPaidDate = newPaid > 0 ? paidDate || todayISO() : '';
                      updateLocalDb((prev) => ({
                        ...prev,
                        installments: prev.installments.map((item) =>
                          item.id === inst.id
                            ? { ...item, paidAmount: newPaid, paidDate: finalPaidDate, status: newStatus }
                            : item
                        ),
                      }));
                    }
                    await logAudit({
                      action: 'BAIXA_RAPIDA_ALERTA',
                      actionType: 'BAIXA',
                      entity: 'installments',
                      entityId: inst.id,
                      targetLabel: inst.clientName,
                      summary: `Baixa rápida de R$ ${paidAmount.toFixed(2)} na parcela ${inst.installmentNumber}/${inst.totalInstallments} (${inst.clientName}).`,
                    });
                  }}
                  onLogWhatsapp={async (input) => {
                    if (user) {
                      await logWhatsappDispatch(user.uid, input);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        whatsappLogs: [
                          {
                            id: makeLocalId('wpp'),
                            ownerId: activeUid,
                            sentDate: todayISO(),
                            ...input,
                            relatedId: input.relatedId || '',
                          },
                          ...prev.whatsappLogs,
                        ],
                      }));
                    }
                  }}
                />
              )}

              {activeTab === 'accounts' && (capabilities.canManageCostsAndDre || capabilities.canOperateCashRegister) && (
                <AccountsControlView
                  accountBalances={accountBalances}
                  transactions={scopedTransactions}
                  metrics={metrics}
                  efficiencyTips={efficiencyTips}
                  canOperateCashRegister={capabilities.canOperateCashRegister}
                  cashShifts={cashShifts}
                  reconciliations={reconciliations}
                  recurringEntries={recurringEntries}
                  salesRecords={saleRecords}
                  businessName={businessName}
                  structuralSettings={structuralSettings}
                  storeMonthlyHours={storeMonthlyHours}
                  onOpenStructuralSettings={
                    isTabAllowedForRole('structural_settings', activeRole) && isMasterSession
                      ? () => safeNavigateTab('structural_settings')
                      : undefined
                  }
                  onOpenCashShift={handleOpenCashShift}
                  onAddCashShiftMovement={handleAddCashShiftMovement}
                  onCloseCashShift={handleCloseCashShift}
                  onCreateReconciliation={handleCreateReconciliation}
                  onCreateRecurringEntry={handleCreateRecurringEntry}
                  onGenerateRecurringForMonth={handleGenerateRecurringForMonth}
                  onToggleRecurringEntry={handleToggleRecurringEntry}
                  onCreateAccount={async (input) => {
                    if (user) {
                      await createAccount(user.uid, input);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        accounts: [{ id: makeLocalId('acc'), ownerId: activeUid, ...input }, ...prev.accounts],
                      }));
                    }
                    await logAudit({
                      action: 'CRIAR_CONTA_FINANCEIRA',
                      actionType: 'CRIADO',
                      entity: 'accounts',
                      targetLabel: input.name,
                      summary: `Conta "${input.name}" cadastrada com saldo inicial R$ ${input.initialBalance.toFixed(2)}.`,
                    });
                  }}
                  onDeleteAccount={async (accountId) => {
                    const target = accounts.find((a) => a.id === accountId);
                    if (user) {
                      await deleteAccount(accountId);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        accounts: prev.accounts.filter((a) => a.id !== accountId),
                      }));
                    }
                    await logAudit({
                      action: 'EXCLUIR_CONTA_FINANCEIRA',
                      actionType: 'EXCLUIDO',
                      entity: 'accounts',
                      entityId: accountId,
                      targetLabel: target?.name || accountId,
                      summary: `Conta "${target?.name || accountId}" removida.`,
                      status: 'alerta',
                    });
                  }}
                  onCreateTransaction={async (input) => {
                    if (user) {
                      await createTransaction(user.uid, input);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        transactions: [
                          {
                            id: makeLocalId('trx'),
                            ownerId: activeUid,
                            noteId: '',
                            installmentId: '',
                            ...input,
                          },
                          ...prev.transactions,
                        ],
                      }));
                    }
                    await logAudit({
                      action: 'CRIAR_LANCAMENTO_DRE',
                      actionType: 'CRIADO',
                      entity: 'transactions',
                      targetLabel: input.description,
                      summary: `${input.type.toUpperCase()} "${input.description}" (${input.category}) de R$ ${input.amount.toFixed(2)}.`,
                    });
                  }}
                  onToggleTxPaid={async (txId, markPaid, accountId) => {
                    const target = transactions.find((t) => t.id === txId);
                    if (user) {
                      await toggleTransactionPaid(txId, markPaid, accountId);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        transactions: prev.transactions.map((t) =>
                          t.id === txId
                            ? { ...t, status: markPaid ? 'pago' : 'pendente', paidDate: markPaid ? todayISO() : '', accountId }
                            : t
                        ),
                      }));
                    }
                    await logAudit({
                      action: markPaid ? 'LIQUIDAR_LANCAMENTO' : 'REABRIR_LANCAMENTO',
                      actionType: 'BAIXA',
                      entity: 'transactions',
                      entityId: txId,
                      targetLabel: target?.description || txId,
                      summary: `Lançamento "${target?.description || txId}" marcado como ${markPaid ? 'PAGO' : 'PENDENTE'}.`,
                    });
                  }}
                  onDeleteTx={async (txId) => {
                    const target = transactions.find((t) => t.id === txId);
                    if (user) {
                      await deleteTransaction(txId);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        transactions: prev.transactions.filter((t) => t.id !== txId),
                      }));
                    }
                    await logAudit({
                      action: 'EXCLUIR_LANCAMENTO_DRE',
                      actionType: 'EXCLUIDO',
                      entity: 'transactions',
                      entityId: txId,
                      targetLabel: target?.description || txId,
                      summary: `Lançamento "${target?.description || txId}" excluído do caixa/DRE.`,
                      status: 'alerta',
                    });
                  }}
                />
              )}

              {activeTab === 'pricing' && isTabAllowedForRole('pricing', activeRole) && capabilities.canViewAdminSection && (
                <PricingView
                  products={products}
                  fixedMonthlyCosts={metrics.fixedCostsTotal}
                  storeMonthlyHours={storeMonthlyHours}
                  defaultTaxPercent={profile?.defaultTaxPercent}
                  defaultCardFeePercent={profile?.defaultCardFeePercent}
                  defaultCommissionPercent={profile?.defaultCommissionPercent}
                  defaultDesiredMarginPercent={profile?.defaultDesiredMarginPercent}
                  onUpdateProduct={async (productId, input) => {
                    if (user) {
                      await updateProduct(productId, input);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        products: prev.products.map((p) => (p.id === productId ? { ...p, ...input } : p)),
                      }));
                    }
                    await logAudit({
                      action: 'PRECIFICAR_PECA',
                      actionType: 'ATUALIZADO',
                      entity: 'products',
                      entityId: productId,
                      targetLabel: `${input.name} (${input.sku})`,
                      summary: `Preço de venda de "${input.name}" atualizado via Precificação para R$ ${input.salePrice.toFixed(2)}.`,
                    });
                  }}
                  onOpenCatalog={() => setActiveTab('catalog')}
                />
              )}

              {activeTab === 'structural_settings' &&
                isTabAllowedForRole('structural_settings', activeRole) &&
                isMasterSession && (
                  <StructuralSettingsView
                    profile={profile}
                    sellers={sellers}
                    metrics={metrics}
                    recurringEntries={recurringEntries}
                    onSaveSettings={async ({ profilePatch, structuralSettings: nextStruct }) => {
                      await persistProfilePatch({
                        ...profilePatch,
                        structuralSettings: nextStruct,
                      });
                      await logAudit({
                        action: 'ATUALIZAR_ESTRUTURA_FINANCEIRA',
                        actionType: 'ATUALIZADO',
                        entity: 'settings',
                        summary: `Custos estruturais e metas atualizados (meta mensal R$ ${Number(profilePatch.monthlyRevenueGoal ?? monthlyRevenueGoal).toFixed(2)}).`,
                      });
                      showToast('success', 'Estrutura financeira e metas salvas com sucesso.', 'struct-save');
                    }}
                    onSyncFixedCostsToRecurring={async (items) => {
                      const existingKeys = new Set(
                        recurringEntries.map((r) => `${r.type}|${r.description.trim().toLowerCase()}`)
                      );
                      const fresh = items.filter(
                        (item) => !existingKeys.has(`${item.type}|${item.description.trim().toLowerCase()}`)
                      );
                      for (const item of fresh) {
                        await handleCreateRecurringEntry(item);
                      }
                      if (fresh.length > 0) {
                        await logAudit({
                          action: 'SINCRONIZAR_CUSTOS_FIXOS',
                          actionType: 'CRIADO',
                          entity: 'transactions',
                          summary: `${fresh.length} custo(s) fixo(s) estrutural(is) enviado(s) para recorrências mensais.`,
                        });
                      }
                      return fresh.length;
                    }}
                    onApplyGoalToSellers={async (goalPerSeller) => {
                      if (user) {
                        for (const s of sellers) {
                          const { id, ownerId: _o, ...rest } = s;
                          void _o;
                          await updateSeller(id, { ...rest, monthlyGoal: goalPerSeller });
                        }
                      } else {
                        updateLocalDb((prev) => ({
                          ...prev,
                          sellers: prev.sellers.map((s) => ({ ...s, monthlyGoal: goalPerSeller })),
                        }));
                      }
                      await logAudit({
                        action: 'APLICAR_META_VENDEDORAS',
                        actionType: 'ATUALIZADO',
                        entity: 'sellers',
                        summary: `Meta individual de R$ ${goalPerSeller.toFixed(2)} aplicada para ${sellers.length} vendedora(s).`,
                      });
                    }}
                  />
                )}

              {activeTab === 'whatsapp' && (
                <WhatsappHubView
                  clients={scopedClients}
                  installments={scopedInstallments}
                  appointments={scopedAppointments}
                  consignments={scopedConsignments}
                  whatsappLogs={scopedWhatsappLogs}
                  alertMinDays={alertMinDays}
                  alertMaxDays={alertMaxDays}
                  businessName={businessName}
                  sellersList={scopedSellersList}
                  onLogDispatch={async (input) => {
                    const payload = {
                      ...input,
                      channel: input.channel || ('whatsapp' as const),
                      recipientEmail: input.recipientEmail || '',
                      subject: input.subject || '',
                    };
                    if (user) {
                      await logWhatsappDispatch(user.uid, payload);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        whatsappLogs: [
                          {
                            id: makeLocalId('wpp'),
                            ownerId: activeUid,
                            sentDate: todayISO(),
                            relatedId: payload.relatedId || '',
                            ...payload,
                          },
                          ...prev.whatsappLogs,
                        ],
                      }));
                    }
                  }}
                  onCreateAppointmentFromWhatsapp={async (input) => {
                    const aptPayload = {
                      clientId: input.clientId || '',
                      clientName: input.clientName,
                      clientWhatsapp: input.clientWhatsapp,
                      sellerName: input.sellerName,
                      roomLabel: 'Atendimento Boutique',
                      serviceType: input.serviceType,
                      date: input.date,
                      startTime: input.startTime,
                      durationMinutes: 45,
                      status: input.status,
                      estimatedValue: input.estimatedValue,
                      whatsappNotifiedAt: '',
                      notes: input.notes,
                    };
                    if (user) {
                      await createAppointment(user.uid, aptPayload);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        appointments: [{ id: makeLocalId('apt'), ownerId: activeUid, ...aptPayload }, ...prev.appointments],
                      }));
                    }
                    await logAudit({
                      action: 'AGENDAR_ATENDIMENTO_WHATSAPP',
                      actionType: 'CRIADO',
                      entity: 'appointments',
                      targetLabel: input.clientName,
                      summary: `Atendimento VIP agendado via WhatsApp para ${input.clientName} em ${input.date} às ${input.startTime}.`,
                    });
                  }}
                />
              )}

              {activeTab === 'import' && isTabAllowedForRole('import', activeRole) && capabilities.canManageCostsAndDre && (
                <ExcelImportView
                  accounts={accounts}
                  defaultInterestRate={defaultInterestRate}
                  onImportNotes={async (previews, accountId) => {
                    let count = previews.length;
                    if (user) {
                      count = await importNotesBatch(user.uid, previews, accountId);
                    } else {
                      updateLocalDb((prev) => {
                        const addedNotes: PromissoryNote[] = [];
                        const addedInsts: Installment[] = [];
                        previews.forEach((p) => {
                          const nid = makeLocalId('not');
                          addedNotes.push({
                            id: nid,
                            ownerId: activeUid,
                            clientName: p.clientName,
                            clientDocument: p.clientDocument,
                            clientPhone: p.clientPhone,
                            openingDate: p.openingDate,
                            firstDueDate: p.firstDueDate,
                            totalAmount: p.totalAmount,
                            installmentsCount: p.installments.length,
                            interestRateMonthly: p.interestRateMonthly,
                            accountId,
                            sellerName: p.sellerName,
                            roomLabel: 'Balcão Principal',
                            status: p.installments.every((i) => i.status === 'pago') ? 'quitada' : 'ativa',
                            source: 'excel',
                            notes: p.notes,
                          });
                          p.installments.forEach((inst) => {
                            addedInsts.push({
                              id: makeLocalId('ins'),
                              ownerId: activeUid,
                              noteId: nid,
                              clientName: p.clientName,
                              openingDate: p.openingDate,
                              installmentNumber: inst.installmentNumber,
                              totalInstallments: inst.totalInstallments,
                              amount: inst.amount,
                              paidAmount: inst.paidAmount,
                              dueDate: inst.dueDate,
                              paidDate: inst.paidDate,
                              status: inst.status,
                              notes: inst.notes,
                            });
                          });
                        });
                        return { ...prev, notes: [...addedNotes, ...prev.notes], installments: [...prev.installments, ...addedInsts] };
                      });
                    }
                    await logAudit({
                      action: 'IMPORTAR_EXCEL_NOTAS',
                      actionType: 'CRIADO',
                      entity: 'promissoryNotes',
                      summary: `${count} nota(s) promissória(s) transferidas via Excel.`,
                    });
                    return count;
                  }}
                  onImportTransactions={async (previews, accountId) => {
                    let count = previews.length;
                    if (user) {
                      count = await importTransactionsBatch(user.uid, previews, accountId);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        transactions: [
                          ...previews.map((tx) => ({
                            id: makeLocalId('trx'),
                            ownerId: activeUid,
                            type: tx.type,
                            costType: tx.costType,
                            category: tx.category || 'Importado Excel',
                            description: tx.description,
                            counterparty: tx.counterparty,
                            sellerName: tx.sellerName,
                            accountId,
                            noteId: '',
                            installmentId: '',
                            amount: tx.amount,
                            dueDate: tx.dueDate,
                            paidDate: tx.paidDate,
                            status: tx.status,
                          })),
                          ...prev.transactions,
                        ],
                      }));
                    }
                    await logAudit({
                      action: 'IMPORTAR_EXCEL_CONTAS',
                      actionType: 'CRIADO',
                      entity: 'transactions',
                      summary: `${count} lançamento(s) transferidos para Contas & DRE via Excel.`,
                    });
                    return count;
                  }}
                  onImportProducts={async (previews) => {
                    let count = previews.length;
                    if (user) {
                      count = await importProductsBatch(user.uid, previews);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        products: [
                          ...previews.map((p) => ({
                            id: makeLocalId('prd'),
                            ownerId: activeUid,
                            sku: p.sku,
                            barcode: p.barcode,
                            name: p.name,
                            category: p.category,
                            size: p.size,
                            color: p.color,
                            supplier: p.supplier,
                            brand: p.brand || '',
                            collection: p.collection || '',
                            season: p.season || '',
                            costPrice: p.costPrice,
                            salePrice: p.salePrice,
                            stockQty: p.stockQty,
                            minStockQty: p.minStockQty,
                          })),
                          ...prev.products,
                        ],
                      }));
                    }
                    await logAudit({
                      action: 'IMPORTAR_EXCEL_ESTOQUE',
                      actionType: 'CRIADO',
                      entity: 'products',
                      summary: `${count} peça(s) com código de barras transferidas para Catálogo via Excel.`,
                    });
                    return count;
                  }}
                  onImportClients={async (previews) => {
                    let count = previews.length;
                    if (user) {
                      count = await importClientsBatch(user.uid, previews);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        clients: [
                          ...previews.map((c) => ({
                            id: makeLocalId('cli'),
                            ownerId: activeUid,
                            recordCode: c.recordCode,
                            name: c.name,
                            cpfCnpj: c.cpfCnpj,
                            whatsapp: c.whatsapp,
                            email: c.email,
                            birthDate: '',
                            address: c.address,
                            preferredSize: c.preferredSize,
                            preferredStyle: c.preferredStyle,
                            measurements: '',
                            creditLimit: c.creditLimit,
                            status: 'ativo' as const,
                            notes: c.notes,
                          })),
                          ...prev.clients,
                        ],
                      }));
                    }
                    await logAudit({
                      action: 'IMPORTAR_EXCEL_CLIENTES',
                      actionType: 'CRIADO',
                      entity: 'clients',
                      summary: `${count} cliente(s) transferidos para Clientes & Fichas via Excel.`,
                    });
                    return count;
                  }}
                  onImportAppointments={async (previews) => {
                    let count = previews.length;
                    if (user) {
                      count = await importAppointmentsBatch(user.uid, previews);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        appointments: [
                          ...previews.map((a) => ({
                            id: makeLocalId('apt'),
                            ownerId: activeUid,
                            clientId: '',
                            clientName: a.clientName,
                            clientWhatsapp: a.clientWhatsapp,
                            sellerName: a.sellerName || 'Consultora Boutique',
                            roomLabel: 'Atendimento Boutique',
                            serviceType: a.serviceType || 'Atendimento Personalizado',
                            date: a.date,
                            startTime: a.startTime,
                            durationMinutes: a.durationMinutes || 45,
                            status: 'agendado' as const,
                            estimatedValue: a.estimatedValue,
                            whatsappNotifiedAt: '',
                            notes: a.notes,
                          })),
                          ...prev.appointments,
                        ],
                      }));
                    }
                    await logAudit({
                      action: 'IMPORTAR_EXCEL_ATENDIMENTOS',
                      actionType: 'CRIADO',
                      entity: 'appointments',
                      summary: `${count} agendamento(s) transferidos para Atendimentos VIP via Excel.`,
                    });
                    return count;
                  }}
                  onImportSellers={async (previews) => {
                    const remaining = Math.max(0, MAX_BOUTIQUE_SELLERS - sellers.length);
                    if (remaining === 0) {
                      throw new Error(`Limite máximo de ${MAX_BOUTIQUE_SELLERS} vendedoras já atingido.`);
                    }
                    const capped = previews.slice(0, remaining);
                    let count = capped.length;
                    if (user) {
                      count = await importSellersBatch(user.uid, capped);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        sellers: [
                          ...prev.sellers,
                          ...capped.map((s) => ({
                            id: makeLocalId('sel'),
                            ownerId: activeUid,
                            name: s.name,
                            role: s.role,
                            commissionPercent: s.commissionPercent,
                            monthlyGoal: s.monthlyGoal,
                            roomAssigned: 'Balcão Principal',
                            whatsapp: s.whatsapp,
                            active: true,
                          })),
                        ].slice(0, MAX_BOUTIQUE_SELLERS),
                      }));
                    }
                    await logAudit({
                      action: 'IMPORTAR_EXCEL_EQUIPE',
                      actionType: 'CRIADO',
                      entity: 'sellers',
                      summary: `${count} vendedora(s) transferidas para Equipe & Metas via Excel (máx. ${MAX_BOUTIQUE_SELLERS}).`,
                    });
                    return count;
                  }}
                  onCompleteRedirect={(mode) => {
                    if (mode === 'transactions' && capabilities.canManageCostsAndDre) setActiveTab('accounts');
                    else if (mode === 'products') setActiveTab('catalog');
                    else if (mode === 'clients') setActiveTab('clients');
                    else if (mode === 'appointments') setActiveTab('clients');
                    else if (mode === 'sellers' && capabilities.canManageSellersAndGoals) setActiveTab('sellers');
                    else setActiveTab('notes');
                  }}
                />
              )}

              {activeTab === 'reports' && isTabAllowedForRole('reports', activeRole) && capabilities.canViewAdminSection && (
                <ReportsView
                  businessName={businessName}
                  metrics={metrics}
                  inventoryMetrics={inventoryMetrics}
                  clients={clients}
                  products={products}
                  accounts={accounts}
                  transactions={scopedTransactions}
                  appointments={scopedAppointments}
                  consignments={scopedConsignments}
                  clientSummaries={clientSummaries}
                  clientScores={clientScoresResult.byNameMap}
                  notes={scopedNotes}
                  installments={scopedInstallments}
                  alerts30to45={alerts30to45}
                  alertMinDays={alertMinDays}
                  alertMaxDays={alertMaxDays}
                  saleRecords={saleRecords}
                  sellers={sellers}
                />
              )}

              {activeTab === 'attendance' && (
                <ErrorBoundary sectionLabel="Ponto & Banco de Horas">
                  <AttendanceWorkspaceView
                    ownerId={activeUid || 'workspace_boutique'}
                    operatorName={operatorDisplayName}
                    operatorEmail={operatorEmail}
                    isMasterAccount={isMasterSession}
                    sellers={sellers}
                    sellerAccessAccounts={sellerAccessAccounts}
                    onRecordAudit={logAudit}
                    onToast={showToast}
                  />
                </ErrorBoundary>
              )}

              {activeTab === 'governance' && isTabAllowedForRole('governance', activeRole) && capabilities.canManageBackupAndAudit && (
                <AdminGovernanceView
                  businessName={businessName}
                  userEmail={operatorEmail}
                  isMasterAccount={isMasterSession}
                  profile={profile}
                  auditLogs={auditLogs}
                  sellerAccessAccounts={sellerAccessAccounts}
                  diagnostic={diagnostic}
                  clients={clients}
                  products={products}
                  notes={notes}
                  installments={computedInstallments}
                  accounts={accounts}
                  transactions={transactions}
                  appointments={appointments}
                  consignments={consignments}
                  sellers={sellers}
                  activeSessions={workspaceSessions}
                  approvalRequests={approvalRequests}
                  currentStateForBackup={buildCurrentBoutiqueState()}
                  lastRollbackMeta={lastRollbackMeta}
                  onUpdateProfile={persistProfilePatch}
                  onRecordAudit={async (input) => {
                    await logAudit(input);
                  }}
                  onCreateSellerAccess={handleCreateSellerAccess}
                  onUpdateSellerAccessStatus={handleUpdateSellerAccessStatus}
                  onDeleteSellerAccess={handleDeleteSellerAccess}
                  onRefreshSessions={
                    operatorSession?.authMode === 'workspace_local'
                      ? async () => {
                          const list = await fetchWorkspaceSessions();
                          setWorkspaceSessions(list);
                        }
                      : undefined
                  }
                  onRevokeSession={
                    operatorSession?.authMode === 'workspace_local'
                      ? async (sessionId) => {
                          await revokeWorkspaceSession(sessionId);
                          const list = await fetchWorkspaceSessions();
                          setWorkspaceSessions(list);
                        }
                      : undefined
                  }
                  onResolveApproval={handleResolveApproval}
                  onApplyRestoredState={handleApplyRestoredState}
                  onRollbackLastRestore={handleRollbackLastRestore}
                  onQueryAuditLogsRange={
                    user
                      ? (startDateStr, endDateStr) =>
                          queryAuditLogsByDateRange({
                            uid: user.uid,
                            startDateStr,
                            endDateStr,
                          })
                      : undefined
                  }
                  onNavigateTab={safeNavigateTab}
                  onOpenSettings={() => setSettingsOpen(true)}
                  onLockNow={handleSecureLock}
                />
              )}

              {activeTab === 'backup_vault' && isTabAllowedForRole('backup_vault', activeRole) && capabilities.canAccessBackupHub && (
                <BackupsMemoryHubView
                  businessName={businessName}
                  userEmail={operatorEmail}
                  operatorName={operatorDisplayName}
                  activeRoleLabel={getRoleDisplayLabel(activeRole)}
                  isMasterAccount={isMasterSession}
                  canExportCriticalBackups={capabilities.canExportCriticalBackups}
                  canResetModelData={capabilities.canResetModelData}
                  canManageBackupAndAudit={capabilities.canManageBackupAndAudit}
                  canViewCostData={capabilities.canViewCostData}
                  profile={profile}
                  diagnostic={diagnostic}
                  metrics={metrics}
                  inventoryMetrics={dashboardInventoryMetrics}
                  clients={capabilities.canViewSensitiveClientPii ? clients : scopedClients}
                  products={products}
                  notes={capabilities.canViewCostData ? notes : scopedNotes}
                  installments={capabilities.canViewCostData ? computedInstallments : scopedInstallments}
                  accounts={capabilities.canViewCostData ? accounts : []}
                  transactions={capabilities.canViewCostData ? transactions : scopedTransactions}
                  appointments={capabilities.canViewCostData ? appointments : scopedAppointments}
                  consignments={capabilities.canViewCostData ? consignments : scopedConsignments}
                  sellers={sellers}
                  clientSummaries={clientSummaries}
                  alerts30to45={alerts30to45}
                  alertMinDays={alertMinDays}
                  alertMaxDays={alertMaxDays}
                  auditLogs={auditLogs}
                  currentStateForBackup={buildCurrentBoutiqueState()}
                  lastRollbackMeta={lastRollbackMeta}
                  seeding={seeding}
                  onRecordAudit={async (input) => {
                    await logAudit(input);
                  }}
                  onApplyRestoredState={handleApplyRestoredState}
                  onRollbackLastRestore={handleRollbackLastRestore}
                  onSeedSample={handleSeedSampleFromHub}
                  onClearSampleModel={handleClearSampleModel}
                  onResetAllSandbox={operatorSession?.authMode === 'workspace_local' ? handleResetAllSandbox : undefined}
                  onQueryAuditLogsRange={
                    user
                      ? (startDateStr, endDateStr) =>
                          queryAuditLogsByDateRange({
                            uid: user.uid,
                            startDateStr,
                            endDateStr,
                          })
                      : undefined
                  }
                  onNavigateTab={safeNavigateTab}
                  inactivityLockMinutes={inactivityLockMinutes}
                  onChangeInactivityLockMinutes={handleChangeInactivityLockMinutes}
                  hasCloudSync={Boolean(user)}
                />
              )}
              </div>
            </>
          )}
        </main>
      </div>

      {/* Modals & Overlays */}
      <KeyboardShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <AiBoutiqueCopilotDrawer
        open={copilotOpen}
        onClose={() => setCopilotOpen(false)}
        activeTab={activeTab}
        businessName={businessName}
        metrics={metrics}
        clients={scopedClients}
        products={products}
        notes={scopedNotes}
        installments={scopedInstallments}
        transactions={scopedTransactions}
        appointments={scopedAppointments}
        consignments={scopedConsignments}
        alerts30to45={alerts30to45}
        activeRole={activeRole}
        structuralSettings={structuralSettings}
        onNavigateTab={safeNavigateTab}
      />

      <BoutiqueSettingsModal
        open={settingsOpen}
        profile={profile}
        onClose={() => setSettingsOpen(false)}
        onSave={async (data) => {
          await persistProfilePatch(data);
          await logAudit({
            action: 'ATUALIZAR_PARAMETROS',
            actionType: 'ATUALIZADO',
            entity: 'settings',
            summary: 'Parâmetros gerais da Toque Final Boutique atualizados.',
          });
        }}
      />

      <PinLockOverlay
        open={pinLocked}
        businessName={businessName}
        pinCodeHash={profile?.pinCodeHash || ''}
        onVerifyServerMasterPin={
          operatorSession?.authMode === 'workspace_local'
            ? (pin) => verifyWorkspaceMasterPin(pin)
            : undefined
        }
        onUnlock={() => {
          setPinLocked(false);
          if (pendingRoleAfterPin) {
            setMasterPreviewRole(pendingRoleAfterPin === 'dono_gestor' ? null : pendingRoleAfterPin);
            void logAudit({
              action: 'TROCA_PERFIL',
              actionType: 'ATUALIZADO',
              entity: 'seguranca',
              summary: `Acesso liberado por PIN para perfil ${pendingRoleAfterPin}.`,
            });
            setPendingRoleAfterPin(null);
          }
        }}
        onEmergencyDisablePin={async () => {
          await persistProfilePatch({ pinEnabled: false, pinCodeHash: '' });
          await logAudit({
            action: 'PIN_REDEFINIDO',
            actionType: 'ATUALIZADO',
            entity: 'seguranca',
            summary: 'Bloqueio por PIN desativado via sessão proprietária autenticada.',
            status: 'alerta',
          });
          setPinLocked(false);
          if (pendingRoleAfterPin) {
            setMasterPreviewRole(pendingRoleAfterPin === 'dono_gestor' ? null : pendingRoleAfterPin);
            setPendingRoleAfterPin(null);
          }
        }}
      />

      <QuickSaleModal
        isOpen={isQuickSaleModalOpen}
        onClose={() => setIsQuickSaleModalOpen(false)}
        products={products}
        clients={scopedClients}
        accounts={accounts}
        sellersList={scopedSellersList}
        activeSellerDefault={dataSellerFilter !== ALL_SELLERS_FILTER ? dataSellerFilter : ''}
        defaultInterestRate={defaultInterestRate}
        defaultCardFeePercent={profile?.defaultCardFeePercent}
        defaultTaxPercent={profile?.defaultTaxPercent}
        defaultCommissionPercent={profile?.defaultCommissionPercent}
        maxDiscountPercent={capabilities.maxDiscountPercent}
        onRecordSale={handleRecordBoutiqueSale}
      />

      <QuickReceiptModal
        isOpen={isQuickReceiptModalOpen}
        onClose={() => setIsQuickReceiptModalOpen(false)}
        installments={scopedInstallments}
        consignments={scopedConsignments}
        clients={scopedClients}
        accounts={accounts}
        sellersList={scopedSellersList}
        activeSellerDefault={dataSellerFilter !== ALL_SELLERS_FILTER ? dataSellerFilter : ''}
        onSubmitReceipt={handleSubmitQuickReceipt}
      />

      <BarcodeScannerModal
        open={stockScannerOpen}
        mode="lookup"
        products={products}
        onClose={() => setStockScannerOpen(false)}
        onDetectedCode={(_code, matched) => {
          setStockScannerOpen(false);
          if (matched) {
            setActiveTab('catalog');
          }
        }}
      />

      {overviewDossierClient && (
        <UnifiedClientDossierModal
          businessName={businessName}
          client={overviewDossierClient}
          clientScore={clientScoresResult.byNameMap.get(
            overviewDossierClient.name.trim().toLowerCase()
          )}
          records={scopedClientRecords}
          notes={scopedNotes}
          installments={scopedInstallments}
          appointments={scopedAppointments}
          consignments={scopedConsignments}
          transactions={scopedTransactions}
          saleRecords={saleRecords}
          salesReturns={salesReturns}
          quotes={scopedQuotes}
          legalTerms={scopedLegalTerms}
          lookbooks={scopedLookbooks}
          stockReservations={stockReservations}
          whatsappLogs={scopedWhatsappLogs}
          sellersList={scopedSellersList}
          canViewSensitiveClientPii={capabilities.canViewSensitiveClientPii}
          storeCredits={storeCredits}
          giftCards={giftCards}
          wishlistItems={wishlistItems}
          onClose={() => setOverviewDossierClientName(null)}
          onOpenNewNoteForClient={(client) => {
            setOverviewDossierClientName(null);
            setPrefillNoteClient(client);
            setActiveTab('notes');
            setIsNewNoteModalOpen(true);
          }}
          onOpenConsignmentsForClient={(client) => {
            setOverviewDossierClientName(null);
            setPrefillConsignmentClient(client);
            setActiveTab('consignments');
          }}
          onOpenAppointmentsForClient={() => {
            setOverviewDossierClientName(null);
            setActiveTab('clients');
          }}
          onSaveMeasurements={handleSaveClientMeasurements}
          onQuickUpdateClient={async (clientId, input) => {
            if (user) {
              await updateClient(clientId, input);
            } else {
              updateLocalDb((prev) => ({
                ...prev,
                clients: prev.clients.map((c) => (c.id === clientId ? { ...c, ...input } : c)),
              }));
            }
            await logAudit({
              action: 'ATUALIZAR_CLIENTE',
              actionType: 'ATUALIZADO',
              entity: 'clients',
              entityId: clientId,
              targetLabel: input.name,
              summary: `Cadastro de "${input.name}" atualizado diretamente no Dossiê 360° (status: ${input.status}).`,
            });
          }}
          onAddStoreCredit={handleAddStoreCredit}
          onCreateWishlistItem={handleCreateWishlistItem}
          onUpdateClientLgpd={handleUpdateClientLgpd}
        />
      )}

      {/* Global Action Toast Notifications */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-[120] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-3 sm:px-0"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-xl border shadow-2xl text-xs font-medium backdrop-blur-md ${
                t.type === 'success'
                  ? 'bg-[#0b1f18]/95 border-emerald-500/50 text-emerald-100'
                  : t.type === 'warn'
                    ? 'bg-[#211a08]/95 border-amber-500/50 text-amber-100'
                    : 'bg-[#260b0e]/95 border-red-500/60 text-red-100'
              }`}
            >
              {t.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    t.type === 'warn' ? 'text-amber-400' : 'text-red-400'
                  }`}
                />
              )}
              <span className="flex-1 leading-snug">{t.message}</span>
              <button
                type="button"
                aria-label="Fechar notificação"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                className="text-zinc-400 hover:text-white shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
