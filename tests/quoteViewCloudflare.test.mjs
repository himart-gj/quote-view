import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import { handleQuoteViewShareResolve } from '../functions/api/share-quote/[code].js';
import { handleShortQuoteRedirect } from '../functions/q/[code].js';
import {
  decodeQuoteFromCurrentUrl,
  decodeSharedQuoteToken,
  extractShareParamsFromLocation,
} from '../src/utils/viewerQuoteDecoder.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

function createSqliteD1Wrapper(sqlite) {
  const makeStmt = (sql, boundArgs = []) => ({
    bind(...args) {
      return makeStmt(sql, args);
    },
    async first() {
      const stmt = sqlite.prepare(sql);
      return stmt.get(...boundArgs) ?? null;
    },
    async all() {
      const stmt = sqlite.prepare(sql);
      return { results: stmt.all(...boundArgs) };
    },
    async run() {
      const stmt = sqlite.prepare(sql);
      const info = stmt.run(...boundArgs);
      return { success: true, meta: { changes: info.changes } };
    },
  });
  return {
    prepare(sql) {
      return makeStmt(sql);
    },
  };
}

function makeSampleLegacyU1Token(customerLabel = 'SYNTH_고객A') {
  const payload = {
    v: 1,
    createdAt: '2026-12-30T00:00:00.000Z',
    customerName: customerLabel,
    consultant: {
      name: 'SYNTH_상담사1',
      roleTitle: '고객 맞춤 가전 컨설턴트',
      phone: '010-0000-0101',
      storeName: '롯데하이마트 경기광주점',
      greeting: '테스트 견적서입니다.',
    },
    state: {
      quoteMode: 'general',
      activeGeneralPlan: 1,
      generalItems: [
        {
          id: 'item-1',
          category: '냉장고',
          modelName: 'SYNTH-RF85',
          normalPrice: 3200000,
          salePrice: 2750000,
          qty: 1,
        },
      ],
    },
  };
  const b64url = Buffer.from(JSON.stringify(payload), 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `u1.${b64url}`;
}

test('1) index.html & public/_headers enforce no-referrer and noindex,nofollow,noarchive', () => {
  const html = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf-8');
  assert.match(html, /<meta\s+name="referrer"\s+content="no-referrer"\s*\/>/i);
  assert.match(html, /<meta\s+name="robots"\s+content="noindex,\s*nofollow,\s*noarchive"\s*\/>/i);

  const headersFile = fs.readFileSync(path.join(ROOT_DIR, 'public/_headers'), 'utf-8');
  assert.match(headersFile, /Referrer-Policy:\s*no-referrer/);
  assert.match(headersFile, /X-Robots-Tag:\s*noindex,\s*nofollow,\s*noarchive/);
});

test('2) /q/:code redirect validates whitelist format and attaches no-referrer & noindex', async () => {
  const okRes = await handleShortQuoteRedirect({
    request: new Request('https://quote-view.pages.dev/q/AbCd1234'),
    codeParam: 'AbCd1234',
  });
  assert.equal(okRes.status, 302);
  assert.equal(okRes.headers.get('Location'), 'https://quote-view.pages.dev/?q=AbCd1234');
  assert.equal(okRes.headers.get('Referrer-Policy'), 'no-referrer');
  assert.equal(okRes.headers.get('X-Robots-Tag'), 'noindex, nofollow, noarchive');

  const evilRes = await handleShortQuoteRedirect({
    request: new Request('https://quote-view.pages.dev/q/evil.com'),
    codeParam: 'https://evil.com',
  });
  assert.equal(evilRes.status, 400);
});

test('3) /api/share-quote/:code resolves from bound D1 directly and rejects expired codes with 410', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE gguk2_short_quotes (
      code TEXT PRIMARY KEY,
      token TEXT NOT NULL,
      token_sha256 TEXT NOT NULL UNIQUE,
      owner_key TEXT NOT NULL DEFAULT '',
      created_at_ms INTEGER NOT NULL,
      expires_at_ms INTEGER,
      hit_count INTEGER NOT NULL DEFAULT 0,
      last_accessed_at_ms INTEGER
    );
  `);
  const sampleToken = makeSampleLegacyU1Token('SYNTH_단축고객');
  sqlite
    .prepare(
      `INSERT INTO gguk2_short_quotes (code, token, token_sha256, created_at_ms, expires_at_ms)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run('SyntH777', sampleToken, 'sha256_1', Date.parse('2026-12-30T01:00:00.000Z'), null);
  sqlite
    .prepare(
      `INSERT INTO gguk2_short_quotes (code, token, token_sha256, created_at_ms, expires_at_ms)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run('ExpCode1', sampleToken, 'sha256_2', Date.parse('2025-12-01T00:00:00.000Z'), Date.parse('2026-01-01T00:00:00.000Z'));

  const db = createSqliteD1Wrapper(sqlite);

  const okRes = await handleQuoteViewShareResolve({
    request: new Request('https://quote-view.pages.dev/api/share-quote/SyntH777'),
    env: { DB: db },
    codeParam: 'SyntH777',
    nowMs: Date.parse('2026-12-30T12:00:00.000Z'),
  });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get('Referrer-Policy'), 'no-referrer');
  assert.equal(okRes.headers.get('X-Robots-Tag'), 'noindex, nofollow, noarchive');
  const body = await okRes.json();
  assert.equal(body.ok, true);
  assert.equal(body.token, sampleToken);

  const rowAfter = sqlite
    .prepare(`SELECT hit_count, last_accessed_at_ms FROM gguk2_short_quotes WHERE code = 'SyntH777'`)
    .get();
  assert.equal(rowAfter.hit_count, 1);
  assert.ok(rowAfter.last_accessed_at_ms);

  const expRes = await handleQuoteViewShareResolve({
    request: new Request('https://quote-view.pages.dev/api/share-quote/ExpCode1'),
    env: { DB: db },
    codeParam: 'ExpCode1',
    nowMs: Date.parse('2026-12-30T12:00:00.000Z'),
  });
  assert.equal(expRes.status, 410);
});

test('4) Legacy github.io, ?s=, ?share=, #s=, #share=, ?q=<long_token>, and /q/<code> links all decode 100%', async () => {
  const tok = makeSampleLegacyU1Token('SYNTH_호환고객');
  const origFetch = globalThis.fetch;

  try {
    // Simulate github.io static host where same-origin /api/share-quote/<code> returns HTML 404
    // and upstream Cloudflare API returns the JSON quote token
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.startsWith('/api/share-quote/')) {
        return new Response('<!doctype html><html>404</html>', {
          status: 404,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      if (url === 'https://himart-gguk2.pages.dev/api/share-quote/GhIo8899') {
        return new Response(JSON.stringify({ ok: true, code: 'GhIo8899', token: tok }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: false }), { status: 404 });
    };

    const legacyUrls = [
      `https://himart-gj.github.io/quote-view/?s=${encodeURIComponent(tok)}`,
      `https://himart-gj.github.io/quote-view/?share=${encodeURIComponent(tok)}`,
      `https://himart-gj.github.io/quote-view/#s=${encodeURIComponent(tok)}`,
      `https://himart-gj.github.io/himart-gguk2/?q=${encodeURIComponent(tok)}`,
      `https://quote-view.pages.dev/?s=${encodeURIComponent(tok)}`,
      `https://quote-view.pages.dev/#share=${encodeURIComponent(tok)}`,
      `https://quote-view.pages.dev/q/GhIo8899`,
      `https://himart-gj.github.io/quote-view/?q=GhIo8899`,
    ];

    for (const u of legacyUrls) {
      const decoded = await decodeQuoteFromCurrentUrl(u);
      assert.ok(decoded, `Failed to decode legacy URL: ${u}`);
      assert.equal(decoded.customerName, 'SYNTH_호환고객');
      assert.equal(decoded.consultant.name, 'SYNTH_상담사1');
    }

    // Verify extractShareParamsFromLocation distinguishes shortCode vs inline long token
    assert.deepEqual(extractShareParamsFromLocation('?q=GhIo8899', '', ''), {
      shortCode: 'GhIo8899',
    });
    assert.deepEqual(extractShareParamsFromLocation(`?q=${encodeURIComponent(tok)}`, '', ''), {
      token: tok,
    });
    assert.ok(await decodeSharedQuoteToken(tok));
  } finally {
    globalThis.fetch = origFetch;
  }
});
