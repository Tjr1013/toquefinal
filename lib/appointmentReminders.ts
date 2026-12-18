import type { BoutiqueAppointment } from '../types/finance';
import { addDaysISO, todayISO } from './financeEngine';

export interface BoutiqueReminderPreset {
  id: string;
  label: string;
  template: string;
}

export const BOUTIQUE_REMINDER_PRESETS: BoutiqueReminderPreset[] = [
  {
    id: 'confirmacao_atendimento',
    label: 'Confirmação Padrão de Atendimento',
    template:
      'Olá {primeiro_nome}! Aqui é da {loja}. Confirmamos seu atendimento em {data} às {hora} ({servico} com {vendedora}). Responda SIM para confirmar ou nos avise se precisar ajustar o horário!',
  },
  {
    id: 'lembrete_vespera_24h',
    label: 'Lembrete de Véspera (24h Antes)',
    template:
      'Oi {primeiro_nome}, tudo bem? Passando para lembrar do seu horário amanhã ({data}) às {hora} na {loja}, com seleção especial preparada pela consultora {vendedora}. Te esperamos!',
  },
  {
    id: 'pecas_separadas_48h',
    label: 'Pré-Atendimento 48h (Peças Separadas)',
    template:
      'Olá {primeiro_nome}! Já estamos separando looks exclusivos no seu manequim para o atendimento de {data} às {hora} na {loja}. Caso tenha preferência de cor ou ocasião, me responda por aqui!',
  },
];

export const DEFAULT_BOUTIQUE_REMINDER_TEMPLATE = BOUTIQUE_REMINDER_PRESETS[0].template;

export type DueReminderReason = 'mesmo_dia' | 'vespera' | 'antecedencia_48h';

export interface DueBoutiqueReminder {
  appointment: BoutiqueAppointment;
  dedupeKey: string;
  reason: DueReminderReason;
  reasonLabel: string;
  hoursUntil: number;
  message: string;
}

export function buildBoutiqueReminderStorageKey(scopeId: string): string {
  return `toque-final:wa-eve-sent:${scopeId || 'default'}`;
}

export function buildEveReminderDedupeKey(
  scopeId: string,
  appointment: Pick<BoutiqueAppointment, 'id' | 'date' | 'startTime'>
): string {
  return `${scopeId}:${appointment.id}:${appointment.date}:${appointment.startTime || '00:00'}`;
}

export function loadDispatchedEveReminderKeys(scopeId: string): Set<string> {
  if (typeof localStorage === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(buildBoutiqueReminderStorageKey(scopeId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string' && v.length > 0));
  } catch {
    return new Set();
  }
}

export function persistDispatchedEveReminderKeys(scopeId: string, keys: Iterable<string>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const unique = Array.from(new Set(keys)).slice(-300);
    localStorage.setItem(buildBoutiqueReminderStorageKey(scopeId), JSON.stringify(unique));
  } catch {
    // Ignore storage restrictions
  }
}

export function renderBoutiqueReminderMessage(
  template: string,
  apt: Pick<
    BoutiqueAppointment,
    'clientName' | 'date' | 'startTime' | 'serviceType' | 'roomLabel' | 'sellerName'
  >,
  businessName: string
): string {
  const dateBR = /^\d{4}-\d{2}-\d{2}$/.test(apt.date || '')
    ? apt.date.split('-').reverse().join('/')
    : apt.date || '';
  const firstName = (apt.clientName || 'Cliente').trim().split(/\s+/)[0] || 'Cliente';
  return (template || DEFAULT_BOUTIQUE_REMINDER_TEMPLATE)
    .replace(/\{primeiro_nome\}/gi, firstName)
    .replace(/\{cliente\}/gi, apt.clientName || 'Cliente')
    .replace(/\{loja\}/gi, businessName || 'Toque Final Boutique')
    .replace(/\{data\}/gi, dateBR)
    .replace(/\{hora\}/gi, apt.startTime || '')
    .replace(/\{servico\}/gi, apt.serviceType || 'Consultoria de Estilo')
    .replace(/\{provador\}/gi, apt.roomLabel || 'Balcão Principal')
    .replace(/\{vendedora\}/gi, apt.sellerName || 'Consultora Toque Final');
}

export function selectDueEveBoutiqueReminders(params: {
  appointments: BoutiqueAppointment[];
  businessName: string;
  scopeId?: string;
  template?: string;
  dispatchedKeys?: Set<string>;
  includeAlreadySent?: boolean;
}): DueBoutiqueReminder[] {
  const {
    appointments,
    businessName,
    scopeId = 'boutique',
    template = DEFAULT_BOUTIQUE_REMINDER_TEMPLATE,
    dispatchedKeys = new Set(),
    includeAlreadySent = false,
  } = params;

  const today = todayISO();
  const tomorrow = addDaysISO(today, 1);
  const afterTomorrow = addDaysISO(today, 2);
  const nowMs = Date.now();

  const due: DueBoutiqueReminder[] = [];

  for (const apt of appointments) {
    if (apt.status === 'cancelado' || apt.status === 'concluido' || apt.status === 'faltou') continue;
    if (!apt.date || apt.date < today || apt.date > afterTomorrow) continue;

    const dedupeKey = buildEveReminderDedupeKey(scopeId, apt);
    if (!includeAlreadySent && dispatchedKeys.has(dedupeKey)) continue;

    const isoTime = apt.startTime && /^\d{2}:\d{2}$/.test(apt.startTime) ? apt.startTime : '10:00';
    const targetMs = new Date(`${apt.date}T${isoTime}:00`).getTime();
    const hoursUntil = Number.isFinite(targetMs)
      ? Math.max(0, Math.round((targetMs - nowMs) / 3_600_000))
      : 24;

    let reason: DueReminderReason = 'antecedencia_48h';
    let reasonLabel = 'Em 48 horas';
    if (apt.date === today) {
      reason = 'mesmo_dia';
      reasonLabel = 'Hoje';
    } else if (apt.date === tomorrow) {
      reason = 'vespera';
      reasonLabel = 'Véspera (Amanhã)';
    }

    due.push({
      appointment: apt,
      dedupeKey,
      reason,
      reasonLabel,
      hoursUntil,
      message: renderBoutiqueReminderMessage(template, apt, businessName),
    });
  }

  return due.sort((a, b) =>
    `${a.appointment.date}T${a.appointment.startTime}`.localeCompare(
      `${b.appointment.date}T${b.appointment.startTime}`
    )
  );
}
