import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db';

export async function GET(req: NextRequest) {
  const db = getDatabase();
  const auth = req.headers.get('authorization') || '';
  const user = auth === 'Bearer demo-jwt-token-admin'
    ? db.users.find((candidate) => candidate.role === 'admin')
    : auth === 'Bearer demo-jwt-token-staff'
      ? db.users.find((candidate) => candidate.role === 'staff')
      : undefined;

  if (!user) {
    return NextResponse.json(
      { error: { code: 'unauthorized', message: 'A valid session is required.' } },
      { status: 401 },
    );
  }

  return NextResponse.json({ user });
}
