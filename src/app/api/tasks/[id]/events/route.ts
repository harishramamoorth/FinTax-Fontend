import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db';

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const db = getDatabase();
  const events = db.taskEvents.filter((e) => e.task_id === params.id);
  return NextResponse.json(events);
}
