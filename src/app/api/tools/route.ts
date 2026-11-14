import { NextResponse } from 'next/server';

export async function GET() {
  const tools = [
    { name: 'tesseract_ocr', description: 'Extract text from scanned PDFs, receipts, and invoices', enabled: true },
    { name: 'skr03_matcher', description: 'Deterministic lookup and AI classification for German SKR03 accounts', enabled: true },
    { name: 'vat_arithmetic', description: 'Cross-checks Net, VAT percentages (19%, 7%, 0%), and Gross totals', enabled: true },
    { name: 'bank_statement_parser', description: 'Extracts closing/opening balance and transaction line items', enabled: true },
    { name: 'audit_checker', description: 'Checks date bounds, missing documents, and checklist rules', enabled: true },
  ];
  return NextResponse.json(tools);
}
