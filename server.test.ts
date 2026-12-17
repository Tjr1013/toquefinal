import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createServerApp } from './server';

test('all AI API routes reject unauthenticated requests before processing prompts', async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';

  let server: Server | undefined;

  try {
    const app = await createServerApp();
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
      assert.equal(response.status, 401, `${route} should reject missing Firebase credentials`);
    }
  } finally {
    const runningServer = server;
    if (runningServer?.listening) {
      await new Promise<void>((resolve, reject) => {
        runningServer.close((error) => (error ? reject(error) : resolve()));
      });
    }
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});
