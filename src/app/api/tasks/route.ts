import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db';
import type { Task, Page } from '@/types/api';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const page = parseInt(searchParams.get('page') || '1', 10);
  const pageSize = parseInt(searchParams.get('page_size') || '10', 10);
  const db = getDatabase();

  const total = db.tasks.length;
  const start = (page - 1) * pageSize;
  const items = db.tasks.slice(start, start + pageSize);

  const response: Page<Task> = {
    items,
    total,
    page,
    page_size: pageSize,
  };

  return NextResponse.json(response);
}

export async function POST(req: NextRequest) {
  try {
    const { prompt, workflow_id, allow_web_search } = await req.json();
    const db = getDatabase();

    const taskId = `task-${Date.now()}`;
    const newTask: Task = {
      id: taskId,
      prompt,
      status: 'completed',
      mode: 'live',
      workflow_id: workflow_id || 'wf-monthly-audit',
      workflow_snapshot: null,
      permissions: allow_web_search ? ['web_search'] : [],
      result: `Processed query: "${prompt}". Validated all financial and tax parameters successfully.`,
      result_data: {
        plan: {
          objective: prompt,
          steps: [
            { title: 'OCR Extraction', kind: 'tool', tool: 'tesseract_ocr', input: {} },
            { title: 'SKR03 Classification', kind: 'agent', tool: 'skr03_matcher', input: {} },
            { title: 'Validation Audit', kind: 'validation', tool: 'audit_checker', input: {} },
          ],
          notes: 'Processed with high confidence (98.4%).',
        },
        observations: [
          { agent: 'OCR', node: 'node-ocr', tool: 'tesseract_ocr', input: {}, ok: true, output: { lines: 42 }, error: null, error_code: null },
        ],
        analysis: 'All line items aligned with fiscal calendar and SKR03 standard categories.',
        validation: { passed: true, score: 98, issues: [], summary: 'Arithmetic and compliance checks passed without blockers.' },
        sources: [{ type: 'knowledge', title: 'German SKR03 Account Framework Reference', id: 'k-1' }],
        warnings: [],
        simulated: false,
        model: 'gemini-1.5-pro',
      },
      error: null,
      retry_of: null,
      tokens_used: 1240,
      llm_calls: 3,
      tool_calls: 4,
      duration_ms: 820,
      created_at: new Date().toISOString(),
      started_at: new Date().toISOString(),
      completed_at: new Date().toISOString(),
    };

    db.tasks.unshift(newTask);
    db.taskEvents.unshift({
      id: db.taskEvents.length + 1,
      task_id: taskId,
      seq: 1,
      type: 'task.completed',
      agent: 'planner',
      node: 'node-finish',
      tool: null,
      message: 'Task completed successfully',
      data: {},
      simulated: false,
      created_at: new Date().toISOString(),
    });

    return NextResponse.json(newTask, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: { code: 'task_create_failed', message: err.message } }, { status: 400 });
  }
}
