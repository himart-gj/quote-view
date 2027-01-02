/**
 * 고객 견적 뷰어(quote-view) 단축 코드 조회 Pages Function
 * 경로: GET /api/share-quote/:code
 *
 * [동작 방식]
 * 1) `env.DB` (통합앱 D1 `himart-gguk2-db` / `himart-gguk2-db-preview`)가 바인딩되어 있으면
 *    `gguk2_short_quotes` 테이블에서 직접 초저지연 조회 후 hit_count/last_accessed_at_ms를 갱신합니다.
 * 2) 열람 유효기간(180일)이 경과한 견적은 즉시 D1에서 자동 삭제하고 HTTP 410을 반환합니다.
 * 3) `env.DB`가 바인딩되지 않은 환경이라도 `env.QUOTE_API_UPSTREAM_ORIGIN`
 *    (기본값 `https://himart-gguk2.pages.dev`)으로 안전하게 프록시 조회하여 무중단 동작합니다.
 */

const SHORT_CODE_REGEX = /^[A-Za-z0-9_-]{4,16}$/;
const DEFAULT_UPSTREAM_ORIGIN = 'https://himart-gguk2.pages.dev';
const MAX_QUOTE_RETENTION_MS = 180 * 24 * 60 * 60 * 1000; // 180일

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

async function purgeExpiredShortQuotesInBoundD1(db, nowMs) {
  const legacyCutoffMs = nowMs - MAX_QUOTE_RETENTION_MS;
  await db
    .prepare(
      `DELETE FROM gguk2_short_quotes
        WHERE (expires_at_ms IS NOT NULL AND expires_at_ms <= ?)
           OR (expires_at_ms IS NULL AND created_at_ms <= ?)`
    )
    .bind(nowMs, legacyCutoffMs)
    .run()
    .catch(() => {});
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

  const createdMs = Number(row.created_at_ms) || 0;
  const effectiveExpMs =
    row.expires_at_ms !== null && row.expires_at_ms !== undefined && Number(row.expires_at_ms) > 0
      ? Number(row.expires_at_ms)
      : createdMs > 0
      ? createdMs + MAX_QUOTE_RETENTION_MS
      : nowMs + MAX_QUOTE_RETENTION_MS;

  if (Number.isFinite(effectiveExpMs) && effectiveExpMs <= nowMs) {
    await db
      .prepare('DELETE FROM gguk2_short_quotes WHERE code = ?')
      .bind(cleanCode)
      .run()
      .catch(() => {});
    await purgeExpiredShortQuotesInBoundD1(db, nowMs);
    return jsonQuoteResponse(410, {
      ok: false,
      code: 'SHORT_CODE_EXPIRED',
      error: '열람 유효기간(180일)이 만료되어 삭제된 견적 링크입니다.',
    });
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

  const createdAtIso = createdMs ? new Date(createdMs).toISOString() : null;
  const expiresAtIso = Number.isFinite(effectiveExpMs)
    ? new Date(effectiveExpMs).toISOString()
    : null;

  return jsonQuoteResponse(200, {
    ok: true,
    code: String(row.code),
    token: String(row.token),
    createdAt: createdAtIso,
    expiresAt: expiresAtIso,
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
