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
  Lock,
  Trash2,
} from 'lucide-react';
import { Badge, Button } from '@/components/ui/primitives';
import type { DemoDocument, DemoCategory } from '../../shared/demoWorkflow';
import type { MonthlyPeriod } from '../../shared/storage/models';
import { fetchClientMoneySummary, type ClientMoneySummary } from '@/services/moneyTracking';
import { usePortalLanguage, localizeMonthName, isRtl } from '../../shared/portalLanguage';
import { t3 } from '../clientPageUtils';
import ClientUploadInterface, { type UploadAreaId, optionToDemoCategory } from './ClientUploadInterface';
import ClientCorrectionModal from './ClientCorrectionModal';
import ClientDocumentRegister from './ClientDocumentRegister';
import safeStorage from '@/lib/safeStorage';
import { useDemoDocumentsStore } from '@/stores/demoDocumentsStore';
import { checkClientDeletionWindow, deleteAccountingDriveFile, uploadAccountingDriveFile } from '@/services/driveFiles';
import { readDemoSession } from '@/features/fintax/shared/demoAuth';
import { parseWarningIssues } from '@/services/paddleOcr';

export type ClientMonthStatus =
  | 'Not Uploaded'
  | 'Uploaded'
  | 'Processing'
  | 'Under Staff Review'
  | 'Action Required'
  | 'Re-upload Required'
  | 'Approved';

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
  activeTab?: 'months' | 'upload' | 'documents';
  onTabChange?: (tab: 'months' | 'upload' | 'documents') => void;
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

const SHORT_MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SHORT_MONTHS_DE = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const SHORT_MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

function formatMonthShort(monthIndex: number, lang: string): string {
  const idx = Math.max(0, Math.min(11, monthIndex));
  if (lang === 'de') return SHORT_MONTHS_DE[idx] || SHORT_MONTHS_EN[idx];
  if (lang === 'ar') return SHORT_MONTHS_AR[idx] || SHORT_MONTHS_EN[idx];
  return SHORT_MONTHS_EN[idx];
}

function financialYearForDate(year: number, _month?: number): string {
  return String(year);
}

function currentFinancialYear(): string {
  return String(new Date().getFullYear());
}

