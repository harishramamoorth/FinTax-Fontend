import { proxyClientApi } from './proxy';

export const GET = (request: Request) => proxyClientApi(request, '/api/clients');
export const POST = (request: Request) => proxyClientApi(request, '/api/clients');
