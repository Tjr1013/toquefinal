import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeStructuralFinanceSummary,
  DEFAULT_STRUCTURAL_SETTINGS,
  resolveStructuralSettings,
} from './structuralFinance';

test('computeStructuralFinanceSummary calculates fixed costs, break-even, and suggested goals', () => {
  const summary = computeStructuralFinanceSummary(DEFAULT_STRUCTURAL_SETTINGS, 176, 2, 26);
  assert.equal(summary.totalFixedMonthlyBRL, 16000);
  assert.ok(summary.fixedCostPerHourBRL > 90 && summary.fixedCostPerHourBRL < 92);
  assert.ok(summary.breakEvenRevenueBRL > 30000);
  assert.ok(summary.suggestedIdealGoalBRL > summary.suggestedMinSurvivalGoalBRL);
  assert.ok(summary.suggestedStretchGoalBRL > summary.suggestedIdealGoalBRL);
  assert.equal(summary.isHealthyStructure, true);
});

test('resolveStructuralSettings sanitizes invalid saved values and clamps percentages', () => {
  const resolved = resolveStructuralSettings({
    uid: 'u1',
    email: 'owner@test.com',
    displayName: 'Owner',
    businessName: 'Toque Final',
    alertMinDays: 30,
    alertMaxDays: 45,
    defaultInterestRate: 2,
    structuralSettings: {
      ...DEFAULT_STRUCTURAL_SETTINGS,
      rentBRL: -500,
      taxPercent: 180,
      estimatedCmvPercent: Number.NaN,
    },
  });
  assert.equal(resolved.rentBRL, 0);
  assert.equal(resolved.taxPercent, 100);
  assert.equal(resolved.estimatedCmvPercent, DEFAULT_STRUCTURAL_SETTINGS.estimatedCmvPercent);
});

test('computeStructuralFinanceSummary flags unhealthy high-deduction margin structure', () => {
  const summary = computeStructuralFinanceSummary(
    {
      ...DEFAULT_STRUCTURAL_SETTINGS,
      estimatedCmvPercent: 65,
      taxPercent: 15,
      avgCommissionPercent: 8,
    },
    176,
    2,
    26
  );
  assert.equal(summary.isHealthyStructure, false);
  assert.ok(summary.contributionMarginPercent < 25);
});
