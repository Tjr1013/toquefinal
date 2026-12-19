import { AttendanceDay, AttendanceEvent, AttendancePunchType, AttendanceSchedule } from '../types/attendance';
import { addDaysISO, todayISO } from './financeEngine';
import { getExpectedMinutesForDate } from './attendanceEngine';

const STORAGE_KEY = 'toque_final_local_attendance_v1';
const DEFAULT_WEEKLY_MINUTES = [0, 480, 480, 480, 480, 480, 240]; // Seg-Sex 8h, Sáb 4h

export interface ImmutableAttendanceEvent extends AttendanceEvent {
  prevHash: string;
  hash: string;
  deviceLabel?: string;
  geolocation?: string;
  isSample?: boolean;
}

export interface AttendanceAdjustmentRequest {
  id: string;
  ownerId: string;
  dayId: string;
  date: string;
  employeeName: string;
  employeeEmail: string;
  requestedWorkedSeconds: number;
  currentWorkedSeconds: number;
  reason: string;
  status: 'pendente' | 'aprovado' | 'rejeitado';
  createdAt: string;
  reviewedAt?: string;
  reviewedByEmail?: string;
  reviewNotes?: string;
  isSample?: boolean;
}

export interface LocalAttendanceStore {
  days: AttendanceDay[];
  events: ImmutableAttendanceEvent[];
  schedules: AttendanceSchedule[];
  adjustments: AttendanceAdjustmentRequest[];
}

function emptyStore(): LocalAttendanceStore {
  return { days: [], events: [], schedules: [], adjustments: [] };
}

export function loadLocalAttendanceStore(): LocalAttendanceStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as Partial<LocalAttendanceStore>;
    return {
      days: Array.isArray(parsed.days) ? parsed.days : [],
      events: Array.isArray(parsed.events) ? parsed.events : [],
      schedules: Array.isArray(parsed.schedules) ? parsed.schedules : [],
      adjustments: Array.isArray(parsed.adjustments) ? parsed.adjustments : [],
    };
  } catch {
    return emptyStore();
  }
}

function persistStore(store: LocalAttendanceStore): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota failure safely
  }
}

