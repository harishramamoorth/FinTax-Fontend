import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db';

export async function PATCH(
  _req: NextRequest,
  { params }: { params: { userId: string } }
) {
  const db = getDatabase();
  const user = db.users.find((u) => u.id === params.userId);
  if (user) {
    user.enabled = !user.enabled;
    return NextResponse.json({ id: user.id, enabled: user.enabled });
  }
  return NextResponse.json({ error: { code: 'not_found', message: 'User not found' } }, { status: 404 });
}
