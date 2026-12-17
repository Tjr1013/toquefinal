import React, { useEffect, useMemo, useState } from 'react';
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
  Award,
  BarChart3,
  BellRing,
  Boxes,
  Calculator,
  CalendarClock,
  CalendarRange,
  Camera,
  ClipboardList,
  Cloud,
  Clock3,
  FileSignature,
  FileSpreadsheet,
  FileText,
  Keyboard,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  PackageCheck,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Users,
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
  todayISO,
} from './lib/financeEngine';
import { computeAllClientScores } from './lib/clientScoreEngine';
import { BoutiqueSecurityDiagnostic, runBoutiqueSecurityDiagnostic } from './lib/auditEngine';
import { getAdjustedStockQuantity, validateStockAdjustment } from './lib/inventoryEngine';
import { prepareBoutiqueSale } from './lib/salesEngine';
import {
  createSellerAccessPayload,
  loadLocalSellerAccessAccounts,
  saveLocalSellerAccessAccounts,
} from './lib/authRegistry';
import {
  buildLocalAuditEntry,
  buildLocalSeedState,
  createDefaultLocalProfile,
  loadLocalBoutiqueState,
  LocalBoutiqueState,
  makeLocalId,
  saveLocalBoutiqueState,
} from './lib/localBoutiqueStore';
import {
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
  deleteAppointment,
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
  updateAppointmentStatus,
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
  isTabAllowedForRole,
  MAX_BOUTIQUE_SELLERS,
  normalizeFilterKey,
  resolveUniqueSellersList,
} from './lib/rbac';
import {
  ActiveTab,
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
  ClientMeasurementEntry,
  ClientRegistrationRecord,
  FinancialAccount,
  FinancialTransaction,
  FitPreference,
  Installment,
  InstallmentStatus,
  OperatorSession,
  PromissoryNote,
  SellerAccessStatus,
  ThemeVariant,
  UserProfile,
  UserRoleMode,
  WhatsappDispatchLog,
} from './types/finance';
import { EmployeeClockAccess } from './types/attendance';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { OverviewDashboard } from './components/OverviewDashboard';
import { AnnualReportsView } from './components/AnnualReportsView';
import { SellersAndRoomsView } from './components/SellersAndRoomsView';
import { StockControlView } from './components/StockControlView';
import { AdminGovernanceView } from './components/AdminGovernanceView';
import { ClientsView } from './components/ClientsView';
import { AppointmentsView } from './components/AppointmentsView';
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
import { TimeClockDashboard } from './components/TimeClockDashboard';

