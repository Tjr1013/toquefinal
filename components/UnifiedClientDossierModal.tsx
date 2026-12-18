import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  FileSignature,
  FileText,
  Gift,
  Heart,
  Layers,
  Mail,
  MessageCircle,
  PackageCheck,
  Pencil,
  Plus,
  RefreshCw,
  Ruler,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueConsignment,
  BoutiqueLegalTerm,
  BoutiqueLookbookItem,
  BoutiqueQuote,
  ClientMeasurementEntry,
  ClientRegistrationRecord,
  ClientScoreSummary,
  ClientStatus,
  FinancialTransaction,
  FitPreference,
  GiftCardRecord,
  InstallmentComputed,
  PromissoryNote,
  SaleReturnExchange,
  SaleTransactionRecord,
  StockReservation,
  StoreCreditEntry,
  WhatsappDispatchLog,
  WishlistItem,
} from '../types/finance';
import {
  buildWhatsappLink,
  formatCurrencyBRL,
  formatDateBR,
  formatPercent,
  formatWhatsappDisplay,
  todayISO,
} from '../lib/financeEngine';
import { maskSensitiveDocument, maskSensitivePhone } from '../lib/rbac';
import { SCORE_TIER_META } from '../lib/clientScoreEngine';
import { formatBrazilianTaxId, validateBrazilianTaxId } from '../lib/brazilianTaxId';
import { downloadClientDossierPdf } from '../lib/pdfReport';

