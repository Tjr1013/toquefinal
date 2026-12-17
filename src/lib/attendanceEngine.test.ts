import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatDuration,
  getCurrentWorkedSeconds,
  getExpectedMinutesForDate,
  summarizeAttendance,
} from './attendanceEngine';
import { AttendanceDay } from '../types/attendance';

const day: AttendanceDay = {
  id: 'seller_2026-03-16',
  ownerId: 'owner',
  sellerAccessId: 'seller',
  employeeUid: 'employee',
  employeeName: 'Ana',
  date: '2026-03-16',
  timezone: 'America/Sao_Paulo',
  state: 'closed',
  firstEntryAt: '2026-03-16T11:00:00.000Z',
  breakStartedAt: '',
  lastWorkStartedAt: '',
  closedAt: '2026-03-16T20:00:00.000Z',
  workedSeconds: 7 * 3600 + 30 * 60,
  breakSeconds: 3600,
  scheduledSeconds: 8 * 3600,
  balanceSeconds: -30 * 60,
  correctionCount: 0,
  scheduleConfigured: true,
};

test('formats signed hour-bank durations without rounding minutes', () => {
  assert.equal(formatDuration(8 * 3600 + 125), '08:02');
  assert.equal(formatDuration(-1800, true), '-00:30');
  assert.equal(formatDuration(3600, true), '+01:00');
});

test('gets a schedule duration from the ISO weekday slot', () => {
  const schedule = [0, 480, 480, 480, 480, 480, 0];
  assert.equal(getExpectedMinutesForDate('2026-03-16', schedule), 480);
  assert.equal(getExpectedMinutesForDate('invalid', schedule), 0);
});

test('includes only elapsed work for an open shift and aggregates bank balance', () => {
  const workingDay: AttendanceDay = {
    ...day,
    state: 'working',
    lastWorkStartedAt: '2026-03-16T10:00:00.000Z',
    workedSeconds: 3600,
  };
  assert.equal(getCurrentWorkedSeconds(workingDay, Date.parse('2026-03-16T10:30:00.000Z')), 5400);
  const totals = summarizeAttendance([day, workingDay], Date.parse('2026-03-16T10:30:00.000Z'));
  assert.equal(totals.workedSeconds, day.workedSeconds + 5400);
  assert.equal(totals.scheduledSeconds, day.scheduledSeconds * 2);
  assert.equal(totals.openShifts, 1);
});
