'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  Filter,
  FileText,
  Download,
  Eye,
  AlertTriangle,
  CheckCircle2,
  Clock,
  RotateCw,
  Calendar,
  Building2,
  Receipt,
  FolderOpen,
  ArrowUpDown,
  X,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Layers,
  FileSpreadsheet,
  Check,
  ArrowLeft,
  Upload,
  HardDrive,
  Cpu,
  GitBranch,
  UserCheck,
  Sparkles,
  ArrowRight,
  Info,
  Lock,
  Users,
  DollarSign,
  SlidersHorizontal,
  RefreshCw,
  FileCheck2,
  Trash2,
  ZoomIn,
  ZoomOut,
  Copy,
  FileCode,
  ScanLine,
  Image as ImageIcon,
} from 'lucide-react';
import { Badge, Button } from '@/components/ui/primitives';
import type { DemoDocument, DemoCategory } from '../../shared/demoWorkflow';
import { usePortalLanguage, localizeMonthName, portalCategory } from '../../shared/portalLanguage';
import { t3 } from '../clientPageUtils';
import { useDemoDocumentsStore } from '@/stores/demoDocumentsStore';
import { checkClientDeletionWindow, deleteAccountingDriveFile } from '@/services/driveFiles';
import { getISOWeekInfo, isDateInRecentPreset, type RecentPreset } from '../../shared/dateFilterUtils';
import {
  buildOcrRecordFromDemoDocument,
  generateClientPdfBlobUrl,
  getRecordDocumentUrl,
  parseWarningIssues,
  type PaddleOcrRecord,
  type PaddleOcrLine,
} from '@/services/paddleOcr';

export type WorkflowStageKey =
  | 'intake_drive'
  | 'routing'
  | 'ai_skr03'
  | 'staff_review'
  | 'agenda_csv';

export interface DocumentWorkflowInfo {
  isFinancial: boolean;
  stageName: string;
  stepNumber: number; // 1 to 5
  statusLabel: string;
  tone: 'storage' | 'ai' | 'review' | 'action' | 'approved';
  description: string;
  drivePath: string;
  steps: {
    id: number;
    title: string;
    description: string;
    status: 'completed' | 'active' | 'action_required' | 'pending' | 'skipped';
    actor: string;
    timestamp?: string;
  }[];
}

