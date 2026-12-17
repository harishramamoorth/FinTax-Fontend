import { proxyClientApi } from '../proxy';

type RouteContext = {
  params: {
    clientId: string;
  };
};

export function PUT(request: Request, { params }: RouteContext): Promise<Response> {
  return proxyClientApi(request, `/api/clients/${encodeURIComponent(params.clientId)}`);
}

export function DELETE(request: Request, { params }: RouteContext): Promise<Response> {
  return proxyClientApi(request, `/api/clients/${encodeURIComponent(params.clientId)}`);
}
