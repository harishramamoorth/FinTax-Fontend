import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db';

export async function PUT(
  _req: NextRequest,
  { params }: { params: { userId: string; clientId: string } }
) {
  const { userId, clientId } = params;
  const db = getDatabase();
  const user = db.users.find((u) => u.id === userId);

  if (user && !user.assigned_client_ids.includes(clientId)) {
    user.assigned_client_ids.push(clientId);
  }

  return new NextResponse(null, { status: 204 });
}
