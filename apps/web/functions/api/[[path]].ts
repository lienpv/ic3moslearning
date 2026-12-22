export interface ProxyEnv { API_ORIGIN: string; APP_ORIGIN: string }
export async function proxyApi(request: Request, env: ProxyEnv, fetchFn: typeof fetch = fetch): Promise<Response> {
  try {
    const base = new URL(env.API_ORIGIN);
    const local = ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname);
    if (base.username || base.password || base.pathname !== '/' || base.search || base.hash ||
      (!local && (base.protocol !== 'https:' || !base.hostname.endsWith('.supabase.co')))) throw Error('Invalid upstream');
    const input = new URL(request.url);
    if (!input.pathname.startsWith('/api/')) return new Response(null, { status: 404 });
    const target = new URL(base.origin);
    target.pathname = '/functions/v1/api' + input.pathname;
    target.search = input.search;
    const headers = new Headers();
    for (const name of ['accept', 'content-type', 'cookie', 'origin', 'if-none-match', 'x-study-owner', 'x-session-role']) {
      const value = request.headers.get(name); if (value) headers.set(name, value);
    }
    let body: ArrayBuffer | undefined;
    if (!['GET', 'HEAD'].includes(request.method)) {
      if (Number(request.headers.get('content-length')) > 2_000_000) return new Response(null, { status: 413 });
      body = await request.arrayBuffer();
      if (body.byteLength > 2_000_000) return new Response(null, { status: 413 });
    }
    const upstream = await fetchFn(target, { method: request.method, headers, body, redirect: 'manual' });
    const resultHeaders = new Headers(upstream.headers);
    resultHeaders.set('Cache-Control', 'no-store');
    return new Response(upstream.body, { status: upstream.status, headers: resultHeaders });
  } catch { return Response.json({ error: 'Chưa kết nối được máy chủ.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}
export const onRequest = ({ request, env }: { request: Request; env: ProxyEnv }) => proxyApi(request, env);
