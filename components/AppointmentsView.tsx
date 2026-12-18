import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  CalendarCheck2,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Download,
  MessageCircle,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  AppointmentStatus,
  BoutiqueAppointment,
  BoutiqueClient,
} from '../types/finance';
import {
  buildFittingReminderMessage,
  buildWhatsappLink,
  formatCurrencyBRL,
  formatDateBR,
  todayISO,
} from '../lib/financeEngine';
import { buildGoogleCalendarUrl, downloadAppointmentIcs } from '../lib/calendarExport';
import {
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
  triggerBoutiqueNotification,
} from '../lib/browserNotifications';
import {
  BOUTIQUE_REMINDER_PRESETS,
  loadDispatchedEveReminderKeys,
  persistDispatchedEveReminderKeys,
  selectDueEveBoutiqueReminders,
} from '../lib/appointmentReminders';

interface AppointmentsViewProps {
  appointments: BoutiqueAppointment[];
  clients: BoutiqueClient[];
  businessName: string;
  onCreateAppointment: (
    input: Omit<BoutiqueAppointment, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdateStatus: (
    appointmentId: string,
    status: AppointmentStatus,
    whatsappNotifiedAt?: string
  ) => Promise<void>;
  onDeleteAppointment: (appointmentId: string) => Promise<void>;
  onLogWhatsapp: (input: {
    clientName: string;
    clientWhatsapp: string;
    category: 'lembrete_provador';
    message: string;
    relatedId: string;
  }) => Promise<void>;
}

const STATUS_LABELS: Record<AppointmentStatus, string> = {
  agendado: 'Agendado',
  confirmado: 'Confirmado',
  concluido: 'Concluído',
  faltou: 'Não Compareceu',
  cancelado: 'Cancelado',
};

export function AppointmentsView({
  appointments,
  clients,
  businessName,
  onCreateAppointment,
  onUpdateStatus,
  onDeleteAppointment,
  onLogWhatsapp,
}: AppointmentsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | AppointmentStatus>('todos');

  const [selectedClientId, setSelectedClientId] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientWhatsapp, setClientWhatsapp] = useState('');
  const [sellerName, setSellerName] = useState('Amanda Ribeiro');
  const [roomLabel, setRoomLabel] = useState('Balcão Principal');
  const [serviceType, setServiceType] = useState('Consultoria & Prova de Look');
  const [date, setDate] = useState(todayISO());
  const [startTime, setStartTime] = useState('14:00');
  const [durationMinutes, setDurationMinutes] = useState('45');
  const [estimatedValue, setEstimatedValue] = useState('550');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [notifPerm, setNotifPerm] = useState(() => getBrowserNotificationPermission());
  const [reminderPresetId, setReminderPresetId] = useState(BOUTIQUE_REMINDER_PRESETS[0].id);
  const [dispatchedKeys, setDispatchedKeys] = useState<Set<string>>(() =>
    loadDispatchedEveReminderKeys(businessName)
  );

