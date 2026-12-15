'use client';

import StaffDocumentManagementTable from '../../../../staff/components/StaffDocumentManagementTable';
import type { DemoDocument, DemoFields } from '../../../../shared/demoWorkflow';

interface AdminReviewQueuePageProps {
  documents: DemoDocument[];
  onApproveDocument: (documentId: string) => void;
  onRequestCorrection: (documentId: string, issue: string, explanation: string, messageToClient: string) => void;
  onRejectDocument: (documentId: string, reason?: string) => void;
  onUpdateFields: (documentId: string, fields: Partial<DemoFields>) => void;
  onDeleteDocument?: (document: DemoDocument) => void;
}

export default function AdminReviewQueuePage({
  documents,
  onApproveDocument,
  onRequestCorrection,
  onRejectDocument,
  onUpdateFields,
  onDeleteDocument,
}: AdminReviewQueuePageProps) {
  return (
    <StaffDocumentManagementTable
      documents={documents}
      onApproveDocument={onApproveDocument}
      onRequestCorrection={onRequestCorrection}
      onRejectDocument={onRejectDocument}
      onUpdateFields={onUpdateFields}
      onDeleteDocument={onDeleteDocument}
    />
  );
}