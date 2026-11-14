import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db';

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body = await req.json();
    const db = getDatabase();
    const wf = db.workflows.find((w) => w.id === params.id);
    if (wf) {
      Object.assign(wf, body, { updated_at: new Date().toISOString() });
      return NextResponse.json(wf);
    }
    return NextResponse.json({ error: { code: 'not_found', message: 'Workflow not found' } }, { status: 404 });
  } catch (err: any) {
    return NextResponse.json({ error: { code: 'update_failed', message: err.message } }, { status: 400 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const db = getDatabase();
  const idx = db.workflows.findIndex((w) => w.id === params.id);
  if (idx >= 0) {
    db.workflows.splice(idx, 1);
  }
  return new NextResponse(null, { status: 204 });
}