interface UnifiedClientDossierModalProps {
  businessName: string;
  client: BoutiqueClient;
  clientScore?: ClientScoreSummary;
  records: ClientRegistrationRecord[];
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
  sellersList?: string[];
  canViewSensitiveClientPii?: boolean;
  storeCredits?: StoreCreditEntry[];
  giftCards?: GiftCardRecord[];
  wishlistItems?: WishlistItem[];
  onClose: () => void;
  onOpenNewNoteForClient?: (client: BoutiqueClient) => void;
  onOpenConsignmentsForClient?: (client: BoutiqueClient) => void;
  onOpenAppointmentsForClient?: (client: BoutiqueClient) => void;
  onQuickUpdateClient?: (
    clientId: string,
    input: Omit<BoutiqueClient, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onSaveMeasurements?: (
    client: BoutiqueClient,
    input: {
      fitPreference: FitPreference;
      measurementHistory: ClientMeasurementEntry[];
      measurements: string;
      preferredSize: string;
    }
  ) => Promise<void>;
  onAddStoreCredit?: (input: {
    clientId: string;
    clientName: string;
    type: 'credito' | 'debito';
    amountBRL: number;
    originRef: string;
    notes: string;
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
}

type DossierTab =
  | 'tudo'
  | 'compras_consignado'
  | 'comercial'
  | 'medidas'
  | 'fidelidade'
  | 'crediario'
  | 'atendimentos'
  | 'whatsapp';

const FIT_PREFERENCE_OPTIONS: {
  id: FitPreference;
  label: string;
  hint: string;
}[] = [
  { id: 'justo_slim', label: 'Justo / Slim', hint: 'Modelagem ajustada ao corpo e cintura marcada' },
  { id: 'classico_reto', label: 'Clássico / Reto', hint: 'Caimento tradicional estruturado (alfaiataria)' },
  { id: 'solto_oversized', label: 'Solto / Oversized', hint: 'Silhueta fluida, confortável e ampla' },
  { id: 'sob_medida', label: 'Sob Medida / Ajustes', hint: 'Requer ajuste fino de barra, pences ou ombro' },
];

export const FIT_PREFERENCE_LABELS: Record<FitPreference, string> = {
  justo_slim: 'Justo / Slim',
  classico_reto: 'Clássico / Reto',
  solto_oversized: 'Solto / Oversized',
  sob_medida: 'Sob Medida / Ajustes',
};

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  avista: 'Dinheiro',
  pix: 'PIX',
  cartao_debito: 'Débito',
  cartao: 'Crédito',
  promissoria: 'Promissória',
  credito_loja: 'Crédito Loja',
  gift_card: 'Gift Card',
};

function buildMeasurementSummaryString(entry: {
  bustCm: number;
  waistCm: number;
  hipCm: number;
  heightCm: number;
  fitPreference: FitPreference;
}): string {
  const parts: string[] = [];
  if (entry.bustCm > 0) parts.push(`Busto ${entry.bustCm}cm`);
  if (entry.waistCm > 0) parts.push(`Cintura ${entry.waistCm}cm`);
  if (entry.hipCm > 0) parts.push(`Quadril ${entry.hipCm}cm`);
  if (entry.heightCm > 0) parts.push(`Alt ${entry.heightCm}cm`);
  parts.push(`Caimento: ${FIT_PREFERENCE_LABELS[entry.fitPreference]}`);
  return parts.join(' · ');
}

function getClientInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'TF';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

function computeBirthdayInfo(birthDate: string): {
  isToday: boolean;
  daysUntil: number | null;
  shortDate: string;
} {
  const clean = birthDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return { isToday: false, daysUntil: null, shortDate: '' };
  }
  const [, mmStr, ddStr] = clean.split('-');
  const mm = Number(mmStr);
  const dd = Number(ddStr);
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let nextBday = new Date(now.getFullYear(), mm - 1, dd);
  if (nextBday.getTime() < todayMidnight.getTime()) {
    nextBday = new Date(now.getFullYear() + 1, mm - 1, dd);
  }
  const diffDays = Math.round((nextBday.getTime() - todayMidnight.getTime()) / 86_400_000);
  return {
    isToday: diffDays === 0,
    daysUntil: diffDays,
    shortDate: `${ddStr}/${mmStr}`,
  };
}

function computeCompletenessPct(client: BoutiqueClient): {
  pct: number;
  missing: string[];
} {
  const checks = [
    { label: 'Nome', ok: Boolean(client.name.trim()) },
    { label: 'CPF/CNPJ', ok: Boolean(client.cpfCnpj.trim()) },
    { label: 'WhatsApp', ok: Boolean(client.whatsapp.trim()) },
    { label: 'E-mail', ok: Boolean(client.email.trim()) },
    { label: 'Nascimento', ok: Boolean(client.birthDate.trim()) },
    { label: 'Manequim', ok: Boolean(client.preferredSize.trim()) },
    { label: 'Estilo', ok: Boolean(client.preferredStyle.trim()) },
    { label: 'Medidas', ok: Boolean(client.measurements.trim()) },
    { label: 'Endereço', ok: Boolean(client.address.trim()) },
  ];
  const filled = checks.filter((c) => c.ok).length;
  return {
    pct: Math.round((filled / checks.length) * 100),
    missing: checks.filter((c) => !c.ok).map((c) => c.label),
  };
}

function computeVipJourney(points: number): {
  currentTier: string;
  nextTier: string | null;
  progressPct: number;
  pointsToNext: number;
} {
  if (points >= 2500) {
    return { currentTier: 'Diamante Atelier', nextTier: null, progressPct: 100, pointsToNext: 0 };
  }
  if (points >= 1200) {
    const pct = Math.round(((points - 1200) / (2500 - 1200)) * 100);
    return { currentTier: 'Ouro Boutique', nextTier: 'Diamante Atelier', progressPct: pct, pointsToNext: 2500 - points };
  }
  if (points >= 400) {
    const pct = Math.round(((points - 400) / (1200 - 400)) * 100);
    return { currentTier: 'Prata Fiel', nextTier: 'Ouro Boutique', progressPct: pct, pointsToNext: 1200 - points };
  }
  const pct = Math.round((points / 400) * 100);
  return { currentTier: 'Bronze Boas-Vindas', nextTier: 'Prata Fiel', progressPct: pct, pointsToNext: 400 - points };
}

export const UnifiedClientDossierModal: React.FC<UnifiedClientDossierModalProps> = ({
  businessName,
  client,
  clientScore,
  records,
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
  sellersList = ['Amanda Ribeiro', 'Beatriz Nogueira'],
  canViewSensitiveClientPii = true,
  storeCredits = [],
  giftCards = [],
  wishlistItems = [],
  onClose,
  onOpenNewNoteForClient,
  onOpenConsignmentsForClient,
  onOpenAppointmentsForClient,
  onQuickUpdateClient,
  onSaveMeasurements,
  onAddStoreCredit,
  onCreateWishlistItem,
  onUpdateClientLgpd,
}) => {
  const [section, setSection] = useState<DossierTab>('tudo');
  const [pdfMsg, setPdfMsg] = useState<string | null>(null);
  const [creditInput, setCreditInput] = useState('');
  const [creditNotes, setCreditNotes] = useState('');
  const [wishBrand, setWishBrand] = useState('');
  const [wishDesc, setWishDesc] = useState('');
  const [wishSize, setWishSize] = useState(client.preferredSize || 'M');
  const [wishColor, setWishColor] = useState('');
  const [lgpdWa, setLgpdWa] = useState(client.lgpdOptInWhatsapp !== false);
  const [lgpdEmail, setLgpdEmail] = useState(client.lgpdOptInEmail !== false);
  const [lgpdRetention, setLgpdRetention] = useState(client.lgpdRetentionUntil || '');
  const [lgpdSaving, setLgpdSaving] = useState(false);
  const [confirmAnon, setConfirmAnon] = useState(false);

  // Inline Quick-Edit State
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [draftName, setDraftName] = useState(client.name);
  const [draftWhatsapp, setDraftWhatsapp] = useState(client.whatsapp);
  const [draftEmail, setDraftEmail] = useState(client.email);
  const [draftCpf, setDraftCpf] = useState(client.cpfCnpj);
  const [draftBirth, setDraftBirth] = useState(client.birthDate);
  const [draftAddress, setDraftAddress] = useState(client.address);
  const [draftStyle, setDraftStyle] = useState(client.preferredStyle);
  const [draftLimit, setDraftLimit] = useState(String(client.creditLimit || 0));
  const [draftStatus, setDraftStatus] = useState<ClientStatus>(client.status);
  const [draftNotes, setDraftNotes] = useState(client.notes);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Body Measurements & Fit Preferences state
  const [fitPreference, setFitPreference] = useState<FitPreference>(
    client.fitPreference || 'classico_reto'
  );
  const [preferredSizeDraft, setPreferredSizeDraft] = useState(
    client.preferredSize || 'M / 38'
  );
  const [localHistory, setLocalHistory] = useState<ClientMeasurementEntry[]>(
    () =>
      [...(client.measurementHistory || [])].sort((a, b) =>
        b.date.localeCompare(a.date)
      )
  );
  const [showAddMeasureForm, setShowAddMeasureForm] = useState(false);
  const [mDate, setMDate] = useState(todayISO());
  const [mBust, setMBust] = useState('90');
  const [mWaist, setMWaist] = useState('70');
  const [mHip, setMHip] = useState('98');
  const [mHeight, setMHeight] = useState('166');
  const [mShoulder, setMShoulder] = useState('39');
  const [mLength, setMLength] = useState('102');
  const [mShoe, setMShoe] = useState('37');
  const [mSeller, setMSeller] = useState(sellersList[0] || 'Amanda Ribeiro');
  const [mNotes, setMNotes] = useState('');
  const [savingMeasure, setSavingMeasure] = useState(false);
  const [measureFeedback, setMeasureFeedback] = useState<string | null>(null);

  const clientNameKey = client.name.trim().toLowerCase();
  const isSyntheticClient = client.id.startsWith('note-client-') || client.id.startsWith('con-cli-');

  const clientNotes = useMemo(
    () =>
      notes
        .filter((n) => n.clientName.trim().toLowerCase() === clientNameKey)
        .sort((a, b) => b.openingDate.localeCompare(a.openingDate)),
    [notes, clientNameKey]
  );

  const clientInstallments = useMemo(
    () =>
      installments
        .filter((i) => i.clientName.trim().toLowerCase() === clientNameKey)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [installments, clientNameKey]
  );

  const clientAppointments = useMemo(
    () =>
      appointments
        .filter(
          (a) =>
            a.clientId === client.id ||
            a.clientName.trim().toLowerCase() === clientNameKey
        )
        .sort((a, b) => `${b.date}T${b.startTime}`.localeCompare(`${a.date}T${a.startTime}`)),
    [appointments, client.id, clientNameKey]
  );

  const clientRecords = useMemo(
    () =>
      records
        .filter(
          (r) =>
            r.clientId === client.id ||
            r.clientName.trim().toLowerCase() === clientNameKey
        )
        .sort((a, b) => b.date.localeCompare(a.date)),
    [records, client.id, clientNameKey]
  );

  const clientWhatsapp = useMemo(
    () =>
      whatsappLogs
        .filter((w) => w.clientName.trim().toLowerCase() === clientNameKey)
        .sort((a, b) => b.sentDate.localeCompare(a.sentDate)),
    [whatsappLogs, clientNameKey]
  );

  const clientConsignments = useMemo(
    () =>
      consignments
        .filter(
          (c) =>
            c.clientId === client.id ||
            c.clientName.trim().toLowerCase() === clientNameKey
        )
        .sort((a, b) => b.withdrawnDate.localeCompare(a.withdrawnDate)),
    [consignments, client.id, clientNameKey]
  );

  const clientSaleRecords = useMemo(
    () =>
      saleRecords
        .filter(
          (s) =>
            s.clientId === client.id ||
            s.clientName.trim().toLowerCase() === clientNameKey
        )
        .sort((a, b) => b.saleDate.localeCompare(a.saleDate)),
    [saleRecords, client.id, clientNameKey]
  );

  const clientReturns = useMemo(
    () =>
      salesReturns
        .filter(
          (r) =>
            r.clientId === client.id ||
            r.clientName.trim().toLowerCase() === clientNameKey
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [salesReturns, client.id, clientNameKey]
  );

  const clientQuotes = useMemo(
    () =>
      quotes
        .filter(
          (q) =>
            q.clientId === client.id ||
            q.clientName.trim().toLowerCase() === clientNameKey
        )
        .sort((a, b) => b.createdDate.localeCompare(a.createdDate)),
    [quotes, client.id, clientNameKey]
  );

  const clientLegalTerms = useMemo(
    () =>
      legalTerms
        .filter(
          (lt) =>
            lt.clientId === client.id ||
            lt.clientName.trim().toLowerCase() === clientNameKey
        )
        .sort((a, b) => b.signedDate.localeCompare(a.signedDate)),
    [legalTerms, client.id, clientNameKey]
  );

  const clientLookbooks = useMemo(
    () =>
      lookbooks
        .filter(
          (lb) =>
            lb.clientId === client.id ||
            lb.clientName.trim().toLowerCase() === clientNameKey
        )
        .sort((a, b) => b.date.localeCompare(a.date)),
    [lookbooks, client.id, clientNameKey]
  );

  const clientReservations = useMemo(
    () =>
      stockReservations
        .filter(
          (res) =>
            res.clientId === client.id ||
            res.clientName.trim().toLowerCase() === clientNameKey
        )
        .sort((a, b) => b.reservedAt.localeCompare(a.reservedAt)),
    [stockReservations, client.id, clientNameKey]
  );

  const clientPurchases = useMemo(() => {
    const linkedSaleNoteIds = new Set(
      clientSaleRecords.map((s) => s.noteId).filter((id): id is string => Boolean(id))
    );
    const linkedSaleCodes = new Set(clientSaleRecords.map((s) => s.saleCode));

    const pdvPurchases = clientSaleRecords
      .filter((s) => s.status !== 'cancelada')
      .map((s) => {
        const itemsText = s.items
          .map((it) => `${it.quantity}x ${it.name} (${it.size})`)
          .join(' · ');
        return {
          id: `sale-${s.id}`,
          date: s.saleDate,
          origin: `PDV ${s.saleCode} · ${PAYMENT_METHOD_LABELS[s.paymentMethod] || s.paymentMethod}`,
          description: itemsText || s.notes || 'Venda registrada no PDV',
          sellerName: s.sellerName || 'Consultora Boutique',
          amount: s.finalTotalBRL,
          statusLabel:
            s.status === 'devolvida'
              ? 'Devolvida'
              : s.status === 'parcial_devolvida'
                ? 'Parcial Devolvida'
                : 'Concluída',
        };
      });

    const notePurchases = clientNotes
      .filter((n) => n.status !== 'cancelada' && !linkedSaleNoteIds.has(n.id))
      .map((n) => ({
        id: `note-${n.id}`,
        date: n.openingDate,
        origin: 'Crediário / Promissória',
        description: n.notes || `Nota Promissória (${n.installmentsCount}x)`,
        sellerName: n.sellerName || 'Consultora Boutique',
        amount: n.totalAmount,
        statusLabel: n.status === 'quitada' ? 'Quitada' : 'Em aberto',
      }));

    const directPurchases = transactions
      .filter((t) => {
        if (t.type !== 'receita' || t.installmentId) return false;
        if (t.counterparty.trim().toLowerCase() !== clientNameKey) return false;
        for (const code of linkedSaleCodes) {
          if (t.description.includes(code)) return false;
        }
        return true;
      })
      .map((t) => ({
        id: `tx-${t.id}`,
        date: t.paidDate || t.dueDate,
        origin: t.category || 'Venda Direta',
        description: t.description,
        sellerName: t.sellerName || 'Consultora Boutique',
        amount: t.amount,
        statusLabel: t.status === 'pago' ? 'Pago' : 'Pendente',
      }));

    return [...pdvPurchases, ...notePurchases, ...directPurchases].sort((a, b) =>
      b.date.localeCompare(a.date)
    );
  }, [clientSaleRecords, clientNotes, transactions, clientNameKey]);

  const clientStoreCredits = useMemo(
    () =>
      storeCredits
        .filter((sc) => sc.clientId === client.id || sc.clientName.trim().toLowerCase() === clientNameKey)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [storeCredits, client.id, clientNameKey]
  );

  const computedStoreCreditBalance = useMemo(() => {
    if (clientStoreCredits.length === 0) return Math.max(0, client.storeCreditBalance || 0);
    return clientStoreCredits.reduce(
      (sum, entry) => sum + (entry.type === 'credito' ? entry.amountBRL : -entry.amountBRL),
      0
    );
  }, [clientStoreCredits, client.storeCreditBalance]);

  const clientWishlist = useMemo(
    () =>
      wishlistItems
        .filter((w) => w.clientId === client.id || w.clientName.trim().toLowerCase() === clientNameKey)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [wishlistItems, client.id, clientNameKey]
  );

  const activeClientGiftCards = useMemo(
    () =>
      giftCards.filter(
        (g) =>
          g.status === 'ativo' &&
          g.balanceBRL > 0 &&
          (g.recipientName.trim().toLowerCase() === clientNameKey ||
            g.purchaserName.trim().toLowerCase() === clientNameKey)
      ),
    [giftCards, clientNameKey]
  );

  const loyaltyPoints = useMemo(() => {
    if (typeof client.loyaltyPoints === 'number' && client.loyaltyPoints > 0) {
      return client.loyaltyPoints;
    }
    const totalPurchases = clientPurchases.reduce((s, p) => s + p.amount, 0);
    return Math.round(totalPurchases / 10);
  }, [client.loyaltyPoints, clientPurchases]);

  const vipJourney = useMemo(() => computeVipJourney(loyaltyPoints), [loyaltyPoints]);
  const completeness = useMemo(() => computeCompletenessPct(client), [client]);
  const birthdayInfo = useMemo(() => computeBirthdayInfo(client.birthDate), [client.birthDate]);

  const summary = useMemo(() => {
    const activeInsts = clientInstallments.filter((i) => i.noteStatus !== 'cancelada');
    const totalIssued = activeInsts.reduce((s, i) => s + i.amount, 0);
    const totalPaid = activeInsts.reduce((s, i) => s + i.paidAmount, 0);
    const totalOpen = activeInsts.reduce((s, i) => s + i.remainingAmount, 0);
    const overdueAmount = activeInsts
      .filter((i) => i.daysOverdue > 0 && i.remainingAmount > 0)
      .reduce((s, i) => s + i.updatedAmountDue, 0);
    const alert30to45Count = activeInsts.filter(
      (i) => i.agingBucket === 'alerta_30_45' || i.agingBucket === 'critico_45_plus'
    ).length;
    const creditLimit = Math.max(0, client.creditLimit || 0);
    const limitUsedPct = creditLimit > 0 ? Math.min(100, (totalOpen / creditLimit) * 100) : 0;
    const availableLimit = Math.max(0, creditLimit - totalOpen);
    return {
      totalIssued,
      totalPaid,
      totalOpen,
      overdueAmount,
      alert30to45Count,
      creditLimit,
      limitUsedPct,
      availableLimit,
    };
  }, [clientInstallments, client.creditLimit]);

  // Unified 360 Chronological Timeline
  const timeline360 = useMemo(() => {
    const events: {
      id: string;
      date: string;
      kind: string;
      title: string;
      detail: string;
      actor: string;
      amount?: number;
      tone: 'emerald' | 'amber' | 'red' | 'zinc';
    }[] = [];

    clientPurchases.forEach((p) => {
      events.push({
        id: `tl-${p.id}`,
        date: p.date,
        kind: 'Compra',
        title: p.origin,
        detail: `${p.description} (${p.statusLabel})`,
        actor: p.sellerName,
        amount: p.amount,
        tone: p.statusLabel === 'Quitada' || p.statusLabel === 'Pago' || p.statusLabel === 'Concluída' ? 'emerald' : 'amber',
      });
    });

    clientReturns.forEach((ret) => {
      events.push({
        id: `tl-ret-${ret.id}`,
        date: ret.createdAt.slice(0, 10),
        kind: ret.type === 'troca' ? 'Troca' : 'Devolução',
        title: `${ret.returnCode} · Ref. ${ret.originalSaleCode}`,
        detail: `${ret.returnedItems.map((i) => `${i.quantity}x ${i.productName}`).join(', ')} (${ret.resolution})`,
        actor: ret.operatorName,
        amount: ret.totalReturnedBRL,
        tone: 'amber',
      });
    });

    clientConsignments.forEach((con) => {
      events.push({
        id: `tl-con-${con.id}`,
        date: con.withdrawnDate,
        kind: 'Consignado',
        title: `${con.consignmentCode} (${con.totalItemsCount} peças)`,
        detail: `${con.itemsSummary} · Devolução até ${formatDateBR(con.returnDueDate)}`,
        actor: con.sellerName,
        amount: con.totalValue,
        tone: con.status === 'atrasado' ? 'red' : con.status === 'convertido_venda' ? 'emerald' : 'amber',
      });
    });

    clientQuotes.forEach((q) => {
      events.push({
        id: `tl-qt-${q.id}`,
        date: q.createdDate,
        kind: q.isCondicional ? 'Malinha' : 'Orçamento',
        title: `${q.quoteCode} (${q.status})`,
        detail: q.itemsSummary,
        actor: q.sellerName,
        amount: q.totalAmount,
        tone: q.status === 'convertido' || q.status === 'aprovado' ? 'emerald' : 'zinc',
      });
    });

    clientAppointments.forEach((apt) => {
      events.push({
        id: `tl-apt-${apt.id}`,
        date: apt.date,
        kind: 'Atendimento VIP',
        title: `${apt.serviceType} (${apt.startTime})`,
        detail: `${apt.roomLabel} · Status: ${apt.status}`,
        actor: apt.sellerName,
        tone: apt.status === 'concluido' ? 'emerald' : apt.status === 'faltou' ? 'red' : 'zinc',
      });
    });

    clientRecords.forEach((rec) => {
      events.push({
        id: `tl-rec-${rec.id}`,
        date: rec.date,
        kind: 'Consultoria',
        title: rec.recordType,
        detail: rec.summary,
        actor: rec.sellerName,
        tone: 'zinc',
      });
    });

    localHistory.forEach((m) => {
      events.push({
        id: `tl-med-${m.id}`,
        date: m.date,
        kind: 'Medidas Atelier',
        title: FIT_PREFERENCE_LABELS[m.fitPreference],
        detail: `Busto ${m.bustCm} · Cintura ${m.waistCm} · Quadril ${m.hipCm} cm`,
        actor: m.recordedBy,
        tone: 'amber',
      });
    });

    clientLegalTerms.forEach((lt) => {
      events.push({
        id: `tl-leg-${lt.id}`,
        date: lt.signedDate,
        kind: 'Termo Assinado',
        title: lt.title,
        detail: lt.signedByClient ? 'Assinado digitalmente com hash SHA-256' : 'Pendente de assinatura',
        actor: lt.witnessSellerName,
        tone: lt.signedByClient ? 'emerald' : 'amber',
      });
    });

    clientWhatsapp.slice(0, 10).forEach((w) => {
      events.push({
        id: `tl-wa-${w.id}`,
        date: w.sentDate,
        kind: w.channel === 'email' ? 'E-mail' : 'WhatsApp',
        title: w.category,
        detail: w.message,
        actor: 'Automação Boutique',
        tone: 'zinc',
      });
    });

    return events.sort((a, b) => b.date.localeCompare(a.date));
  }, [
    clientPurchases,
    clientReturns,
    clientConsignments,
    clientQuotes,
    clientAppointments,
    clientRecords,
    localHistory,
    clientLegalTerms,
    clientWhatsapp,
  ]);

  const latestMeasurement = localHistory[0] || null;
  const previousMeasurement = localHistory[1] || null;

  const handleSaveQuickProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onQuickUpdateClient) return;
    setEditError(null);
    if (!draftName.trim()) {
      setEditError('Informe o nome da cliente.');
      return;
    }
    if (draftCpf.trim()) {
      const err = validateBrazilianTaxId(draftCpf);
      if (err) {
        setEditError(err);
        return;
      }
    }
    setSavingEdit(true);
    try {
      await onQuickUpdateClient(client.id, {
        recordCode: client.recordCode,
        name: draftName.trim(),
        cpfCnpj: draftCpf.trim() ? formatBrazilianTaxId(draftCpf) : '',
        whatsapp: draftWhatsapp.trim(),
        email: draftEmail.trim(),
        birthDate: draftBirth.trim(),
        address: draftAddress.trim(),
        preferredSize: preferredSizeDraft.trim() || client.preferredSize || 'Único',
        preferredStyle: draftStyle.trim(),
        measurements: client.measurements,
        fitPreference,
        measurementHistory: localHistory,
        creditLimit: Math.max(0, Number(draftLimit) || 0),
        status: draftStatus,
        notes: draftNotes.trim(),
      });
      setEditProfileOpen(false);
      setPdfMsg('Dados cadastrais atualizados diretamente no Dossiê 360°.');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erro ao atualizar cadastro.');
    } finally {
      setSavingEdit(false);
    }
  };

