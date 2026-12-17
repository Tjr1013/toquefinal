import assert from 'node:assert/strict';
import test from 'node:test';
import { applyClockAction, ClockDayState } from './attendanceLogic.js';

const start = '2026-03-16T12:00:00.000Z';

test('records entry, breaks, return and exit as a valid state sequence', () => {
  let state = applyClockAction(null, 'clock_in', start).day;
  state = applyClockAction(state, 'break_start', '2026-03-16T16:00:00.000Z').day;
  assert.equal(state.workedSeconds, 4 * 3600);
  state = applyClockAction(state, 'break_end', '2026-03-16T16:45:00.000Z').day;
  assert.equal(state.breakSeconds, 45 * 60);
  state = applyClockAction(state, 'clock_out', '2026-03-16T21:00:00.000Z').day;
  assert.equal(state.state, 'closed');
  assert.equal(state.workedSeconds, 8 * 3600 + 15 * 60);
});

test('rejects duplicate or out-of-order punches without mutating the previous day', () => {
  const working: ClockDayState = {
    state: 'working',
    firstEntryAt: start,
    breakStartedAt: '',
    lastWorkStartedAt: start,
    closedAt: '',
    workedSeconds: 0,
    breakSeconds: 0,
  };
  assert.throws(() => applyClockAction(working, 'clock_in', start), /Já existe/);
  assert.throws(() => applyClockAction(working, 'break_end', start), /Não há intervalo/);
  assert.throws(() => applyClockAction(working, 'clock_out', '2026-03-17T07:00:01.000Z'), /18 horas/);
  assert.equal(working.state, 'working');
});
