import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Gift,
  LayoutGrid,
  Mail,
  MessageCircle,
  PackageCheck,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Table2,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueConsignment,
  BoutiqueLegalTerm,
  BoutiqueLookbookItem,
  BoutiqueProduct,
  BoutiqueQuote,
  ClientMeasurementEntry,
  ClientRecordType,
  ClientRegistrationRecord,
  ClientScoreSummary,
  ClientScoreTier,
  ClientStatus,
  ClientSummary,
  FinancialTransaction,
  FitPreference,
  GiftCardRecord,
  InstallmentComputed,
  PromissoryNote,
  SaleReturnExchange,
  SaleTransactionRecord,
  StockReservation,
  StoreCreditEntry,
  VipLoyaltyTier,
  WhatsappDispatchLog,
  WishlistItem,
} from '../types/finance';
import {
  buildWhatsappLink,
  formatCurrencyBRL,
  formatDateBR,
  formatWhatsappDisplay,
  todayISO,
} from '../lib/financeEngine';
import { maskSensitiveDocument, maskSensitivePhone } from '../lib/rbac';
import { SCORE_TIER_META } from '../lib/clientScoreEngine';
import { formatBrazilianTaxId, validateBrazilianTaxId } from '../lib/brazilianTaxId';
import {
  getVipTierConfig,
  normalizeVipTier,
  resolveClientVipDiscount,
  VIP_LOYALTY_TIERS,
} from '../lib/vipLoyalty';
import { UnifiedClientDossierModal } from './UnifiedClientDossierModal';

