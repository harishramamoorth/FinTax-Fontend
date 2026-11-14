import { NextRequest, NextResponse } from 'next/server';

export async function POST(
  _req: NextRequest,
  { params }: { params: { userId: string } }
) {
  const temporary_password = `reset-${Math.random().toString(36).substring(2, 8)}!`;
  return NextResponse.json({ temporary_password });
}
