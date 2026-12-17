import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeDailyComparativeSeries,
  computeMonthlyYoYComparison,
  computeMultiYearComparisonTable,
} from './financeEngine';
import { FinancialTransaction } from '../types/finance';

function revenue(date: string, amount: number): FinancialTransaction {
  return {
    id: `${date}-${amount}`,
    ownerId: 'test-owner',
    type: 'receita',
    costType: 'variavel',
    category: 'venda',
    description: 'Venda de teste',
    counterparty: '',
    accountId: '',
    noteId: '',
    installmentId: '',
    amount,
    dueDate: date,
    paidDate: date,
    status: 'pago',
  };
}

function yearBefore(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const previous = new Date(year - 1, month - 1, day);
  return `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, '0')}-${String(previous.getDate()).padStart(2, '0')}`;
}

test('daily comparison reports same-day revenue and ticket from direct sales', () => {
  const points = computeDailyComparativeSeries({
    notes: [],
    installments: [],
    transactions: [revenue('2025-03-10', 300), revenue('2024-03-10', 200)],
    days: 7,
    referenceDate: '2025-03-10',
  });
  const point = points.find((item) => item.date === '2025-03-10');

  assert.ok(point);
  assert.equal(point.currentRevenue, 300);
  assert.equal(point.prevYearRevenue, 200);
  assert.equal(point.avgTicketDay, 300);
  assert.equal(point.prevYearAvgTicketDay, 200);
});

test('monthly comparison aligns the current month through the same day last year', () => {
  const rows = computeMonthlyYoYComparison({
    notes: [],
    installments: [],
    transactions: [
      revenue('2025-03-10', 200),
      revenue('2025-03-11', 900),
      revenue('2024-03-10', 100),
      revenue('2024-03-11', 800),
    ],
    baseYear: 2025,
    referenceDate: '2025-03-10',
  });
  const march = rows.find((item) => item.monthIndex === 3);

  assert.ok(march);
  assert.equal(march.currentRevenue, 200);
  assert.equal(march.prevYearRevenue, 100);
});

test('annual comparison excludes future dates and aligns prior-year revenue to the same date', () => {
  const currentDate = new Date();
  const yearToDate = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}-${String(currentDate.getDate()).padStart(2, '0')}`;
  const nextDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate() + 1);
  const afterYearToDate = `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}-${String(nextDate.getDate()).padStart(2, '0')}`;
  const previousDate = yearBefore(yearToDate);
  const currentYear = currentDate.getFullYear();
  const rows = computeMultiYearComparisonTable({
    notes: [],
    installments: [],
    transactions: [
      revenue(yearToDate, 150),
      revenue(afterYearToDate, 900),
      revenue(previousDate, 100),
    ],
  });
  const currentYearRow = rows.find((item) => item.year === currentYear);

  assert.ok(currentYearRow);
  assert.equal(currentYearRow.revenuePaid, 150);
  assert.equal(currentYearRow.yoyRevenueDeltaPct, 50);
});

test('multi-year comparison does not invent a year-over-year delta when the prior year is missing', () => {
  const rows = computeMultiYearComparisonTable({
    notes: [],
    installments: [],
    transactions: [revenue('2001-06-01', 100), revenue('2003-06-01', 300)],
  });
  const yearWithGap = rows.find((item) => item.year === 2003);

  assert.ok(yearWithGap);
  assert.equal(yearWithGap.yoyRevenueDeltaPct, null);
});
