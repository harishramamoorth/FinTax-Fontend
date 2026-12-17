const backendBaseUrl = (process.env.NEXT_PUBLIC_FASTAPI_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');

export async function proxyClientApi(request: Request, backendPath: string): Promise<Response> {
  const requestUrl = new URL(request.url);
  const targetUrl = new URL(`${backendBaseUrl}${backendPath}`);
  targetUrl.search = requestUrl.search;

  const headers = new Headers();
  for (const name of ['accept', 'authorization', 'content-type', 'x-user-role']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  const method = request.method.toUpperCase();
  const body = method === 'GET' || method === 'HEAD' || method === 'DELETE'
    ? undefined
    : await request.arrayBuffer();

  const upstreamResponse = await fetch(targetUrl, {
    method,
    headers,
    body,
    cache: 'no-store',
  });

  const responseHeaders = new Headers(upstreamResponse.headers);
  responseHeaders.delete('content-encoding');
  responseHeaders.delete('content-length');
  responseHeaders.delete('transfer-encoding');

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  });
}
