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
} from 'lucide-react';
import { Badge, Button } from '@/components/ui/primitives';
import type { DemoDocument, DemoCategory } from '../../shared/demoWorkflow';
import { usePortalLanguage, localizeMonthName, portalCategory } from '../../shared/portalLanguage';
import { t3 } from '../clientPageUtils';
import { useDemoDocumentsStore } from '@/stores/demoDocumentsStore';
import { deleteAccountingDriveFile } from '@/services/driveFiles';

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
    if (!window.confirm(t3(portalLang, `Delete "${doc.name}"?`, `"${doc.name}" löschen?`, `هل تريد حذف "${doc.name}"؟`))) {
      return;
    }
    try {
      try {
        await deleteAccountingDriveFile(doc.id);
      } catch (err) {
        console.warn('Backend file delete info (demo doc):', err);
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
  const [amountFilter, setAmountFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<DocumentSort>('newest');
  const [groupByMonth, setGroupByMonth] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<DemoDocument | null>(null);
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
    selectedCategory !== 'all' ||
    selectedStatus !== 'all' ||
    amountFilter !== 'all';

  // Clear all filters handler
  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedMonth('all');
    setSelectedYear('all');
    setSelectedCategory('all');
    setSelectedStatus('all');
    setAmountFilter('all');
    setCurrentPage(1);
  };

  // Pagination
  const totalPages = Math.ceil(filteredDocuments.length / pageSize) || 1;
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedDocs = useMemo(() => {
    if (groupByMonth) return filteredDocuments;
    const start = (safeCurrentPage - 1) * pageSize;
    return filteredDocuments.slice(start, start + pageSize);
  }, [filteredDocuments, safeCurrentPage, pageSize, groupByMonth]);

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

        <div className="flex items-center gap-2 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
          {/* Group by Month Toggle */}
          <button
            type="button"
            onClick={() => setGroupByMonth((prev) => !prev)}
            className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 rounded-xl border px-3 h-9 text-xs font-semibold transition ${
              groupByMonth
                ? 'border-[#0B7F99] bg-sky-50 text-[#0B7F99]'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Layers className="size-3.5" />
            <span>{t3(portalLang, 'Group by Month', 'Nach Monat gruppieren', 'تجميع حسب الشهر')}</span>
          </button>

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
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 pb-1">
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
                  className={`min-w-0 flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 rounded-xl px-2 sm:px-3 py-2 sm:py-1.5 text-[11px] sm:text-xs font-bold transition-all ${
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
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 pb-1">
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
                  className={`min-w-0 flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 rounded-lg px-2.5 py-2 sm:py-1 text-[11px] sm:text-xs font-semibold transition ${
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

          {/* 4. Amount Filter */}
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

          {/* 5. Sort Selector (Takes 2 cols on lg) */}
          <div className="col-span-2 lg:col-span-2">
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
      ) : groupByMonth ? (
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

      {/* 4. Document Detail & Visual Workflow Lifecycle Modal */}
      <AnimatePresence>
        {previewDoc && previewWorkflow && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-950/40 backdrop-blur-xs"
              onClick={() => setPreviewDoc(null)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="relative w-full max-w-3xl rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl z-10 space-y-5 max-h-[92vh] overflow-y-auto"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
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
                    <p className="text-xs text-slate-500">
                      {previewDoc.category.replace(/_/g, ' ')} &bull; Uploaded {new Date(previewDoc.createdAt).toLocaleDateString('en-US', { timeZone: 'UTC' })} &bull; {(previewDoc.sizeBytes / 1024).toFixed(1)} KB
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="grid size-9 place-items-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
                >
                  <X className="size-4" />
                </button>
              </div>

              {/* 5-Step End-to-End Workflow Progression Tracker */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex size-6 items-center justify-center rounded-lg bg-[#0B7F99] text-white">
                      <GitBranch className="size-3.5" />
                    </span>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      End-to-End Workflow Lifecycle
                    </h4>
                  </div>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    previewWorkflow.tone === 'approved'
                      ? 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300'
                      : previewWorkflow.tone === 'action'
                      ? 'bg-rose-100 text-rose-800 ring-1 ring-rose-300'
                      : previewWorkflow.tone === 'review'
                      ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-300'
                      : previewWorkflow.tone === 'ai'
                      ? 'bg-sky-100 text-sky-800 ring-1 ring-sky-300'
                      : 'bg-slate-200 text-slate-700'
                  }`}>
                    {previewWorkflow.stageName}
                  </span>
                </div>

                {/* 5 Step Visual Pipeline Grid */}
                <div className="relative grid grid-cols-1 sm:grid-cols-5 gap-2 pt-1 pl-7 sm:pl-0">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute left-[13px] top-4 bottom-4 w-px bg-slate-200 sm:hidden"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute left-[10%] right-[10%] top-[25px] hidden h-px bg-slate-200 sm:block"
                  />
                  {previewWorkflow.steps.map((step) => {
                    const isDone = step.status === 'completed';
                    const isActive = step.status === 'active';
                    const isAlert = step.status === 'action_required';
                    const isSkipped = step.status === 'skipped';

                    return (
                      <div
                        key={step.id}
                        className={`relative z-10 flex min-w-0 flex-col rounded-xl border p-2.5 text-xs transition-colors duration-300 ${
                          isDone
                            ? 'border-emerald-200 bg-white text-emerald-950 shadow-2xs'
                            : isActive
                            ? 'border-sky-400 bg-sky-50/60 ring-2 ring-sky-200 shadow-xs'
                            : isAlert
                            ? 'border-rose-400 bg-rose-50 ring-2 ring-rose-300 shadow-xs'
                            : isSkipped
                            ? 'border-slate-200 bg-slate-100/60 opacity-60'
                            : 'border-slate-200 bg-white/70 text-slate-500'
                        }`}
                      >
                        <div className="relative flex items-center justify-between mb-1.5 sm:min-h-5">
                          <span className={`absolute -left-6 top-0 z-10 flex size-5 items-center justify-center rounded-full border-2 border-slate-50 text-[10px] font-bold sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 ${
                            isDone
                              ? 'bg-emerald-600 text-white'
                              : isActive
                              ? 'bg-[#0B7F99] text-white'
                              : isAlert
                              ? 'bg-rose-600 text-white'
                              : isSkipped
                              ? 'bg-slate-300 text-slate-600'
                              : 'bg-slate-200 text-slate-600'
                          }`}>
                            {isDone ? <Check className="size-3" /> : isAlert ? '!' : step.id}
                          </span>
                          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                            {isDone ? 'Done' : isActive ? 'Active' : isAlert ? 'Alert' : isSkipped ? 'Vault' : 'Pending'}
                          </span>
                        </div>
                        <h5 className="font-bold text-slate-900 leading-tight text-[11px] line-clamp-2">
                          {step.title}
                        </h5>
                        <p className="mt-1 text-[10px] text-slate-600 line-clamp-3 leading-normal">
                          {step.description}
                        </p>
                        <div className="mt-auto pt-2 border-t border-slate-100/80 text-[9px] font-semibold text-slate-400 truncate">
                          {step.actor}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Action Required Banner if active on this document */}
              {requiresClientAction(previewDoc.status) && (
                <div className="rounded-2xl border-2 border-rose-300 bg-rose-50/90 p-4 text-xs text-rose-950 space-y-2 shadow-xs">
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

              {/* Accounting Extracted Values (for financial docs) */}
              {previewWorkflow.isFinancial ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                      <Sparkles className="size-3.5 text-amber-500" />
                      Extracted Accounting & SKR03 Mapping
                    </h4>
                    <span className="text-[11px] font-semibold text-[#0B7F99] bg-sky-50 px-2 py-0.5 rounded-md ring-1 ring-sky-200">
                      Extraction Confidence: {Math.round(previewDoc.confidence * 100)}%
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs bg-slate-50/80 p-3.5 rounded-2xl border border-slate-200">
                    <div>
                      <span className="text-slate-400 block text-[10px] font-medium">Invoice / Reference #:</span>
                      <span className="font-bold text-slate-900 font-mono">{previewDoc.fields?.reference || 'Not provided'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] font-medium">Document Date:</span>
                      <span className="font-bold text-slate-900">{previewDoc.fields?.documentDate || 'Not provided'}</span>
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-slate-400 block text-[10px] font-medium">Supplier / Counterparty:</span>
                      <span className="font-bold text-slate-900 truncate block">{previewDoc.fields?.counterparty || 'Not provided'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] font-medium">Gross Amount:</span>
                      <span className="font-black text-[#0B7F99] text-sm">
                        {previewDoc.fields?.grossAmount
                          ? `${previewDoc.currency ? `${previewDoc.currency} ` : ''}${previewDoc.fields.grossAmount}`
                          : 'Not provided'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] font-medium">Net Amount:</span>
                      <span className="font-semibold text-slate-800">
                        {previewDoc.fields?.netAmount
                          ? `${previewDoc.currency ? `${previewDoc.currency} ` : ''}${previewDoc.fields.netAmount}`
                          : 'Not provided'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] font-medium">VAT Amount:</span>
                      <span className="font-semibold text-slate-800">
                        {previewDoc.fields?.vatAmount
                          ? `${previewDoc.currency ? `${previewDoc.currency} ` : ''}${previewDoc.fields.vatAmount}`
                          : 'Not provided'}
                        {previewDoc.fields?.vatRate ? ` (${previewDoc.fields.vatRate}%)` : ''}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] font-medium">Validation:</span>
                      <span className="font-semibold text-slate-800">
                        {previewDoc.validationWarnings === undefined
                          ? 'Not provided'
                          : previewDoc.validationWarnings.length
                          ? `${previewDoc.validationWarnings.length} item(s) need review`
                          : 'No warnings reported'}
                      </span>
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-slate-400 block text-[10px] font-medium">Target SKR03 Account:</span>
                      <span className="font-mono font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200 inline-block">
                        {previewDoc.fields?.debitAccount || 'Not provided'}
                      </span>
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-slate-400 block text-[10px] font-medium">Contra Account:</span>
                      <span className="font-mono font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 inline-block">
                        {previewDoc.fields?.creditAccount || 'Not provided'}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                /* Storage Non-Accounting Details */
                <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-2">
                  <div className="flex items-center gap-2">
                    <HardDrive className="size-4 text-slate-600" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Company Vault Details
                    </h4>
                  </div>
                  <p className="text-xs text-slate-600">
                    This record is classified as a non-accounting company document. Its storage location is shown only when the document record provides one.
                  </p>
                  <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1">
                    <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                      <span className="text-[10px] font-medium text-slate-400 block">Storage Location:</span>
                      <span className="font-mono text-xs font-bold text-slate-800 truncate block">
                        {previewWorkflow.drivePath}
                      </span>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                      <span className="text-[10px] font-medium text-slate-400 block">Original File:</span>
                      <span className="text-xs font-bold text-slate-700 flex items-center gap-1">
                        {previewDoc.file ? 'Available to download' : 'Not available in this browser session'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Cloud Drive Location Path */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <HardDrive className="size-4 text-sky-600 shrink-0" />
                  <span className="text-slate-500 shrink-0 font-medium">Storage Location:</span>
                  <span className="font-mono text-[11px] text-slate-800 truncate font-semibold">
                    {previewWorkflow.drivePath}
                  </span>
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded border shrink-0 ${
                  previewWorkflow.drivePath === 'Storage location not provided'
                    ? 'text-slate-600 bg-slate-100 border-slate-200'
                    : 'text-emerald-700 bg-emerald-50 border-emerald-200'
                }`}>
                  {previewWorkflow.drivePath === 'Storage location not provided' ? 'Not provided' : 'Location available'}
                </span>
              </div>

              {/* Actions Footer */}
              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewDoc(null)}
                  className="w-full sm:w-auto justify-center rounded-xl text-xs"
                >
                  Close
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleDownload(previewDoc)}
                  className="w-full sm:w-auto justify-center rounded-xl text-xs flex items-center gap-1.5"
                  icon={<Download className="size-3.5" />}
                >
                  Download File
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
                    className="w-full sm:w-auto justify-center rounded-xl text-xs bg-rose-600 hover:bg-rose-700 text-white font-bold"
                    icon={previewDoc.status === 'password_required' ? <Lock className="size-3.5" /> : <Upload className="size-3.5" />}
                  >
                    {previewDoc.status === 'password_required' ? 'Upload Accessible Copy' : 'Replace Document'}
                  </Button>
                )}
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
  onReplace,
  onDelete,
}: {
  doc: DemoDocument;
  companyName: string;
  portalLang?: 'en' | 'de' | 'ar';
  onPreview: () => void;
  onDownload: () => void;
  onReplace: () => void;
  onDelete?: () => void;
}) {
  const wf = getDocumentWorkflowInfo(doc, companyName);
  const isInvoice = ['purchase_invoice', 'sales_invoice', 'receipt'].includes(doc.category);
  const isBank = doc.category === 'bank_statement';

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 px-3.5 sm:px-4 py-3 hover:bg-slate-50/80 transition-colors">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
        <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${
          isInvoice ? 'bg-sky-50 text-[#0B7F99] ring-1 ring-sky-200' :
          isBank ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' :
          'bg-slate-100 text-slate-600'
        }`}>
          {isInvoice ? <Receipt className="size-4" /> :
           isBank ? <Building2 className="size-4" /> :
           doc.category === 'payroll' ? <Users className="size-4" /> :
           <FileText className="size-4" />}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="text-xs font-bold text-slate-900 truncate max-w-full sm:max-w-md">
              {doc.name}
            </h4>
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
              className="rounded-xl text-xs bg-rose-600 hover:bg-rose-700 text-white font-bold h-8 px-2.5"
              icon={doc.status === 'password_required' ? <Lock className="size-3" /> : <AlertTriangle className="size-3" />}
            >
              {doc.status === 'password_required'
                ? t3(portalLang, 'Upload Copy', 'Kopie hochladen', 'رفع نسخة')
                : t3(portalLang, 'Replace', 'Ersetzen', 'استبدال')}
            </Button>
          ) : null}

          <button
            type="button"
            onClick={onPreview}
            className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition"
            title={t3(portalLang, 'Inspect Details & Workflow Lifecycle', 'Details & Workflow-Status prüfen', 'فحص التفاصيل ومراحل العمل')}
          >
            <Eye className="size-3.5" />
          </button>

          <button
            type="button"
            onClick={onDownload}
            className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition"
            title={doc.file ? t3(portalLang, 'Download Original File', 'Originaldatei herunterladen', 'تنزيل الملف الأصلي') : t3(portalLang, 'Download Record Summary', 'Belegübersicht herunterladen', 'تنزيل ملخص السجل')}
          >
            <Download className="size-3.5" />
          </button>

          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              className="grid size-8 place-items-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 transition"
              title={t3(portalLang, 'Delete Document', 'Dokument löschen', 'حذف المستند')}
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
