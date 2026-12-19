import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CheckCircle2,
  Clock3,
  Coffee,
  Download,
  FileClock,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Save,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  XCircle,
} from 'lucide-react';
import {
  captureOptionalGeolocation,
  detectDeviceLabel,
  ImmutableAttendanceEvent,
  loadLocalAttendanceStore,
  LocalAttendanceStore,
  recordImmutableLocalPunch,
  reviewLocalAdjustmentRequest,
  saveLocalAttendanceSchedule,
  submitLocalAdjustmentRequest,
  verifyAttendanceChain,
} from '../lib/localAttendanceStore';
import { formatDuration, getCurrentWorkedSeconds, summarizeAttendance } from '../lib/attendanceEngine';
import { AttendanceDay, AttendancePunchType } from '../types/attendance';
import { AuditActionType, AuthorizedSellerAccount, BoutiqueSeller } from '../types/finance';
import { todayISO } from '../lib/financeEngine';

interface AttendanceWorkspaceViewProps {
  ownerId: string;
  operatorName: string;
  operatorEmail: string;
  isMasterAccount: boolean;
  sellers: BoutiqueSeller[];
  sellerAccessAccounts: AuthorizedSellerAccount[];
  onRecordAudit: (input: {
    action: string;
    actionType?: AuditActionType;
    entity: string;
    entityId?: string;
    targetLabel?: string;
    summary: string;
    details?: string;
    status?: 'sucesso' | 'alerta' | 'bloqueado';
  }) => Promise<void>;
  onToast?: (type: 'success' | 'error' | 'warn', message: string) => void;
}

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const EVENT_LABELS: Record<AttendancePunchType, string> = {
  clock_in: 'Entrada',
  break_start: 'Saída Almoço',
  break_end: 'Volta Almoço',
  clock_out: 'Saída',
  owner_correction: 'Ajuste Aprovado (Mestre)',
};

const TOOLTIP_STYLE = {
  backgroundColor: '#111114',
  border: '1px solid rgba(245, 158, 11, 0.45)',
  borderRadius: '8px',
  color: '#f4f4f5',
  fontSize: '12px',
};

function currentMonth(): string {
  return todayISO().slice(0, 7);
}

function safeDateLabel(value: string): string {
  const date = new Date(`${value}T12:00:00`);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date)
    : value;
}

function formatTime(value: string, timezone = 'America/Sao_Paulo'): string {
  if (!value) return '—';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZone: timezone,
    }).format(date);
  } catch {
    return date.toLocaleTimeString('pt-BR');
  }
}

function getStateLabel(state: AttendanceDay['state']): string {
  if (state === 'working') return 'Em jornada';
  if (state === 'on_break') return 'Em intervalo';
  if (state === 'closed') return 'Encerrada';
  return 'Sem entrada';
}

function toCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

