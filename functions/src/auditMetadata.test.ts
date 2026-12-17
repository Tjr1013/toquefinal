import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveAuditOwnerId } from './auditMetadata.js';

test('resolves owner id from business documents', () => {
  assert.equal(resolveAuditOwnerId('products', 'product-1', { ownerId: 'owner-1' }), 'owner-1');
});

test('resolves user profile owner from uid or document id', () => {
  assert.equal(resolveAuditOwnerId('users', 'profile-1', { uid: 'owner-1' }), 'owner-1');
  assert.equal(resolveAuditOwnerId('users', 'owner-1', {}), 'owner-1');
});

test('does not assign an owner to malformed business documents', () => {
  assert.equal(resolveAuditOwnerId('products', 'product-1', {}), '');
});
