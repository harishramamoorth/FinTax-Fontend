import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({
    client_number: 'FT-2026-101',
    company_name: 'Muster GmbH',
  });
}
