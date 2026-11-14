import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db';

export async function GET(req: NextRequest) {
  const db = getDatabase();
  const auth = req.headers.get('authorization') || '';

  let user = db.users[2]; // default client demo

  if (auth.includes('admin')) {
    user = db.users[0];
  } else if (auth.includes('staff')) {
    user = db.users[1];
  }

  return NextResponse.json({ user });
}
