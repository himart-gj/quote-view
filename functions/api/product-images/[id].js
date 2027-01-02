/**
 * 고객 견적 뷰어(quote-view) 자사 서버 제품 이미지 스트리밍 Pages Function
 * 경로: GET /api/product-images/:id
 *
 * [동작 방식]
 * 1) `env.DB` + `env.GGUK2_ASSETS`(R2)가 바인딩된 경우 `gguk2_product_images`에서 직접 초저지연 스트리밍합니다.
 * 2) 미바인딩 환경에서는 `env.QUOTE_API_UPSTREAM_ORIGIN` (`https://himart-gguk2.pages.dev`)에서
 *    제품 이미지를 프록시 스트리밍하여 고객 브라우저가 항상 자사 도메인에서 이미지를 받게 합니다.
 */

const PRODUCT_IMAGE_ID_REGEX = /^[a-f0-9]{16,64}$/i;
const DEFAULT_UPSTREAM_ORIGIN = 'https://himart-gguk2.pages.dev';

const BASE_IMAGE_HEADERS = {
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Cross-Origin-Resource-Policy': 'cross-origin',
};

function base64ToBytes(b64) {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export async function handleQuoteViewProductImage({
  request,
  env = {},
  idParam,
  fetchImpl = globalThis.fetch,
}) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: BASE_IMAGE_HEADERS });
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(JSON.stringify({ ok: false, error: 'Method Not Allowed' }), {
      status: 405,
      headers: { ...BASE_IMAGE_HEADERS, 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const cleanId = String(idParam || '')
    .trim()
    .replace(/\.[a-z0-9]+$/i, '')
    .toLowerCase();
  if (!PRODUCT_IMAGE_ID_REGEX.test(cleanId)) {
    return new Response(JSON.stringify({ ok: false, error: 'INVALID_IMAGE_ID' }), {
      status: 400,
      headers: { ...BASE_IMAGE_HEADERS, 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  // 1) D1 + R2 직접 바인딩 환경 조회
  if (env && env.DB && typeof env.DB.prepare === 'function') {
    try {
      const row = await env.DB
        .prepare(
          `SELECT object_key, mime_type, byte_size, inline_base64
             FROM gguk2_product_images
            WHERE image_id = ?
            LIMIT 1`
        )
        .bind(cleanId)
        .first();
      if (row) {
        let body = null;
        if (env.GGUK2_ASSETS && typeof env.GGUK2_ASSETS.get === 'function') {
          const obj = await env.GGUK2_ASSETS.get(row.object_key);
          if (obj && obj.body) body = obj.body;
        }
        if (!body && row.inline_base64) {
          body = base64ToBytes(row.inline_base64);
        }
        if (body) {
          return new Response(request.method === 'HEAD' ? null : body, {
            status: 200,
            headers: {
              ...BASE_IMAGE_HEADERS,
              'Content-Type': row.mime_type || 'image/jpeg',
              'Cache-Control': 'public, max-age=2592000, immutable',
            },
          });
        }
      }
    } catch {
      // 테이블 미바인딩 시 업스트림 프록시로 안전 폴백
    }
  }

  // 2) 업스트림 통합앱 이미지 서버에서 프록시 스트리밍
  const base = String((env && env.QUOTE_API_UPSTREAM_ORIGIN) || DEFAULT_UPSTREAM_ORIGIN)
    .trim()
    .replace(/\/+$/, '');
  const upstreamUrl = `${base}/api/product-images/${encodeURIComponent(cleanId)}`;
  try {
    const res = await fetchImpl(upstreamUrl, {
      method: request.method,
      headers: { Accept: 'image/*' },
      referrerPolicy: 'no-referrer',
    });
    if (!res.ok) {
      return new Response(JSON.stringify({ ok: false, error: 'IMAGE_NOT_FOUND' }), {
        status: res.status === 400 ? 400 : 404,
        headers: {
          ...BASE_IMAGE_HEADERS,
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    return new Response(request.method === 'HEAD' ? null : res.body, {
      status: 200,
      headers: {
        ...BASE_IMAGE_HEADERS,
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=2592000, immutable',
      },
    });
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'UPSTREAM_ERROR' }), {
      status: 502,
      headers: {
        ...BASE_IMAGE_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }
}

export async function onRequest(context) {
  return handleQuoteViewProductImage({
    request: context.request,
    env: context.env,
    idParam: context.params && context.params.id,
  });
}
