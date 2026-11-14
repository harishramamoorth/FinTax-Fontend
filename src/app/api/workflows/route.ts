import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db';
import type { Workflow, Page } from '@/types/api';

export async function GET() {
  const db = getDatabase();
  const response: Page<Workflow> = {
    items: db.workflows,
    total: db.workflows.length,
    page: 1,
    page_size: 20,
  };
  return NextResponse.json(response);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const db = getDatabase();

    const newWf: Workflow = {
      id: `wf-${Date.now()}`,
      name: body.name || 'Custom Workflow',
      description: body.description || '',
      definition: body.definition,
      version: 1,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    db.workflows.push(newWf);
    return NextResponse.json(newWf, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: { code: 'bad_request', message: err.message } }, { status: 400 });
  }
}
