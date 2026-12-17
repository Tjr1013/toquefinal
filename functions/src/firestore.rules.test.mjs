import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { after, before, test } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

let environment;

before(async () => {
  const rules = await readFile(resolve(process.cwd(), '../firestore.rules'), 'utf8');
  environment = await initializeTestEnvironment({
    projectId: 'demo-toquefinal',
    firestore: { rules },
  });
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    const database = context.firestore();
    await setDoc(doc(database, 'accounts', 'business-account'), { ownerId: 'owner-1' });
    await setDoc(doc(database, 'auditLogs', 'owner-audit'), { ownerId: 'owner-1' });
    await setDoc(doc(database, 'sellerAccess', 'legacy-account'), {
      ownerId: 'owner-1',
      name: 'Legacy Employee',
      email: 'legacy@example.com',
      role: 'vendedora',
      status: 'pendente',
      passwordSalt: 'legacy-salt',
      passwordHash: 'legacy-hash',
      pinSalt: '',
      pinHash: '',
      pinEnabled: false,
      commissionPercent: 5,
      monthlyGoal: 1000,
      whatsapp: '',
      approvedByEmail: 'owner@example.com',
      approvedAt: '',
      lastLoginAt: '',
      notes: '',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });
});

after(async () => {
  await environment?.cleanup();
});

test('only the verified owner can read business data and audit records', async () => {
  const ownerDb = environment
    .authenticatedContext('owner-1', { email: 'owner@example.com', email_verified: true })
    .firestore();
  const employeeDb = environment
    .authenticatedContext('employee-1', { email: 'staff@example.com', email_verified: true })
    .firestore();
  const unverifiedOwnerDb = environment
    .authenticatedContext('owner-1', { email: 'owner@example.com', email_verified: false })
    .firestore();

  await assertSucceeds(getDoc(doc(ownerDb, 'accounts', 'business-account')));
  await assertSucceeds(getDoc(doc(ownerDb, 'auditLogs', 'owner-audit')));
  await assertFails(getDoc(doc(employeeDb, 'accounts', 'business-account')));
  await assertFails(getDoc(doc(employeeDb, 'auditLogs', 'owner-audit')));
  await assertFails(getDoc(doc(unverifiedOwnerDb, 'accounts', 'business-account')));
});

test('clients cannot create, modify, or delete immutable audit records', async () => {
  const ownerDb = environment
    .authenticatedContext('owner-1', { email: 'owner@example.com', email_verified: true })
    .firestore();
  const employeeDb = environment
    .authenticatedContext('employee-1', { email: 'staff@example.com', email_verified: true })
    .firestore();
  const existingAudit = doc(ownerDb, 'auditLogs', 'owner-audit');

  await assertFails(setDoc(doc(ownerDb, 'auditLogs', 'client-created'), { ownerId: 'owner-1' }));
  await assertFails(updateDoc(existingAudit, { summary: 'changed by client' }));
  await assertFails(deleteDoc(existingAudit));
  await assertFails(setDoc(doc(employeeDb, 'auditLogs', 'employee-created'), { ownerId: 'owner-1' }));
});

test('new employee approvals do not store passwords and legacy hashes are immutable', async () => {
  const ownerDb = environment
    .authenticatedContext('owner-1', { email: 'tarcisiodmt@gmail.com', email_verified: true })
    .firestore();
  const accessRef = doc(ownerDb, 'sellerAccess', 'new-account');

  await assertSucceeds(setDoc(accessRef, {
    ownerId: 'owner-1',
    name: 'New Employee',
    email: 'new@example.com',
    role: 'vendedora',
    status: 'pendente',
    commissionPercent: 5,
    monthlyGoal: 1000,
    whatsapp: '',
    approvedByEmail: 'owner@example.com',
    approvedAt: '',
    lastLoginAt: '',
    notes: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(ownerDb, 'sellerAccess', 'legacy-account'), {
    passwordHash: 'changed-hash',
    updatedAt: serverTimestamp(),
  }));
});
