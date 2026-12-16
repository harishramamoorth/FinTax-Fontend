const backendBaseUrl = (process.env.NEXT_PUBLIC_FASTAPI_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');

async function proxyClients(request: Request): Promise<Response> {
  const requestUrl = new URL(request.url);
  const targetUrl = new URL(`${backendBaseUrl}/api/clients`);
  targetUrl.search = requestUrl.search;

  const headers = new Headers();
  for (const name of ['accept', 'authorization', 'content-type', 'x-user-role']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  const body = request.method === 'GET' || request.method === 'HEAD'
    ? undefined
    : await request.arrayBuffer();

  const upstreamResponse = await fetch(targetUrl, {
    method: request.method,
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

export const GET = proxyClients;
export const POST = proxyClients;