  const handleSelectClient = (id: string) => {
    setSelectedClientId(id);
    const found = clients.find((c) => c.id === id);
    if (found) {
      setClientName(found.name);
      setClientWhatsapp(found.whatsapp);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) return;
    setSaving(true);
    try {
      await onCreateAppointment({
        clientId: selectedClientId,
        clientName: clientName.trim(),
        clientWhatsapp: clientWhatsapp.trim(),
        sellerName: sellerName.trim() || 'Consultora Toque Final',
        roomLabel: roomLabel.trim() || 'Balcão Principal',
        serviceType: serviceType.trim() || 'Prova de Look',
        date,
        startTime,
        durationMinutes: Math.max(15, Number(durationMinutes) || 45),
        status: 'agendado',
        estimatedValue: Math.max(0, Number(estimatedValue) || 0),
        whatsappNotifiedAt: '',
        notes: notes.trim(),
      });
      setClientName('');
      setClientWhatsapp('');
      setSelectedClientId('');
      setNotes('');
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...appointments]
      .filter((a) => {
        if (statusFilter !== 'todos' && a.status !== statusFilter) return false;
        if (!q) return true;
        return (
          a.clientName.toLowerCase().includes(q) ||
          a.sellerName.toLowerCase().includes(q) ||
          a.serviceType.toLowerCase().includes(q) ||
          a.roomLabel.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => `${b.date}T${b.startTime}`.localeCompare(`${a.date}T${a.startTime}`));
  }, [appointments, search, statusFilter]);

  const stats = useMemo(() => {
    const today = todayISO();
    const todayCount = appointments.filter((a) => a.date === today && a.status !== 'cancelado').length;
    const confirmedCount = appointments.filter((a) => a.status === 'confirmado').length;
    const pendingConfirmCount = appointments.filter(
      (a) => a.status === 'agendado' && a.date >= today
    ).length;
    const pipelineValue = appointments
      .filter((a) => a.status === 'agendado' || a.status === 'confirmado')
      .reduce((acc, a) => acc + (a.estimatedValue || 0), 0);
    return { todayCount, confirmedCount, pendingConfirmCount, pipelineValue };
  }, [appointments]);

  const activePreset = useMemo(
    () =>
      BOUTIQUE_REMINDER_PRESETS.find((p) => p.id === reminderPresetId) ||
      BOUTIQUE_REMINDER_PRESETS[0],
    [reminderPresetId]
  );

  const dueReminders = useMemo(
    () =>
      selectDueEveBoutiqueReminders({
        appointments,
        businessName,
        scopeId: businessName,
        template: activePreset.template,
        dispatchedKeys,
      }),
    [appointments, businessName, activePreset, dispatchedKeys]
  );

  const handleEnableBrowserNotifications = async () => {
    const res = await requestBrowserNotificationPermission();
    setNotifPerm(res);
    if (res === 'granted') {
      triggerBoutiqueNotification(
        `${businessName} · Agenda VIP`,
        `Alertas de Atendimento ativados! ${dueReminders.length} atendimento(s) na fila das próximas 48h.`
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Atendimentos Hoje</p>
          <p className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
            {stats.todayCount}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Atendimentos agendados para hoje</p>
        </div>
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Aguardando Confirmação</p>
          <p className="font-mono text-2xl font-bold text-red-500 mt-1 tabular-nums">
            {stats.pendingConfirmCount}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Enviar lembrete WhatsApp</p>
        </div>
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Confirmados</p>
          <p className="font-mono text-2xl font-bold text-emerald-400 mt-1 tabular-nums">
            {stats.confirmedCount}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Presença garantida</p>
        </div>
        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs font-medium text-zinc-400">Potencial de Venda na Agenda</p>
          <p className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
            {formatCurrencyBRL(stats.pipelineValue)}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Reservas e provas em aberto</p>
        </div>
      </div>

      {/* Fila de Lembretes de Véspera / 48h & Alertas do Navegador */}
      <div className="bg-[#111114] border border-amber-500/35 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BellRing className="w-4 h-4 text-amber-400" />
            <div>
              <h3 className="font-display text-sm font-bold text-white">
                Lembretes Automáticos de Véspera &amp; 48h ({dueReminders.length})
              </h3>
              <p className="text-[11px] text-zinc-400">
                Dispare confirmação no WhatsApp para sessões de hoje, amanhã e próximas 48h com controle anti-duplicidade
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={reminderPresetId}
              onChange={(e) => setReminderPresetId(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-[#18181B] border border-zinc-700 rounded-lg text-zinc-200"
            >
              {BOUTIQUE_REMINDER_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            {notifPerm === 'granted' ? (
              <button
                type="button"
                onClick={() =>
                  triggerBoutiqueNotification(
                    `${businessName} · Agenda de Atendimentos`,
                    `${dueReminders.length} cliente(s) aguardando lembrete nas próximas 48h.`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-300 bg-emerald-950/40 border border-emerald-700/50 rounded-lg"
              >
                <Bell className="w-3.5 h-3.5" />
                Testar Alerta
              </button>
            ) : notifPerm !== 'unsupported' ? (
              <button
                type="button"
                onClick={() => void handleEnableBrowserNotifications()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg"
              >
                <Bell className="w-3.5 h-3.5" />
                Ativar Alertas Desktop
              </button>
            ) : null}
          </div>
        </div>

        {dueReminders.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {dueReminders.slice(0, 6).map((item) => (
              <div
                key={item.dedupeKey}
                className="bg-[#18181B] border border-zinc-800 rounded-lg p-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-white truncate">{item.appointment.clientName}</span>
                    <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-amber-500/15 text-amber-300">
                      {item.reasonLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                    {formatDateBR(item.appointment.date)} {item.appointment.startTime} · {item.appointment.roomLabel}
                  </p>
                </div>
                <a
                  href={buildWhatsappLink(item.appointment.clientWhatsapp, item.message)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    const next = new Set(dispatchedKeys);
                    next.add(item.dedupeKey);
                    setDispatchedKeys(next);
                    persistDispatchedEveReminderKeys(businessName, next);
                    void onLogWhatsapp({
                      clientName: item.appointment.clientName,
                      clientWhatsapp: item.appointment.clientWhatsapp,
                      category: 'lembrete_provador',
                      message: item.message,
                      relatedId: item.appointment.id,
                    });
                    if (!item.appointment.whatsappNotifiedAt) {
                      void onUpdateStatus(item.appointment.id, item.appointment.status, todayISO());
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shrink-0"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Enviar
                </a>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-zinc-500">
            Todos os lembretes das próximas 48 horas já foram enviados ou não há atendimentos agendados nessa janela.
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Form Novo Agendamento */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-3.5 h-fit"
        >
          <div className="flex items-center gap-2 border-b border-zinc-800 pb-3">
            <Sparkles className="w-4 h-4 text-red-500" />
            <h3 className="font-display text-sm font-bold text-white">
              Agendar Atendimento / Consultoria
            </h3>
          </div>

          {clients.length > 0 && (
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-400">Selecionar Cliente Cadastrado</label>
              <select
                value={selectedClientId}
                onChange={(e) => handleSelectClient(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              >
                <option value="">-- Digitar manualmente --</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.preferredSize})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-400">Nome da Cliente *</label>
            <input
              type="text"
              required
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Nome completo"
              className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-400">WhatsApp</label>
              <input
                type="text"
                value={clientWhatsapp}
                onChange={(e) => setClientWhatsapp(e.target.value)}
                placeholder="(11) 99999-9999"
                className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-400">Vendedora</label>
              <input
                type="text"
                value={sellerName}
                onChange={(e) => setSellerName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-400">Canal / Ponto de Atendimento</label>
              <select
                value={roomLabel}
                onChange={(e) => setRoomLabel(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              >
                <option value="Balcão Principal">Balcão Principal</option>
                <option value="Atendimento Personalizado">Atendimento Personalizado</option>
                <option value="Balcão Crediário">Balcão Crediário</option>
                <option value="Atendimento WhatsApp">Atendimento WhatsApp</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-400">Serviço</label>
              <select
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              >
                <option value="Consultoria & Prova de Look">Consultoria &amp; Prova</option>
                <option value="Retirada de Peça Ajustada">Retirada de Peça</option>
                <option value="Acerto Crediário & Prova">Acerto de Promissória</option>
                <option value="Reserva Coleção Nova">Reserva Coleção Nova</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-400">Data</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full px-2.5 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-400">Horário</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                required
                className="w-full px-2.5 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-400">Duração (m)</label>
              <input
                type="number"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-400">Valor Estimado da Compra (R$)</label>
            <input
              type="number"
              min="0"
              step="10"
              value={estimatedValue}
              onChange={(e) => setEstimatedValue(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-400">Observações / Peças Separadas</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Tamanhos, cores ou pendências de crediário..."
              className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Agendando...' : 'Confirmar Agendamento'}
          </button>
        </form>

        {/* Lista de Atendimentos */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-[#111114] border border-zinc-800 rounded-xl p-3 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por cliente, vendedora ou serviço..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'todos' | AppointmentStatus)}
              className="px-3 py-2 text-xs font-medium bg-[#18181B] border border-zinc-800 rounded-lg text-zinc-200"
            >
              <option value="todos">Todos os status</option>
              <option value="agendado">Agendado</option>
              <option value="confirmado">Confirmado</option>
              <option value="concluido">Concluído</option>
              <option value="faltou">Não Compareceu</option>
              <option value="cancelado">Cancelado</option>
            </select>
          </div>

          <div className="space-y-3">
            {filtered.length === 0 ? (
              <div className="bg-[#111114] border border-zinc-800 rounded-xl p-10 text-center text-sm text-zinc-400">
                Nenhum atendimento encontrado.
              </div>
            ) : (
              filtered.map((apt) => {
                const msg = buildFittingReminderMessage(apt, businessName);
                const waUrl = buildWhatsappLink(apt.clientWhatsapp, msg);
                return (
                  <div
                    key={apt.id}
                    className="bg-[#111114] border border-zinc-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-white">{apt.clientName}</span>
                        <span className="text-zinc-600">·</span>
                        <span className="text-xs font-semibold text-red-400">{apt.serviceType}</span>
                        <span className="text-zinc-600">·</span>
                        <span
                          className={`text-xs font-semibold ${
                            apt.status === 'confirmado' || apt.status === 'concluido'
                              ? 'text-emerald-400'
                              : apt.status === 'faltou' || apt.status === 'cancelado'
                                ? 'text-red-500'
                                : 'text-amber-400'
                          }`}
                        >
                          {STATUS_LABELS[apt.status]}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Clock className="w-3.5 h-3.5 text-zinc-500" />
                          {formatDateBR(apt.date)} às {apt.startTime} ({apt.durationMinutes}min)
                        </span>
                        <span>{apt.roomLabel}</span>
                        <span>Vendedora: {apt.sellerName}</span>
                        {apt.estimatedValue > 0 && (
                          <span className="font-mono text-zinc-200">
                            Est.: {formatCurrencyBRL(apt.estimatedValue)}
                          </span>
                        )}
                      </div>
                      {apt.notes && <p className="text-xs text-zinc-500">{apt.notes}</p>}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          onLogWhatsapp({
                            clientName: apt.clientName,
                            clientWhatsapp: apt.clientWhatsapp,
                            category: 'lembrete_provador',
                            message: msg,
                            relatedId: apt.id,
                          });
                          if (!apt.whatsappNotifiedAt) {
                            onUpdateStatus(apt.id, apt.status, todayISO());
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-400 bg-emerald-950/40 border border-emerald-800/60 hover:bg-emerald-900/50 rounded-lg"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Lembrar
                      </a>
                      <a
                        href={buildGoogleCalendarUrl(apt, businessName)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Abrir no Google Agenda"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-300 bg-[#18181B] border border-zinc-700 hover:border-amber-400 rounded-lg"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                        Agenda
                      </a>
                      <button
                        type="button"
                        onClick={() => downloadAppointmentIcs(apt, businessName)}
                        title="Baixar arquivo de calendário (.ics)"
                        className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-zinc-300 bg-[#18181B] border border-zinc-700 hover:border-zinc-500 rounded-lg"
                      >
                        <Download className="w-3.5 h-3.5" />
                        .ics
                      </button>
                      {apt.status === 'agendado' && (
                        <button
                          type="button"
                          onClick={() => onUpdateStatus(apt.id, 'confirmado')}
                          title="Confirmar presença"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-200 bg-zinc-800 hover:bg-zinc-700 rounded-lg"
                        >
                          <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                          Confirmar
                        </button>
                      )}
                      {(apt.status === 'agendado' || apt.status === 'confirmado') && (
                        <>
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(apt.id, 'concluido')}
                            title="Concluir atendimento"
                            className="p-1.5 text-emerald-400 hover:bg-zinc-800 rounded-lg"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(apt.id, 'faltou')}
                            title="Marcar falta"
                            className="p-1.5 text-amber-400 hover:bg-zinc-800 rounded-lg"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteAppointment(apt.id)}
                        title="Excluir agendamento"
                        className="p-1.5 text-zinc-500 hover:text-red-400 hover:bg-zinc-800 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
