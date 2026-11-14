import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db';

export async function POST(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const db = getDatabase();
  const task = db.tasks.find((t) => t.id === params.id);
  if (task) {
    task.status = 'running';
    setTimeout(() => {
      task.status = 'completed';
    }, 500);
    return NextResponse.json(task);
  }
  return NextResponse.json({ error: { code: 'not_found', message: 'Task not found' } }, { status: 404 });
}