interface ClientsViewProps {
  businessName?: string;
  clients: BoutiqueClient[];
  clientRecords: ClientRegistrationRecord[];
  notes: PromissoryNote[];
  installments: InstallmentComputed[];
  appointments: BoutiqueAppointment[];
  consignments?: BoutiqueConsignment[];
  transactions?: FinancialTransaction[];
  saleRecords?: SaleTransactionRecord[];
  salesReturns?: SaleReturnExchange[];
  quotes?: BoutiqueQuote[];
  legalTerms?: BoutiqueLegalTerm[];
  lookbooks?: BoutiqueLookbookItem[];
  stockReservations?: StockReservation[];
  whatsappLogs?: WhatsappDispatchLog[];
  products?: BoutiqueProduct[];
  storeCredits?: StoreCreditEntry[];
  giftCards?: GiftCardRecord[];
  wishlistItems?: WishlistItem[];
  sellersList?: string[];
  clientSummaries: ClientSummary[];
  clientScores?: Map<string, ClientScoreSummary>;
  canDeleteCriticalRecords?: boolean;
  canViewSensitiveClientPii?: boolean;
  onCreateClient: (input: Omit<BoutiqueClient, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdateClient: (
    clientId: string,
    input: Omit<BoutiqueClient, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onSaveClientMeasurements?: (
    client: BoutiqueClient,
    input: {
      fitPreference: FitPreference;
      measurementHistory: ClientMeasurementEntry[];
      measurements: string;
      preferredSize: string;
    }
  ) => Promise<void>;
  onDeleteClient: (clientId: string) => Promise<void>;
  onCreateRecord: (input: {
    clientId: string;
    clientName: string;
    date: string;
    sellerName: string;
    recordType: ClientRecordType;
    summary: string;
    piecesOfInterest: string;
    measurementsNote: string;
    nextFollowUpDate: string;
  }) => Promise<void>;
  onDeleteRecord: (recordId: string) => Promise<void>;
  onAddStoreCredit?: (input: {
    clientId: string;
    clientName: string;
    type: 'credito' | 'debito';
    amountBRL: number;
    originRef: string;
    notes: string;
  }) => Promise<void>;
  onIssueGiftCard?: (input: {
    code: string;
    initialAmountBRL: number;
    recipientName: string;
    purchaserName: string;
    expiresAt: string;
  }) => Promise<void>;
  onCreateWishlistItem?: (input: {
    clientId: string;
    clientName: string;
    clientWhatsapp: string;
    desiredBrand: string;
    desiredDescription: string;
    desiredSize: string;
    desiredColor: string;
  }) => Promise<void>;
  onMarkWishlistNotified?: (wishlistId: string) => Promise<void>;
  onUpdateClientLgpd?: (
    client: BoutiqueClient,
    patch: {
      lgpdOptInWhatsapp: boolean;
      lgpdOptInEmail: boolean;
      lgpdConsentDate?: string;
      lgpdRetentionUntil?: string;
      anonymize?: boolean;
    }
  ) => Promise<void>;
  onOpenNewNoteForClient: (client: BoutiqueClient) => void;
  onOpenConsignmentsForClient?: (client: BoutiqueClient) => void;
  onOpenAppointmentsForClient?: (client: BoutiqueClient) => void;
  onOpenExcelImport: () => void;
}

const CLIENT_STATUS_LABELS: Record<ClientStatus, string> = {
  ativo: 'Ativo',
  vip: 'VIP Boutique',
  inadimplente: 'Com Atraso',
  inativo: 'Inativo',
};

const RECORD_TYPE_LABELS: Record<ClientRecordType, string> = {
  cadastro: 'Atualização Cadastral',
  prova: 'Prova de Peças',
  atendimento: 'Consultoria de Estilo',
  cobranca: 'Contato de Crediário',
  pos_venda: 'Pós-Venda',
};

function evaluateClientCompleteness(client: BoutiqueClient) {
  const fields = [
    { label: 'Nome', ok: Boolean(client.name.trim()) },
    { label: 'CPF/CNPJ', ok: Boolean(client.cpfCnpj.trim()) },
    { label: 'WhatsApp', ok: Boolean(client.whatsapp.trim()) },
    { label: 'E-mail', ok: Boolean(client.email.trim()) },
    { label: 'Manequim', ok: Boolean(client.preferredSize.trim()) },
    { label: 'Estilo', ok: Boolean(client.preferredStyle.trim()) },
    { label: 'Medidas', ok: Boolean(client.measurements.trim()) },
    { label: 'Endereço', ok: Boolean(client.address.trim()) },
  ];
  const filled = fields.filter((f) => f.ok).length;
  const pct = Math.round((filled / fields.length) * 100);
  const missing = fields.filter((f) => !f.ok).map((f) => f.label);
  return { pct, filled, total: fields.length, missing };
}

function normalizeDigits(val: string | undefined): string {
  return String(val ?? '').replace(/\D/g, '');
}

type QuickClientFilter =
  | 'todos'
  | 'nota_pendente'
  | 'com_consignado'
  | 'incompletos_duplicados'
  | 'vips';

type RfmSegment = 'todos' | 'vip_frequente' | 'recorrente' | 'nova' | 'em_risco';

function computeClientRfmSegment(params: {
  latestPurchaseDate?: string;
  purchaseCount: number;
  totalPurchased: number;
  maxDaysOverdue: number;
}): Exclude<RfmSegment, 'todos'> {
  if (params.maxDaysOverdue > 15) return 'em_risco';
  const daysSince = params.latestPurchaseDate
    ? Math.floor((Date.now() - Date.parse(params.latestPurchaseDate)) / 86_400_000)
    : 999;
  if (params.purchaseCount >= 3 || (params.totalPurchased >= 3000 && daysSince <= 90)) {
    return 'vip_frequente';
  }
  if (params.purchaseCount >= 2 || (params.totalPurchased > 0 && daysSince <= 120)) {
    return 'recorrente';
  }
  if (daysSince > 150 && params.purchaseCount > 0) return 'em_risco';
  return 'nova';
}

const RFM_LABELS: Record<Exclude<RfmSegment, 'todos'>, string> = {
  vip_frequente: 'VIP Frequente',
  recorrente: 'Recorrente',
  nova: 'Nova / Prospect',
  em_risco: 'Em Risco / Reativar',
};

export function ClientsView({
  businessName = 'Toque Final Boutique',
  clients,
  clientRecords,
  notes,
  installments,
  appointments,
  consignments = [],
  transactions = [],
  saleRecords = [],
  salesReturns = [],
  quotes = [],
  legalTerms = [],
  lookbooks = [],
  stockReservations = [],
  whatsappLogs = [],
  products = [],
  storeCredits = [],
  giftCards = [],
  wishlistItems = [],
  sellersList,
  clientSummaries,
  clientScores,
  canDeleteCriticalRecords = false,
  canViewSensitiveClientPii = true,
  onCreateClient,
  onUpdateClient,
  onSaveClientMeasurements,
  onDeleteClient,
  onCreateRecord,
  onDeleteRecord,
  onAddStoreCredit,
  onIssueGiftCard,
  onCreateWishlistItem,
  onMarkWishlistNotified,
  onUpdateClientLgpd,
  onOpenNewNoteForClient,
  onOpenConsignmentsForClient,
  onOpenAppointmentsForClient,
  onOpenExcelImport,
}: ClientsViewProps) {
  const [subTab, setSubTab] = useState<'cadastro' | 'fichas' | 'fidelidade'>('cadastro');
  const [displayMode, setDisplayMode] = useState<'vitrine' | 'tabela'>('vitrine');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | ClientStatus>('todos');
  const [scoreFilter, setScoreFilter] = useState<'todos' | ClientScoreTier>('todos');
  const [rfmFilter, setRfmFilter] = useState<RfmSegment>('todos');
  const [sizeBrandFilter, setSizeBrandFilter] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickClientFilter>('todos');
  const [confirmDeleteClientId, setConfirmDeleteClientId] = useState<string | null>(null);
  const [gcCode, setGcCode] = useState(() => `GIFT-${String(Date.now()).slice(-4)}`);
  const [gcAmount, setGcAmount] = useState('300');
  const [gcRecipient, setGcRecipient] = useState('');
  const [gcPurchaser, setGcPurchaser] = useState('');
  const [gcExpires, setGcExpires] = useState('');

  // Client Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<BoutiqueClient | null>(null);
  const [recordCode, setRecordCode] = useState('');
  const [name, setName] = useState('');
  const [cpfCnpj, setCpfCnpj] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [address, setAddress] = useState('');
  const [preferredSize, setPreferredSize] = useState('M / 38');
  const [preferredStyle, setPreferredStyle] = useState('');
  const [measurements, setMeasurements] = useState('');
  const [creditLimit, setCreditLimit] = useState('2500');
  const [status, setStatus] = useState<ClientStatus>('ativo');
  const [vipTier, setVipTier] = useState<VipLoyaltyTier>('padrao');
  const [notesText, setNotesText] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Dossier Modal (live synced with updated client profile)
  const [dossierClient, setDossierClient] = useState<BoutiqueClient | null>(null);
  const activeDossierClient = useMemo(
    () =>
      dossierClient
        ? clients.find((c) => c.id === dossierClient.id) || dossierClient
        : null,
    [clients, dossierClient]
  );

  // New Registration Record Form
  const [recClientId, setRecClientId] = useState('');
  const [recDate, setRecDate] = useState(todayISO());
  const [recSeller, setRecSeller] = useState(sellersList?.[0] || 'Amanda Ribeiro');
  const [recType, setRecType] = useState<ClientRecordType>('atendimento');
  const [recSummary, setRecSummary] = useState('');
  const [recPieces, setRecPieces] = useState('');
  const [recMeasurements, setRecMeasurements] = useState('');
  const [recFollowUp, setRecFollowUp] = useState('');
  const [savingRec, setSavingRec] = useState(false);

  const summaryByClientName = useMemo(() => {
    const map = new Map<string, ClientSummary>();
    clientSummaries.forEach((s) => map.set(s.clientName.trim().toLowerCase(), s));
    return map;
  }, [clientSummaries]);

  // Duplicate Detection (CPF, WhatsApp, Código Ficha)
  const duplicateDetection = useMemo(() => {
    const cpfMap = new Map<string, string[]>();
    const phoneMap = new Map<string, string[]>();
    const codeMap = new Map<string, string[]>();

    for (const c of clients) {
      const cpf = normalizeDigits(c.cpfCnpj);
      if (cpf.length >= 11) {
        cpfMap.set(cpf, [...(cpfMap.get(cpf) ?? []), c.id]);
      }
      const phone = normalizeDigits(c.whatsapp);
      if (phone.length >= 8) {
        phoneMap.set(phone, [...(phoneMap.get(phone) ?? []), c.id]);
      }
      const code = c.recordCode.trim().toUpperCase();
      if (code) {
        codeMap.set(code, [...(codeMap.get(code) ?? []), c.id]);
      }
    }

    const reasonsByClientId = new Map<string, string[]>();
    const addReason = (ids: string[], reason: string) => {
      if (ids.length <= 1) return;
      ids.forEach((id) => {
        const list = reasonsByClientId.get(id) ?? [];
        if (!list.includes(reason)) list.push(reason);
        reasonsByClientId.set(id, list);
      });
    };

    cpfMap.forEach((ids) => addReason(ids, 'CPF/CNPJ duplicado'));
    phoneMap.forEach((ids) => addReason(ids, 'WhatsApp duplicado'));
    codeMap.forEach((ids) => addReason(ids, 'Código de ficha duplicado'));

    return {
      reasonsByClientId,
      duplicateCount: reasonsByClientId.size,
    };
  }, [clients]);

  // Unified Enriched Client Rows (Últimas Compras + Nota Pendente + Consignado + Score + Completude)
  const enrichedClients = useMemo(() => {
    const today = todayISO();
    return clients.map((client) => {
      const nameKey = client.name.trim().toLowerCase();
      const comp = evaluateClientCompleteness(client);
      const sum = summaryByClientName.get(nameKey);
      const sc = clientScores?.get(nameKey);
      const dupReasons = duplicateDetection.reasonsByClientId.get(client.id) ?? [];

      // Purchases from PDV Sales + Notes (deduped) + Direct Revenue Transactions (deduped)
      const clientSaleList = saleRecords.filter(
        (s) =>
          s.status !== 'cancelada' &&
          (s.clientId === client.id || s.clientName.trim().toLowerCase() === nameKey)
      );
      const linkedNoteIds = new Set(
        clientSaleList.map((s) => s.noteId).filter((id): id is string => Boolean(id))
      );
      const linkedSaleCodes = new Set(clientSaleList.map((s) => s.saleCode));

      const clientNotes = notes.filter(
        (n) => n.status !== 'cancelada' && n.clientName.trim().toLowerCase() === nameKey
      );
      const directTx = transactions.filter((t) => {
        if (t.type !== 'receita' || t.installmentId) return false;
        if (t.counterparty.trim().toLowerCase() !== nameKey) return false;
        for (const code of linkedSaleCodes) {
          if (t.description.includes(code)) return false;
        }
        return true;
      });

      const purchaseEntries = [
        ...clientSaleList.map((s) => ({
          date: s.saleDate,
          amount: s.finalTotalBRL,
          label:
            s.items.map((it) => `${it.quantity}x ${it.name}`).join(', ') ||
            `Venda PDV ${s.saleCode}`,
        })),
        ...clientNotes
          .filter((n) => !linkedNoteIds.has(n.id))
          .map((n) => ({
            date: n.openingDate,
            amount: n.totalAmount,
            label: n.notes || `Promissória ${n.installmentsCount}x`,
          })),
        ...directTx.map((t) => ({
          date: t.paidDate || t.dueDate,
          amount: t.amount,
          label: t.description,
        })),
      ].sort((a, b) => b.date.localeCompare(a.date));

      const totalPurchased = purchaseEntries.reduce((s, p) => s + p.amount, 0);
      const latestPurchase = purchaseEntries[0] || null;

      // Pending Promissory Notes
      const pendingNotesCount = clientNotes.filter((n) => n.status === 'ativa').length;
      const openAmount = sum?.totalOpen ?? 0;
      const overdueAmount = sum?.overdueAmount ?? 0;
      const maxDaysOverdue = sum?.maxDaysOverdue ?? 0;

      // Active Consignments
      const clientConsignments = consignments.filter(
        (con) =>
          con.clientId === client.id ||
          con.clientName.trim().toLowerCase() === nameKey
      );
      const activeConsignments = clientConsignments.filter(
        (con) =>
          con.status === 'em_aberto' ||
          con.status === 'atrasado' ||
          con.status === 'devolvido_parcial'
      );
      const activeConsignmentPieces = activeConsignments.reduce(
        (acc, con) =>
          acc + Math.max(0, con.totalItemsCount - con.returnedItemsCount - con.convertedItemsCount),
        0
      );
      const activeConsignmentValue = activeConsignments.reduce(
        (acc, con) => acc + Math.max(0, con.totalValue - con.convertedValue),
        0
      );
      const hasOverdueConsignment = activeConsignments.some(
        (con) => con.status === 'atrasado' || con.returnDueDate < today
      );

      const clientCreditEntries = storeCredits.filter(
        (sc) => sc.clientId === client.id || sc.clientName.trim().toLowerCase() === nameKey
      );
      const storeCreditBalance =
        clientCreditEntries.length > 0
          ? Math.max(
              0,
              clientCreditEntries.reduce(
                (acc, entry) => acc + (entry.type === 'credito' ? entry.amountBRL : -entry.amountBRL),
                0
              )
            )
          : Math.max(0, client.storeCreditBalance || 0);

      let birthdayDaysUntil: number | null = null;
      if (/^\d{4}-\d{2}-\d{2}$/.test(client.birthDate.trim())) {
        const [, mm, dd] = client.birthDate.trim().split('-');
        const now = new Date();
        const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        let nextBday = new Date(now.getFullYear(), Number(mm) - 1, Number(dd));
        if (nextBday.getTime() < todayMidnight.getTime()) {
          nextBday = new Date(now.getFullYear() + 1, Number(mm) - 1, Number(dd));
        }
        birthdayDaysUntil = Math.round((nextBday.getTime() - todayMidnight.getTime()) / 86_400_000);
      }

      const rfmSegment = computeClientRfmSegment({
        latestPurchaseDate: latestPurchase?.date,
        purchaseCount: purchaseEntries.length,
        totalPurchased,
        maxDaysOverdue,
      });

      return {
        client,
        comp,
        sum,
        sc,
        rfmSegment,
        dupReasons,
        purchaseCount: purchaseEntries.length,
        totalPurchased,
        latestPurchase,
        pendingNotesCount,
        openAmount,
        overdueAmount,
        maxDaysOverdue,
        activeConsignments,
        activeConsignmentPieces,
        activeConsignmentValue,
        hasOverdueConsignment,
        storeCreditBalance,
        birthdayDaysUntil,
      };
    });
  }, [clients, summaryByClientName, clientScores, duplicateDetection, saleRecords, notes, transactions, consignments, storeCredits]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sb = sizeBrandFilter.trim().toLowerCase();
    return enrichedClients
      .filter((row) => {
        const { client, comp, sc, rfmSegment, dupReasons, openAmount, pendingNotesCount, activeConsignments } = row;
        if (statusFilter !== 'todos' && client.status !== statusFilter) return false;
        if (scoreFilter !== 'todos' && (!sc || sc.tier !== scoreFilter)) return false;
        if (rfmFilter !== 'todos' && rfmSegment !== rfmFilter) return false;
        if (
          sb &&
          !client.preferredSize.toLowerCase().includes(sb) &&
          !client.preferredStyle.toLowerCase().includes(sb)
        ) {
          return false;
        }
        if (quickFilter === 'nota_pendente' && openAmount <= 0 && pendingNotesCount === 0) return false;
        if (quickFilter === 'com_consignado' && activeConsignments.length === 0) return false;
        if (quickFilter === 'incompletos_duplicados' && comp.pct >= 80 && dupReasons.length === 0) {
          return false;
        }
        if (quickFilter === 'vips' && client.status !== 'vip') return false;
        if (!q) return true;
        return (
          client.name.toLowerCase().includes(q) ||
          client.recordCode.toLowerCase().includes(q) ||
          (canViewSensitiveClientPii && client.cpfCnpj.toLowerCase().includes(q)) ||
          client.preferredSize.toLowerCase().includes(q) ||
          client.preferredStyle.toLowerCase().includes(q) ||
          (canViewSensitiveClientPii && client.whatsapp.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => a.client.name.localeCompare(b.client.name, 'pt-BR'));
  }, [
    enrichedClients,
    search,
    statusFilter,
    scoreFilter,
    rfmFilter,
    sizeBrandFilter,
    quickFilter,
    canViewSensitiveClientPii,
  ]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...clientRecords]
      .filter((r) => {
        if (!q) return true;
        return (
          r.clientName.toLowerCase().includes(q) ||
          r.sellerName.toLowerCase().includes(q) ||
          r.summary.toLowerCase().includes(q) ||
          r.piecesOfInterest.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [clientRecords, search]);

  const metrics = useMemo(() => {
    const total = enrichedClients.length;
    const vipCount = enrichedClients.filter((r) => r.client.status === 'vip').length;
    const pendingNoteClients = enrichedClients.filter(
      (r) => r.openAmount > 0 || r.pendingNotesCount > 0
    ).length;
    const pendingNoteOpenTotal = enrichedClients.reduce((acc, r) => acc + r.openAmount, 0);
    const activeConsignmentClients = enrichedClients.filter(
      (r) => r.activeConsignments.length > 0
    ).length;
    const activeConsignmentPiecesTotal = enrichedClients.reduce(
      (acc, r) => acc + r.activeConsignmentPieces,
      0
    );
    const totalPortfolioPurchases = enrichedClients.reduce(
      (acc, r) => acc + r.totalPurchased,
      0
    );
    const avgCompleteness =
      total > 0
        ? Math.round(enrichedClients.reduce((acc, r) => acc + r.comp.pct, 0) / total)
        : 0;
    const avgScore =
      total > 0 && clientScores
        ? Math.round(
            enrichedClients.reduce((acc, r) => acc + (r.sc?.score ?? 600), 0) / total
          )
        : 0;
    return {
      total,
      vipCount,
      pendingNoteClients,
      pendingNoteOpenTotal,
      activeConsignmentClients,
      activeConsignmentPiecesTotal,
      totalPortfolioPurchases,
      avgCompleteness,
      avgScore,
      duplicateCount: duplicateDetection.duplicateCount,
    };
  }, [enrichedClients, clientScores, duplicateDetection.duplicateCount]);

  const handleExportRegistryCsv = () => {
    const headers = [
      'Ficha',
      'Cliente',
      'CPF_CNPJ',
      'WhatsApp',
      'Email',
      'Status',
      'Score',
      'Ultima_Compra_Data',
      'Ultima_Compra_Valor',
      'Total_Compras',
      'Nota_Pendente_Aberto',
      'Atraso_Max_Dias',
      'Consignado_Pecas_Ativas',
      'Completude_Pct',
      'Duplicidade',
    ];
    const rows = filteredClients.map((r) => [
      `"${r.client.recordCode}"`,
      `"${r.client.name.replace(/"/g, '""')}"`,
      `"${canViewSensitiveClientPii ? r.client.cpfCnpj : maskSensitiveDocument(r.client.cpfCnpj, false)}"`,
      `"${canViewSensitiveClientPii ? r.client.whatsapp : maskSensitivePhone(r.client.whatsapp, false)}"`,
      `"${canViewSensitiveClientPii ? r.client.email : 'protegido'}"`,
      `"${CLIENT_STATUS_LABELS[r.client.status]}"`,
      String(r.sc?.score ?? 600),
      `"${r.latestPurchase ? formatDateBR(r.latestPurchase.date) : ''}"`,
      r.latestPurchase ? r.latestPurchase.amount.toFixed(2) : '0.00',
      r.totalPurchased.toFixed(2),
      r.openAmount.toFixed(2),
      String(r.maxDaysOverdue),
      String(r.activeConsignmentPieces),
      String(r.comp.pct),
      `"${r.dupReasons.join(' / ')}"`,
    ]);
    const csv = ['\uFEFF' + headers.join(';'), ...rows.map((l) => l.join(';'))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `registro_geral_clientes_${todayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openNewClientModal = () => {
    setEditingClient(null);
    setRecordCode(`TF-${String(clients.length + 1).padStart(3, '0')}`);
    setName('');
    setCpfCnpj('');
    setWhatsapp('');
    setEmail('');
    setBirthDate('');
    setAddress('');
    setPreferredSize('M / 38');
    setPreferredStyle('');
    setMeasurements('');
    setCreditLimit('2500');
    setStatus('ativo');
    setVipTier('padrao');
    setNotesText('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditClientModal = (c: BoutiqueClient) => {
    setEditingClient(c);
    setRecordCode(c.recordCode);
    setName(c.name);
    setCpfCnpj(c.cpfCnpj);
    setWhatsapp(c.whatsapp);
    setEmail(c.email);
    setBirthDate(c.birthDate);
    setAddress(c.address);
    setPreferredSize(c.preferredSize);
    setPreferredStyle(c.preferredStyle);
    setMeasurements(c.measurements);
    setCreditLimit(String(c.creditLimit));
    setStatus(c.status);
    setVipTier(normalizeVipTier(c.vipTier));
    setNotesText(c.notes);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError('Informe o nome completo da cliente.');
      return;
    }
    if (cpfCnpj.trim()) {
      const taxError = validateBrazilianTaxId(cpfCnpj);
      if (taxError) {
        setFormError(taxError);
        return;
      }
    }

    setSaving(true);
    try {
      const tierCfg = getVipTierConfig(vipTier);
      const payload = {
        recordCode: recordCode.trim() || `TF-${String(clients.length + 1).padStart(3, '0')}`,
        name: name.trim(),
        cpfCnpj: cpfCnpj.trim() ? formatBrazilianTaxId(cpfCnpj) : '',
        whatsapp: whatsapp.trim(),
        email: email.trim(),
        birthDate: birthDate.trim(),
        address: address.trim(),
        preferredSize: preferredSize.trim() || 'Único',
        preferredStyle: preferredStyle.trim(),
        measurements: measurements.trim(),
        creditLimit: Math.max(0, Number(creditLimit) || 0),
        status,
        vipTier: tierCfg.tier,
        vipDiscountPercent: tierCfg.discountPercent,
        notes: notesText.trim(),
      };
      if (editingClient) {
        await onUpdateClient(editingClient.id, payload);
      } else {
        await onCreateClient(payload);
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar cadastro da cliente.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetClient = clients.find((c) => c.id === recClientId) || clients[0];
    if (!targetClient || !recSummary.trim()) return;

    setSavingRec(true);
    try {
      await onCreateRecord({
        clientId: targetClient.id,
        clientName: targetClient.name,
        date: recDate,
        sellerName: recSeller,
        recordType: recType,
        summary: recSummary.trim(),
        piecesOfInterest: recPieces.trim(),
        measurementsNote: recMeasurements.trim(),
        nextFollowUpDate: recFollowUp,
      });
      setRecSummary('');
      setRecPieces('');
      setRecMeasurements('');
      setRecFollowUp('');
    } finally {
      setSavingRec(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('cadastro')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'cadastro'
                ? 'bg-red-600 text-white'
                : 'bg-[#111114] text-zinc-300 border border-zinc-800 hover:border-zinc-700'
            }`}
          >
            Cadastro de Clientes ({clients.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('fichas')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'fichas'
                ? 'bg-red-600 text-white'
                : 'bg-[#111114] text-zinc-300 border border-zinc-800 hover:border-zinc-700'
            }`}
          >
            Ficha de Cadastro &amp; Histórico ({clientRecords.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('fidelidade')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === 'fidelidade'
                ? 'bg-red-600 text-white'
                : 'bg-[#111114] text-zinc-300 border border-zinc-800 hover:border-zinc-700'
            }`}
          >
            Fidelidade, Gift Cards &amp; Wishlist ({wishlistItems.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportRegistryCsv}
            disabled={filteredClients.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-amber-300 bg-[#111114] border border-amber-500/40 hover:border-amber-400 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar Registro (.csv)
          </button>
          <button
            type="button"
            onClick={onOpenExcelImport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-200 bg-[#111114] border border-zinc-800 hover:border-zinc-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-red-400" />
            Importar Excel
          </button>
          <button
            type="button"
            onClick={openNewClientModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Novo Cliente
          </button>
        </div>
      </div>

      {/* 6-Card General Registry KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-[11px] font-medium text-zinc-400">Base de Clientes</p>
          <p className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
            {metrics.total}
          </p>
          <p className="text-[11px] text-emerald-400 mt-1">{metrics.vipCount} VIPs cadastrados</p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-[11px] font-medium text-zinc-400">Completude &amp; Duplicados</p>
          <p className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
            {metrics.avgCompleteness}%
          </p>
          <p
            className={`text-[11px] mt-1 ${
              metrics.duplicateCount > 0 ? 'text-amber-400 font-semibold' : 'text-zinc-500'
            }`}
          >
            {metrics.duplicateCount > 0
              ? `${metrics.duplicateCount} possível(is) duplicado(s)`
              : 'Sem duplicidade detectada'}
          </p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-[11px] font-medium text-zinc-400">Com Nota Pendente</p>
          <p className="font-mono text-2xl font-bold text-red-500 mt-1 tabular-nums">
            {metrics.pendingNoteClients}
          </p>
          <p className="text-[11px] text-zinc-400 mt-1 font-mono tabular-nums">
            Aberto: {formatCurrencyBRL(metrics.pendingNoteOpenTotal)}
          </p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-[11px] font-medium text-zinc-400">Com Consignado Ativo</p>
          <p className="font-mono text-2xl font-bold text-amber-400 mt-1 tabular-nums">
            {metrics.activeConsignmentClients}
          </p>
          <p className="text-[11px] text-zinc-400 mt-1">
            {metrics.activeConsignmentPiecesTotal} peça(s) em trânsito
          </p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-[11px] font-medium text-zinc-400">Total Compras Carteira</p>
          <p className="font-mono text-xl font-bold text-emerald-400 mt-1 tabular-nums">
            {formatCurrencyBRL(metrics.totalPortfolioPurchases)}
          </p>
          <p className="text-[11px] text-zinc-500 mt-1">Promissórias + Vendas PDV</p>
        </div>

        <div className="bg-[#111114] border border-amber-500/40 rounded-xl p-4">
          <p className="text-[11px] font-medium text-zinc-400">Score Médio Carteira</p>
          <p className="font-mono text-2xl font-bold text-amber-400 mt-1 tabular-nums">
            {metrics.avgScore} <span className="text-xs text-zinc-400 font-normal">/ 1000</span>
          </p>
          <p className="text-[11px] text-zinc-500 mt-1">Relacionamento &amp; crédito</p>
        </div>
      </div>

      {/* Duplicate Alert Banner */}
      {metrics.duplicateCount > 0 && subTab === 'cadastro' && (
        <div className="bg-amber-950/35 border border-amber-500/40 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong>{metrics.duplicateCount} ficha(s)</strong> possuem CPF, WhatsApp ou Código de Ficha repetido. Revise para manter o cadastro único.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setQuickFilter('incompletos_duplicados')}
            className="px-3 py-1 bg-amber-400 text-black font-semibold rounded-lg shrink-0 whitespace-nowrap"
          >
            Filtrar Duplicados
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, código de ficha, CPF/CNPJ, WhatsApp, manequim ou estilo..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-red-600"
            />
          </div>
          {subTab === 'cadastro' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={sizeBrandFilter}
                onChange={(e) => setSizeBrandFilter(e.target.value)}
                placeholder="Tam / Marca (ex: 38, Colcci)"
                className="w-40 px-2.5 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-200 placeholder-zinc-500"
              />
              <select
                value={rfmFilter}
                onChange={(e) => setRfmFilter(e.target.value as RfmSegment)}
                className="px-3 py-2 text-xs font-medium bg-[#18181B] border border-zinc-800 rounded-lg text-emerald-300"
              >
                <option value="todos">Segmento RFM: Todos</option>
                <option value="vip_frequente">VIP Frequente</option>
                <option value="recorrente">Recorrente</option>
                <option value="nova">Nova / Prospect</option>
                <option value="em_risco">Em Risco / Reativar</option>
              </select>
              <select
                value={scoreFilter}
                onChange={(e) => setScoreFilter(e.target.value as 'todos' | ClientScoreTier)}
                className="px-3 py-2 text-xs font-medium bg-[#18181B] border border-zinc-800 rounded-lg text-amber-300"
              >
                <option value="todos">Todos os Scores (0–1000)</option>
                <option value="diamante_vip">Diamante VIP (850+)</option>
                <option value="ouro_fiel">Ouro Fiel (700–849)</option>
                <option value="prata_regular">Prata Regular (520–699)</option>
                <option value="atencao_restrito">Atenção (350–519)</option>
                <option value="risco_critico">Risco Crítico (&lt;350)</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'todos' | ClientStatus)}
                className="px-3 py-2 text-xs font-medium bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-200"
              >
                <option value="todos">Todos os status</option>
                <option value="ativo">Ativo</option>
                <option value="vip">VIP Boutique</option>
                <option value="inadimplente">Com Atraso</option>
                <option value="inativo">Inativo</option>
              </select>
            </div>
          )}
        </div>

        {subTab === 'cadastro' && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-zinc-800/80">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'todos', label: `Todos (${enrichedClients.length})` },
                  { id: 'nota_pendente', label: `Com Nota Pendente (${metrics.pendingNoteClients})` },
                  { id: 'com_consignado', label: `Com Consignado (${metrics.activeConsignmentClients})` },
                  { id: 'vips', label: `VIPs (${metrics.vipCount})` },
                  { id: 'incompletos_duplicados', label: `Incompletos / Duplicados` },
                ] as { id: QuickClientFilter; label: string }[]
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setQuickFilter(chip.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    quickFilter === chip.id
                      ? 'bg-red-600 text-white'
                      : 'bg-[#18181B] text-zinc-400 hover:text-white border border-zinc-800'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Vitrine Cards vs Tabela Completa Toggle */}
            <div className="inline-flex items-center gap-1 p-1 bg-[#18181B] border border-zinc-800 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => setDisplayMode('vitrine')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  displayMode === 'vitrine'
                    ? 'bg-amber-400 text-black'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Vitrine 360°
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode('tabela')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  displayMode === 'tabela'
                    ? 'bg-amber-400 text-black'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                Tabela
              </button>
            </div>
          </div>
        )}
      </div>

      {subTab === 'cadastro' ? (
        displayMode === 'vitrine' ? (
          filteredClients.length === 0 ? (
            <div className="bg-[#111114] border border-zinc-800 rounded-xl p-10 text-center space-y-2">
              <p className="text-sm font-medium text-zinc-300">Nenhum cliente encontrado.</p>
              <p className="text-xs text-zinc-500">
                Cadastre um novo cliente, ajuste os filtros ou importe sua base via planilha Excel.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredClients.map((row) => {
                const {
                  client,
                  comp,
                  sc,
                  dupReasons,
                  purchaseCount,
                  totalPurchased,
                  latestPurchase,
                  pendingNotesCount,
                  openAmount,
                  overdueAmount,
                  maxDaysOverdue,
                  activeConsignments,
                  activeConsignmentPieces,
                  storeCreditBalance,
                  birthdayDaysUntil,
                } = row;
                const tierMeta = sc ? SCORE_TIER_META[sc.tier] : null;
                const words = client.name.trim().split(/\s+/).filter(Boolean);
                const initials =
                  words.length >= 2
                    ? `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase()
                    : client.name.slice(0, 2).toUpperCase() || 'TF';

                return (
                  <div
                    key={client.id}
                    className="bg-[#111114] border border-zinc-800 hover:border-amber-500/50 rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors"
                  >
                    {/* Card Header — Click opens Dossiê 360° */}
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setDossierClient(client)}
                        className="flex items-center gap-3 min-w-0 text-left group"
                      >
                        <div
                          className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 font-display font-bold text-sm ${
                            client.status === 'vip' || (sc?.score ?? 0) >= 850
                              ? 'bg-amber-500/15 border-amber-400 text-amber-300'
                              : overdueAmount > 0
                                ? 'bg-red-600/20 border-red-500 text-red-300'
                                : 'bg-[#18181B] border-zinc-700 text-white'
                          }`}
                        >
                          {initials}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-white group-hover:text-amber-300 transition-colors truncate">
                              {client.name}
                            </span>
                            {(() => {
                              const vip = resolveClientVipDiscount(client);
                              if (vip.discountPercent > 0) {
                                return (
                                  <span
                                    className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border shrink-0 ${getVipTierConfig(vip.tier).badgeClass}`}
                                    title={`Desconto automático de ${vip.discountPercent}% em novas vendas`}
                                  >
                                    {vip.shortLabel}
                                  </span>
                                );
                              }
                              return client.status === 'vip' ? (
                                <span className="text-[10px] font-bold uppercase text-amber-400 shrink-0">
                                  ★ VIP
                                </span>
                              ) : null;
                            })()}
                          </div>
                          <p className="text-[11px] font-mono text-zinc-400 truncate">
                            {client.recordCode} · {client.preferredSize || 'Único'} · {RFM_LABELS[row.rfmSegment]}
                          </p>
                          <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                            {canViewSensitiveClientPii
                              ? formatWhatsappDisplay(client.whatsapp)
                              : maskSensitivePhone(client.whatsapp, false)}
                          </p>
                        </div>
                      </button>

                      {birthdayDaysUntil !== null && birthdayDaysUntil <= 14 && (
                        <span
                          title={
                            birthdayDaysUntil === 0
                              ? 'Aniversário hoje!'
                              : `Aniversário em ${birthdayDaysUntil} dia(s)`
                          }
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300 shrink-0"
                        >
                          <Gift className="w-3.5 h-3.5" />
                          {birthdayDaysUntil === 0 ? 'Hoje!' : `${birthdayDaysUntil}d`}
                        </span>
                      )}
                    </div>

                    {dupReasons.length > 0 && (
                      <div className="text-[11px] text-amber-400 font-semibold">
                        {dupReasons.join(' · ')}
                      </div>
                    )}

                    {/* Score + Completeness Bars */}
                    <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-zinc-400">
                            {tierMeta ? sc?.tierLabel : 'Score'}
                          </span>
                          <span className={`font-mono font-bold tabular-nums ${tierMeta?.textClass || 'text-white'}`}>
                            {sc ? `${sc.score}` : '—'}
                          </span>
                        </div>
                        <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${tierMeta?.barClass || 'bg-zinc-500'}`}
                            style={{ width: `${sc ? Math.min(100, Math.round(sc.score / 10)) : 0}%` }}
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-zinc-400">Ficha completa</span>
                          <span className="font-mono font-bold text-zinc-200 tabular-nums">{comp.pct}%</span>
                        </div>
                        <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              comp.pct >= 80
                                ? 'bg-emerald-500'
                                : comp.pct >= 50
                                  ? 'bg-amber-500'
                                  : 'bg-red-600'
                            }`}
                            style={{ width: `${comp.pct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* 3 Unified Quick Metrics */}
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-zinc-800/80 text-[11px]">
                      <div>
                        <span className="text-zinc-500 block">Compras ({purchaseCount})</span>
                        <span className="font-mono font-semibold text-white tabular-nums">
                          {totalPurchased > 0 ? formatCurrencyBRL(totalPurchased) : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-500 block">Nota Aberta</span>
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            overdueAmount > 0
                              ? 'text-red-400'
                              : openAmount > 0 || pendingNotesCount > 0
                                ? 'text-amber-300'
                                : 'text-emerald-400'
                          }`}
                        >
                          {openAmount > 0
                            ? `${formatCurrencyBRL(openAmount)}${maxDaysOverdue > 0 ? ` (${maxDaysOverdue}d)` : ''}`
                            : 'Em dia'}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-500 block">
                          {activeConsignments.length > 0 ? 'Consignado' : 'Crédito Loja'}
                        </span>
                        <span className="font-mono font-semibold text-amber-300 tabular-nums">
                          {activeConsignments.length > 0
                            ? `${activeConsignmentPieces} pç(s)`
                            : storeCreditBalance > 0
                              ? formatCurrencyBRL(storeCreditBalance)
                              : '—'}
                        </span>
                      </div>
                    </div>

                    {latestPurchase && (
                      <p className="text-[11px] text-zinc-400 truncate">
                        Última: {formatDateBR(latestPurchase.date)} · {latestPurchase.label}
                      </p>
                    )}

                    {/* Unified Card Actions */}
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800">
                      <button
                        type="button"
                        onClick={() => setDossierClient(client)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        Abrir Ficha 360°
                      </button>
                      <div className="inline-flex items-center gap-1 shrink-0">
                        {client.whatsapp && (
                          <a
                            href={buildWhatsappLink(
                              client.whatsapp,
                              `Olá, ${client.name}! Tudo bem? Aqui é da ${businessName}.`
                            )}
                            target="_blank"
                            rel="noreferrer"
                            title="WhatsApp"
                            className="p-1.5 text-emerald-400 hover:bg-zinc-800 rounded-lg"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                        )}
                        <button
                          type="button"
                          title="Emitir Nota Promissória"
                          onClick={() => onOpenNewNoteForClient(client)}
                          className="p-1.5 text-zinc-300 hover:text-white hover:bg-zinc-800 rounded-lg"
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          title="Editar Cliente"
                          onClick={() => openEditClientModal(client)}
                          className="p-1.5 text-zinc-300 hover:text-white hover:bg-zinc-800 rounded-lg"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
        <div className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
          {filteredClients.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-medium text-zinc-300">Nenhum cliente encontrado.</p>
              <p className="text-xs text-zinc-500">
                Cadastre um novo cliente, ajuste os filtros ou importe sua base via planilha Excel.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    <th className="py-3 px-4">Ficha / Cliente</th>
                    <th className="py-3 px-4">Score (0–1000)</th>
                    <th className="py-3 px-4">Últimas Compras</th>
                    <th className="py-3 px-4 text-right">Nota Pendente</th>
                    <th className="py-3 px-4">Consignado</th>
                    <th className="py-3 px-4">Completude</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70 text-sm">
                  {filteredClients.map((row) => {
                    const {
                      client,
                      comp,
                      sc,
                      dupReasons,
                      purchaseCount,
                      totalPurchased,
                      latestPurchase,
                      pendingNotesCount,
                      openAmount,
                      overdueAmount,
                      maxDaysOverdue,
                      activeConsignments,
                      activeConsignmentPieces,
                      activeConsignmentValue,
                      hasOverdueConsignment,
                    } = row;
                    const tierMeta = sc ? SCORE_TIER_META[sc.tier] : null;
                    return (
                      <tr key={client.id} className="hover:bg-zinc-900/50 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setDossierClient(client)}
                              className="font-semibold text-white hover:text-amber-300 text-left transition-colors"
                            >
                              {client.name}
                            </button>
                            {client.status === 'vip' && (
                              <span className="text-[10px] font-bold uppercase text-amber-300">
                                VIP
                              </span>
                            )}
                            <span className="text-[10px] text-zinc-400">
                              · {RFM_LABELS[row.rfmSegment]}
                            </span>
                          </div>
                          <div className="text-xs font-mono text-zinc-400">
                            {client.recordCode} · {client.preferredSize || 'Único'} ·{' '}
                            {canViewSensitiveClientPii
                              ? formatWhatsappDisplay(client.whatsapp)
                              : maskSensitivePhone(client.whatsapp, false)}
                          </div>
                          {dupReasons.length > 0 && (
                            <div className="text-[11px] text-amber-400 font-semibold mt-0.5">
                              {dupReasons.join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {sc && tierMeta ? (
                            <div className="space-y-1 min-w-[130px]">
                              <div className="flex items-center justify-between gap-2">
                                <span className={`px-2 py-0.5 rounded font-semibold text-[11px] ${tierMeta.badgeClass}`}>
                                  {sc.tierLabel}
                                </span>
                                <span className={`font-mono font-bold tabular-nums ${tierMeta.textClass}`}>
                                  {sc.score}
                                </span>
                              </div>
                              <div className="h-1 bg-zinc-800 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${tierMeta.barClass}`}
                                  style={{ width: `${Math.min(100, Math.round(sc.score / 10))}%` }}
                                />
                              </div>
                            </div>
                          ) : (
                            <span className="text-zinc-500">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {latestPurchase ? (
                            <div className="space-y-0.5">
                              <div className="font-mono tabular-nums font-semibold text-white">
                                {formatCurrencyBRL(latestPurchase.amount)}{' '}
                                <span className="text-zinc-400 font-normal">
                                  ({formatDateBR(latestPurchase.date)})
                                </span>
                              </div>
                              <div className="text-zinc-400 truncate max-w-[190px]">
                                {purchaseCount} compra(s) · Acum. {formatCurrencyBRL(totalPurchased)}
                              </div>
                            </div>
                          ) : (
                            <span className="text-zinc-500">Sem compras registradas</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                          {openAmount > 0 || pendingNotesCount > 0 ? (
                            <div className="space-y-0.5">
                              <div
                                className={`font-bold ${
                                  overdueAmount > 0 ? 'text-red-400' : 'text-amber-300'
                                }`}
                              >
                                {formatCurrencyBRL(openAmount)}
                              </div>
                              <div className="text-[11px] text-zinc-400">
                                {maxDaysOverdue > 0
                                  ? `Atraso ${maxDaysOverdue}d`
                                  : `${pendingNotesCount} nota(s) em aberto`}
                              </div>
                            </div>
                          ) : (
                            <span className="text-emerald-400 font-medium">Sem pendência</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {activeConsignments.length > 0 ? (
                            <div className="space-y-0.5">
                              <div
                                className={`font-semibold ${
                                  hasOverdueConsignment ? 'text-red-400' : 'text-amber-300'
                                }`}
                              >
                                {activeConsignmentPieces} peça(s) fora
                              </div>
                              <div className="text-[11px] font-mono text-zinc-400 tabular-nums">
                                {activeConsignments[0].consignmentCode} ·{' '}
                                {formatCurrencyBRL(activeConsignmentValue)}
                              </div>
                            </div>
                          ) : (
                            <span className="text-zinc-500">Nenhum ativo</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="w-24 space-y-1">
                            <div className="flex justify-between text-[11px] font-mono text-zinc-400">
                              <span>{comp.pct}%</span>
                              <span>
                                {comp.filled}/{comp.total}
                              </span>
                            </div>
                            <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  comp.pct >= 80
                                    ? 'bg-emerald-500'
                                    : comp.pct >= 50
                                      ? 'bg-amber-500'
                                      : 'bg-red-600'
                                }`}
                                style={{ width: `${comp.pct}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              title="Abrir Dossiê Unificado 360°"
                              onClick={() => setDossierClient(client)}
                              className="p-1.5 text-zinc-300 hover:text-white hover:bg-zinc-800 rounded-lg"
                            >
                              <FolderOpen className="w-4 h-4 text-red-400" />
                            </button>
                            {onOpenConsignmentsForClient && (
                              <button
                                type="button"
                                title="Novo Consignado / Ver Peças"
                                onClick={() => onOpenConsignmentsForClient(client)}
                                className="p-1.5 text-amber-400 hover:bg-zinc-800 rounded-lg"
                              >
                                <PackageCheck className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              title="Emitir Nota Promissória"
                              onClick={() => onOpenNewNoteForClient(client)}
                              className="p-1.5 text-zinc-300 hover:text-white hover:bg-zinc-800 rounded-lg"
                            >
                              <FileText className="w-4 h-4" />
                            </button>
                            {client.whatsapp && (
                              <a
                                href={buildWhatsappLink(
                                  client.whatsapp,
                                  `Olá, ${client.name}! Tudo bem? Aqui é da ${businessName}.`
                                )}
                                target="_blank"
                                rel="noreferrer"
                                title="WhatsApp"
                                className="p-1.5 text-emerald-400 hover:bg-zinc-800 rounded-lg"
                              >
                                <MessageCircle className="w-4 h-4" />
                              </a>
                            )}
                            {client.email && (
                              <a
                                href={`mailto:${encodeURIComponent(client.email)}?subject=${encodeURIComponent(`${businessName} — Atendimento`)}`}
                                title="Enviar E-mail"
                                className="p-1.5 text-zinc-300 hover:text-amber-300 hover:bg-zinc-800 rounded-lg"
                              >
                                <Mail className="w-4 h-4" />
                              </a>
                            )}
                            <button
                              type="button"
                              title="Editar Cliente"
                              onClick={() => openEditClientModal(client)}
                              className="p-1.5 text-zinc-300 hover:text-white hover:bg-zinc-800 rounded-lg"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {canDeleteCriticalRecords && (confirmDeleteClientId === client.id ? (
                              <button
                                type="button"
                                onClick={() => {
                                  void onDeleteClient(client.id);
                                  setConfirmDeleteClientId(null);
                                }}
                                className="px-2 py-1 text-[11px] font-semibold bg-red-600 text-white rounded"
                              >
                                Confirmar
                              </button>
                            ) : (
                              <button
                                type="button"
                                title="Excluir Cliente"
                                onClick={() => setConfirmDeleteClientId(client.id)}
                                className="p-1.5 text-zinc-500 hover:text-red-400 hover:bg-zinc-800 rounded-lg"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        )
      ) : subTab === 'fidelidade' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-[#111114] border border-amber-500/35 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="font-display text-base font-bold text-white">
                Emitir Gift Card / Vale-Presente
              </h3>
              <p className="text-xs text-zinc-400">
                Gere códigos promocionais ou vales-presente com saldo resgatável direto no PDV.
              </p>
            </div>
            {onIssueGiftCard ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const amt = Number(gcAmount.replace(',', '.')) || 0;
                  if (!gcCode.trim() || amt <= 0) return;
                  await onIssueGiftCard({
                    code: gcCode.trim().toUpperCase(),
                    initialAmountBRL: amt,
                    recipientName: gcRecipient.trim() || 'Presente Boutique',
                    purchaserName: gcPurchaser.trim() || 'Balcão',
                    expiresAt: gcExpires,
                  });
                  setGcCode(`GIFT-${String(Date.now()).slice(-4)}`);
                  setGcRecipient('');
                  setGcPurchaser('');
                }}
                className="space-y-3 text-xs"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-zinc-400 block mb-1">Código *</label>
                    <input
                      type="text"
                      required
                      value={gcCode}
                      onChange={(e) => setGcCode(e.target.value)}
                      className="w-full px-3 py-2 bg-[#18181B] border border-zinc-700 rounded-lg text-white font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="text-zinc-400 block mb-1">Valor (R$) *</label>
                    <input
                      type="number"
                      step="1"
                      min="1"
                      required
                      value={gcAmount}
                      onChange={(e) => setGcAmount(e.target.value)}
                      className="w-full px-3 py-2 bg-[#18181B] border border-zinc-700 rounded-lg text-white font-mono"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-zinc-400 block mb-1">Para (Presenteada)</label>
                    <input
                      type="text"
                      value={gcRecipient}
                      onChange={(e) => setGcRecipient(e.target.value)}
                      placeholder="Nome da cliente"
                      className="w-full px-3 py-2 bg-[#18181B] border border-zinc-700 rounded-lg text-white"
                    />
                  </div>
                  <div>
                    <label className="text-zinc-400 block mb-1">Compradora / Validade</label>
                    <input
                      type="date"
                      value={gcExpires}
                      onChange={(e) => setGcExpires(e.target.value)}
                      className="w-full px-3 py-2 bg-[#18181B] border border-zinc-700 rounded-lg text-white font-mono"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full py-2 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg"
                >
                  Emitir Gift Card
                </button>
              </form>
            ) : null}

            <div className="space-y-2 pt-2 border-t border-zinc-800 max-h-56 overflow-y-auto">
              {giftCards.map((g) => (
                <div key={g.id} className="bg-[#18181B] border border-zinc-800 rounded-lg p-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-mono font-bold text-amber-300">{g.code}</div>
                    <div className="text-zinc-400">{g.recipientName} · {g.status}</div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="font-bold text-emerald-400">{formatCurrencyBRL(g.balanceBRL)}</div>
                    <div className="text-[10px] text-zinc-500">de {formatCurrencyBRL(g.initialAmountBRL)}</div>
                  </div>
                </div>
              ))}
              {giftCards.length === 0 && (
                <p className="text-xs text-zinc-500">Nenhum gift card emitido ainda.</p>
              )}
            </div>

            <div className="space-y-2 pt-3 border-t border-zinc-800">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-white">Créditos em Loja Ativos (Trocas)</span>
                <span className="font-mono font-semibold text-emerald-400">
                  {formatCurrencyBRL(
                    storeCredits.reduce(
                      (s, c) => s + (c.type === 'credito' ? c.amountBRL : -c.amountBRL),
                      0
                    )
                  )}
                </span>
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {Array.from(
                  storeCredits.reduce((acc, c) => {
                    const prev = acc.get(c.clientName) || 0;
                    acc.set(c.clientName, prev + (c.type === 'credito' ? c.amountBRL : -c.amountBRL));
                    return acc;
                  }, new Map<string, number>())
                )
                  .filter(([, bal]) => bal > 0.01)
                  .map(([cName, bal]) => (
                    <div
                      key={cName}
                      className="bg-[#18181B] border border-zinc-800 rounded-lg px-3 py-2 flex items-center justify-between text-xs"
                    >
                      <span className="text-zinc-200 font-medium">{cName}</span>
                      <span className="font-mono font-bold text-emerald-400">
                        {formatCurrencyBRL(bal)}
                      </span>
                    </div>
                  ))}
                {storeCredits.length === 0 && (
                  <p className="text-[11px] text-zinc-500">
                    Nenhum crédito de troca lançado no momento.
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="font-display text-base font-bold text-white">
                Wishlist &amp; Alertas de Volta em Estoque ({wishlistItems.length})
              </h3>
              <p className="text-xs text-zinc-400">
                Cruzamento automático entre peças desejadas pelas clientes e disponibilidade atual no estoque.
              </p>
            </div>
            <div className="space-y-2.5 max-h-96 overflow-y-auto">
              {wishlistItems.map((w) => {
                const matchedProd = products.find(
                  (p) =>
                    p.stockQty > 0 &&
                    (w.productId === p.id ||
                      (p.name.toLowerCase().includes(w.desiredDescription.toLowerCase()) &&
                        (!w.desiredSize || p.size.toLowerCase().includes(w.desiredSize.toLowerCase()))))
                );
                const msg = `Olá, ${w.clientName.split(' ')[0]}! A peça "${w.desiredDescription}" (Tam ${w.desiredSize}) que você queria está disponível aqui na ${businessName}! Quer que eu separe para você?`;
                return (
                  <div key={w.id} className="bg-[#18181B] border border-zinc-800 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold text-white">
                        {w.clientName} · <span className="text-amber-300">{w.desiredDescription}</span>
                      </div>
                      <div className="text-zinc-400">
                        Marca {w.desiredBrand || 'Qualquer'} · Tam {w.desiredSize || 'Único'} · Cor {w.desiredColor || 'Qualquer'}
                      </div>
                      {matchedProd && (
                        <div className="text-emerald-400 font-semibold mt-0.5">
                          Disponível em estoque: {matchedProd.name} ({matchedProd.stockQty} un.)
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {w.clientWhatsapp && matchedProd && (
                        <a
                          href={buildWhatsappLink(w.clientWhatsapp, msg)}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() => onMarkWishlistNotified?.(w.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg whitespace-nowrap"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          Avisar Reposição
                        </a>
                      )}
                      {!w.notifiedOnRestock && onMarkWishlistNotified && (
                        <button
                          type="button"
                          onClick={() => void onMarkWishlistNotified(w.id)}
                          className="px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg"
                        >
                          Marcar Avisada
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {wishlistItems.length === 0 && (
                <p className="text-xs text-zinc-500">
                  Abra o Dossiê 360° de uma cliente para registrar peças na Lista de Desejos.
                </p>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Nova Ficha de Atendimento / Estilo */}
          <form
            onSubmit={handleSaveRecord}
            className="lg:col-span-5 bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-4 h-fit"
          >
            <div className="flex items-center gap-2 border-b border-zinc-800 pb-3">
              <ClipboardList className="w-4 h-4 text-red-500" />
              <h3 className="font-display text-sm font-bold text-white">
                Registrar na Ficha de Cadastro do Cliente
              </h3>
            </div>

            {clients.length === 0 ? (
              <p className="text-xs text-zinc-400">
                Cadastre primeiro um cliente na aba &ldquo;Cadastro de Clientes&rdquo; para registrar
                atendimentos e provas.
              </p>
            ) : (
              <>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">Cliente</label>
                  <select
                    value={recClientId || clients[0]?.id || ''}
                    onChange={(e) => setRecClientId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.recordCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-zinc-400">Data</label>
                    <input
                      type="date"
                      value={recDate}
                      onChange={(e) => setRecDate(e.target.value)}
                      required
                      className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-zinc-400">Tipo de Registro</label>
                    <select
                      value={recType}
                      onChange={(e) => setRecType(e.target.value as ClientRecordType)}
                      className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                    >
                      {Object.entries(RECORD_TYPE_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-zinc-400">Vendedora Responsável</label>
                    <input
                      type="text"
                      value={recSeller}
                      onChange={(e) => setRecSeller(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-zinc-400">Próximo Retorno</label>
                    <input
                      type="date"
                      value={recFollowUp}
                      onChange={(e) => setRecFollowUp(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">Peças Provadas / Interesse</label>
                  <input
                    type="text"
                    value={recPieces}
                    onChange={(e) => setRecPieces(e.target.value)}
                    placeholder="Ex: Vestido Midi Preto Tam M, Blazer Rubi"
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">Ajustes / Medidas Observadas</label>
                  <input
                    type="text"
                    value={recMeasurements}
                    onChange={(e) => setRecMeasurements(e.target.value)}
                    placeholder="Ex: Barra -2cm, preferência por cintura alta"
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">Resumo do Atendimento *</label>
                  <textarea
                    rows={3}
                    value={recSummary}
                    onChange={(e) => setRecSummary(e.target.value)}
                    required
                    placeholder="Descreva preferências, combinações ou combinados de crediário..."
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingRec}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg"
                >
                  <Plus className="w-4 h-4" />
                  {savingRec ? 'Salvando na Ficha...' : 'Adicionar à Ficha do Cliente'}
                </button>
              </>
            )}
          </form>

          {/* Timeline das Fichas */}
          <div className="lg:col-span-7 space-y-3">
            {filteredRecords.length === 0 ? (
              <div className="bg-[#111114] border border-zinc-800 rounded-xl p-10 text-center text-sm text-zinc-400">
                Nenhum registro na ficha de cadastro ainda.
              </div>
            ) : (
              filteredRecords.map((rec) => (
                <div
                  key={rec.id}
                  className="bg-[#111114] border border-zinc-800 rounded-xl p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-white text-sm">{rec.clientName}</span>
                        <span className="text-zinc-500">·</span>
                        <span className="text-red-400 font-semibold">
                          {RECORD_TYPE_LABELS[rec.recordType]}
                        </span>
                        <span className="text-zinc-500">·</span>
                        <span className="font-mono text-zinc-400">{formatDateBR(rec.date)}</span>
                      </div>
                      <p className="text-xs text-zinc-500 mt-0.5">Consultora: {rec.sellerName}</p>
                    </div>
                    {canDeleteCriticalRecords && (
                      <button
                        type="button"
                        onClick={() => onDeleteRecord(rec.id)}
                        className="p-1 text-zinc-500 hover:text-red-400 rounded"
                        title="Excluir registro"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-sm text-zinc-200 leading-relaxed">{rec.summary}</p>
                  {(rec.piecesOfInterest || rec.measurementsNote || rec.nextFollowUpDate) && (
                    <div className="pt-2 border-t border-zinc-800/80 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-zinc-400">
                      {rec.piecesOfInterest && (
                        <div>
                          <span className="text-zinc-500">Peças: </span>
                          {rec.piecesOfInterest}
                        </div>
                      )}
                      {rec.measurementsNote && (
                        <div>
                          <span className="text-zinc-500">Medidas: </span>
                          {rec.measurementsNote}
                        </div>
                      )}
                      {rec.nextFollowUpDate && (
                        <div className="text-emerald-400">
                          Retorno agendado: {formatDateBR(rec.nextFollowUpDate)}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Modal Cadastro / Edição de Cliente */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#111114] border border-zinc-800 rounded-2xl max-w-2xl w-full p-6 space-y-5 my-8">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="font-display text-lg font-bold text-white">
                {editingClient ? 'Editar Ficha de Cliente' : 'Novo Cadastro de Cliente'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 bg-red-950/60 border border-red-800 rounded-lg text-xs text-red-200 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSaveClient} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">Cód. Ficha</label>
                  <input
                    type="text"
                    value={recordCode}
                    onChange={(e) => setRecordCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
                  />
                </div>
                <div className="sm:col-span-3 space-y-1">
                  <label className="text-xs font-medium text-zinc-400">Nome Completo *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">CPF ou CNPJ</label>
                  <input
                    type="text"
                    value={cpfCnpj}
                    onChange={(e) => setCpfCnpj(e.target.value)}
                    placeholder="000.000.000-00"
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">WhatsApp</label>
                  <input
                    type="text"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="(11) 99999-9999"
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">Nascimento</label>
                  <input
                    type="date"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">E-mail</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">Endereço Completo</label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">Manequim Preferido</label>
                  <input
                    type="text"
                    value={preferredSize}
                    onChange={(e) => setPreferredSize(e.target.value)}
                    placeholder="P / 36, M / 38..."
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">Limite Crediário (R$)</label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={creditLimit}
                    onChange={(e) => setCreditLimit(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ClientStatus)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    <option value="ativo">Ativo</option>
                    <option value="vip">VIP Boutique</option>
                    <option value="inadimplente">Com Atraso</option>
                    <option value="inativo">Inativo</option>
                  </select>
                </div>
              </div>

              <div className="rounded-xl border border-amber-500/35 bg-amber-950/15 p-3 space-y-1.5">
                <label className="text-xs font-semibold text-amber-300 flex items-center justify-between gap-2">
                  <span>Nível de Fidelidade VIP (Desconto Automático no PDV)</span>
                  <span className="font-mono text-amber-200">
                    {getVipTierConfig(vipTier).discountPercent}% desc.
                  </span>
                </label>
                <select
                  value={vipTier}
                  onChange={(e) => {
                    const nextTier = normalizeVipTier(e.target.value);
                    setVipTier(nextTier);
                    if (nextTier !== 'padrao' && status === 'ativo') {
                      setStatus('vip');
                    }
                  }}
                  aria-label="Nível de Fidelidade VIP"
                  className="w-full px-3 py-2 text-sm bg-[#18181B] border border-amber-500/40 rounded-lg text-white focus:outline-none focus:border-amber-400"
                >
                  {VIP_LOYALTY_TIERS.map((tier) => (
                    <option key={tier.tier} value={tier.tier}>
                      {tier.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-zinc-400">
                  {getVipTierConfig(vipTier).description}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">Estilo &amp; Cores Favoritas</label>
                  <input
                    type="text"
                    value={preferredStyle}
                    onChange={(e) => setPreferredStyle(e.target.value)}
                    placeholder="Ex: Alfaiataria, Preto & Vermelho, Linho"
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">Medidas (Busto / Cintura / Quadril)</label>
                  <input
                    type="text"
                    value={measurements}
                    onChange={(e) => setMeasurements(e.target.value)}
                    placeholder="Busto 90 · Cintura 70 · Quadril 98"
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-400">Observações Gerais</label>
                <textarea
                  rows={2}
                  value={notesText}
                  onChange={(e) => setNotesText(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-zinc-300 bg-zinc-800 hover:bg-zinc-700 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {saving ? 'Salvando...' : 'Salvar Cadastro'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Dossiê Unificado 360° da Cliente */}
      {activeDossierClient && (
        <UnifiedClientDossierModal
          businessName={businessName}
          client={activeDossierClient}
          clientScore={clientScores?.get(activeDossierClient.name.trim().toLowerCase())}
          records={clientRecords}
          notes={notes}
          installments={installments}
          appointments={appointments}
          consignments={consignments}
          transactions={transactions}
          saleRecords={saleRecords}
          salesReturns={salesReturns}
          quotes={quotes}
          legalTerms={legalTerms}
          lookbooks={lookbooks}
          stockReservations={stockReservations}
          whatsappLogs={whatsappLogs}
          sellersList={sellersList}
          canViewSensitiveClientPii={canViewSensitiveClientPii}
          storeCredits={storeCredits}
          giftCards={giftCards}
          wishlistItems={wishlistItems}
          onClose={() => setDossierClient(null)}
          onOpenNewNoteForClient={onOpenNewNoteForClient}
          onOpenConsignmentsForClient={onOpenConsignmentsForClient}
          onOpenAppointmentsForClient={onOpenAppointmentsForClient}
          onQuickUpdateClient={onUpdateClient}
          onSaveMeasurements={onSaveClientMeasurements}
          onAddStoreCredit={onAddStoreCredit}
          onCreateWishlistItem={onCreateWishlistItem}
          onUpdateClientLgpd={onUpdateClientLgpd}
        />
      )}
    </div>
  );
}
