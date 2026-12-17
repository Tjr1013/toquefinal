import React, { useEffect, useMemo, useState } from 'react';
import { Clock3, Coffee, LogOut, Play, RotateCcw, ShieldCheck } from 'lucide-react';
import {
  getEmployeeAttendance,
  recordAttendancePunch,
} from '../lib/firestoreService';
import { formatDuration, summarizeAttendance } from '../lib/attendanceEngine';
import {
  AttendanceDay,
  AttendanceEvent,
  AttendancePunchType,
  EmployeeAttendanceData,
} from '../types/attendance';
import { auth } from '../lib/firebase';

interface EmployeeTimeClockProps {
  employeeName: string;
  onSignOut: () => Promise<void>;
}

const EVENT_LABELS: Record<AttendancePunchType, string> = {
  clock_in: 'Entrada',
  break_start: 'Início do intervalo',
  break_end: 'Retorno do intervalo',
  clock_out: 'Saída',
  owner_correction: 'Ajuste autorizado pela proprietária',
};

function formatTime(value: string, timezone: string): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: timezone,
  }).format(parsed);
}

function getNextAction(day: AttendanceDay | null): {
  action: Exclude<AttendancePunchType, 'owner_correction'>;
  label: string;
  icon: React.ReactNode;
} | null {
  if (!day || day.state === 'not_started') {
    return { action: 'clock_in', label: 'Registrar entrada', icon: <Play className="h-5 w-5" /> };
  }
  if (day.state === 'on_break') {
    return { action: 'break_end', label: 'Registrar retorno', icon: <RotateCcw className="h-5 w-5" /> };
  }
  if (day.state === 'closed') return null;
  return { action: 'break_start', label: 'Iniciar intervalo', icon: <Coffee className="h-5 w-5" /> };
}

function currentWorkedSeconds(day: AttendanceDay | null): number {
  return summarizeAttendance(day ? [day] : []).workedSeconds;
}

export function EmployeeTimeClock({ employeeName, onSignOut }: EmployeeTimeClockProps) {
  const [data, setData] = useState<EmployeeAttendanceData | null>(null);
  const [now, setNow] = useState(Date.now());
  const [loading, setLoading] = useState(true);
  const [savingAction, setSavingAction] = useState<AttendancePunchType | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = async () => {
    const next = await getEmployeeAttendance();
    setData(next);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    getEmployeeAttendance()
      .then((result) => {
        if (active) setData(result);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Não foi possível carregar o ponto.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const today = data?.today || null;
  const nextAction = getNextAction(today);
  const workedSeconds = useMemo(() => currentWorkedSeconds(today), [today, now]);
  const monthlySummary = useMemo(
    () => summarizeAttendance(data?.monthDays || [], now),
    [data?.monthDays, now]
  );
  const currentTime = data
    ? new Intl.DateTimeFormat('pt-BR', {
        dateStyle: 'full',
        timeStyle: 'short',
        timeZone: data.timezone,
      }).format(now)
    : '';

  const submitPunch = async (action: Exclude<AttendancePunchType, 'owner_correction'>) => {
    setSavingAction(action);
    setError(null);
    try {
      await recordAttendancePunch(action);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível registrar esta marcação.');
    } finally {
      setSavingAction(null);
    }
  };

  const signOut = async () => {
    try {
      await onSignOut();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível encerrar a sessão.');
    }
  };

  return (
    <main className="min-h-screen bg-[#09090B] px-4 py-8 text-zinc-100 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex items-center justify-between gap-4 rounded-2xl border border-zinc-800 bg-[#111114] p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-600 text-white">
              <Clock3 className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">Toque Final · Ponto</p>
              <h1 className="text-lg font-bold text-white">{employeeName}</h1>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-3 py-2 text-xs font-semibold text-zinc-300 hover:bg-zinc-800"
          >
            <LogOut className="h-4 w-4" />
            Sair
          </button>
        </header>

        {error && (
          <div role="alert" className="rounded-xl border border-red-500/40 bg-red-950/40 p-4 text-sm text-red-200">
            {error}
          </div>
        )}

        <section className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-zinc-800 bg-[#111114] p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Agora</p>
            <p className="mt-2 text-lg font-bold capitalize text-white">{currentTime || 'Carregando...'}</p>
            <p className="mt-2 text-sm text-zinc-400">
              {today?.state === 'working'
                ? 'Jornada em andamento'
                : today?.state === 'on_break'
                  ? 'Intervalo em andamento'
                  : today?.state === 'closed'
                    ? 'Jornada encerrada'
                    : 'Nenhuma entrada registrada hoje'}
            </p>
          </div>
          <div className="rounded-2xl border border-zinc-800 bg-[#111114] p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Trabalhado hoje</p>
            <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-amber-300">
              {formatDuration(workedSeconds)}
            </p>
            <p className="mt-2 text-sm text-zinc-400">
              Banco do mês: {data?.scheduleConfigured ? formatDuration(monthlySummary.balanceSeconds, true) : 'jornada não configurada'}
            </p>
          </div>
        </section>

        {!data?.scheduleConfigured && (
          <div className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-950/20 p-4 text-sm text-amber-100">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
            <p>A proprietária ainda não configurou sua jornada semanal. As marcações ficam registradas, mas o banco de horas só é calculado após essa configuração.</p>
          </div>
        )}

        <section className="rounded-2xl border border-zinc-800 bg-[#111114] p-5">
          <h2 className="text-base font-bold text-white">Marcação de hoje</h2>
          <p className="mt-1 text-sm text-zinc-400">Os horários são registrados pelo servidor e não podem ser alterados por esta tela.</p>
          {loading ? (
            <div className="mt-5 h-12 animate-pulse rounded-lg bg-zinc-800" />
          ) : nextAction ? (
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                disabled={savingAction !== null}
                onClick={() => void submitPunch(nextAction.action)}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-3 font-semibold text-white transition hover:bg-red-500 disabled:cursor-wait disabled:opacity-60"
              >
                {nextAction.icon}
                {savingAction === nextAction.action ? 'Registrando...' : nextAction.label}
              </button>
              {today?.state === 'working' && (
                <button
                  type="button"
                  disabled={savingAction !== null}
                  onClick={() => void submitPunch('clock_out')}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-zinc-700 px-5 py-3 font-semibold text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-60"
                >
                  <LogOut className="h-5 w-5" />
                  Registrar saída
                </button>
              )}
            </div>
          ) : (
            <p className="mt-5 rounded-lg border border-emerald-500/25 bg-emerald-950/20 p-4 text-sm font-medium text-emerald-200">
              Jornada encerrada. Para corrigir uma marcação, fale com a proprietária.
            </p>
          )}
        </section>

        <section className="rounded-2xl border border-zinc-800 bg-[#111114] p-5">
          <h2 className="text-base font-bold text-white">Registros de hoje</h2>
          <div className="mt-4 divide-y divide-zinc-800">
            {(data?.todayEvents || []).map((event: AttendanceEvent) => (
              <div key={event.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                <span className="text-zinc-300">{EVENT_LABELS[event.type]}</span>
                <span className="font-mono font-semibold tabular-nums text-white">
                  {formatTime(event.occurredAt, data?.timezone || 'America/Sao_Paulo')}
                </span>
              </div>
            ))}
            {!data?.todayEvents.length && (
              <p className="py-4 text-sm text-zinc-500">As marcações do dia aparecerão aqui.</p>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
