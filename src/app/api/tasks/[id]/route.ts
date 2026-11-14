import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db';

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const db = getDatabase();
  const task = db.tasks.find((t) => t.id === params.id);
  if (task) {
    return NextResponse.json(task);
  }
  return NextResponse.json({ error: { code: 'not_found', message: 'Task not found' } }, { status: 404 });
}
