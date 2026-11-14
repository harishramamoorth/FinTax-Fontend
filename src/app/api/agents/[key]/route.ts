import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db';

export async function PUT(
  req: NextRequest,
  { params }: { params: { key: string } }
) {
  try {
    const body = await req.json();
    const db = getDatabase();
    const agent = db.agents.find((a) => a.key === params.key);
    if (agent) {
      Object.assign(agent, body);
      return NextResponse.json(agent);
    }
    return NextResponse.json({ error: { code: 'not_found', message: 'Agent not found' } }, { status: 404 });
  } catch (err: any) {
    return NextResponse.json({ error: { code: 'update_failed', message: err.message } }, { status: 400 });
  }
}