const TAB_LABELS: Record<ActiveTab, string> = {
  overview: 'Visão Geral & Indicadores',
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
  whatsapp: 'Notificações Automáticas (WhatsApp & E-mail)',
  import: 'Transferir Planilhas Excel',
  reports: 'Relatórios, Auditoria & Exportação',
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
  const [dataLoading, setDataLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [sellerFilter, setSellerFilter] = useState<string>(ALL_SELLERS_FILTER);
  const [isNewNoteModalOpen, setIsNewNoteModalOpen] = useState(false);
  const [prefillNoteClient, setPrefillNoteClient] = useState<BoutiqueClient | null>(null);
  const [prefillConsignmentClient, setPrefillConsignmentClient] = useState<BoutiqueClient | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pinLocked, setPinLocked] = useState(false);
  const [pendingRoleAfterPin, setPendingRoleAfterPin] = useState<UserRoleMode | null>(null);
  const [stockScannerOpen, setStockScannerOpen] = useState(false);
  const [overviewDossierClientName, setOverviewDossierClientName] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [diagnostic, setDiagnostic] = useState<BoutiqueSecurityDiagnostic>(DEFAULT_DIAGNOSTIC);

  const isAuthenticated = Boolean(user && operatorSession?.authMode === 'google_cloud');
  const isMasterSession = Boolean(user && operatorSession?.isMaster);
  const activeRole: UserRoleMode = isMasterSession
    ? profile?.activeRole || 'dono_gestor'
    : 'vendedora';
  const themeMode: ThemeVariant = profile?.themeMode || 'obsidian_rubi_ouro';
  const capabilities = useMemo(
    () => getRoleCapabilities(activeRole, isMasterSession),
    [activeRole, isMasterSession]
  );

  const activeUid = user?.uid || '';
  const operatorEmail = operatorSession?.email || user?.email || '';
  const operatorDisplayName = operatorSession?.displayName || profile?.displayName || operatorEmail;
  const dataSellerFilter = capabilities.canAccessAllSellersFilter
    ? sellerFilter
    : operatorDisplayName || '__unassigned_seller__';

  // Persist local state helper (used when authenticated via Master/Seller credentials without Firebase Auth user)
  const updateLocalDb = (updater: (prev: LocalBoutiqueState) => LocalBoutiqueState) => {
    const current = loadLocalBoutiqueState(activeUid, operatorEmail, operatorDisplayName);
    const next = updater(current);
    saveLocalBoutiqueState(next);
    setProfile(next.profile);
    setAccounts(next.accounts);
    setProducts(next.products);
    setNotes(next.notes);
    setInstallments(next.installments);
    setTransactions(next.transactions);
    setClients(next.clients);
    setClientRecords(next.clientRecords);
    setAppointments(next.appointments);
    setWhatsappLogs(next.whatsappLogs);
    setSellers(next.sellers);
    setAuditLogs(next.auditLogs);
    setQuotes(next.quotes);
    setLegalTerms(next.legalTerms);
    setLookbooks(next.lookbooks);
    setConsignments(next.consignments);
  };

  // Apply active color theme
  useEffect(() => {
    document.documentElement.setAttribute('data-tf-theme', themeMode);
  }, [themeMode]);

  // Redirect away from admin-only tabs when in Vendedora role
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
        try {
          const p = await ensureUserProfile(
            firebaseUser.uid,
            firebaseUser.email || '',
            firebaseUser.displayName || ''
          );
          setProfile(p);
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
        setOperatorSession(null);
        setClockOnlyAccess(null);
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // Load Local State when authenticated via Master/Seller credentials without Google Auth
  useEffect(() => {
    if (!authReady || user) return;
    if (!operatorSession) {
      setProfile(null);
      setAccounts([]);
      setProducts([]);
      setNotes([]);
      setInstallments([]);
      setTransactions([]);
      setClients([]);
      setClientRecords([]);
      setAppointments([]);
      setWhatsappLogs([]);
      setSellers([]);
      setAuditLogs([]);
      setQuotes([]);
      setLegalTerms([]);
      setLookbooks([]);
      setConsignments([]);
      setDataLoading(false);
      return;
    }

    const loaded = loadLocalBoutiqueState(
      activeUid,
      operatorSession.email,
      operatorSession.displayName
    );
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
    setDataLoading(false);
  }, [authReady, user, operatorSession, activeUid]);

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
        profile?.lastAuditConsultedAt,
        profile?.autoBackupReminderDays ?? 7
      ),
    [auditLogs, profile?.lastAuditConsultedAt, profile?.autoBackupReminderDays]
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
    if (!isAuthenticated || !user) {
      throw new Error('Uma sessão autenticada é necessária para registrar a auditoria.');
    }
    const actorPayload = {
      actorName: operatorDisplayName || 'Operador Boutique',
      actorEmail: operatorEmail,
      actorRole: activeRole,
      ...input,
    };
    await recordAuditLog(user.uid, actorPayload);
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
    } finally {
      setOperatorSession(null);
      setPinLocked(false);
      setAuthError(null);
      if (user) {
        await signOut(auth);
      }
    }
  };

  const handleSecureLock = () => {
    setPendingRoleAfterPin(null);
    if (user) {
      void handleSignOut().catch((error) => {
        setAuthError(error instanceof Error ? error.message : 'Falha ao encerrar a sessão.');
      });
      return;
    }
    setPinLocked(true);
  };

  const persistProfilePatch = async (data: Partial<UserProfile>) => {
    if (user) {
      await updateUserSettings(user.uid, data);
    } else {
      updateLocalDb((prev) => ({
        ...prev,
        profile: { ...prev.profile, ...data },
      }));
    }
  };

  const handleRoleSwitch = (nextRole: UserRoleMode) => {
    if (!isAuthenticated || !isMasterSession || nextRole === activeRole) return;
    if (nextRole === 'dono_gestor' && profile?.pinEnabled && profile?.pinCodeHash) {
      setPendingRoleAfterPin('dono_gestor');
      setPinLocked(true);
      return;
    }
    void persistProfilePatch({ activeRole: nextRole });
    void logAudit({
      action: 'TROCA_PERFIL',
      actionType: 'ATUALIZADO',
      entity: 'seguranca',
      targetLabel: nextRole,
      summary: `Perfil alternado para ${nextRole === 'dono_gestor' ? 'Dono / Gestor' : 'Vendedora'}.`,
      status: 'sucesso',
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

  // Master-only Seller Access Management Handlers
  const handleCreateSellerAccess = async (input: {
    name: string;
    email: string;
    commissionPercent: number;
    monthlyGoal: number;
    whatsapp: string;
    initialStatus: SellerAccessStatus;
    notes: string;
  }) => {
    if (!isMasterSession) {
      throw new Error('Apenas a Conta Mestre pode cadastrar e liberar acessos.');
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
      // Ensure Seller profile exists if within cap
      const hasSellerProfile = sellers.some(
        (s) => s.name.trim().toLowerCase() === payload.name.trim().toLowerCase()
      );
      if (!hasSellerProfile && sellers.length < MAX_BOUTIQUE_SELLERS) {
        await createSeller(user.uid, {
          name: payload.name,
          role: 'vendedora',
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

      const hasSellerProfile = sellers.some(
        (s) => s.name.trim().toLowerCase() === payload.name.trim().toLowerCase()
      );
      if (!hasSellerProfile && sellers.length < MAX_BOUTIQUE_SELLERS) {
        updateLocalDb((prev) => ({
          ...prev,
          sellers: [
            ...prev.sellers,
            {
              id: makeLocalId('sel'),
              ownerId: activeUid,
              name: payload.name,
              role: 'vendedora',
              commissionPercent: payload.commissionPercent,
              monthlyGoal: payload.monthlyGoal,
              roomAssigned: 'Balcão Principal',
              whatsapp: payload.whatsapp,
              active: payload.status === 'aprovado',
            },
          ],
        }));
      }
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
    if (user) {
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
    if (user) {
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
      summary: `Acesso da vendedora ${target?.name || accessId} (${target?.email || ''}) excluído pela Conta Mestre.`,
      status: 'alerta',
    });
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
        { id: 'annual', label: 'Relatórios Anuais', icon: <CalendarRange className="w-4 h-4" /> },
      ],
    },
    {
      title: 'Clientes & Atendimento',
      items: [
        { id: 'clients', label: 'Registro Geral Clientes', icon: <Users className="w-4 h-4" /> },
        { id: 'appointments', label: 'Atendimentos VIP', icon: <CalendarClock className="w-4 h-4" /> },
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
        { id: 'governance', label: 'Mestre, Cofre & Auditoria', icon: <ShieldCheck className="w-4 h-4" /> },
      ],
    },
  ];

  const handleStockAdjustment = async (
    product: BoutiqueProduct,
    delta: number,
    reason: string
  ) => {
    const cleanReason = validateStockAdjustment(delta, reason);
    if (user) {
      await adjustProductStock(user.uid, product.id, delta, reason);
      await logAudit({
        action: 'AJUSTAR_ESTOQUE',
        actionType: delta < 0 ? 'BAIXA' : 'CRIADO',
        entity: 'products',
        entityId: product.id,
        targetLabel: product.name,
        summary: `Estoque de "${product.name}" ajustado.`,
        details: `Motivo: ${cleanReason}; variação: ${delta > 0 ? '+' : ''}${delta}.`,
      });
      return;
    }

    const currentProduct = products.find((item) => item.id === product.id);
    if (!currentProduct) throw new Error('A peça não existe mais no catálogo.');
    const nextQty = getAdjustedStockQuantity(currentProduct.stockQty, delta);
    const auditPayload = {
      actorName: operatorDisplayName || 'Operador Boutique',
      actorEmail: operatorEmail,
      actorRole: activeRole,
      action: 'AJUSTAR_ESTOQUE',
      actionType: delta < 0 ? 'BAIXA' as const : 'CRIADO' as const,
      entity: 'products',
      entityId: product.id,
      targetLabel: currentProduct.name,
      summary: `Estoque de "${currentProduct.name}" ajustado de ${currentProduct.stockQty} para ${nextQty}.`,
      details: `Motivo: ${cleanReason}; variação: ${delta > 0 ? '+' : ''}${delta}.`,
      status: 'sucesso' as const,
    };
    const auditEntry = buildLocalAuditEntry(activeUid, auditPayload);
    updateLocalDb((prev) => ({
      ...prev,
      products: prev.products.map((item) =>
        item.id === product.id ? { ...item, stockQty: nextQty } : item
      ),
      auditLogs: [auditEntry, ...prev.auditLogs].slice(0, 400),
    }));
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
                    onClick={() => setActiveTab(item.id)}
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
                {isMasterSession ? 'Mestre' : 'Vendedora'}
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
                        setActiveTab(item.id);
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
              onNavigateTab={(tab) => setActiveTab(tab)}
            />
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              title="Atalhos de teclado (?)"
              className="hidden md:inline-flex items-center justify-center p-2 text-zinc-400 hover:text-white bg-[#18181B] border border-zinc-800 rounded-lg"
            >
              <Keyboard className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('import')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-200 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-amber-400" />
              Excel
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
                    onOpenAudit={() => setActiveTab('governance')}
                    onMarkReviewed={async () => {
                      await persistProfilePatch({
                        lastAuditConsultedAt: new Date().toISOString(),
                      });
                      await logAudit({
                        action: 'AUDITORIA_REVISADA',
                        actionType: 'APROVACAO',
                        entity: 'auditoria',
                        summary: 'Revisão periódica de auditoria e segurança confirmada pelo painel rápido.',
                        status: 'sucesso',
                      });
                    }}
                  />
                </div>
              )}

              {activeTab === 'overview' && (
                <OverviewDashboard
                  metrics={metrics}
                  inventoryMetrics={dashboardInventoryMetrics}
                  monthlyData={monthlyData}
                  agingData={agingData}
                  accountBalances={capabilities.canViewCostData ? accountBalances : []}
                  clientSummaries={clientSummaries}
                  notes={scopedNotes}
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
                  seeding={seeding}
                  onSeedSample={async () => {
                    setSeeding(true);
                    try {
                      if (user) {
                        await seedSamplePortfolio(user.uid);
                      } else {
                        updateLocalDb((prev) => buildLocalSeedState(prev, activeUid));
                      }
                      await logAudit({
                        action: 'POPULAR_BASE_MODELO',
                        actionType: 'CRIADO',
                        entity: 'sistema',
                        summary: 'Base modelo da boutique carregada para testes operacionais.',
                      });
                    } finally {
                      setSeeding(false);
                    }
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
                  onNavigate={(tab) => setActiveTab(tab)}
                  onOpenClientDossier={(clientName) => setOverviewDossierClientName(clientName)}
                />
              )}

              {activeTab === 'annual' && capabilities.canViewAdminSection && (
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
                />
              )}

              {activeTab === 'sellers' && capabilities.canViewAdminSection && (
                <SellersAndRoomsView
                  sellers={sellers}
                  sellerPerformance={sellerPerformance}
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
                  onOpenExcelImport={() => setActiveTab('import')}
                  onOpenAccessManager={() => setActiveTab('governance')}
                />
              )}

              {activeTab === 'catalog' && (
                <CatalogSalesView
                  products={capabilities.canViewCostData ? products : []}
                  inventoryMetrics={inventoryMetrics}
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
                  onCreateProduct={async (input) => {
                    if (user) {
                      await createProduct(user.uid, input);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        products: [{ id: makeLocalId('prd'), ownerId: activeUid, ...input }, ...prev.products],
                      }));
                    }
                    await logAudit({
                      action: 'CADASTRAR_PECA',
                      actionType: 'CRIADO',
                      entity: 'products',
                      targetLabel: `${input.name} (${input.sku})`,
                      summary: `Peça "${input.name}" (${input.sku}) cadastrada com estoque ${input.stockQty}.`,
                    });
                  }}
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
                  onRecordSale={async (input) => {
                    const prepared = prepareBoutiqueSale(input, activeUid);
                    if (user) {
                      await recordBoutiqueSale(user.uid, input);
                    } else {
                      const today = todayISO();
                      const finalTotal = prepared.finalTotal;
                      const summaryText = prepared.summaryText;
                      updateLocalDb((prev) => {
                        const updatedProducts = prev.products.map((p) => {
                          const sold = prepared.items.find((i) => i.product.id === p.id);
                          return sold ? { ...p, stockQty: p.stockQty - sold.quantity } : p;
                        });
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
                            notes: [newNote, ...prev.notes],
                            installments: [...prev.installments, ...newInsts],
                          };
                        }
                        const newTx: FinancialTransaction = {
                          id: makeLocalId('trx'),
                          ownerId: activeUid,
                          type: 'receita',
                          costType: 'variavel',
                          category: input.paymentMethod === 'cartao' ? 'Venda Cartão Boutique' : 'Venda à Vista Boutique',
                          description: `Venda Boutique: ${summaryText}; subtotal R$ ${prepared.subtotal.toFixed(2)}; desconto R$ ${prepared.discount.toFixed(2)}`,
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
                          transactions: [newTx, ...prev.transactions],
                        };
                      });
                    }
                    await logAudit({
                      action: 'VENDA_PDV',
                      actionType: 'CRIADO',
                      entity: 'sales',
                      targetLabel: input.clientName,
                      summary: `Venda PDV (${input.paymentMethod}) para ${input.clientName}: subtotal R$ ${prepared.subtotal.toFixed(2)}, desconto R$ ${prepared.discount.toFixed(2)}, total R$ ${prepared.finalTotal.toFixed(2)}.`,
                      details: prepared.summaryText,
                    });
                  }}
                />
              )}

              {activeTab === 'stock' && (
                <StockControlView
                  products={products}
                  inventoryMetrics={inventoryMetrics}
                  stockRows={stockRows}
                  notes={scopedNotes}
                  transactions={scopedTransactions}
                  appointments={scopedAppointments}
                  canViewCostData={capabilities.canViewCostData}
                  canManageProducts={capabilities.canManageCatalog}
                  onAdjustStock={handleStockAdjustment}
                  onOpenBarcodeLookup={() => setStockScannerOpen(true)}
                  onOpenImportProducts={() => setActiveTab('import')}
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
                  whatsappLogs={scopedWhatsappLogs}
                  sellersList={scopedSellersList}
                  clientSummaries={clientSummaries}
                  clientScores={clientScoresResult.byNameMap}
                  canDeleteCriticalRecords={capabilities.canDeleteCriticalRecords}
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
                  onOpenExcelImport={() => setActiveTab('import')}
                />
              )}

              {activeTab === 'appointments' && (
                <AppointmentsView
                  appointments={scopedAppointments}
                  clients={scopedClients}
                  businessName={businessName}
                  onCreateAppointment={async (input) => {
                    if (user) {
                      await createAppointment(user.uid, input);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        appointments: [{ id: makeLocalId('apt'), ownerId: activeUid, ...input }, ...prev.appointments],
                      }));
                    }
                    await logAudit({
                      action: 'AGENDAR_ATENDIMENTO_VIP',
                      actionType: 'CRIADO',
                      entity: 'appointments',
                      targetLabel: input.clientName,
                      summary: `Atendimento "${input.serviceType}" agendado para ${input.clientName} com ${input.sellerName} (${input.date} ${input.startTime}).`,
                    });
                  }}
                  onUpdateStatus={async (id, status, notified) => {
                    const target = appointments.find((a) => a.id === id);
                    if (user) {
                      await updateAppointmentStatus(id, status, notified);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        appointments: prev.appointments.map((a) =>
                          a.id === id
                            ? { ...a, status, ...(notified !== undefined ? { whatsappNotifiedAt: notified } : {}) }
                            : a
                        ),
                      }));
                    }
                    await logAudit({
                      action: 'STATUS_ATENDIMENTO',
                      actionType: 'ATUALIZADO',
                      entity: 'appointments',
                      entityId: id,
                      targetLabel: target?.clientName || id,
                      summary: `Status do atendimento de ${target?.clientName || id} alterado para "${status}".`,
                    });
                  }}
                  onDeleteAppointment={async (id) => {
                    const target = appointments.find((a) => a.id === id);
                    if (user) {
                      await deleteAppointment(id);
                    } else {
                      updateLocalDb((prev) => ({
                        ...prev,
                        appointments: prev.appointments.filter((a) => a.id !== id),
                      }));
                    }
                    await logAudit({
                      action: 'EXCLUIR_ATENDIMENTO',
                      actionType: 'EXCLUIDO',
                      entity: 'appointments',
                      entityId: id,
                      targetLabel: target?.clientName || id,
                      summary: `Agendamento de ${target?.clientName || id} excluído.`,
                      status: 'alerta',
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
                    setActiveTab('appointments');
                  }}
                />
              )}

              {activeTab === 'legal' && (
                <LegalTermsView
                  businessName={businessName}
                  clients={scopedClients}
                  legalTerms={scopedLegalTerms}
                  sellersList={scopedSellersList}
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
                  onRevertInstallment={async (inst) => {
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
                  }}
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

              {activeTab === 'accounts' && capabilities.canManageCostsAndDre && (
                <AccountsControlView
                  accountBalances={accountBalances}
                  transactions={scopedTransactions}
                  metrics={metrics}
                  efficiencyTips={efficiencyTips}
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

              {activeTab === 'pricing' && capabilities.canViewAdminSection && (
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

              {activeTab === 'import' && (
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
                    else if (mode === 'appointments') setActiveTab('appointments');
                    else if (mode === 'sellers' && capabilities.canManageSellersAndGoals) setActiveTab('sellers');
                    else setActiveTab('notes');
                  }}
                />
              )}

              {activeTab === 'reports' && capabilities.canViewAdminSection && (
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
                />
              )}

              {activeTab === 'attendance' && isMasterSession && user && (
                <TimeClockDashboard
                  ownerId={user.uid}
                  sellerAccessAccounts={sellerAccessAccounts}
                  onRecordExport={async (rowCount) => {
                    await logAudit({
                      action: 'EXPORTAR_RELATORIO_PONTO',
                      actionType: 'EXPORTACAO',
                      entity: 'attendanceDays',
                      summary: `Relatório de ponto exportado em CSV com ${rowCount} registro(s).`,
                    });
                  }}
                />
              )}

              {activeTab === 'governance' && capabilities.canManageBackupAndAudit && (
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
                  onUpdateProfile={persistProfilePatch}
                  onRecordAudit={async (input) => {
                    await logAudit(input);
                  }}
                  onCreateSellerAccess={handleCreateSellerAccess}
                  onUpdateSellerAccessStatus={handleUpdateSellerAccessStatus}
                  onDeleteSellerAccess={handleDeleteSellerAccess}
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
                  onNavigateTab={(tab) => setActiveTab(tab)}
                  onOpenSettings={() => setSettingsOpen(true)}
                  onLockNow={handleSecureLock}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Modals & Overlays */}
      <KeyboardShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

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
        onUnlock={() => {
          setPinLocked(false);
          if (pendingRoleAfterPin) {
            void persistProfilePatch({ activeRole: pendingRoleAfterPin });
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
            await persistProfilePatch({ activeRole: pendingRoleAfterPin });
            setPendingRoleAfterPin(null);
          }
        }}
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
          whatsappLogs={scopedWhatsappLogs}
          sellersList={scopedSellersList}
          onClose={() => setOverviewDossierClientName(null)}
          onOpenNewNoteForClient={(client) => {
            setOverviewDossierClientName(null);
            setPrefillNoteClient(client);
            setActiveTab('notes');
            setIsNewNoteModalOpen(true);
          }}
          onSaveMeasurements={handleSaveClientMeasurements}
        />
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
