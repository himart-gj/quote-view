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


test('5) [RED->GREEN: 180일 만료 시 즉시 D1 행 자동 삭제 · 자사 서버 이미지 프록시(/api/product-images/:id) · wsrv.nl 완전 제거 · 만료 상태 구분] 검증', async () => {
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
  const t0 = Date.parse('2026-06-01T00:00:00.000Z');
  const ONE_HUNDRED_EIGHTY_DAYS_MS = 180 * 24 * 60 * 60 * 1000;
  const sampleToken = makeSampleLegacyU1Token('SYNTH_만료삭제고객');

  sqlite
    .prepare(
      `INSERT INTO gguk2_short_quotes (code, token, token_sha256, created_at_ms, expires_at_ms)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run('ExpDel99', sampleToken, 'sha_exp_del_99', t0, t0 + ONE_HUNDRED_EIGHTY_DAYS_MS);

  sqlite
    .prepare(
      `INSERT INTO gguk2_short_quotes (code, token, token_sha256, created_at_ms, expires_at_ms)
       VALUES (?, ?, ?, ?, NULL)`
    )
    .run('NullExp1', sampleToken, 'sha_null_exp_1', t0);

  const db = createSqliteD1Wrapper(sqlite);

  // 180일 경과 후 조회 시 410 반환 + D1에서 행이 즉시 삭제되어야 함
  const expRes = await handleQuoteViewShareResolve({
    request: new Request('https://quote-view.pages.dev/api/share-quote/ExpDel99'),
    env: { DB: db },
    codeParam: 'ExpDel99',
    nowMs: t0 + ONE_HUNDRED_EIGHTY_DAYS_MS + 1000,
  });
  assert.equal(expRes.status, 410);
  const rowAfter = sqlite
    .prepare("SELECT code FROM gguk2_short_quotes WHERE code = 'ExpDel99'")
    .get();
  assert.equal(rowAfter, undefined, '만료된 견적은 열람 시도 시 D1에서 즉시 자동 삭제되어야 함');

  // 앞선 만료 요청의 자동 배치 청소(purgeExpiredShortQuotesInBoundD1)로 NullExp1까지 이미 삭제되었음을 먼저 확인
  const alreadyPurged = sqlite
    .prepare("SELECT code FROM gguk2_short_quotes WHERE code = 'NullExp1'")
    .get();
  assert.equal(alreadyPurged, undefined, '만료 청소 시 다른 180일 경과 레거시 행도 함께 정리됨');

  // expires_at_ms가 NULL인 레거시 행에 직접 최초 접속했을 때도 410 차단 + 즉시 삭제되어야 함
  sqlite
    .prepare(
      `INSERT INTO gguk2_short_quotes (code, token, token_sha256, created_at_ms, expires_at_ms)
       VALUES (?, ?, ?, ?, NULL)`
    )
    .run('NullExp2', sampleToken, 'sha_null_exp_2', t0);
  const nullExpRes = await handleQuoteViewShareResolve({
    request: new Request('https://quote-view.pages.dev/api/share-quote/NullExp2'),
    env: { DB: db },
    codeParam: 'NullExp2',
    nowMs: t0 + ONE_HUNDRED_EIGHTY_DAYS_MS + 1000,
  });
  assert.equal(nullExpRes.status, 410);
  const nullRowAfter = sqlite
    .prepare("SELECT code FROM gguk2_short_quotes WHERE code = 'NullExp2'")
    .get();
  assert.equal(nullRowAfter, undefined);

  // quote-view 자체 /api/product-images/:id 프록시 Pages Function 검증
  const imgProxyMod = await import('../functions/api/product-images/[id].js');
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const proxyRes = await imgProxyMod.handleQuoteViewProductImage({
    request: new Request('https://quote-view.pages.dev/api/product-images/a1b2c3d4e5f60718'),
    env: { QUOTE_API_UPSTREAM_ORIGIN: 'https://himart-gguk2.pages.dev' },
    idParam: 'a1b2c3d4e5f60718',
    fetchImpl: async (targetUrl) => {
      assert.equal(
        String(targetUrl),
        'https://himart-gguk2.pages.dev/api/product-images/a1b2c3d4e5f60718'
      );
      return new Response(pngBytes, {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      });
    },
  });
  assert.equal(proxyRes.status, 200);
  assert.equal(proxyRes.headers.get('Content-Type'), 'image/png');
  assert.equal(proxyRes.headers.get('Referrer-Policy'), 'no-referrer');

  // ProposalItemsPopupModal에 외부 wsrv.nl 프록시가 존재하지 않는지 정적 검증
  const popupSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/ProposalItemsPopupModal.tsx'),
    'utf-8'
  );
  assert.ok(!popupSrc.includes('wsrv.nl'), 'quote-view 팝업에서 외부 wsrv.nl 프록시 완전 제거');
});