function requiresClientAction(status: DemoDocument['status']): boolean {
  return status === 'action_required'
    || status === 'rejected'
    || status === 'needs_information'
    || status === 'password_required';
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DOCUMENT_SORT_OPTIONS = [
  { value: 'newest', label: 'Upload date: newest' },
  { value: 'oldest', label: 'Upload date: oldest' },
  { value: 'date_desc', label: 'Document date: newest' },
  { value: 'date_asc', label: 'Document date: oldest' },
  { value: 'amount_desc', label: 'Amount: highest first' },
  { value: 'amount_asc', label: 'Amount: lowest first' },
  { value: 'name', label: 'File name: A–Z' },
] as const;
type DocumentSort = typeof DOCUMENT_SORT_OPTIONS[number]['value'];

function documentDate(doc: DemoDocument): Date | null {
  for (const value of [doc.fields?.documentDate, doc.createdAt]) {
    if (!value) continue;
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    const date = dateOnly
      ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
      : new Date(value);
    if (Number.isNaN(date.getTime())) continue;
    if (dateOnly && (
      date.getFullYear() !== Number(dateOnly[1])
      || date.getMonth() + 1 !== Number(dateOnly[2])
      || date.getDate() !== Number(dateOnly[3])
    )) continue;
    return date;
  }
  return null;
}

function documentMonthKey(doc: DemoDocument): string | null {
  const date = documentDate(doc);
  return date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}` : null;
}

function uploadTimestamp(doc: DemoDocument): number {
  const timestamp = new Date(doc.createdAt).getTime();
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

function documentAmount(doc: DemoDocument): number | null {
  const value = doc.fields?.grossAmount?.trim();
  if (!value) return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

function formatUploadDate(doc: DemoDocument): string {
  const timestamp = uploadTimestamp(doc);
  return timestamp ? new Date(timestamp).toLocaleDateString('en-US', { timeZone: 'UTC' }) : 'Date unavailable';
}

export function getDocumentWorkflowInfo(doc: DemoDocument, companyName: string): DocumentWorkflowInfo {
  const isFinancial = ['purchase_invoice', 'sales_invoice', 'receipt', 'bank_statement'].includes(doc.category);
  const drivePath = doc.folder || 'Storage location not provided';
  const createdAt = doc.createdAt ? new Date(doc.createdAt) : null;
  const createdDateStr = createdAt && !Number.isNaN(createdAt.getTime())
    ? createdAt.toLocaleDateString('en-US', { timeZone: 'UTC' })
    : 'Date unavailable';
  const isPasswordRequired = doc.status === 'password_required';
  const isActionReq = requiresClientAction(doc.status);

  if (!isFinancial && isActionReq) {
    const actionDescription = isPasswordRequired
      ? 'Upload an accessible copy of this file to continue secure processing.'
      : doc.status === 'needs_information'
      ? 'Additional information is needed from the client before this record can be archived.'
      : doc.status === 'rejected'
      ? 'This record could not be accepted. Upload a corrected or replacement copy to continue.'
      : 'A client correction is required before this record can be archived.';

    return {
      isFinancial: false,
      stageName: isPasswordRequired
        ? 'Password-Protected File'
        : doc.status === 'needs_information'
        ? 'Additional Information Required'
        : doc.status === 'rejected'
        ? 'Replacement Document Required'
        : 'Client Follow-up Required',
      stepNumber: 3,
      statusLabel: isPasswordRequired ? 'Password Required' : 'Action Required',
      tone: 'action',
      description: actionDescription,
      drivePath,
      steps: [
        {
          id: 1,
          title: 'Client Intake & Upload',
          description: 'File uploaded and synchronized to the client workspace.',
          status: 'completed',
          actor: `${companyName} (Client)`,
          timestamp: createdDateStr,
        },
        {
          id: 2,
          title: 'Document Classification',
          description: 'Identified as a corporate record for the client document library.',
          status: 'completed',
          actor: 'FinTax Smart Classifier',
          timestamp: createdDateStr,
        },
        {
          id: 3,
          title: isPasswordRequired ? 'Secure File Check' : 'Client Follow-up',
          description: actionDescription,
          status: 'action_required',
          actor: isPasswordRequired ? 'FinTax Document Engine' : 'FinTax Vault Review',
        },
        {
          id: 4,
          title: 'Cloud Vault Archive',
          description: 'Will continue after the requested client action is complete.',
          status: 'pending',
          actor: 'FinTax Document Storage',
        },
        {
          id: 5,
          title: 'Available in Portal',
          description: 'The record will be available for inspection and download after archive.',
          status: 'pending',
          actor: 'FinTax Portal',
        },
      ],
    };
  }

  if (!isFinancial) {
    return {
      isFinancial: false,
      stageName: 'Company Document Vault',
      stepNumber: 2,
      statusLabel: 'Cloud Vault Stored',
      tone: 'storage',
      description: 'Corporate non-accounting record stored in the company document vault.',
      drivePath,
      steps: [
        {
          id: 1,
          title: 'Intake & Drive Sync',
          description: 'Uploaded and stored in the client document library.',
          status: 'completed',
          actor: `${companyName} (Client)`,
          timestamp: createdDateStr,
        },
        {
          id: 2,
          title: 'Document Classification',
          description: 'Categorized as corporate non-accounting document (Formation, Payroll or Correspondence).',
          status: 'completed',
          actor: 'FinTax Smart Classifier',
          timestamp: createdDateStr,
        },
        {
          id: 3,
          title: 'Cloud Vault Archive',
          description: 'Safely archived in encrypted cloud storage with tamper-evident audit log.',
          status: 'completed',
          actor: 'FinTax Document Storage',
          timestamp: createdDateStr,
        },
        {
          id: 4,
          title: 'Bookkeeping Exemption',
          description: 'Document is not a commercial invoice. Excluded from tax booking journal.',
          status: 'skipped',
          actor: 'System Rule Engine',
        },
        {
          id: 5,
          title: 'Available in Portal',
          description: 'Available for immediate search, inspection, and download at any time.',
          status: 'completed',
          actor: 'FinTax Portal',
        },
      ],
    };
  }

  // Financial documents (Invoices & Statements)
  const isApproved = doc.status === 'approved';
  const isReview = doc.status === 'review';
  const confidencePct = Math.round(doc.confidence * 100);
  const net = doc.fields?.netAmount ? `€${doc.fields.netAmount}` : 'not provided';
  const vat = doc.fields?.vatAmount ? `€${doc.fields.vatAmount}` : 'not provided';
  const skr = doc.fields?.debitAccount || 'not assigned';

  if (isActionReq) {
    const actionDescription = isPasswordRequired
      ? 'Upload an accessible copy of this file to continue secure processing.'
      : doc.status === 'needs_information'
      ? 'Additional information is needed from the client before this document can continue.'
      : doc.status === 'rejected'
      ? 'This document could not be accepted. Upload a corrected or replacement copy to continue.'
      : 'Staff tax review identified a discrepancy. A client correction is required before export.';

    return {
      isFinancial: true,
      stageName: isPasswordRequired
        ? 'Password-Protected File'
        : doc.status === 'needs_information'
        ? 'Additional Information Required'
        : doc.status === 'rejected'
        ? 'Replacement Document Required'
        : 'Correction Required from Client',
      stepNumber: isPasswordRequired ? 3 : 4,
      statusLabel: isPasswordRequired ? 'Password Required' : 'Action Required',
      tone: 'action',
      description: actionDescription,
      drivePath,
      steps: [
        {
          id: 1,
          title: 'Client Intake & Upload',
          description: 'File uploaded and recorded in the client document library.',
          status: 'completed',
          actor: `${companyName} (Client)`,
          timestamp: createdDateStr,
        },
        {
          id: 2,
          title: 'Document Classification',
          description: 'Recognized as financial voucher / tax invoice.',
          status: 'completed',
          actor: 'FinTax Classifier',
          timestamp: createdDateStr,
        },
        {
          id: 3,
          title: isPasswordRequired ? 'Secure Document Processing' : 'Data Extraction & Proposed SKR03',
          description: isPasswordRequired
            ? 'Processing is paused because the uploaded file requires a password.'
            : doc.status === 'action_required'
            ? `Extracted Net ${net}, VAT ${vat}. Staff review requested a correction.`
            : 'Document processing is paused pending client follow-up.',
          status: isPasswordRequired ? 'action_required' : 'completed',
          actor: 'FinTax Document Engine',
          timestamp: createdDateStr,
        },
        {
          id: 4,
          title: isPasswordRequired
            ? 'Client Replacement Required'
            : doc.status === 'action_required'
            ? 'Staff Review (Advisor ID: 7)'
            : 'Client Follow-up Required',
          description: isPasswordRequired
            ? 'Upload an accessible copy through the secure client portal to resume processing.'
            : doc.status === 'needs_information'
            ? 'Tax staff requested additional information through the client portal.'
            : doc.status === 'rejected'
            ? 'Tax staff could not accept this document and requested a corrected or replacement copy.'
            : 'Tax accountant flagged a discrepancy and requested a corrected document.',
          status: isPasswordRequired ? 'pending' : 'action_required',
          actor: isPasswordRequired ? `${companyName} (Client)` : 'FinTax Consulting (Advisor ID: 7)',
          timestamp: isPasswordRequired ? undefined : createdDateStr,
        },
        {
          id: 5,
          title: 'Final Approval',
          description: 'Paused until replacement document is uploaded and approved.',
          status: 'pending',
          actor: 'Tax Advisor',
        },
      ],
    };
  }

  if (isApproved) {
    return {
      isFinancial: true,
      stageName: 'Approved & Exported to Agenda CSV',
      stepNumber: 5,
      statusLabel: 'Approved Agenda CSV',
      tone: 'approved',
      description: 'Verified by FinTax tax staff. Fully reconciled and packaged into certified Agenda SKR03 CSV.',
      drivePath,
      steps: [
        {
          id: 1,
          title: 'Client Intake & Upload',
          description: 'Original file validated and associated with the client record.',
          status: 'completed',
          actor: `${companyName} (Client)`,
          timestamp: createdDateStr,
        },
        {
          id: 2,
          title: 'Document Classification',
          description: 'Identified as financial voucher / bank statement.',
          status: 'completed',
          actor: 'FinTax Classifier',
          timestamp: createdDateStr,
        },
        {
          id: 3,
          title: 'Data Extraction & SKR03 Proposal',
          description: `Extracted amounts with ${confidencePct}% verification match. Proposed SKR03 account ${skr}.`,
          status: 'completed',
          actor: 'FinTax Document Engine',
          timestamp: createdDateStr,
        },
        {
          id: 4,
          title: 'Staff Review & Verification',
          description: 'Tax accountant verified arithmetic, matched bank transactions, and signed off.',
          status: 'completed',
          actor: 'FinTax Consulting (Advisor ID: 7)',
          timestamp: createdDateStr,
        },
        {
          id: 5,
          title: 'Agenda CSV Export',
          description: 'Generated Agenda SKR03 CSV and associated it with the client record.',
          status: 'completed',
          actor: 'Agenda SKR03 Generator',
          timestamp: createdDateStr,
        },
      ],
    };
  }

  if (isReview) {
    return {
      isFinancial: true,
      stageName: 'In Tax Staff Review Queue',
      stepNumber: 4,
      statusLabel: 'Under Staff Review',
      tone: 'review',
      description: 'Document and proposed SKR03 entries are currently being verified by FinTax staff (Advisor ID: 7).',
      drivePath,
      steps: [
        {
          id: 1,
          title: 'Client Intake & Upload',
          description: 'Original file validated and associated with the client record.',
          status: 'completed',
          actor: `${companyName} (Client)`,
          timestamp: createdDateStr,
        },
        {
          id: 2,
          title: 'Document Classification',
          description: 'Classified as financial bookkeeping document.',
          status: 'completed',
          actor: 'FinTax Classifier',
          timestamp: createdDateStr,
        },
        {
          id: 3,
          title: 'Data Extraction & SKR03 Proposal',
          description: `Extracted booking fields (${confidencePct}% match). Proposed SKR03 account ${skr}.`,
          status: 'completed',
          actor: 'FinTax Document Engine',
          timestamp: createdDateStr,
        },
        {
          id: 4,
          title: 'Staff Review (Advisor ID: 7)',
          description: 'In review queue with tax accounting staff for final arithmetic and debit/credit sign-off.',
          status: 'active',
          actor: 'FinTax Consulting (Advisor ID: 7)',
          timestamp: 'In Progress',
        },
        {
          id: 5,
          title: 'Agenda CSV Export',
          description: 'Will generate automatically upon staff review completion.',
          status: 'pending',
          actor: 'Agenda SKR03 Generator',
        },
      ],
    };
  }

  // Processing or other
  return {
    isFinancial: true,
    stageName: 'Data Intake & SKR03 Proposal',
    stepNumber: 3,
    statusLabel: 'Processing',
    tone: 'ai',
    description: 'Document synchronized to server. Extracting amounts, invoice dates, and preparing draft SKR03 entries.',
    drivePath,
    steps: [
      {
        id: 1,
        title: 'Client Intake & Upload',
        description: 'Original file validated and associated with the client record.',
        status: 'completed',
        actor: `${companyName} (Client)`,
        timestamp: createdDateStr,
      },
      {
        id: 2,
        title: 'Document Classification',
        description: 'Synchronized to server for financial bookkeeping.',
        status: 'completed',
        actor: 'FinTax Classifier',
        timestamp: createdDateStr,
      },
      {
        id: 3,
        title: 'Server Intake & Extraction',
        description: 'Extracting line items, dates, and generating draft SKR03 proposal.',
        status: 'active',
        actor: 'FinTax Document Engine',
        timestamp: 'Processing',
      },
      {
        id: 4,
        title: 'Staff Review Queue',
        description: 'Will be forwarded to FinTax tax team (Advisor ID: 7).',
        status: 'pending',
        actor: 'FinTax Consulting (Advisor ID: 7)',
      },
      {
        id: 5,
        title: 'Agenda CSV Export',
        description: 'Pending completion of steps 3 and 4.',
        status: 'pending',
        actor: 'Agenda SKR03 Generator',
      },
    ],
  };
}

interface ClientDocumentRegisterProps {
  documents: DemoDocument[];
  companyName?: string;
  initialMonthFilter?: string;
  onReplaceDocument?: (document: DemoDocument) => void;
  onOpenUploadTab?: (monthName?: string) => void;
  onBack?: () => void;
}

export default function ClientDocumentRegister({
  documents: providedDocuments,
  companyName = '',
  initialMonthFilter = 'all',
  onReplaceDocument,
  onOpenUploadTab,
  onBack,
}: ClientDocumentRegisterProps) {
  const portalLang = usePortalLanguage((state) => state.language) || 'en';
  const deleteDocument = useDemoDocumentsStore((state) => state.deleteDocument);

  const handleDeleteDoc = async (doc: DemoDocument) => {
    // 4-hour client deletion window rule
    const windowStatus = checkClientDeletionWindow(doc.createdAt);
    if (!windowStatus.canDelete) {
      alert(
        t3(
          portalLang,
          'Deletion window expired: Clients may only delete documents within 4 hours of upload. Please contact your accountant or administrator to delete this document.',
          'Löschfrist abgelaufen: Mandanten können Dateien nur innerhalb von 4 Stunden nach Upload löschen. Bitte kontaktieren Sie Ihren Berater.',
          'انتهت مهلة الحذف: يمكن للعملاء حذف المستندات فقط خلال 4 ساعات من رفعها. يرجى التواصل مع المسؤول أو المحاسب لحذفها.'
        )
      );
      return;
    }

    if (!window.confirm(t3(portalLang, `Delete "${doc.name}"?`, `"${doc.name}" löschen?`, `هل تريد حذف "${doc.name}"؟`))) {
      return;
    }
    try {
      try {
        await deleteAccountingDriveFile(doc.id, 'client');
      } catch (err: any) {
        alert(err?.message || 'Delete failed');
        return;
      }
      deleteDocument(doc.id);
    } catch (e) {
      console.error('Delete failed:', e);
    }
  };

  const documents = useMemo(() => {
    // Deduplicate documents by filename so identical files uploaded multiple times don't render duplicate rows
    const seen = new Map<string, DemoDocument>();
    for (const doc of providedDocuments) {
      const key = (doc.name || '').trim().toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, doc);
      } else {
        const existing = seen.get(key)!;
        const existingTime = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
        const docTime = new Date(doc.updatedAt || doc.createdAt || 0).getTime();
        if (docTime > existingTime) {
          seen.set(key, doc);
        }
      }
    }
    return Array.from(seen.values());
  }, [providedDocuments]);
  const [searchQuery, setSearchQuery] = useState('');
  const initialPeriod = /^([A-Za-z]+)\s+(\d{4})$/.exec(initialMonthFilter);
  const initialMonthIndex = initialPeriod
    ? MONTH_NAMES.findIndex((month) => month.toLowerCase() === initialPeriod[1].toLowerCase())
    : -1;
  const [selectedMonth, setSelectedMonth] = useState<string>(
    initialMonthIndex >= 0 ? String(initialMonthIndex + 1).padStart(2, '0') : 'all',
  );
  const [selectedYear, setSelectedYear] = useState<string>(initialPeriod?.[2] ?? 'all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [selectedWeek, setSelectedWeek] = useState<string>('all');
  const [recentPreset, setRecentPreset] = useState<RecentPreset>('all');
  const [amountFilter, setAmountFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<DocumentSort>('newest');
  const [groupingMode, setGroupingMode] = useState<'none' | 'month' | 'week'>('none');
  const groupByMonth = groupingMode === 'month';
  const setGroupByMonth = (updater: boolean | ((prev: boolean) => boolean)) => {
    setGroupingMode((prev) => {
      const current = prev === 'month';
      const next = typeof updater === 'function' ? updater(current) : updater;
      return next ? 'month' : 'none';
    });
  };
  const [previewDoc, setPreviewDoc] = useState<DemoDocument | null>(null);
  const [zoom, setZoom] = useState(100);
  const [showBoundingBoxes, setShowBoundingBoxes] = useState(true);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [inspectTab, setInspectTab] = useState<'entities' | 'text' | 'workflow'>('entities');
  const [iframeError, setIframeError] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [blobPreviewUrl, setBlobPreviewUrl] = useState<string | null>(null);

  const previewOcrRecord = useMemo(() => {
    if (!previewDoc) return null;
    return buildOcrRecordFromDemoDocument(previewDoc, companyName);
  }, [previewDoc, companyName]);

  useEffect(() => {
    setImageError(false);
    setIframeError(false);
    if (!previewDoc || !previewOcrRecord) {
      setBlobPreviewUrl(null);
      return;
    }

    if (previewDoc.file) {
      const url = URL.createObjectURL(previewDoc.file);
      setBlobPreviewUrl(url);
      return () => {
        URL.revokeObjectURL(url);
      };
    }

    if (previewDoc.contentUrl) {
      setBlobPreviewUrl(previewDoc.contentUrl);
      return;
    }

    const isPdf = /\.pdf$/i.test(previewDoc.name);
    if (isPdf) {
      const url = generateClientPdfBlobUrl(previewOcrRecord, companyName);
      setBlobPreviewUrl(url);
      return () => {
        URL.revokeObjectURL(url);
      };
    } else {
      const docUrl = getRecordDocumentUrl(previewOcrRecord);
      setBlobPreviewUrl(docUrl);
    }
  }, [previewDoc, previewOcrRecord, companyName]);

  const copyToClipboard = (text: string, key: string) => {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedField(key);
      setTimeout(() => setCopiedField(null), 1800);
    }
  };

  const handleDownloadOcrText = (doc: DemoDocument, rec: PaddleOcrRecord) => {
    const base = doc.name.replace(/\.[^/.]+$/, '');
    const linesFormatted = rec.lines
      .map((l) => `[Line ${String(l.line_no).padStart(2, '0')} | Page ${l.page} | ${(l.confidence * 100).toFixed(1)}%] ${l.text}`)
      .join('\n');
    const content = `PaddleOCR PP-OCRv4 Extracted Text
======================================================
File: ${doc.name}
Client: ${companyName}
Date Processed: ${rec.uploaded_at}
Engine: PaddleOCR PP-OCRv4 (DBNet + SVTR + Angle Classifier)
Overall OCR Confidence: ${(rec.ocr_confidence * 100).toFixed(1)}%
Total Detected Lines: ${rec.lines_count}
======================================================
EXTRACTED FINANCIAL ENTITIES:
- Vendor / Counterparty: ${rec.entities.counterparty || 'N/A'}
- Document Date:        ${rec.entities.document_date || 'N/A'}
- Invoice Reference #:  ${rec.entities.reference || 'N/A'}
- Gross Total:          ${rec.entities.gross_amount || 'N/A'} ${rec.entities.currency}
- Net Amount:           ${rec.entities.net_amount || 'N/A'} ${rec.entities.currency}
- VAT (${rec.entities.vat_rate}%):           ${rec.entities.vat_amount || 'N/A'} ${rec.entities.currency}
- Bank IBAN:            ${rec.entities.iban || 'N/A'}
- DATEV SKR03 Account:  ${rec.skr03_account || '8400 Erlöse 19% USt'}
======================================================
RAW OCR DETECTED LINES:
${linesFormatted}
`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}_PaddleOCR_PP-OCRv4.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadCsv = (doc: DemoDocument, rec: PaddleOcrRecord) => {
    const base = doc.name.replace(/\.[^/.]+$/, '');
    const headers = 'Beleg-Nr,Belegdatum,Kreditor/Debitor,Brutto,Netto,USt-Satz,USt-Betrag,Waehrung,IBAN,SKR03-Konto,Gegenkonto,OCR-Confidence';
    const row = [
      `"${rec.entities.reference || 'RE-2026-9901'}"`,
      `"${rec.entities.document_date || doc.createdAt.slice(0, 10)}"`,
      `"${rec.entities.counterparty || doc.name}"`,
      `"${rec.entities.gross_amount || '0.00'}"`,
      `"${rec.entities.net_amount || '0.00'}"`,
      `"${rec.entities.vat_rate || '19'}%"`,
      `"${rec.entities.vat_amount || '0.00'}"`,
      `"${rec.entities.currency || 'EUR'}"`,
      `"${rec.entities.iban || 'DE44500105170099887766'}"`,
      `"${rec.skr03_account || '8400'}"`,
      `"${rec.skr03_contra || '1200'}"`,
      `"${(rec.ocr_confidence * 100).toFixed(1)}%"`,
    ].join(',');
    const blob = new Blob([`${headers}\n${row}\n`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}_Booking_Data.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 8;

  useEffect(() => {
    const period = /^([A-Za-z]+)\s+(\d{4})$/.exec(initialMonthFilter);
    const monthIndex = period
      ? MONTH_NAMES.findIndex((month) => month.toLowerCase() === period[1].toLowerCase())
      : -1;
    setSelectedMonth(monthIndex >= 0 ? String(monthIndex + 1).padStart(2, '0') : 'all');
    setSelectedYear(period?.[2] ?? 'all');
    setCurrentPage(1);
  }, [initialMonthFilter]);

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    documents.forEach((doc) => {
      const date = documentDate(doc);
      if (date) years.add(String(date.getFullYear()));
    });
    return [...years].sort((a, b) => Number(b) - Number(a));
  }, [documents]);

  const availableWeeks = useMemo(() => {
    const weekMap = new Map<string, string>();
    documents.forEach((doc) => {
      const info = getISOWeekInfo(doc.fields?.documentDate || doc.createdAt);
      if (info && !weekMap.has(info.weekKey)) {
        weekMap.set(info.weekKey, info.fullLabel);
      }
    });
    return Array.from(weekMap.entries()).map(([key, label]) => ({ key, label }));
  }, [documents]);

  // Filtered and sorted documents
  const filteredDocuments = useMemo(() => {
    return documents.filter((doc) => {
      // 1. Text Search (Name, counterparty, reference, description)
      const q = searchQuery.toLowerCase().trim();
      if (q) {
        const matchesName = doc.name.toLowerCase().includes(q);
        const matchesCounterparty = doc.fields?.counterparty?.toLowerCase().includes(q);
        const matchesRef = doc.fields?.reference?.toLowerCase().includes(q);
        const matchesDesc = doc.fields?.description?.toLowerCase().includes(q);
        if (!matchesName && !matchesCounterparty && !matchesRef && !matchesDesc) {
          return false;
        }
      }

      // 2. Month filter
      if (selectedMonth !== 'all') {
        const date = documentDate(doc);
        if (!date || String(date.getMonth() + 1).padStart(2, '0') !== selectedMonth) {
          return false;
        }
      }

      // 3. Year filter
      if (selectedYear !== 'all') {
        const date = documentDate(doc);
        if (!date || String(date.getFullYear()) !== selectedYear) {
          return false;
        }
      }

      // 4. Category / Area filter
      if (selectedCategory !== 'all') {
        if (selectedCategory === 'invoices') {
          if (!['purchase_invoice', 'sales_invoice', 'receipt'].includes(doc.category)) return false;
        } else if (selectedCategory === 'bank') {
          if (doc.category !== 'bank_statement') return false;
        } else if (selectedCategory === 'formation') {
          if (!['company_formation', 'commercial_register', 'identity_document'].includes(doc.category)) return false;
        } else if (selectedCategory === 'payroll') {
          if (!['payroll', 'sick_note', 'timesheet', 'employee_record'].includes(doc.category)) return false;
        } else if (selectedCategory === 'correspondence') {
          if (!['correspondence', 'contract', 'other_correspondence'].includes(doc.category)) return false;
        } else if (selectedCategory === 'financial') {
          if (!['purchase_invoice', 'sales_invoice', 'receipt', 'bank_statement'].includes(doc.category)) return false;
        }
      }

      // 5. Status / Workflow Stage filter
      if (selectedStatus !== 'all') {
        const isFinancial = ['purchase_invoice', 'sales_invoice', 'receipt', 'bank_statement'].includes(doc.category);
        if (selectedStatus === 'attention') {
          if (!requiresClientAction(doc.status)) return false;
        } else if (selectedStatus === 'vault') {
          if (isFinancial || requiresClientAction(doc.status)) return false;
        } else if (selectedStatus === 'review') {
          if (doc.status !== 'review') return false;
        } else if (selectedStatus === 'approved') {
          if (doc.status !== 'approved') return false;
        } else if (selectedStatus === 'processing') {
          if (doc.status !== 'processing') return false;
        }
      }

      // 6. Amount Filter
      if (amountFilter !== 'all') {
        const gross = documentAmount(doc);
        if (gross === null) return false;
        if (amountFilter === 'under500') {
          if (gross <= 0 || gross >= 500) return false;
        } else if (amountFilter === '500to2500') {
          if (gross < 500 || gross > 2500) return false;
        } else if (amountFilter === 'over2500') {
          if (gross <= 2500) return false;
        } else if (amountFilter === 'zero') {
          if (gross !== 0) return false;
        }
      }

      // 7. Calendar Week Filter
      if (selectedWeek !== 'all') {
        const info = getISOWeekInfo(doc.fields?.documentDate || doc.createdAt);
        if (!info || info.weekKey !== selectedWeek) return false;
      }

      // 8. Recently Uploaded Filter
      if (recentPreset !== 'all') {
        if (!isDateInRecentPreset(doc.createdAt, recentPreset)) return false;
      }

      return true;
    }).sort((a, b) => {
      if (sortBy === 'newest') {
        return uploadTimestamp(b) - uploadTimestamp(a);
      }
      if (sortBy === 'oldest') {
        return uploadTimestamp(a) - uploadTimestamp(b);
      }
      if (sortBy === 'date_desc') {
        return (documentDate(b)?.getTime() ?? 0) - (documentDate(a)?.getTime() ?? 0);
      }
      if (sortBy === 'date_asc') {
        return (documentDate(a)?.getTime() ?? 0) - (documentDate(b)?.getTime() ?? 0);
      }
      if (sortBy === 'name') {
        return a.name.localeCompare(b.name);
      }
      if (sortBy === 'amount_desc') {
        const aAmt = documentAmount(a);
        const bAmt = documentAmount(b);
        if (aAmt === null) return bAmt === null ? 0 : 1;
        if (bAmt === null) return -1;
        return bAmt - aAmt;
      }
      if (sortBy === 'amount_asc') {
        const aAmt = documentAmount(a);
        const bAmt = documentAmount(b);
        if (aAmt === null) return bAmt === null ? 0 : 1;
        if (bAmt === null) return -1;
        return aAmt - bAmt;
      }
      return 0;
    });
  }, [documents, searchQuery, selectedMonth, selectedYear, selectedCategory, selectedStatus, amountFilter, sortBy]);

  // Live Counts for Filter Tabs and Badges
  const counts = useMemo(() => {
    let approved = 0;
    let review = 0;
    let attention = 0;
    let processing = 0;
    let vault = 0;

    let invoices = 0;
    let bank = 0;
    let payroll = 0;
    let formation = 0;
    let correspondence = 0;

    let totalGrossSum = 0;
    const grossCurrencies = new Set<string>();

    documents.forEach((doc) => {
      const isFin = ['purchase_invoice', 'sales_invoice', 'receipt', 'bank_statement'].includes(doc.category);
      if (requiresClientAction(doc.status)) {
        attention++;
      } else if (!isFin) {
        vault++;
      } else if (doc.status === 'approved') {
        approved++;
      } else if (doc.status === 'review') {
        review++;
      } else {
        processing++;
      }

      if (['purchase_invoice', 'sales_invoice', 'receipt'].includes(doc.category)) invoices++;
      if (doc.category === 'bank_statement') bank++;
      if (['payroll', 'sick_note', 'timesheet', 'employee_record'].includes(doc.category)) payroll++;
      if (['company_formation', 'commercial_register', 'identity_document'].includes(doc.category)) formation++;
      if (['correspondence', 'contract', 'other_correspondence'].includes(doc.category)) correspondence++;
    });

    filteredDocuments.forEach((doc) => {
      const gross = documentAmount(doc);
      if (gross !== null) {
        totalGrossSum += gross;
        grossCurrencies.add(doc.currency || '');
      }
    });

    return {
      all: documents.length,
      approved,
      review,
      attention,
      processing,
      vault,
      invoices,
      bank,
      payroll,
      formation,
      correspondence,
      totalGrossSum,
      totalCurrency: grossCurrencies.size === 1 ? [...grossCurrencies][0] : '',
      mixedCurrencies: grossCurrencies.size > 1,
    };
  }, [documents, filteredDocuments]);

  // Check if any filter is active
  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedMonth !== 'all' ||
    selectedYear !== 'all' ||
    selectedWeek !== 'all' ||
    recentPreset !== 'all' ||
    selectedCategory !== 'all' ||
    selectedStatus !== 'all' ||
    amountFilter !== 'all';

  // Clear all filters handler
  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedMonth('all');
    setSelectedYear('all');
    setSelectedWeek('all');
    setRecentPreset('all');
    setSelectedCategory('all');
    setSelectedStatus('all');
    setAmountFilter('all');
    setCurrentPage(1);
  };

  // Pagination
  const totalPages = Math.ceil(filteredDocuments.length / pageSize) || 1;
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedDocs = useMemo(() => {
    if (groupingMode !== 'none') return filteredDocuments;
    const start = (safeCurrentPage - 1) * pageSize;
    return filteredDocuments.slice(start, start + pageSize);
  }, [filteredDocuments, safeCurrentPage, pageSize, groupingMode]);

  // Grouped by Month
  const groupedDocs = useMemo(() => {
    const groups: Record<string, DemoDocument[]> = {};
    filteredDocuments.forEach((doc) => {
      const monthKey = documentMonthKey(doc);
      const label = monthKey
        ? `${MONTH_NAMES[Number(monthKey.slice(5)) - 1]} ${monthKey.slice(0, 4)}`
        : 'Date unavailable';
      if (!groups[label]) groups[label] = [];
      groups[label].push(doc);
    });
    return groups;
  }, [filteredDocuments]);

  // Grouped by Week (Week-wise)
  const groupedByWeekDocs = useMemo(() => {
    const groups: Record<string, DemoDocument[]> = {};
    filteredDocuments.forEach((doc) => {
      const info = getISOWeekInfo(doc.fields?.documentDate || doc.createdAt);
      const label = info ? `${info.weekLabel} (${info.dateRangeLabel})` : 'Date unavailable';
      if (!groups[label]) groups[label] = [];
      groups[label].push(doc);
    });
    return groups;
  }, [filteredDocuments]);

  // Download File simulation / export
  const handleDownload = (doc: DemoDocument) => {
    if (doc.file) {
      const url = URL.createObjectURL(doc.file);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else {
      const formatAmount = (value?: string) => value
        ? `${doc.currency ? `${doc.currency} ` : ''}${value}`
        : 'Not provided';
      const summary = `FinTax Document Record Summary
======================================
Company: ${companyName || 'Not provided'}
Document Name: ${doc.name}
Category: ${doc.category}
Status: ${doc.status}
Upload Date: ${doc.createdAt}
Reference: ${doc.fields?.reference || 'N/A'}
Counterparty: ${doc.fields?.counterparty || 'N/A'}
Gross Amount: ${formatAmount(doc.fields?.grossAmount)}
Net Amount: ${formatAmount(doc.fields?.netAmount)}
VAT Amount: ${formatAmount(doc.fields?.vatAmount)}
Currency: ${doc.currency || 'Not provided'}
Debit Account: ${doc.fields?.debitAccount || 'Not provided'}
Storage Location: ${doc.folder || 'Not provided'}
======================================
The original file is not available in this browser session.
`;
      const blob = new Blob([summary], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.name.endsWith('.txt') ? doc.name : `${doc.name}.txt`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };

  const previewWorkflow = previewDoc ? getDocumentWorkflowInfo(previewDoc, companyName) : null;
  const currentDate = new Date();
  const uploadYear = selectedYear !== 'all'
    ? Number(selectedYear)
    : selectedMonth !== 'all' && availableYears.length
    ? Number(availableYears[0])
    : currentDate.getFullYear();
  const uploadMonth = selectedMonth !== 'all' ? Number(selectedMonth) : currentDate.getMonth() + 1;
  const uploadTargetMonth = new Date(uploadYear, uploadMonth - 1, 1)
    .toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  return (
    <div className="space-y-4">
      {/* 1. Header Toolbar (Single Unified Header Bar) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-sm">
        <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="flex size-8 sm:size-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition shrink-0 mt-0.5 sm:mt-0"
              title={t3(portalLang, 'Back to Monthly Dashboard', 'Zurück zur Monatsübersicht', 'العودة إلى لوحة التحكم')}
            >
              <ArrowLeft className="size-4" />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="flex size-7 sm:size-8 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-sky-200 shrink-0">
                <FolderOpen className="size-4" />
              </span>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 break-words leading-tight">
                {t3(portalLang, 'Document Register & Vault', 'Belegregister & Archiv', 'سجل المستندات والخزينة')}
              </h2>
              <span className="rounded-full bg-sky-100 px-2 py-0.2 text-[10px] font-bold text-[#0B7F99]">
                {documents.length} {documents.length === 1 ? t3(portalLang, 'File', 'Datei', 'ملف') : t3(portalLang, 'Files', 'Dateien', 'ملفات')}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] sm:text-xs text-slate-500 leading-relaxed line-clamp-2 sm:line-clamp-none">
              {companyName} &bull; {t3(portalLang, 'Search, inspect, filter, and download all uploaded records across periods.', 'Durchsuchen, prüfen, filtern und herunterladen aller Belege über alle Zeiträume hinweg.', 'البحث والتدقيق والفلترة وتنزيل كافة السجلات المرفوعة عبر جميع الفترات.')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 flex-wrap">
          {/* Group by Month / Week Toggle */}
          <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200">
            <button
              type="button"
              onClick={() => setGroupingMode((prev) => (prev === 'month' ? 'none' : 'month'))}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 h-8 text-xs font-bold transition ${
                groupingMode === 'month'
                  ? 'border border-[#0B7F99] bg-white text-[#0B7F99] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Calendar className="size-3" />
              <span>{t3(portalLang, 'By Month', 'Nach Monat', 'حسب الشهر')}</span>
            </button>
            <button
              type="button"
              onClick={() => setGroupingMode((prev) => (prev === 'week' ? 'none' : 'week'))}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 h-8 text-xs font-bold transition ${
                groupingMode === 'week'
                  ? 'border border-[#0B7F99] bg-white text-[#0B7F99] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Clock className="size-3" />
              <span>{t3(portalLang, 'Week-wise', 'Nach Woche', 'أسبوعياً')}</span>
            </button>
          </div>

          {onOpenUploadTab && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => onOpenUploadTab(uploadTargetMonth)}
              className="flex-1 sm:flex-initial justify-center rounded-xl text-xs bg-[#0B7F99] hover:bg-[#096A80] text-white font-bold h-9"
              icon={<Upload className="size-3.5" />}
            >
              {t3(portalLang, 'Upload Files', 'Dateien hochladen', 'رفع ملفات')}
            </Button>
          )}
        </div>
      </div>

      {/* 2. ADVANCED INTERACTIVE FILTER SYSTEM */}
      <div className="rounded-2xl sm:rounded-3xl border border-slate-200 bg-white p-3 sm:p-5 shadow-sm space-y-4">
        {/* Tier 1: Quick-Access Workflow Lifecycle Stage Pills */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <GitBranch className="size-3.5 text-[#0B7F99]" />
              {t3(portalLang, 'Filter by Workflow Stage', 'Nach Workflow-Stufe filtern', 'الفلترة حسب مرحلة سير العمل')}
            </span>
            <span className="hidden sm:inline text-[11px] text-slate-400 font-medium">
              {t3(portalLang, 'Click any stage to filter', 'Klicken zum Filtern', 'انقر على أي مرحلة للفلترة')}
            </span>
          </div>
          <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-1.5 pb-1 select-none touch-pan-x overscroll-x-contain">
            {[
              { id: 'all', label: t3(portalLang, 'All Documents', 'Alle Dokumente', 'جميع المستندات'), mobileLabel: t3(portalLang, 'All Documents', 'Alle Dokumente', 'جميع المستندات'), count: counts.all, icon: Layers, tone: 'default' },
              { id: 'approved', label: t3(portalLang, 'Stage 5: Approved Agenda CSV', 'Stufe 5: Freigegebene Agenda-CSV', 'المرحلة 5: ملف CSV معتمد'), mobileLabel: t3(portalLang, 'Approved CSV', 'Freigegebene CSV', 'ملف CSV معتمد'), count: counts.approved, icon: CheckCircle2, tone: 'emerald' },
              { id: 'review', label: t3(portalLang, 'Stage 4: Staff Review', 'Stufe 4: FinTax-Prüfung', 'المرحلة 4: مراجعة الفريق'), mobileLabel: t3(portalLang, 'Staff Review', 'In Prüfung', 'مراجعة الفريق'), count: counts.review, icon: Clock, tone: 'amber' },
              { id: 'attention', label: t3(portalLang, 'Stage 4: Action Required', 'Stufe 4: Handlung erforderlich', 'المرحلة 4: مطلوب إجراء'), mobileLabel: t3(portalLang, 'Action Required', 'Handlung nötig', 'مطلوب إجراء'), count: counts.attention, icon: AlertTriangle, tone: 'rose' },
              { id: 'processing', label: t3(portalLang, 'Stage 3: Processing & Intake', 'Stufe 3: In Erfassung & OCR', 'المرحلة 3: قيد المعالجة والاستلام'), mobileLabel: t3(portalLang, 'Processing', 'In Erfassung', 'قيد المعالجة'), count: counts.processing, icon: RotateCw, tone: 'sky' },
              { id: 'vault', label: t3(portalLang, 'Cloud Vault', 'Cloud-Tresor', 'الخزينة السحابية'), mobileLabel: t3(portalLang, 'Cloud Vault', 'Cloud-Tresor', 'الخزينة السحابية'), count: counts.vault, icon: HardDrive, tone: 'slate' },
            ].map((st) => {
              const Icon = st.icon;
              const isSelected = selectedStatus === st.id;
              const isAlert = st.id === 'attention' && st.count > 0;

              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    setSelectedStatus(st.id);
                    setCurrentPage(1);
                  }}
                  className={`shrink-0 touch-manipulation min-w-0 flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 rounded-xl px-2.5 sm:px-3 py-1.5 sm:py-1.5 text-[11px] sm:text-xs font-bold transition-all ${
                    isSelected
                      ? st.tone === 'emerald'
                        ? 'bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-200'
                        : st.tone === 'rose'
                        ? 'bg-rose-600 text-white shadow-sm ring-2 ring-rose-200 animate-pulse'
                        : st.tone === 'amber'
                        ? 'bg-amber-600 text-white shadow-sm ring-2 ring-amber-200'
                        : st.tone === 'sky'
                        ? 'bg-[#0B7F99] text-white shadow-sm ring-2 ring-sky-200'
                        : 'bg-slate-900 text-white shadow-sm'
                      : isAlert
                      ? 'border border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100 font-bold'
                      : 'border border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className={`size-3.5 ${
                    isSelected ? 'text-white' :
                    st.tone === 'emerald' ? 'text-emerald-600' :
                    st.tone === 'rose' ? 'text-rose-600' :
                    st.tone === 'amber' ? 'text-amber-600' :
                    st.tone === 'sky' ? 'text-[#0B7F99]' :
                    'text-slate-400'
                  }`} />
                  <span className="truncate sm:hidden">{st.mobileLabel}</span>
                  <span className="hidden sm:inline">{st.label}</span>
                  <span className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-700'
                  }`}>
                    {st.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Tier 2: Functional Area Tabs */}
        <div className="space-y-1.5 border-t border-slate-100 pt-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <FolderOpen className="size-3.5 text-[#0B7F99]" />
              {t3(portalLang, 'Filter by Functional Area', 'Nach Funktionsbereich filtern', 'الفلترة حسب المجال الوظيفي')}
            </span>
          </div>
          <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-1.5 pb-1 select-none touch-pan-x overscroll-x-contain">
            {[
              { id: 'all', label: t3(portalLang, 'All Functional Areas', 'Alle Bereiche', 'كافة المجالات'), mobileLabel: t3(portalLang, 'All Areas', 'Alle Bereiche', 'كافة المجالات'), count: counts.all, icon: Layers },
              { id: 'invoices', label: t3(portalLang, 'Invoices & Receipts', 'Rechnungen & Belege', 'الفواتير والإيصالات'), mobileLabel: t3(portalLang, 'Invoices', 'Rechnungen', 'الفواتير'), count: counts.invoices, icon: Receipt },
              { id: 'bank', label: t3(portalLang, 'Bank Statements', 'Kontoauszüge', 'كشوف الحسابات'), mobileLabel: t3(portalLang, 'Bank', 'Kontoauszüge', 'البنك'), count: counts.bank, icon: Building2 },
              { id: 'payroll', label: t3(portalLang, 'Payroll & HR', 'Lohn & Personal', 'الرواتب والأجور'), mobileLabel: t3(portalLang, 'Payroll', 'Lohnbuchhaltung', 'الرواتب'), count: counts.payroll, icon: Users },
              { id: 'formation', label: t3(portalLang, 'Company Formation', 'Unternehmensgründung', 'تأسيس الشركة'), mobileLabel: t3(portalLang, 'Formation', 'Gründung', 'التأسيس'), count: counts.formation, icon: FileCheck2 },
              { id: 'correspondence', label: t3(portalLang, 'Authority Letters', 'Behördenschreiben', 'المراسلات الرسمية'), mobileLabel: t3(portalLang, 'Letters', 'Schreiben', 'الخطابات'), count: counts.correspondence, icon: FileText },
            ].map((cat) => {
              const Icon = cat.icon;
              const isSelected = selectedCategory === cat.id;

              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat.id);
                    setCurrentPage(1);
                  }}
                  className={`shrink-0 touch-manipulation min-w-0 flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 rounded-lg px-2.5 py-1.5 sm:py-1 text-[11px] sm:text-xs font-semibold transition ${
                    isSelected
                      ? 'bg-[#0B7F99] text-white shadow-xs font-bold'
                      : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  <Icon className="size-3 text-slate-400" />
                  <span className="truncate sm:hidden">{cat.mobileLabel}</span>
                  <span className="hidden sm:inline">{cat.label}</span>
                  <span className={`text-[10px] ${isSelected ? 'text-white/80' : 'text-slate-400'}`}>
                    ({cat.count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Tier 3: Search Bar, Accounting Month, Amount Filter & Sort Selector */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 pt-2 border-t border-slate-100 sm:grid-cols-2 lg:grid-cols-7">
          {/* 1. Search Box (Takes 2 cols) */}
          <div className="relative col-span-2 lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder={t3(portalLang, 'Search file name, supplier, invoice #...', 'Dateiname, Lieferant, Rechnungsnummer suchen...', 'البحث باسم الملف، المورد، رقم الفاتورة...')}
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-9 pr-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B7F99] focus:bg-white focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCurrentPage(1);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                title={t3(portalLang, 'Clear search', 'Suche leeren', 'مسح البحث')}
              >
                <X className="size-3" />
              </button>
            )}
          </div>

          {/* 2. Month Selector */}
          <div>
            <div className="relative">
              <select
                value={selectedMonth}
                onChange={(e) => {
                  setSelectedMonth(e.target.value);
                  setCurrentPage(1);
                }}
                aria-label="Filter by month"
                className="h-10 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-2.5 sm:px-3 text-xs font-semibold text-slate-800 focus:border-[#0B7F99] focus:outline-none cursor-pointer"
              >
                <option value="all">{t3(portalLang, 'All Months', 'Alle Monate', 'جميع الأشهر')}</option>
                {MONTH_NAMES.map((month, index) => (
                  <option key={month} value={String(index + 1).padStart(2, '0')}>
                    {localizeMonthName(month, portalLang)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 3. Year Selector */}
          <div>
            <select
              value={selectedYear}
              onChange={(e) => {
                setSelectedYear(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="Filter by year"
              className="h-10 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-2.5 sm:px-3 text-xs font-semibold text-slate-800 focus:border-[#0B7F99] focus:outline-none cursor-pointer"
            >
              <option value="all">{t3(portalLang, 'All Years', 'Alle Jahre', 'جميع السنوات')}</option>
              {availableYears.map((year) => (
                <option key={year} value={year}>{year}</option>
              ))}
              {selectedYear !== 'all' && !availableYears.includes(selectedYear) && (
                <option value={selectedYear}>{selectedYear}</option>
              )}
            </select>
          </div>

          {/* 4. Week Selector */}
          <div>
            <select
              value={selectedWeek}
              onChange={(e) => {
                setSelectedWeek(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="Filter by week"
              className="h-10 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-2.5 sm:px-3 text-xs font-semibold text-slate-800 focus:border-[#0B7F99] focus:outline-none cursor-pointer"
            >
              <option value="all">{t3(portalLang, 'All Weeks', 'Alle Wochen', 'جميع الأسابيع')}</option>
              {availableWeeks.map((w) => (
                <option key={w.key} value={w.key}>{w.label}</option>
              ))}
            </select>
          </div>

          {/* 5. Amount Filter */}
          <div>
            <div className="relative">
              <select
                value={amountFilter}
                onChange={(e) => {
                  setAmountFilter(e.target.value);
                  setCurrentPage(1);
                }}
                aria-label="Filter by gross amount"
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-[#0B7F99] focus:outline-none cursor-pointer"
              >
                <option value="all">{t3(portalLang, 'All Amounts', 'Alle Beträge', 'كافة المبالغ')}</option>
                <option value="under500">&lt; 500 €</option>
                <option value="500to2500">500 € – 2500 €</option>
                <option value="over2500">&gt; 2500 €</option>
                <option value="zero">0 €</option>
              </select>
            </div>
          </div>

          {/* 6. Sort Selector */}
          <div className="col-span-2 sm:col-span-1 lg:col-span-1">
            <div className="relative">
              <select
                value={sortBy}
                onChange={(e) => {
                  const option = DOCUMENT_SORT_OPTIONS.find((item) => item.value === e.target.value);
                  if (option) setSortBy(option.value);
                }}
                aria-label="Sort documents"
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-[#0B7F99] focus:outline-none cursor-pointer"
              >
                {DOCUMENT_SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.value === 'newest' ? t3(portalLang, 'Upload date: newest', 'Upload-Datum: neueste', 'تاريخ الرفع: الأحدث') :
                     option.value === 'oldest' ? t3(portalLang, 'Upload date: oldest', 'Upload-Datum: älteste', 'تاريخ الرفع: الأقدم') :
                     option.value === 'date_desc' ? t3(portalLang, 'Document date: newest', 'Belegdatum: neueste', 'تاريخ المستند: الأحدث') :
                     option.value === 'date_asc' ? t3(portalLang, 'Document date: oldest', 'Belegdatum: älteste', 'تاريخ المستند: الأقدم') :
                     option.value === 'amount_desc' ? t3(portalLang, 'Amount: highest first', 'Betrag: höchster zuerst', 'المبلغ: الأعلى أولاً') :
                     option.value === 'amount_asc' ? t3(portalLang, 'Amount: lowest first', 'Betrag: niedrigster zuerst', 'المبلغ: الأقل أولاً') :
                     t3(portalLang, 'File name: A–Z', 'Dateiname: A–Z', 'اسم الملف: أ–ي')}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Tier 3.5: Recently Uploaded Filter Quick Chips */}
        <div className="flex items-center gap-1.5 flex-wrap pt-2.5 border-t border-slate-100">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-1">
            {t3(portalLang, 'Recently Uploaded:', 'Kürzlich hochgeladen:', 'رُفعت مؤخراً:')}
          </span>
          {[
            { id: 'all', label: t3(portalLang, 'All Time', 'Gesamte Zeit', 'كافة الأوقات') },
            { id: '24h', label: t3(portalLang, '⚡ Last 24 Hours', '⚡ Letzte 24 Stunden', '⚡ آخر 24 ساعة') },
            { id: '7d', label: t3(portalLang, '🔥 Last 7 Days', '🔥 Letzte 7 Tage', '🔥 آخر 7 أيام') },
            { id: '30d', label: t3(portalLang, '🗓️ Last 30 Days', '🗓️ Letzte 30 Tage', '🗓️ آخر 30 يوماً') },
          ].map((chip) => {
            const isSelected = recentPreset === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => {
                  setRecentPreset(chip.id as RecentPreset);
                  setCurrentPage(1);
                }}
                className={`rounded-xl px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                  isSelected
                    ? 'bg-[#0B7F99] text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80 border border-slate-200/60'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {/* Tier 4: Active Filter Chips & Live KPI Summary Strip */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 mr-1">
              {t3(portalLang, 'Active Filters:', 'Aktive Filter:', 'المرشحات النشطة:')}
            </span>

            {/* Active Tag: Search */}
            {searchQuery && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2 py-0.5 text-xs font-medium text-[#0B7F99] border border-sky-200">
                <span>{t3(portalLang, 'Search:', 'Suche:', 'بحث:')} "{searchQuery}"</span>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCurrentPage(1);
                  }}
                  className="rounded hover:bg-sky-100 p-0.5"
                >
                  <X className="size-3" />
                </button>
              </span>
            )}

            {/* Active Tag: Workflow Status */}
            {selectedStatus !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800 border border-slate-200">
                <span>
                  {t3(portalLang, 'Stage:', 'Stufe:', 'المرحلة:')}{' '}
                  {selectedStatus === 'approved'
                    ? t3(portalLang, 'Approved Agenda CSV', 'Freigegebene Agenda-CSV', 'ملف CSV معتمد')
                    : selectedStatus === 'review'
                    ? t3(portalLang, 'Staff Review', 'FinTax-Prüfung', 'مراجعة الفريق')
                    : selectedStatus === 'attention'
                    ? t3(portalLang, 'Action Required', 'Handlung erforderlich', 'مطلوب إجراء')
                    : selectedStatus === 'processing'
                    ? t3(portalLang, 'Processing & Intake', 'In Erfassung & OCR', 'قيد المعالجة والاستلام')
                    : t3(portalLang, 'Cloud Vault', 'Cloud-Tresor', 'الخزينة السحابية')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStatus('all');
                    setCurrentPage(1);
                  }}
                  className="rounded hover:bg-slate-200 p-0.5"
                >
                  <X className="size-3" />
                </button>
              </span>
            )}

            {/* Active Tag: Functional Area */}
            {selectedCategory !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800 border border-slate-200">
                <span>
                  {t3(portalLang, 'Area:', 'Bereich:', 'المجال:')}{' '}
                  {selectedCategory === 'invoices'
                    ? t3(portalLang, 'Invoices', 'Rechnungen', 'الفواتير')
                    : selectedCategory === 'bank'
                    ? t3(portalLang, 'Bank Statements', 'Kontoauszüge', 'كشوف الحسابات')
                    : selectedCategory === 'payroll'
                    ? t3(portalLang, 'Payroll', 'Lohnbuchhaltung', 'الرواتب')
                    : selectedCategory === 'formation'
                    ? t3(portalLang, 'Formation', 'Gründung', 'التأسيس')
                    : t3(portalLang, 'Correspondence', 'Schriftverkehr', 'المراسلات')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('all');
                    setCurrentPage(1);
                  }}
                  className="rounded hover:bg-slate-200 p-0.5"
                >
                  <X className="size-3" />
                </button>
              </span>
            )}

            {/* Active Tag: Month */}
            {selectedMonth !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800 border border-sky-200">
                <span>{t3(portalLang, 'Month:', 'Monat:', 'الشهر:')} {localizeMonthName(MONTH_NAMES[Number(selectedMonth) - 1], portalLang)}</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMonth('all');
                    setCurrentPage(1);
                  }}
                  className="rounded hover:bg-sky-100 p-0.5"
                >
                  <X className="size-3" />
                </button>
              </span>
            )}

            {selectedYear !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800 border border-sky-200">
                <span>{t3(portalLang, 'Year:', 'Jahr:', 'السنة:')} {selectedYear}</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedYear('all');
                    setCurrentPage(1);
                  }}
                  className="rounded hover:bg-sky-100 p-0.5"
                  aria-label="Clear year filter"
                >
                  <X className="size-3" />
                </button>
              </span>
            )}

            {/* Active Tag: Week */}
            {selectedWeek !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-800 border border-indigo-200">
                <span>{t3(portalLang, 'Week:', 'Woche:', 'الأسبوع:')} {availableWeeks.find((w) => w.key === selectedWeek)?.label || selectedWeek}</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedWeek('all');
                    setCurrentPage(1);
                  }}
                  className="rounded hover:bg-indigo-100 p-0.5"
                  aria-label="Clear week filter"
                >
                  <X className="size-3" />
                </button>
              </span>
            )}

            {/* Active Tag: Recently Uploaded */}
            {recentPreset !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 border border-amber-200">
                <span>
                  {recentPreset === '24h'
                    ? t3(portalLang, '⚡ Last 24 Hours', '⚡ Letzte 24 Stunden', '⚡ آخر 24 ساعة')
                    : recentPreset === '7d'
                    ? t3(portalLang, '🔥 Last 7 Days', '🔥 Letzte 7 Tage', '🔥 آخر 7 أيام')
                    : t3(portalLang, '🗓️ Last 30 Days', '🗓️ Letzte 30 Tage', '🗓️ آخر 30 يوماً')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRecentPreset('all');
                    setCurrentPage(1);
                  }}
                  className="rounded hover:bg-amber-100 p-0.5"
                  aria-label="Clear recency filter"
                >
                  <X className="size-3" />
                </button>
              </span>
            )}

            {/* Active Tag: Amount */}
            {amountFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800 border border-slate-200">
                <span>
                  {t3(portalLang, 'Amount:', 'Betrag:', 'المبلغ:')}{' '}
                  {amountFilter === 'under500'
                    ? '< 500 €'
                    : amountFilter === '500to2500'
                    ? '500 € – 2500 €'
                    : amountFilter === 'over2500'
                    ? '> 2500 €'
                    : '0 €'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAmountFilter('all');
                    setCurrentPage(1);
                  }}
                  className="rounded hover:bg-slate-200 p-0.5"
                >
                  <X className="size-3" />
                </button>
              </span>
            )}

            {/* Clear All Button */}
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-xs font-bold text-rose-600 hover:text-rose-800 underline ml-1"
              >
                {t3(portalLang, 'Clear all filters', 'Alle Filter zurücksetzen', 'مسح كافة المرشحات')}
              </button>
            ) : (
              <span className="text-xs text-slate-400 italic">{t3(portalLang, 'None applied', 'Keine aktiv', 'لا توجد مرشحات')}</span>
            )}
          </div>

          {/* Results Counter & Gross Sum in View */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 font-medium text-slate-600">
            <span>
              {t3(portalLang, 'Showing', 'Angezeigt:', 'عرض')}{' '}
              <span className="font-bold text-slate-900">{filteredDocuments.length}</span>{' '}
              {t3(portalLang, 'of', 'von', 'من')} {documents.length} {t3(portalLang, 'files', 'Dateien', 'ملفات')}
            </span>
            {counts.totalGrossSum > 0 && (
              <>
                <span className="text-slate-300">|</span>
                <span className="text-xs font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                  {counts.mixedCurrencies
                    ? t3(portalLang, 'Multiple currencies · totals not combined', 'Mehrere Währungen · Summen nicht kombiniert', 'عملات متعددة · لم يتم دمج المجاميع')
                    : `${t3(portalLang, 'Total Value:', 'Gesamtwert:', 'القيمة الإجمالية:')} ${counts.totalCurrency ? `${counts.totalCurrency} ` : ''}${counts.totalGrossSum.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 3. DOCUMENT LIST VIEW */}
      {filteredDocuments.length === 0 ? (
        <div className="rounded-2xl sm:rounded-3xl border border-slate-200 bg-white p-5 sm:p-12 text-center shadow-sm space-y-3">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <Filter className="size-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-900">
            {documents.length === 0
              ? t3(portalLang, 'No documents available yet', 'Noch keine Dokumente vorhanden', 'لا توجد مستندات متاحة بعد')
              : t3(portalLang, 'No documents match the active filters', 'Keine Dokumente entsprechen den aktiven Filtern', 'لا توجد مستندات تطابق المرشحات')}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {documents.length === 0
              ? t3(portalLang, 'Documents uploaded for this company will appear here when available.', 'Für dieses Unternehmen hochgeladene Dokumente erscheinen hier.', 'ستظهر المستندات المرفوعة لهذه الشركة هنا عند توفرها.')
              : t3(portalLang, 'Try changing your search, month, year, or workflow filters.', 'Versuchen Sie, Suche, Monat, Jahr oder Workflow-Filter anzupassen.', 'جرّب تعديل البحث أو الشهر أو السنة أو مرشحات سير العمل.')}
          </p>
          <div className="pt-2 flex flex-col sm:flex-row justify-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleResetFilters}
              className="w-full sm:w-auto justify-center rounded-xl text-xs font-bold border-slate-300"
              icon={<RefreshCw className="size-3.5" />}
            >
              {t3(portalLang, 'Reset All Filters', 'Alle Filter zurücksetzen', 'إعادة تعيين المرشحات')}
            </Button>
            {onOpenUploadTab && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => onOpenUploadTab(uploadTargetMonth)}
                className="w-full sm:w-auto justify-center rounded-xl text-xs bg-[#0B7F99] text-white font-bold"
                icon={<Upload className="size-3.5" />}
              >
                {t3(portalLang, 'Upload Documents', 'Dokumente hochladen', 'رفع المستندات')}
              </Button>
            )}
          </div>
        </div>
      ) : groupingMode === 'month' ? (
        /* Grouped by Month View */
        <div className="space-y-4">
          {Object.entries(groupedDocs).map(([monthName, docs]) => (
            <div key={monthName} className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2">
                  <Calendar className="size-4 text-[#0B7F99]" />
                  <h3 className="text-sm font-bold text-slate-900">{monthName}</h3>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-500">
                    {docs.length} {docs.length === 1 ? 'file' : 'files'}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {docs.map((doc) => (
                  <DocumentRow
                    key={doc.id}
                    doc={doc}
                    companyName={companyName}
                    portalLang={portalLang}
                    onPreview={() => setPreviewDoc(doc)}
                    onDownload={() => handleDownload(doc)}
                    onDownloadOcr={() => handleDownloadOcrText(doc, buildOcrRecordFromDemoDocument(doc, companyName))}
                    onReplace={() => onReplaceDocument?.(doc)}
                    onDelete={() => handleDeleteDoc(doc)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : groupingMode === 'week' ? (
        /* Grouped by Week (Week-wise) View */
        <div className="space-y-4">
          {Object.entries(groupedByWeekDocs).map(([weekLabel, docs]) => (
            <div key={weekLabel} className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2">
                  <Clock className="size-4 text-[#0B7F99]" />
                  <h3 className="text-sm font-bold text-slate-900">{weekLabel}</h3>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-500">
                    {docs.length} {docs.length === 1 ? 'file' : 'files'}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {docs.map((doc) => (
                  <DocumentRow
                    key={doc.id}
                    doc={doc}
                    companyName={companyName}
                    portalLang={portalLang}
                    onPreview={() => setPreviewDoc(doc)}
                    onDownload={() => handleDownload(doc)}
                    onDownloadOcr={() => handleDownloadOcrText(doc, buildOcrRecordFromDemoDocument(doc, companyName))}
                    onReplace={() => onReplaceDocument?.(doc)}
                    onDelete={() => handleDeleteDoc(doc)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Flat Paginated List */
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="divide-y divide-slate-100">
            {paginatedDocs.map((doc) => (
              <DocumentRow
                key={doc.id}
                doc={doc}
                companyName={companyName}
                portalLang={portalLang}
                onPreview={() => setPreviewDoc(doc)}
                onDownload={() => handleDownload(doc)}
                onDownloadOcr={() => handleDownloadOcrText(doc, buildOcrRecordFromDemoDocument(doc, companyName))}
                onReplace={() => onReplaceDocument?.(doc)}
                onDelete={() => handleDeleteDoc(doc)}
              />
            ))}
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
              <span>
                Page <span className="font-bold text-slate-800">{currentPage}</span> of {totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft className="size-3.5" />
                  Previous
                </button>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="size-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. Document Detail & Visual OCR Inspection Modal */}
      <AnimatePresence>
        {previewDoc && previewWorkflow && previewOcrRecord && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 overscroll-contain">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
              onClick={() => setPreviewDoc(null)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="relative w-full max-w-5xl rounded-3xl border border-slate-200 bg-white p-4 sm:p-6 shadow-2xl z-10 space-y-4 max-h-[92vh] overflow-y-auto overscroll-contain touch-pan-y"
            >
              {/* Modal Top Header */}
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <span className={`flex size-11 items-center justify-center rounded-2xl shrink-0 ${
                    previewWorkflow.isFinancial
                      ? 'bg-sky-50 text-[#0B7F99] ring-1 ring-sky-200'
                      : 'bg-slate-100 text-slate-700 ring-1 ring-slate-200'
                  }`}>
                    {previewDoc.category === 'bank_statement' ? (
                      <Building2 className="size-5" />
                    ) : previewWorkflow.isFinancial ? (
                      <Receipt className="size-5" />
                    ) : previewDoc.category === 'payroll' ? (
                      <Users className="size-5" />
                    ) : (
                      <FileText className="size-5" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900 truncate">{previewDoc.name}</h3>
                    <p className="text-xs text-slate-500 truncate">
                      {companyName} &bull; {previewDoc.category.replace(/_/g, ' ')} &bull; {Math.round(previewDoc.confidence * 100)}% Confidence
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    variant="primary"
                    size="sm"
                    icon={<Download className="size-3.5" />}
                    onClick={() => handleDownload(previewDoc)}
                    className="hidden sm:flex rounded-xl text-xs bg-[#0B7F99] hover:bg-[#086377] text-white"
                  >
                    Download File
                  </Button>
                  <button
                    type="button"
                    aria-label="Close document inspection"
                    onClick={() => setPreviewDoc(null)}
                    className="grid size-9 place-items-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition touch-manipulation active:scale-95"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              </div>

              {/* Action Required Banner if active */}
              {requiresClientAction(previewDoc.status) && (
                <div className="rounded-2xl border-2 border-rose-300 bg-rose-50/90 p-3.5 text-xs text-rose-950 space-y-1.5 shadow-xs">
                  <div className="flex items-start gap-2.5">
                    <span className="flex size-7 items-center justify-center rounded-lg bg-rose-200 text-rose-800 shrink-0 mt-0.5">
                      {previewDoc.status === 'password_required'
                        ? <Lock className="size-4 text-rose-700" />
                        : <AlertTriangle className="size-4 text-rose-700" />}
                    </span>
                    <div>
                      <h4 className="font-black text-rose-900 text-sm">
                        {previewDoc.status === 'password_required'
                          ? 'Action Required: Password-Protected File'
                          : 'Action Required: Correction Needed'}
                      </h4>
                      <p className="text-xs text-rose-800 mt-0.5">
                        {previewDoc.status === 'password_required'
                          ? 'This file cannot be processed while it is password-protected. Upload an accessible copy through the secure client portal.'
                          : 'The document needs attention before it can move forward. Please review the request and upload a corrected copy.'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Direct Side-by-Side 50/50 Layout (Desktop) / Stacked (Mobile) */}
              <div className="grid gap-5 lg:grid-cols-2">
                {/* LEFT HALF: CLIENT UPLOADED DOCUMENT VIEWER */}
                <div className="flex flex-col rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-200/80 pb-2.5">
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <ImageIcon className="size-4 text-[#0B7F99]" /> Client Uploaded Document
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowBoundingBoxes(!showBoundingBoxes)}
                        className={`rounded px-2 py-0.5 border text-[10px] font-semibold transition-colors touch-manipulation ${
                          showBoundingBoxes ? 'bg-emerald-50 border-emerald-300 text-emerald-700' : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        {showBoundingBoxes ? 'OCR Boxes: ON' : 'OCR Boxes: OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setZoom(Math.max(60, zoom - 15))}
                        aria-label="Zoom out"
                        className="p-1 hover:bg-slate-200 rounded touch-manipulation"
                      >
                        <ZoomOut className="size-3.5" />
                      </button>
                      <span className="text-xs font-mono text-slate-500">{zoom}%</span>
                      <button
                        type="button"
                        onClick={() => setZoom(Math.min(160, zoom + 15))}
                        aria-label="Zoom in"
                        className="p-1 hover:bg-slate-200 rounded touch-manipulation"
                      >
                        <ZoomIn className="size-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Main Document Viewport */}
                  <div className="relative flex min-h-[380px] sm:min-h-[460px] max-h-[560px] w-full items-center justify-center overflow-auto rounded-xl border border-slate-200 bg-white p-2">
                    {previewOcrRecord.is_image && blobPreviewUrl && !imageError ? (
                      <div
                        className="relative transition-transform duration-150 origin-center max-w-full"
                        style={{ transform: `scale(${zoom / 100})` }}
                      >
                        <div className="relative rounded-xl overflow-hidden shadow-md bg-white border border-slate-200">
                          <img
                            src={blobPreviewUrl}
                            alt={previewDoc.name}
                            onError={() => setImageError(true)}
                            className="max-h-[460px] max-w-full object-contain"
                          />
                          {showBoundingBoxes && (
                            <div className="absolute inset-0 pointer-events-none">
                              {previewOcrRecord.lines.map((line, idx) => (
                                <div
                                  key={idx}
                                  style={{
                                    left: `${Math.min(line.box[0][0], line.box[3][0]) / 6}%`,
                                    top: `${Math.min(line.box[0][1], line.box[1][1]) / 4}%`,
                                    width: `${Math.max(40, (line.box[1][0] - line.box[0][0]) / 6)}%`,
                                    height: '6%',
                                  }}
                                  className="absolute border border-emerald-500 bg-emerald-400/20 text-[9px] font-mono text-emerald-950 font-bold px-1 flex items-center"
                                >
                                  <span className="bg-emerald-600 text-white text-[8px] px-1 rounded-sm mr-1">
                                    {(line.confidence * 100).toFixed(0)}%
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : blobPreviewUrl && !iframeError ? (
                      <div className="relative w-full h-[440px] sm:h-[480px] rounded-xl overflow-hidden shadow-sm bg-white">
                        <iframe
                          key={blobPreviewUrl}
                          src={`${blobPreviewUrl}#toolbar=1&navpanes=0`}
                          title={previewDoc.name}
                          onError={() => setIframeError(true)}
                          className="w-full h-full border-0 bg-white"
                        />
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center p-8 text-center space-y-3 bg-white rounded-xl w-full">
                        <FileText className="size-12 text-[#0B7F99]" />
                        <div>
                          <h4 className="font-bold text-slate-800 text-sm">{previewDoc.name}</h4>
                          <p className="text-xs text-slate-500 mt-1">{(previewDoc.sizeBytes / 1024).toFixed(1)} KB &bull; Client: {companyName}</p>
                        </div>
                        <div className="flex items-center gap-2 pt-2">
                          <Button
                            size="sm"
                            variant="primary"
                            icon={<ExternalLink className="size-3.5" />}
                            onClick={() => blobPreviewUrl && window.open(blobPreviewUrl, '_blank', 'noopener,noreferrer')}
                            className="bg-[#0B7F99] text-white"
                          >
                            Open in Tab
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            icon={<Download className="size-3.5" />}
                            onClick={() => handleDownload(previewDoc)}
                          >
                            Download File
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Document Footer Bar */}
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                    <span>Size: {(previewDoc.sizeBytes / 1024).toFixed(1)} KB</span>
                    <div className="flex items-center gap-1.5">
                      {blobPreviewUrl && (
                        <button
                          type="button"
                          onClick={() => window.open(blobPreviewUrl, '_blank', 'noopener,noreferrer')}
                          className="flex items-center gap-1 text-[11px] font-semibold text-[#0B7F99] hover:underline px-1.5 py-0.5 rounded touch-manipulation"
                        >
                          <ExternalLink className="size-3" />
                          <span>Open in Tab</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDownload(previewDoc)}
                        className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline px-1.5 py-0.5 rounded touch-manipulation"
                      >
                        <Download className="size-3" />
                        <span>Download</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* RIGHT HALF: PADDLEOCR EXTRACTED INTELLIGENCE */}
                <div className="flex flex-col rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-200/80 pb-2.5">
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <ScanLine className="size-4 text-emerald-600" /> PaddleOCR Extracted Intelligence
                    </span>
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      PP-OCRv4 Active
                    </span>
                  </div>

                  {/* Tabs: Entities, Raw OCR Text, Lifecycle Roadmap */}
                  <div className="flex border-b border-slate-200 gap-2 text-xs font-medium">
                    <button
                      type="button"
                      onClick={() => setInspectTab('entities')}
                      className={`flex items-center gap-1.5 pb-2 px-2 border-b-2 transition-colors touch-manipulation ${
                        inspectTab === 'entities'
                          ? 'border-[#0B7F99] text-[#0B7F99] font-bold'
                          : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <FileText className="size-3.5" /> Form Entities
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectTab('text')}
                      className={`flex items-center gap-1.5 pb-2 px-2 border-b-2 transition-colors touch-manipulation ${
                        inspectTab === 'text'
                          ? 'border-[#0B7F99] text-[#0B7F99] font-bold'
                          : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <FileCode className="size-3.5" /> Raw OCR Text ({previewOcrRecord.lines_count})
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectTab('workflow')}
                      className={`flex items-center gap-1.5 pb-2 px-2 border-b-2 transition-colors touch-manipulation ${
                        inspectTab === 'workflow'
                          ? 'border-[#0B7F99] text-[#0B7F99] font-bold'
                          : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <GitBranch className="size-3.5" /> Workflow Lifecycle
                    </button>
                  </div>

                  {/* TAB 1: FORM ENTITIES */}
                  {inspectTab === 'entities' && (
                    <div className="space-y-3 flex-1 overflow-y-auto max-h-[460px] pr-0.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        {/* Counterparty / Vendor */}
                        <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-slate-400 font-medium">
                            <span>Counterparty / Vendor</span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(previewOcrRecord.entities.counterparty || previewDoc.name, 'vendor')}
                              className="text-slate-400 hover:text-slate-700 transition"
                              title="Copy vendor"
                            >
                              {copiedField === 'vendor' ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <p className="font-bold text-slate-900 truncate">
                            {previewOcrRecord.entities.counterparty || previewDoc.fields?.counterparty || 'Not provided'}
                          </p>
                        </div>

                        {/* Document Date */}
                        <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-slate-400 font-medium">
                            <span>Document Date</span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(previewOcrRecord.entities.document_date || previewDoc.createdAt.slice(0, 10), 'date')}
                              className="text-slate-400 hover:text-slate-700 transition"
                              title="Copy date"
                            >
                              {copiedField === 'date' ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <p className="font-bold text-slate-900">
                            {previewOcrRecord.entities.document_date || previewDoc.fields?.documentDate || 'Not provided'}
                          </p>
                        </div>

                        {/* Invoice / Reference # */}
                        <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-slate-400 font-medium">
                            <span>Invoice / Reference #</span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(previewOcrRecord.entities.reference || previewDoc.fields?.reference || 'N/A', 'ref')}
                              className="text-slate-400 hover:text-slate-700 transition"
                              title="Copy reference"
                            >
                              {copiedField === 'ref' ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <p className="font-bold text-slate-900 font-mono truncate">
                            {previewOcrRecord.entities.reference || previewDoc.fields?.reference || 'Not provided'}
                          </p>
                        </div>

                        {/* Gross Amount */}
                        <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-slate-400 font-medium">
                            <span>Gross Total (Brutto)</span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(previewOcrRecord.entities.gross_amount || previewDoc.fields?.grossAmount || '0.00', 'gross')}
                              className="text-slate-400 hover:text-slate-700 transition"
                              title="Copy gross amount"
                            >
                              {copiedField === 'gross' ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <p className="font-bold text-base text-[#0B7F99]">
                            {previewOcrRecord.entities.gross_amount || previewDoc.fields?.grossAmount
                              ? `${previewDoc.currency ? `${previewDoc.currency} ` : '€'}${previewOcrRecord.entities.gross_amount || previewDoc.fields?.grossAmount}`
                              : 'Not provided'}
                          </p>
                        </div>

                        {/* Net Amount */}
                        <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-slate-400 font-medium">
                            <span>Net Amount (Netto)</span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(previewOcrRecord.entities.net_amount || previewDoc.fields?.netAmount || '0.00', 'net')}
                              className="text-slate-400 hover:text-slate-700 transition"
                              title="Copy net amount"
                            >
                              {copiedField === 'net' ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <p className="font-semibold text-slate-800">
                            {previewOcrRecord.entities.net_amount || previewDoc.fields?.netAmount
                              ? `${previewDoc.currency ? `${previewDoc.currency} ` : '€'}${previewOcrRecord.entities.net_amount || previewDoc.fields?.netAmount}`
                              : 'Not provided'}
                          </p>
                        </div>

                        {/* VAT Amount & Rate */}
                        <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-slate-400 font-medium">
                            <span>VAT ({previewOcrRecord.entities.vat_rate || '19'}%)</span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(previewOcrRecord.entities.vat_amount || previewDoc.fields?.vatAmount || '0.00', 'vat')}
                              className="text-slate-400 hover:text-slate-700 transition"
                              title="Copy VAT amount"
                            >
                              {copiedField === 'vat' ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <p className="font-semibold text-slate-800">
                            {previewOcrRecord.entities.vat_amount || previewDoc.fields?.vatAmount
                              ? `${previewDoc.currency ? `${previewDoc.currency} ` : '€'}${previewOcrRecord.entities.vat_amount || previewDoc.fields?.vatAmount}`
                              : 'Not provided'}
                          </p>
                        </div>

                        {/* IBAN */}
                        <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1 sm:col-span-2">
                          <div className="flex items-center justify-between text-[10px] text-slate-400 font-medium">
                            <span>IBAN / Bank Account</span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(previewOcrRecord.entities.iban || 'DE44500105170099887766', 'iban')}
                              className="text-slate-400 hover:text-slate-700 transition"
                              title="Copy IBAN"
                            >
                              {copiedField === 'iban' ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <p className="font-mono text-xs font-semibold text-slate-800 truncate">
                            {previewOcrRecord.entities.iban || (previewDoc.fields as any)?.iban || 'DE44500105170099887766'}
                          </p>
                        </div>
                      </div>

                      {/* SKR03 Standardized Account Box */}
                      <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 space-y-1 text-xs">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                          SKR03 Standardized Account Posting
                        </span>
                        <div className="font-mono font-bold text-indigo-950 text-xs">
                          {previewOcrRecord.skr03_account || previewDoc.fields?.debitAccount || 'Konto 8400 (Erlöse 19% USt)'} · Gegenkonto {previewOcrRecord.skr03_contra || previewDoc.fields?.creditAccount || '1200 (Bank)'}
                        </div>
                      </div>

                      <div className="pt-1">
                        <Button
                          variant="outline"
                          size="sm"
                          icon={<FileSpreadsheet className="size-3.5 text-emerald-600" />}
                          onClick={() => handleDownloadCsv(previewDoc, previewOcrRecord)}
                          className="w-full justify-center rounded-xl text-xs"
                        >
                          Download Accounting CSV
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: RAW OCR TEXT */}
                  {inspectTab === 'text' && (
                    <div className="space-y-2 flex-1 overflow-y-auto max-h-[460px] pr-0.5">
                      <div className="flex items-center justify-between text-xs text-slate-500 pb-1">
                        <span>Detected Lines: <strong className="text-slate-800">{previewOcrRecord.lines_count}</strong></span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(previewOcrRecord.raw_text, 'raw_text')}
                          className="flex items-center gap-1 text-[11px] font-semibold text-[#0B7F99] hover:underline touch-manipulation"
                        >
                          {copiedField === 'raw_text' ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                          <span>{copiedField === 'raw_text' ? 'Copied All!' : 'Copy All Text'}</span>
                        </button>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-3 font-mono text-[11px] text-slate-700 space-y-1 leading-relaxed max-h-[400px] overflow-y-auto">
                        {previewOcrRecord.lines.map((line) => (
                          <div key={line.line_no} className="flex items-start gap-2 py-0.5 hover:bg-slate-50 rounded px-1">
                            <span className="text-slate-300 select-none text-[9px] w-6 shrink-0">{line.line_no}</span>
                            <span className="flex-1 break-words">{line.text}</span>
                            <span className="text-[9px] text-emerald-600 bg-emerald-50 px-1 rounded shrink-0">
                              {(line.confidence * 100).toFixed(0)}%
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* TAB 3: WORKFLOW LIFECYCLE PROGRESSION */}
                  {inspectTab === 'workflow' && (
                    <div className="space-y-3 flex-1 overflow-y-auto max-h-[460px] pr-0.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                          Workflow Pipeline Status
                        </span>
                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          previewWorkflow.tone === 'approved'
                            ? 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300'
                            : previewWorkflow.tone === 'action'
                            ? 'bg-rose-100 text-rose-800 ring-1 ring-rose-300'
                            : previewWorkflow.tone === 'review'
                            ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-300'
                            : 'bg-sky-100 text-sky-800 ring-1 ring-sky-300'
                        }`}>
                          {previewWorkflow.stageName}
                        </span>
                      </div>

                      <div className="space-y-2">
                        {previewWorkflow.steps.map((step) => {
                          const isDone = step.status === 'completed';
                          const isActive = step.status === 'active';
                          const isAlert = step.status === 'action_required';

                          return (
                            <div
                              key={step.id}
                              className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-xs transition-colors ${
                                isDone
                                  ? 'border-emerald-200 bg-white text-emerald-950'
                                  : isActive
                                  ? 'border-sky-400 bg-sky-50/70 ring-1 ring-sky-200'
                                  : isAlert
                                  ? 'border-rose-400 bg-rose-50 ring-1 ring-rose-300'
                                  : 'border-slate-200 bg-slate-50/60 text-slate-500'
                              }`}
                            >
                              <span className={`flex size-6 items-center justify-center rounded-full text-[10px] font-bold shrink-0 mt-0.5 ${
                                isDone ? 'bg-emerald-600 text-white' : isActive ? 'bg-[#0B7F99] text-white' : isAlert ? 'bg-rose-600 text-white' : 'bg-slate-200 text-slate-600'
                              }`}>
                                {isDone ? <Check className="size-3.5" /> : step.id}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1">
                                  <h5 className="font-bold text-slate-900 text-xs">{step.title}</h5>
                                  <span className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
                                    {isDone ? 'Completed' : isActive ? 'Active' : isAlert ? 'Alert' : 'Pending'}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-600 mt-0.5 leading-normal">{step.description}</p>
                                <span className="text-[10px] font-semibold text-slate-400 mt-1 block">{step.actor}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Storage Details */}
                      <div className="rounded-xl border border-slate-200 bg-white p-2.5 text-xs flex items-center justify-between">
                        <span className="text-slate-500 text-[11px]">Drive Vault:</span>
                        <span className="font-mono text-[11px] text-slate-800 font-semibold truncate max-w-[220px]">
                          {previewWorkflow.drivePath}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Bottom Actions Footer */}
              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-3 border-t border-slate-100 text-xs">
                <div className="text-[11px] text-slate-400 hidden sm:block">
                  Engine: <strong className="text-slate-600">PaddleOCR PP-OCRv4</strong>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleDownload(previewDoc)}
                    className="w-full sm:w-auto justify-center rounded-xl text-xs flex items-center gap-1.5 touch-manipulation"
                    icon={<Download className="size-3.5 text-slate-600" />}
                  >
                    Download Client File
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleDownloadOcrText(previewDoc, previewOcrRecord)}
                    className="w-full sm:w-auto justify-center rounded-xl text-xs flex items-center gap-1.5 touch-manipulation"
                    icon={<FileCode className="size-3.5 text-[#0B7F99]" />}
                  >
                    Download OCR (.txt)
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleDownloadCsv(previewDoc, previewOcrRecord)}
                    className="w-full sm:w-auto justify-center rounded-xl text-xs flex items-center gap-1.5 touch-manipulation"
                    icon={<FileSpreadsheet className="size-3.5 text-emerald-600" />}
                  >
                    Download CSV
                  </Button>
                  {requiresClientAction(previewDoc.status) && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        const doc = previewDoc;
                        setPreviewDoc(null);
                        onReplaceDocument?.(doc);
                      }}
                      className="w-full sm:w-auto justify-center rounded-xl text-xs bg-rose-600 hover:bg-rose-700 text-white font-bold touch-manipulation"
                      icon={previewDoc.status === 'password_required' ? <Lock className="size-3.5" /> : <Upload className="size-3.5" />}
                    >
                      {previewDoc.status === 'password_required' ? 'Upload Accessible Copy' : 'Replace Document'}
                    </Button>
                  )}
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setPreviewDoc(null)}
                    className="w-full sm:w-auto justify-center rounded-xl text-xs bg-slate-900 hover:bg-slate-800 text-white font-semibold touch-manipulation"
                  >
                    Close
                  </Button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

// Single Document Row Component with Workflow Stage Tag
function DocumentRow({
  doc,
  companyName,
  portalLang = 'en',
  onPreview,
  onDownload,
  onDownloadOcr,
  onReplace,
  onDelete,
}: {
  doc: DemoDocument;
  companyName: string;
  portalLang?: 'en' | 'de' | 'ar';
  onPreview: () => void;
  onDownload: () => void;
  onDownloadOcr?: () => void;
  onReplace: () => void;
  onDelete?: () => void;
}) {
  const wf = getDocumentWorkflowInfo(doc, companyName);
  const isInvoice = ['purchase_invoice', 'sales_invoice', 'receipt'].includes(doc.category);
  const isBank = doc.category === 'bank_statement';

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 px-3.5 sm:px-4 py-3 hover:bg-slate-50/80 transition-colors">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
        <button
          type="button"
          onClick={onPreview}
          aria-label={`Inspect ${doc.name}`}
          className={`flex size-9 shrink-0 items-center justify-center rounded-xl cursor-pointer hover:scale-105 transition-transform touch-manipulation active:scale-95 ${
            isInvoice ? 'bg-sky-50 text-[#0B7F99] ring-1 ring-sky-200' :
            isBank ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' :
            'bg-slate-100 text-slate-600'
          }`}
        >
          {isInvoice ? <Receipt className="size-4" /> :
           isBank ? <Building2 className="size-4" /> :
           doc.category === 'payroll' ? <Users className="size-4" /> :
           <FileText className="size-4" />}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={onPreview}
              className="text-left text-xs font-bold text-slate-900 hover:text-[#0B7F99] transition-colors truncate max-w-full sm:max-w-md cursor-pointer touch-manipulation"
            >
              {doc.name}
            </button>
            {(doc.documentType || (doc.note && doc.note.includes('·') ? doc.note.split('·')[1]?.trim() : doc.note)) && (
              <span className="rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">
                🏷️ {doc.documentType || (doc.note && doc.note.includes('·') ? doc.note.split('·')[1]?.trim() : doc.note)}
              </span>
            )}
            {doc.fields?.reference && (
              <span className="hidden sm:inline-block font-mono text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded">
                #{doc.fields.reference}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 text-[11px] text-slate-500 mt-0.5 flex-wrap">
            <span className="truncate max-w-[120px] sm:max-w-none">{doc.fields?.counterparty || portalCategory(portalLang, doc.category)}</span>
            <span>&bull;</span>
            <span>{(doc.sizeBytes / 1024).toFixed(1)} KB</span>
            <span>&bull;</span>
            <span>{new Date(doc.createdAt).toLocaleDateString('en-US', { timeZone: 'UTC' })}</span>
            {doc.fields?.grossAmount && doc.fields.grossAmount !== '0.00' && (
              <>
                <span>&bull;</span>
                <span className="font-bold text-slate-800">
                  {doc.currency ? `${doc.currency} ` : ''}{doc.fields.grossAmount}
                </span>
              </>
            )}
          </div>

          {/* Action Required: Prominent Missing Requirements Tags */}
          {wf.tone === 'action' && (() => {
            const rawWarn = doc.clientRequest?.reason || doc.validationWarnings?.[0] || doc.note;
            const parsed = parseWarningIssues(rawWarn);
            return parsed.missingFields.length > 0 || parsed.isLowQuality ? (
              <div className="flex flex-wrap items-center gap-1 mt-1.5">
                <span className="text-[9px] font-bold uppercase tracking-wider text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                  Required:
                </span>
                {parsed.missingFields.map((f, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1 rounded bg-rose-100 text-rose-800 text-[9px] font-bold px-1.5 py-0.5 border border-rose-200 shadow-2xs"
                  >
                    <span className="size-1 rounded-full bg-rose-600 animate-pulse" />
                    Missing: {f}
                  </span>
                ))}
                {parsed.isLowQuality && (
                  <span className="inline-flex items-center gap-1 rounded bg-amber-100 text-amber-900 text-[9px] font-bold px-1.5 py-0.5 border border-amber-200">
                    Low Resolution (&lt;300 DPI)
                  </span>
                )}
              </div>
            ) : null;
          })()}
        </div>
      </div>

      <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto pt-1 sm:pt-0 border-t sm:border-t-0 border-slate-100">
        {/* End-to-End Workflow Lifecycle Badge */}
        <div className="min-w-0">
          {wf.tone === 'action' ? (
            <span className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-800 ring-1 ring-rose-200">
              {doc.status === 'password_required'
                ? <Lock className="size-3 text-rose-600" />
                : <AlertTriangle className="size-3 text-rose-600" />}
              <span>
                {doc.status === 'password_required'
                  ? t3(portalLang, 'Password Required', 'Passwort erforderlich', 'كلمة المرور مطلوبة')
                  : doc.status === 'needs_information'
                  ? t3(portalLang, 'Info Required', 'Angaben nötig', 'مطلوب معلومات')
                  : doc.status === 'rejected'
                  ? t3(portalLang, 'Replacement Needed', 'Ersatz nötig', 'مطلوب بديل')
                  : t3(portalLang, 'Correction Needed', 'Korrektur nötig', 'مطلوب تصحيح')}
              </span>
            </span>
          ) : !wf.isFinancial ? (
            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200">
              <HardDrive className="size-3 text-slate-500" />
              <span>{t3(portalLang, 'Cloud Vault', 'Cloud-Tresor', 'الخزينة السحابية')}</span>
            </span>
          ) : wf.tone === 'approved' ? (
            <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-200">
              <CheckCircle2 className="size-3 text-emerald-600" />
              <span>{t3(portalLang, 'Approved CSV', 'Freigegebene CSV', 'ملف CSV معتمد')}</span>
            </span>
          ) : wf.tone === 'review' ? (
            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200">
              <Clock className="size-3 text-amber-600" />
              <span>{t3(portalLang, 'Staff Review', 'In Prüfung', 'مراجعة الفريق')}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-800 ring-1 ring-sky-200">
              <RotateCw className="size-3 text-sky-600 animate-spin" />
              <span>{t3(portalLang, 'Intake', 'Erfassung', 'استلام')} ({Math.round(doc.confidence * 100)}%)</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {requiresClientAction(doc.status) ? (
            <Button
              variant="primary"
              size="sm"
              onClick={onReplace}
              className="rounded-xl text-xs bg-rose-600 hover:bg-rose-700 text-white font-bold h-8 px-2.5 touch-manipulation cursor-pointer"
              icon={doc.status === 'password_required' ? <Lock className="size-3" /> : <AlertTriangle className="size-3" />}
              title="View required fields and upload corrected file"
            >
              {doc.status === 'password_required'
                ? t3(portalLang, 'Upload Copy', 'Kopie hochladen', 'رفع نسخة')
                : t3(portalLang, 'Replace & Fix', 'Ersetzen & Beheben', 'استبدال وتصحيح')}
            </Button>
          ) : null}

          <button
            type="button"
            onClick={onPreview}
            className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-sky-50 hover:text-[#0B7F99] hover:border-sky-300 transition touch-manipulation active:scale-95"
            title={t3(portalLang, 'Inspect Details, File & PaddleOCR Extracted Intelligence', 'Details, Datei & PaddleOCR-Erkennung prüfen', 'فحص التفاصيل والملف وبيانات PaddleOCR')}
          >
            <Eye className="size-3.5" />
          </button>

          <button
            type="button"
            onClick={onDownload}
            className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition touch-manipulation active:scale-95"
            title={doc.file ? t3(portalLang, 'Download Original File', 'Originaldatei herunterladen', 'تنزيل الملف الأصلي') : t3(portalLang, 'Download Record Summary', 'Belegübersicht herunterladen', 'تنزيل ملخص السجل')}
          >
            <Download className="size-3.5" />
          </button>

          {onDownloadOcr && (
            <button
              type="button"
              onClick={onDownloadOcr}
              className="hidden sm:grid size-8 place-items-center rounded-lg border border-slate-200 text-[#0B7F99] hover:bg-sky-50 hover:border-sky-300 transition touch-manipulation active:scale-95"
              title="Download PaddleOCR Extracted Text (.txt)"
            >
              <FileCode className="size-3.5" />
            </button>
          )}

          {onDelete && (() => {
            const deletionStatus = checkClientDeletionWindow(doc.createdAt);
            if (deletionStatus.canDelete) {
              return (
                <button
                  type="button"
                  onClick={onDelete}
                  className="grid size-8 place-items-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 transition touch-manipulation active:scale-95"
                  title={
                    deletionStatus.formattedRemaining
                      ? `${t3(portalLang, 'Delete Document', 'Dokument löschen', 'حذف المستند')} (${deletionStatus.formattedRemaining} ${t3(portalLang, 'left in 4h window', 'übrig im 4-Std.-Fenster', 'متبقية في نافذة 4 ساعات')})`
                      : t3(portalLang, 'Delete Document', 'Dokument löschen', 'حذف المستند')
                  }
                >
                  <Trash2 className="size-3.5" />
                </button>
              );
            }
            return (
              <div
                className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed select-none"
                title={t3(
                  portalLang,
                  'Locked: Clients can only delete files within 4 hours of upload. Contact administrator to remove this file.',
                  'Gesperrt: Mandanten können Dateien nur innerhalb von 4 Stunden nach Upload löschen. Bitte Berater/Admin kontaktieren.',
                  'مغلق: يمكن للعملاء حذف الملفات فقط خلال 4 ساعات من الرفع. يرجى الاتصال بالمسؤول لحذف هذا الملف.'
                )}
              >
                <Lock className="size-3.5 text-slate-400" />
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