function monthsForFinancialYear(financialYear: string): MonthCardData[] {
  const year = Number(financialYear.match(/^(\d{4})/)?.[1]) || new Date().getFullYear();

  return Array.from({ length: 12 }, (_, index) => {
    return {
      id: `m-${year}-${String(index + 1).padStart(2, '0')}`,
      name: `${CALENDAR_MONTHS[index]} ${year}`,
      year: year,
      monthIndex: index + 1,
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
    options: ['Bank statements', 'Cash Statement'],
  },
  payroll: {
    title: 'Payroll',
    isStorage: true,
    icon: Users,
    options: [
      'Payslips',
      'Payroll Reports',
      'Salary Certificates',
      'Overtime Records',
      'Allowances & Deductions',
      'WPS / SIF Files',
      'Final Settlement',
      'Others',
    ],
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
  const [internalTab, setInternalTab] = useState<'months' | 'upload' | 'documents'>('months');
  const activeTab = activeTabProp ?? internalTab;
  const setActiveTab = (tab: 'months' | 'upload' | 'documents') => {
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
  const deleteDocument = useDemoDocumentsStore((state) => state.deleteDocument);

  const handleDeleteMonthlyDoc = async (doc: DemoDocument) => {
    // 4-hour client deletion window rule
    const windowStatus = checkClientDeletionWindow(doc.createdAt);
    if (!windowStatus.canDelete) {
      alert(
        t3(
          portalLang,
          'Deletion window expired: Clients may only delete documents within 30 minutes of upload. Please contact your accountant or administrator to delete this document.',
          'Löschfrist abgelaufen: Mandanten können Dateien nur innerhalb von 30 Minuten nach Upload löschen. Bitte kontaktieren Sie Ihren Berater.',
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

  // Month completion & submission states
  const [submissionNotice, setSubmissionNotice] = useState<string | null>(null);
  const [monthStatusFilter, setMonthStatusFilter] = useState<'uploaded' | 'all' | 'action' | 'review' | 'approved' | 'not_uploaded'>('uploaded');
  const [specificMonthFilter, setSpecificMonthFilter] = useState<string>('all');
  const [expandedMonthCards, setExpandedMonthCards] = useState<Record<string, boolean>>({});
  const [dashboardLayoutMode, setDashboardLayoutMode] = useState<'focused' | 'grid'>('focused');
  const [showUploadDropzone, setShowUploadDropzone] = useState(false);
  const [yearDropdownOpen, setYearDropdownOpen] = useState(false);
  const yearDropdownRef = useRef<HTMLDivElement>(null);

  // Close year dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (yearDropdownRef.current && !yearDropdownRef.current.contains(event.target as Node)) {
        setYearDropdownOpen(false);
      }
    }
    if (yearDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [yearDropdownOpen]);


  // Inline Quick-Upload state
  const [inlineArea, setInlineArea] = useState<UploadAreaId>('accounting');
  const [inlineOption, setInlineOption] = useState<string>('Bank statements');
  const [inlineDragOver, setInlineDragOver] = useState(false);
  const [inlineUploading, setInlineUploading] = useState(false);

  // Month Document Filter & Search state
  const [monthDocSearch, setMonthDocSearch] = useState('');
  const [monthDocFilter, setMonthDocFilter] = useState<'all' | 'invoices' | 'bank' | 'storage' | 'action' | 'approved'>('all');

  // Inspection Modal state
  const [previewDoc, setPreviewDoc] = useState<DemoDocument | null>(null);

  // Hidden file inputs
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const workspaceSectionRef = useRef<HTMLDivElement>(null);
  const monthStripRef = useRef<HTMLDivElement>(null);

  // Smoothly center the active month in the horizontal strip
  useEffect(() => {
    const selectedIndex = CALENDAR_MONTHS.findIndex((name) => selectedMonth.startsWith(name));
    if (selectedIndex >= 0 && monthStripRef.current) {
      const activeEl = monthStripRef.current.querySelector<HTMLElement>(`[data-month-index="${selectedIndex + 1}"]`);
      if (activeEl) {
        activeEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    }
  }, [selectedMonth]);

  // Active client company details
  const activeCompanyName = companyName || 'Your company';

  // Documents belonging to this client
  const clientDocuments = useMemo(() => {
    const seen = new Map<string, DemoDocument>();
    const normEmail = (currentClientEmail || '').toLowerCase().trim();
    for (const doc of (allDocuments || [])) {
      if (normEmail) {
        const docOwner = (doc.clientId || '').toLowerCase().trim();
        if (docOwner && docOwner !== normEmail && !normEmail.includes(docOwner) && !docOwner.includes(normEmail)) {
          continue;
        }
      }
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
      if (monthStatusFilter === 'approved') return m.overallStatus === 'Approved';
      if (monthStatusFilter === 'not_uploaded') return m.overallStatus === 'Not Uploaded';
      return true; // 'all'
    });
  }, [monthCards, monthStatusFilter, specificMonthFilter]);

  // Handle document replacement from correction modal
  const handleReplaceDocument = async (docId: string, newFile: File, clientNote?: string) => {
    const document = clientDocuments.find((item) => item.id === docId);
    const session = readDemoSession();
    const folder = session?.clientFolder || currentClientEmail || 'default';
    const category = document?.category === 'company_formation' ? 'Formation' : document?.category === 'payroll' ? 'Payroll' : document?.category === 'correspondence' ? 'Correspondence' : 'Accounting';

    if (onUpdateDocument) {
      onUpdateDocument(docId, {
        name: newFile.name,
        sizeBytes: newFile.size,
        status: 'processing',
        workflowStage: 'validation',
        validationWarnings: [],
        clientRequest: undefined,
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
      setSubmissionNotice(`✅ Replacement uploaded for ${newFile.name}. Sent for verification.`);
      setCorrectionModalDoc(null);
    }

    // Upload to Drive / backend storage asynchronously and remove old file
    try {
      const periodMatch = document?.periodId?.match(/(\d{4})-(\d{2})/);
      await uploadAccountingDriveFile(
        newFile,
        folder,
        category,
        document?.documentType,
        {
          year: periodMatch ? Number(periodMatch[1]) : (currentActiveMonthData?.year ?? activePeriod?.year),
          month: periodMatch ? Number(periodMatch[2]) : (currentActiveMonthData?.monthIndex ?? activePeriod?.month),
        },
      );
      if (docId && !docId.startsWith('doc_new_') && !docId.startsWith('doc_default_')) {
        await deleteAccountingDriveFile(docId, 'client').catch(() => {});
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fintax-drive-files-changed', {
          detail: { clientFolder: folder, action: 'upload' }
        }));
      }
    } catch (err) {
      console.warn('Drive upload error on replacement:', err);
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

    const targetKey = monthKeyFromLabel(selectedMonth) || new Date().toISOString().slice(0, 7);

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
        documentDate: `${targetKey}-15`,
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
      setShowUploadDropzone(false);
      setSubmissionNotice(`${newDocs.length} file(s) added to the ${selectedMonth} document register.`);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }, 400);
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

  const [clientMoneySummary, setClientMoneySummary] = useState<ClientMoneySummary | null>(null);

  useEffect(() => {
    const sess = readDemoSession();
    const folder = sess?.clientFolder || '07_002_haris';
    fetchClientMoneySummary(folder).then(setClientMoneySummary).catch(() => setClientMoneySummary(null));
  }, [allDocuments.length]);

  // Switch month and activate focused workspace
  const handleSelectMonth = (monthName: string) => {
    setSelectedMonth(monthName);
    const docs = getDocumentsForMonth(monthName);
    setShowUploadDropzone(docs.length === 0);
    setDashboardLayoutMode('focused');
  };

  return (
    <div className="space-y-4">
      {/* Client Money Tracking: Statements, Alerts & Documents Needed (own data only) */}
      {clientMoneySummary && (clientMoneySummary.alerts.length > 0 || clientMoneySummary.documents_needed.length > 0 || clientMoneySummary.missing_accounts.length > 0) && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="size-4 text-amber-700" />
              <h3 className="text-xs font-bold text-amber-950">
                Money Tracking: Statements, Alerts &amp; Documents Needed
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
              <span className="rounded-full bg-white border border-amber-200 px-2.5 py-0.5 text-slate-800">
                Statements: {clientMoneySummary.received_accounts_count}/{Math.max(clientMoneySummary.expected_accounts_count, clientMoneySummary.received_accounts_count)} received
              </span>
              <span className="rounded-full bg-amber-200/80 px-2.5 py-0.5 text-amber-950">
                {clientMoneySummary.alerts.length} Alert(s) · {clientMoneySummary.documents_needed.length} Need Receipts
              </span>
            </div>
          </div>

          {clientMoneySummary.missing_accounts.length > 0 && (
            <div className="rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-700">
                <strong>Missing statements:</strong> {clientMoneySummary.missing_accounts.map((m) => m.label).join(', ')}
              </span>
              <Button size="sm" variant="outline" onClick={() => { handleSelectMonth(selectedMonth); setShowUploadDropzone(true); }}>
                Upload Statement
              </Button>
            </div>
          )}

          {clientMoneySummary.alerts.length > 0 && (
            <div className="space-y-1.5">
              {clientMoneySummary.alerts.slice(0, 4).map((al) => (
                <div key={al.id} className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs">
                  <span className="font-medium text-slate-800">{al.message}</span>
                  <span className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-bold ${al.severity === 'red' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>
                    {al.month || 'General'}
                  </span>
                </div>
              ))}
            </div>
          )}

          {clientMoneySummary.documents_needed.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-white overflow-hidden">
              <div className="bg-slate-50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                Documents Needed (Unexplained Transactions)
              </div>
              <div className="divide-y divide-slate-100">
                {clientMoneySummary.documents_needed.slice(0, 6).map((tx) => (
                  <div key={tx.transaction_id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-mono text-[11px] text-slate-500 mr-2">{tx.date}</span>
                      <span className="font-medium text-slate-800">{tx.description}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-bold text-rose-700 tabular-nums">{tx.unexplained_amount} {tx.currency} unexplained</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${tx.status === 'partial' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'}`}>
                        {tx.status}
                      </span>
                      <Button size="sm" variant="outline" onClick={() => { handleSelectMonth(selectedMonth); setShowUploadDropzone(true); }}>
                        Upload
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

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

      {/* Action Required Alert Banner - Compact & Single Action */}
      {actionRequiredDoc && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-rose-300 bg-rose-50/90 p-3 sm:px-4 sm:py-2.5 shadow-xs"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex size-7 items-center justify-center rounded-lg bg-rose-100 text-rose-700 ring-1 ring-rose-300 shrink-0">
              <ShieldAlert className="size-3.5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-rose-950">
                  {t3(portalLang, 'Action Required', 'Handlung erforderlich', 'مطلوب إجراء')} — {actionRequiredMonthLabel}
                </span>
                <span className="rounded-full bg-rose-200/90 px-1.5 py-0.2 text-[9px] font-black text-rose-900">
                  {t3(portalLang, 'Correction Needed', 'Korrektur nötig', 'مطلوب تصحيح')}
                </span>
              </div>
              <p className="text-[11px] text-rose-800 truncate max-w-sm sm:max-w-xl">
                <span className="font-semibold text-rose-950">{actionRequiredDoc.name}:</span> {actionRequiredDoc.clientRequest?.reason || actionRequiredDoc.note || 'Discrepancy detected. Please upload corrected document.'}
              </p>
            </div>
          </div>

          <Button
            variant="primary"
            size="sm"
            className="w-full sm:w-auto h-8 text-xs bg-rose-600 text-white hover:bg-rose-700 rounded-lg font-bold shadow-xs shrink-0"
            onClick={() => {
              if (actionRequiredMonthLabel) {
                setSelectedMonth(actionRequiredMonthLabel);
                setDashboardLayoutMode('focused');
              }
              setCorrectionModalDoc(actionRequiredDoc);
            }}
            icon={<UploadCloud className="size-3" />}
          >
            {t3(portalLang, 'Replace Document', 'Ersetzen', 'استبدال')}
          </Button>
        </motion.div>
      )}

      {/* TAB 1: Monthly Dashboard View (All-in-One Command Center) */}
      {activeTab === 'months' && (
        <div className="space-y-4">
          {/* 1. Sleek 12-Month Selector Strip & Layout Toggle (Ultra Low-Scroll on Mobile) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-2.5 sm:p-3 shadow-xs space-y-2">
            <div className="flex items-center justify-between gap-2 px-0.5">
              {/* Financial Year Selector — Sleek custom button (no native OS select glitches) */}
              <div className="flex items-center gap-1.5 shrink-0" ref={yearDropdownRef}>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      if (availableFinancialYears.length > 1) {
                        setYearDropdownOpen((prev) => !prev);
                      }
                    }}
                    className={`flex items-center gap-1.5 h-7 px-2.5 rounded-lg border text-xs font-bold transition select-none ${
                      availableFinancialYears.length > 1
                        ? 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100 hover:border-slate-300 cursor-pointer'
                        : 'bg-slate-50 border-slate-200 text-slate-800 cursor-default'
                    }`}
                    title={t3(portalLang, 'Financial Year', 'Geschäftsjahr', 'السنة المالية')}
                  >
                    <Calendar className="size-3.5 text-[#0B7F99] shrink-0" />
                    <span className="whitespace-nowrap">{t3(portalLang, 'Year', 'Jahr', 'السنة')} {selectedFinancialYear}</span>
                    {availableFinancialYears.length > 1 && (
                      <ChevronDown className={`size-3 text-slate-400 transition-transform ${yearDropdownOpen ? 'rotate-180' : ''}`} />
                    )}
                  </button>

                  {/* Custom Floating Year Menu */}
                  {yearDropdownOpen && availableFinancialYears.length > 1 && (
                    <div className="absolute left-0 top-full mt-1 z-30 min-w-[120px] rounded-xl border border-slate-200 bg-white p-1 shadow-lg divide-y divide-slate-100">
                      {availableFinancialYears.map((year) => (
                        <button
                          key={year}
                          type="button"
                          onClick={() => {
                            setSelectedFinancialYear(year);
                            setSelectedMonth(monthsForFinancialYear(year)[0]?.name ?? selectedMonth);
                            setYearDropdownOpen(false);
                          }}
                          className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                            year === selectedFinancialYear
                              ? 'bg-sky-50 text-[#0B7F99]'
                              : 'text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {year}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* View Mode Toggle: Focused (Default) vs 12-Month Grid */}
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 border border-slate-200 shrink-0">
                <button
                  type="button"
                  onClick={() => setDashboardLayoutMode('focused')}
                  className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                    dashboardLayoutMode === 'focused'
                      ? 'bg-white text-[#0B7F99] shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Eye className="size-3 shrink-0" />
                  <span className="hidden sm:inline">{t3(portalLang, 'Focused View', 'Fokus', 'عرض التركيز')}</span>
                  <span className="sm:hidden">{t3(portalLang, 'Focused', 'Fokus', 'تركيز')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDashboardLayoutMode('grid')}
                  className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                    dashboardLayoutMode === 'grid'
                      ? 'bg-white text-[#0B7F99] shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Layers className="size-3 shrink-0" />
                  <span className="hidden sm:inline">{t3(portalLang, '12-Month Grid', '12-Monats-Raster', 'شبكة 12 شهرًا')}</span>
                  <span className="sm:hidden">{t3(portalLang, 'Grid', 'Raster', 'شبكة')}</span>
                </button>
              </div>
            </div>

            {/* Horizontal Scrollable Strip of 12 Months */}
            <div
              ref={monthStripRef}
              className="flex items-center gap-1.5 overflow-x-auto pb-1.5 pt-0.5 no-scrollbar scroll-smooth -mx-0.5 px-0.5 select-none touch-pan-x overscroll-x-contain"
            >
              {monthCards.map((m) => {
                const isSelected = selectedMonth === m.name;
                const shortName = formatMonthShort(m.monthIndex - 1, portalLang);
                const hasAction = m.overallStatus === 'Action Required';
                const isApproved = m.overallStatus === 'Approved';
                const isReview = m.overallStatus === 'Under Staff Review';

                return (
                  <button
                    key={m.id}
                    data-month-index={m.monthIndex}
                    type="button"
                    onClick={() => handleSelectMonth(m.name)}
                    className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 sm:py-2 text-xs whitespace-nowrap transition-all shrink-0 cursor-pointer touch-manipulation active:scale-95 ${
                      isSelected
                        ? 'bg-[#0B7F99] text-white font-bold shadow-sm ring-2 ring-[#0B7F99]/30'
                        : hasAction
                        ? 'bg-rose-50 border border-rose-300 text-rose-900 font-bold hover:bg-rose-100'
                        : isApproved
                        ? 'bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold hover:bg-emerald-100'
                        : isReview
                        ? 'bg-amber-50 border border-amber-200 text-amber-900 font-semibold hover:bg-amber-100'
                        : 'bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className={`size-1.5 rounded-full shrink-0 ${
                      isSelected
                        ? 'bg-white'
                        : hasAction
                        ? 'bg-rose-500 animate-pulse'
                        : isApproved
                        ? 'bg-emerald-500'
                        : isReview
                        ? 'bg-amber-500'
                        : 'bg-slate-300'
                    }`} />

                    <span>{shortName}</span>

                    {hasAction ? (
                      <span className={`rounded-full px-1 text-[9px] font-black ${
                        isSelected ? 'bg-rose-600 text-white' : 'bg-rose-200 text-rose-800'
                      }`}>
                        !
                      </span>
                    ) : m.documentCount > 0 ? (
                      <span className={`text-[10px] font-medium ${
                        isSelected ? 'text-white/90' : 'text-slate-400'
                      }`}>
                        ({m.documentCount})
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* MODE A: 12-Month Grid (Only shown when user toggles Grid mode) */}
          {dashboardLayoutMode === 'grid' && (
            <div className="space-y-4">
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
                { id: 'approved', label: `${t3(portalLang, 'Approved', 'Freigegeben', 'معتمد')} (${monthCards.filter((m) => m.overallStatus === 'Approved').length})` },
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
                      : m.overallStatus === 'Approved'
                      ? 'border-emerald-200 bg-emerald-50/10'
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
        </div>
      )}

          {/* DEDICATED INLINE MONTH WORKSPACE: FOCUSED VIEW */}
          {dashboardLayoutMode === 'focused' && (
            <div
              ref={workspaceSectionRef}
              className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-xs space-y-4"
            >
              {/* Header: Focused Month Overview */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                <div className="flex items-center gap-3">
                  <span className="flex size-9 sm:size-10 items-center justify-center rounded-xl bg-[#0B7F99] text-white font-bold shadow-xs shrink-0">
                    <Calendar className="size-4.5" />
                  </span>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                        {localizeMonthName(selectedMonth, portalLang)}
                      </h3>
                      {renderStatusBadge(currentActiveMonthData.overallStatus)}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {activeCompanyName} · {currentMonthDocuments.length} {t3(portalLang, 'files in this month', 'Dateien in diesem Monat', 'ملفات في هذا الشهر')} · {currentActiveMonthData.completionPct}% {t3(portalLang, 'progress', 'Fortschritt', 'تقدم')}
                    </p>
                  </div>
                </div>

              {/* Month Primary Actions: Responsive Full-Width on Mobile */}
              <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowUploadDropzone((prev) => !prev)}
                  className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition shadow-xs h-9 ${
                    showUploadDropzone
                      ? 'bg-slate-800 text-white hover:bg-slate-900'
                      : 'bg-[#0B7F99] text-white hover:bg-[#096A80]'
                  }`}
                >
                  {showUploadDropzone ? (
                    <>
                      <X className="size-3.5" />
                      <span>{t3(portalLang, 'Hide Upload', 'Upload schließen', 'إخفاء الرفع')}</span>
                    </>
                  ) : (
                    <>
                      <UploadCloud className="size-3.5" />
                      <span>{t3(portalLang, 'Upload Files', 'Dateien hochladen', 'رفع ملفات')}</span>
                    </>
                  )}
                </button>

                {currentActiveMonthData.overallStatus === 'Approved' ? (
                  <div className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 border border-emerald-200">
                    <CheckCircle2 className="size-3.5 text-emerald-600 shrink-0" />
                    <span>{t3(portalLang, 'Approved', 'Freigegeben', 'معتمد')}</span>
                  </div>
                ) : currentActiveMonthData.overallStatus === 'Under Staff Review' ? (
                  <div className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 border border-amber-200">
                    <Clock className="size-3.5 text-amber-600 shrink-0" />
                    <span>{t3(portalLang, 'In Review', 'In Prüfung', 'قيد المراجعة')}</span>
                  </div>
                ) : currentActiveMonthData.overallStatus === 'Action Required' ? (
                  <Button
                    variant="primary"
                    size="sm"
                    className="flex-1 sm:flex-initial justify-center bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold shadow-xs h-9 text-xs"
                    onClick={() => setCorrectionModalDoc(actionRequiredDoc ?? null)}
                    icon={<AlertTriangle className="size-3.5" />}
                  >
                    {t3(portalLang, 'Resolve Issue', 'Problem beheben', 'حل المشكلة')}
                  </Button>
                ) : currentMonthDocuments.length > 0 ? (
                  <Button
                    variant="primary"
                    size="sm"
                    className="flex-1 sm:flex-initial justify-center bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold shadow-xs h-9 text-xs"
                    onClick={() => requestPeriodSubmission(currentActiveMonthData)}
                    icon={<Send className="size-3.5" />}
                  >
                    {t3(portalLang, 'Checklist', 'Checkliste', 'القائمة')}
                  </Button>
                ) : null}
              </div>
            </div>

            {/* PART 1: COMPACT INLINE QUICK UPLOAD (Toggled via button above) */}
            {showUploadDropzone && (
              <div className="rounded-2xl border border-sky-200/90 bg-gradient-to-br from-sky-50/40 via-white to-slate-50/60 p-3.5 sm:p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-sky-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="flex size-7 items-center justify-center rounded-lg bg-[#0B7F99] text-white">
                      <UploadCloud className="size-3.5" />
                    </span>
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                        {t3(portalLang, `Upload Files directly to ${localizeMonthName(selectedMonth, portalLang)}`, `Dateien direkt für ${localizeMonthName(selectedMonth, portalLang)} hochladen`, `رفع الملفات مباشرة لشهر ${localizeMonthName(selectedMonth, portalLang)}`)}
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        {t3(portalLang, 'Files will be saved directly into this month', 'Dateien werden direkt diesem Monat zugewiesen', 'سيتم تعيين الملفات لهذا الشهر مباشرة')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowUploadDropzone(false)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
                    title="Close"
                  >
                    <X className="size-4" />
                  </button>
                </div>

                {/* Area Selector Pills — Full 2x2 Grid on Mobile, Flex on Desktop (NO Horizontal Scroll) */}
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
                        className={`flex items-center justify-center sm:justify-start gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold transition w-full sm:w-auto ${
                          isSelected
                            ? 'bg-[#0B7F99] text-white shadow-xs'
                            : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                        }`}
                      >
                        <Icon className="size-3.5 shrink-0" />
                        <span className="truncate">{localizedTitle}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Document Sub-Type Selector: Wrap All Pills on Mobile (NO Horizontal Scroll) */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                    {t3(portalLang, 'Document Type:', 'Dokumenttyp:', 'نوع المستند:')}
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {AREA_CONFIG[inlineArea].options.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setInlineOption(opt)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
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
                  onClick={() => {
                    if (!inlineUploading) fileInputRef.current?.click();
                  }}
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
                  className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed py-4 px-3 sm:py-5 sm:px-4 text-center cursor-pointer transition-all ${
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

                  <span className="flex size-9 items-center justify-center rounded-xl bg-sky-100 text-[#0B7F99] mb-1.5">
                    <UploadCloud className="size-4.5" />
                  </span>

                  <p className="text-xs sm:text-sm font-bold text-slate-900">
                    {inlineUploading
                      ? t3(portalLang, 'Uploading & Processing Document...', 'Dokument wird hochgeladen & verarbeitet...', 'جارٍ رفع المستند ومعالجته...')
                      : t3(portalLang, `Drop files here or tap to browse`, `Dateien hier ablegen oder tippen zum Durchsuchen`, `أفلت الملفات هنا أو اضغط للاستعراض`)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {t3(portalLang, 'Assigned as', 'Zugewiesen als', 'مخصص كـ')} <span className="font-semibold text-[#0B7F99]">{inlineOption}</span> · {localizeMonthName(selectedMonth, portalLang)}
                  </p>

                  <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        fileInputRef.current?.click();
                      }}
                      disabled={inlineUploading}
                      className="bg-[#0B7F99] hover:bg-[#096A80] text-white rounded-xl font-bold shadow-xs h-8 text-xs"
                      icon={<Plus className="size-3.5" />}
                    >
                      {t3(portalLang, 'Browse Files', 'Dateien auswählen', 'استعراض الملفات')}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        cameraInputRef.current?.click();
                      }}
                      disabled={inlineUploading}
                      className="rounded-xl border-slate-300 text-slate-700 hover:bg-slate-50 font-bold sm:hidden h-8 text-xs"
                      icon={<Camera className="size-3.5 text-[#0B7F99]" />}
                    >
                      {t3(portalLang, 'Camera', 'Kamera', 'الكاميرا')}
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* PART 2: LIVE UPLOADED DOCUMENTS UNDER THIS MONTH (ALWAYS VISIBLE) */}
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    {t3(portalLang, `Uploaded Documents (${currentMonthDocuments.length})`, `Hochgeladene Dokumente (${currentMonthDocuments.length})`, `المستندات المرفوعة (${currentMonthDocuments.length})`)}
                  </h4>
                  <p className="text-xs text-slate-500">
                    {t3(portalLang, `All receipts, invoices, and bank statements assigned to ${localizeMonthName(selectedMonth, portalLang)}`, `Alle Belege, Rechnungen und Kontoauszüge für ${localizeMonthName(selectedMonth, portalLang)}`, `جميع الإيصالات والفواتير وكشوف الحساب المخصصة لشهر ${localizeMonthName(selectedMonth, portalLang)}`)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone="ok">{filteredCurrentMonthDocuments.length} {t3(portalLang, 'of', 'von', 'من')} {currentMonthDocuments.length} {t3(portalLang, 'Documents', 'Dokumente', 'مستندات')}</Badge>
                  {!showUploadDropzone && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setShowUploadDropzone(true)}
                      className="bg-[#0B7F99] hover:bg-[#096A80] text-white rounded-xl font-bold text-xs h-8 shadow-xs"
                      icon={<Plus className="size-3.5" />}
                    >
                      {t3(portalLang, 'Add Files', 'Dateien hinzufügen', 'إضافة ملفات')}
                    </Button>
                  )}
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
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-6 sm:p-8 text-center space-y-3">
                  <FileText className="mx-auto size-8 text-slate-300" />
                  <div>
                    <p className="text-xs font-bold text-slate-700">{t3(portalLang, `No documents uploaded for ${localizeMonthName(selectedMonth, portalLang)} yet`, `Noch keine Dokumente für ${localizeMonthName(selectedMonth, portalLang)} hochgeladen`, `لم يتم رفع أي مستندات لشهر ${localizeMonthName(selectedMonth, portalLang)} بعد`)}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {t3(portalLang, 'Add purchase invoices, sales invoices, or bank statements for this month.', 'Fügen Sie Eingangsrechnungen, Ausgangsrechnungen oder Kontoauszüge für diesen Monat hinzu.', 'أضف فواتير المشتريات أو المبيعات أو كشوف الحساب لهذا الشهر.')}
                    </p>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    className="mx-auto bg-[#0B7F99] hover:bg-[#096A80] text-white rounded-xl text-xs font-bold"
                    onClick={() => setShowUploadDropzone(true)}
                    icon={<Plus className="size-3.5" />}
                  >
                    {t3(portalLang, 'Upload Documents', 'Dokumente hochladen', 'رفع المستندات')}
                  </Button>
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
                            <div className="flex items-center gap-2 flex-wrap">
                              <h5 className="text-xs sm:text-sm font-bold text-slate-900 truncate max-w-[200px] sm:max-w-md">
                                {doc.name}
                              </h5>
                              {(doc.documentType || (doc.note && doc.note.includes('·') ? doc.note.split('·')[1]?.trim() : doc.note)) && (
                                <span className="rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">
                                  🏷️ {doc.documentType || (doc.note && doc.note.includes('·') ? doc.note.split('·')[1]?.trim() : doc.note)}
                                </span>
                              )}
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

                            {/* Missing Requirement Badges */}
                            {hasAction && (() => {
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

                          {(() => {
                            const deletionStatus = checkClientDeletionWindow(doc.createdAt);
                            if (deletionStatus.canDelete) {
                              return (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="rounded-lg h-8 px-2 text-xs border-rose-200 text-rose-700 hover:bg-rose-50"
                                  onClick={() => void handleDeleteMonthlyDoc(doc)}
                                  icon={<Trash2 className="size-3.5 text-rose-600" />}
                                  title={
                                    deletionStatus.formattedRemaining
                                      ? `${t3(portalLang, 'Delete within 4h window', 'Löschen im 4h-Fenster', 'حذف خلال نافذة 4 ساعات')} (${deletionStatus.formattedRemaining} ${t3(portalLang, 'remaining', 'übrig', 'متبقية')})`
                                      : undefined
                                  }
                                >
                                  {t3(portalLang, 'Delete', 'Löschen', 'حذف')}
                                </Button>
                              );
                            }
                            return (
                              <div
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-400 cursor-not-allowed select-none"
                                title={t3(
                                  portalLang,
                                  'Locked: Clients can only delete files within 30 minutes of upload. Contact administrator to remove this file.',
                                  'Gesperrt: Mandanten können Dateien nur innerhalb von 30 Minuten nach Upload löschen. Bitte Berater kontaktieren.',
                                  'مغلق: يمكن للعملاء حذف الملفات فقط خلال 4 ساعات من الرفع. يرجى الاتصال بالمسؤول.'
                                )}
                              >
                                <Lock className="size-3 text-slate-400" />
                                <span>{t3(portalLang, 'Locked (>4h)', 'Gesperrt (>4h)', 'مغلق (>4س)')}</span>
                              </div>
                            );
                          })()}

                          {hasAction && (
                            <Button
                              variant="primary"
                              size="sm"
                              className="rounded-lg h-8 px-2.5 text-xs bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                              onClick={() => setCorrectionModalDoc(doc)}
                              icon={<UploadCloud className="size-3" />}
                              title="View required fields and upload corrected file"
                            >
                              Replace &amp; Fix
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
        )}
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

      {/* TAB 3: Standalone Full Client Document Register */}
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

