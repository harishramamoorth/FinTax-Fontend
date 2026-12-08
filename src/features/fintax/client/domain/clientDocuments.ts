import type { DriveFile } from '@/services/driveFiles';
import { getBackendBaseUrl } from '@/services/driveFiles';
import type { DemoCategory, DemoDocument } from '../../shared/demoWorkflow';

export type ClientArea = 'formation' | 'payroll' | 'accounting' | 'correspondence';

export function inferDocumentType(file: DriveFile): string {
  if (file.document_type && file.document_type !== 'Document') return file.document_type;

  const lower = file.filename.toLowerCase();
  if (['pass', 'ausweis', 'id_', 'id-', 'id card'].some((term) => lower.includes(term))) return 'ID card / Passport';
  if (lower.includes('gewerbe') || lower.includes('business_reg')) return 'Business registration';
  if (lower.includes('handelsregister') || lower.includes('register')) return 'Commercial register extract';
  if (lower.includes('satzung') || lower.includes('articles')) return 'Articles of association';
  if (lower.includes('steuer') || lower.includes('tax')) return 'Tax number';
  if (lower.includes('iban') || lower.includes('bank details') || lower.includes('bankverbindung')) return 'Bank details (IBAN)';
  if (lower.includes('sozial') || lower.includes('social security')) return 'Social security documents';
  if (lower.includes('kasse') || lower.includes('cash')) return 'Cash Statement';
  if (['konto', 'bank', 'auszug', 'statement'].some((term) => lower.includes(term))) return 'Bank statements';
  if (['lohn', 'gehalt', 'payslip', 'salary'].some((term) => lower.includes(term))) return 'Payslips';
  if (['report', 'bericht', 'journal'].some((term) => lower.includes(term))) return 'Payroll Reports';
  if (['brief', 'letter', 'bescheid', 'amt', 'behorde'].some((term) => lower.includes(term))) return 'Letters from authorities';
  if (['vertrag', 'contract', 'lease', 'miet'].some((term) => lower.includes(term))) return 'Contracts / lease agreements';
  if (file.is_csv) return 'DATEV CSV';
  return file.document_type || 'Document';
}

function toClientDocument(file: DriveFile, clientEmail: string): DemoDocument {
  const categoryText = (file.category || '').toLowerCase();
  const isContract = ['contract', 'lease', 'loan', 'rent', 'vertrag', 'miet'].some((term) =>
    categoryText.includes(term),
  );
  const area: ClientArea =
    categoryText.includes('formation') || categoryText.includes('company')
      ? 'formation'
      : categoryText.includes('payroll')
        ? 'payroll'
        : categoryText.includes('correspondence') || categoryText.includes('letter')
          ? 'correspondence'
          : 'accounting';
  const category: DemoCategory = isContract
    ? 'contract'
    : area === 'formation'
      ? 'company_formation'
      : area === 'payroll'
        ? 'payroll'
        : area === 'correspondence'
          ? 'correspondence'
          : 'bank_statement';
  const documentType = inferDocumentType(file);
  const isComplete =
    file.is_csv ||
    file.pipeline_status === 'ready_for_export' ||
    file.pipeline_status === 'exported';
  const status: DemoDocument['status'] = file.warning
    ? 'action_required'
    : isComplete
      ? 'approved'
      : file.pipeline_status === 'needs_review'
        ? 'review'
        : 'processing';

  return {
    id: file.id,
    name: file.filename,
    clientId: clientEmail,
    periodId: file.month
      ? `${clientEmail}:${file.year}-${String(file.month).padStart(2, '0')}`
      : undefined,
    category,
    area,
    documentType,
    sizeBytes: file.size_bytes,
    mime: file.mime_type || 'application/pdf',
    createdAt: file.uploaded_at,
    updatedAt: file.uploaded_at,
    status,
    workflowStage: file.warning
      ? 'staff_review'
      : isComplete
        ? 'completed'
        : file.pipeline_status === 'needs_review'
          ? 'staff_review'
          : file.pipeline_status === 'extracted' || file.pipeline_status === 'mapped'
            ? 'checks'
            : undefined,
    clientSaved: true,
    sample: false,
    confidence: 0,
    note: file.warning ? `Action needed: ${file.warning}` : documentType,
    validationWarnings: file.warning ? [file.warning] : [],
    clientRequest: file.warning
      ? { reason: file.warning, createdAt: file.uploaded_at }
      : undefined,
    contentUrl: file.content_url || `${getBackendBaseUrl()}/api/files/${file.id}/content`,
    fields: {
      documentDate: '',
      reference: '',
      grossAmount: '',
      vatRate: '',
      vatAmount: '',
      netAmount: '',
      counterparty: '',
      description: documentType,
      debitAccount: '',
      creditAccount: '',
    },
  };
}

export function mapDriveFilesToClientDocuments(
  files: DriveFile[],
  clientEmail: string,
): DemoDocument[] {
  const documentsById = new Map<string, DemoDocument>();
  for (const file of files) {
    if (!documentsById.has(file.id)) {
      documentsById.set(file.id, toClientDocument(file, clientEmail));
    }
  }
  return Array.from(documentsById.values());
}
