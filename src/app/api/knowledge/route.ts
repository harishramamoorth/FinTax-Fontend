import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db';
import type { KnowledgeItem, Page } from '@/types/api';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get('q') || '').toLowerCase();
  const page = parseInt(searchParams.get('page') || '1', 10);
  const pageSize = parseInt(searchParams.get('page_size') || '10', 10);
  const db = getDatabase();

  let list = db.knowledge;
  if (q) {
    list = list.filter((k) => k.title.toLowerCase().includes(q) || k.content.toLowerCase().includes(q));
  }

  const items: KnowledgeItem[] = list.map((k) => ({
    id: k.id,
    title: k.title,
    snippet: k.content.substring(0, 150),
    tags: k.tags,
    agent_accessible: k.agent_accessible,
    updated_at: k.updated_at,
    score: 1.0,
  }));

  const response: Page<KnowledgeItem> = {
    items: items.slice((page - 1) * pageSize, page * pageSize),
    total: items.length,
    page,
    page_size: pageSize,
  };

  return NextResponse.json(response);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const db = getDatabase();

    const newDoc = {
      id: `k-${Date.now()}`,
      title: body.title || 'Untitled Document',
      content: body.content || '',
      tags: body.tags || [],
      agent_accessible: body.agent_accessible ?? true,
      owner: body.owner || 'Admin',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    db.knowledge.unshift(newDoc);
    return NextResponse.json(newDoc, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: { code: 'create_failed', message: err.message } }, { status: 400 });
  }
}
