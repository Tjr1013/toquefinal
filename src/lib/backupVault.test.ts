import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BoutiqueVaultCounts,
  buildSanitizedDevBackupPayload,
  inspectBackupRestoreCandidate,
  inspectBrowserMemoryStorage,
  recordBoutiqueCheckpoint,
} from './backupVault';
import {
  buildLocalSeedState,
  clearSampleModelState,
  countSampleModelRecords,
  getSeedVerificationCounts,
  normalizeLocalBoutiqueState,
} from './localBoutiqueStore';

const counts: BoutiqueVaultCounts = {
  clients: 1,
  products: 2,
  notes: 0,
  installments: 0,
  accounts: 0,
  transactions: 0,
  appointments: 0,
  consignments: 0,
  sellers: 1,
};

test('checkpoint storage failures are reported instead of returning success-shaped data', async () => {
  const previousDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: () => null,
      setItem: () => {
        const error = new Error('Storage full');
        error.name = 'QuotaExceededError';
        throw error;
      },
    },
  });

  try {
    await assert.rejects(
      recordBoutiqueCheckpoint('owner-1', counts),
      /armazenamento local está cheio/i
    );
  } finally {
    if (previousDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', previousDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, 'localStorage');
    }
  }
});

test('sanitized dev backup strips all PII, cost prices, bank balances, notes, and audit logs', async () => {
  const base = normalizeLocalBoutiqueState(null, 'owner-1', 'tarcisiodmt@gmail.com', 'Tarcisio');
  const seeded = buildLocalSeedState(base, 'owner-1');
  const sanitized = await buildSanitizedDevBackupPayload({
    state: seeded,
    businessName: 'Toque Final Boutique',
    exportedByRole: 'Vendedora',
  });

  assert.equal(sanitized.schema, 'toque-final-dev-backup-v1');
  assert.equal(sanitized.securityLevel, 'sanitizado_desenvolvimento');
  assert.ok(sanitized.integritySha256.length === 64);
  assert.ok(sanitized.data.clientsAnonymized.length >= 3);
  assert.ok(sanitized.data.products.length >= 3);
  assert.ok(sanitized.data.products.every((p) => p.costPrice === 0));

  const serialized = JSON.stringify(sanitized);
  assert.equal(serialized.includes('312.445.890-12'), false);
  assert.equal(serialized.includes('fernanda.costa@email.com'), false);
  assert.equal(serialized.includes('Fernanda Albuquerque'), false);
  assert.equal(serialized.includes('Banco Itaú Empresas'), false);
});

test('inspectBackupRestoreCandidate rejects sanitized dev backups from overwriting production data', async () => {
  const base = normalizeLocalBoutiqueState(null, 'owner-1', 'tarcisiodmt@gmail.com', 'Tarcisio');
  const seeded = buildLocalSeedState(base, 'owner-1');
  const sanitized = await buildSanitizedDevBackupPayload({
    state: seeded,
    businessName: 'Toque Final Boutique',
    exportedByRole: 'Vendedora',
  });

  await assert.rejects(
    inspectBackupRestoreCandidate({
      rawText: JSON.stringify(sanitized),
      currentBusinessName: 'Toque Final Boutique',
      currentOwnerEmail: 'tarcisiodmt@gmail.com',
      currentState: seeded,
    }),
    /backup de desenvolvimento sanitizado/i
  );
});

test('inspectBrowserMemoryStorage detects structural anomalies like orphan installments and duplicate codes', () => {
  const base = normalizeLocalBoutiqueState(null, 'owner-1', 'tarcisiodmt@gmail.com', 'Tarcisio');
  const report = inspectBrowserMemoryStorage({
    ...base,
    clients: [
      {
        id: 'c1',
        ownerId: 'owner-1',
        recordCode: 'TF-900',
        name: 'Cliente A',
        cpfCnpj: '',
        whatsapp: '',
        email: '',
        birthDate: '',
        address: '',
        preferredSize: 'M',
        preferredStyle: '',
        measurements: '',
        creditLimit: 1000,
        status: 'ativo',
        notes: '',
      },
      {
        id: 'c2',
        ownerId: 'owner-1',
        recordCode: 'TF-900',
        name: 'Cliente B',
        cpfCnpj: '',
        whatsapp: '',
        email: '',
        birthDate: '',
        address: '',
        preferredSize: 'P',
        preferredStyle: '',
        measurements: '',
        creditLimit: 1000,
        status: 'ativo',
        notes: '',
      },
    ],
    installments: [
      {
        id: 'i-orphan',
        ownerId: 'owner-1',
        noteId: 'missing-note',
        clientName: 'Cliente A',
        openingDate: '2026-01-01',
        installmentNumber: 1,
        totalInstallments: 1,
        amount: 200,
        paidAmount: 0,
        dueDate: '2026-02-01',
        paidDate: '',
        status: 'pendente',
        notes: '',
      },
    ],
  });

  assert.equal(report.anomalies.duplicateRecordCodes, 1);
  assert.equal(report.anomalies.orphanInstallments, 1);
  assert.equal(report.healthStatus, 'critico');
});

test('clearSampleModelState deletes sample demonstration data while preserving real store records', () => {
  const base = normalizeLocalBoutiqueState(null, 'owner-1', 'tarcisiodmt@gmail.com', 'Tarcisio');
  const seeded = buildLocalSeedState(base, 'owner-1');
  seeded.clients.push({
    id: 'real-cli-1',
    ownerId: 'owner-1',
    recordCode: 'REAL-777',
    name: 'Cliente Real Produção',
    cpfCnpj: '',
    whatsapp: '(11) 99999-1234',
    email: 'real@boutique.com',
    birthDate: '',
    address: '',
    preferredSize: 'G',
    preferredStyle: 'Casual',
    measurements: '',
    creditLimit: 4000,
    status: 'vip',
    notes: 'Manter sempre',
  });

  assert.ok(countSampleModelRecords(seeded) > 0);
  const { nextState, removedCount } = clearSampleModelState(seeded);
  assert.ok(removedCount > 0);
  assert.equal(countSampleModelRecords(nextState), 0);
  assert.equal(nextState.clients.length, 1);
  assert.equal(nextState.clients[0].recordCode, 'REAL-777');
});

test('buildLocalSeedState is idempotent and populates non-zero counters across all core modules', () => {
  const base = normalizeLocalBoutiqueState(null, 'owner-1', 'tarcisiodmt@gmail.com', 'Tarcisio');
  const first = buildLocalSeedState(base, 'owner-1');
  const counts1 = getSeedVerificationCounts(first);

  assert.ok(counts1.clients > 0);
  assert.ok(counts1.products > 0);
  assert.ok(counts1.stockUnits > 0);
  assert.ok(counts1.notes > 0);
  assert.ok(counts1.installments > 0);
  assert.ok(counts1.saleRecords > 0);
  assert.ok(counts1.receipts > 0);
  assert.ok(counts1.consignments > 0);
  assert.ok(counts1.quotes > 0);
  assert.ok(counts1.lookbooks > 0);
  assert.ok(counts1.legalTerms > 0);

  // Simulate repeated button clicks: counts must NOT grow / duplicate
  const second = buildLocalSeedState(first, 'owner-1');
  const counts2 = getSeedVerificationCounts(second);
  assert.deepEqual(counts2, counts1);
});