export const AttendanceWorkspaceView: React.FC<AttendanceWorkspaceViewProps> = ({
  ownerId,
  operatorName,
  operatorEmail,
  isMasterAccount,
  sellers,
  sellerAccessAccounts,
  onRecordAudit,
  onToast,
}) => {
  const [store, setStore] = useState<LocalAttendanceStore>(() => loadLocalAttendanceStore());
  const [month, setMonth] = useState(currentMonth);
  const [useGeo, setUseGeo] = useState(true);
  const [busyPunch, setBusyPunch] = useState<AttendancePunchType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [chainStatus, setChainStatus] = useState<{ valid: boolean; totalChecked: number } | null>(null);

  // Adjustment Request modal
  const [requestDay, setRequestDay] = useState<AttendanceDay | null>(null);
  const [requestHours, setRequestHours] = useState('');
  const [requestReason, setRequestReason] = useState('');
  const [submittingRequest, setSubmittingRequest] = useState(false);

  // Schedule inputs for Master
  const [scheduleInputs, setScheduleInputs] = useState<Record<string, number[]>>({});
  const [savingSchedule, setSavingSchedule] = useState<string | null>(null);

  const employeeKey = (operatorEmail || operatorName || 'operadora').trim().toLowerCase();
  const displayName = operatorName || operatorEmail || 'Operadora Boutique';
  const today = todayISO();

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    void verifyAttendanceChain(store.events).then(setChainStatus);
  }, [store.events]);

  useEffect(() => {
    const nextMap: Record<string, number[]> = {};
    for (const s of store.schedules) {
      nextMap[s.sellerAccessId] = s.weeklyMinutesByDay;
    }
    setScheduleInputs(nextMap);
  }, [store.schedules]);

  const reload = () => setStore(loadLocalAttendanceStore());

  // Visible days scoped by role & selected month
  const monthDays = useMemo(() => {
    const filtered = store.days.filter((d) => d.date.startsWith(month));
    const scoped = isMasterAccount
      ? filtered
      : filtered.filter(
          (d) =>
            d.sellerAccessId.toLowerCase() === employeeKey ||
            d.employeeName.toLowerCase() === displayName.toLowerCase()
        );
    return scoped.sort((a, b) => b.date.localeCompare(a.date));
  }, [displayName, employeeKey, isMasterAccount, month, store.days]);

  const todayDay = useMemo(
    () =>
      store.days.find(
        (d) =>
          d.date === today &&
          (d.sellerAccessId.toLowerCase() === employeeKey ||
            d.employeeName.toLowerCase() === displayName.toLowerCase())
      ) || null,
    [displayName, employeeKey, store.days, today]
  );

  const visibleEvents = useMemo(() => {
    const filtered = store.events.filter((e) => e.date.startsWith(month));
    return isMasterAccount
      ? filtered
      : filtered.filter(
          (e) =>
            e.sellerAccessId.toLowerCase() === employeeKey ||
            e.employeeName.toLowerCase() === displayName.toLowerCase()
        );
  }, [displayName, employeeKey, isMasterAccount, month, store.events]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, ImmutableAttendanceEvent[]>();
    for (const evt of visibleEvents) {
      const list = map.get(evt.dayId) || [];
      list.push(evt);
      map.set(evt.dayId, list);
    }
    return map;
  }, [visibleEvents]);

  const summary = useMemo(() => summarizeAttendance(monthDays, now), [monthDays, now]);
  const liveTodayWorked = todayDay ? getCurrentWorkedSeconds(todayDay, now) : 0;

  const dailyChart = useMemo(() => {
    const grouped = new Map<string, { date: string; trabalhado: number; previsto: number }>();
    for (const day of monthDays) {
      const key = day.date;
      const cur = grouped.get(key) || {
        date: `${key.slice(8, 10)}/${key.slice(5, 7)}`,
        trabalhado: 0,
        previsto: 0,
      };
      cur.trabalhado = Number((cur.trabalhado + getCurrentWorkedSeconds(day, now) / 3600).toFixed(2));
      cur.previsto = Number((cur.previsto + (day.scheduleConfigured ? day.scheduledSeconds / 3600 : 0)).toFixed(2));
      grouped.set(key, cur);
    }
    return [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v);
  }, [monthDays, now]);

  const visibleAdjustments = useMemo(
    () =>
      isMasterAccount
        ? store.adjustments
        : store.adjustments.filter((a) => a.employeeEmail.toLowerCase() === employeeKey),
    [employeeKey, isMasterAccount, store.adjustments]
  );

  const pendingAdjustmentsCount = useMemo(
    () => store.adjustments.filter((a) => a.status === 'pendente').length,
    [store.adjustments]
  );

  const teamMembers = useMemo(() => {
    const map = new Map<string, { id: string; name: string; email: string }>();
    for (const acc of sellerAccessAccounts.filter((a) => a.status === 'aprovado')) {
      map.set(acc.email.toLowerCase(), { id: acc.email.toLowerCase(), name: acc.name, email: acc.email });
    }
    for (const s of sellers.filter((sel) => sel.active)) {
      const key = `${s.name.toLowerCase().replace(/\s+/g, '.')}@toquefinal`;
      if (![...map.values()].some((m) => m.name.toLowerCase() === s.name.toLowerCase())) {
        map.set(key, { id: key, name: s.name, email: key });
      }
    }
    for (const sch of store.schedules) {
      if (!map.has(sch.sellerAccessId.toLowerCase())) {
        map.set(sch.sellerAccessId.toLowerCase(), {
          id: sch.sellerAccessId.toLowerCase(),
          name: sch.employeeName,
          email: sch.sellerAccessId,
        });
      }
    }
    return [...map.values()];
  }, [sellerAccessAccounts, sellers, store.schedules]);

  const handlePunch = async (punchType: Exclude<AttendancePunchType, 'owner_correction'>) => {
    setBusyPunch(punchType);
    setError(null);
    try {
      const geolocation = useGeo ? await captureOptionalGeolocation() : '';
      const deviceLabel = detectDeviceLabel();
      const { store: nextStore, event } = await recordImmutableLocalPunch({
        ownerId: ownerId || 'workspace_boutique',
        employeeKey,
        employeeName: displayName,
        punchType,
        geolocation,
        deviceLabel,
      });
      setStore(nextStore);
      await onRecordAudit({
        action: `PONTO_${punchType.toUpperCase()}`,
        actionType: 'CRIADO',
        entity: 'attendanceEvents',
        entityId: event.id,
        targetLabel: displayName,
        summary: `Batida imutável "${EVENT_LABELS[punchType]}" registrada para ${displayName} (${deviceLabel}).`,
        details: `Hash SHA-256: ${event.hash}${geolocation ? ` · Geo: ${geolocation}` : ''}`,
      });
      onToast?.('success', `Ponto "${EVENT_LABELS[punchType]}" gravado com hash SHA-256!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível registrar a batida.';
      setError(msg);
      onToast?.('error', msg);
    } finally {
      setBusyPunch(null);
    }
  };

  const handleSubmitAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestDay) return;
    setSubmittingRequest(true);
    setError(null);
    try {
      const hours = Number(requestHours.replace(',', '.'));
      const nextStore = submitLocalAdjustmentRequest({
        ownerId: ownerId || 'workspace_boutique',
        day: requestDay,
        employeeEmail: employeeKey,
        requestedHours: hours,
        reason: requestReason,
      });
      setStore(nextStore);
      await onRecordAudit({
        action: 'SOLICITAR_ABONO_PONTO',
        actionType: 'CRIADO',
        entity: 'attendanceDays',
        entityId: requestDay.id,
        targetLabel: requestDay.employeeName,
        summary: `Solicitação de ajuste/abono enviada para ${safeDateLabel(requestDay.date)} (${hours.toFixed(2)}h).`,
        details: requestReason.trim(),
        status: 'alerta',
      });
      setRequestDay(null);
      setRequestReason('');
      onToast?.('success', 'Solicitação de ajuste enviada para aprovação da Conta Mestre.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao enviar solicitação.';
      setError(msg);
      onToast?.('error', msg);
    } finally {
      setSubmittingRequest(false);
    }
  };

  const handleReviewAdjustment = async (requestId: string, decision: 'aprovado' | 'rejeitado') => {
    if (!isMasterAccount) {
      onToast?.('error', 'Somente a Conta Mestre pode aprovar ou rejeitar ajustes de ponto.');
      return;
    }
    setError(null);
    try {
      const nextStore = await reviewLocalAdjustmentRequest({
        requestId,
        decision,
        reviewerEmail: operatorEmail || 'tarcisiodmt@gmail.com',
      });
      setStore(nextStore);
      await onRecordAudit({
        action: decision === 'aprovado' ? 'APROVAR_AJUSTE_PONTO' : 'REJEITAR_AJUSTE_PONTO',
        actionType: decision === 'aprovado' ? 'APROVACAO' : 'ATUALIZADO',
        entity: 'attendanceDays',
        entityId: requestId,
        summary: `Solicitação de ajuste de ponto ${decision === 'aprovado' ? 'aprovada' : 'rejeitada'} pela Conta Mestre.`,
        status: decision === 'aprovado' ? 'sucesso' : 'alerta',
      });
      onToast?.(
        decision === 'aprovado' ? 'success' : 'warn',
        decision === 'aprovado'
          ? 'Ajuste aprovado e gravado na trilha imutável SHA-256!'
          : 'Solicitação de ajuste rejeitada.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao revisar solicitação.';
      setError(msg);
      onToast?.('error', msg);
    }
  };

  const handleSaveSchedule = async (member: { id: string; name: string }) => {
    if (!isMasterAccount) return;
    setSavingSchedule(member.id);
    try {
      const minutes = scheduleInputs[member.id] || [0, 480, 480, 480, 480, 480, 240];
      const nextStore = saveLocalAttendanceSchedule({
        ownerId: ownerId || 'workspace_boutique',
        sellerAccessId: member.id,
        employeeName: member.name,
        timezone: 'America/Sao_Paulo',
        weeklyMinutesByDay: minutes,
      });
      setStore(nextStore);
      await onRecordAudit({
        action: 'ATUALIZAR_JORNADA_PONTO',
        actionType: 'ATUALIZADO',
        entity: 'attendanceSettings',
        targetLabel: member.name,
        summary: `Jornada semanal atualizada para ${member.name}.`,
      });
      onToast?.('success', `Jornada semanal de ${member.name} salva!`);
    } finally {
      setSavingSchedule(null);
    }
  };

  const handleExportCsv = async () => {
    const lines = [
      ['Funcionária', 'Data', 'Estado', 'Entrada', 'Trabalhado (h)', 'Previsto (h)', 'Saldo (h)', 'Ajustes', 'Hash Final'].map(toCsvCell).join(';'),
      ...monthDays.map((day) => {
        const worked = getCurrentWorkedSeconds(day, now);
        const dayEvents = eventsByDay.get(day.id) || [];
        const latestHash = dayEvents[0]?.hash || '';
        return [
          day.employeeName,
          day.date,
          getStateLabel(day.state),
          formatTime(day.firstEntryAt, day.timezone),
          (worked / 3600).toFixed(2).replace('.', ','),
          (day.scheduledSeconds / 3600).toFixed(2).replace('.', ','),
          (day.balanceSeconds / 3600).toFixed(2).replace('.', ','),
          day.correctionCount,
          latestHash,
        ].map(toCsvCell).join(';');
      }),
    ];
    const blob = new Blob(['\uFEFF', lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Ponto_Banco_Horas_${month}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    await onRecordAudit({
      action: 'EXPORTAR_RELATORIO_PONTO',
      actionType: 'EXPORTACAO',
      entity: 'attendanceDays',
      summary: `Relatório de ponto exportado em CSV com ${monthDays.length} registro(s).`,
    });
    onToast?.('success', 'Relatório de Ponto exportado em CSV!');
  };

  const state: AttendanceDay['state'] = todayDay?.state || 'not_started';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-r from-[#111114] via-[#18181B] to-red-950/35 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-400">
            <FileClock className="w-4 h-4" />
            Ponto Eletrônico Imutável · SHA-256
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white mt-0.5">
            Ponto &amp; Banco de Horas
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Batidas gravadas com cadeia criptográfica imutável (não podem ser editadas nem apagadas). Ajustes exigem solicitação auditada e aprovação da Conta Mestre.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold border ${
              chainStatus?.valid !== false
                ? 'bg-emerald-950/40 text-emerald-300 border-emerald-500/40'
                : 'bg-red-950/50 text-red-300 border-red-500/50'
            }`}
          >
            {chainStatus?.valid !== false ? (
              <ShieldCheck className="w-3.5 h-3.5" />
            ) : (
              <ShieldAlert className="w-3.5 h-3.5" />
            )}
            Cadeia SHA-256: {chainStatus?.valid !== false ? 'Íntegra' : 'Alerta'} ({chainStatus?.totalChecked || 0})
          </span>
          <input
            aria-label="Mês do relatório"
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-2 text-xs text-white"
          />
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 px-3.5 py-2 text-xs font-semibold text-black"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-500/40 bg-red-950/40 p-4 text-xs text-red-200">
          {error}
        </div>
      )}

      {/* Operational Punch Card (available to employees and Master) */}
      <section className="rounded-2xl border border-zinc-800 bg-[#111114] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
              Minha Jornada Hoje · {safeDateLabel(today)}
            </p>
            <div className="flex flex-wrap items-center gap-3 mt-1">
              <h3 className="text-lg font-bold text-white">{displayName}</h3>
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded bg-zinc-800 text-amber-300 border border-zinc-700">
                {getStateLabel(state)}
              </span>
              <span className="font-mono text-lg font-bold text-emerald-300">
                {formatDuration(liveTodayWorked)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-300">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={useGeo}
                onChange={(e) => setUseGeo(e.target.checked)}
                className="accent-amber-500"
              />
              <MapPin className="w-3.5 h-3.5 text-amber-400" />
              Geolocalização opcional
            </label>
            <span className="inline-flex items-center gap-1 text-zinc-400">
              <Smartphone className="w-3.5 h-3.5" />
              {detectDeviceLabel()}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            disabled={state !== 'not_started' || busyPunch !== null}
            onClick={() => void handlePunch('clock_in')}
            className="flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <LogIn className="w-4 h-4" />
            {busyPunch === 'clock_in' ? 'Gravando...' : 'Entrada'}
          </button>

          <button
            type="button"
            disabled={state !== 'working' || busyPunch !== null}
            onClick={() => void handlePunch('break_start')}
            className="flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-black disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <Coffee className="w-4 h-4" />
            {busyPunch === 'break_start' ? 'Gravando...' : 'Saída Almoço'}
          </button>

          <button
            type="button"
            disabled={state !== 'on_break' || busyPunch !== null}
            onClick={() => void handlePunch('break_end')}
            className="flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <Clock3 className="w-4 h-4" />
            {busyPunch === 'break_end' ? 'Gravando...' : 'Volta Almoço'}
          </button>

          <button
            type="button"
            disabled={state !== 'working' || busyPunch !== null}
            onClick={() => void handlePunch('clock_out')}
            className="flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-500 text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <LogOut className="w-4 h-4" />
            {busyPunch === 'clock_out' ? 'Gravando...' : 'Saída'}
          </button>
        </div>

        <p className="text-[11px] text-zinc-500 flex items-center gap-1.5">
          <Lock className="w-3 h-3 text-amber-400 shrink-0" />
          Registro imutável: nenhuma batida pode ser alterada ou excluída após a gravação.
        </p>
      </section>

      {/* KPI Strip */}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-zinc-800 bg-[#111114] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Horas Trabalhadas ({month})</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-white">{formatDuration(summary.workedSeconds)}</p>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-[#111114] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Jornada Prevista</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-zinc-200">{formatDuration(summary.scheduledSeconds)}</p>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-[#111114] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Saldo / Horas Extras</p>
          <p className={`mt-2 font-mono text-2xl font-bold tabular-nums ${summary.balanceSeconds < 0 ? 'text-amber-300' : 'text-emerald-300'}`}>
            {formatDuration(summary.balanceSeconds, true)}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-[#111114] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            {isMasterAccount ? 'Ajustes Pendentes' : 'Jornadas Abertas'}
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-amber-400">
            {isMasterAccount ? pendingAdjustmentsCount : summary.openShifts}
          </p>
        </div>
      </section>

      {/* Chart */}
      <section className="rounded-2xl border border-zinc-800 bg-[#111114] p-5">
        <div className="mb-4 flex items-center gap-2">
          <Clock3 className="h-5 w-5 text-amber-400" />
          <h3 className="font-bold text-white text-sm">Trabalhado x Previsto por Dia ({month})</h3>
        </div>
        <div className="h-64 w-full">
          {dailyChart.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyChart}>
                <CartesianGrid stroke="#27272a" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" stroke="#a1a1aa" tick={{ fontSize: 11 }} />
                <YAxis stroke="#a1a1aa" tick={{ fontSize: 11 }} tickFormatter={(v: number) => `${v}h`} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: unknown) => [`${Number(v || 0).toFixed(2)} h`, '']} />
                <Bar dataKey="previsto" name="Previsto" fill="#52525b" radius={[4, 4, 0, 0]} maxBarSize={32} />
                <Bar dataKey="trabalhado" name="Trabalhado" fill="#dc2626" radius={[4, 4, 0, 0]} maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-zinc-500">
              Nenhuma batida registrada neste mês ainda. Use os botões acima para bater o ponto.
            </div>
          )}
        </div>
      </section>

      {/* Pending Adjustment Requests (Master approves / Employees view status) */}
      {visibleAdjustments.length > 0 && (
        <section className="rounded-2xl border border-amber-500/35 bg-[#111114] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-white text-sm flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-400" />
              Solicitações de Ajuste / Abono Auditadas
            </h3>
            <button type="button" onClick={reload} className="text-[11px] text-amber-400 hover:underline">
              Atualizar
            </button>
          </div>
          <div className="space-y-2.5">
            {visibleAdjustments.map((adj) => (
              <div
                key={adj.id}
                className="rounded-xl border border-zinc-800 bg-[#18181B] p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-white">{adj.employeeName}</strong>
                    <span className="text-zinc-400">{safeDateLabel(adj.date)}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        adj.status === 'aprovado'
                          ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-500/40'
                          : adj.status === 'rejeitado'
                            ? 'bg-red-950/60 text-red-300 border border-red-500/40'
                            : 'bg-amber-950/60 text-amber-300 border border-amber-500/40'
                      }`}
                    >
                      {adj.status}
                    </span>
                  </div>
                  <p className="text-zinc-300">
                    De <span className="font-mono">{formatDuration(adj.currentWorkedSeconds)}</span> para{' '}
                    <span className="font-mono text-amber-300 font-bold">{formatDuration(adj.requestedWorkedSeconds)}</span>
                  </p>
                  <p className="text-zinc-400">Motivo: {adj.reason}</p>
                </div>

                {isMasterAccount && adj.status === 'pendente' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleReviewAdjustment(adj.id, 'aprovado')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Aprovar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleReviewAdjustment(adj.id, 'rejeitado')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-950/60 border border-red-500/40 hover:bg-red-900/60 text-red-200 font-semibold"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Rejeitar
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Immutable Records Table */}
      <section className="overflow-hidden rounded-2xl border border-zinc-800 bg-[#111114]">
        <div className="border-b border-zinc-800 p-5">
          <h3 className="font-bold text-white text-sm">Registros Imutáveis &amp; Trilha Criptográfica</h3>
          <p className="mt-1 text-xs text-zinc-400">
            Cada marcação gera um selo SHA-256 encadeado. Solicitações de ajuste/abono preservam integralmente o histórico original.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-left text-xs">
            <thead className="bg-[#141418] text-[10px] uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
              <tr>
                <th className="px-4 py-3">Funcionária / Data</th>
                <th className="px-4 py-3">Marcações Imutáveis (Hash)</th>
                <th className="px-4 py-3">Trabalhado</th>
                <th className="px-4 py-3">Previsto</th>
                <th className="px-4 py-3">Saldo</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3 text-right">Solicitar Abono</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {monthDays.map((day) => {
                const dayEvents = (eventsByDay.get(day.id) || [])
                  .slice()
                  .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
                const worked = getCurrentWorkedSeconds(day, now);
                return (
                  <tr key={day.id} className="align-top text-zinc-300 hover:bg-zinc-900/40">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-white">{day.employeeName}</p>
                      <p className="text-[11px] text-zinc-500">{safeDateLabel(day.date)}</p>
                    </td>
                    <td className="max-w-[340px] px-4 py-3 text-[11px] space-y-1">
                      {dayEvents.map((evt) => (
                        <div key={evt.id} className="leading-snug">
                          <span className="text-zinc-400">{EVENT_LABELS[evt.type]}:</span>{' '}
                          <span className="font-mono text-white">{formatTime(evt.occurredAt, day.timezone)}</span>
                          {evt.geolocation && (
                            <span className="ml-1.5 text-[10px] text-sky-400">({evt.geolocation})</span>
                          )}
                          <span className="block font-mono text-[9px] text-zinc-500 truncate">
                            SHA: {evt.hash.slice(0, 20)}… · {evt.deviceLabel || 'Web'}
                          </span>
                          {evt.reason && (
                            <span className="block text-amber-300 text-[10px]">{evt.reason}</span>
                          )}
                        </div>
                      ))}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-white">{formatDuration(worked)}</td>
                    <td className="px-4 py-3 font-mono tabular-nums text-zinc-400">{formatDuration(day.scheduledSeconds)}</td>
                    <td className={`px-4 py-3 font-mono tabular-nums font-bold ${day.balanceSeconds < 0 ? 'text-amber-300' : 'text-emerald-300'}`}>
                      {formatDuration(day.balanceSeconds, true)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] uppercase font-semibold text-zinc-200">
                        {getStateLabel(day.state)}
                      </span>
                      {day.correctionCount > 0 && (
                        <span className="block mt-1 text-[10px] text-amber-400">{day.correctionCount} ajuste(s)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setRequestDay(day);
                          setRequestHours((worked / 3600).toFixed(2));
                          setRequestReason('');
                        }}
                        className="rounded-md border border-amber-500/40 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/10"
                      >
                        Solicitar ajuste
                      </button>
                    </td>
                  </tr>
                );
              })}
              {monthDays.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-zinc-500">
                    Nenhum registro neste mês.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Master-only Weekly Schedule Editor */}
      {isMasterAccount && (
        <section className="rounded-2xl border border-zinc-800 bg-[#111114] p-5 space-y-4">
          <div>
            <h3 className="font-bold text-white text-sm">Jornada Semanal da Equipe (Conta Mestre)</h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Define a carga horária prevista por dia da semana para cálculo automático do banco de horas e horas extras.
            </p>
          </div>
          {teamMembers.length === 0 ? (
            <p className="text-xs text-zinc-500">Cadastre vendedoras ou gere os Dados Modelo para configurar jornadas.</p>
          ) : (
            <div className="space-y-3">
              {teamMembers.map((member) => {
                const mins = scheduleInputs[member.id] || [0, 480, 480, 480, 480, 480, 240];
                return (
                  <div key={member.id} className="rounded-xl border border-zinc-800 bg-[#18181B] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-white text-sm">{member.name}</p>
                        <p className="text-[11px] text-zinc-500">{member.email}</p>
                      </div>
                      <button
                        type="button"
                        disabled={savingSchedule === member.id}
                        onClick={() => void handleSaveSchedule(member)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 hover:bg-red-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {savingSchedule === member.id ? 'Salvando...' : 'Salvar jornada'}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2">
                      {WEEKDAYS.map((weekday, idx) => (
                        <label key={weekday} className="text-[11px] text-zinc-400 space-y-1">
                          <span>{weekday} (h)</span>
                          <input
                            type="number"
                            min={0}
                            max={24}
                            step={0.25}
                            value={(mins[idx] || 0) / 60}
                            onChange={(e) => {
                              const hours = Number(e.target.value.replace(',', '.'));
                              const nextMins = Number.isFinite(hours)
                                ? Math.max(0, Math.min(1440, Math.round(hours * 60)))
                                : 0;
                              setScheduleInputs((prev) => {
                                const arr = [...(prev[member.id] || [0, 480, 480, 480, 480, 480, 240])];
                                arr[idx] = nextMins;
                                return { ...prev, [member.id]: arr };
                              });
                            }}
                            className="w-full rounded-md border border-zinc-700 bg-[#09090B] px-2 py-1.5 text-xs text-white font-mono"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Adjustment Request Modal */}
      {requestDay && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleSubmitAdjustment(e)}
            className="w-full max-w-md space-y-4 rounded-2xl border border-amber-500/40 bg-[#111114] p-5 shadow-2xl"
          >
            <div>
              <h3 className="font-bold text-white text-base">Solicitar Ajuste / Abono Auditado</h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                {requestDay.employeeName} · {safeDateLabel(requestDay.date)}
              </p>
            </div>
            <label className="block space-y-1 text-xs text-zinc-300">
              <span>Horas totais solicitadas (0 a 24)</span>
              <input
                type="number"
                min={0}
                max={24}
                step={0.01}
                required
                value={requestHours}
                onChange={(e) => setRequestHours(e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-2 text-white font-mono"
              />
            </label>
            <label className="block space-y-1 text-xs text-zinc-300">
              <span>Justificativa obrigatória (mín. 10 caracteres)</span>
              <textarea
                minLength={10}
                maxLength={500}
                required
                value={requestReason}
                onChange={(e) => setRequestReason(e.target.value)}
                placeholder="Descreva o motivo do ajuste ou abono..."
                className="min-h-24 w-full rounded-lg border border-zinc-700 bg-[#18181B] px-3 py-2 text-white"
              />
            </label>
            <p className="text-[11px] text-amber-200">
              As batidas originais permanecem intactas. O ajuste só entra em vigor após aprovação da Conta Mestre.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRequestDay(null)}
                className="rounded-lg border border-zinc-700 px-4 py-2 text-xs text-zinc-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submittingRequest}
                className="rounded-lg bg-red-600 hover:bg-red-500 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {submittingRequest ? 'Enviando...' : 'Enviar Solicitação'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
