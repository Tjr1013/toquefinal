import { AttendanceDay, AttendanceSchedule } from '../types/attendance';

export interface AttendanceSummary {
  workedSeconds: number;
  scheduledSeconds: number;
  balanceSeconds: number;
  overtimeSeconds: number;
  deficitSeconds: number;
  openShifts: number;
}

export function formatDuration(seconds: number, includeSign = false): string {
  const sign = seconds < 0 ? '-' : includeSign ? '+' : '';
  const absoluteSeconds = Math.abs(Math.trunc(seconds));
  const hours = Math.floor(absoluteSeconds / 3600);
  const minutes = Math.floor((absoluteSeconds % 3600) / 60);
  return `${sign}${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function getExpectedMinutesForDate(
  date: string,
  schedule: AttendanceSchedule | number[]
): number {
  const weeklyMinutes = Array.isArray(schedule) ? schedule : schedule.weeklyMinutesByDay;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || weeklyMinutes.length !== 7) return 0;
  const weekday = new Date(`${date}T12:00:00.000Z`).getUTCDay();
  const minutes = weeklyMinutes[weekday];
  return Number.isInteger(minutes) && minutes >= 0 && minutes <= 1440 ? minutes : 0;
}

export function getCurrentWorkedSeconds(day: AttendanceDay, now = Date.now()): number {
  if (day.state !== 'working' || !day.lastWorkStartedAt) return day.workedSeconds;
  const startedAt = Date.parse(day.lastWorkStartedAt);
  if (!Number.isFinite(startedAt) || now < startedAt) return day.workedSeconds;
  return day.workedSeconds + Math.floor((now - startedAt) / 1000);
}

export function summarizeAttendance(
  days: AttendanceDay[],
  now = Date.now()
): AttendanceSummary {
  const summary = days.reduce(
    (totals, day) => {
      const workedSeconds = getCurrentWorkedSeconds(day, now);
      const bankedBalanceSeconds = day.scheduleConfigured
        ? workedSeconds - day.scheduledSeconds
        : 0;
      return {
        workedSeconds: totals.workedSeconds + workedSeconds,
        scheduledSeconds: totals.scheduledSeconds + day.scheduledSeconds,
        balanceSeconds: totals.balanceSeconds + bankedBalanceSeconds,
        overtimeSeconds:
          totals.overtimeSeconds + (day.scheduleConfigured ? Math.max(0, bankedBalanceSeconds) : 0),
        deficitSeconds:
          totals.deficitSeconds + (day.scheduleConfigured ? Math.max(0, -bankedBalanceSeconds) : 0),
        openShifts: totals.openShifts + (day.state === 'closed' || day.state === 'not_started' ? 0 : 1),
      };
    },
    {
      workedSeconds: 0,
      scheduledSeconds: 0,
      balanceSeconds: 0,
      overtimeSeconds: 0,
      deficitSeconds: 0,
      openShifts: 0,
    }
  );
  return summary;
}
