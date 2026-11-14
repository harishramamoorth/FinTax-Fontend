import { NextResponse } from 'next/server';
import type { ValidationResult } from '@/types/api';

export async function POST() {
  const result: ValidationResult = {
    valid: true,
    issues: [],
    order: ['node-start', 'node-ocr', 'node-skr03', 'node-audit'],
  };
  return NextResponse.json(result);
}
