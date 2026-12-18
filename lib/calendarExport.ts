import { BoutiqueAppointment } from '../types/finance';

function formatIcsUtcTimestamp(dateStr: string, timeStr: string, addMinutes = 0): string {
  const [y, m, d] = (dateStr || '2026-01-01').split('-').map(Number);
  const [hh, mm] = (timeStr || '14:00').split(':').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1, hh || 14, mm || 0, 0);
  dt.setMinutes(dt.getMinutes() + addMinutes);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}T${pad(dt.getHours())}${pad(dt.getMinutes())}00`;
}

export function buildGoogleCalendarUrl(
  apt: BoutiqueAppointment,
  businessName: string
): string {
  const start = formatIcsUtcTimestamp(apt.date, apt.startTime, 0);
  const end = formatIcsUtcTimestamp(apt.date, apt.startTime, apt.durationMinutes || 45);
  const title = `${businessName} — Atendimento VIP: ${apt.clientName}`;
  const details = [
    `Serviço / Look: ${apt.serviceType}`,
    `Consultora: ${apt.sellerName}`,
    apt.clientWhatsapp ? `WhatsApp: ${apt.clientWhatsapp}` : '',
    apt.notes ? `Observações: ${apt.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${start}/${end}`,
    details,
    location: businessName,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function downloadAppointmentIcs(
  apt: BoutiqueAppointment,
  businessName: string
): void {
  const start = formatIcsUtcTimestamp(apt.date, apt.startTime, 0);
  const end = formatIcsUtcTimestamp(apt.date, apt.startTime, apt.durationMinutes || 45);
  const stamp = formatIcsUtcTimestamp(
    new Date().toISOString().slice(0, 10),
    new Date().toTimeString().slice(0, 5)
  );
  const escapeIcs = (s: string) =>
    (s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

  const icsLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Gestao Toque Final//Atendimento VIP//PT-BR',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:atendimento-${apt.id}@toquefinalboutique.local`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${escapeIcs(`${businessName} · Atendimento: ${apt.clientName}`)}`,
    `LOCATION:${escapeIcs(businessName)}`,
    `DESCRIPTION:${escapeIcs(
      `Consultora: ${apt.sellerName} | Atendimento: ${apt.serviceType} | WhatsApp: ${apt.clientWhatsapp || 'N/D'}`
    )}`,
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([icsLines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Atendimento_${apt.clientName.replace(/[^a-z0-9]+/gi, '_')}_${apt.date}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