  const persistMeasurementState = async (
    nextFit: FitPreference,
    nextHistory: ClientMeasurementEntry[],
    nextSize: string,
    summaryText: string,
    successMsg: string
  ) => {
    setFitPreference(nextFit);
    setLocalHistory(nextHistory);
    setPreferredSizeDraft(nextSize);
    if (!onSaveMeasurements) {
      setMeasureFeedback('Visualização em memória atualizada.');
      return;
    }
    setSavingMeasure(true);
    setMeasureFeedback(null);
    try {
      await onSaveMeasurements(client, {
        fitPreference: nextFit,
        measurementHistory: nextHistory,
        measurements: summaryText,
        preferredSize: nextSize,
      });
      setMeasureFeedback(successMsg);
    } finally {
      setSavingMeasure(false);
    }
  };

  const handleFitPreferenceChange = async (nextFit: FitPreference) => {
    const summaryText = latestMeasurement
      ? buildMeasurementSummaryString({
          bustCm: latestMeasurement.bustCm,
          waistCm: latestMeasurement.waistCm,
          hipCm: latestMeasurement.hipCm,
          heightCm: latestMeasurement.heightCm,
          fitPreference: nextFit,
        })
      : client.measurements || `Caimento: ${FIT_PREFERENCE_LABELS[nextFit]}`;
    await persistMeasurementState(
      nextFit,
      localHistory,
      preferredSizeDraft,
      summaryText,
      `Caimento preferido "${FIT_PREFERENCE_LABELS[nextFit]}" salvo no perfil.`
    );
  };

  const handleAddMeasurement = async (e: React.FormEvent) => {
    e.preventDefault();
    const newEntry: ClientMeasurementEntry = {
      id: `med_${Date.now()}`,
      date: mDate || todayISO(),
      bustCm: Math.max(0, Number(mBust) || 0),
      waistCm: Math.max(0, Number(mWaist) || 0),
      hipCm: Math.max(0, Number(mHip) || 0),
      heightCm: Math.max(0, Number(mHeight) || 0),
      shoulderCm: Math.max(0, Number(mShoulder) || 0),
      lengthCm: Math.max(0, Number(mLength) || 0),
      shoeSize: mShoe.trim().slice(0, 16),
      fitPreference,
      recordedBy: mSeller.trim() || 'Consultora Toque Final',
      notes: mNotes.trim().slice(0, 300),
    };
    const nextHistory = [newEntry, ...localHistory]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 30);
    const summaryText = buildMeasurementSummaryString(newEntry);

