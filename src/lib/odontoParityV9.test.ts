import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildImmutableAuditRecord,
  canonicalizeJson,
  verifyAuditChainIntegrity,
} from './auditEngine';
import {
  buildBackupRetention321Summary,
  evaluateBackupHealth,
  MULTI_YEAR_RETENTION_DAYS,
} from './backupRetention';
import {
  buildAgingList,
  calculateBreakEven,
  calculateGMROI,
  roundCurrency,
} from './executiveFinanceMetrics';

test('executiveFinanceMetrics handles valid numbers, NaN, zero denominators, and invalid dates safely', () => {
  assert.equal(roundCurrency(10.005), 10.01);
  assert.equal(roundCurrency(Number.NaN), 0);

  assert.equal(calculateBreakEven(15000, 0.4), 37500);
  assert.equal(calculateBreakEven(15000, 0), 0);
  assert.equal(calculateBreakEven(-100, 0.4), 0);

  assert.equal(calculateGMROI(32000, 16000), 2);
  assert.equal(calculateGMROI(32000, 0), 0);
  assert.equal(calculateGMROI(Number.NaN, 1000), 0);

  const ref = new Date('2026-12-18T12:00:00Z');
  const aging = buildAgingList(
    [
      { amount: 100, dueDateIso: '2026-12-10' }, // 8d -> d1_15
      { amount: 200, dueDateIso: '2026-11-28' }, // 20d -> d16_30
      { amount: 300, dueDateIso: '2026-11-05' }, // 43d -> d31_60
      { amount: 400, dueDateIso: '2026-09-01' }, // 108d -> d60_plus
      { amount: 500, dueDateIso: '2026-12-25' }, // future -> ignored
      { amount: 600, dueDateIso: '2026-02-31' }, // invalid calendar date -> ignored
      { amount: -50, dueDateIso: '2026-11-01' }, // negative -> ignored
      { amount: Number.NaN, dueDateIso: '2026-11-01' }, // NaN -> ignored
    ],
    ref
  );

  assert.equal(aging.d1_15, 100);
  assert.equal(aging.d16_30, 200);
  assert.equal(aging.d31_60, 300);
  assert.equal(aging.d60_plus, 400);
  assert.equal(aging.totalOverdue, 1000);
  assert.equal(aging.countOverdue, 4);
});

test('backupRetention guards against missing, invalid, and future timestamps', () => {
  const now = new Date('2026-12-18T12:00:00Z').getTime();

  assert.equal(evaluateBackupHealth(null, MULTI_YEAR_RETENTION_DAYS, now).status, 'critical');
  assert.equal(evaluateBackupHealth('not-a-date', MULTI_YEAR_RETENTION_DAYS, now).status, 'critical');
  assert.equal(
    evaluateBackupHealth(new Date(now + 10 * 60_000).toISOString(), MULTI_YEAR_RETENTION_DAYS, now).status,
    'critical'
  );

  assert.equal(
    evaluateBackupHealth(new Date(now - 6 * 3600_000).toISOString(), MULTI_YEAR_RETENTION_DAYS, now).status,
    'ok'
  );
  assert.equal(
    evaluateBackupHealth(new Date(now - 36 * 3600_000).toISOString(), MULTI_YEAR_RETENTION_DAYS, now).status,
    'warning'
  );
  assert.equal(
    evaluateBackupHealth(new Date(now - 72 * 3600_000).toISOString(), MULTI_YEAR_RETENTION_DAYS, now).status,
    'critical'
  );

  const summary = buildBackupRetention321Summary(new Date(now - 3600_000).toISOString(), true, true, now);
  assert.equal(summary.length, 3);
  assert.equal(summary[2].retentionDays, 1825);
  assert.ok(summary.every((s) => s.status === 'ok'));
});

test('auditEngine builds canonical SHA-256 hash chain and detects tampering', async () => {
  assert.equal(canonicalizeJson({ b: 2, a: 1 }), canonicalizeJson({ a: 1, b: 2 }));

  const r1 = await buildImmutableAuditRecord({
    timestamp: '2026-12-18T10:00:00.000Z',
    actorId: 'usr-1',
    actorEmail: 'tarcisiodmt@gmail.com',
    action: 'CRIAR_VENDA',
    targetType: 'sales',
    targetId: 'PDV-001',
    after: { total: 450 },
  });
  const r2 = await buildImmutableAuditRecord({
    timestamp: '2026-12-18T10:05:00.000Z',
    actorId: 'usr-1',
    actorEmail: 'tarcisiodmt@gmail.com',
    action: 'BAIXA_PARCELA',
    targetType: 'installments',
    targetId: 'INST-009',
    after: { paid: 200 },
    previousHash: r1.hash,
  });

  const ok = await verifyAuditChainIntegrity([r1, r2]);
  assert.equal(ok.valid, true);
  assert.equal(ok.checkedCount, 2);
  assert.equal(ok.chainHeadHash, r2.hash);

  const tampered = [{ ...r1, after: { total: 9999 } }, r2];
  const bad = await verifyAuditChainIntegrity(tampered);
  assert.equal(bad.valid, false);
  assert.equal(bad.brokenAtIndex, 0);
});
