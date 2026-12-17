import assert from 'node:assert/strict';
import test from 'node:test';
import { BoutiqueVaultCounts, recordBoutiqueCheckpoint } from './backupVault';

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
