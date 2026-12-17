import assert from 'node:assert/strict';
import test from 'node:test';
import { escapeHtml } from './reportExport';

test('escapes HTML metacharacters in customer-controlled report fields', () => {
  assert.equal(
    escapeHtml(`Loja <img src=x onerror="alert(1)"> & 'cliente'`),
    'Loja &lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;cliente&#39;'
  );
});
