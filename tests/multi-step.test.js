'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');
const { spawn } = require('node:child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const DEFAULT_BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';

let baseUrl = DEFAULT_BASE_URL;
let spawnedServer = null;

function rawHttpRequest(targetUrl, options = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 80,
        path: parsed.pathname + parsed.search,
        method: options.method || 'GET',
        headers: options.headers || {},
        timeout: options.timeout || 8000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          resolve({
            status: res.statusCode,
            headers: res.headers,
            buffer: buf,
            text: buf.toString('utf8'),
          });
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('HTTP request timed out'));
    });
    if (options.body) {
      req.write(options.body);
    }
    req.end();
  });
}

async function isServerAlive(url) {
  try {
    const res = await rawHttpRequest(`${url}/health`, { timeout: 2000 });
    return res.status === 200;
  } catch {
    return false;
  }
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isServerAlive(url)) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

describe('Multi-Step Clinical PWA, ZarinPal Billing, Cloud SQL & Grounding Verification', () => {
  before(async () => {
    if (await isServerAlive(DEFAULT_BASE_URL)) {
      baseUrl = DEFAULT_BASE_URL;
      return;
    }

    const ephemeralPort = 3417;
    baseUrl = `http://127.0.0.1:${ephemeralPort}`;
    spawnedServer = spawn('npx', ['tsx', 'server.js'], {
      cwd: ROOT_DIR,
      env: { ...process.env, PORT: String(ephemeralPort), HOST: '127.0.0.1' },
      stdio: 'pipe',
    });

    const ready = await waitForServer(baseUrl, 15000);
    assert.equal(ready, true, 'Failed to start tsx server.js for multi-step test suite');
  });

  after(() => {
    if (spawnedServer) {
      spawnedServer.kill('SIGTERM');
      spawnedServer = null;
    }
  });

  // =========================================================================
  // STEP 1: Health & HTTP Gzip Compression Performance Audit
  // =========================================================================
  it('Step 1: Server health passes and root HTML is served with gzip compression (>=65% savings)', async () => {
    const health = await rawHttpRequest(`${baseUrl}/health`);
    assert.equal(health.status, 200);
    const healthJson = JSON.parse(health.text);
    assert.equal(healthJson.ok, true);

    const plainRes = await rawHttpRequest(`${baseUrl}/`, {
      headers: { 'Accept-Encoding': 'identity' },
    });
    assert.equal(plainRes.status, 200);
    assert.ok(plainRes.buffer.length > 500_000, 'Expected full index.html payload');

    const gzipRes = await rawHttpRequest(`${baseUrl}/`, {
      headers: { 'Accept-Encoding': 'gzip' },
    });
    assert.equal(gzipRes.status, 200);
    assert.equal(
      gzipRes.headers['content-encoding'],
      'gzip',
      'Root index.html must be gzip-compressed for fast mobile loading'
    );

    const savingsRatio = 1 - gzipRes.buffer.length / plainRes.buffer.length;
    assert.ok(
      savingsRatio >= 0.65,
      `Expected >=65% gzip compression savings, got ${(savingsRatio * 100).toFixed(1)}%`
    );
  });

  it('AI proxy rejects requests without Firebase identity or local same-origin context', async () => {
    const res = await rawHttpRequest(`${baseUrl}/api/gemini/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'test' }),
    });
    assert.equal(res.status, 401);
  });

  // =========================================================================
  // STEP 2: Public Asset Zero-404 & Service Worker Header Audit
  // =========================================================================
  it('Step 2: All critical PWA, billing, navigation, and grounding assets return HTTP 200 with zero 404s', async () => {
    const requiredAssets = [
      '/',
      '/manifest.json',
      '/firebase-applet-config.json',
      '/sw.js',
      '/lib/clinical-core.js',
      '/lib/v41-bento-redesign.js',
      '/lib/v41-bento-redesign.css',
      '/lib/v42-search-grounding.js',
      '/lib/v42-firebase-cloud.js',
      '/lib/v52-pro-billing.js',
      '/lib/v52-pro-billing.css',
      '/lib/v53-iv-cannulation-game.js',
      '/lib/v53-iv-cannulation-game.css',
    ];

    for (const assetPath of requiredAssets) {
      const res = await rawHttpRequest(`${baseUrl}${assetPath}`);
      assert.equal(res.status, 200, `Asset ${assetPath} returned HTTP ${res.status}`);
      assert.ok(res.buffer.length > 20, `Asset ${assetPath} unexpectedly empty`);

      if (assetPath === '/sw.js') {
        assert.equal(res.headers['service-worker-allowed'], '/');
        assert.match(String(res.headers['cache-control'] || ''), /no-cache/i);
      }
    }
  });

  // =========================================================================
  // STEP 3: Multi-Step ZarinPal Billing & Pro Subscription API Flow
  // =========================================================================
  it('Step 3: ZarinPal billing status, checkout validation, callback guard, and token tamper checks pass', async () => {
    // 3a. Billing status contract (including Cloud SQL readiness)
    const statusRes = await rawHttpRequest(`${baseUrl}/api/billing/status`);
    assert.equal(statusRes.status, 200);
    const statusJson = JSON.parse(statusRes.text);
    assert.equal(statusJson.ok, true);
    assert.equal(statusJson.priceToman, 250000);
    assert.equal(statusJson.durationDays, 30);
    assert.equal(typeof statusJson.zarinpalConfigured, 'boolean');
    assert.equal(typeof statusJson.sqlReady, 'boolean');

    // 3b. ZarinPal verify rejects missing/invalid authority cleanly with 400
    const verifyRes = await rawHttpRequest(`${baseUrl}/api/billing/zarinpal/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ authority: 'bad', status: 'OK' }),
    });
    assert.equal(verifyRes.status, 400);
    const verifyJson = JSON.parse(verifyRes.text);
    assert.ok(typeof verifyJson.error === 'string' && verifyJson.error.length > 0);

    // 3c. ZarinPal verify rejects unknown/fabricated authority after memory + Cloud SQL lookup
    const unknownAuthRes = await rawHttpRequest(`${baseUrl}/api/billing/zarinpal/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ authority: 'A00000000000000000000000000000000000', status: 'NOK' }),
    });
    assert.equal(unknownAuthRes.status, 400);
    const unknownAuthJson = JSON.parse(unknownAuthRes.text);
    assert.ok(typeof unknownAuthJson.error === 'string' && unknownAuthJson.error.length > 0);

    // 3d. Signed token verifier rejects tampered token
    const tamperRes = await rawHttpRequest(`${baseUrl}/api/billing/verify-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'eyJmb28iOiJiYXIifQ.tampered_signature' }),
    });
    assert.equal(tamperRes.status, 200);
    const tamperJson = JSON.parse(tamperRes.text);
    assert.equal(tamperJson.valid, false);
    assert.equal(tamperJson.active, false);
  });

  // =========================================================================
  // STEP 4: Cloud SQL & Firebase Auth Security Gate Verification
  // =========================================================================
  it('Step 4: All Cloud SQL billing and clinical audit routes enforce Firebase Bearer authentication (HTTP 401)', async () => {
    const protectedEndpoints = [
      { method: 'GET', path: '/api/billing/sql/history' },
      { method: 'GET', path: '/api/billing/sql/admin-analytics' },
      { method: 'GET', path: '/api/clinical/audit-logs' },
      {
        method: 'POST',
        path: '/api/clinical/audit-logs',
        body: JSON.stringify({
          actionType: 'SHIFT_SAVE',
          wardName: 'CCU-1',
          summary: 'Unauthorized test probe',
        }),
      },
    ];

    for (const ep of protectedEndpoints) {
      // 4a. No Authorization header -> 401
      const noAuthRes = await rawHttpRequest(`${baseUrl}${ep.path}`, {
        method: ep.method,
        headers: ep.body ? { 'Content-Type': 'application/json' } : {},
        body: ep.body,
      });
      assert.equal(
        noAuthRes.status,
        401,
        `Unauthenticated ${ep.method} ${ep.path} should return 401, got ${noAuthRes.status}`
      );

      // 4b. Invalid/forged Bearer token -> 401
      const fakeAuthRes = await rawHttpRequest(`${baseUrl}${ep.path}`, {
        method: ep.method,
        headers: {
          Authorization: 'Bearer invalid.forged.token',
          ...(ep.body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: ep.body,
      });
      assert.equal(
        fakeAuthRes.status,
        401,
        `Invalid Bearer ${ep.method} ${ep.path} should return 401, got ${fakeAuthRes.status}`
      );
    }
  });

  // =========================================================================
  // STEP 5: Gemini 4 Google Search Grounding & Active Model Compliance
  // =========================================================================
  it('Step 5: Google Search Grounding API enforces auth/validation and server uses active Gemini 4 models only', async () => {
    const emptyRes = await rawHttpRequest(`${baseUrl}/api/gemini/search-grounding`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: '   ' }),
    });
    assert.ok(
      [400, 401].includes(emptyRes.status),
      `Expected 400 or 401 for unauthenticated/empty search-grounding request, got ${emptyRes.status}`
    );
    const emptyJson = JSON.parse(emptyRes.text);
    assert.ok(typeof emptyJson.error === 'string' && emptyJson.error.length > 0);

    const serverSource = fs.readFileSync(path.join(ROOT_DIR, 'server.js'), 'utf8');
    assert.match(serverSource, /gemini-4-hydrogen/, 'Expected gemini-4-hydrogen in server.js');
    assert.match(serverSource, /googleSearch:\s*\{\s*\}/, 'Expected native { googleSearch: {} } grounding in server.js');

    const forbiddenLegacyModels = [
      'gemini-1.5-flash',
      'gemini-1.5-pro',
      'gemini-2.0-flash',
      'gemini-2.5-flash',
      'gemini-2.5-pro',
      'gemini-3.1-flash-lite',
    ];
    for (const legacy of forbiddenLegacyModels) {
      assert.equal(
        serverSource.includes(legacy),
        false,
        `Deprecated Gemini model '${legacy}' must not appear in server.js`
      );
    }
  });

  // =========================================================================
  // STEP 6: Frontend Dedicated Billing Tab DOM & Inline Script Integrity
  // =========================================================================
  it('Step 6: Frontend contains dedicated #tab-billing UI, zero forbidden dialogs in billing JS, and all inline scripts parse cleanly', () => {
    const html = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
    assert.match(html, /id="tab-billing"/, 'Missing #tab-billing container in index.html');
    assert.match(html, /data-tab="billing"/, 'Missing billing bottom-nav button in index.html');
    assert.match(html, /v52-pro-billing\.css/, 'Missing v52-pro-billing.css in index.html');
    assert.match(html, /v52-pro-billing\.js/, 'Missing v52-pro-billing.js in index.html');

    // Parse every inline <script> block in index.html (JSON for importmap/ld+json, VM Script for JS)
    const scriptRegex = /<script([^>]*)>([\s\S]*?)<\/script>/gi;
    let match;
    let jsCount = 0;
    let jsonCount = 0;
    while ((match = scriptRegex.exec(html)) !== null) {
      const attrs = match[1] || '';
      if (/\bsrc\s*=/i.test(attrs)) continue;
      const code = match[2].trim();
      if (!code) continue;

      if (/type\s*=\s*["'](importmap|application\/ld\+json|application\/json)["']/i.test(attrs)) {
        jsonCount += 1;
        assert.doesNotThrow(
          () => JSON.parse(code),
          `Invalid JSON in inline JSON script #${jsonCount}`
        );
      } else {
        jsCount += 1;
        assert.doesNotThrow(
          () => new vm.Script(code, { filename: `index.html#inline-js-${jsCount}` }),
          `Syntax error in inline JS script #${jsCount}`
        );
      }
    }
    assert.ok(jsCount >= 10, `Expected >=10 inline JS scripts in index.html, parsed ${jsCount}`);

    // Verify billing JS contains no window.alert / window.confirm / window.open
    const billingJs = fs.readFileSync(path.join(ROOT_DIR, 'lib', 'v52-pro-billing.js'), 'utf8');
    assert.equal(/\bwindow\.(alert|confirm|open)\s*\(/.test(billingJs), false, 'Forbidden window dialog in v52-pro-billing.js');
    assert.match(billingJs, /renderTab\s*:\s*renderDedicatedTab/, 'Missing renderTab public hook on V52Billing');
    assert.match(billingJs, /openBillingTab/, 'Missing openBillingTab helper in v52-pro-billing.js');
    assert.equal(
      billingJs.includes('renderSqlInvoicesSection() + renderStatusTab()'),
      false,
      'renderDedicatedTab must not duplicate renderSqlInvoicesSection() alongside renderStatusTab()'
    );

    // Verify index.html contains no blocking window.confirm, window.prompt, or window.open
    assert.equal(
      /\bwindow\.(confirm|prompt|open)\s*\(/.test(html),
      false,
      'Forbidden blocking window.confirm / window.prompt / window.open in index.html'
    );
  });
});
