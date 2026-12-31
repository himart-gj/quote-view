/**
 * 고객 견적 뷰어(quote-view) 단축 코드 조회 Pages Function
 * 경로: GET /api/share-quote/:code
 *
 * [동작 방식]
 * 1) `env.DB` (통합앱 D1 `himart-gguk2-db` / `himart-gguk2-db-preview`)가 바인딩되어 있으면
 *    `gguk2_short_quotes` 테이블에서 직접 초저지연 조회 후 hit_count/last_opened_at을 갱신합니다.
 * 2) `env.DB`가 바인딩되지 않은 프리뷰 환경이라도 `env.QUOTE_API_UPSTREAM_ORIGIN`
 *    (기본값 `https://himart-gguk2.pages.dev`)으로 안전하게 프록시 조회하여 무중단 동작합니다.
 *
 * [보안 규칙]
 * - 모든 응답에 `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow, noarchive`,
 *   `Cache-Control: private, no-store` 강제 부착.
 */

const SHORT_CODE_REGEX = /^[A-Za-z0-9_-]{4,16}$/;
const DEFAULT_UPSTREAM_ORIGIN = 'https://himart-gguk2.pages.dev';

const BASE_QUOTE_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonQuoteResponse(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: BASE_QUOTE_HEADERS,
  });
}

async function resolveFromBoundD1(db, cleanCode, nowMs) {
  const row = await db
    .prepare(
      `SELECT code, token, created_at_ms, expires_at_ms
         FROM gguk2_short_quotes
        WHERE code = ?
        LIMIT 1`
    )
    .bind(cleanCode)
    .first();

  if (!row || !row.token) {
    return jsonQuoteResponse(404, {
      ok: false,
      code: 'SHORT_CODE_NOT_FOUND',
      error: '견적 단축 링크를 찾을 수 없습니다.',
    });
  }

  if (row.expires_at_ms !== null && row.expires_at_ms !== undefined) {
    const expMs = Number(row.expires_at_ms);
    if (Number.isFinite(expMs) && expMs > 0 && expMs <= nowMs) {
      return jsonQuoteResponse(410, {
        ok: false,
        code: 'SHORT_CODE_EXPIRED',
        error: '만료된 견적 링크입니다.',
      });
    }
  }

  await db
    .prepare(
      `UPDATE gguk2_short_quotes
          SET hit_count = COALESCE(hit_count, 0) + 1,
              last_accessed_at_ms = ?
        WHERE code = ?`
    )
    .bind(nowMs, cleanCode)
    .run()
    .catch(() => {});

  const createdAtIso = Number(row.created_at_ms)
    ? new Date(Number(row.created_at_ms)).toISOString()
    : null;

  return jsonQuoteResponse(200, {
    ok: true,
    code: String(row.code),
    token: String(row.token),
    createdAt: createdAtIso,
  });
}

async function resolveFromUpstream(upstreamOrigin, cleanCode, fetchImpl) {
  const base = String(upstreamOrigin || DEFAULT_UPSTREAM_ORIGIN)
    .trim()
    .replace(/\/+$/, '');
  const targetUrl = `${base}/api/share-quote/${encodeURIComponent(cleanCode)}`;
  const res = await fetchImpl(targetUrl, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    referrerPolicy: 'no-referrer',
  });
  const text = await res.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  if (!parsed || typeof parsed !== 'object') {
    return jsonQuoteResponse(502, {
      ok: false,
      code: 'UPSTREAM_INVALID_RESPONSE',
      error: '견적 조회 서버 응답을 확인할 수 없습니다.',
    });
  }
  return jsonQuoteResponse(res.status, parsed);
}

export async function handleQuoteViewShareResolve({
  request,
  env = {},
  codeParam,
  nowMs = Date.now(),
  fetchImpl = globalThis.fetch,
}) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: BASE_QUOTE_HEADERS });
  }
  if (request.method !== 'GET') {
    return jsonQuoteResponse(405, {
      ok: false,
      code: 'METHOD_NOT_ALLOWED',
      error: 'Method Not Allowed',
    });
  }

  const cleanCode = String(codeParam || '').trim();
  if (!SHORT_CODE_REGEX.test(cleanCode)) {
    return jsonQuoteResponse(400, {
      ok: false,
      code: 'INVALID_SHORT_CODE',
      error: '유효하지 않은 견적 코드 형식입니다.',
    });
  }

  if (env && env.DB && typeof env.DB.prepare === 'function') {
    return resolveFromBoundD1(env.DB, cleanCode, nowMs);
  }

  return resolveFromUpstream(
    env && env.QUOTE_API_UPSTREAM_ORIGIN,
    cleanCode,
    fetchImpl
  );
}

export async function onRequest(context) {
  return handleQuoteViewShareResolve({
    request: context.request,
    env: context.env,
    codeParam: context.params && context.params.code,
  });
}
