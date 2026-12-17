import assert from 'node:assert/strict';
import test from 'node:test';
import { getUserFacingErrorMessage } from './userErrors';

test('exposes actionable Firestore error text without leaking attached auth metadata', () => {
  const error = new Error(JSON.stringify({
    error: 'Permissão negada.',
    authInfo: { email: 'private@example.test', userId: 'private-user' },
  }));
  const message = getUserFacingErrorMessage(error, 'Falha desconhecida.');

  assert.equal(message, 'Permissão negada.');
  assert.equal(message.includes('private@example.test'), false);
});

test('uses the fallback for non-error values and retains ordinary error messages', () => {
  assert.equal(getUserFacingErrorMessage(null, 'Falha.'), 'Falha.');
  assert.equal(getUserFacingErrorMessage(new Error('Estoque insuficiente.'), 'Falha.'), 'Estoque insuficiente.');
});
