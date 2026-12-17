import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractBearerToken,
  getFirebaseAuthErrorCode,
  isVerifiedOwnerClaims,
  parseFirebaseServiceAccountJson,
} from './serverAuth';

test('extracts only well-formed bearer tokens', () => {
  assert.equal(extractBearerToken('Bearer eyJhbGciOi.test-token'), 'eyJhbGciOi.test-token');
  assert.equal(extractBearerToken('Basic test-token'), undefined);
  assert.equal(extractBearerToken('Bearer token extra'), undefined);
  assert.equal(extractBearerToken(undefined), undefined);
});

test('allows only verified owner email claims', () => {
  assert.equal(
    isVerifiedOwnerClaims({ email: 'TARCISIODMT@gmail.com', email_verified: true }),
    true
  );
  assert.equal(
    isVerifiedOwnerClaims({ email: 'staff@example.com', email_verified: true }),
    false
  );
  assert.equal(
    isVerifiedOwnerClaims({ email: 'tarcisiodmt@gmail.com', email_verified: false }),
    false
  );
});

test('reads Firebase Auth error codes without trusting arbitrary values', () => {
  assert.equal(getFirebaseAuthErrorCode({ code: 'auth/id-token-expired' }), 'auth/id-token-expired');
  assert.equal(getFirebaseAuthErrorCode({ code: 123 }), '');
  assert.equal(getFirebaseAuthErrorCode(null), '');
});

test('parses Firebase Admin service-account secrets and validates required fields', () => {
  assert.deepEqual(
    parseFirebaseServiceAccountJson(JSON.stringify({
      project_id: 'test-project',
      client_email: 'firebase-admin@test-project.iam.gserviceaccount.com',
      private_key: 'line-one\\nline-two',
    })),
    {
      projectId: 'test-project',
      clientEmail: 'firebase-admin@test-project.iam.gserviceaccount.com',
      privateKey: 'line-one\nline-two',
    }
  );
  assert.throws(() => parseFirebaseServiceAccountJson('{bad-json'), /JSON válido/);
  assert.throws(() => parseFirebaseServiceAccountJson('{}'), /project_id/);
});
