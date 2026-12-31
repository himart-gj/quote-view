/**
 * 고객 견적 뷰어(quote-view) 단축 링크 리다이렉트 핸들러
 * 경로: GET /q/:code  ->  302 Redirect `/?q=:code`
 *
 * [보안 규칙]
 * - `Referrer-Policy: no-referrer` + `X-Robots-Tag: noindex, nofollow, noarchive` 필수 부착
 * - 코드 포맷(`^[A-Za-z0-9_-]{4,16}$`) 화이트리스트 검증으로 Open Redirect 차단
 */

const REDIRECT_SECURITY_HEADERS = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
};

export async function handleShortQuoteRedirect({ request, codeParam }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: REDIRECT_SECURITY_HEADERS,
    });
  }

  const cleanCode = String(codeParam || '').trim();
  if (!/^[A-Za-z0-9_-]{4,16}$/.test(cleanCode)) {
    return new Response('Invalid Quote Link', {
      status: 400,
      headers: {
        ...REDIRECT_SECURITY_HEADERS,
        'Content-Type': 'text/plain; charset=utf-8',
      },
    });
  }

  const url = new URL(request.url);
  const destination = `${url.origin}/?q=${encodeURIComponent(cleanCode)}`;

  return new Response(null, {
    status: 302,
    headers: {
      ...REDIRECT_SECURITY_HEADERS,
      Location: destination,
    },
  });
}

export async function onRequest(context) {
  return handleShortQuoteRedirect({
    request: context.request,
    codeParam: context.params && context.params.code,
  });
}
