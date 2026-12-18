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
import { Clock3, Download, FileClock, Save, ShieldCheck } from 'lucide-react';
import {
  correctAttendanceDay,
  getOwnerAttendanceData,
  updateAttendanceSchedule,
} from '../lib/firestoreService';
import { formatDuration, getCurrentWorkedSeconds, summarizeAttendance } from '../lib/attendanceEngine';
import {
  AttendanceDay,
  AttendanceEvent,
  AttendancePunchType,
  AttendanceSchedule,
  OwnerAttendanceData,
} from '../types/attendance';
import { AuthorizedSellerAccount } from '../types/finance';

interface TimeClockDashboardProps {
  ownerId: string;
  sellerAccessAccounts: AuthorizedSellerAccount[];
  onRecordExport: (rowCount: number) => Promise<void>;
}

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const EVENT_LABELS: Record<AttendancePunchType, string> = {
  clock_in: 'Entrada',
  break_start: 'Início intervalo',
  break_end: 'Retorno',
  clock_out: 'Saída',
  owner_correction: 'Ajuste da proprietária',
};

const TOOLTIP_STYLE = {
  backgroundColor: '#111114',
  border: '1px solid #3f3f46',
  borderRadius: '8px',
  color: '#f4f4f5',
  fontSize: '12px',
};

function currentMonth(): string {
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit' }).format(new Date());
}

function monthRange(month: string) {
  const [year, monthNumber] = month.split('-').map(Number);
  const lastDay = new Date(year, monthNumber, 0).getDate();
  return { startDate: `${month}-01`, endDate: `${month}-${String(lastDay).padStart(2, '0')}` };
}

function safeDateLabel(value: string): string {
  const date = new Date(`${value}T12:00:00`);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(date)
    : value;
}

function formatTime(value: string, timezone: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: timezone,
  }).format(date);
}

function formatHoursInput(minutes: number): string {
  return String(minutes / 60);
}

function parseHoursInput(value: string): number {
  const hours = Number(value.replace(',', '.'));
  if (!Number.isFinite(hours) || hours < 0 || hours > 24) return 0;
  return Math.round(hours * 60);
}

function toCsvCell(value: unknown): string {
  const text = String(value ?? '');
  return `"${text.replaceAll('"', '""')}"`;
}

function getStateLabel(state: AttendanceDay['state']): string {
  if (state === 'working') return 'Em jornada';
  if (state === 'on_break') return 'Em intervalo';
  if (state === 'closed') return 'Encerrada';
  return 'Sem entrada';
}

