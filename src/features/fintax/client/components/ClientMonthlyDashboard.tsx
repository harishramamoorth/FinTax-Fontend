'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Calendar,
  UploadCloud,
  FileText,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ArrowRight,
  Eye,
  Download,
  Filter,
  Search,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  RotateCw,
  FolderOpen,
  Send,
  FileCheck,
  Check,
  X,
  Sparkles,
  Building2,
  ShieldCheck,
  Layers,
  Camera,
  Plus,
  Receipt,
  Users,
  HardDrive,
  Cpu,
  UserCheck,
  Info,
} from 'lucide-react';
import { Badge, Button } from '@/components/ui/primitives';
import type { DemoDocument, DemoCategory } from '../../shared/demoWorkflow';
import type { MonthlyPeriod } from '../../shared/storage/models';
import { usePortalLanguage, localizeMonthName, isRtl } from '../../shared/portalLanguage';
import { t3 } from '../clientPageUtils';
import ClientUploadInterface, { type UploadAreaId, optionToDemoCategory } from './ClientUploadInterface';
import ClientCorrectionModal from './ClientCorrectionModal';
import ClientApprovedCsvSection from './ClientApprovedCsvSection';
import ClientDocumentRegister from './ClientDocumentRegister';

export type ClientMonthStatus =
  | 'Not Uploaded'
  | 'Uploaded'
  | 'Processing'
  | 'Under Staff Review'
  | 'Action Required'
  | 'Re-upload Required'
  | 'Approved'
  | 'CSV Available';

interface MonthCardData {
  id: string;
  name: string;
  year: number;
  monthIndex: number;
  uploadStatus: 'Not Uploaded' | 'Uploaded';
  processingStatus: 'Processing' | 'Under Staff Review' | 'Complete' | 'Idle';
  approvalStatus: 'Approved' | 'Action Required' | 'Pending' | 'Not Started';
  overallStatus: ClientMonthStatus;
  documentCount: number;
  totalSizeMb: number;
  completionPct: number;
  financialDocs: number;
  otherDocs: number;
  hasCorrection: boolean;
  correctionDocName?: string;
  correctionIssue?: string;
}

interface ClientMonthlyDashboardProps {
  documents: DemoDocument[];
  currentClientEmail: string;
  companyName?: string;
  activeTab?: 'months' | 'upload' | 'csv' | 'documents';
  onTabChange?: (tab: 'months' | 'upload' | 'csv' | 'documents') => void;
  onUpdateDocument?: (docId: string, update: Partial<DemoDocument>) => void;
  onAddDocuments?: (newDocs: Partial<DemoDocument>[]) => void;
  onOpenUploadTab?: (monthName: string) => void;
  periods?: MonthlyPeriod[];
  onSubmitPeriod?: (periodId: string) => void;
  activePeriod?: MonthlyPeriod;
}

const CALENDAR_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function financialYearForDate(year: number, month: number): string {
  const startYear = month >= 4 ? year : year - 1;
  return `${startYear}–${startYear + 1}`;
}

function currentFinancialYear(): string {
  const now = new Date();
  return financialYearForDate(now.getFullYear(), now.getMonth() + 1);
}

function monthsForFinancialYear(financialYear: string): MonthCardData[] {
  const startYear = Number(financialYear.match(/^(\d{4})/)?.[1]);
  if (!Number.isFinite(startYear)) return [];

  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(startYear, 3 + index, 1);
    return {
      id: `m-${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`,
      name: `${CALENDAR_MONTHS[date.getMonth()]} ${date.getFullYear()}`,
      year: date.getFullYear(),
      monthIndex: date.getMonth() + 1,
      uploadStatus: 'Not Uploaded',
      processingStatus: 'Idle',
      approvalStatus: 'Not Started',
      overallStatus: 'Not Uploaded',
      documentCount: 0,
      totalSizeMb: 0,
      completionPct: 0,
      financialDocs: 0,
      otherDocs: 0,
      hasCorrection: false,
    };
  });
}

function monthKeyFromLabel(monthName: string): string | null {
  const match = monthName.match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (!match) return null;
  const month = CALENDAR_MONTHS.indexOf(match[1]);
  if (month < 0) return null;
  return `${match[2]}-${String(month + 1).padStart(2, '0')}`;
}

function documentMonthKey(document: DemoDocument): string | null {
  const datePattern = /^(\d{4})-(\d{2})/;
  const keyFrom = (value?: string) => {
    const match = value?.match(datePattern);
    if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) return null;
    return `${match[1]}-${match[2]}`;
  };
  return keyFrom(document.fields.documentDate) ?? keyFrom(document.createdAt);
}

const AREA_CONFIG: Record<UploadAreaId, { title: string; isStorage: boolean; icon: React.ComponentType<{ className?: string }>; options: string[] }> = {
  accounting: {
    title: 'Accounting',
    isStorage: false,
    icon: Receipt,
    options: ['Incoming invoices', 'Bank statements', 'Outgoing invoices', 'Cash receipts', 'Business meal receipts', 'Fuel receipts', 'Other'],
  },
  payroll: {
    title: 'Payroll',
    isStorage: true,
    icon: Users,
    options: ['Payroll documents', 'Sick notes', 'Timesheets', 'New employees', 'Departures', 'Leave / time off', 'Other'],
  },
  formation: {
    title: 'Formation',
    isStorage: true,
    icon: Building2,
    options: ['ID card / Passport', 'Business registration', 'Commercial register extract', 'Articles of association', 'Tax number', 'Bank details (IBAN)', 'Social security documents', 'Other'],
  },
  correspondence: {
    title: 'Correspondence',
    isStorage: true,
    icon: FolderOpen,
    options: ['Letters from authorities', 'Contracts / lease agreements', 'Other documents'],
  },
};



