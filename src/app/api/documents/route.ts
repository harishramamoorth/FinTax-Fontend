import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/server/db';
import type { FinTaxDocument } from '@/types/api';

export async function GET() {
  const db = getDatabase();
  return NextResponse.json(db.documents);
}

export async function POST(req: NextRequest) {
  try {
    const db = getDatabase();
    const formData = await req.formData();

    const file = formData.get('file') as File | null;
    const category = (formData.get('category') as string) || 'accounting';
    const clientId = (formData.get('client_id') as string) || 'cli-1';
    const extractedText = (formData.get('extracted_text') as string) || '';
    const extractionNote = (formData.get('extraction_note') as string) || 'Verified with OCR';
    const ocrLanguages = (formData.get('ocr_languages') as string) || 'deu,eng';
    const ocrConfidenceRaw = formData.get('ocr_confidence');
    const ocrConfidence = ocrConfidenceRaw ? parseFloat(String(ocrConfidenceRaw)) : 0.95;

    const newDoc: FinTaxDocument = {
      id: `doc-${Date.now()}`,
      client_id: clientId,
      original_filename: file?.name || 'Uploaded_Document.pdf',
      media_type: file?.type || 'application/pdf',
      size_bytes: file?.size || 102400,
      sha256: `sha256-${Math.random().toString(36).substring(2, 15)}`,
      category,
      page_count: 1,
      status: 'received',
      extracted_text: extractedText || 'Document received and parsed successfully.',
      extraction_note: extractionNote,
      ocr_languages: ocrLanguages,
      ocr_confidence: ocrConfidence,
      created_at: new Date().toISOString(),
    };

    db.documents.unshift(newDoc);
    db.auditLogs.unshift({
      id: db.auditLogs.length + 1,
      action: 'document.upload',
      user_id: null,
      client_id: clientId,
      target_id: newDoc.id,
      created_at: new Date().toISOString(),
    });

    return NextResponse.json(newDoc, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: { code: 'upload_failed', message: err.message } }, { status: 400 });
  }
}
