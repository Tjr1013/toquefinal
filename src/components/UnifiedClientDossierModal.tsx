import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Download,
  FileText,
  Mail,
  MessageCircle,
  PackageCheck,
  Plus,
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
  ClientMeasurementEntry,
  ClientRegistrationRecord,
  ClientScoreSummary,
  FinancialTransaction,
  FitPreference,
  InstallmentComputed,
  PromissoryNote,
  WhatsappDispatchLog,
} from '../types/finance';
import {
  buildWhatsappLink,
  formatCurrencyBRL,
  formatDateBR,
  formatPercent,
  formatWhatsappDisplay,
  todayISO,
} from '../lib/financeEngine';
import { SCORE_TIER_META } from '../lib/clientScoreEngine';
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
  whatsappLogs?: WhatsappDispatchLog[];
  sellersList?: string[];
  onClose: () => void;
  onOpenNewNoteForClient?: (client: BoutiqueClient) => void;
  onSaveMeasurements?: (
    client: BoutiqueClient,
    input: {
      fitPreference: FitPreference;
      measurementHistory: ClientMeasurementEntry[];
      measurements: string;
      preferredSize: string;
    }
  ) => Promise<void>;
}

type DossierTab =
  | 'tudo'
  | 'compras_consignado'
  | 'medidas'
  | 'crediario'
  | 'atendimentos'
  | 'fichas'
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
  whatsappLogs = [],
  sellersList = ['Amanda Ribeiro', 'Beatriz Nogueira'],
  onClose,
  onOpenNewNoteForClient,
  onSaveMeasurements,
}) => {
  const [section, setSection] = useState<DossierTab>('tudo');
  const [pdfMsg, setPdfMsg] = useState<string | null>(null);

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

  const clientPurchases = useMemo(() => {
    const notePurchases = clientNotes
      .filter((n) => n.status !== 'cancelada')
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
      .filter(
        (t) =>
          t.type === 'receita' &&
          !t.installmentId &&
          t.counterparty.trim().toLowerCase() === clientNameKey
      )
      .map((t) => ({
        id: `tx-${t.id}`,
        date: t.paidDate || t.dueDate,
        origin: t.category || 'Venda Direta',
        description: t.description,
        sellerName: t.sellerName || 'Consultora Boutique',
        amount: t.amount,
        statusLabel: t.status === 'pago' ? 'Pago' : 'Pendente',
      }));
    return [...notePurchases, ...directPurchases].sort((a, b) => b.date.localeCompare(a.date));
  }, [clientNotes, transactions, clientNameKey]);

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

  const latestMeasurement = localHistory[0] || null;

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

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-[#111114] border border-amber-500/40 rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl my-auto">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-red-600/20 border border-red-500/40 flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5 text-red-400" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-white truncate">
                Dossiê 360° — {client.name}
              </h2>
              <p className="text-xs text-zinc-400">
                Ficha {client.recordCode || 'S/N'} · {preferredSizeDraft || 'Manequim N/D'} ·{' '}
                {FIT_PREFERENCE_LABELS[fitPreference]} ·{' '}
                {formatWhatsappDisplay(client.whatsapp)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {client.whatsapp && (
              <a
                href={buildWhatsappLink(
                  client.whatsapp,
                  `Olá, ${client.name.split(' ')[0]}! Aqui é da ${businessName}. Tudo bem?`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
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
              Exportar Dossiê (.pdf)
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
                Nova Promissória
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
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {pdfMsg && (
            <div className="p-3 bg-emerald-950/50 border border-emerald-700/60 rounded-lg flex items-center gap-2 text-xs text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{pdfMsg}</span>
            </div>
          )}

          {/* Top Financial & Credit Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-3.5">
              <p className="text-[11px] text-zinc-400">Saldo em Aberto</p>
              <p className="font-mono tabular-nums text-lg font-bold text-white mt-0.5">
                {formatCurrencyBRL(summary.totalOpen)}
              </p>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                {clientNotes.length} nota(s) emitida(s)
              </p>
            </div>
            <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-3.5">
              <p className="text-[11px] text-zinc-400">Valor em Atraso</p>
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
            <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-3.5">
              <p className="text-[11px] text-zinc-400">Atendimentos &amp; Medidas</p>
              <p className="font-mono tabular-nums text-lg font-bold text-white mt-0.5">
                {clientAppointments.length} / {localHistory.length}
              </p>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                {clientRecords.length} fichas · {clientWhatsapp.length} WhatsApp
              </p>
            </div>
          </div>

          {/* Relationship Score 0-1000 Breakdown Card */}
          {clientScore && (() => {
            const meta = SCORE_TIER_META[clientScore.tier];
            return (
              <div className="bg-[#18181B] border border-amber-500/40 rounded-xl p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider font-bold text-amber-400">
                      Score de Relacionamento &amp; Crédito Toque Final
                    </p>
                    <p className="text-xs text-zinc-400 mt-0.5">{meta.limitNote}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${meta.badgeClass}`}>
                      {clientScore.tierLabel}
                    </span>
                    <span className={`font-mono text-2xl font-extrabold ${meta.textClass}`}>
                      {clientScore.score}
                      <span className="text-xs font-normal text-zinc-500">/1000</span>
                    </span>
                  </div>
                </div>
                <div className="h-2 bg-[#111114] rounded-full overflow-hidden border border-zinc-800">
                  <div
                    className={`h-full rounded-full ${meta.barClass}`}
                    style={{ width: `${Math.min(100, Math.round(clientScore.score / 10))}%` }}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <div className="bg-[#111114] border border-zinc-800 rounded-lg px-3 py-2">
                    <span className="text-zinc-500 block text-[11px]">Pontualidade</span>
                    <span className="font-mono font-bold text-white">{clientScore.punctualityPct}%</span>
                  </div>
                  <div className="bg-[#111114] border border-zinc-800 rounded-lg px-3 py-2">
                    <span className="text-zinc-500 block text-[11px]">Volume Acumulado</span>
                    <span className="font-mono font-bold text-emerald-400">
                      {formatCurrencyBRL(clientScore.lifetimePurchasedBRL)}
                    </span>
                  </div>
                  <div className="bg-[#111114] border border-zinc-800 rounded-lg px-3 py-2">
                    <span className="text-zinc-500 block text-[11px]">Limite Recomendado</span>
                    <span className="font-mono font-bold text-amber-400">
                      {clientScore.recommendedLimitBRL > 0
                        ? formatCurrencyBRL(clientScore.recommendedLimitBRL)
                        : 'À vista / Cartão'}
                    </span>
                  </div>
                </div>
                {clientScore.factors.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {clientScore.factors.map((f, idx) => (
                      <span
                        key={`${f.label}-${idx}`}
                        title={f.detail}
                        className={`px-2 py-1 rounded text-[11px] border ${
                          f.impact >= 0
                            ? 'bg-emerald-950/35 border-emerald-700/40 text-emerald-300'
                            : 'bg-red-950/40 border-red-700/50 text-red-300'
                        }`}
                      >
                        {f.label}: {f.impact >= 0 ? `+${f.impact}` : f.impact} pts
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Profile Quick Strip */}
          <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <span className="text-zinc-500 block">CPF / CNPJ</span>
              <span className="font-mono text-white font-semibold mt-0.5 block">
                {client.cpfCnpj || 'Não cadastrado'}
              </span>
            </div>
            <div>
              <span className="text-zinc-500 block">Resumo de Medidas &amp; Caimento</span>
              <span className="text-white font-medium mt-0.5 block">
                {latestMeasurement
                  ? buildMeasurementSummaryString({
                      ...latestMeasurement,
                      fitPreference,
                    })
                  : client.measurements || FIT_PREFERENCE_LABELS[fitPreference]}
              </span>
            </div>
            <div>
              <span className="text-zinc-500 block">Estilo &amp; Endereço</span>
              <span className="text-white font-medium mt-0.5 block">
                {[client.preferredStyle, client.address].filter(Boolean).join(' · ') || 'Não informados'}
              </span>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex flex-wrap gap-1.5 p-1 bg-[#18181B] border border-zinc-800 rounded-lg">
            {(
              [
                { id: 'tudo', label: 'Visão Completa' },
                {
                  id: 'compras_consignado',
                  label: `Compras & Consignado (${clientPurchases.length + clientConsignments.length})`,
                },
                { id: 'medidas', label: `Medidas & Caimento (${localHistory.length})` },
                { id: 'crediario', label: `Promissórias & Parcelas (${clientInstallments.length})` },
                { id: 'atendimentos', label: `Atendimentos VIP (${clientAppointments.length})` },
                { id: 'fichas', label: `Fichas & Consultoria (${clientRecords.length})` },
                { id: 'whatsapp', label: `Notificações (${clientWhatsapp.length})` },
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

          {/* Section: Últimas Compras & Consignado Ativo */}
          {(section === 'tudo' || section === 'compras_consignado') && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                    <ShoppingBag className="w-3.5 h-3.5" />
                    Últimas Compras ({clientPurchases.length})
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
                    {clientPurchases.slice(0, 8).map((p) => (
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
                              p.statusLabel === 'Quitada' || p.statusLabel === 'Pago'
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
          )}

          {/* Section: Body Measurements History & Fit Preferences (Directly in Client Profile) */}
          {(section === 'tudo' || section === 'medidas') && (
            <div className="bg-[#18181B] border border-amber-500/35 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                    <Ruler className="w-3.5 h-3.5" />
                    Histórico de Medidas Corporais &amp; Preferências de Caimento
                  </h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Acompanhe evolução de medidas, manequim ideal e preferências de modelagem para consultoria e malinha condicional.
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

              {/* Fit Preference & Size Profile Selector */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                <div className="md:col-span-3 space-y-1">
                  <label className="text-[11px] font-medium text-zinc-400 block">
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
                <div className="md:col-span-9 space-y-1">
                  <label className="text-[11px] font-medium text-zinc-400 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-amber-400" />
                    Preferência de Caimento no Corpo
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {FIT_PREFERENCE_OPTIONS.map((opt) => {
                      const selected = fitPreference === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={savingMeasure}
                          onClick={() => void handleFitPreferenceChange(opt.id)}
                          className={`p-2 rounded-lg border text-left transition-colors ${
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
                      ? `Medida cadastrada: "${client.measurements}". Registre a primeira aferição detalhada para acompanhar a evolução.`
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

          {/* Section: Atendimentos VIP */}
          {(section === 'tudo' || section === 'atendimentos') && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <CalendarClock className="w-3.5 h-3.5" />
                Agenda de Atendimentos &amp; Consultoria
              </h3>
              {clientAppointments.length === 0 ? (
                <p className="text-xs text-zinc-500 bg-[#18181B] border border-zinc-800 rounded-lg p-4">
                  Nenhum atendimento agendado registrado.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
          )}

          {/* Section: Fichas */}
          {(section === 'tudo' || section === 'fichas') && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <ClipboardList className="w-3.5 h-3.5" />
                Histórico de Fichas &amp; Consultoria de Estilo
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
          )}

          {/* Section: WhatsApp & E-mail */}
          {(section === 'tudo' || section === 'whatsapp') && clientWhatsapp.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5" />
                Histórico de Notificações (WhatsApp &amp; E-mail)
              </h3>
              <div className="space-y-2">
                {clientWhatsapp.slice(0, 6).map((w) => (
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

