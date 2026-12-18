import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Cake,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Download,
  LoaderCircle,
  Mail,
  MessageCircle,
  PackageCheck,
  Send,
  Settings2,
  Sparkles,
} from 'lucide-react';
import {
  AppointmentStatus,
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueConsignment,
  InstallmentComputed,
  NotificationAutomationConfig,
  NotificationChannel,
  WhatsappDispatchLog,
  WhatsappLogCategory,
} from '../types/finance';
import {
  addDaysISO,
  buildFittingReminderMessage,
  buildWhatsappLink,
  formatCurrencyBRL,
  formatDateBR,
  formatWhatsappDisplay,
  todayISO,
} from '../lib/financeEngine';
import {
  loadNotificationAutomationConfig,
  saveNotificationAutomationConfig,
} from '../lib/localBoutiqueStore';
import {
  BOUTIQUE_WHATSAPP_PRESETS,
  ParsedWhatsappBooking,
  parseInboundWhatsappMessage,
} from '../lib/whatsappParser';
import {
  BOUTIQUE_REMINDER_PRESETS,
  loadDispatchedEveReminderKeys,
  persistDispatchedEveReminderKeys,
  selectDueEveBoutiqueReminders,
} from '../lib/appointmentReminders';
import {
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
  triggerBoutiqueNotification,
} from '../lib/browserNotifications';
import { getActiveApiAuthToken } from '../lib/workspaceAuthClient';

interface WhatsappHubViewProps {
  clients: BoutiqueClient[];
  installments: InstallmentComputed[];
  appointments: BoutiqueAppointment[];
  consignments?: BoutiqueConsignment[];
  whatsappLogs: WhatsappDispatchLog[];
  alertMinDays: number;
  alertMaxDays: number;
  businessName: string;
  sellersList?: string[];
  onLogDispatch: (input: {
    clientName: string;
    clientWhatsapp: string;
    channel?: NotificationChannel;
    recipientEmail?: string;
    subject?: string;
    category: WhatsappLogCategory;
    message: string;
    relatedId?: string;
  }) => Promise<void>;
  onCreateAppointmentFromWhatsapp?: (input: {
    clientId?: string;
    clientName: string;
    clientWhatsapp: string;
    date: string;
    startTime: string;
    serviceType: string;
    sellerName: string;
    roomLabel: string;
    estimatedValue: number;
    status: AppointmentStatus;
    notes: string;
  }) => Promise<void>;
}

function renderTemplate(template: string, vars: Record<string, string>): string {
  let out = template;
  Object.entries(vars).forEach(([k, v]) => {
    out = out.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), v);
  });
  return out;
}

interface AiCommunicationDraft {
  subject: string;
  body: string;
  toneNotes: string;
  model?: string;
}

const COMMUNICATION_SCENARIOS = [
  { value: 'cobranca', label: 'Cobrança cordial' },
  { value: 'aviso_vencimento', label: 'Lembrete de vencimento' },
  { value: 'retorno_consignado', label: 'Retorno de consignado' },
  { value: 'lancamento_colecao', label: 'Lançamento de coleção' },
  { value: 'pos_venda', label: 'Pós-venda VIP' },
  { value: 'confirmacao_atendimento', label: 'Confirmação de atendimento' },
];