async function computeChainHash(payload: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // fallback below
  }
  let h = 2166136261;
  for (let i = 0; i < payload.length; i += 1) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv_${(h >>> 0).toString(16).padStart(8, '0')}`;
}

export function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Navegador';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad/i.test(ua)) return 'iOS Mobile';
  if (/Android/i.test(ua)) return 'Android Mobile';
  if (/Windows/i.test(ua)) return 'Windows Desktop';
  if (/Mac/i.test(ua)) return 'macOS Desktop';
  return 'Web Browser';
}

export async function captureOptionalGeolocation(): Promise<string> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return '';
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(''), 3500);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        window.clearTimeout(timer);
        const lat = pos.coords.latitude.toFixed(5);
        const lng = pos.coords.longitude.toFixed(5);
        const acc = Math.round(pos.coords.accuracy || 0);
        resolve(`${lat}, ${lng} (±${acc}m)`);
      },
      () => {
        window.clearTimeout(timer);
        resolve('');
      },
      { enableHighAccuracy: false, timeout: 3000, maximumAge: 60000 }
    );
  });
}

function getOrDefaultSchedule(
  store: LocalAttendanceStore,
  ownerId: string,
  employeeKey: string,
  employeeName: string
): AttendanceSchedule {
  const existing = store.schedules.find(
    (s) =>
      s.sellerAccessId.toLowerCase() === employeeKey.toLowerCase() ||
      s.employeeName.toLowerCase() === employeeName.toLowerCase()
  );
  if (existing) return existing;
  return {
    id: `sch_${employeeKey.replace(/[^a-zA-Z0-9]/g, '_')}`,
    ownerId,
    sellerAccessId: employeeKey,
    employeeName,
    timezone: 'America/Sao_Paulo',
    weeklyMinutesByDay: [...DEFAULT_WEEKLY_MINUTES],
    configured: true,
  };
}

export async function recordImmutableLocalPunch(params: {
  ownerId: string;
  employeeKey: string;
  employeeName: string;
  punchType: Exclude<AttendancePunchType, 'owner_correction'>;
  geolocation?: string;
  deviceLabel?: string;
}): Promise<{ store: LocalAttendanceStore; event: ImmutableAttendanceEvent; day: AttendanceDay }> {
  const store = loadLocalAttendanceStore();
  const date = todayISO();
  const nowMs = Date.now();
  const occurredAt = new Date(nowMs).toISOString();
  const safeKey = params.employeeKey.trim().toLowerCase().replace(/[^a-z0-9@._-]/g, '_') || 'operadora';
  const dayId = `${safeKey}_${date}`;
  const schedule = getOrDefaultSchedule(store, params.ownerId, safeKey, params.employeeName);
  const scheduledSeconds = getExpectedMinutesForDate(date, schedule) * 60;

  let day = store.days.find((d) => d.id === dayId);
  if (!day) {
    day = {
      id: dayId,
      ownerId: params.ownerId,
      sellerAccessId: safeKey,
      employeeUid: safeKey,
      employeeName: params.employeeName,
      date,
      timezone: schedule.timezone,
      state: 'not_started',
      firstEntryAt: '',
      breakStartedAt: '',
      lastWorkStartedAt: '',
      closedAt: '',
      workedSeconds: 0,
      breakSeconds: 0,
      scheduledSeconds,
      balanceSeconds: -scheduledSeconds,
      correctionCount: 0,
      scheduleConfigured: schedule.configured,
    };
  }

  // Validate state transition strictly
  if (params.punchType === 'clock_in' && day.state !== 'not_started') {
    throw new Error('Entrada já registrada para o dia de hoje.');
  }
  if (params.punchType === 'break_start' && day.state !== 'working') {
    throw new Error('Só é possível iniciar intervalo quando estiver em jornada.');
  }
  if (params.punchType === 'break_end' && day.state !== 'on_break') {
    throw new Error('Você não está em intervalo no momento.');
  }
  if (params.punchType === 'clock_out' && day.state !== 'working') {
    throw new Error('Finalize o intervalo antes de registrar a saída.');
  }

  let nextWorked = day.workedSeconds;
  let nextBreak = day.breakSeconds;
  let nextState = day.state;
  let firstEntryAt = day.firstEntryAt;
  let breakStartedAt = day.breakStartedAt;
  let lastWorkStartedAt = day.lastWorkStartedAt;
  let closedAt = day.closedAt;

  if (params.punchType === 'clock_in') {
    firstEntryAt = occurredAt;
    lastWorkStartedAt = occurredAt;
    nextState = 'working';
  } else if (params.punchType === 'break_start') {
    const startMs = Date.parse(day.lastWorkStartedAt || occurredAt);
    if (Number.isFinite(startMs) && nowMs > startMs) {
      nextWorked += Math.floor((nowMs - startMs) / 1000);
    }
    breakStartedAt = occurredAt;
    lastWorkStartedAt = '';
    nextState = 'on_break';
  } else if (params.punchType === 'break_end') {
    const bStartMs = Date.parse(day.breakStartedAt || occurredAt);
    if (Number.isFinite(bStartMs) && nowMs > bStartMs) {
      nextBreak += Math.floor((nowMs - bStartMs) / 1000);
    }
    breakStartedAt = '';
    lastWorkStartedAt = occurredAt;
    nextState = 'working';
  } else if (params.punchType === 'clock_out') {
    const startMs = Date.parse(day.lastWorkStartedAt || occurredAt);
    if (Number.isFinite(startMs) && nowMs > startMs) {
      nextWorked += Math.floor((nowMs - startMs) / 1000);
    }
    lastWorkStartedAt = '';
    closedAt = occurredAt;
    nextState = 'closed';
  }

  const updatedDay: AttendanceDay = {
    ...day,
    state: nextState,
    firstEntryAt,
    breakStartedAt,
    lastWorkStartedAt,
    closedAt,
    workedSeconds: nextWorked,
    breakSeconds: nextBreak,
    scheduledSeconds,
    balanceSeconds: schedule.configured ? nextWorked - scheduledSeconds : 0,
    scheduleConfigured: schedule.configured,
  };

  const prevHash = store.events.length > 0 ? store.events[0].hash : 'GENESIS';
  const eventId = `evt_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const hashPayload = JSON.stringify({
    prevHash,
    id: eventId,
    dayId,
    employeeName: params.employeeName,
    type: params.punchType,
    occurredAt,
    workedAfter: nextWorked,
    device: params.deviceLabel || '',
    geo: params.geolocation || '',
  });
  const hash = await computeChainHash(hashPayload);

  const event: ImmutableAttendanceEvent = {
    id: eventId,
    ownerId: params.ownerId,
    sellerAccessId: safeKey,
    employeeUid: safeKey,
    employeeName: params.employeeName,
    dayId,
    date,
    type: params.punchType,
    occurredAt,
    prevHash,
    hash,
    deviceLabel: params.deviceLabel || detectDeviceLabel(),
    geolocation: params.geolocation || '',
  };

  const nextStore: LocalAttendanceStore = {
    ...store,
    days: [updatedDay, ...store.days.filter((d) => d.id !== dayId)],
    events: [event, ...store.events], // append-only (never edit or delete!)
    schedules: store.schedules.some((s) => s.sellerAccessId === schedule.sellerAccessId)
      ? store.schedules
      : [...store.schedules, schedule],
  };
  persistStore(nextStore);
  return { store: nextStore, event, day: updatedDay };
}

