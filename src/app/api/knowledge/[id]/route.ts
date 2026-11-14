import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db';

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const db = getDatabase();
  const doc = db.knowledge.find((k) => k.id === params.id);
  if (doc) {
    return NextResponse.json(doc);
  }
  return NextResponse.json({ error: { code: 'not_found', message: 'Document not found' } }, { status: 404 });
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body = await req.json();
    const db = getDatabase();
    const doc = db.knowledge.find((k) => k.id === params.id);
    if (doc) {
      Object.assign(doc, body, { updated_at: new Date().toISOString() });
      return NextResponse.json(doc);
    }
    return NextResponse.json({ error: { code: 'not_found', message: 'Document not found' } }, { status: 404 });
  } catch (err: any) {
    return NextResponse.json({ error: { code: 'update_failed', message: err.message } }, { status: 400 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const db = getDatabase();
  const idx = db.knowledge.findIndex((k) => k.id === params.id);
  if (idx >= 0) {
    db.knowledge.splice(idx, 1);
  }
  return new NextResponse(null, { status: 204 });
}
