import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveSellerActor } from './accessResolution.js';

test('resolves a unique seller record for server-side access auditing regardless of approval status', () => {
  assert.deepEqual(
    resolveSellerActor(
      [{ id: 'seller-1', ownerId: 'owner-1', role: 'vendedora', name: 'Employee' }],
      'auth-1',
      'employee@example.com',
    ),
    {
      ownerId: 'owner-1',
      actorUid: 'auth-1',
      actorEmail: 'employee@example.com',
      actorName: 'Employee',
      actorRole: 'vendedora',
      sellerAccessId: 'seller-1',
    },
  );
});

test('does not infer an owner when seller identity is ambiguous or malformed', () => {
  const membership = { id: 'seller-1', ownerId: 'owner-1', role: 'vendedora', name: 'Employee' };
  assert.equal(resolveSellerActor([membership, { ...membership, id: 'seller-2' }], 'auth-1', 'e@example.com'), undefined);
  assert.equal(resolveSellerActor([{ ...membership, ownerId: '' }], 'auth-1', 'e@example.com'), undefined);
  assert.equal(resolveSellerActor([{ ...membership, role: 'dono_gestor' }], 'auth-1', 'e@example.com'), undefined);
});
