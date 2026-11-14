import { NextResponse } from 'next/server';
import type { WorkflowMeta } from '@/types/api';

export async function GET() {
  const meta: WorkflowMeta = {
    node_types: ['trigger', 'ocr', 'agent', 'tool', 'validation', 'export'],
    tools_by_type: {
      ocr: ['tesseract_ocr', 'pdf_text_extract'],
      agent: ['planner', 'analysis', 'validation'],
      validation: ['arithmetic_checker', 'checklist_checker', 'continuity_checker'],
      export: ['agenda_csv_export', 'audit_report_pdf'],
    },
    starter: {
      nodes: [
        { id: '1', type: 'trigger', label: 'Document Received', position: { x: 50, y: 100 }, config: {} },
        { id: '2', type: 'ocr', label: 'OCR Extraction', position: { x: 250, y: 100 }, config: {} },
        { id: '3', type: 'agent', label: 'SKR03 Classifier', position: { x: 450, y: 100 }, config: {} },
      ],
      edges: [
        { source: '1', target: '2' },
        { source: '2', target: '3' },
      ],
    },
    tool_schemas: {},
  };

  return NextResponse.json(meta);
}