    await persistMeasurementState(
      fitPreference,
      nextHistory,
      preferredSizeDraft.trim() || client.preferredSize || 'M / 38',
      summaryText,
      'Nova aferição de medidas registrada no histórico da cliente!'
    );
    setShowAddMeasureForm(false);
    setMNotes('');
  };

  const handleDeleteMeasurement = async (entryId: string) => {
    const nextHistory = localHistory.filter((item) => item.id !== entryId);
    const newest = nextHistory[0];
    const summaryText = newest
      ? buildMeasurementSummaryString(newest)
      : client.measurements || '';
    await persistMeasurementState(
      fitPreference,
      nextHistory,
      preferredSizeDraft,
      summaryText,
      'Registro de medida removido do histórico.'
    );
  };

  const handleDownloadPdf = () => {
    const enrichedClient: BoutiqueClient = {
      ...client,
      fitPreference,
      preferredSize: preferredSizeDraft,
      measurementHistory: localHistory,
      measurements: latestMeasurement
        ? buildMeasurementSummaryString({
            ...latestMeasurement,
            fitPreference,
          })
        : client.measurements,
    };
    const filename = downloadClientDossierPdf({
      businessName,
      client: enrichedClient,
      clientScore,
      records: clientRecords,
      notes: clientNotes,
      installments: clientInstallments,
      appointments: clientAppointments,
    });
    setPdfMsg(`PDF "${filename}" gerado com sucesso.`);
  };

  // Radial SVG constants for Client Score Gauge
  const gaugeScore = clientScore?.score ?? 650;
  const gaugeRadius = 34;
  const gaugeCircumference = 2 * Math.PI * gaugeRadius;
  const gaugeDashOffset = gaugeCircumference * (1 - Math.min(1, Math.max(0, gaugeScore / 1000)));
  const gaugeColor =
    gaugeScore >= 850
      ? '#fbbf24'
      : gaugeScore >= 700
        ? '#34d399'
        : gaugeScore >= 520
          ? '#a1a1aa'
          : '#ef4444';

  const initials = getClientInitials(client.name);
  const avatarRingClass =
    client.status === 'vip' || gaugeScore >= 850
      ? 'bg-amber-500/15 border-amber-400 text-amber-300'
      : client.status === 'inadimplente' || gaugeScore < 350
        ? 'bg-red-600/20 border-red-500 text-red-300'
        : 'bg-zinc-800 border-zinc-600 text-white';

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <div className="bg-[#111114] border border-amber-500/40 rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl my-auto">
        {/* Header — VIP Identity Strip */}
        <div className="px-5 py-4 border-b border-zinc-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-[#141418]">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className={`w-12 h-12 rounded-2xl border-2 flex items-center justify-center shrink-0 font-display font-bold text-base ${avatarRingClass}`}
            >
              {initials}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-white truncate">
                  {client.name}
                </h2>
                {client.status === 'vip' && (
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    · VIP Boutique
                  </span>
                )}
                {birthdayInfo.isToday && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 bg-amber-500/15 border border-amber-400/40 px-2 py-0.5 rounded-md">
                    <Gift className="w-3 h-3" />
                    Aniversário Hoje!
                  </span>
                )}
                {!birthdayInfo.isToday && birthdayInfo.daysUntil !== null && birthdayInfo.daysUntil <= 14 && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                    <Gift className="w-3 h-3" />
                    Aniv. em {birthdayInfo.daysUntil}d ({birthdayInfo.shortDate})
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400 mt-0.5 truncate">
                Ficha <span className="font-mono text-zinc-300">{client.recordCode || 'S/N'}</span> ·{' '}
                Manequim <span className="text-zinc-200">{preferredSizeDraft || 'N/D'}</span> ·{' '}
                {FIT_PREFERENCE_LABELS[fitPreference]} · Completude{' '}
                <span className="font-mono text-amber-300 font-semibold">{completeness.pct}%</span> ·{' '}
                {canViewSensitiveClientPii
                  ? formatWhatsappDisplay(client.whatsapp)
                  : maskSensitivePhone(client.whatsapp, false)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onQuickUpdateClient && !isSyntheticClient && (
              <button
                type="button"
                onClick={() => setEditProfileOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                  editProfileOpen
                    ? 'bg-amber-400 text-black border-amber-400'
                    : 'text-zinc-200 bg-[#18181B] border-zinc-700 hover:border-amber-400'
                }`}
              >
                <Pencil className="w-3.5 h-3.5" />
                {editProfileOpen ? 'Fechar Edição' : 'Editar Dados'}
              </button>
            )}
            {client.whatsapp && (
              <a
                href={buildWhatsappLink(
                  client.whatsapp,
                  birthdayInfo.isToday
                    ? `Feliz aniversário, ${client.name.split(' ')[0]}! A equipe ${businessName} preparou um mimo VIP especial para comemorar o seu dia!`
                    : `Olá, ${client.name.split(' ')[0]}! Aqui é da ${businessName}. Tudo bem?`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                {birthdayInfo.isToday ? 'Mimo Aniversário' : 'WhatsApp'}
              </a>
            )}
            {client.email && (
              <a
                href={`mailto:${encodeURIComponent(client.email)}?subject=${encodeURIComponent(`${businessName} — Atendimento VIP`)}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-100 bg-[#18181B] border border-zinc-700 hover:border-amber-400 rounded-lg"
              >
                <Mail className="w-3.5 h-3.5 text-amber-400" />
                E-mail
              </a>
            )}
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              Dossiê PDF
            </button>
            {onOpenNewNoteForClient && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenNewNoteForClient(client);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Promissória
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-zinc-400 hover:text-white rounded-lg border border-zinc-800 bg-[#18181B]"
              aria-label="Fechar dossiê"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {pdfMsg && (
            <div className="p-3 bg-emerald-950/50 border border-emerald-700/60 rounded-lg flex items-center justify-between gap-2 text-xs text-emerald-200">
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                {pdfMsg}
              </span>
              <button type="button" onClick={() => setPdfMsg(null)} className="text-emerald-400 hover:text-white">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Inline Profile Quick-Edit Drawer */}
          {editProfileOpen && onQuickUpdateClient && (
            <form
              onSubmit={(e) => void handleSaveQuickProfile(e)}
              className="bg-[#18181B] border border-amber-500/45 rounded-xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                  <Pencil className="w-3.5 h-3.5" />
                  Edição Rápida da Ficha Cadastral
                </h3>
                {completeness.missing.length > 0 && (
                  <span className="text-[11px] text-zinc-400">
                    Campos pendentes: {completeness.missing.join(', ')}
                  </span>
                )}
              </div>
              {editError && (
                <div className="p-2.5 bg-red-950/50 border border-red-700/60 rounded-lg text-xs text-red-200">
                  {editError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div>
                  <label className="text-zinc-400 block mb-1">Nome Completo *</label>
                  <input
                    type="text"
                    required
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-[#111114] border border-zinc-700 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="text-zinc-400 block mb-1">WhatsApp</label>
                  <input
                    type="text"
                    value={draftWhatsapp}
                    onChange={(e) => setDraftWhatsapp(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-[#111114] border border-zinc-700 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="text-zinc-400 block mb-1">E-mail</label>
                  <input
                    type="email"
                    value={draftEmail}
                    onChange={(e) => setDraftEmail(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-[#111114] border border-zinc-700 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="text-zinc-400 block mb-1">CPF / CNPJ</label>
                  <input
                    type="text"
                    value={draftCpf}
                    onChange={(e) => setDraftCpf(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-[#111114] border border-zinc-700 rounded-lg text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-zinc-400 block mb-1">Data de Nascimento</label>
                  <input
                    type="date"
                    value={draftBirth}
                    onChange={(e) => setDraftBirth(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-[#111114] border border-zinc-700 rounded-lg text-white font-mono"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-zinc-400 block mb-1">Limite (R$)</label>
                    <input
                      type="number"
                      min={0}
                      step={50}
                      value={draftLimit}
                      onChange={(e) => setDraftLimit(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-[#111114] border border-zinc-700 rounded-lg text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-zinc-400 block mb-1">Status</label>
                    <select
                      value={draftStatus}
                      onChange={(e) => setDraftStatus(e.target.value as ClientStatus)}
                      className="w-full px-2 py-1.5 bg-[#111114] border border-zinc-700 rounded-lg text-white"
                    >
                      <option value="ativo">Ativo</option>
                      <option value="vip">VIP Boutique</option>
                      <option value="inadimplente">Com Atraso</option>
                      <option value="inativo">Inativo</option>
                    </select>
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="text-zinc-400 block mb-1">Endereço Completo</label>
                  <input
                    type="text"
                    value={draftAddress}
                    onChange={(e) => setDraftAddress(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-[#111114] border border-zinc-700 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="text-zinc-400 block mb-1">Estilo &amp; Cores</label>
                  <input
                    type="text"
                    value={draftStyle}
                    onChange={(e) => setDraftStyle(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-[#111114] border border-zinc-700 rounded-lg text-white"
                  />
                </div>
                <div className="sm:col-span-3 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                  <input
                    type="text"
                    value={draftNotes}
                    onChange={(e) => setDraftNotes(e.target.value)}
                    placeholder="Observações pessoais da cliente, preferências de entrega..."
                    className="flex-1 px-2.5 py-1.5 bg-[#111114] border border-zinc-700 rounded-lg text-white"
                  />
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg shrink-0 disabled:opacity-50"
                  >
                    {savingEdit ? 'Salvando...' : 'Salvar Alterações'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Top Financial & Relationship KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-3.5">
              <p className="text-[11px] text-zinc-400">Volume Total Comprado</p>
              <p className="font-mono tabular-nums text-lg font-bold text-emerald-400 mt-0.5">
                {formatCurrencyBRL(clientPurchases.reduce((s, p) => s + p.amount, 0))}
              </p>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                {clientPurchases.length} compra(s) · {clientReturns.length} troca(s)
              </p>
            </div>
            <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-3.5">
              <p className="text-[11px] text-zinc-400">Crediário em Aberto</p>
              <p className="font-mono tabular-nums text-lg font-bold text-white mt-0.5">
                {formatCurrencyBRL(summary.totalOpen)}
              </p>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                {clientNotes.length} nota(s) emitida(s)
              </p>
            </div>
            <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-3.5">
              <p className="text-[11px] text-zinc-400">Atraso / Risco</p>
              <p
                className={`font-mono tabular-nums text-lg font-bold mt-0.5 ${
                  summary.overdueAmount > 0 ? 'text-red-500' : 'text-emerald-400'
                }`}
              >
                {formatCurrencyBRL(summary.overdueAmount)}
              </p>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                {summary.alert30to45Count} parcela(s) 30–45d+
              </p>
            </div>
            <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-3.5">
              <p className="text-[11px] text-zinc-400">Limite Disponível</p>
              <p className="font-mono tabular-nums text-lg font-bold text-amber-400 mt-0.5">
                {formatCurrencyBRL(summary.availableLimit)}
              </p>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                Uso: {formatPercent(summary.limitUsedPct)} de {formatCurrencyBRL(summary.creditLimit)}
              </p>
            </div>
            <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-3.5 col-span-2 lg:col-span-1">
              <p className="text-[11px] text-zinc-400">Crédito Loja &amp; Fidelidade</p>
              <p className="font-mono tabular-nums text-lg font-bold text-amber-300 mt-0.5">
                {formatCurrencyBRL(Math.max(0, computedStoreCreditBalance))}
              </p>
              <p className="text-[11px] text-zinc-500 mt-0.5 font-mono">
                {loyaltyPoints} pts · {vipJourney.currentTier.split(' ')[0]}
              </p>
            </div>
          </div>

          {/* Playful SVG Radial Score Gauge + Gamified Loyalty Card */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {clientScore && (() => {
              const meta = SCORE_TIER_META[clientScore.tier];
              return (
                <div className="lg:col-span-8 bg-[#18181B] border border-amber-500/40 rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4">
                  {/* SVG Radial Score Ring */}
                  <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                    <svg className="w-24 h-24 -rotate-90" viewBox="0 0 88 88" aria-label={`Score ${clientScore.score} de 1000`}>
                      <circle
                        cx="44"
                        cy="44"
                        r={gaugeRadius}
                        stroke="#27272a"
                        strokeWidth="8"
                        fill="transparent"
                      />
                      <circle
                        cx="44"
                        cy="44"
                        r={gaugeRadius}
                        stroke={gaugeColor}
                        strokeWidth="8"
                        strokeLinecap="round"
                        fill="transparent"
                        strokeDasharray={gaugeCircumference}
                        strokeDashoffset={gaugeDashOffset}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                      <span className={`font-mono text-xl font-extrabold leading-none tabular-nums ${meta.textClass}`}>
                        {clientScore.score}
                      </span>
                      <span className="text-[10px] text-zinc-500 font-mono">/ 1000</span>
                    </div>
                  </div>

                  <div className="flex-1 min-w-0 space-y-2 w-full">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] uppercase tracking-wider font-bold text-amber-400">
                          Score &amp; Relacionamento Toque Final
                        </p>
                        <p className="text-xs text-zinc-400">{meta.limitNote}</p>
                      </div>
                      <span className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${meta.badgeClass}`}>
                        {clientScore.tierLabel}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="bg-[#111114] border border-zinc-800 rounded-lg px-2.5 py-1.5">
                        <span className="text-zinc-500 block text-[10px]">Pontualidade</span>
                        <span className="font-mono font-bold text-white tabular-nums">{clientScore.punctualityPct}%</span>
                      </div>
                      <div className="bg-[#111114] border border-zinc-800 rounded-lg px-2.5 py-1.5">
                        <span className="text-zinc-500 block text-[10px]">Consignados Ativos</span>
                        <span className="font-mono font-bold text-amber-300 tabular-nums">
                          {clientConsignments.filter((c) => c.status === 'em_aberto' || c.status === 'atrasado' || c.status === 'devolvido_parcial').length}
                        </span>
                      </div>
                      <div className="bg-[#111114] border border-zinc-800 rounded-lg px-2.5 py-1.5">
                        <span className="text-zinc-500 block text-[10px]">Limite Sugerido</span>
                        <span className="font-mono font-bold text-emerald-400 tabular-nums">
                          {clientScore.recommendedLimitBRL > 0
                            ? formatCurrencyBRL(clientScore.recommendedLimitBRL)
                            : 'À vista / Cartão'}
                        </span>
                      </div>
                    </div>

                    {clientScore.factors.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {clientScore.factors.slice(0, 4).map((f, idx) => (
                          <span
                            key={`${f.label}-${idx}`}
                            title={f.detail}
                            className={`text-[11px] font-medium ${
                              f.impact >= 0 ? 'text-emerald-300' : 'text-red-300'
                            }`}
                          >
                            {idx > 0 ? '· ' : ''}
                            {f.label} ({f.impact >= 0 ? `+${f.impact}` : f.impact})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Gamified Loyalty Tier & Completeness Card */}
            <div className={`${clientScore ? 'lg:col-span-4' : 'lg:col-span-12'} bg-[#18181B] border border-zinc-800 rounded-xl p-4 space-y-3`}>
              <div className="flex items-center justify-between">
                <span className="text-[11px] uppercase tracking-wider font-bold text-amber-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Jornada Clube VIP
                </span>
                <span className="font-mono text-xs font-bold text-white tabular-nums">
                  {loyaltyPoints} pts
                </span>
              </div>
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-white">{vipJourney.currentTier}</span>
                  <span className="text-[11px] text-zinc-400">
                    {vipJourney.nextTier ? `Faltam ${vipJourney.pointsToNext} pts p/ ${vipJourney.nextTier}` : 'Nível Máximo!'}
                  </span>
                </div>
                <div className="h-2 bg-[#111114] rounded-full overflow-hidden border border-zinc-800">
                  <div
                    className="h-full bg-amber-400 rounded-full"
                    style={{ width: `${vipJourney.progressPct}%` }}
                  />
                </div>
              </div>
              <div className="pt-2 border-t border-zinc-800 flex items-center justify-between text-xs">
                <span className="text-zinc-400">Saúde da Ficha:</span>
                <span className={`font-mono font-bold ${completeness.pct >= 80 ? 'text-emerald-400' : 'text-amber-300'}`}>
                  {completeness.pct}% completa
                </span>
              </div>
              <div className="flex flex-wrap gap-2 text-[11px]">
                {onOpenConsignmentsForClient && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenConsignmentsForClient(client);
                    }}
                    className="flex-1 px-2.5 py-1.5 bg-[#111114] border border-zinc-700 hover:border-amber-400 text-zinc-200 rounded-lg font-medium"
                  >
                    + Consignado
                  </button>
                )}
                {onOpenAppointmentsForClient && (
                  <button
                    type="button"
                    onClick={() => onOpenAppointmentsForClient(client)}
                    className="flex-1 px-2.5 py-1.5 bg-[#111114] border border-zinc-700 hover:border-amber-400 text-zinc-200 rounded-lg font-medium"
                  >
                    Ver Agenda VIP
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Complete Personal Profile Data Strip */}
          <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-zinc-500 block">CPF / CNPJ</span>
              <span className="font-mono text-white font-semibold mt-0.5 block">
                {canViewSensitiveClientPii
                  ? client.cpfCnpj || 'Não cadastrado'
                  : maskSensitiveDocument(client.cpfCnpj, false)}
              </span>
            </div>
            <div>
              <span className="text-zinc-500 block">E-mail &amp; Nascimento</span>
              <span className="text-white font-medium mt-0.5 block truncate">
                {canViewSensitiveClientPii ? client.email || 'Sem e-mail' : 'Protegido'}{' '}
                {birthdayInfo.shortDate ? `· ${birthdayInfo.shortDate}` : ''}
              </span>
            </div>
            <div>
              <span className="text-zinc-500 block">Endereço &amp; Estilo</span>
              <span className="text-white font-medium mt-0.5 block truncate">
                {client.address || 'Sem endereço'} · {client.preferredStyle || 'Estilo livre'}
              </span>
            </div>
            <div>
              <span className="text-zinc-500 block">Resumo Atelier &amp; Caimento</span>
              <span className="text-amber-300 font-medium mt-0.5 block truncate">
                {latestMeasurement
                  ? buildMeasurementSummaryString({
                      ...latestMeasurement,
                      fitPreference,
                    })
                  : client.measurements || FIT_PREFERENCE_LABELS[fitPreference]}
              </span>
            </div>
          </div>

          {/* Unified Dossier Navigation Tabs */}
          <div className="flex flex-wrap gap-1.5 p-1 bg-[#18181B] border border-zinc-800 rounded-lg">
            {(
              [
                { id: 'tudo', label: `Visão 360° (${timeline360.length})` },
                {
                  id: 'compras_consignado',
                  label: `Compras, Trocas & Consignado (${clientPurchases.length + clientReturns.length + clientConsignments.length})`,
                },
                {
                  id: 'comercial',
                  label: `Orçamentos, Looks & Termos (${clientQuotes.length + clientLookbooks.length + clientLegalTerms.length + clientReservations.length})`,
                },
                { id: 'medidas', label: `Medidas & Atelier (${localHistory.length})` },
                { id: 'fidelidade', label: `Fidelidade, Crédito & LGPD` },
                { id: 'crediario', label: `Parcelas (${clientInstallments.length})` },
                { id: 'atendimentos', label: `Agenda & Fichas (${clientAppointments.length + clientRecords.length})` },
                { id: 'whatsapp', label: `Mensagens (${clientWhatsapp.length})` },
              ] as { id: DossierTab; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSection(t.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  section === t.id
                    ? 'bg-red-600 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Chronological 360° Unified Timeline (in 'tudo') */}
          {section === 'tudo' && (
            <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  Linha do Tempo Unificada da Cliente ({timeline360.length} eventos)
                </h3>
                <span className="text-[11px] text-zinc-500">
                  PDV · Trocas · Consignados · Orçamentos · Looks · Termos · Medidas
                </span>
              </div>
              {timeline360.length === 0 ? (
                <p className="text-xs text-zinc-500 py-3">
                  Nenhum evento histórico registrado para esta cliente ainda.
                </p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {timeline360.slice(0, 15).map((ev) => (
                    <div
                      key={ev.id}
                      className="bg-[#111114] border border-zinc-800 rounded-lg px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] text-zinc-400">{formatDateBR(ev.date)}</span>
                          <span className="text-zinc-600">·</span>
                          <span
                            className={`font-bold text-[11px] uppercase ${
                              ev.tone === 'emerald'
                                ? 'text-emerald-400'
                                : ev.tone === 'red'
                                  ? 'text-red-400'
                                  : ev.tone === 'amber'
                                    ? 'text-amber-300'
                                    : 'text-zinc-300'
                            }`}
                          >
                            {ev.kind}
                          </span>
                          <span className="text-zinc-600">·</span>
                          <span className="font-semibold text-white">{ev.title}</span>
                        </div>
                        <p className="text-zinc-400 line-clamp-2">{ev.detail}</p>
                      </div>
                      <div className="text-right shrink-0">
                        {typeof ev.amount === 'number' && (
                          <div className="font-mono tabular-nums font-bold text-white">
                            {formatCurrencyBRL(ev.amount)}
                          </div>
                        )}
                        <div className="text-[10px] text-zinc-500">{ev.actor}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Section: Compras PDV, Trocas & Consignado Ativo */}
          {(section === 'tudo' || section === 'compras_consignado') && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                      <ShoppingBag className="w-3.5 h-3.5" />
                      Compras PDV &amp; Diretas ({clientPurchases.length})
                    </h3>
                    <span className="font-mono tabular-nums text-xs font-semibold text-emerald-400">
                      {formatCurrencyBRL(clientPurchases.reduce((s, p) => s + p.amount, 0))}
                    </span>
                  </div>
                  {clientPurchases.length === 0 ? (
                    <p className="text-xs text-zinc-500">
                      Nenhuma compra registrada para esta cliente ainda.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                      {clientPurchases.slice(0, 10).map((p) => (
                        <div
                          key={p.id}
                          className="bg-[#111114] border border-zinc-800 rounded-lg p-3 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-white truncate">{p.origin}</span>
                            <span className="font-mono tabular-nums font-bold text-amber-400 shrink-0">
                              {formatCurrencyBRL(p.amount)}
                            </span>
                          </div>
                          <p className="text-zinc-300 line-clamp-2">{p.description}</p>
                          <div className="flex items-center justify-between text-[11px] text-zinc-500">
                            <span>
                              {formatDateBR(p.date)} · {p.sellerName}
                            </span>
                            <span
                              className={
                                p.statusLabel === 'Quitada' ||
                                p.statusLabel === 'Pago' ||
                                p.statusLabel === 'Concluída'
                                  ? 'text-emerald-400 font-semibold'
                                  : 'text-amber-300 font-semibold'
                              }
                            >
                              {p.statusLabel}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                      <PackageCheck className="w-3.5 h-3.5" />
                      Consignados &amp; Retiradas ({clientConsignments.length})
                    </h3>
                    <span className="font-mono tabular-nums text-xs text-zinc-400">
                      {
                        clientConsignments.filter(
                          (c) =>
                            c.status === 'em_aberto' ||
                            c.status === 'atrasado' ||
                            c.status === 'devolvido_parcial'
                        ).length
                      }{' '}
                      ativo(s)
                    </span>
                  </div>
                  {clientConsignments.length === 0 ? (
                    <p className="text-xs text-zinc-500">
                      Nenhuma retirada em consignado registrada para esta cliente.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                      {clientConsignments.map((con) => {
                        const remainingPieces = Math.max(
                          0,
                          con.totalItemsCount - con.returnedItemsCount - con.convertedItemsCount
                        );
                        const isOverdue =
                          (con.status === 'em_aberto' ||
                            con.status === 'devolvido_parcial' ||
                            con.status === 'atrasado') &&
                          con.returnDueDate < todayISO();
                        return (
                          <div
                            key={con.id}
                            className="bg-[#111114] border border-zinc-800 rounded-lg p-3 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-bold text-white">
                                {con.consignmentCode}
                              </span>
                              <span
                                className={`font-semibold text-[11px] ${
                                  isOverdue || con.status === 'atrasado'
                                    ? 'text-red-400'
                                    : con.status === 'convertido_venda' ||
                                        con.status === 'devolvido_total'
                                      ? 'text-emerald-400'
                                      : 'text-amber-300'
                                }`}
                              >
                                {isOverdue ? 'Retorno Atrasado' : con.status.replace('_', ' ')}
                              </span>
                            </div>
                            <p className="text-zinc-300 line-clamp-2">{con.itemsSummary}</p>
                            <div className="flex items-center justify-between text-[11px] text-zinc-500">
                              <span>
                                Retirada {formatDateBR(con.withdrawnDate)} · Prazo{' '}
                                {formatDateBR(con.returnDueDate)}
                              </span>
                              <span className="font-mono text-zinc-200">
                                {remainingPieces}/{con.totalItemsCount} pçs ·{' '}
                                {formatCurrencyBRL(con.totalValue)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Returns / Exchanges if present */}
              {clientReturns.length > 0 && (
                <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-4 space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5" />
                    Histórico de Trocas &amp; Devoluções ({clientReturns.length})
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {clientReturns.map((ret) => (
                      <div key={ret.id} className="bg-[#111114] border border-zinc-800 rounded-lg p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-white">
                            {ret.returnCode} · {ret.type.toUpperCase()} ({ret.originalSaleCode})
                          </span>
                          <span className="font-mono font-bold text-amber-300">
                            {formatCurrencyBRL(ret.totalReturnedBRL)}
                          </span>
                        </div>
                        <p className="text-zinc-300">
                          {ret.returnedItems.map((i) => `${i.quantity}x ${i.productName} (${i.condition})`).join(', ')}
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          Resolução: {ret.resolution.replace('_', ' ')} · Motivo: {ret.reason}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Section: Orçamentos, Lookbook, Reservas & Termos Jurídicos */}
          {(section === 'tudo' || section === 'comercial') && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Orçamentos & Reservas */}
              <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" />
                  Orçamentos, Malinha &amp; Reservas ({clientQuotes.length + clientReservations.length})
                </h3>
                {clientQuotes.length === 0 && clientReservations.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    Nenhum orçamento ou reserva de peça registrado para esta cliente.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {clientQuotes.map((q) => (
                      <div key={q.id} className="bg-[#111114] border border-zinc-800 rounded-lg p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-white">
                            {q.quoteCode} · {q.isCondicional ? 'Malinha' : 'Orçamento'}
                          </span>
                          <span className="font-mono font-bold text-amber-300">
                            {formatCurrencyBRL(q.totalAmount)}
                          </span>
                        </div>
                        <p className="text-zinc-300 line-clamp-2">{q.itemsSummary}</p>
                        <div className="flex justify-between text-[11px] text-zinc-500">
                          <span>{formatDateBR(q.createdDate)} · {q.sellerName}</span>
                          <span className="uppercase font-semibold text-zinc-300">{q.status}</span>
                        </div>
                      </div>
                    ))}
                    {clientReservations.map((r) => (
                      <div key={r.id} className="bg-[#111114] border border-amber-500/30 rounded-lg p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-amber-300">
                            Reserva {r.quantity}x {r.productName}
                          </span>
                          <span className="uppercase text-[11px] font-semibold text-zinc-300">{r.status}</span>
                        </div>
                        <p className="text-[11px] text-zinc-400">
                          SKU {r.sku} · Consultora {r.sellerName} · Expira em {formatDateBR(r.expiresAt.slice(0, 10))}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Lookbook VIP & Termos Jurídicos Assinados */}
              <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                  <FileSignature className="w-3.5 h-3.5" />
                  Lookbook VIP &amp; Termos Assinados ({clientLookbooks.length + clientLegalTerms.length})
                </h3>
                {clientLookbooks.length === 0 && clientLegalTerms.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    Nenhum look curado ou termo jurídico assinado vinculado ainda.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {clientLookbooks.map((lb) => (
                      <div key={lb.id} className="bg-[#111114] border border-zinc-800 rounded-lg p-3 text-xs flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">
                            Look: {lb.title} ({lb.size})
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            {lb.collectionName} · {lb.stage.replace('_', ' ')} · {formatDateBR(lb.date)}
                          </div>
                        </div>
                        <span className="font-mono font-bold text-amber-400 shrink-0">
                          {formatCurrencyBRL(lb.estimatedValue)}
                        </span>
                      </div>
                    ))}
                    {clientLegalTerms.map((lt) => (
                      <div key={lt.id} className="bg-[#111114] border border-zinc-800 rounded-lg p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white truncate">{lt.title}</span>
                          <span className={`text-[11px] font-semibold ${lt.signedByClient ? 'text-emerald-400' : 'text-amber-300'}`}>
                            {lt.signedByClient ? 'Assinado' : 'Pendente'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-zinc-500 font-mono">
                          <span>{formatDateBR(lt.signedDate)} · Testemunha: {lt.witnessSellerName}</span>
                          <span>#{lt.integrityHash.slice(0, 10)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Section: Fidelidade, Crédito em Loja, Wishlist & LGPD */}
          {(section === 'tudo' || section === 'fidelidade') && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-[#18181B] border border-amber-500/35 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                    Crédito em Loja, Pontos &amp; Gift Cards
                  </h3>
                  <span className="font-mono tabular-nums text-sm font-bold text-emerald-400">
                    {formatCurrencyBRL(Math.max(0, computedStoreCreditBalance))}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="bg-[#111114] border border-zinc-800 rounded-lg p-2.5">
                    <span className="text-zinc-500 block">Pontos Fidelidade</span>
                    <span className="font-mono font-bold text-amber-300 tabular-nums">{loyaltyPoints} pts</span>
                  </div>
                  <div className="bg-[#111114] border border-zinc-800 rounded-lg p-2.5">
                    <span className="text-zinc-500 block">Crédito Troca/Loja</span>
                    <span className="font-mono font-bold text-emerald-400 tabular-nums">
                      {formatCurrencyBRL(Math.max(0, computedStoreCreditBalance))}
                    </span>
                  </div>
                  <div className="bg-[#111114] border border-zinc-800 rounded-lg p-2.5">
                    <span className="text-zinc-500 block">Vale-Presentes</span>
                    <span className="font-mono font-bold text-white tabular-nums">{activeClientGiftCards.length} ativo(s)</span>
                  </div>
                </div>
                {onAddStoreCredit && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const amt = Number(creditInput.replace(',', '.')) || 0;
                      if (amt <= 0) return;
                      await onAddStoreCredit({
                        clientId: client.id,
                        clientName: client.name,
                        type: 'credito',
                        amountBRL: amt,
                        originRef: 'Manual Dossiê',
                        notes: creditNotes.trim() || 'Crédito concedido no perfil da cliente',
                      });
                      setCreditInput('');
                      setCreditNotes('');
                    }}
                    className="flex flex-wrap gap-2 text-xs"
                  >
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      value={creditInput}
                      onChange={(e) => setCreditInput(e.target.value)}
                      placeholder="Valor R$"
                      className="w-24 px-2.5 py-1.5 bg-[#111114] border border-zinc-700 rounded-lg text-white font-mono"
                    />
                    <input
                      type="text"
                      value={creditNotes}
                      onChange={(e) => setCreditNotes(e.target.value)}
                      placeholder="Motivo (bônus, troca, vale)"
                      className="flex-1 min-w-[140px] px-2.5 py-1.5 bg-[#111114] border border-zinc-700 rounded-lg text-white"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-black font-semibold rounded-lg whitespace-nowrap"
                    >
                      + Creditar
                    </button>
                  </form>
                )}
                {clientStoreCredits.length > 0 && (
                  <div className="space-y-1.5 max-h-32 overflow-y-auto text-xs">
                    {clientStoreCredits.slice(0, 5).map((sc) => (
                      <div key={sc.id} className="flex items-center justify-between bg-[#111114] border border-zinc-800 rounded px-2.5 py-1.5">
                        <span className="text-zinc-300 truncate">{sc.notes || sc.originRef}</span>
                        <span className={`font-mono font-semibold shrink-0 ml-2 ${sc.type === 'credito' ? 'text-emerald-400' : 'text-red-400'}`}>
                          {sc.type === 'credito' ? '+' : '-'}{formatCurrencyBRL(sc.amountBRL)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                  <Heart className="w-3.5 h-3.5 text-red-400" />
                  Lista de Desejos (Wishlist) &amp; LGPD
                </h3>
                {onCreateWishlistItem && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!wishDesc.trim()) return;
                      await onCreateWishlistItem({
                        clientId: client.id,
                        clientName: client.name,
                        clientWhatsapp: client.whatsapp,
                        desiredBrand: wishBrand.trim(),
                        desiredDescription: wishDesc.trim(),
                        desiredSize: wishSize.trim() || 'M',
                        desiredColor: wishColor.trim(),
                      });
                      setWishBrand('');
                      setWishDesc('');
                      setWishColor('');
                    }}
                    className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs"
                  >
                    <input
                      type="text"
                      value={wishDesc}
                      onChange={(e) => setWishDesc(e.target.value)}
                      placeholder="Peça desejada *"
                      className="col-span-2 px-2.5 py-1.5 bg-[#111114] border border-zinc-700 rounded-lg text-white"
                    />
                    <input
                      type="text"
                      value={wishBrand}
                      onChange={(e) => setWishBrand(e.target.value)}
                      placeholder="Marca"
                      className="px-2.5 py-1.5 bg-[#111114] border border-zinc-700 rounded-lg text-white"
                    />
                    <div className="flex gap-1">
                      <input
                        type="text"
                        value={wishSize}
                        onChange={(e) => setWishSize(e.target.value)}
                        placeholder="Tam"
                        className="w-12 px-2 py-1.5 bg-[#111114] border border-zinc-700 rounded-lg text-white"
                      />
                      <button
                        type="submit"
                        className="flex-1 px-2 py-1.5 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg whitespace-nowrap"
                      >
                        Salvar
                      </button>
                    </div>
                  </form>
                )}
                {clientWishlist.length > 0 && (
                  <div className="space-y-1 max-h-24 overflow-y-auto text-xs">
                    {clientWishlist.map((w) => (
                      <div key={w.id} className="flex items-center justify-between bg-[#111114] border border-zinc-800 rounded px-2.5 py-1">
                        <span className="text-zinc-200 truncate">
                          {w.desiredDescription} ({w.desiredBrand || 'Geral'} · Tam {w.desiredSize})
                        </span>
                        <span className={`text-[10px] font-semibold ${w.notifiedOnRestock ? 'text-emerald-400' : 'text-amber-300'}`}>
                          {w.notifiedOnRestock ? 'Avisada' : 'Aguardando'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-2 border-t border-zinc-800 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={lgpdWa}
                        onChange={(e) => setLgpdWa(e.target.checked)}
                        className="accent-red-600"
                      />
                      Opt-in WhatsApp
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={lgpdEmail}
                        onChange={(e) => setLgpdEmail(e.target.checked)}
                        className="accent-red-600"
                      />
                      Opt-in E-mail
                    </label>
                    <input
                      type="date"
                      value={lgpdRetention}
                      onChange={(e) => setLgpdRetention(e.target.value)}
                      title="Prazo de retenção LGPD"
                      className="px-2 py-1 bg-[#111114] border border-zinc-700 rounded text-white font-mono text-[11px]"
                    />
                  </div>
                  {onUpdateClientLgpd && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={lgpdSaving}
                        onClick={async () => {
                          setLgpdSaving(true);
                          try {
                            await onUpdateClientLgpd(client, {
                              lgpdOptInWhatsapp: lgpdWa,
                              lgpdOptInEmail: lgpdEmail,
                              lgpdConsentDate: todayISO(),
                              lgpdRetentionUntil: lgpdRetention || undefined,
                            });
                            setPdfMsg('Preferências LGPD salvas.');
                          } finally {
                            setLgpdSaving(false);
                          }
                        }}
                        className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg"
                      >
                        Salvar Consentimento
                      </button>
                      {canViewSensitiveClientPii && (!confirmAnon ? (
                        <button
                          type="button"
                          onClick={() => setConfirmAnon(true)}
                          className="px-2.5 py-1 text-red-400 border border-red-800/60 hover:bg-red-950/30 rounded-lg"
                        >
                          Anonimizar LGPD
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={lgpdSaving}
                          onClick={async () => {
                            setLgpdSaving(true);
                            try {
                              await onUpdateClientLgpd(client, {
                                lgpdOptInWhatsapp: false,
                                lgpdOptInEmail: false,
                                anonymize: true,
                              });
                              setConfirmAnon(false);
                              onClose();
                            } finally {
                              setLgpdSaving(false);
                            }
                          }}
                          className="px-2.5 py-1 bg-red-600 text-white font-semibold rounded-lg"
                        >
                          Confirmar Anonimização
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Section: Body Measurements History & Atelier Silhouette Diagram */}
          {(section === 'tudo' || section === 'medidas') && (
            <div className="bg-[#18181B] border border-amber-500/35 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                    <Ruler className="w-3.5 h-3.5" />
                    Atelier de Medidas Corporais &amp; Caimento
                  </h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Silhueta personalizada com evolução de medidas, manequim ideal e preferências de modelagem.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddMeasureForm((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {showAddMeasureForm ? 'Fechar Formulário' : 'Registrar Nova Medida'}
                </button>
              </div>

              {measureFeedback && (
                <div className="p-2.5 bg-emerald-950/50 border border-emerald-700/50 rounded-lg text-xs text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>{measureFeedback}</span>
                </div>
              )}

              {/* Atelier Silhouette SVG + Fit Preference Controls */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                {/* Playful Custom SVG Dressmaker Mannequin Silhouette */}
                <div className="lg:col-span-4 bg-[#111114] border border-zinc-800 rounded-xl p-3 flex items-center gap-3">
                  <svg viewBox="0 0 110 170" className="w-24 h-36 shrink-0" aria-label="Silhueta de Medidas Atelier">
                    {/* Dressmaker Stand */}
                    <line x1="55" y1="138" x2="55" y2="162" stroke="#52525b" strokeWidth="2.5" />
                    <line x1="36" y1="162" x2="74" y2="162" stroke="#fbbf24" strokeWidth="2.5" strokeLinecap="round" />
                    {/* Mannequin Form */}
                    <path
                      d="M46 18 L64 18 L62 28 L80 38 L75 68 L67 86 L79 112 L72 138 L38 138 L31 112 L43 86 L35 68 L30 38 L48 28 Z"
                      fill="#18181b"
                      stroke="#fbbf24"
                      strokeWidth="1.6"
                    />
                    {/* Measurement Guide Lines */}
                    <line x1="25" y1="37" x2="85" y2="37" stroke="#f59e0b" strokeDasharray="3 2" strokeWidth="1" />
                    <line x1="28" y1="60" x2="82" y2="60" stroke="#dc2626" strokeDasharray="3 2" strokeWidth="1.3" />
                    <line x1="35" y1="86" x2="75" y2="86" stroke="#10b981" strokeDasharray="3 2" strokeWidth="1.3" />
                    <line x1="24" y1="112" x2="86" y2="112" stroke="#a1a1aa" strokeDasharray="3 2" strokeWidth="1.3" />
                    <circle cx="55" cy="14" r="5" fill="#fbbf24" />
                  </svg>
                  <div className="flex-1 min-w-0 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-amber-300">Ombro</span>
                      <span className="font-mono font-bold text-white tabular-nums">
                        {latestMeasurement?.shoulderCm ? `${latestMeasurement.shoulderCm} cm` : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-red-400">Busto</span>
                      <span className="font-mono font-bold text-white tabular-nums">
                        {latestMeasurement?.bustCm ? `${latestMeasurement.bustCm} cm` : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-emerald-400">Cintura</span>
                      <span className="font-mono font-bold text-white tabular-nums">
                        {latestMeasurement?.waistCm ? `${latestMeasurement.waistCm} cm` : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-300">Quadril</span>
                      <span className="font-mono font-bold text-white tabular-nums">
                        {latestMeasurement?.hipCm ? `${latestMeasurement.hipCm} cm` : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between pt-1 border-t border-zinc-800 text-[11px]">
                      <span className="text-zinc-400">Alt / Barra / Calç.</span>
                      <span className="font-mono text-zinc-200 tabular-nums">
                        {latestMeasurement?.heightCm || '—'} · {latestMeasurement?.lengthCm || '—'} · {latestMeasurement?.shoeSize || '—'}
                      </span>
                    </div>
                    {previousMeasurement && latestMeasurement && (
                      <div className="text-[10px] text-amber-300 font-mono">
                        Δ Cintura: {Number((latestMeasurement.waistCm - previousMeasurement.waistCm).toFixed(1))} cm
                      </div>
                    )}
                  </div>
                </div>

                {/* Fit Preference & Size Profile Selector */}
                <div className="lg:col-span-8 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div>
                      <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                        Manequim Habitual
                      </label>
                      <input
                        type="text"
                        value={preferredSizeDraft}
                        onChange={(e) => setPreferredSizeDraft(e.target.value)}
                        placeholder="Ex: M / 38"
                        className="w-full px-3 py-2 text-xs bg-[#111114] border border-zinc-700 rounded-lg text-white font-semibold"
                      />
                    </div>
                    <div className="sm:col-span-2 text-[11px] text-zinc-400">
                      Clique em uma modelagem abaixo para salvar imediatamente a preferência de caimento desta cliente.
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {FIT_PREFERENCE_OPTIONS.map((opt) => {
                      const selected = fitPreference === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={savingMeasure}
                          onClick={() => void handleFitPreferenceChange(opt.id)}
                          className={`p-2.5 rounded-lg border text-left transition-colors ${
                            selected
                              ? 'bg-red-600/20 border-amber-400 text-white'
                              : 'bg-[#111114] border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                          }`}
                        >
                          <div className="text-xs font-semibold truncate">{opt.label}</div>
                          <div className="text-[10px] text-zinc-400 line-clamp-2 mt-0.5 leading-tight">
                            {opt.hint}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Add Measurement Snapshot Form */}
              {showAddMeasureForm && (
                <form
                  onSubmit={(e) => void handleAddMeasurement(e)}
                  className="bg-[#111114] border border-zinc-800 rounded-xl p-4 space-y-3"
                >
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label className="text-zinc-400 block mb-1">Data da Aferição</label>
                      <input
                        type="date"
                        required
                        value={mDate}
                        onChange={(e) => setMDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#18181B] border border-zinc-700 rounded-lg text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-zinc-400 block mb-1">Busto (cm)</label>
                      <input
                        type="number"
                        min={0}
                        max={250}
                        step="0.5"
                        value={mBust}
                        onChange={(e) => setMBust(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#18181B] border border-zinc-700 rounded-lg text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-zinc-400 block mb-1">Cintura (cm)</label>
                      <input
                        type="number"
                        min={0}
                        max={250}
                        step="0.5"
                        value={mWaist}
                        onChange={(e) => setMWaist(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#18181B] border border-zinc-700 rounded-lg text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-zinc-400 block mb-1">Quadril (cm)</label>
                      <input
                        type="number"
                        min={0}
                        max={250}
                        step="0.5"
                        value={mHip}
                        onChange={(e) => setMHip(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#18181B] border border-zinc-700 rounded-lg text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-zinc-400 block mb-1">Altura (cm)</label>
                      <input
                        type="number"
                        min={0}
                        max={250}
                        value={mHeight}
                        onChange={(e) => setMHeight(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#18181B] border border-zinc-700 rounded-lg text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-zinc-400 block mb-1">Ombro (cm)</label>
                      <input
                        type="number"
                        min={0}
                        max={150}
                        step="0.5"
                        value={mShoulder}
                        onChange={(e) => setMShoulder(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#18181B] border border-zinc-700 rounded-lg text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-zinc-400 block mb-1">Entreperna / Barra (cm)</label>
                      <input
                        type="number"
                        min={0}
                        max={250}
                        step="0.5"
                        value={mLength}
                        onChange={(e) => setMLength(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#18181B] border border-zinc-700 rounded-lg text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-zinc-400 block mb-1">Calçado / Consultora</label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={mShoe}
                          onChange={(e) => setMShoe(e.target.value)}
                          placeholder="37"
                          className="w-14 px-2 py-1.5 bg-[#18181B] border border-zinc-700 rounded-lg text-white font-mono"
                        />
                        <input
                          type="text"
                          value={mSeller}
                          onChange={(e) => setMSeller(e.target.value)}
                          placeholder="Consultora"
                          className="flex-1 min-w-0 px-2 py-1.5 bg-[#18181B] border border-zinc-700 rounded-lg text-white"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={mNotes}
                      onChange={(e) => setMNotes(e.target.value)}
                      placeholder="Observações de ajuste (ex: barra calça alfaiataria -2cm, blazer cintura marcada)"
                      className="flex-1 px-3 py-2 text-xs bg-[#18181B] border border-zinc-700 rounded-lg text-white"
                    />
                    <button
                      type="submit"
                      disabled={savingMeasure}
                      className="px-4 py-2 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg shrink-0"
                    >
                      {savingMeasure ? 'Salvando...' : 'Salvar Aferição'}
                    </button>
                  </div>
                </form>
              )}

              {/* Measurements Timeline Table */}
              {localHistory.length === 0 ? (
                <div className="bg-[#111114] border border-zinc-800 rounded-lg p-4 text-xs text-zinc-400 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span>
                    {client.measurements
                      ? `Medida cadastrada: "${client.measurements}". Registre a primeira aferição detalhada para alimentar a silhueta.`
                      : 'Nenhuma aferição corporal detalhada registrada ainda para esta cliente.'}
                  </span>
                </div>
              ) : (
                <div className="overflow-x-auto border border-zinc-800 rounded-lg bg-[#111114]">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-[#141418] text-zinc-400 border-b border-zinc-800">
                        <th className="text-left px-3 py-2">Data</th>
                        <th className="text-right px-2.5 py-2">Busto</th>
                        <th className="text-right px-2.5 py-2">Cintura</th>
                        <th className="text-right px-2.5 py-2">Quadril</th>
                        <th className="text-right px-2.5 py-2">Ombro/Alt</th>
                        <th className="text-left px-3 py-2">Caimento</th>
                        <th className="text-left px-3 py-2">Observações / Consultora</th>
                        <th className="text-right px-2.5 py-2">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {localHistory.map((m, idx) => {
                        const prev = localHistory[idx + 1];
                        const waistDiff = prev ? Number((m.waistCm - prev.waistCm).toFixed(1)) : 0;
                        return (
                          <tr key={m.id} className="hover:bg-zinc-900/50">
                            <td className="px-3 py-2 font-mono text-zinc-300 whitespace-nowrap">
                              {formatDateBR(m.date)}
                            </td>
                            <td className="px-2.5 py-2 font-mono text-right text-white">
                              {m.bustCm > 0 ? `${m.bustCm}cm` : '—'}
                            </td>
                            <td className="px-2.5 py-2 font-mono text-right text-white">
                              {m.waistCm > 0 ? `${m.waistCm}cm` : '—'}
                              {prev && waistDiff !== 0 && (
                                <span
                                  className={`ml-1 text-[10px] ${
                                    waistDiff < 0 ? 'text-emerald-400' : 'text-amber-400'
                                  }`}
                                >
                                  ({waistDiff > 0 ? `+${waistDiff}` : waistDiff})
                                </span>
                              )}
                            </td>
                            <td className="px-2.5 py-2 font-mono text-right text-white">
                              {m.hipCm > 0 ? `${m.hipCm}cm` : '—'}
                            </td>
                            <td className="px-2.5 py-2 font-mono text-right text-zinc-400">
                              {m.shoulderCm > 0 ? `${m.shoulderCm}` : '—'} / {m.heightCm > 0 ? `${m.heightCm}cm` : '—'}
                            </td>
                            <td className="px-3 py-2">
                              <span className="text-amber-300 font-medium">
                                {FIT_PREFERENCE_LABELS[m.fitPreference] || 'Clássico'}
                              </span>
                              {m.shoeSize && (
                                <span className="block text-[10px] text-zinc-500">
                                  Calçado {m.shoeSize}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-zinc-300">
                              <div>{m.notes || 'Sem observações de ajuste'}</div>
                              <div className="text-[10px] text-zinc-500">{m.recordedBy}</div>
                            </td>
                            <td className="px-2.5 py-2 text-right">
                              <button
                                type="button"
                                onClick={() => void handleDeleteMeasurement(m.id)}
                                className="p-1 text-zinc-500 hover:text-red-400"
                                title="Remover aferição"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Section: Crediário */}
          {(section === 'tudo' || section === 'crediario') && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" />
                Parcelas &amp; Notas Promissórias
              </h3>
              {clientInstallments.length === 0 ? (
                <p className="text-xs text-zinc-500 bg-[#18181B] border border-zinc-800 rounded-lg p-4">
                  Nenhuma parcela emitida para esta cliente ainda.
                </p>
              ) : (
                <div className="overflow-x-auto border border-zinc-800 rounded-xl">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-[#18181B] text-zinc-400 border-b border-zinc-800">
                        <th className="text-left px-3 py-2">Abertura</th>
                        <th className="text-left px-3 py-2">Parcela</th>
                        <th className="text-left px-3 py-2">Vencimento</th>
                        <th className="text-right px-3 py-2">Valor</th>
                        <th className="text-right px-3 py-2">Atualizado</th>
                        <th className="text-left px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {clientInstallments.map((inst) => (
                        <tr key={inst.id}>
                          <td className="px-3 py-2 font-mono text-zinc-400">
                            {formatDateBR(inst.openingDate)}
                          </td>
                          <td className="px-3 py-2 font-mono text-white">
                            {inst.installmentNumber}/{inst.totalInstallments}
                          </td>
                          <td className="px-3 py-2 font-mono text-zinc-300">
                            {formatDateBR(inst.dueDate)}
                          </td>
                          <td className="px-3 py-2 font-mono text-right text-zinc-300">
                            {formatCurrencyBRL(inst.amount)}
                          </td>
                          <td className="px-3 py-2 font-mono text-right font-semibold text-white">
                            {formatCurrencyBRL(inst.updatedAmountDue)}
                          </td>
                          <td className="px-3 py-2">
                            {inst.remainingAmount <= 0 ? (
                              <span className="text-emerald-400 font-semibold">Quitada</span>
                            ) : inst.daysOverdue >= 30 ? (
                              <span className="text-red-400 font-bold inline-flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3" />
                                Atraso {inst.daysOverdue}d
                              </span>
                            ) : inst.daysOverdue > 0 ? (
                              <span className="text-amber-400 font-semibold">
                                Atraso {inst.daysOverdue}d
                              </span>
                            ) : (
                              <span className="text-zinc-400">A vencer</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Section: Atendimentos VIP & Fichas de Consultoria */}
          {(section === 'tudo' || section === 'atendimentos') && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5" />
                  Agenda de Atendimentos ({clientAppointments.length})
                </h3>
                {clientAppointments.length === 0 ? (
                  <p className="text-xs text-zinc-500 bg-[#18181B] border border-zinc-800 rounded-lg p-4">
                    Nenhum atendimento agendado registrado.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {clientAppointments.map((apt) => (
                      <div
                        key={apt.id}
                        className="bg-[#18181B] border border-zinc-800 rounded-lg p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-white">{apt.serviceType}</span>
                          <span className="font-mono text-amber-400 uppercase text-[11px]">
                            {apt.status}
                          </span>
                        </div>
                        <p className="text-zinc-400">
                          {formatDateBR(apt.date)} às {apt.startTime} · {apt.roomLabel} ·{' '}
                          {apt.sellerName}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                  <ClipboardList className="w-3.5 h-3.5" />
                  Fichas de Consultoria de Estilo ({clientRecords.length})
                </h3>
                {clientRecords.length === 0 ? (
                  <p className="text-xs text-zinc-500 bg-[#18181B] border border-zinc-800 rounded-lg p-4">
                    Nenhuma ficha complementar registrada ainda.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {clientRecords.map((rec) => (
                      <div
                        key={rec.id}
                        className="bg-[#18181B] border border-zinc-800 rounded-lg p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-white">
                            {formatDateBR(rec.date)} · {rec.sellerName}
                          </span>
                          <span className="text-zinc-400 uppercase text-[11px]">
                            {rec.recordType}
                          </span>
                        </div>
                        <p className="text-zinc-300">{rec.summary}</p>
                        {rec.piecesOfInterest && (
                          <p className="text-amber-300/90">Peças: {rec.piecesOfInterest}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Section: WhatsApp & E-mail */}
          {(section === 'tudo' || section === 'whatsapp') && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5" />
                Histórico de Notificações (WhatsApp &amp; E-mail) ({clientWhatsapp.length})
              </h3>
              {clientWhatsapp.length === 0 ? (
                <p className="text-xs text-zinc-500 bg-[#18181B] border border-zinc-800 rounded-lg p-4">
                  Nenhuma notificação registrada para esta cliente ainda.
                </p>
              ) : (
                <div className="space-y-2">
                  {clientWhatsapp.slice(0, 8).map((w) => (
                    <div
                      key={w.id}
                      className="bg-[#18181B] border border-zinc-800 rounded-lg p-3 text-xs"
                    >
                      <div className="flex items-center justify-between text-zinc-400 mb-1">
                        <span className="font-semibold text-white">
                          {w.channel === 'email' ? 'E-MAIL' : 'WHATSAPP'} · {w.category}
                        </span>
                        <span className="font-mono">{formatDateBR(w.sentDate)}</span>
                      </div>
                      <p className="text-zinc-300">{w.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