export function saveLocalAttendanceSchedule(input: {
  ownerId: string;
  sellerAccessId: string;
  employeeName: string;
  timezone: string;
  weeklyMinutesByDay: number[];
}): LocalAttendanceStore {
  const store = loadLocalAttendanceStore();
  const nextSchedule: AttendanceSchedule = {
    id: `sch_${input.sellerAccessId.replace(/[^a-zA-Z0-9]/g, '_')}`,
    ownerId: input.ownerId,
    sellerAccessId: input.sellerAccessId,
    employeeName: input.employeeName,
    timezone: input.timezone || 'America/Sao_Paulo',
    weeklyMinutesByDay: input.weeklyMinutesByDay,
    configured: true,
  };
  const nextStore: LocalAttendanceStore = {
    ...store,
    schedules: [
      nextSchedule,
      ...store.schedules.filter((s) => s.sellerAccessId !== input.sellerAccessId),
    ],
  };
  persistStore(nextStore);
  return nextStore;
}

export function submitLocalAdjustmentRequest(input: {
  ownerId: string;
  day: AttendanceDay;
  employeeEmail: string;
  requestedHours: number;
  reason: string;
}): LocalAttendanceStore {
  if (!Number.isFinite(input.requestedHours) || input.requestedHours < 0 || input.requestedHours > 24) {
    throw new Error('Total solicitado deve estar entre 0 e 24 horas.');
  }
  const cleanReason = input.reason.trim();
  if (cleanReason.length < 10) {
    throw new Error('Descreva o motivo do ajuste/abono com pelo menos 10 caracteres.');
  }
  const store = loadLocalAttendanceStore();
  const req: AttendanceAdjustmentRequest = {
    id: `adj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    ownerId: input.ownerId,
    dayId: input.day.id,
    date: input.day.date,
    employeeName: input.day.employeeName,
    employeeEmail: input.employeeEmail,
    requestedWorkedSeconds: Math.round(input.requestedHours * 3600),
    currentWorkedSeconds: input.day.workedSeconds,
    reason: cleanReason,
    status: 'pendente',
    createdAt: new Date().toISOString(),
  };
  const nextStore: LocalAttendanceStore = {
    ...store,
    adjustments: [req, ...store.adjustments],
  };
  persistStore(nextStore);
  return nextStore;
}

export async function reviewLocalAdjustmentRequest(input: {
  requestId: string;
  decision: 'aprovado' | 'rejeitado';
  reviewerEmail: string;
  reviewNotes?: string;
}): Promise<LocalAttendanceStore> {
  const store = loadLocalAttendanceStore();
  const req = store.adjustments.find((a) => a.id === input.requestId);
  if (!req) throw new Error('Solicitação de ajuste não encontrada.');
  if (req.status !== 'pendente') throw new Error('Esta solicitação já foi revisada.');

  const nowIso = new Date().toISOString();
  const updatedAdjustments = store.adjustments.map((a) =>
    a.id === input.requestId
      ? {
          ...a,
          status: input.decision,
          reviewedAt: nowIso,
          reviewedByEmail: input.reviewerEmail,
          reviewNotes: (input.reviewNotes || '').trim(),
        }
      : a
  );

  let nextDays = store.days;
  let nextEvents = store.events;

  if (input.decision === 'aprovado') {
    const day = store.days.find((d) => d.id === req.dayId);
    if (day) {
      const before = day.workedSeconds;
      const after = req.requestedWorkedSeconds;
      const updatedDay: AttendanceDay = {
        ...day,
        workedSeconds: after,
        balanceSeconds: day.scheduleConfigured ? after - day.scheduledSeconds : 0,
        correctionCount: day.correctionCount + 1,
      };
      nextDays = store.days.map((d) => (d.id === day.id ? updatedDay : d));

      const prevHash = store.events.length > 0 ? store.events[0].hash : 'GENESIS';
      const eventId = `evt_corr_${Date.now().toString(36)}`;
      const hash = await computeChainHash(
        JSON.stringify({
          prevHash,
          id: eventId,
          dayId: day.id,
          type: 'owner_correction',
          before,
          after,
          reason: req.reason,
          reviewer: input.reviewerEmail,
          occurredAt: nowIso,
        })
      );
      const correctionEvent: ImmutableAttendanceEvent = {
        id: eventId,
        ownerId: day.ownerId,
        sellerAccessId: day.sellerAccessId,
        employeeUid: day.employeeUid,
        employeeName: day.employeeName,
        dayId: day.id,
        date: day.date,
        type: 'owner_correction',
        occurredAt: nowIso,
        reason: `[Aprovado por ${input.reviewerEmail}] ${req.reason}`,
        beforeWorkedSeconds: before,
        afterWorkedSeconds: after,
        prevHash,
        hash,
        deviceLabel: 'Aprovação Conta Mestre',
      };
      nextEvents = [correctionEvent, ...store.events];
    }
  }

  const nextStore: LocalAttendanceStore = {
    ...store,
    days: nextDays,
    events: nextEvents,
    adjustments: updatedAdjustments,
  };
  persistStore(nextStore);
  return nextStore;
}

export async function verifyAttendanceChain(events: ImmutableAttendanceEvent[]): Promise<{
  valid: boolean;
  totalChecked: number;
}> {
  if (events.length === 0) return { valid: true, totalChecked: 0 };
  const chronological = [...events].reverse();
  for (let i = 1; i < chronological.length; i += 1) {
    if (chronological[i].prevHash !== chronological[i - 1].hash) {
      return { valid: false, totalChecked: chronological.length };
    }
  }
  return { valid: true, totalChecked: chronological.length };
}

export async function seedLocalAttendanceSample(ownerId: string): Promise<LocalAttendanceStore> {
  const store = loadLocalAttendanceStore();
  if (store.events.some((e) => e.isSample)) {
    return store;
  }
  const today = todayISO();
  const sampleEmployees = [
    { key: 'amanda.ribeiro@toquefinal', name: 'Amanda Ribeiro' },
    { key: 'beatriz.nogueira@toquefinal', name: 'Beatriz Nogueira' },
  ];

  const schedules: AttendanceSchedule[] = [...store.schedules];
  for (const emp of sampleEmployees) {
    if (!schedules.some((s) => s.sellerAccessId === emp.key)) {
      schedules.push({
        id: `sch_${emp.key.replace(/[^a-zA-Z0-9]/g, '_')}`,
        ownerId,
        sellerAccessId: emp.key,
        employeeName: emp.name,
        timezone: 'America/Sao_Paulo',
        weeklyMinutesByDay: [...DEFAULT_WEEKLY_MINUTES],
        configured: true,
      });
    }
  }

  const sampleDays: AttendanceDay[] = [];
  const sampleEvents: ImmutableAttendanceEvent[] = [];
  let prevHash = store.events.length > 0 ? store.events[0].hash : 'GENESIS';

  for (let back = 4; back >= 1; back -= 1) {
    const dStr = addDaysISO(today, -back);
    for (const [idx, emp] of sampleEmployees.entries()) {
      const dayId = `${emp.key}_${dStr}`;
      const workedSeconds = idx === 0 ? 8 * 3600 + 25 * 60 : 7 * 3600 + 50 * 60;
      const scheduledSeconds = 8 * 3600;
      const firstEntryAt = `${dStr}T12:00:00.000Z`;
      const closedAt = `${dStr}T21:15:00.000Z`;
      sampleDays.push({
        id: dayId,
        ownerId,
        sellerAccessId: emp.key,
        employeeUid: emp.key,
        employeeName: emp.name,
        date: dStr,
        timezone: 'America/Sao_Paulo',
        state: 'closed',
        firstEntryAt,
        breakStartedAt: '',
        lastWorkStartedAt: '',
        closedAt,
        workedSeconds,
        breakSeconds: 3600,
        scheduledSeconds,
        balanceSeconds: workedSeconds - scheduledSeconds,
        correctionCount: 0,
        scheduleConfigured: true,
      });

      const punches: Array<{ type: AttendancePunchType; ts: string }> = [
        { type: 'clock_in', ts: `${dStr}T12:00:00.000Z` },
        { type: 'break_start', ts: `${dStr}T16:00:00.000Z` },
        { type: 'break_end', ts: `${dStr}T17:00:00.000Z` },
        { type: 'clock_out', ts: `${dStr}T21:15:00.000Z` },
      ];
      for (const p of punches) {
        const evtId = `evt_seed_${emp.name.slice(0, 2).toLowerCase()}_${dStr}_${p.type}`;
        const hash = await computeChainHash(`${prevHash}|${evtId}|${p.ts}|${workedSeconds}`);
        sampleEvents.push({
          id: evtId,
          ownerId,
          sellerAccessId: emp.key,
          employeeUid: emp.key,
          employeeName: emp.name,
          dayId,
          date: dStr,
          type: p.type,
          occurredAt: p.ts,
          prevHash,
          hash,
          deviceLabel: 'Terminal PDV Loja',
          isSample: true,
        });
        prevHash = hash;
      }
    }
  }

  const pendingAdj: AttendanceAdjustmentRequest = {
    id: `adj_seed_001`,
    ownerId,
    dayId: sampleDays[0].id,
    date: sampleDays[0].date,
    employeeName: sampleDays[0].employeeName,
    employeeEmail: sampleDays[0].sellerAccessId,
    currentWorkedSeconds: sampleDays[0].workedSeconds,
    requestedWorkedSeconds: 8 * 3600 + 45 * 60,
    reason: 'Fechamento de vitrine VIP estendido em 20 minutos após o horário padrão.',
    status: 'pendente',
    createdAt: new Date().toISOString(),
    isSample: true,
  };

  const nextStore: LocalAttendanceStore = {
    days: [...sampleDays.filter((sd) => !store.days.some((d) => d.id === sd.id)), ...store.days],
    events: [...sampleEvents.reverse(), ...store.events],
    schedules,
    adjustments: store.adjustments.some((a) => a.id === pendingAdj.id)
      ? store.adjustments
      : [pendingAdj, ...store.adjustments],
  };
  persistStore(nextStore);
  return nextStore;
}

export function clearLocalAttendanceSample(): number {
  const store = loadLocalAttendanceStore();
  const sampleDayIds = new Set(
    store.events.filter((e) => e.isSample).map((e) => e.dayId)
  );
  const nextEvents = store.events.filter((e) => !e.isSample);
  const nextDays = store.days.filter((d) => !sampleDayIds.has(d.id));
  const nextAdjustments = store.adjustments.filter((a) => !a.isSample);
  const removed =
    (store.events.length - nextEvents.length) +
    (store.days.length - nextDays.length) +
    (store.adjustments.length - nextAdjustments.length);
  persistStore({
    ...store,
    days: nextDays,
    events: nextEvents,
    adjustments: nextAdjustments,
  });
  return removed;
}