export default function ClientMonthlyDashboard({
  documents: allDocuments,
  currentClientEmail,
  companyName,
  activeTab: activeTabProp,
  onTabChange,
  onUpdateDocument,
  onAddDocuments,
  periods = [],
  onSubmitPeriod,
  activePeriod,
}: ClientMonthlyDashboardProps) {
  const portalLang = usePortalLanguage((state) => state.language) || 'en';
  const [selectedFinancialYear, setSelectedFinancialYear] = useState(() => (
    activePeriod ? financialYearForDate(activePeriod.year, activePeriod.month) : currentFinancialYear()
  ));
  const [internalTab, setInternalTab] = useState<'months' | 'upload' | 'csv' | 'documents'>('months');
  const activeTab = activeTabProp ?? internalTab;
  const setActiveTab = (tab: 'months' | 'upload' | 'csv' | 'documents') => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };

  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    if (activePeriod) return `${CALENDAR_MONTHS[activePeriod.month - 1]} ${activePeriod.year}`;
    const now = new Date();
    return `${CALENDAR_MONTHS[now.getMonth()]} ${now.getFullYear()}`;
  });
  useEffect(() => {
    if (!activePeriod) return;
    setSelectedFinancialYear(financialYearForDate(activePeriod.year, activePeriod.month));
    setSelectedMonth(`${CALENDAR_MONTHS[activePeriod.month - 1]} ${activePeriod.year}`);
  }, [activePeriod]);
  const [docRegisterMonthFilter, setDocRegisterMonthFilter] = useState('all');
  const [correctionModalDoc, setCorrectionModalDoc] = useState<DemoDocument | null>(null);

  // Month completion & submission states
  const [submissionNotice, setSubmissionNotice] = useState<string | null>(null);
  const [monthStatusFilter, setMonthStatusFilter] = useState<'uploaded' | 'all' | 'action' | 'review' | 'approved' | 'not_uploaded'>('uploaded');
  const [specificMonthFilter, setSpecificMonthFilter] = useState<string>('all');
  const [expandedMonthCards, setExpandedMonthCards] = useState<Record<string, boolean>>({});


  // Inline Quick-Upload state
  const [inlineArea, setInlineArea] = useState<UploadAreaId>('accounting');
  const [inlineOption, setInlineOption] = useState<string>('Incoming invoices');
  const [inlineDragOver, setInlineDragOver] = useState(false);
  const [inlineUploading, setInlineUploading] = useState(false);

  // Month Document Filter & Search state
  const [monthDocSearch, setMonthDocSearch] = useState('');
  const [monthDocFilter, setMonthDocFilter] = useState<'all' | 'invoices' | 'bank' | 'storage' | 'action' | 'approved'>('all');

  // Inspection & CSV Modal states
  const [previewDoc, setPreviewDoc] = useState<DemoDocument | null>(null);
  const [previewCsvMonth, setPreviewCsvMonth] = useState<string | null>(null);

  // Hidden file inputs
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const workspaceSectionRef = useRef<HTMLDivElement>(null);

  // Active client company details
  const activeCompanyName = companyName || 'Your company';

  // Documents belonging to this client
  const clientDocuments = useMemo(() => {
    return allDocuments.filter((d) => d.clientId === currentClientEmail || !d.clientId);
  }, [allDocuments, currentClientEmail]);

  // Find any document requiring action / correction
  const actionRequiredDoc = useMemo(() => {
    return clientDocuments.find(
      (d) => d.status === 'action_required' || d.status === 'needs_information' || d.status === 'rejected' || d.status === 'password_required',
    );
  }, [clientDocuments]);
  const actionRequiredMonth = actionRequiredDoc
    ? documentMonthKey(actionRequiredDoc)?.split('-')
    : null;
  const actionRequiredMonthLabel = actionRequiredMonth
    ? `${CALENDAR_MONTHS[Number(actionRequiredMonth[1]) - 1]} ${actionRequiredMonth[0]}`
    : 'Date unavailable';

  const availableFinancialYears = useMemo(() => {
    const years = new Set([currentFinancialYear()]);
    if (activePeriod) years.add(financialYearForDate(activePeriod.year, activePeriod.month));
    clientDocuments.forEach((document) => {
      const key = documentMonthKey(document);
      if (!key) return;
      const [year, month] = key.split('-').map(Number);
      years.add(financialYearForDate(year, month));
    });
    return [...years].sort((left, right) => Number(right.slice(0, 4)) - Number(left.slice(0, 4)));
  }, [activePeriod, clientDocuments]);

  // Helper to extract documents for a specific month
  const getDocumentsForMonth = (monthName: string): DemoDocument[] => {
    const key = monthKeyFromLabel(monthName);
    if (!key) return [];
    return clientDocuments.filter((document) => (
      documentMonthKey(document) === key || (!document.fields.documentDate && document.note?.includes(monthName))
    ));
  };

  // Build each month from the selected year and the client's actual documents.
  const monthCards: MonthCardData[] = useMemo(() => {
    return monthsForFinancialYear(selectedFinancialYear).map((month) => {
      const { name, id, year, monthIndex } = month;
      const matchedDocs = getDocumentsForMonth(name);
      const financialCount = matchedDocs.filter((d) =>
        ['purchase_invoice', 'sales_invoice', 'receipt', 'bank_statement'].includes(d.category)
      ).length;
      const otherCount = matchedDocs.length - financialCount;
      const hasAction = matchedDocs.some(
        (d) => d.status === 'action_required' || d.status === 'needs_information' || d.status === 'rejected' || d.status === 'password_required'
      );
      const isApproved = matchedDocs.length > 0 && matchedDocs.every((document) => document.status === 'approved');
      const isUnderReview = matchedDocs.some((document) => document.status === 'review');
      const isProcessing = matchedDocs.some((document) => document.status === 'processing');
      const completionWeights: Record<DemoDocument['status'], number> = {
        processing: 0.25,
        review: 0.75,
        approved: 1,
        password_required: 0.5,
        action_required: 0.5,
        needs_information: 0.5,
        rejected: 0.5,
      };
      const completionPct = matchedDocs.length
        ? Math.round(matchedDocs.reduce((total, document) => total + completionWeights[document.status], 0) / matchedDocs.length * 100)
        : 0;
      const overallStatus: ClientMonthStatus = hasAction
        ? 'Action Required'
        : isUnderReview
          ? 'Under Staff Review'
          : isProcessing
            ? 'Processing'
            : isApproved
              ? 'Approved'
              : matchedDocs.length
                ? 'Uploaded'
                : 'Not Uploaded';
      const firstActionDocument = matchedDocs.find(
        (document) => document.status === 'action_required' || document.status === 'needs_information' || document.status === 'rejected' || document.status === 'password_required',
      );

      return {
        id,
        name,
        year,
        monthIndex,
        uploadStatus: matchedDocs.length ? 'Uploaded' : 'Not Uploaded',
        processingStatus: matchedDocs.length === 0
          ? 'Idle'
          : isApproved
            ? 'Complete'
            : isUnderReview
              ? 'Under Staff Review'
              : 'Processing',
        approvalStatus: hasAction ? 'Action Required' : isApproved ? 'Approved' : matchedDocs.length ? 'Pending' : 'Not Started',
        overallStatus,
        documentCount: matchedDocs.length,
        totalSizeMb: Number((matchedDocs.reduce((total, document) => total + document.sizeBytes, 0) / (1024 * 1024)).toFixed(1)),
        completionPct,
        financialDocs: financialCount,
        otherDocs: otherCount,
        hasCorrection: Boolean(firstActionDocument),
        correctionDocName: firstActionDocument?.name,
        correctionIssue: firstActionDocument?.clientRequest?.reason || firstActionDocument?.note,
      };
    });
  }, [clientDocuments, selectedFinancialYear]);

  // Current active month data
  const currentActiveMonthData = useMemo(() => {
    return monthCards.find((m) => m.name === selectedMonth) ?? monthCards[0];
  }, [monthCards, selectedMonth]);

  // Documents for current active month
  const currentMonthDocuments = useMemo(() => {
    return getDocumentsForMonth(selectedMonth);
  }, [selectedMonth, clientDocuments]);
  const previewCsvDocuments = useMemo(
    () => previewCsvMonth ? getDocumentsForMonth(previewCsvMonth).filter((document) => document.status === 'approved') : [],
    [previewCsvMonth, clientDocuments],
  );

  // Filtered documents inside the active focused month
  const filteredCurrentMonthDocuments = useMemo(() => {
    return currentMonthDocuments.filter((doc) => {
      // 1. Search query
      const q = monthDocSearch.toLowerCase().trim();
      if (q) {
        const matchesName = doc.name.toLowerCase().includes(q);
        const matchesCounterparty = doc.fields?.counterparty?.toLowerCase().includes(q);
        const matchesRef = doc.fields?.reference?.toLowerCase().includes(q);
        if (!matchesName && !matchesCounterparty && !matchesRef) return false;
      }

      // 2. Category / Status filter
      if (monthDocFilter === 'invoices') {
        return ['purchase_invoice', 'sales_invoice', 'receipt'].includes(doc.category);
      }
      if (monthDocFilter === 'bank') {
        return doc.category === 'bank_statement';
      }
      if (monthDocFilter === 'storage') {
        return ['payroll', 'formation', 'correspondence', 'sick_note', 'timesheet', 'company_formation', 'commercial_register', 'identity_document', 'contract'].includes(doc.category);
      }
      if (monthDocFilter === 'action') {
        return doc.status === 'action_required' || doc.status === 'needs_information' || doc.status === 'rejected' || doc.status === 'password_required';
      }
      if (monthDocFilter === 'approved') {
        return doc.status === 'approved';
      }

      return true;
    });
  }, [currentMonthDocuments, monthDocSearch, monthDocFilter]);

  // Filtered month cards based on status pills & specific month filter
  const filteredMonthCards = useMemo(() => {
    return monthCards.filter((m) => {
      // 1. Specific month filter
      if (specificMonthFilter !== 'all' && m.name !== specificMonthFilter) {
        return false;
      }
      // 2. Status filter
      if (monthStatusFilter === 'uploaded') return m.overallStatus !== 'Not Uploaded';
      if (monthStatusFilter === 'action') return m.overallStatus === 'Action Required' || m.overallStatus === 'Re-upload Required';
      if (monthStatusFilter === 'review') return m.overallStatus === 'Under Staff Review' || m.overallStatus === 'Processing';
      if (monthStatusFilter === 'approved') return m.overallStatus === 'Approved' || m.overallStatus === 'CSV Available';
      if (monthStatusFilter === 'not_uploaded') return m.overallStatus === 'Not Uploaded';
      return true; // 'all'
    });
  }, [monthCards, monthStatusFilter, specificMonthFilter]);

  // Handle document replacement from correction modal
  const handleReplaceDocument = (docId: string, newFile: File, clientNote?: string) => {
    if (onUpdateDocument) {
      const document = clientDocuments.find((item) => item.id === docId);
      onUpdateDocument(docId, {
        name: newFile.name,
        sizeBytes: newFile.size,
        status: 'processing',
        workflowStage: 'validation',
        note: clientNote ? `Client uploaded corrected file: ${clientNote}` : 'Client uploaded a replacement document.',
        reviewHistory: [
          ...(document?.reviewHistory ?? []),
          {
            at: new Date().toISOString(),
            action: 'Document Replaced',
            details: `Uploaded corrected replacement: ${newFile.name}`,
          },
        ],
      });
      setSubmissionNotice(`Replacement uploaded for ${newFile.name}. Its status will update when it is reviewed.`);
    }
  };

  const requestPeriodSubmission = (month: MonthCardData) => {
    const period = periods.find((item) => item.year === month.year && item.month === month.monthIndex);
    if (!period || !onSubmitPeriod) {
      setSubmissionNotice(`Monthly submission is unavailable for ${month.name}.`);
      return;
    }
    if (period.status === 'submitted' || period.status === 'in_review' || period.status === 'completed') {
      setSubmissionNotice(`${month.name} has already been submitted or completed.`);
      return;
    }
    onSubmitPeriod(period.id);
  };

  // INLINE UPLOAD HANDLER: Runs immediately on the page without navigating away
  const handleInlineFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setInlineUploading(true);

    const newDocs: Partial<DemoDocument>[] = Array.from(files).map((file, index) => ({
      id: `DOC-INLINE-${Date.now()}-${index}`,
      name: file.name,
      category: optionToDemoCategory(inlineArea, inlineOption),
      area: inlineArea,
      status: 'processing' as const,
      sample: false,
      confidence: 0,
      createdAt: new Date().toISOString(),
      sizeBytes: file.size,
      file,
      note: `${selectedMonth} · ${inlineOption}`,
      fields: {
        documentDate: '',
        counterparty: '',
        reference: '',
        description: '',
        netAmount: '',
        vatRate: '',
        vatAmount: '',
        grossAmount: '',
        debitAccount: '',
        creditAccount: '',
      },
    }));

    setTimeout(() => {
      if (onAddDocuments) {
        onAddDocuments(newDocs);
      }
      setInlineUploading(false);
      setSubmissionNotice(`${newDocs.length} file(s) added to the ${selectedMonth} document register.`);
    }, 400);
  };

  // Export only approved values present on the actual documents.
  const handleDownloadMonthCsv = (monthName: string) => {
    const documents = getDocumentsForMonth(monthName).filter((document) => document.status === 'approved');
    if (documents.length === 0) {
      setSubmissionNotice(`There are no approved documents to export for ${monthName}.`);
      return;
    }

    const filename = `${activeCompanyName.replace(/[^a-zA-Z0-9_-]+/g, '_')}_${monthKeyFromLabel(monthName)}_documents.csv`;
    const headers = ['Document date', 'Reference', 'Counterparty', 'Description', 'Net amount', 'VAT rate', 'VAT amount', 'Gross amount', 'Currency', 'Debit account', 'Credit account'];
    const csvCell = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const rows = documents.map((document) => [
      document.fields.documentDate,
      document.fields.reference,
      document.fields.counterparty,
      document.fields.description,
      document.fields.netAmount,
      document.fields.vatRate,
      document.fields.vatAmount,
      document.fields.grossAmount,
      document.currency || '',
      document.fields.debitAccount,
      document.fields.creditAccount,
    ].map(csvCell).join(';'));
    const blob = new Blob([[headers.map(csvCell).join(';'), ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setSubmissionNotice(`Downloaded ${documents.length} approved document records for ${monthName}.`);
  };

  // Status Badge Styling Helper
  const renderStatusBadge = (status: ClientMonthStatus) => {
    switch (status) {
      case 'Action Required':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
            <AlertTriangle className="size-3 text-rose-600" />
            {t3(portalLang, 'Action Required', 'Handlung erforderlich', 'مطلوب إجراء')}
          </span>
        );
      case 'Re-upload Required':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200 px-2.5 py-0.5 text-[11px] font-semibold text-orange-700">
            <RotateCw className="size-3 text-orange-600" />
            {t3(portalLang, 'Re-upload Required', 'Erneuter Upload erforderlich', 'إعادة الرفع مطلوبة')}
          </span>
        );
      case 'Under Staff Review':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
            <Clock className="size-3 text-amber-600" />
            {t3(portalLang, 'Under Staff Review', 'In Prüfung', 'قيد المراجعة')}
          </span>
        );
      case 'Processing':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 border border-sky-200 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700">
            <RotateCw className="size-3 text-sky-600 animate-spin" />
            {t3(portalLang, 'Processing', 'In Bearbeitung', 'جارٍ المعالجة')}
          </span>
        );
      case 'CSV Available':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 border border-violet-200 px-2.5 py-0.5 text-[11px] font-semibold text-violet-700">
            <FileSpreadsheet className="size-3 text-violet-600" />
            {t3(portalLang, 'CSV Available', 'CSV verfügbar', 'ملف CSV متاح')}
          </span>
        );
      case 'Approved':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
            <CheckCircle2 className="size-3 text-emerald-600" />
            {t3(portalLang, 'Approved', 'Freigegeben', 'معتمد')}
          </span>
        );
      case 'Uploaded':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
            <FileText className="size-3 text-blue-600" />
            {t3(portalLang, 'Uploaded', 'Hochgeladen', 'تم الرفع')}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-medium text-slate-500">
            {t3(portalLang, 'Not Uploaded', 'Nicht hochgeladen', 'لم يتم الرفع')}
          </span>
        );
    }
  };

  const renderProcessingStatus = (status: 'Processing' | 'Under Staff Review' | 'Complete' | 'Idle') => {
    switch (status) {
      case 'Complete':
        return t3(portalLang, 'Complete', 'Abgeschlossen', 'مكتمل');
      case 'Under Staff Review':
        return t3(portalLang, 'Under Staff Review', 'In Prüfung', 'قيد المراجعة');
      case 'Processing':
        return t3(portalLang, 'Processing', 'In Bearbeitung', 'جارٍ المعالجة');
      case 'Idle':
      default:
        return t3(portalLang, 'Idle', 'Inaktiv', 'خامل');
    }
  };

  // Switch month and scroll smoothly to workspace
  const handleSelectMonth = (monthName: string) => {
    setSelectedMonth(monthName);
    setTimeout(() => {
      workspaceSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 50);
  };

  return (
    <div className="space-y-5">
      {/* 1. Header Filter Bar: Financial Year Selector & View Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-sm">
        {/* Financial Year: Label above, full width on mobile */}
        <div className="w-full sm:w-auto">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            {t3(portalLang, 'Financial Year', 'Geschäftsjahr', 'السنة المالية')}
          </label>
          <div className="relative w-full sm:w-auto">
            <Calendar className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-[#0B7F99]" />
            <select
              value={selectedFinancialYear}
              onChange={(e) => {
                const year = e.target.value;
                setSelectedFinancialYear(year);
                setSelectedMonth(monthsForFinancialYear(year)[0]?.name ?? selectedMonth);
              }}
              aria-label={t3(portalLang, 'Financial Year', 'Geschäftsjahr', 'السنة المالية')}
              className="h-10 w-full sm:w-auto appearance-none rounded-xl border border-slate-200 bg-white pl-9 pr-9 text-xs font-bold text-slate-800 hover:border-slate-300 focus:border-[#0B7F99] focus:outline-none cursor-pointer"
            >
              {availableFinancialYears.map((year) => (
                <option key={year} value={year}>{t3(portalLang, `Financial Year: ${year}`, `Geschäftsjahr: ${year}`, `السنة المالية: ${year}`)}</option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 size-4 text-slate-400" />
          </div>
        </div>

        {/* View Switcher Tabs: 2x2 grid on mobile, inline row on desktop (NO HORIZONTAL SCROLL) */}
        <div className="w-full sm:w-auto p-1 rounded-xl bg-slate-100 border border-slate-200 grid grid-cols-2 gap-1 sm:flex sm:items-center">
          {[
            { id: 'months', label: t3(portalLang, 'Monthly Dashboard', 'Monatsübersicht', 'لوحة التحكم الشهرية'), mobileLabel: t3(portalLang, 'Months', 'Monate', 'الأشهر'), icon: Calendar },
            { id: 'upload', label: t3(portalLang, 'Upload Documents', 'Dokumente hochladen', 'رفع المستندات'), mobileLabel: t3(portalLang, 'Upload', 'Hochladen', 'رفع'), icon: UploadCloud },
            { id: 'csv', label: t3(portalLang, 'Approved CSVs', 'Freigegebene CSVs', 'ملفات CSV المعتمدة'), mobileLabel: t3(portalLang, 'Approved CSVs', 'Freigegebene CSVs', 'ملفات CSV'), icon: FileSpreadsheet },
            { id: 'documents', label: t3(portalLang, 'Document Register', 'Dokumentenregister', 'سجل المستندات'), mobileLabel: t3(portalLang, 'Documents', 'Dokumente', 'المستندات'), icon: FolderOpen },
          ].map(({ id, label, mobileLabel, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (onTabChange) onTabChange(id as any);
                else setActiveTab(id as any);
              }}
              className={`flex items-center justify-center sm:justify-start gap-1.5 rounded-lg px-2 sm:px-3 py-2 sm:py-1.5 text-xs font-semibold transition cursor-pointer ${
                activeTab === id
                  ? 'bg-white text-[#0B7F99] shadow-sm ring-1 ring-slate-200/60 font-bold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
              }`}
            >
              <Icon className="size-3.5 shrink-0" />
              <span className="sm:hidden">{mobileLabel}</span>
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Submission or In-Place Notification Banner */}
      {submissionNotice && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5 text-xs font-semibold text-emerald-900 shadow-sm"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
            <span className="truncate">{submissionNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSubmissionNotice(null)}
            className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100 shrink-0"
          >
            <X className="size-4" />
          </button>
        </motion.div>
      )}

      {/* Action Required Alert Banner */}
      {actionRequiredDoc && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border-2 border-rose-300 bg-rose-50/90 p-3.5 sm:p-4 shadow-sm"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
            <div className="flex items-start gap-3 min-w-0">
              <span className="flex size-10 items-center justify-center rounded-xl bg-rose-100 text-rose-700 ring-2 ring-rose-300 shrink-0 mt-0.5">
                <ShieldAlert className="size-5 sm:size-6" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-rose-800">
                    ACTION REQUIRED — {actionRequiredMonthLabel}
                  </span>
                  <Badge tone="bad">Correction Needed</Badge>
                </div>
                {/* Document filename on separate line */}
                <h4 className="text-sm font-bold text-slate-900 mt-1 break-all">
                  Document: {actionRequiredDoc.name}
                </h4>
                {/* Issue description below filename */}
                <p className="text-xs text-rose-900 font-semibold mt-1">
                  {actionRequiredDoc.clientRequest?.reason || actionRequiredDoc.note || 'This document needs your attention.'}
                </p>
                <p className="text-xs text-rose-700 mt-0.5">
                  Please review the detected discrepancy and upload the corrected document.
                </p>
              </div>
            </div>

            {/* Stack buttons vertically on mobile, full-width */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-rose-200 shrink-0">
              <Button
                variant="outline"
                size="sm"
                className="w-full sm:w-auto justify-center bg-white border-rose-300 text-rose-700 hover:bg-rose-100 rounded-xl font-bold min-h-10 text-xs"
                onClick={() => setCorrectionModalDoc(actionRequiredDoc)}
                icon={<Eye className="size-3.5" />}
              >
                View Issue
              </Button>
              <Button
                variant="primary"
                size="sm"
                className="w-full sm:w-auto justify-center bg-rose-600 text-white hover:bg-rose-700 rounded-xl font-bold min-h-10 text-xs shadow-xs"
                onClick={() => setCorrectionModalDoc(actionRequiredDoc)}
                icon={<UploadCloud className="size-3.5" />}
              >
                Replace Document
              </Button>
            </div>
          </div>
        </motion.div>
      )}

      {/* TAB 1: Monthly Dashboard View (All-in-One Command Center) */}
      {activeTab === 'months' && (
        <div className="space-y-5">
          {/* Section Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <div className="flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                  {t3(portalLang, `Monthly Accounting Overview — FY ${selectedFinancialYear}`, `Monatliche Buchhaltungsübersicht — GJ ${selectedFinancialYear}`, `نظرة عامة على المحاسبة الشهرية — السنة المالية ${selectedFinancialYear}`)}
                </h3>
                <span className="inline-flex sm:hidden items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-[#0B7F99] ring-1 ring-sky-200 shrink-0">
                  <FolderOpen className="size-3 text-[#0B7F99]" />
                  {t3(portalLang, `Active Focus: ${localizeMonthName(selectedMonth, portalLang).split(' ')[0]}`, `Aktiver Fokus: ${localizeMonthName(selectedMonth, portalLang).split(' ')[0]}`, `التركيز الحالي: ${localizeMonthName(selectedMonth, portalLang).split(' ')[0]}`)}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                {t3(portalLang, 'Select any month below to inspect files, upload directly, or submit for staff review without jumping pages.', 'Wählen Sie einen Monat aus, um Dateien einzusehen, direkt hochzuladen oder zur Prüfung einzureichen.', 'اختر أي شهر أدناه لمعاينة الملفات أو الرفع مباشرة أو الإرسال لمراجعة الفريق دون مغادرة الصفحة.')}
              </p>
            </div>
            <div className="hidden sm:flex items-center gap-2 shrink-0">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1 text-xs font-bold text-[#0B7F99] ring-1 ring-sky-200">
                <FolderOpen className="size-3.5 text-[#0B7F99]" />
                {t3(portalLang, `Active Focus: ${localizeMonthName(selectedMonth, portalLang)}`, `Aktiver Fokus: ${localizeMonthName(selectedMonth, portalLang)}`, `التركيز الحالي: ${localizeMonthName(selectedMonth, portalLang)}`)}
              </span>
            </div>
          </div>

          {/* Quick Filter Pills & Specific Month Dropdown (Smooth wrapping on mobile - NO horizontal scroll) */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-0.5">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-0.5 shrink-0">{t3(portalLang, 'FILTER:', 'FILTER:', 'تصفية:')}</span>
              {[
                { id: 'uploaded', label: t3(portalLang, `Uploaded Months (${monthCards.filter((m) => m.overallStatus !== 'Not Uploaded').length})`, `Hochgeladene Monate (${monthCards.filter((m) => m.overallStatus !== 'Not Uploaded').length})`, `الأشهر المرفوعة (${monthCards.filter((m) => m.overallStatus !== 'Not Uploaded').length})`) },
                { id: 'action', label: `${t3(portalLang, 'Action Required', 'Handlung erforderlich', 'مطلوب إجراء')} (${monthCards.filter((m) => m.overallStatus === 'Action Required').length})` },
                { id: 'review', label: `${t3(portalLang, 'Under Review', 'In Prüfung', 'قيد المراجعة')} (${monthCards.filter((m) => m.overallStatus === 'Under Staff Review' || m.overallStatus === 'Processing').length})` },
                { id: 'approved', label: `${t3(portalLang, 'Approved & CSV', 'Freigegeben & CSV', 'معتمد و CSV')} (${monthCards.filter((m) => m.overallStatus === 'Approved' || m.overallStatus === 'CSV Available').length})` },
                { id: 'not_uploaded', label: `${t3(portalLang, 'Missing Uploads', 'Fehlende Uploads', 'مستندات مفقودة')} (${monthCards.filter((m) => m.overallStatus === 'Not Uploaded').length})` },
                { id: 'all', label: t3(portalLang, `All Months (${monthCards.length})`, `Alle Monate (${monthCards.length})`, `جميع الأشهر (${monthCards.length})`) },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setMonthStatusFilter(f.id as any);
                    if (f.id === 'all') setSpecificMonthFilter('all');
                  }}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer active:scale-95 ${
                    monthStatusFilter === f.id
                      ? 'bg-slate-900 text-white shadow-xs font-bold'
                      : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200 shadow-2xs'
                  }`}
                >
                  <span>{f.label}</span>
                </button>
              ))}
            </div>

            {/* Direct Filter by Month Dropdown */}
            <div className="relative w-full sm:w-auto shrink-0">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-[#0B7F99]" />
              <select
                value={specificMonthFilter}
                onChange={(e) => {
                  setSpecificMonthFilter(e.target.value);
                  if (e.target.value !== 'all') {
                    handleSelectMonth(e.target.value);
                  }
                }}
                aria-label={t3(portalLang, 'Filter by month', 'Nach Monat filtern', 'تصفية حسب الشهر')}
                className="h-8 w-full sm:w-auto appearance-none rounded-xl border border-slate-200 bg-white pl-8 pr-8 text-xs font-bold text-slate-800 hover:border-slate-300 focus:border-[#0B7F99] focus:outline-none cursor-pointer"
              >
                <option value="all">{t3(portalLang, `Filter by Month: All (${monthCards.length})`, `Nach Monat filtern: Alle (${monthCards.length})`, `تصفية حسب الشهر: الكل (${monthCards.length})`)}</option>
                {monthCards.map((m) => (
                  <option key={m.id} value={m.name}>
                    {localizeMonthName(m.name, portalLang)}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 size-3.5 text-slate-400" />
            </div>
          </div>

          {/* 12-Month Cards Grid: One card per row on mobile, 4 columns on desktop with items-start to prevent awkward row stretching */}
          <div className="grid items-start gap-3.5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredMonthCards.map((m) => {
              const isSelected = selectedMonth === m.name;
              const isExpanded = Boolean(expandedMonthCards[m.name]);
              const monthDocs = getDocumentsForMonth(m.name);

              return (
                <div
                  key={m.id}
                  onClick={() => handleSelectMonth(m.name)}
                  className={`cursor-pointer flex flex-col rounded-2xl border p-3.5 sm:p-4 shadow-xs transition-all hover:shadow-md ${
                    isSelected
                      ? 'border-[#0B7F99] ring-2 ring-[#0B7F99]/40 bg-sky-50/20 shadow-md'
                      : m.overallStatus === 'Action Required'
                      ? 'border-rose-300 bg-rose-50/20'
                      : m.overallStatus === 'CSV Available'
                      ? 'border-violet-200 bg-white'
                      : m.overallStatus === 'Under Staff Review'
                      ? 'border-amber-200 bg-amber-50/10'
                      : m.overallStatus === 'Not Uploaded'
                      ? 'border-dashed border-slate-300 bg-slate-50/50'
                      : 'border-slate-200/90 bg-white'
                  }`}
                >
                  {/* Month Card Header: Month, Year, and Status Badge */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm font-bold text-slate-900 truncate">{localizeMonthName(m.name, portalLang)}</span>
                        {isSelected && (
                          <span className="size-2 rounded-full bg-[#0B7F99] ring-2 ring-sky-200 shrink-0" title="Selected Month" />
                        )}
                      </div>
                      <div className="shrink-0">{renderStatusBadge(m.overallStatus)}</div>
                    </div>

                    {/* Workflow Progress: Percentage & Responsive Progress Bar */}
                    <div className="mt-2.5 space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-500 font-medium">
                        <span>{t3(portalLang, 'Workflow Progress', 'Workflow-Fortschritt', 'تقدم سير العمل')}</span>
                        <span className="font-bold text-slate-800">{m.completionPct}%</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            m.completionPct === 100
                              ? 'bg-emerald-500'
                              : m.overallStatus === 'Action Required'
                              ? 'bg-rose-500'
                              : m.completionPct >= 80
                              ? 'bg-amber-500'
                              : 'bg-[#0B7F99]'
                          }`}
                          style={{ width: `${m.completionPct}%` }}
                        />
                      </div>
                    </div>

                    {/* Document Information: Documents & Review Status */}
                    <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5 text-xs">
                      <div className="flex justify-between items-center text-slate-600">
                        <span className="text-[11px] text-slate-500">{t3(portalLang, 'Documents:', 'Dokumente:', 'المستندات:')}</span>
                        <span className="font-semibold text-slate-800 text-[11px]">
                          {m.documentCount > 0 ? `${m.documentCount} ${t3(portalLang, 'files', 'Dateien', 'ملفات')} (${m.totalSizeMb} MB)` : t3(portalLang, 'None', 'Keine', 'لا يوجد')}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-slate-600">
                        <span className="text-[11px] text-slate-500">{t3(portalLang, 'Review Status:', 'Prüfstatus:', 'حالة المراجعة:')}</span>
                        <span className="font-semibold text-slate-800 text-[11px]">{renderProcessingStatus(m.processingStatus)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Actions: Direct 1-Click Upload for Not Uploaded months vs Show Files for active months */}
                  <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-2">
                    {m.overallStatus === 'Not Uploaded' ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectMonth(m.name);
                        }}
                        className="w-full flex items-center justify-center gap-1.5 rounded-xl py-2 px-3 text-xs font-bold bg-[#0B7F99] text-white hover:bg-[#096A80] transition shadow-xs active:scale-95 cursor-pointer"
                      >
                        <UploadCloud className="size-3.5" />
                        <span>{t3(portalLang, `Upload Files for ${localizeMonthName(m.name, portalLang).split(' ')[0]}`, `Dateien hochladen für ${localizeMonthName(m.name, portalLang).split(' ')[0]}`, `رفع ملفات لشهر ${localizeMonthName(m.name, portalLang).split(' ')[0]}`)}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedMonthCards((prev) => ({
                            ...prev,
                            [m.name]: !prev[m.name],
                          }));
                          handleSelectMonth(m.name);
                        }}
                        className={`w-full flex items-center justify-center gap-1.5 rounded-xl py-2 px-3 text-xs font-bold transition shadow-xs active:scale-[0.99] cursor-pointer ${
                          isExpanded || isSelected
                            ? 'bg-[#0B7F99] text-white shadow-sm ring-1 ring-[#0B7F99]'
                            : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/80'
                        }`}
                      >
                        <span>{isExpanded ? t3(portalLang, 'Hide Files & Upload', 'Dateien ausblenden', 'إخفاء الملفات') : t3(portalLang, 'Show Files & Upload', 'Dateien anzeigen & hochladen', 'عرض الملفات والرفع')}</span>
                        <ChevronDown className={`size-3.5 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                      </button>
                    )}

                    {/* Collapsible Document Details for this Month */}
                    <AnimatePresence>
                      {isExpanded && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="pt-2 border-t border-slate-100 space-y-2 overflow-hidden"
                        >
                          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                            <span>{t3(portalLang, 'Files', 'Dateien', 'الملفات')} ({monthDocs.length})</span>
                            <span className="text-[#0B7F99] text-[10px] font-semibold">{localizeMonthName(m.name, portalLang).split(' ')[0]}</span>
                          </div>

                          {monthDocs.length === 0 ? (
                            <p className="rounded-xl bg-slate-50 p-2.5 text-center text-xs text-slate-400">
                              {t3(portalLang, 'No files uploaded yet for this month.', 'Noch keine Dateien für diesen Monat hochgeladen.', 'لم يتم رفع أي ملفات لهذا الشهر بعد.')}
                            </p>
                          ) : (
                            <div className="space-y-1.5 max-h-36 overflow-y-auto overscroll-contain pr-0.5">
                              {monthDocs.map((doc) => (
                                <div
                                  key={doc.id}
                                  className="flex items-center justify-between gap-1.5 rounded-lg bg-slate-50 p-1.5 text-[11px] border border-slate-100"
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <FileText className="size-3 text-slate-400 shrink-0" />
                                    <span className="truncate font-medium text-slate-800">{doc.name}</span>
                                  </div>
                                  <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                                    doc.status === 'approved'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : doc.status === 'action_required'
                                      ? 'bg-rose-100 text-rose-800'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}>
                                    {doc.status === 'approved' ? t3(portalLang, 'Approved', 'Freigegeben', 'معتمد') : doc.status === 'action_required' ? t3(portalLang, 'Action', 'Aktion', 'إجراء') : t3(portalLang, 'Review', 'Prüfung', 'مراجعة')}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectMonth(m.name);
                            }}
                            className="w-full flex items-center justify-center gap-1 rounded-xl bg-slate-900 text-white py-1.5 text-xs font-bold hover:bg-slate-800 transition"
                          >
                            <UploadCloud className="size-3.5" />
                            <span>{t3(portalLang, 'Open In-Place Month Intake', 'Direkteingang öffnen', 'فتح نافذة الإدخال للشهر')}</span>
                          </button>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              );
            })}
          </div>

          {/* DEDICATED INLINE MONTH WORKSPACE: "UNDER THE MONTHLY" */}
          <div
            ref={workspaceSectionRef}
            className="rounded-3xl border-2 border-[#0B7F99] bg-white p-4 sm:p-6 shadow-xl space-y-6"
          >
            {/* Header: Focused Month Overview */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <span className="flex size-10 sm:size-11 items-center justify-center rounded-2xl bg-[#0B7F99] text-white font-bold shadow-md shrink-0">
                  <Calendar className="size-5" />
                </span>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base sm:text-lg font-black text-slate-900">
                      {localizeMonthName(selectedMonth, portalLang)} — {t3(portalLang, 'Documents & Intake', 'Dokumente & Eingang', 'المستندات والإدخال')}
                    </h3>
                    {renderStatusBadge(currentActiveMonthData.overallStatus)}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {activeCompanyName} · {currentMonthDocuments.length} {t3(portalLang, 'files in this month’s document register', 'Dateien im Dokumentenregister dieses Monats', 'ملفات في سجل مستندات هذا الشهر')}
                  </p>
                </div>
              </div>

              {/* Month Primary Actions: Responsive Full-Width on Mobile */}
              <div className="flex items-center gap-2 w-full sm:w-auto">
                {currentActiveMonthData.overallStatus === 'Approved' || currentActiveMonthData.overallStatus === 'CSV Available' ? (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-xl border-emerald-300 text-emerald-800 bg-emerald-50 hover:bg-emerald-100 font-bold justify-center"
                      onClick={() => setPreviewCsvMonth(selectedMonth)}
                      icon={<Eye className="size-3.5" />}
                    >
                      {t3(portalLang, 'View Approved Documents', 'Freigegebene Dokumente anzeigen', 'عرض المستندات المعتمدة')}
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold shadow-sm justify-center"
                      onClick={() => handleDownloadMonthCsv(selectedMonth)}
                      icon={<Download className="size-3.5" />}
                    >
                      {t3(portalLang, 'Download Document CSV', 'Dokumenten-CSV herunterladen', 'تنزيل ملف CSV للمستندات')}
                    </Button>
                  </div>
                ) : currentActiveMonthData.overallStatus === 'Under Staff Review' ? (
                  <div className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 border border-amber-200 w-full sm:w-auto text-center">
                    <Clock className="size-3.5 text-amber-600 shrink-0" />
                    <span>{t3(portalLang, 'Documents are under review', 'Dokumente werden geprüft', 'المستندات قيد المراجعة')}</span>
                  </div>
                ) : currentActiveMonthData.overallStatus === 'Action Required' ? (
                  <Button
                    variant="primary"
                    size="sm"
                    className="w-full sm:w-auto justify-center bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold shadow-sm"
                    onClick={() => setCorrectionModalDoc(actionRequiredDoc ?? null)}
                    icon={<AlertTriangle className="size-3.5" />}
                  >
                    {t3(portalLang, 'Resolve Issue', 'Problem beheben', 'حل المشكلة')}
                  </Button>
                ) : currentMonthDocuments.length > 0 ? (
                  <Button
                    variant="primary"
                    size="sm"
                    className="w-full sm:w-auto justify-center bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold shadow-sm h-10 text-xs sm:text-sm"
                    onClick={() => requestPeriodSubmission(currentActiveMonthData)}
                    icon={<Send className="size-4" />}
                  >
                    {t3(portalLang, 'Continue to submission checklist', 'Weiter zur Einreichungs-Checkliste', 'المتابعة إلى قائمة التحقق للإرسال')}
                  </Button>
                ) : null}
              </div>
            </div>

            {/* PART 1: INLINE QUICK UPLOAD (Drop or Browse directly for this month) */}
            <div className="rounded-2xl border border-sky-200/90 bg-gradient-to-br from-sky-50/40 via-white to-slate-50/60 p-3.5 sm:p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-100 pb-3">
                <div className="flex items-center gap-2">
                  <span className="flex size-7 items-center justify-center rounded-lg bg-[#0B7F99] text-white">
                    <UploadCloud className="size-4" />
                  </span>
                  <div>
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-900">
                      {t3(portalLang, `Upload Files Directly to ${localizeMonthName(selectedMonth, portalLang)}`, `Dateien direkt für ${localizeMonthName(selectedMonth, portalLang)} hochladen`, `رفع الملفات مباشرة لشهر ${localizeMonthName(selectedMonth, portalLang)}`)}
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      {t3(portalLang, `Uploaded files are immediately saved to ${localizeMonthName(selectedMonth, portalLang)} and displayed below`, `Hochgeladene Dateien werden sofort für ${localizeMonthName(selectedMonth, portalLang)} gespeichert und unten angezeigt`, `تُحفظ الملفات المرفوعة فورًا لشهر ${localizeMonthName(selectedMonth, portalLang)} وتظهر أدناه`)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Area Selector Pills — 2x2 Grid on Mobile */}
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5">
                {(['accounting', 'payroll', 'formation', 'correspondence'] as UploadAreaId[]).map((areaId) => {
                  const cfg = AREA_CONFIG[areaId];
                  const Icon = cfg.icon;
                  const isSelected = inlineArea === areaId;
                  const localizedTitle = areaId === 'accounting'
                    ? t3(portalLang, 'Accounting', 'Buchhaltung', 'المحاسبة')
                    : areaId === 'payroll'
                    ? t3(portalLang, 'Payroll', 'Lohnbuchhaltung', 'كشوف الرواتب')
                    : areaId === 'formation'
                    ? t3(portalLang, 'Formation', 'Gründungsunterlagen', 'تأسيس الشركة')
                    : t3(portalLang, 'Correspondence', 'Korrespondenz', 'المراسلات');
                  return (
                    <button
                      key={areaId}
                      type="button"
                      onClick={() => {
                        setInlineArea(areaId);
                        setInlineOption(cfg.options[0]);
                      }}
                      className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                        isSelected
                          ? 'bg-[#0B7F99] text-white shadow-sm ring-2 ring-[#0B7F99]/40'
                          : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                      }`}
                    >
                      <Icon className="size-3.5" />
                      <span>{localizedTitle}</span>
                    </button>
                  );
                })}
              </div>

              {/* Document Sub-Type Selector */}
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t3(portalLang, 'Document Type:', 'Dokumenttyp:', 'نوع المستند:')}</label>
                <div className="flex flex-wrap gap-1">
                  {AREA_CONFIG[inlineArea].options.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setInlineOption(opt)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                        inlineOption === opt
                          ? 'bg-sky-100 text-[#0B7F99] font-bold ring-1 ring-[#0B7F99]'
                          : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Drag & Drop Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setInlineDragOver(true);
                }}
                onDragLeave={() => setInlineDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setInlineDragOver(false);
                  handleInlineFiles(e.dataTransfer.files);
                }}
                className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition-all ${
                  inlineDragOver
                    ? 'border-[#0B7F99] bg-sky-100/60 scale-[0.99]'
                    : 'border-sky-300 bg-white hover:border-[#0B7F99] hover:bg-sky-50/20'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.png,.jpg,.jpeg,.csv,.xlsx,.docx"
                  onChange={(e) => handleInlineFiles(e.target.files)}
                  className="hidden"
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => handleInlineFiles(e.target.files)}
                  className="hidden"
                />

                <span className="flex size-12 items-center justify-center rounded-2xl bg-sky-100 text-[#0B7F99] ring-4 ring-sky-50 mb-2">
                  <UploadCloud className="size-6" />
                </span>

                <p className="text-sm font-bold text-slate-900">
                  {inlineUploading ? t3(portalLang, 'Uploading & Processing Document...', 'Dokument wird hochgeladen & verarbeitet...', 'جارٍ رفع المستند ومعالجته...') : t3(portalLang, `Drop files here for ${localizeMonthName(selectedMonth, portalLang)}`, `Dateien hier für ${localizeMonthName(selectedMonth, portalLang)} ablegen`, `أفلت الملفات هنا لشهر ${localizeMonthName(selectedMonth, portalLang)}`)}
                </p>
                <p className="text-xs text-slate-500 max-w-sm mt-0.5">
                  {t3(portalLang, 'Assigned as', 'Zugewiesen als', 'مخصص كـ')} <span className="font-semibold text-[#0B7F99]">{inlineOption}</span>
                </p>

                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={inlineUploading}
                    className="bg-[#0B7F99] hover:bg-[#096A80] text-white rounded-xl font-bold shadow-sm"
                    icon={<Plus className="size-3.5" />}
                  >
                    {t3(portalLang, 'Browse Files', 'Dateien auswählen', 'استعراض الملفات')}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => cameraInputRef.current?.click()}
                    disabled={inlineUploading}
                    className="rounded-xl border-slate-300 text-slate-700 hover:bg-slate-50 font-bold sm:hidden"
                    icon={<Camera className="size-3.5 text-[#0B7F99]" />}
                  >
                    {t3(portalLang, 'Scan with Camera', 'Mit Kamera scannen', 'مسح بالكاميرا')}
                  </Button>
                </div>
              </div>
            </div>

            {/* PART 2: LIVE UPLOADED DOCUMENTS UNDER THIS MONTH */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    {t3(portalLang, `Uploaded Documents under ${localizeMonthName(selectedMonth, portalLang)}`, `Hochgeladene Dokumente unter ${localizeMonthName(selectedMonth, portalLang)}`, `المستندات المرفوعة لشهر ${localizeMonthName(selectedMonth, portalLang)}`)}
                  </h4>
                  <p className="text-xs text-slate-500">
                    {t3(portalLang, `All receipts, invoices, and bank statements assigned to ${localizeMonthName(selectedMonth, portalLang)}`, `Alle Belege, Rechnungen und Kontoauszüge für ${localizeMonthName(selectedMonth, portalLang)}`, `جميع الإيصالات والفواتير وكشوف الحساب المخصصة لشهر ${localizeMonthName(selectedMonth, portalLang)}`)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone="ok">{filteredCurrentMonthDocuments.length} {t3(portalLang, 'of', 'von', 'من')} {currentMonthDocuments.length} {t3(portalLang, 'Documents', 'Dokumente', 'مستندات')}</Badge>
                </div>
              </div>

              {/* Month-Specific Quick Filter Bar */}
              {currentMonthDocuments.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs">
                  <div className="relative min-w-[180px] flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={monthDocSearch}
                      onChange={(e) => setMonthDocSearch(e.target.value)}
                      placeholder={t3(portalLang, `Search ${localizeMonthName(selectedMonth, portalLang)} files...`, `${localizeMonthName(selectedMonth, portalLang)} Dateien durchsuchen...`, `بحث في ملفات ${localizeMonthName(selectedMonth, portalLang)}...`)}
                      className="h-8 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B7F99] focus:outline-none"
                    />
                    {monthDocSearch && (
                      <button
                        type="button"
                        onClick={() => setMonthDocSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        <X className="size-3" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {[
                      { id: 'all', label: `${t3(portalLang, 'All', 'Alle', 'الكل')} (${currentMonthDocuments.length})` },
                      { id: 'invoices', label: t3(portalLang, 'Invoices', 'Rechnungen', 'الفواتير') },
                      { id: 'bank', label: t3(portalLang, 'Bank', 'Bank', 'البنك') },
                      { id: 'storage', label: t3(portalLang, 'Vault', 'Archiv', 'الخزينة') },
                      { id: 'action', label: t3(portalLang, 'Attention', 'Achtung', 'تنبيه') },
                      { id: 'approved', label: t3(portalLang, 'Approved', 'Freigegeben', 'معتمد') },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setMonthDocFilter(f.id as any)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition ${
                          monthDocFilter === f.id
                            ? 'bg-[#0B7F99] text-white shadow-xs font-bold'
                            : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}

                    {(monthDocSearch || monthDocFilter !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setMonthDocSearch('');
                          setMonthDocFilter('all');
                        }}
                        className="text-xs font-bold text-rose-600 hover:text-rose-800 ml-1 whitespace-nowrap"
                      >
                        {t3(portalLang, 'Reset', 'Zurücksetzen', 'إعادة ضبط')}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {currentMonthDocuments.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center">
                  <FileText className="mx-auto size-8 text-slate-300 mb-2" />
                  <p className="text-xs font-bold text-slate-600">{t3(portalLang, `No documents uploaded for ${localizeMonthName(selectedMonth, portalLang)} yet`, `Noch keine Dokumente für ${localizeMonthName(selectedMonth, portalLang)} hochgeladen`, `لم يتم رفع أي مستندات لشهر ${localizeMonthName(selectedMonth, portalLang)} بعد`)}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {t3(portalLang, 'Use the upload box above to add receipts or bank statements directly to this month.', 'Nutzen Sie das Upload-Feld oben, um Belege oder Kontoauszüge direkt hinzuzufügen.', 'استخدم مربع الرفع أعلاه لإضافة الإيصالات أو كشوف الحساب مباشرة لهذا الشهر.')}
                  </p>
                </div>
              ) : filteredCurrentMonthDocuments.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-2">
                  <p className="text-xs font-bold text-slate-700">{t3(portalLang, 'No documents match the active filter', 'Keine Dokumente entsprechen dem aktiven Filter', 'لا توجد مستندات تطابق عامل التصفية الحالي')}</p>
                  <p className="text-[11px] text-slate-500">{t3(portalLang, 'Try changing your search term or filter category.', 'Ändern Sie Ihren Suchbegriff oder die Filterkategorie.', 'جرّب تغيير عبارة البحث أو فئة التصفية.')}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setMonthDocSearch('');
                      setMonthDocFilter('all');
                    }}
                    className="text-xs font-bold text-[#0B7F99] hover:underline"
                  >
                    {t3(portalLang, 'Reset filters', 'Filter zurücksetzen', 'إعادة تعيين الفلاتر')}
                  </button>
                </div>
              ) : (
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm divide-y divide-slate-100">
                  {filteredCurrentMonthDocuments.map((doc) => {
                    const isInvoice = ['purchase_invoice', 'sales_invoice', 'receipt'].includes(doc.category);
                    const isBank = doc.category === 'bank_statement';
                    const hasAction = doc.status === 'action_required' || doc.status === 'needs_information';

                    return (
                      <div
                        key={doc.id}
                        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 sm:p-4 hover:bg-slate-50/70 transition-colors ${
                          hasAction ? 'bg-rose-50/30' : ''
                        }`}
                      >
                        {/* File Details */}
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${
                              hasAction
                                ? 'bg-rose-100 text-rose-700 ring-2 ring-rose-300'
                                : isInvoice
                                ? 'bg-sky-50 text-[#0B7F99] ring-1 ring-sky-200'
                                : isBank
                                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {hasAction ? <AlertTriangle className="size-4" /> : isInvoice ? <Receipt className="size-4" /> : isBank ? <Building2 className="size-4" /> : <FileText className="size-4" />}
                          </span>

                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <h5 className="text-xs sm:text-sm font-bold text-slate-900 truncate max-w-[200px] sm:max-w-md">
                                {doc.name}
                              </h5>
                              {doc.fields.reference && (
                                <span className="hidden sm:inline-block font-mono text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                                  #{doc.fields.reference}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                              <span>{doc.fields.counterparty || doc.category.replace(/_/g, ' ')}</span>
                              <span>·</span>
                              <span>{(doc.sizeBytes / 1024).toFixed(1)} KB</span>
                              <span>·</span>
                              <span>{new Date(doc.createdAt).toLocaleDateString('en-US', { timeZone: 'UTC' })}</span>
                              {doc.fields.grossAmount && doc.fields.grossAmount !== '0.00' && (
                                <>
                                  <span>·</span>
                                  <span className="font-bold text-slate-800">€{doc.fields.grossAmount}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Status & Action Buttons */}
                        <div className="flex items-center justify-between sm:justify-end gap-1.5 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0 w-full sm:w-auto">
                          {hasAction ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-800 ring-1 ring-rose-300 animate-pulse">
                              <AlertTriangle className="size-3 text-rose-600" />
                              Action Required
                            </span>
                          ) : doc.status === 'approved' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                              <CheckCircle2 className="size-3" /> Approved
                            </span>
                          ) : doc.status === 'processing' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-700 ring-1 ring-sky-200">
                              <RotateCw className="size-3 animate-spin" /> Processing
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 ring-1 ring-amber-200">
                              <Clock className="size-3" /> Under Review
                            </span>
                          )}

                          <Button
                            variant="outline"
                            size="sm"
                            className="rounded-lg h-8 px-2 text-xs text-slate-700"
                            onClick={() => setPreviewDoc(doc)}
                            icon={<Eye className="size-3.5" />}
                          >
                            Inspect
                          </Button>

                          {hasAction && (
                            <Button
                              variant="primary"
                              size="sm"
                              className="rounded-lg h-8 px-2.5 text-xs bg-rose-600 hover:bg-rose-700 text-white font-bold"
                              onClick={() => setCorrectionModalDoc(doc)}
                              icon={<UploadCloud className="size-3" />}
                            >
                              Replace
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Standalone Full Upload Interface */}
      {activeTab === 'upload' && (
        <ClientUploadInterface
          companyName={activeCompanyName}
          selectedMonth={selectedMonth}
          selectedYear={selectedFinancialYear}
          onUploadSuccess={(newDocs) => {
            onAddDocuments?.(newDocs);
            setSubmissionNotice(
              `✓ Uploaded ${newDocs.length} new files for ${selectedMonth}. Stored and organized monthly-wise.`
            );
          }}
          onGoToDashboard={() => setActiveTab('months')}
          onGoToRegister={(month) => {
            setDocRegisterMonthFilter(month || selectedMonth);
            setActiveTab('documents');
          }}
        />
      )}

      {/* TAB 3: Standalone Full Approved CSV Section */}
      {activeTab === 'csv' && (
        <ClientApprovedCsvSection
          selectedCompany={activeCompanyName}
          selectedYear={selectedFinancialYear}
          onBack={() => {
            if (onTabChange) onTabChange('months');
            else setActiveTab('months');
          }}
        />
      )}

      {/* TAB 4: Standalone Full Client Document Register */}
      {activeTab === 'documents' && (
        <ClientDocumentRegister
          documents={clientDocuments}
          companyName={activeCompanyName}
          initialMonthFilter={docRegisterMonthFilter}
          onReplaceDocument={(doc) => setCorrectionModalDoc(doc)}
          onOpenUploadTab={(month) => {
            if (month) setSelectedMonth(month);
            setActiveTab('upload');
          }}
        />
      )}

      {/* CSV Rows Preview Modal for Approved Months */}
      <AnimatePresence>
        {previewCsvMonth && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4 max-h-[85vh] overflow-hidden flex flex-col"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-violet-100 text-violet-800">
                    <FileSpreadsheet className="size-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Approved documents — {previewCsvMonth}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Preview of values saved on approved documents
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewCsvMonth(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="flex-1 overflow-auto">
                <table className="w-full text-left font-mono text-[11px]">
                  <thead className="border-b border-slate-200 bg-slate-100 text-[10px] uppercase text-slate-600">
                    <tr>
                      <th className="p-2">Document date</th>
                      <th className="p-2">Reference</th>
                      <th className="p-2">Counterparty</th>
                      <th className="p-2">Gross amount</th>
                      <th className="p-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewCsvDocuments.map((document) => (
                      <tr key={document.id} className="hover:bg-slate-50">
                        <td className="p-2 text-slate-700">{document.fields.documentDate || '—'}</td>
                        <td className="p-2 font-bold text-slate-900">{document.fields.reference || '—'}</td>
                        <td className="p-2 text-slate-600">{document.fields.counterparty || document.name}</td>
                        <td className="p-2 text-right font-bold text-slate-900">{document.fields.grossAmount || '—'}</td>
                        <td className="p-2 text-emerald-700">Approved</td>
                      </tr>
                    ))}
                    {previewCsvDocuments.length === 0 && (
                      <tr>
                        <td colSpan={5} className="p-4 text-center text-slate-500">No approved documents are available for this month.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                <span className="text-[11px] text-slate-500">
                  Export includes saved document values only; it is not an accounting-system import file.
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPreviewCsvMonth(null)}
                    className="rounded-xl text-xs"
                  >
                    Close
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold"
                    onClick={() => {
                      handleDownloadMonthCsv(previewCsvMonth);
                      setPreviewCsvMonth(null);
                    }}
                    icon={<Download className="size-3.5" />}
                  >
                    Download document CSV
                  </Button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Inspect Document Modal */}
      <AnimatePresence>
        {previewDoc && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-sky-100 text-[#0B7F99]">
                    <FileText className="size-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{previewDoc.name}</h3>
                    <p className="text-[11px] text-slate-500">
                      {previewDoc.category.replace(/_/g, ' ')} · {(previewDoc.sizeBytes / 1024).toFixed(1)} KB
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                >
                  <X className="size-4" />
                </button>
              </div>

              {/* Document Details Grid */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Counterparty</span>
                  <p className="font-semibold text-slate-800 truncate">{previewDoc.fields.counterparty || 'Not specified'}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Document Date</span>
                  <p className="font-semibold text-slate-800">{previewDoc.fields.documentDate || 'N/A'}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Reference #</span>
                  <p className="font-semibold text-slate-800 font-mono">{previewDoc.fields.reference || 'None'}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Gross Amount</span>
                  <p className="font-bold text-slate-900">{previewDoc.fields.grossAmount ? `€${previewDoc.fields.grossAmount}` : 'N/A'}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">VAT Rate & Amount</span>
                  <p className="font-semibold text-slate-800">
                    {previewDoc.fields.vatRate ? `${previewDoc.fields.vatRate}% (€${previewDoc.fields.vatAmount || '0.00'})` : 'N/A'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">SKR03 Booking</span>
                  <p className="font-mono font-semibold text-indigo-700">
                    {previewDoc.fields.debitAccount ? `S: ${previewDoc.fields.debitAccount} / H: ${previewDoc.fields.creditAccount}` : 'N/A'}
                  </p>
                </div>
              </div>

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewDoc(null)}
                  className="rounded-xl text-xs"
                >
                  Close
                </Button>
                {previewDoc.status === 'action_required' && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      const d = previewDoc;
                      setPreviewDoc(null);
                      setCorrectionModalDoc(d);
                    }}
                    className="rounded-xl text-xs bg-rose-600 hover:bg-rose-700 text-white font-bold"
                  >
                    Replace Document
                  </Button>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Correction Modal Popup */}
      <ClientCorrectionModal
        document={correctionModalDoc}
        isOpen={Boolean(correctionModalDoc)}
        onClose={() => setCorrectionModalDoc(null)}
        onReplaceDocument={handleReplaceDocument}
      />
    </div>
  );
}