export function TimeClockDashboard({
  ownerId,
  sellerAccessAccounts,
  onRecordExport,
}: TimeClockDashboardProps) {
  const [month, setMonth] = useState(currentMonth);
  const [data, setData] = useState<OwnerAttendanceData | null>(null);
  const [scheduleInputs, setScheduleInputs] = useState<Record<string, number[]>>({});
  const [timezoneInputs, setTimezoneInputs] = useState<Record<string, string>>({});
  const [savingSchedule, setSavingSchedule] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<AttendanceDay | null>(null);
  const [correctionHours, setCorrectionHours] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [savingCorrection, setSavingCorrection] = useState(false);
  const [now, setNow] = useState(Date.now());

  const loadData = async (selectedMonth: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await getOwnerAttendanceData(monthRange(selectedMonth));
      setData(result);
      setScheduleInputs(
        Object.fromEntries(result.schedules.map((schedule) => [
          schedule.sellerAccessId,
          schedule.weeklyMinutesByDay,
        ]))
      );
      setTimezoneInputs(
        Object.fromEntries(result.schedules.map((schedule) => [
          schedule.sellerAccessId,
          schedule.timezone,
        ]))
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível carregar o painel de ponto.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData(month);
  }, [month, ownerId]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const approvedAccounts = sellerAccessAccounts.filter((account) => account.status === 'aprovado');
  const summary = useMemo(
    () => summarizeAttendance(data?.days || [], now),
    [data?.days, now]
  );
  const dailyChart = useMemo(() => {
    const daily = new Map<string, { date: string; trabalhado: number; previsto: number }>();
    for (const day of data?.days || []) {
      const value = daily.get(day.date) || { date: safeDateLabel(day.date), trabalhado: 0, previsto: 0 };
      value.trabalhado += getCurrentWorkedSeconds(day, now) / 3600;
      value.previsto += day.scheduleConfigured ? day.scheduledSeconds / 3600 : 0;
      daily.set(day.date, value);
    }
    return [...daily.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([, values]) => values);
  }, [data?.days, now]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, AttendanceEvent[]>();
    for (const event of data?.events || []) {
      const events = map.get(event.dayId) || [];
      events.push(event);
      map.set(event.dayId, events);
    }
    return map;
  }, [data?.events]);

  const saveSchedule = async (account: AuthorizedSellerAccount) => {
    const weeklyMinutesByDay = scheduleInputs[account.id] || [0, 0, 0, 0, 0, 0, 0];
    setSavingSchedule(account.id);
    setError(null);
    try {
      await updateAttendanceSchedule({
        sellerAccessId: account.id,
        timezone: timezoneInputs[account.id] || 'America/Sao_Paulo',
        weeklyMinutesByDay,
      });
      await loadData(month);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a jornada.');
    } finally {
      setSavingSchedule(null);
    }
  };

  const openCorrection = (day: AttendanceDay) => {
    setSelectedDay(day);
    setCorrectionHours((day.workedSeconds / 3600).toFixed(2));
    setCorrectionReason('');
  };

  const saveCorrection = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedDay) return;
    const hours = Number(correctionHours.replace(',', '.'));
    if (!Number.isFinite(hours) || hours < 0 || hours > 24 || correctionReason.trim().length < 10) {
      setError('Informe um total entre 0 e 24 horas e um motivo com pelo menos 10 caracteres.');
      return;
    }
    setSavingCorrection(true);
    setError(null);
    try {
      await correctAttendanceDay({
        dayId: selectedDay.id,
        workedSeconds: Math.round(hours * 3600),
        reason: correctionReason.trim(),
      });
      setSelectedDay(null);
      await loadData(month);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível corrigir o ponto.');
    } finally {
      setSavingCorrection(false);
    }
  };

  const exportCsv = async () => {
    if (!data) return;
    const lines = [
      ['Funcionária', 'Data', 'Estado', 'Entrada', 'Trabalhado (h)', 'Previsto (h)', 'Banco (h)', 'Correções'].map(toCsvCell).join(','),
      ...data.days.map((day) => {
        const timezone = data.schedules.find((schedule) => schedule.sellerAccessId === day.sellerAccessId)?.timezone || day.timezone;
        const worked = getCurrentWorkedSeconds(day, now);
        return [
          day.employeeName,
          day.date,
          getStateLabel(day.state),
          formatTime(day.firstEntryAt, timezone),
          (worked / 3600).toFixed(2),
          day.scheduleConfigured ? (day.scheduledSeconds / 3600).toFixed(2) : '',
          day.scheduleConfigured ? (day.balanceSeconds / 3600).toFixed(2) : '',
          day.correctionCount,
        ].map(toCsvCell).join(',');
      }),
    ];
    const blob = new Blob(['\uFEFF', lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ponto-${month}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    await onRecordExport(data.days.length);
  };

  const updateScheduleInput = (sellerAccessId: string, dayIndex: number, value: string) => {
    setScheduleInputs((current) => {
      const next = [...(current[sellerAccessId] || [0, 0, 0, 0, 0, 0, 0])];
      next[dayIndex] = parseHoursInput(value);
      return { ...current, [sellerAccessId]: next };
    });
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 rounded-2xl border border-zinc-800 bg-[#111114] p-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
            <FileClock className="h-4 w-4" /> Equipe · Jornada e banco de horas
          </div>
          <h2 className="mt-1 text-xl font-bold text-white">Ponto &amp; Banco de Horas</h2>
          <p className="mt-1 text-sm text-zinc-400">Marcações do servidor, jornada semanal, ajustes justificados e trilha de eventos.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            aria-label="Mês do relatório"
            type="month"
            value={month}
            onChange={(event) => setMonth(event.target.value)}
            className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
          />
          <button
            type="button"
            disabled={!data || loading}
            onClick={() => void exportCsv()}
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-3 py-2 text-sm font-semibold text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
          >
            <Download className="h-4 w-4" /> Exportar CSV
          </button>
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-500/40 bg-red-950/40 p-4 text-sm text-red-200">{error}</div>}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Horas trabalhadas', value: formatDuration(summary.workedSeconds) },
          { label: 'Jornada prevista', value: formatDuration(summary.scheduledSeconds) },
          { label: 'Saldo do banco', value: data?.days.some((day) => day.scheduleConfigured) ? formatDuration(summary.balanceSeconds, true) : '—' },
          { label: 'Jornadas em andamento', value: String(summary.openShifts) },
        ].map((item) => (
          <div key={item.label} className="rounded-xl border border-zinc-800 bg-[#111114] p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">{item.label}</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-white">{item.value}</p>
          </div>
        ))}
      </section>

      {!data?.schedules.length && (
        <div className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-950/20 p-4 text-sm text-amber-100">
          <ShieldCheck className="h-5 w-5 shrink-0" />
          Configure a jornada semanal de cada funcionária aprovada antes de usar os saldos de banco de horas.
        </div>
      )}

      <section className="rounded-2xl border border-zinc-800 bg-[#111114] p-5">
        <div className="mb-4 flex items-center gap-2">
          <Clock3 className="h-5 w-5 text-amber-400" />
          <h3 className="font-bold text-white">Trabalhado x previsto por dia</h3>
        </div>
        <div className="h-72 w-full">
          {loading ? (
            <div className="h-full animate-pulse rounded-xl bg-zinc-900" />
          ) : dailyChart.length ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyChart}>
                <CartesianGrid stroke="#27272a" strokeDasharray="3 3" />
                <XAxis dataKey="date" stroke="#a1a1aa" tick={{ fontSize: 10 }} />
                <YAxis stroke="#a1a1aa" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => [`${Number(value).toFixed(2)} h`, '']} />
                <Bar dataKey="previsto" name="Previsto" fill="#71717a" radius={[4, 4, 0, 0]} />
                <Bar dataKey="trabalhado" name="Trabalhado" fill="#dc2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-zinc-500">Sem marcações neste período.</div>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-[#111114] p-5">
        <h3 className="font-bold text-white">Jornada semanal das funcionárias</h3>
        <p className="mt-1 text-sm text-zinc-400">Defina a jornada prevista por dia. Zero significa folga; os valores são horas e aceitam quartos de hora.</p>
        {approvedAccounts.length === 0 ? (
          <p className="mt-4 rounded-lg bg-zinc-900 p-4 text-sm text-zinc-400">Nenhuma conta de funcionária aprovada foi encontrada.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {approvedAccounts.map((account) => {
              const saved = data?.schedules.find((schedule) => schedule.sellerAccessId === account.id);
              const minutes = scheduleInputs[account.id] || saved?.weeklyMinutesByDay || [0, 0, 0, 0, 0, 0, 0];
              return (
                <div key={account.id} className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-white">{account.name}</p>
                      <p className="text-xs text-zinc-500">{account.email}</p>
                    </div>
                    <button
                      type="button"
                      disabled={savingSchedule === account.id}
                      onClick={() => void saveSchedule(account)}
                      className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-60"
                    >
                      <Save className="h-4 w-4" />
                      {savingSchedule === account.id ? 'Salvando...' : 'Salvar jornada'}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
                    {WEEKDAYS.map((weekday, index) => (
                      <label key={weekday} className="space-y-1 text-xs text-zinc-400">
                        <span>{weekday} · horas</span>
                        <input
                          type="number"
                          min="0"
                          max="24"
                          step="0.25"
                          value={formatHoursInput(minutes[index] || 0)}
                          onChange={(event) => updateScheduleInput(account.id, index, event.target.value)}
                          className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-2 text-sm text-white"
                        />
                      </label>
                    ))}
                  </div>
                  <label className="mt-3 block max-w-xs space-y-1 text-xs text-zinc-400">
                    <span>Fuso horário IANA</span>
                    <input
                      value={timezoneInputs[account.id] || saved?.timezone || 'America/Sao_Paulo'}
                      onChange={(event) => setTimezoneInputs((current) => ({ ...current, [account.id]: event.target.value }))}
                      className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-2 text-sm text-white"
                    />
                  </label>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl border border-zinc-800 bg-[#111114]">
        <div className="border-b border-zinc-800 p-5">
          <h3 className="font-bold text-white">Registros e trilha de marcações</h3>
          <p className="mt-1 text-sm text-zinc-400">As correções só podem ser feitas pela proprietária, com motivo e histórico preservado.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-zinc-900/70 text-xs uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-3">Funcionária / data</th>
                <th className="px-4 py-3">Marcações</th>
                <th className="px-4 py-3">Trabalhado</th>
                <th className="px-4 py-3">Previsto</th>
                <th className="px-4 py-3">Saldo</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {(data?.days || []).map((day) => {
                const events = (eventsByDay.get(day.id) || []).slice().sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
                const timezone = data?.schedules.find((schedule: AttendanceSchedule) => schedule.sellerAccessId === day.sellerAccessId)?.timezone || day.timezone;
                const actual = getCurrentWorkedSeconds(day, now);
                return (
                  <tr key={day.id} className="align-top text-zinc-300">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-white">{day.employeeName}</p>
                      <p className="text-xs text-zinc-500">{safeDateLabel(day.date)}</p>
                    </td>
                    <td className="max-w-[280px] px-4 py-3 text-xs">
                      {events.map((event) => (
                        <p key={event.id} className="mb-1">
                          <span className="text-zinc-400">{EVENT_LABELS[event.type]}:</span>{' '}
                          <span className="font-mono">{formatTime(event.occurredAt, timezone)}</span>
                          {event.reason && <span className="block text-amber-300">Motivo: {event.reason}</span>}
                        </p>
                      ))}
                      {!events.length && <span className="text-zinc-500">Sem eventos</span>}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums">{formatDuration(actual)}</td>
                    <td className="px-4 py-3 font-mono tabular-nums">{day.scheduleConfigured ? formatDuration(day.scheduledSeconds) : '—'}</td>
                    <td className={`px-4 py-3 font-mono tabular-nums ${day.scheduleConfigured && day.balanceSeconds < 0 ? 'text-amber-300' : 'text-emerald-300'}`}>
                      {day.scheduleConfigured ? formatDuration(day.balanceSeconds, true) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-zinc-800 px-2 py-1 text-xs">{getStateLabel(day.state)}</span>
                      {day.correctionCount > 0 && <span className="ml-1 text-xs text-amber-300">{day.correctionCount} ajuste(s)</span>}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        disabled={day.state !== 'closed'}
                        onClick={() => openCorrection(day)}
                        className="rounded-md border border-zinc-700 px-2 py-1 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Corrigir
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!loading && !data?.days.length && (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-zinc-500">Nenhum registro neste mês.</td></tr>
              )}
              {loading && (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-zinc-500">Carregando registros protegidos...</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selectedDay && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="attendance-correction-title">
          <form onSubmit={(event) => void saveCorrection(event)} className="w-full max-w-md space-y-4 rounded-2xl border border-zinc-700 bg-[#111114] p-5 shadow-2xl">
            <div>
              <h3 id="attendance-correction-title" className="font-bold text-white">Corrigir total trabalhado</h3>
              <p className="mt-1 text-sm text-zinc-400">{selectedDay.employeeName} · {safeDateLabel(selectedDay.date)}</p>
            </div>
            <label className="block space-y-1 text-sm text-zinc-300">
              <span>Total correto (horas, até 24)</span>
              <input
                type="number"
                min="0"
                max="24"
                step="0.01"
                value={correctionHours}
                onChange={(event) => setCorrectionHours(event.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-white"
              />
            </label>
            <label className="block space-y-1 text-sm text-zinc-300">
              <span>Motivo obrigatório</span>
              <textarea
                minLength={10}
                maxLength={500}
                required
                value={correctionReason}
                onChange={(event) => setCorrectionReason(event.target.value)}
                className="min-h-24 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-white"
              />
            </label>
            <p className="text-xs text-amber-200">O valor original permanece na trilha de eventos e a correção será auditada.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSelectedDay(null)} className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300">Cancelar</button>
              <button type="submit" disabled={savingCorrection} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{savingCorrection ? 'Salvando...' : 'Salvar ajuste'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
