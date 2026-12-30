export interface ProxyEnv { API_ORIGIN: string; APP_ORIGIN: string }
export interface ProxyContext { waitUntil?: (promise: Promise<unknown>) => void; cache?: Cache | null }
const PUBLIC_CLASSES_CACHE_CONTROL = 'public, max-age=0, s-maxage=30, stale-while-revalidate=60';
export async function proxyApi(request: Request, env: ProxyEnv, fetchFn: typeof fetch = fetch, ctx?: ProxyContext): Promise<Response> {
  try {
    const base = new URL(env.API_ORIGIN);
    const local = ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname);
    if (base.username || base.password || base.pathname !== '/' || base.search || base.hash ||
      (!local && (base.protocol !== 'https:' || !base.hostname.endsWith('.supabase.co')))) throw Error('Invalid upstream');
    const input = new URL(request.url);
    if (!input.pathname.startsWith('/api/')) return new Response(null, { status: 404 });
    const isPublicClasses = request.method === 'GET' && input.pathname === '/api/public/classes' && !input.search;
    const edgeCache = isPublicClasses
      ? (ctx?.cache !== undefined ? ctx.cache : (typeof caches !== 'undefined' ? (caches as unknown as { default?: Cache }).default ?? null : null))
      : null;
    const cacheKey = isPublicClasses ? new Request(input.origin + '/api/public/classes', { method: 'GET' }) : null;
    if (edgeCache && cacheKey) {
      const hit = await edgeCache.match(cacheKey);
      if (hit) return new Response(hit.body, { status: hit.status, headers: hit.headers });
    }
    const target = new URL(base.origin);
    target.pathname = '/functions/v1/api' + input.pathname;
    target.search = input.search;
    const headers = new Headers();
    const forwardNames = isPublicClasses
      ? ['accept', 'content-type', 'origin', 'if-none-match']
      : ['accept', 'content-type', 'cookie', 'origin', 'if-none-match', 'x-study-owner', 'x-session-role'];
    for (const name of forwardNames) {
      const value = request.headers.get(name); if (value) headers.set(name, value);
    }
    // Cached clients identify their tab through the same-origin page referrer.
    if (!isPublicClasses && !headers.has('x-session-role') && ['/api/auth/me', '/api/auth/logout'].includes(input.pathname)) {
      const referrer = request.headers.get('Referer');
      let page: URL | undefined;
      try { if (referrer) page = new URL(referrer); } catch {}
      if (page?.origin === input.origin) {
        const teacher = page.pathname === '/giao-vien' || page.pathname.startsWith('/giao-vien/');
        headers.set('x-session-role', teacher ? 'teacher' : 'student');
      }
    }
    let body: ArrayBuffer | undefined;
    if (!['GET', 'HEAD'].includes(request.method)) {
      if (Number(request.headers.get('content-length')) > 2_000_000) return new Response(null, { status: 413 });
      body = await request.arrayBuffer();
      if (body.byteLength > 2_000_000) return new Response(null, { status: 413 });
    }
    const upstream = await fetchFn(target, { method: request.method, headers, body, redirect: 'manual' });
    const resultHeaders = new Headers(upstream.headers);
    if (isPublicClasses && upstream.status === 200) {
      resultHeaders.delete('set-cookie');
      resultHeaders.set('Cache-Control', PUBLIC_CLASSES_CACHE_CONTROL);
      const response = new Response(upstream.body, { status: upstream.status, headers: resultHeaders });
      if (edgeCache && cacheKey) {
        const putPromise = edgeCache.put(cacheKey, response.clone()).catch(() => {});
        if (ctx?.waitUntil) ctx.waitUntil(putPromise);
        else void putPromise;
      }
      return response;
    }
    resultHeaders.set('Cache-Control', 'no-store');
    return new Response(upstream.body, { status: upstream.status, headers: resultHeaders });
  } catch { return Response.json({ error: 'Chưa kết nối được máy chủ.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}
export const onRequest = ({ request, env, waitUntil }: { request: Request; env: ProxyEnv; waitUntil?: (promise: Promise<unknown>) => void }) => proxyApi(request, env, fetch, { waitUntil });