export function WhatsappHubView({
  clients,
  installments,
  appointments,
  consignments = [],
  whatsappLogs,
  alertMinDays,
  alertMaxDays,
  businessName,
  sellersList = ['Amanda Ribeiro', 'Camila Duarte', 'Fernanda Lima'],
  onLogDispatch,
  onCreateAppointmentFromWhatsapp,
}: WhatsappHubViewProps) {
  const [segment, setSegment] = useState<
    'cobranca' | 'aniversariantes' | 'consignado' | 'provador' | 'extrator' | 'campanha' | 'automacao' | 'historico'
  >('cobranca');
  const [birthdayCouponMsg, setBirthdayCouponMsg] = useState(
    'Preparamos um mimo especial de aniversário com 15% OFF na nova coleção para você escolher seu look perfeito!'
  );
  const [lastBatchNoticeAt, setLastBatchNoticeAt] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [autoConfig, setAutoConfig] = useState<NotificationAutomationConfig>(() =>
    loadNotificationAutomationConfig(businessName)
  );
  const [selectedPresetId, setSelectedPresetId] = useState<string>('lancamento_colecao');
  const [campaignMessage, setCampaignMessage] = useState(
    () => loadNotificationAutomationConfig(businessName).newsTemplate
  );
  const [newsSubject, setNewsSubject] = useState(
    () => loadNotificationAutomationConfig(businessName).newsSubject
  );
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [aiChannel, setAiChannel] = useState<NotificationChannel>('whatsapp');
  const [aiScenario, setAiScenario] = useState(COMMUNICATION_SCENARIOS[2].value);
  const [aiDetails, setAiDetails] = useState('');
  const [aiDraft, setAiDraft] = useState<AiCommunicationDraft | null>(null);
  const [aiDraftError, setAiDraftError] = useState<string | null>(null);
  const [generatingAiDraft, setGeneratingAiDraft] = useState(false);

  // Inbound WhatsApp message parser state
  const [inboundText, setInboundText] = useState(
    'Olá! Sou a Mariana Costa (11) 98877-6655, gostaria de reservar um atendimento sexta às 16h para ver vestido festa e blazer alfaiataria por volta de R$ 1.250,00.'
  );
  const [parsedDraft, setParsedDraft] = useState<ParsedWhatsappBooking>(() =>
    parseInboundWhatsappMessage(
      'Olá! Sou a Mariana Costa (11) 98877-6655, gostaria de reservar um atendimento sexta às 16h para ver vestido festa e blazer alfaiataria por volta de R$ 1.250,00.',
      {
        defaultSeller: sellersList[0] || 'Amanda Ribeiro',
        defaultRoom: 'Balcão Principal',
      }
    )
  );
  const [creatingBooking, setCreatingBooking] = useState(false);
  const [evePresetId, setEvePresetId] = useState(BOUTIQUE_REMINDER_PRESETS[0].id);
  const [dispatchedEveKeys, setDispatchedEveKeys] = useState<Set<string>>(() =>
    loadDispatchedEveReminderKeys(businessName)
  );
  const [notifPerm, setNotifPerm] = useState(() => getBrowserNotificationPermission());

  const clientEmailByName = useMemo(() => {
    const map = new Map<string, string>();
    clients.forEach((c) => {
      if (c.email.trim()) map.set(c.name.trim().toLowerCase(), c.email.trim());
    });
    return map;
  }, [clients]);

  const collectionQueue = useMemo(() => {
    const today = todayISO();
    const preDueLimit = addDaysISO(today, Math.max(1, autoConfig.autoPreDueDays || 3));
    return installments
      .filter((i) => {
        if (i.noteStatus === 'cancelada' || i.remainingAmount <= 0) return false;
        const isOverdue = i.daysOverdue > 0;
        const isPreDue = i.daysOverdue <= 0 && i.dueDate >= today && i.dueDate <= preDueLimit;
        return isOverdue || isPreDue;
      })
      .sort((a, b) => b.daysOverdue - a.daysOverdue || a.dueDate.localeCompare(b.dueDate));
  }, [installments, autoConfig.autoPreDueDays]);

  const consignmentQueue = useMemo(() => {
    const today = todayISO();
    return consignments
      .filter(
        (c) =>
          c.status === 'em_aberto' ||
          c.status === 'atrasado' ||
          c.status === 'devolvido_parcial'
      )
      .map((c) => ({
        ...c,
        remainingPieces: Math.max(
          0,
          c.totalItemsCount - c.returnedItemsCount - c.convertedItemsCount
        ),
        isOverdue: c.status === 'atrasado' || c.returnDueDate < today,
      }))
      .filter((c) => c.remainingPieces > 0)
      .sort((a, b) => (a.isOverdue === b.isOverdue ? a.returnDueDate.localeCompare(b.returnDueDate) : a.isOverdue ? -1 : 1));
  }, [consignments]);

  const reminderQueue = useMemo(() => {
    const today = todayISO();
    return appointments
      .filter((a) => a.status === 'agendado' && a.date >= today)
      .sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`));
  }, [appointments]);

  const activeEvePreset = useMemo(
    () => BOUTIQUE_REMINDER_PRESETS.find((p) => p.id === evePresetId) || BOUTIQUE_REMINDER_PRESETS[0],
    [evePresetId]
  );

  const dueEveReminders = useMemo(
    () =>
      selectDueEveBoutiqueReminders({
        appointments,
        businessName,
        scopeId: businessName,
        template: activeEvePreset.template,
        dispatchedKeys: dispatchedEveKeys,
      }),
    [appointments, businessName, activeEvePreset, dispatchedEveKeys]
  );

  const vipAndActiveClients = useMemo(
    () =>
      clients
        .filter(
          (c) =>
            c.status !== 'inativo' &&
            c.lgpdOptInWhatsapp !== false &&
            (Boolean(c.whatsapp.trim()) || Boolean(c.email.trim()))
        )
        .sort((a, b) => (a.status === 'vip' ? -1 : 1) - (b.status === 'vip' ? -1 : 1)),
    [clients]
  );

  const birthdayClients = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth() + 1;
    const todayDate = new Date(curYear, now.getMonth(), now.getDate());
    return clients
      .filter((c) => c.status !== 'inativo' && /^\d{4}-\d{2}-\d{2}$/.test(c.birthDate))
      .map((c) => {
        const [by, bm, bd] = c.birthDate.split('-').map(Number);
        const thisYearBday = new Date(curYear, bm - 1, bd);
        const diffDays = Math.round((thisYearBday.getTime() - todayDate.getTime()) / 86_400_000);
        const isCurrentMonth = bm === curMonth;
        const isSoon = diffDays >= 0 && diffDays <= 7;
        const ageTurning = Math.max(1, curYear - by);
        const firstName = c.name.split(' ')[0];
        const personalizedMessage = `Feliz Aniversário, ${firstName}! A ${businessName} deseja um novo ciclo radiante e cheio de estilo. ${birthdayCouponMsg}`;
        return {
          client: c,
          day: bd,
          month: bm,
          diffDays,
          isToday: diffDays === 0,
          isCurrentMonth,
          isSoon,
          ageTurning,
          personalizedMessage,
          alreadyLoggedThisMonth: whatsappLogs.some(
            (l) =>
              l.relatedId === `bday-${c.id}-${curYear}-${String(bm).padStart(2, '0')}`
          ),
        };
      })
      .filter((item) => item.isCurrentMonth || item.isSoon)
      .sort((a, b) => (a.isToday === b.isToday ? a.day - b.day : a.isToday ? -1 : 1));
  }, [clients, businessName, birthdayCouponMsg, whatsappLogs]);

  const handleSaveAutomation = () => {
    const updated: NotificationAutomationConfig = {
      ...autoConfig,
      newsSubject,
      newsTemplate: campaignMessage,
      updatedAt: new Date().toISOString(),
    };
    setAutoConfig(updated);
    saveNotificationAutomationConfig(updated);
    setFeedbackMsg('Regras de notificações automáticas (WhatsApp & E-mail) salvas com sucesso.');
  };

  const handleGenerateAiDraft = async () => {
    setGeneratingAiDraft(true);
    setAiDraftError(null);
    try {
      const idToken = await getActiveApiAuthToken();
      if (!idToken) {
        throw new Error('Sua sessão expirou. Entre novamente para usar a IA.');
      }
      const response = await fetch('/api/ai/generate-communication', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          channel: aiChannel,
          scenario: aiScenario,
          clientName: 'Cliente VIP',
          businessName,
          details: aiDetails.trim(),
        }),
      });
      const result = (await response.json()) as Partial<AiCommunicationDraft> & { error?: string };
      if (!response.ok) {
        throw new Error(result.error || `Falha ao gerar a mensagem (HTTP ${response.status}).`);
      }
      if (typeof result.body !== 'string' || !result.body.trim()) {
        throw new Error('A IA retornou um rascunho vazio. Tente novamente.');
      }
      setAiDraft({
        subject: typeof result.subject === 'string' ? result.subject : '',
        body: result.body,
        toneNotes: typeof result.toneNotes === 'string' ? result.toneNotes : '',
        model: result.model,
      });
    } catch (requestError) {
      setAiDraftError(
        requestError instanceof Error
          ? requestError.message
          : 'Erro inesperado ao gerar o rascunho com Gemini.'
      );
    } finally {
      setGeneratingAiDraft(false);
    }
  };

  const handleApplyAiDraft = () => {
    if (!aiDraft) return;
    setCampaignMessage(aiDraft.body);
    if (aiDraft.subject) setNewsSubject(aiDraft.subject);
    setFeedbackMsg('Rascunho aplicado ao modelo da campanha. Revise e personalize antes de enviar.');
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleAnalyzeInbound = (text: string) => {
    setInboundText(text);
    setParsedDraft(
      parseInboundWhatsappMessage(text, {
        defaultSeller: sellersList[0] || 'Amanda Ribeiro',
        defaultRoom: 'Balcão Principal',
      })
    );
  };

  const handleCreateFromParsed = async () => {
    if (!onCreateAppointmentFromWhatsapp) return;
    setCreatingBooking(true);
    setFeedbackMsg(null);
    try {
      const matchedClient = clients.find(
        (c) => c.name.trim().toLowerCase() === parsedDraft.clientName.trim().toLowerCase()
      );
      await onCreateAppointmentFromWhatsapp({
        clientId: matchedClient?.id,
        clientName: parsedDraft.clientName || 'Cliente WhatsApp',
        clientWhatsapp: parsedDraft.clientWhatsapp,
        date: parsedDraft.date,
        startTime: parsedDraft.startTime,
        serviceType: parsedDraft.serviceType,
        sellerName: parsedDraft.sellerName,
        roomLabel: parsedDraft.roomLabel || 'Balcão Principal',
        estimatedValue: parsedDraft.estimatedValue,
        status: 'agendado',
        notes: parsedDraft.notes,
      });
      setFeedbackMsg(
        `Atendimento agendado para ${parsedDraft.clientName} em ${formatDateBR(parsedDraft.date)} às ${parsedDraft.startTime}.`
      );
    } finally {
      setCreatingBooking(false);
    }
  };

  const handleSelectPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    const preset = BOUTIQUE_WHATSAPP_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const rendered = preset.template
      .replace(/\{loja\}/g, businessName)
      .replace(/\{cliente\}/g, 'Cliente');
    setCampaignMessage(rendered);
  };

  const handleExportVipCsv = () => {
    const header = ['Nome', 'Status', 'WhatsApp', 'Manequim', 'Estilo_Preferido', 'Limite_Crediario'];
    const lines = vipAndActiveClients.map((c) => [
      `"${c.name.replace(/"/g, '""')}"`,
      c.status.toUpperCase(),
      `"${formatWhatsappDisplay(c.whatsapp)}"`,
      `"${c.preferredSize || ''}"`,
      `"${(c.preferredStyle || '').replace(/"/g, '""')}"`,
      c.creditLimit.toFixed(2),
    ]);
    const csv = ['\uFEFF' + header.join(';'), ...lines.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `contatos_vip_${todayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedbackMsg(`${vipAndActiveClients.length} contato(s) com WhatsApp exportados em CSV.`);
  };

  return (
    <div className="space-y-6">
      {feedbackMsg && (
        <div className="bg-emerald-950/40 border border-emerald-700/50 text-emerald-200 text-xs rounded-xl px-4 py-3 flex items-center justify-between gap-2">
          <span>{feedbackMsg}</span>
          <button
            type="button"
            onClick={() => setFeedbackMsg(null)}
            className="text-emerald-300 hover:text-white underline text-xs shrink-0"
          >
            Fechar
          </button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Fila Dívidas &amp; Pré-Venc.</p>
          <p className="font-mono text-2xl font-bold text-red-500 mt-1 tabular-nums">
            {collectionQueue.length}
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            Atraso + {autoConfig.autoPreDueDays}d pré-vencimento
          </p>
        </div>
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Retorno Consignados</p>
          <p className="font-mono text-2xl font-bold text-amber-400 mt-1 tabular-nums">
            {consignmentQueue.length}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Avisos de devolução / venda</p>
        </div>
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Base Novidades VIP</p>
          <p className="font-mono text-2xl font-bold text-emerald-400 mt-1 tabular-nums">
            {vipAndActiveClients.length}
          </p>
          <p className="text-xs text-zinc-500 mt-1">WhatsApp &amp; E-mail ativos</p>
        </div>
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Notificações Enviadas</p>
          <p className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
            {whatsappLogs.length}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Auditoria WhatsApp &amp; E-mail</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSegment('cobranca')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            segment === 'cobranca'
              ? 'bg-red-600 text-white'
              : 'bg-[#111114] text-zinc-300 border border-zinc-800 hover:border-zinc-700'
          }`}
        >
          <BellRing className="w-3.5 h-3.5" />
          Dívidas &amp; Vencimentos ({collectionQueue.length})
        </button>
        <button
          type="button"
          onClick={() => setSegment('aniversariantes')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            segment === 'aniversariantes'
              ? 'bg-amber-400 text-black'
              : 'bg-[#111114] text-amber-300 border border-amber-500/35 hover:border-amber-400'
          }`}
        >
          <Cake className="w-3.5 h-3.5" />
          Aniversariantes ({birthdayClients.length})
        </button>
        <button
          type="button"
          onClick={() => setSegment('consignado')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            segment === 'consignado'
              ? 'bg-red-600 text-white'
              : 'bg-[#111114] text-zinc-300 border border-zinc-800 hover:border-zinc-700'
          }`}
        >
          <PackageCheck className="w-3.5 h-3.5" />
          Consignados ({consignmentQueue.length})
        </button>
        <button
          type="button"
          onClick={() => setSegment('campanha')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            segment === 'campanha'
              ? 'bg-red-600 text-white'
              : 'bg-[#111114] text-zinc-300 border border-zinc-800 hover:border-zinc-700'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          Novidades VIP ({vipAndActiveClients.length})
        </button>
        <button
          type="button"
          onClick={() => setSegment('provador')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            segment === 'provador'
              ? 'bg-red-600 text-white'
              : 'bg-[#111114] text-zinc-300 border border-zinc-800 hover:border-zinc-700'
          }`}
        >
          <CalendarClock className="w-3.5 h-3.5" />
          Atendimentos ({reminderQueue.length})
        </button>
        <button
          type="button"
          onClick={() => setSegment('extrator')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            segment === 'extrator'
              ? 'bg-amber-400 text-black'
              : 'bg-[#111114] text-amber-300 border border-amber-500/35 hover:border-amber-400'
          }`}
        >
          <ClipboardPaste className="w-3.5 h-3.5" />
          Extrator Agenda
        </button>
        <button
          type="button"
          onClick={() => setSegment('automacao')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            segment === 'automacao'
              ? 'bg-red-600 text-white'
              : 'bg-[#111114] text-zinc-300 border border-zinc-800 hover:border-zinc-700'
          }`}
        >
          <Settings2 className="w-3.5 h-3.5" />
          Regras Automáticas
        </button>
        <button
          type="button"
          onClick={() => setSegment('historico')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            segment === 'historico'
              ? 'bg-red-600 text-white'
              : 'bg-[#111114] text-zinc-300 border border-zinc-800 hover:border-zinc-700'
          }`}
        >
          <MessageCircle className="w-3.5 h-3.5" />
          Histórico ({whatsappLogs.length})
        </button>
      </div>

      {/* Segment Content */}
      {segment === 'cobranca' && (
        <div className="space-y-3">
          {collectionQueue.length === 0 ? (
            <div className="bg-[#111114] border border-zinc-800 rounded-xl p-10 text-center text-sm text-zinc-400">
              Nenhuma parcela vencida ou a vencer nos próximos {autoConfig.autoPreDueDays} dias.
            </div>
          ) : (
            collectionQueue.map((inst) => {
              const isOverdue = inst.daysOverdue > 0;
              const tpl = isOverdue ? autoConfig.debtTemplate : autoConfig.preDueTemplate;
              const msg = renderTemplate(tpl, {
                cliente: inst.clientName.split(' ')[0],
                parcela: `${inst.installmentNumber}/${inst.totalInstallments}`,
                valor: formatCurrencyBRL(inst.updatedAmountDue),
                vencimento: formatDateBR(inst.dueDate),
              });
              const url = buildWhatsappLink(inst.clientPhone, msg);
              const clientEmail = clientEmailByName.get(inst.clientName.trim().toLowerCase()) || '';
              const category: WhatsappLogCategory = isOverdue ? 'cobranca_30_45' : 'aviso_vencimento';
              const subject = `${businessName} — ${isOverdue ? 'Parcela em Atraso' : 'Lembrete de Vencimento'} (${inst.installmentNumber}/${inst.totalInstallments})`;
              return (
                <div
                  key={inst.id}
                  className="bg-[#111114] border border-zinc-800 rounded-xl p-4 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white">{inst.clientName}</span>
                        {isOverdue ? (
                          <span className="text-xs font-mono text-red-400 font-semibold">
                            {inst.daysOverdue}d em atraso ({alertMinDays}–{alertMaxDays}d alerta)
                          </span>
                        ) : (
                          <span className="text-xs font-mono text-amber-400 font-semibold">
                            Pré-vencimento · {formatDateBR(inst.dueDate)}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        Abertura {formatDateBR(inst.openingDate)} · Parcela {inst.installmentNumber}/
                        {inst.totalInstallments} · Atualizado:{' '}
                        <span className="font-mono text-white font-semibold">
                          {formatCurrencyBRL(inst.updatedAmountDue)}
                        </span>
                        {clientEmail && ` · ${clientEmail}`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopy(inst.id, msg)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-zinc-300 bg-zinc-800 hover:bg-zinc-700 rounded-lg"
                      >
                        {copiedId === inst.id ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedId === inst.id ? 'Copiado' : 'Copiar'}
                      </button>
                      {clientEmail && (
                        <a
                          href={`mailto:${encodeURIComponent(clientEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(msg)}`}
                          onClick={() =>
                            onLogDispatch({
                              clientName: inst.clientName,
                              clientWhatsapp: inst.clientPhone,
                              channel: 'email',
                              recipientEmail: clientEmail,
                              subject,
                              category,
                              message: msg,
                              relatedId: inst.id,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-100 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-lg"
                        >
                          <Mail className="w-3.5 h-3.5 text-amber-400" />
                          E-mail
                        </a>
                      )}
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() =>
                          onLogDispatch({
                            clientName: inst.clientName,
                            clientWhatsapp: inst.clientPhone,
                            channel: 'whatsapp',
                            category,
                            message: msg,
                            relatedId: inst.id,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                      >
                        <Send className="w-3.5 h-3.5" />
                        WhatsApp
                      </a>
                    </div>
                  </div>
                  <p className="text-xs text-zinc-300 bg-[#18181B] border border-zinc-800/80 rounded-lg p-3 leading-relaxed">
                    {msg}
                  </p>
                </div>
              );
            })
          )}
        </div>
      )}

      {segment === 'aniversariantes' && (
        <div className="space-y-4">
          <div className="bg-[#111114] border border-amber-500/35 rounded-xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-amber-300 flex items-center gap-1.5">
                  <Cake className="w-4 h-4" />
                  Lembrete de Aniversariantes do Mês &amp; Próximos 7 Dias ({birthdayClients.length})
                </h3>
                <p className="text-xs text-zinc-400">
                  Envie felicitações com mimo/cupom VIP respeitando as preferências LGPD de cada cliente.
                </p>
              </div>
              {birthdayClients.some((b) => b.isToday) && (
                <span className="text-xs font-semibold text-emerald-400">
                  {birthdayClients.filter((b) => b.isToday).length} aniversariante(s) hoje!
                </span>
              )}
            </div>
            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Complemento da mensagem (cupom / benefício de aniversário)
              </label>
              <input
                type="text"
                value={birthdayCouponMsg}
                onChange={(e) => setBirthdayCouponMsg(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#18181B] border border-zinc-700 rounded-lg text-white"
              />
            </div>
          </div>

          {birthdayClients.length === 0 ? (
            <div className="bg-[#111114] border border-zinc-800 rounded-xl p-10 text-center text-sm text-zinc-400">
              Nenhuma cliente cadastrada faz aniversário neste mês ou nos próximos 7 dias.
            </div>
          ) : (
            <div className="space-y-3">
              {birthdayClients.map((b) => {
                const relatedId = `bday-${b.client.id}-${new Date().getFullYear()}-${String(b.month).padStart(2, '0')}`;
                const waAllowed = b.client.lgpdOptInWhatsapp !== false && Boolean(b.client.whatsapp.trim());
                const emailAllowed = b.client.lgpdOptInEmail !== false && Boolean(b.client.email.trim());
                return (
                  <div
                    key={b.client.id}
                    className={`bg-[#111114] border rounded-xl p-4 space-y-2.5 ${
                      b.isToday ? 'border-amber-400/70' : 'border-zinc-800'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white">{b.client.name}</span>
                          {b.isToday ? (
                            <span className="px-2 py-0.5 text-[10px] font-bold uppercase bg-amber-400 text-black rounded">
                              Aniversário Hoje!
                            </span>
                          ) : b.diffDays > 0 && b.diffDays <= 7 ? (
                            <span className="text-xs font-semibold text-amber-300">
                              Em {b.diffDays} dia(s) · {String(b.day).padStart(2, '0')}/{String(b.month).padStart(2, '0')}
                            </span>
                          ) : (
                            <span className="text-xs text-zinc-400">
                              Dia {String(b.day).padStart(2, '0')}/{String(b.month).padStart(2, '0')}
                            </span>
                          )}
                          {b.alreadyLoggedThisMonth && (
                            <span className="text-[11px] font-semibold text-emerald-400">
                              Parabéns enviado
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          {b.client.preferredSize || 'Único'} · {b.client.preferredStyle || 'Estilo boutique'} ·{' '}
                          {!waAllowed && 'Opt-out WhatsApp'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {emailAllowed && (
                          <a
                            href={`mailto:${encodeURIComponent(b.client.email)}?subject=${encodeURIComponent(`Feliz Aniversário — ${businessName}`)}&body=${encodeURIComponent(b.personalizedMessage)}`}
                            onClick={() =>
                              void onLogDispatch({
                                clientName: b.client.name,
                                clientWhatsapp: b.client.whatsapp,
                                channel: 'email',
                                recipientEmail: b.client.email,
                                subject: `Feliz Aniversário — ${businessName}`,
                                category: 'pos_venda',
                                message: b.personalizedMessage,
                                relatedId,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-100 bg-[#18181B] border border-amber-500/40 rounded-lg"
                          >
                            <Mail className="w-3.5 h-3.5 text-amber-400" />
                            E-mail
                          </a>
                        )}
                        {waAllowed && (
                          <a
                            href={buildWhatsappLink(b.client.whatsapp, b.personalizedMessage)}
                            target="_blank"
                            rel="noreferrer"
                            onClick={() =>
                              void onLogDispatch({
                                clientName: b.client.name,
                                clientWhatsapp: b.client.whatsapp,
                                channel: 'whatsapp',
                                category: 'pos_venda',
                                message: b.personalizedMessage,
                                relatedId,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                          >
                            <Send className="w-3.5 h-3.5" />
                            WhatsApp
                          </a>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-zinc-300 bg-[#18181B] border border-zinc-800/80 rounded-lg p-3">
                      {b.personalizedMessage}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {segment === 'consignado' && (
        <div className="space-y-3">
          {consignmentQueue.length === 0 ? (
            <div className="bg-[#111114] border border-zinc-800 rounded-xl p-10 text-center text-sm text-zinc-400">
              Nenhum consignado em aberto pendente de notificação no momento.
            </div>
          ) : (
            consignmentQueue.map((con) => {
              const msg = renderTemplate(autoConfig.consignmentTemplate, {
                cliente: con.clientName.split(' ')[0],
                codigo: con.consignmentCode,
                pecas: String(con.remainingPieces),
                prazo: formatDateBR(con.returnDueDate),
              });
              const emailTarget =
                con.clientEmail || clientEmailByName.get(con.clientName.trim().toLowerCase()) || '';
              const subject = `${businessName} — Retorno do Consignado ${con.consignmentCode}`;
              return (
                <div
                  key={con.id}
                  className="bg-[#111114] border border-zinc-800 rounded-xl p-4 space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-amber-400">
                          {con.consignmentCode}
                        </span>
                        <span className="font-bold text-white">{con.clientName}</span>
                        {con.isOverdue && (
                          <span className="text-xs font-semibold text-red-400">Prazo vencido</span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {con.remainingPieces} peça(s) em aberto · Retorno {formatDateBR(con.returnDueDate)} · Valor {formatCurrencyBRL(con.totalValue)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {emailTarget && (
                        <a
                          href={`mailto:${encodeURIComponent(emailTarget)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(msg)}`}
                          onClick={() =>
                            onLogDispatch({
                              clientName: con.clientName,
                              clientWhatsapp: con.clientWhatsapp,
                              channel: 'email',
                              recipientEmail: emailTarget,
                              subject,
                              category: 'consignado_retorno',
                              message: msg,
                              relatedId: con.id,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-100 bg-[#18181B] border border-amber-500/40 rounded-lg"
                        >
                          <Mail className="w-3.5 h-3.5 text-amber-400" />
                          E-mail
                        </a>
                      )}
                      {con.clientWhatsapp && (
                        <a
                          href={buildWhatsappLink(con.clientWhatsapp, msg)}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() =>
                            onLogDispatch({
                              clientName: con.clientName,
                              clientWhatsapp: con.clientWhatsapp,
                              channel: 'whatsapp',
                              category: 'consignado_retorno',
                              message: msg,
                              relatedId: con.id,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                        >
                          <Send className="w-3.5 h-3.5" />
                          WhatsApp
                        </a>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-zinc-300 bg-[#18181B] border border-zinc-800/80 rounded-lg p-3">
                    {msg}
                  </p>
                </div>
              );
            })
          )}
        </div>
      )}

      {segment === 'provador' && (
        <div className="space-y-4">
          {/* Fila Prioritária de Véspera & 48h */}
          <div className="bg-[#111114] border border-amber-500/35 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                  Lembretes Automáticos de Véspera &amp; 48h ({dueEveReminders.length})
                </p>
                <p className="text-xs text-zinc-400">
                  Mensagens personalizadas para confirmar atendimentos de hoje e dos próximos 2 dias
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={evePresetId}
                  onChange={(e) => setEvePresetId(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-[#18181B] border border-zinc-700 rounded-lg text-zinc-200"
                >
                  {BOUTIQUE_REMINDER_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
                {notifPerm !== 'unsupported' && (
                  <button
                    type="button"
                    onClick={async () => {
                      const perm =
                        notifPerm === 'granted'
                          ? 'granted'
                          : await requestBrowserNotificationPermission();
                      setNotifPerm(perm);
                      if (perm === 'granted') {
                        triggerBoutiqueNotification(
                          `${businessName} · WhatsApp Hub`,
                          `${dueEveReminders.length} lembrete(s) de véspera prontos para envio.`
                        );
                      }
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg"
                  >
                    {notifPerm === 'granted' ? 'Alerta Desktop' : 'Ativar Alertas'}
                  </button>
                )}
              </div>
            </div>

            {dueEveReminders.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {dueEveReminders.map((item) => (
                  <div
                    key={item.dedupeKey}
                    className="bg-[#18181B] border border-zinc-800 rounded-lg p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-white truncate block">
                          {item.appointment.clientName}
                        </span>
                        <span className="text-[11px] text-amber-300">
                          {item.reasonLabel} · {formatDateBR(item.appointment.date)} às{' '}
                          {item.appointment.startTime}
                        </span>
                      </div>
                      <a
                        href={buildWhatsappLink(item.appointment.clientWhatsapp, item.message)}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => {
                          const next = new Set(dispatchedEveKeys);
                          next.add(item.dedupeKey);
                          setDispatchedEveKeys(next);
                          persistDispatchedEveReminderKeys(businessName, next);
                          void onLogDispatch({
                            clientName: item.appointment.clientName,
                            clientWhatsapp: item.appointment.clientWhatsapp,
                            category: 'lembrete_provador',
                            message: item.message,
                            relatedId: item.appointment.id,
                          });
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shrink-0"
                      >
                        <Send className="w-3 h-3" />
                        Disparar
                      </a>
                    </div>
                    <p className="text-[11px] text-zinc-400 line-clamp-2">{item.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {reminderQueue.length === 0 ? (
            <div className="bg-[#111114] border border-zinc-800 rounded-xl p-10 text-center text-sm text-zinc-400">
              Nenhum atendimento futuro pendente de confirmação.
            </div>
          ) : (
            reminderQueue.map((apt) => {
              const msg = buildFittingReminderMessage(apt, businessName);
              const url = buildWhatsappLink(apt.clientWhatsapp, msg);
              return (
                <div
                  key={apt.id}
                  className="bg-[#111114] border border-zinc-800 rounded-xl p-4 space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-white">
                        {apt.clientName} ·{' '}
                        <span className="text-red-400 text-xs">{apt.serviceType}</span>
                      </div>
                      <p className="text-xs text-zinc-400">
                        {formatDateBR(apt.date)} às {apt.startTime} · {apt.roomLabel} ·{' '}
                        {formatWhatsappDisplay(apt.clientWhatsapp)}
                      </p>
                    </div>
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() =>
                        onLogDispatch({
                          clientName: apt.clientName,
                          clientWhatsapp: apt.clientWhatsapp,
                          category: 'lembrete_provador',
                          message: msg,
                          relatedId: apt.id,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg w-fit"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Enviar Lembrete
                    </a>
                  </div>
                  <p className="text-xs text-zinc-300 bg-[#18181B] border border-zinc-800/80 rounded-lg p-3">
                    {msg}
                  </p>
                </div>
              );
            })
          )}
        </div>
      )}

      {segment === 'extrator' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-4">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-widest text-amber-400">
                Conversão Rápida WhatsApp → Agenda VIP
              </span>
              <h3 className="font-display text-base font-bold text-white mt-0.5">
                Cole a mensagem recebida da cliente
              </h3>
              <p className="text-xs text-zinc-400 mt-1">
                O parser identifica automaticamente nome, WhatsApp, dia da semana ou data, horário, peças desejadas e valor estimado.
              </p>
            </div>
            <textarea
              rows={5}
              value={inboundText}
              onChange={(e) => handleAnalyzeInbound(e.target.value)}
              placeholder="Ex.: Olá, sou a Carla Mendes (11) 99988-7766, queria agendar atendimento amanhã às 14h30 para ver vestido midi e blazer..."
              className="w-full px-3.5 py-2.5 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:border-amber-400 focus:outline-none"
            />
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>
                Confiança da leitura:{' '}
                <strong
                  className={
                    parsedDraft.confidence === 'alta'
                      ? 'text-emerald-400 uppercase'
                      : parsedDraft.confidence === 'media'
                      ? 'text-amber-400 uppercase'
                      : 'text-red-400 uppercase'
                  }
                >
                  {parsedDraft.confidence}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => handleAnalyzeInbound(inboundText)}
                className="text-amber-400 hover:text-amber-300 font-semibold"
              >
                Reanalisar texto
              </button>
            </div>
          </div>

          <div className="bg-[#111114] border border-amber-500/35 rounded-xl p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-white">
              Prévia Editável do Agendamento VIP
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-zinc-400 mb-1">Nome da Cliente</label>
                <input
                  type="text"
                  value={parsedDraft.clientName}
                  onChange={(e) => setParsedDraft({ ...parsedDraft, clientName: e.target.value })}
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">WhatsApp</label>
                <input
                  type="text"
                  value={parsedDraft.clientWhatsapp}
                  onChange={(e) =>
                    setParsedDraft({ ...parsedDraft, clientWhatsapp: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Data</label>
                <input
                  type="date"
                  value={parsedDraft.date}
                  onChange={(e) => setParsedDraft({ ...parsedDraft, date: e.target.value })}
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Horário</label>
                <input
                  type="time"
                  value={parsedDraft.startTime}
                  onChange={(e) => setParsedDraft({ ...parsedDraft, startTime: e.target.value })}
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-zinc-400 mb-1">Vendedora Consultora</label>
                <select
                  value={parsedDraft.sellerName}
                  onChange={(e) => setParsedDraft({ ...parsedDraft, sellerName: e.target.value })}
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                >
                  {sellersList.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-zinc-400 mb-1">Peças / Serviço Identificado</label>
                <input
                  type="text"
                  value={parsedDraft.serviceType}
                  onChange={(e) => setParsedDraft({ ...parsedDraft, serviceType: e.target.value })}
                  className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-zinc-800">
              <div className="text-xs text-zinc-400">
                Valor estimado:{' '}
                <span className="font-mono font-bold text-amber-400">
                  {formatCurrencyBRL(parsedDraft.estimatedValue)}
                </span>
              </div>
              <button
                type="button"
                disabled={creatingBooking || !onCreateAppointmentFromWhatsapp}
                onClick={handleCreateFromParsed}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                {creatingBooking ? 'Salvando...' : 'Agendar Atendimento VIP'}
              </button>
            </div>
          </div>
        </div>
      )}

      {segment === 'campanha' && (
        <div className="space-y-4">
          <section className="bg-[#111114] border border-violet-500/30 rounded-xl p-4 space-y-3">
            <div className="flex items-start gap-2">
              <Sparkles className="mt-0.5 h-4 w-4 text-violet-300" />
              <div>
                <h3 className="text-sm font-semibold text-white">Criar rascunho com Gemini</h3>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                  Gere uma mensagem de cobrança, consignado ou campanha e revise antes de usar. O texto será enviado à API Gemini; não informe CPF, telefone, e-mail ou dados financeiros identificáveis.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="text-xs text-zinc-400">
                Canal
                <select
                  value={aiChannel}
                  onChange={(event) => setAiChannel(event.target.value as NotificationChannel)}
                  className="mt-1 block w-full rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-2 text-sm text-white"
                >
                  <option value="whatsapp">WhatsApp</option>
                  <option value="email">E-mail</option>
                </select>
              </label>
              <label className="text-xs text-zinc-400 md:col-span-2">
                Situação
                <select
                  value={aiScenario}
                  onChange={(event) => setAiScenario(event.target.value)}
                  className="mt-1 block w-full rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-2 text-sm text-white"
                >
                  {COMMUNICATION_SCENARIOS.map((scenario) => (
                    <option key={scenario.value} value={scenario.value}>{scenario.label}</option>
                  ))}
                </select>
              </label>
            </div>

            <label htmlFor="ai-communication-details" className="block text-xs text-zinc-400">
              Contexto geral (opcional, sem dados pessoais)
            </label>
            <textarea
              id="ai-communication-details"
              value={aiDetails}
              onChange={(event) => setAiDetails(event.target.value)}
              maxLength={800}
              rows={2}
              placeholder="Ex.: coleção de verão chegou; convite para conhecer as novidades na loja."
              className="w-full resize-y rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:border-violet-400 focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-zinc-500">
                O botão abaixo cria apenas um rascunho — não dispara mensagens.
              </span>
              <button
                type="button"
                onClick={handleGenerateAiDraft}
                disabled={generatingAiDraft}
                className="inline-flex items-center gap-2 rounded-lg bg-violet-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {generatingAiDraft ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {generatingAiDraft ? 'Gerando...' : 'Gerar rascunho'}
              </button>
            </div>

            {aiDraftError && (
              <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-800 bg-red-950/30 p-3 text-xs text-red-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{aiDraftError}</span>
              </div>
            )}

            {aiDraft && (
              <div aria-live="polite" className="rounded-lg border border-violet-500/25 bg-violet-950/10 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {aiDraft.subject && <p className="text-xs font-semibold text-white">Assunto: {aiDraft.subject}</p>}
                  {aiDraft.model && <span className="text-[10px] text-violet-300">{aiDraft.model}</span>}
                </div>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-200">{aiDraft.body}</p>
                {aiDraft.toneNotes && <p className="text-[11px] text-zinc-500">{aiDraft.toneNotes}</p>}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleCopy('ai-communication-draft', aiDraft.body)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-1.5 text-xs text-zinc-200 hover:border-violet-400"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copiedId === 'ai-communication-draft' ? 'Copiado' : 'Copiar texto'}
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyAiDraft}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-black hover:bg-amber-300"
                  >
                    Aplicar ao modelo VIP
                  </button>
                </div>
              </div>
            )}
          </section>

          <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-zinc-300">Modelos Prontos:</span>
                {BOUTIQUE_WHATSAPP_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`px-2.5 py-1 text-xs rounded-md border transition-colors ${
                      selectedPresetId === preset.id
                        ? 'bg-amber-400 text-black border-amber-400 font-semibold'
                        : 'bg-[#18181B] text-zinc-300 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {vipAndActiveClients.some((c) => Boolean(c.email.trim()) && c.lgpdOptInEmail !== false) && (
                  <a
                    href={`mailto:?bcc=${encodeURIComponent(
                      vipAndActiveClients
                        .filter((c) => Boolean(c.email.trim()) && c.lgpdOptInEmail !== false)
                        .map((c) => c.email.trim())
                        .join(',')
                    )}&subject=${encodeURIComponent(newsSubject)}&body=${encodeURIComponent(campaignMessage.replace(/\{\{cliente\}\}/g, 'Cliente VIP').replace(/\{\{estilo\}\}/g, 'Exclusivo Boutique'))}`}
                    onClick={(e) => {
                      const nowMs = Date.now();
                      if (nowMs - lastBatchNoticeAt < 10_000) {
                        e.preventDefault();
                        setFeedbackMsg('Aguarde alguns segundos antes de disparar outro lote de e-mails.');
                        return;
                      }
                      setLastBatchNoticeAt(nowMs);
                      void onLogDispatch({
                        clientName: 'Lista VIP Boutique (E-mail Lote)',
                        clientWhatsapp: '',
                        channel: 'email',
                        recipientEmail: `${vipAndActiveClients.filter((c) => c.email.trim() && c.lgpdOptInEmail !== false).length} destinatárias`,
                        subject: newsSubject,
                        category: 'novidades_vip',
                        message: campaignMessage,
                        relatedId: 'batch-email-vip',
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg shrink-0"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Enviar E-mail em Lote
                  </a>
                )}
                <button
                  type="button"
                  onClick={handleExportVipCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-300 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-lg shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Exportar Contatos (.csv)
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-400 mb-1">
                  Assunto do E-mail VIP
                </label>
                <input
                  type="text"
                  value={newsSubject}
                  onChange={(e) => setNewsSubject(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
            </div>
            <label className="block text-xs font-semibold text-zinc-400">
              Mensagem da Campanha de Novidades ({businessName})
            </label>
            <textarea
              rows={3}
              value={campaignMessage}
              onChange={(e) => setCampaignMessage(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {vipAndActiveClients.map((c) => {
              const personalMsg = renderTemplate(
                campaignMessage
                  .replace(/^Olá, Cliente!/i, `Olá, ${c.name.split(' ')[0]}!`)
                  .replace(/^Olá!/i, `Olá, ${c.name.split(' ')[0]}!`),
                {
                  cliente: c.name.split(' ')[0],
                  estilo: c.preferredStyle || 'Estilo Boutique',
                }
              );
              const url = c.whatsapp ? buildWhatsappLink(c.whatsapp, personalMsg) : '';
              return (
                <div
                  key={c.id}
                  className="bg-[#111114] border border-zinc-800 rounded-xl p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">
                      {c.name}{' '}
                      {c.status === 'vip' && (
                        <span className="text-xs text-emerald-400 font-bold">· VIP</span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-400 truncate">
                      {c.preferredSize} · {c.preferredStyle || 'Estilo geral'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {c.email && (
                      <a
                        href={`mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent(newsSubject)}&body=${encodeURIComponent(personalMsg)}`}
                        onClick={() =>
                          onLogDispatch({
                            clientName: c.name,
                            clientWhatsapp: c.whatsapp,
                            channel: 'email',
                            recipientEmail: c.email,
                            subject: newsSubject,
                            category: 'novidades_vip',
                            message: personalMsg,
                            relatedId: c.id,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-zinc-100 bg-[#18181B] border border-amber-500/40 rounded-lg"
                      >
                        <Mail className="w-3.5 h-3.5 text-amber-400" />
                        E-mail
                      </a>
                    )}
                    {url && (
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() =>
                          onLogDispatch({
                            clientName: c.name,
                            clientWhatsapp: c.whatsapp,
                            channel: 'whatsapp',
                            category: 'novidades_vip',
                            message: personalMsg,
                            relatedId: c.id,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                      >
                        <Send className="w-3.5 h-3.5" />
                        WhatsApp
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {segment === 'automacao' && (
        <div className="bg-[#111114] border border-amber-500/35 rounded-xl p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800 pb-3">
            <div>
              <h3 className="font-display text-base font-bold text-white">
                Regras de Notificações Automáticas (WhatsApp &amp; E-mail)
              </h3>
              <p className="text-xs text-zinc-400">
                Configure gatilhos automáticos de cobrança de dívidas, avisos pré-vencimento, retorno de consignados e novidades VIP.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSaveAutomation}
              className="px-4 py-2 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg shrink-0"
            >
              Salvar Regras &amp; Templates
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <label className="flex items-center justify-between gap-3 bg-[#18181B] border border-zinc-800 rounded-lg p-3 cursor-pointer">
              <div>
                <div className="font-semibold text-white">Cobrança WhatsApp Dívidas</div>
                <div className="text-zinc-400">Alertar parcelas vencidas e pré-vencimento</div>
              </div>
              <input
                type="checkbox"
                checked={autoConfig.autoDebtWhatsappEnabled}
                onChange={(e) =>
                  setAutoConfig({ ...autoConfig, autoDebtWhatsappEnabled: e.target.checked })
                }
                className="w-4 h-4 accent-red-600"
              />
            </label>

            <label className="flex items-center justify-between gap-3 bg-[#18181B] border border-zinc-800 rounded-lg p-3 cursor-pointer">
              <div>
                <div className="font-semibold text-white">Cobrança por E-mail</div>
                <div className="text-zinc-400">Enviar resumo de dívida para e-mail da cliente</div>
              </div>
              <input
                type="checkbox"
                checked={autoConfig.autoDebtEmailEnabled}
                onChange={(e) =>
                  setAutoConfig({ ...autoConfig, autoDebtEmailEnabled: e.target.checked })
                }
                className="w-4 h-4 accent-red-600"
              />
            </label>

            <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3 flex items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-white">Dias de Pré-Vencimento</div>
                <div className="text-zinc-400">Antecedência do lembrete</div>
              </div>
              <input
                type="number"
                min={1}
                max={15}
                value={autoConfig.autoPreDueDays}
                onChange={(e) =>
                  setAutoConfig({
                    ...autoConfig,
                    autoPreDueDays: Math.max(1, Math.min(15, Number(e.target.value) || 3)),
                  })
                }
                className="w-16 px-2 py-1 text-center font-mono bg-[#111114] border border-zinc-700 rounded text-white"
              />
            </div>

            <label className="flex items-center justify-between gap-3 bg-[#18181B] border border-zinc-800 rounded-lg p-3 cursor-pointer">
              <div>
                <div className="font-semibold text-white">Lembrete Consignados</div>
                <div className="text-zinc-400">Avisar prazo de retorno de peças</div>
              </div>
              <input
                type="checkbox"
                checked={autoConfig.autoConsignmentReminderEnabled}
                onChange={(e) =>
                  setAutoConfig({
                    ...autoConfig,
                    autoConsignmentReminderEnabled: e.target.checked,
                  })
                }
                className="w-4 h-4 accent-red-600"
              />
            </label>

            <label className="flex items-center justify-between gap-3 bg-[#18181B] border border-zinc-800 rounded-lg p-3 cursor-pointer">
              <div>
                <div className="font-semibold text-white">Novidades VIP WhatsApp</div>
                <div className="text-zinc-400">Convites de coleções e vitrine</div>
              </div>
              <input
                type="checkbox"
                checked={autoConfig.autoNewsWhatsappEnabled}
                onChange={(e) =>
                  setAutoConfig({ ...autoConfig, autoNewsWhatsappEnabled: e.target.checked })
                }
                className="w-4 h-4 accent-red-600"
              />
            </label>

            <label className="flex items-center justify-between gap-3 bg-[#18181B] border border-zinc-800 rounded-lg p-3 cursor-pointer">
              <div>
                <div className="font-semibold text-white">Novidades VIP por E-mail</div>
                <div className="text-zinc-400">Newsletter de coleções &amp; lookbooks</div>
              </div>
              <input
                type="checkbox"
                checked={autoConfig.autoNewsEmailEnabled}
                onChange={(e) =>
                  setAutoConfig({ ...autoConfig, autoNewsEmailEnabled: e.target.checked })
                }
                className="w-4 h-4 accent-red-600"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-zinc-400 mb-1">
                Template Dívida em Atraso (variáveis: {'{{cliente}} {{parcela}} {{valor}} {{vencimento}}'})
              </label>
              <textarea
                rows={3}
                value={autoConfig.debtTemplate}
                onChange={(e) => setAutoConfig({ ...autoConfig, debtTemplate: e.target.value })}
                className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
            <div>
              <label className="block text-zinc-400 mb-1">
                Template Pré-Vencimento (variáveis: {'{{cliente}} {{parcela}} {{valor}} {{vencimento}}'})
              </label>
              <textarea
                rows={3}
                value={autoConfig.preDueTemplate}
                onChange={(e) => setAutoConfig({ ...autoConfig, preDueTemplate: e.target.value })}
                className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
            <div>
              <label className="block text-zinc-400 mb-1">
                Template Consignado (variáveis: {'{{cliente}} {{codigo}} {{pecas}} {{prazo}}'})
              </label>
              <textarea
                rows={3}
                value={autoConfig.consignmentTemplate}
                onChange={(e) =>
                  setAutoConfig({ ...autoConfig, consignmentTemplate: e.target.value })
                }
                className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
            <div>
              <label className="block text-zinc-400 mb-1">
                Template Novidades VIP (variáveis: {'{{cliente}} {{estilo}}'})
              </label>
              <textarea
                rows={3}
                value={campaignMessage}
                onChange={(e) => setCampaignMessage(e.target.value)}
                className="w-full px-3 py-2 bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
          </div>
        </div>
      )}

      {segment === 'historico' && (
        <div className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
          {whatsappLogs.length === 0 ? (
            <div className="p-10 text-center text-sm text-zinc-400">
              Nenhum disparo registrado até o momento.
            </div>
          ) : (
            <div className="divide-y divide-zinc-800">
              {[...whatsappLogs]
                .sort((a, b) => b.sentDate.localeCompare(a.sentDate))
                .map((log) => (
                  <div key={log.id} className="p-4 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            log.channel === 'email'
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                              : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          }`}
                        >
                          {log.channel === 'email' ? 'E-mail' : 'WhatsApp'}
                        </span>
                        <span className="font-bold text-white">{log.clientName}</span>
                        {log.subject && <span className="text-zinc-500">· {log.subject}</span>}
                      </div>
                      <span className="font-mono text-zinc-400">{formatDateBR(log.sentDate)}</span>
                    </div>
                    <p className="text-xs text-zinc-400">{log.message}</p>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
