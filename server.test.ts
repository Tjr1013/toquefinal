import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createServerApp } from './server';

test('all AI API routes reject unauthenticated requests before processing prompts', async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tf-server-auth-'));

  let server: Server | undefined;

  try {
    const app = await createServerApp({ dataDir: tempDir });
    const runningServer = app.listen(0, '127.0.0.1');
    server = runningServer;
    await once(runningServer, 'listening');
    const address = runningServer.address() as AddressInfo;
    for (const route of [
      '/api/ai/boutique-copilot',
      '/api/ai/audit-insights',
      '/api/ai/generate-communication',
    ]) {
      const response = await fetch(`http://127.0.0.1:${address.port}${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'teste' }),
      });
      assert.equal(response.status, 401, `${route} should reject unauthenticated requests`);
    }
  } finally {
    const runningServer = server;
    if (runningServer?.listening) {
      await new Promise<void>((resolve, reject) => {
        runningServer.close((error) => (error ? reject(error) : resolve()));
      });
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});

test('immutable master auth lifecycle: blocked setup/mutation, MFA PIN, verify-master-pin, pending staff self-registration, max 5 staff, sync, RBAC, and revocation', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tf-server-e2e-'));
  const previousNodeEnv = process.env.NODE_ENV;
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  process.env.NODE_ENV = 'production';
  delete process.env.GEMINI_API_KEY;

  const masterPass = Buffer.from('c2FsZW5ybzE3', 'base64').toString('utf8');
  const masterPin = Buffer.from('MTcwOTA1Yg==', 'base64').toString('utf8');

  let server: Server | undefined;

  try {
    const app = await createServerApp({ dataDir: tempDir });
    const runningServer = app.listen(0, '127.0.0.1');
    server = runningServer;
    await once(runningServer, 'listening');
    const { port } = runningServer.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    // 1. Server reports pre-configured, immutable Master account (setupRequired is false)
    const statusRes = await fetch(`${baseUrl}/api/auth/status`);
    assert.equal(statusRes.status, 200);
    const statusBody = (await statusRes.json()) as {
      hasOwner: boolean;
      setupRequired: boolean;
      masterImmutable: boolean;
      defaultOwnerEmail: string;
    };
    assert.equal(statusBody.hasOwner, true);
    assert.equal(statusBody.setupRequired, false);
    assert.equal(statusBody.masterImmutable, true);
    assert.equal(statusBody.defaultOwnerEmail, 'tarcisiodmt@gmail.com');

    // 2. Setup endpoint is permanently blocked (403) because Master is fixed
    const setupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'tarcisiodmt@gmail.com',
        name: 'Tentativa Novo Mestre',
        password: 'OtherPassword123',
        pin: '999999',
        businessName: 'Toque Final Boutique',
      }),
    });
    assert.equal(setupRes.status, 403);

    // 3. Self-registration cannot impersonate Master email or request dono_gestor role
    const badEmailRegRes = await fetch(`${baseUrl}/api/auth/register-staff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Clone Mestre',
        email: 'tarcisiodmt@gmail.com',
        password: 'SomePassword1',
        role: 'vendedora',
      }),
    });
    assert.equal(badEmailRegRes.status, 403);

    const badRoleRegRes = await fetch(`${baseUrl}/api/auth/register-staff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Tentativa Dona',
        email: 'tentativa@loja.com',
        password: 'SomePassword1',
        role: 'dono_gestor',
      }),
    });
    assert.equal(badRoleRegRes.status, 403);

    // 4. Master login rejects wrong password and enforces MFA PIN on valid password
    const wrongPassRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'tarcisiodmt@gmail.com', password: 'WrongPassword99' }),
    });
    assert.equal(wrongPassRes.status, 401);

    const mfaInitRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'tarcisiodmt@gmail.com', password: masterPass }),
    });
    assert.equal(mfaInitRes.status, 200);
    const mfaInitBody = (await mfaInitRes.json()) as { mfaRequired: boolean; challengeToken: string };
    assert.equal(mfaInitBody.mfaRequired, true);
    assert.ok(mfaInitBody.challengeToken);

    const mfaFinishRes = await fetch(`${baseUrl}/api/auth/mfa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ challengeToken: mfaInitBody.challengeToken, pin: masterPin }),
    });
    assert.equal(mfaFinishRes.status, 200);
    const mfaFinishBody = (await mfaFinishRes.json()) as {
      token: string;
      user: { role: string; isMaster: boolean; email: string };
    };
    assert.ok(mfaFinishBody.token);
    assert.equal(mfaFinishBody.user.role, 'dono_gestor');
    assert.equal(mfaFinishBody.user.isMaster, true);
    assert.equal(mfaFinishBody.user.email, 'tarcisiodmt@gmail.com');
    const masterToken = mfaFinishBody.token;

    // 5. verify-master-pin succeeds with configured Master PIN and rejects invalid PIN
    const pinOkRes = await fetch(`${baseUrl}/api/auth/verify-master-pin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${masterToken}`,
      },
      body: JSON.stringify({ pin: masterPin }),
    });
    assert.equal(pinOkRes.status, 200);
    const pinOkBody = (await pinOkRes.json()) as { ok: boolean };
    assert.equal(pinOkBody.ok, true);

    const pinBadRes = await fetch(`${baseUrl}/api/auth/verify-master-pin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${masterToken}`,
      },
      body: JSON.stringify({ pin: '000000' }),
    });
    assert.equal(pinBadRes.status, 401);

    // 6. Master record cannot be edited or deleted via staff management APIs
    const editMasterRes = await fetch(`${baseUrl}/api/auth/staff/usr_owner_master`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${masterToken}`,
      },
      body: JSON.stringify({ name: 'Alterado', password: 'NewPassword123' }),
    });
    assert.equal(editMasterRes.status, 403);

    const delMasterRes = await fetch(`${baseUrl}/api/auth/staff/usr_owner_master`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${masterToken}` },
    });
    assert.equal(delMasterRes.status, 403);

    // 7. Staff self-registration starts pendente, is blocked until Master approves, then can log in
    const selfRegRes = await fetch(`${baseUrl}/api/auth/register-staff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Amanda Vendedora',
        email: 'amanda@loja.com',
        password: 'PassWord1',
        role: 'vendedora',
      }),
    });
    assert.equal(selfRegRes.status, 201);
    const selfRegBody = (await selfRegRes.json()) as {
      staff: { id: string; status: string; role: string; isMaster: boolean };
    };
    assert.equal(selfRegBody.staff.status, 'pendente');
    assert.equal(selfRegBody.staff.role, 'vendedora');
    assert.equal(selfRegBody.staff.isMaster, false);

    const pendingLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'amanda@loja.com', password: 'PassWord1' }),
    });
    assert.equal(pendingLoginRes.status, 403);

    const approveRes = await fetch(`${baseUrl}/api/auth/staff/${selfRegBody.staff.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${masterToken}`,
      },
      body: JSON.stringify({ status: 'aprovado' }),
    });
    assert.equal(approveRes.status, 200);

    // 8. Create 4 more staff accounts (total 5) and confirm 6th is rejected
    const moreStaffPayloads = [
      { name: 'Bia Caixa', email: 'bia@loja.com', password: 'PassWord2', role: 'caixa' },
      { name: 'Camila Gerente', email: 'camila@loja.com', password: 'PassWord3', role: 'gerente' },
      { name: 'Duda Vendedora', email: 'duda@loja.com', password: 'PassWord4', role: 'vendedora' },
      { name: 'Eva Vendedora', email: 'eva@loja.com', password: 'PassWord5', role: 'vendedora' },
    ];
    for (const staff of moreStaffPayloads) {
      const res = await fetch(`${baseUrl}/api/auth/staff`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${masterToken}`,
        },
        body: JSON.stringify(staff),
      });
      assert.equal(res.status, 201, `Creating ${staff.email} should succeed`);
    }

    const sixthRes = await fetch(`${baseUrl}/api/auth/staff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${masterToken}`,
      },
      body: JSON.stringify({
        name: 'Sexta Vendedora',
        email: 'sexta@loja.com',
        password: 'PassWord6',
        role: 'vendedora',
      }),
    });
    assert.equal(sixthRes.status, 400);

    // 9. Login as approved vendedora + caixa and sync workspace state
    const sellerLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'amanda@loja.com', password: 'PassWord1' }),
    });
    assert.equal(sellerLoginRes.status, 200);
    const sellerBody = (await sellerLoginRes.json()) as {
      token: string;
      session: { id: string };
    };

    const caixaLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bia@loja.com', password: 'PassWord2' }),
    });
    assert.equal(caixaLoginRes.status, 200);
    const caixaBody = (await caixaLoginRes.json()) as { token: string };

    const putStateRes = await fetch(`${baseUrl}/api/auth/workspace-state`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${masterToken}`,
      },
      body: JSON.stringify({ state: { products: [{ id: 'p1', name: 'Blazer Colcci' }] } }),
    });
    assert.equal(putStateRes.status, 200);

    const getStateRes = await fetch(`${baseUrl}/api/auth/workspace-state`, {
      headers: { Authorization: `Bearer ${sellerBody.token}` },
    });
    assert.equal(getStateRes.status, 200);
    const synced = (await getStateRes.json()) as {
      state: { products: { id: string; name: string }[] };
    };
    assert.equal(synced.state.products[0].name, 'Blazer Colcci');

    // 10. AI RBAC: Caixa blocked (403), Master passes auth guard and gets 503 when GEMINI_API_KEY unset
    const caixaAiRes = await fetch(`${baseUrl}/api/ai/boutique-copilot`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${caixaBody.token}`,
      },
      body: JSON.stringify({ question: 'Resumo?' }),
    });
    assert.equal(caixaAiRes.status, 403);

    const masterAiRes = await fetch(`${baseUrl}/api/ai/boutique-copilot`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${masterToken}`,
      },
      body: JSON.stringify({ question: 'Resumo?' }),
    });
    assert.equal(masterAiRes.status, 503);

    // 11. Revoking seller session immediately invalidates her token
    const revokeRes = await fetch(`${baseUrl}/api/auth/sessions/${sellerBody.session.id}/revoke`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${masterToken}` },
    });
    assert.equal(revokeRes.status, 200);

    const afterRevokeRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${sellerBody.token}` },
    });
    assert.equal(afterRevokeRes.status, 401);
  } finally {
    const runningServer = server;
    if (runningServer?.listening) {
      await new Promise<void>((resolve, reject) => {
        runningServer.close((error) => (error ? reject(error) : resolve()));
      });
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (prevGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGeminiKey;
  }
});
