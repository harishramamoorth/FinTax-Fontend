import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db';

export async function PUT(req: NextRequest) {
  try {
    const p = await req.json();
    const db = getDatabase();
    db.settings.preferences = { ...db.settings.preferences, ...p };
    return NextResponse.json(db.settings.preferences);
  } catch (err: any) {
    return NextResponse.json({ error: { code: 'bad_request', message: err.message } }, { status: 400 });
  }
}
