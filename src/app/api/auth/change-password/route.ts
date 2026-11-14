import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db';

export async function POST(req: NextRequest) {
  try {
    const db = getDatabase();
    const user = { ...db.users[0], must_change_password: false };
    return NextResponse.json({ user });
  } catch (err: any) {
    return NextResponse.json({ error: { code: 'password_error', message: err.message } }, { status: 400 });
  }
}
