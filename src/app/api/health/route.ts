import { NextResponse } from 'next/server';
import type { Health } from '@/types/api';

export async function GET() {
  const health: Health = {
    status: 'ok',
    version: '1.0.0',
    time: new Date().toISOString(),
    database: 'connected',
    mode: 'live',
    provider_configured: true,
    search_configured: true,
    auth_required: false,
  };

  return NextResponse.json(health);
}
