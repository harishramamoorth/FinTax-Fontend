'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Calendar,
  UploadCloud,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Search,
  ChevronDown,
  ShieldAlert,
  RotateCw,
  FolderOpen,
  Send,
  X,
  Building2,
  Camera,
  Plus,
  Receipt,
  Users,
  Lock,
  Trash2,
  Layers,
} from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import type { DemoDocument } from '../../shared/demoWorkflow';
import type { MonthlyPeriod } from '../../shared/storage/models';
import { fetchClientMoneySummary, type ClientMoneySummary } from '@/services/moneyTracking';
import { usePortalLanguage, localizeMonthName } from '../../shared/portalLanguage';
import { t3 } from '../clientPageUtils';
import type { UploadAreaId } from './ClientUploadInterface';
import ClientCorrectionModal from './ClientCorrectionModal';
import { useDemoDocumentsStore } from '@/stores/demoDocumentsStore';
import {
  checkClientDeletionWindow,
  deleteAccountingDriveFile,
  uploadAccountingDriveFile,
} from '@/services/driveFiles';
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
  liveDataAvailable: boolean;
  periods?: MonthlyPeriod[];
  onSubmitPeriod?: (periodId: string) => void;
  activePeriod?: MonthlyPeriod;
}

const CALENDAR_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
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
  return Array.from({ length: 12 }, (_, index) => ({
    id: `m-${year}-${String(index + 1).padStart(2, '0')}`,
    name: `${CALENDAR_MONTHS[index]} ${year}`,
    year,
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
  }));
}

function monthKeyFromLabel(monthName: string): string | null {
  const match = monthName.match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (!match) return null;
  const month = CALENDAR_MONTHS.indexOf(match[1]);
  if (month < 0) return null;
  return `${match[2]}-${String(month + 1).padStart(2, '0')}`;
}

function monthLabelFromDate(dateValue: string): string | null {
  const match = dateValue.match(/^(\d{4})-(\d{2})/);
  if (!match) return null;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return `${CALENDAR_MONTHS[month - 1]} ${match[1]}`;
}

function documentMonthKey(document: DemoDocument): string | null {
  const datePattern = /^(\d{4})-(\d{2})/;
  const keyFrom = (value?: string) => {
    const match = value?.match(datePattern);
    if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) return null;
    return `${match[1]}-${match[2]}`;
  };
  const storedPeriod = document.periodId?.match(/(\d{4})-(\d{2})(?:$|:)/);
  if (storedPeriod && Number(storedPeriod[2]) >= 1 && Number(storedPeriod[2]) <= 12) {
    return `${storedPeriod[1]}-${storedPeriod[2]}`;
  }
  return keyFrom(document.fields?.documentDate) ?? keyFrom(document.createdAt);
}

const AREA_CONFIG: Record<
  UploadAreaId,
  { title: string; isStorage: boolean; icon: React.ComponentType<{ className?: string }>; options: string[] }
> = {
  accounting: {
    title: 'Accounting',
    isStorage: false,
    icon: Receipt,
    options: ['Bank statements', 'Cash Statement', 'Receipts & expense bills'],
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
    options: [
      'ID card / Passport',
      'Business registration',
      'Commercial register extract',
      'Articles of association',
      'Tax number',
      'Bank details (IBAN)',
      'Social security documents',
      'Other',
    ],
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
  liveDataAvailable,
  periods = [],
  onSubmitPeriod,
  activePeriod,
}: ClientMonthlyDashboardProps) {
  const portalLang = usePortalLanguage((state) => state.language) || 'en';
  const [selectedFinancialYear, setSelectedFinancialYear] = useState(() =>
    activePeriod ? financialYearForDate(activePeriod.year, activePeriod.month) : currentFinancialYear(),
  );
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    if (activePeriod) return `${CALENDAR_MONTHS[activePeriod.month - 1]} ${activePeriod.year}`;
    const now = new Date();
    return `${CALENDAR_MONTHS[now.getMonth()]} ${now.getFullYear()}`;
  });
  const [clientMoneySummary, setClientMoneySummary] = useState<ClientMoneySummary | null>(null);
  const [correctionModalDoc, setCorrectionModalDoc] = useState<DemoDocument | null>(null);
  const deleteDocument = useDemoDocumentsStore((state) => state.deleteDocument);

  const [submissionNotice, setSubmissionNotice] = useState<string | null>(null);
  const [monthStatusFilter, setMonthStatusFilter] = useState<
    'all' | 'uploaded' | 'action' | 'review' | 'approved' | 'not_uploaded'
  >('all');
  const [showUploadDropzone, setShowUploadDropzone] = useState(false);
  const [yearDropdownOpen, setYearDropdownOpen] = useState(false);
  const [moneyDetailsOpen, setMoneyDetailsOpen] = useState(false);
  const [mobileFullYearOpen, setMobileFullYearOpen] = useState(false);
  const yearDropdownRef = useRef<HTMLDivElement>(null);

  // Inline Quick-Upload state
  const [inlineArea, setInlineArea] = useState<UploadAreaId>('accounting');
  const [inlineOption, setInlineOption] = useState<string>('Bank statements');
  const [inlineDragOver, setInlineDragOver] = useState(false);
  const [inlineUploading, setInlineUploading] = useState(false);

  // Month Document Filter & Search state
  const [monthDocSearch, setMonthDocSearch] = useState('');
  const [monthDocFilter, setMonthDocFilter] = useState<
    'all' | 'invoices' | 'bank' | 'storage' | 'action' | 'approved'
  >('all');

  // Inspection Modal state
  const [previewDoc, setPreviewDoc] = useState<DemoDocument | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const workspaceSectionRef = useRef<HTMLDivElement>(null);
  const monthStripRef = useRef<HTMLDivElement>(null);

  const activeCompanyName = companyName || 'Your company';

  useEffect(() => {
    if (!activePeriod) return;
    setSelectedFinancialYear(financialYearForDate(activePeriod.year, activePeriod.month));
    setSelectedMonth(`${CALENDAR_MONTHS[activePeriod.month - 1]} ${activePeriod.year}`);
  }, [activePeriod]);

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

  useEffect(() => {
    const selectedIndex = CALENDAR_MONTHS.findIndex((name) => selectedMonth.startsWith(name));
    if (selectedIndex >= 0 && monthStripRef.current) {
      const activeEl = monthStripRef.current.querySelector<HTMLElement>(
        `[data-month-index="${selectedIndex + 1}"]`,
      );
      activeEl?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [selectedMonth]);

  useEffect(() => {
    const folder = readDemoSession()?.clientFolder?.trim();
    if (!folder) {
      setClientMoneySummary(null);
      return;
    }
    fetchClientMoneySummary(folder)
      .then(setClientMoneySummary)
      .catch(() => setClientMoneySummary(null));
  }, [allDocuments.length]);

  const handleDeleteMonthlyDoc = async (doc: DemoDocument) => {
    const windowStatus = checkClientDeletionWindow(doc.createdAt);
    if (!windowStatus.canDelete) {
      alert(
        t3(
          portalLang,
          'Deletion window expired: Clients may only delete documents within 30 minutes of upload. Please contact your accountant or administrator to delete this document.',
          'Löschfrist abgelaufen: Mandanten können Dateien nur innerhalb von 30 Minuten nach Upload löschen. Bitte kontaktieren Sie Ihren Berater.',
          'انتهت مهلة الحذف: يمكن للعملاء حذف المستندات فقط خلال 30 دقيقة من رفعها. يرجى التواصل مع المسؤول أو المحاسب لحذفها.',
        ),
      );
      return;
    }

    if (
      !window.confirm(
        t3(portalLang, `Delete "${doc.name}"?`, `"${doc.name}" löschen?`, `هل تريد حذف "${doc.name}"؟`),
      )
    ) {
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

  // Client-scoped deduplicated documents
  const clientDocuments = useMemo(() => {
    const seen = new Map<string, DemoDocument>();
    const normEmail = (currentClientEmail || '').toLowerCase().trim();
    for (const doc of allDocuments || []) {
      if (normEmail) {
        const docOwner = (doc.clientId || '').toLowerCase().trim();
        if (
          docOwner &&
          docOwner !== normEmail &&
          !normEmail.includes(docOwner) &&
          !docOwner.includes(normEmail)
        ) {
          continue;
        }
      }
      const key = doc.id || `${(doc.name || '').trim().toLowerCase()}:${documentMonthKey(doc) || ''}`;
      if (!seen.has(key)) {
        seen.set(key, doc);
      } else {
        const existing = seen.get(key)!;
        const existingTime = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
        const docTime = new Date(doc.updatedAt || doc.createdAt || 0).getTime();
        if (docTime > existingTime) seen.set(key, doc);
      }
    }
    return Array.from(seen.values());
  }, [allDocuments, currentClientEmail]);

  const actionRequiredDoc = useMemo(
    () =>
      clientDocuments.find(
        (d) =>
          d.status === 'action_required' ||
          d.status === 'needs_information' ||
          d.status === 'rejected' ||
          d.status === 'password_required',
      ),
    [clientDocuments],
  );
  const actionRequiredMonth = actionRequiredDoc
    ? documentMonthKey(actionRequiredDoc)?.split('-')
    : null;
  const actionRequiredMonthLabel = actionRequiredMonth
    ? `${CALENDAR_MONTHS[Number(actionRequiredMonth[1]) - 1]} ${actionRequiredMonth[0]}`
    : '';

  const availableFinancialYears = useMemo(() => {
    const years = new Set([currentFinancialYear()]);
    if (activePeriod) years.add(financialYearForDate(activePeriod.year, activePeriod.month));
    clientDocuments.forEach((document) => {
      const key = documentMonthKey(document);
      if (!key) return;
      const [year, month] = key.split('-').map(Number);
      years.add(financialYearForDate(year, month));
    });
    clientMoneySummary?.documents_needed.forEach((transaction) => {
      const monthLabel = monthLabelFromDate(transaction.date);
      const year = monthLabel?.split(' ').pop();
      if (year) years.add(year);
    });
    return [...years].sort((left, right) => Number(right.slice(0, 4)) - Number(left.slice(0, 4)));
  }, [activePeriod, clientDocuments, clientMoneySummary]);

  const getDocumentsForMonth = (monthName: string): DemoDocument[] => {
    const key = monthKeyFromLabel(monthName);
    if (!key) return [];
    return clientDocuments.filter(
      (document) =>
        documentMonthKey(document) === key ||
        (!document.fields.documentDate && document.note?.includes(monthName)),
    );
  };

  // Build 12 Month Cards
  const monthCards: MonthCardData[] = useMemo(() => {
    return monthsForFinancialYear(selectedFinancialYear).map((month) => {
      const { name, id, year, monthIndex } = month;
      const matchedDocs = getDocumentsForMonth(name);
      const financialCount = matchedDocs.filter((d) =>
        ['purchase_invoice', 'sales_invoice', 'receipt', 'bank_statement'].includes(d.category),
      ).length;
      const otherCount = matchedDocs.length - financialCount;
      const hasAction = matchedDocs.some(
        (d) =>
          d.status === 'action_required' ||
          d.status === 'needs_information' ||
          d.status === 'rejected' ||
          d.status === 'password_required',
      );
      const isApproved =
        matchedDocs.length > 0 && matchedDocs.every((document) => document.status === 'approved');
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
        ? Math.round(
            (matchedDocs.reduce((total, document) => total + completionWeights[document.status], 0) /
              matchedDocs.length) *
              100,
          )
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
        (document) =>
          document.status === 'action_required' ||
          document.status === 'needs_information' ||
          document.status === 'rejected' ||
          document.status === 'password_required',
      );

      return {
        id,
        name,
        year,
        monthIndex,
        uploadStatus: matchedDocs.length ? 'Uploaded' : 'Not Uploaded',
        processingStatus:
          matchedDocs.length === 0
            ? 'Idle'
            : isApproved
              ? 'Complete'
              : isUnderReview
                ? 'Under Staff Review'
                : 'Processing',
        approvalStatus: hasAction
          ? 'Action Required'
          : isApproved
            ? 'Approved'
            : matchedDocs.length
              ? 'Pending'
              : 'Not Started',
        overallStatus,
        documentCount: matchedDocs.length,
        totalSizeMb: Number(
          (matchedDocs.reduce((total, document) => total + document.sizeBytes, 0) / (1024 * 1024)).toFixed(
            1,
          ),
        ),
        completionPct,
        financialDocs: financialCount,
        otherDocs: otherCount,
        hasCorrection: Boolean(firstActionDocument),
        correctionDocName: firstActionDocument?.name,
        correctionIssue: firstActionDocument?.clientRequest?.reason || firstActionDocument?.note,
      };
    });
  }, [clientDocuments, selectedFinancialYear]);

  const currentActiveMonthData = useMemo(
    () => monthCards.find((m) => m.name === selectedMonth) ?? monthCards[0],
    [monthCards, selectedMonth],
  );

  const currentMonthDocuments = useMemo(
    () => getDocumentsForMonth(selectedMonth),
    [selectedMonth, clientDocuments],
  );

  const filteredCurrentMonthDocuments = useMemo(() => {
    return currentMonthDocuments.filter((doc) => {
      const q = monthDocSearch.toLowerCase().trim();
      if (q) {
        const matchesName = doc.name.toLowerCase().includes(q);
        const matchesCounterparty = doc.fields?.counterparty?.toLowerCase().includes(q);
        const matchesRef = doc.fields?.reference?.toLowerCase().includes(q);
        if (!matchesName && !matchesCounterparty && !matchesRef) return false;
      }

      if (monthDocFilter === 'invoices') {
        return ['purchase_invoice', 'sales_invoice', 'receipt'].includes(doc.category);
      }
      if (monthDocFilter === 'bank') {
        return doc.category === 'bank_statement';
      }
      if (monthDocFilter === 'storage') {
        return [
          'payroll',
          'formation',
          'correspondence',
          'sick_note',
          'timesheet',
          'company_formation',
          'commercial_register',
          'identity_document',
          'contract',
        ].includes(doc.category);
      }
      if (monthDocFilter === 'action') {
        return (
          doc.status === 'action_required' ||
          doc.status === 'needs_information' ||
          doc.status === 'rejected' ||
          doc.status === 'password_required'
        );
      }
      if (monthDocFilter === 'approved') {
        return doc.status === 'approved';
      }

      return true;
    });
  }, [currentMonthDocuments, monthDocSearch, monthDocFilter]);

  const filteredMonthCards = useMemo(() => {
    return monthCards.filter((m) => {
      if (monthStatusFilter === 'uploaded') return m.overallStatus !== 'Not Uploaded';
      if (monthStatusFilter === 'action') {
        return m.overallStatus === 'Action Required' || m.overallStatus === 'Re-upload Required';
      }
      if (monthStatusFilter === 'review') {
        return m.overallStatus === 'Under Staff Review' || m.overallStatus === 'Processing';
      }
      if (monthStatusFilter === 'approved') return m.overallStatus === 'Approved';
      if (monthStatusFilter === 'not_uploaded') return m.overallStatus === 'Not Uploaded';
      return true;
    });
  }, [monthCards, monthStatusFilter]);

  // Handlers
  const handleSelectMonth = (monthName: string) => {
    setSelectedMonth(monthName);
    const docs = getDocumentsForMonth(monthName);
    setShowUploadDropzone(docs.length === 0);
    setMobileFullYearOpen(false);
    if (window.innerWidth < 1024) {
      workspaceSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const openMonthUpload = (monthName: string, documentType: string) => {
    const monthKey = monthKeyFromLabel(monthName);
    if (monthKey) setSelectedFinancialYear(monthKey.slice(0, 4));
    setSelectedMonth(monthName);
    setInlineArea('accounting');
    setInlineOption(documentType);
    setShowUploadDropzone(true);
    setMobileFullYearOpen(false);
    window.requestAnimationFrame(() => {
      workspaceSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleReplaceDocument = async (docId: string, newFile: File) => {
    const document = clientDocuments.find((item) => item.id === docId);
    const session = readDemoSession();
    const folder = session?.clientFolder?.trim();
    if (!folder) {
      setSubmissionNotice(
        t3(
          portalLang,
          'Your client folder is not available. Contact FinTax before replacing this document.',
          'Ihr Mandantenordner ist nicht verfügbar. Wenden Sie sich an FinTax.',
          'مجلد العميل غير متاح. تواصل مع FinTax.',
        ),
      );
      return;
    }
    const category =
      document?.category === 'company_formation'
        ? 'Formation'
        : document?.category === 'payroll'
          ? 'Payroll'
          : document?.category === 'correspondence'
            ? 'Correspondence'
            : 'Accounting';

    try {
      const periodMatch = document?.periodId?.match(/(\d{4})-(\d{2})/);
      await uploadAccountingDriveFile(
        newFile,
        folder,
        category,
        document?.documentType,
        {
          year: periodMatch
            ? Number(periodMatch[1])
            : (currentActiveMonthData?.year ?? activePeriod?.year),
          month: periodMatch
            ? Number(periodMatch[2])
            : (currentActiveMonthData?.monthIndex ?? activePeriod?.month),
        },
        { allowLocalFallback: false, createDemoOcrRecord: false },
      );
      if (docId && !docId.startsWith('doc_new_') && !docId.startsWith('doc_default_')) {
        try {
          await deleteAccountingDriveFile(docId, 'client');
        } catch {
          setSubmissionNotice(
            t3(
              portalLang,
              'The new file was uploaded, but the previous file could not be removed. Contact FinTax to avoid duplicates.',
              'Die neue Datei wurde hochgeladen, aber die vorherige Datei konnte nicht entfernt werden.',
              'تم رفع الملف الجديد، ولكن تعذر حذف الملف السابق.',
            ),
          );
          return;
        }
      }
      setSubmissionNotice(
        t3(
          portalLang,
          `Replacement uploaded for ${newFile.name}.`,
          `Ersatzdatei für ${newFile.name} hochgeladen.`,
          `تم رفع بديل لـ ${newFile.name}.`,
        ),
      );
      setCorrectionModalDoc(null);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('fintax-drive-files-changed', {
            detail: { clientFolder: folder, action: 'upload' },
          }),
        );
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Upload failed.';
      setSubmissionNotice(
        t3(
          portalLang,
          `Replacement upload failed: ${reason}`,
          `Upload fehlgeschlagen: ${reason}`,
          `فشل الرفع: ${reason}`,
        ),
      );
    }
  };

  const requestPeriodSubmission = (month: MonthCardData) => {
    const period = periods.find(
      (item) => item.year === month.year && item.month === month.monthIndex,
    );
    if (!period || !onSubmitPeriod) {
      setSubmissionNotice(
        t3(
          portalLang,
          `Monthly submission is unavailable for ${month.name}.`,
          `Monatliche Einreichung für ${month.name} nicht verfügbar.`,
          `التقديم الشهري غير متاح لشهر ${month.name}.`,
        ),
      );
      return;
    }
    if (
      period.status === 'submitted' ||
      period.status === 'in_review' ||
      period.status === 'completed'
    ) {
      setSubmissionNotice(
        t3(
          portalLang,
          `${month.name} has already been submitted or completed.`,
          `${month.name} wurde bereits eingereicht oder abgeschlossen.`,
          `تم تقديم أو إكمال شهر ${month.name} بالفعل.`,
        ),
      );
      return;
    }
    onSubmitPeriod(period.id);
  };

  const handleInlineFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const folder = readDemoSession()?.clientFolder?.trim();
    if (!folder) {
      setSubmissionNotice(
        t3(
          portalLang,
          'Your client folder is not available. Contact FinTax before uploading.',
          'Ihr Mandantenordner ist nicht verfügbar. Wenden Sie sich vor dem Upload an FinTax.',
          'مجلد العميل غير متاح. تواصل مع FinTax قبل الرفع.',
        ),
      );
      return;
    }
    setInlineUploading(true);
    const targetKey = monthKeyFromLabel(selectedMonth) || new Date().toISOString().slice(0, 7);
    const [year, month] = targetKey.split('-').map(Number);
    const category =
      inlineArea === 'formation'
        ? 'Formation'
        : inlineArea === 'payroll'
          ? 'Payroll'
          : inlineArea === 'correspondence'
            ? 'Correspondence'
            : 'Accounting';
    try {
      for (const file of Array.from(files)) {
        await uploadAccountingDriveFile(
          file,
          folder,
          category,
          inlineOption,
          { year, month },
          { allowLocalFallback: false, createDemoOcrRecord: false },
        );
      }
      setSubmissionNotice(
        t3(
          portalLang,
          `${files.length} file(s) uploaded to FinTax.`,
          `${files.length} Datei(en) wurden an FinTax übermittelt.`,
          `تم إرسال ${files.length} ملف(ات) إلى FinTax.`,
        ),
      );
      setShowUploadDropzone(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Upload failed.';
      setSubmissionNotice(
        t3(
          portalLang,
          `Upload failed: ${reason}`,
          `Upload fehlgeschlagen: ${reason}`,
          `فشل الرفع: ${reason}`,
        ),
      );
    } finally {
      setInlineUploading(false);
    }
  };

  const renderStatusBadge = (status: ClientMonthStatus) => {
    switch (status) {
      case 'Action Required':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
            <AlertTriangle className="size-3 text-rose-600" />
            {t3(portalLang, 'Action Required', 'Handlung erforderlich', 'مطلوب إجراء')}
          </span>
        );
      case 'Re-upload Required':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200 px-2.5 py-0.5 text-[11px] font-bold text-orange-700">
            <RotateCw className="size-3 text-orange-600" />
            {t3(portalLang, 'Re-upload', 'Erneuter Upload', 'إعادة الرفع')}
          </span>
        );
      case 'Under Staff Review':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
            <Clock className="size-3 text-amber-600" />
            {t3(portalLang, 'In Review', 'In Prüfung', 'قيد المراجعة')}
          </span>
        );
      case 'Processing':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 border border-sky-200 px-2.5 py-0.5 text-[11px] font-bold text-sky-700">
            <RotateCw className="size-3 text-sky-600 animate-spin" />
            {t3(portalLang, 'Processing', 'In Bearbeitung', 'جارٍ المعالجة')}
          </span>
        );
      case 'Approved':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
            <CheckCircle2 className="size-3 text-teal-600" />
            {t3(portalLang, 'Approved', 'Freigegeben', 'معتمد')}
          </span>
        );
      case 'Uploaded':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
            <FileText className="size-3 text-indigo-600" />
            {t3(portalLang, 'Uploaded', 'Hochgeladen', 'تم الرفع')}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-medium text-slate-500">
            {t3(portalLang, 'Not Uploaded', 'Offen', 'لم يتم الرفع')}
          </span>
        );
    }
  };

  if (!liveDataAvailable) {
    return (
      <section
        role="status"
        className="rounded-3xl border border-slate-200 bg-white p-6 text-sm leading-relaxed text-slate-600 shadow-2xs"
      >
        {t3(
          portalLang,
          'Monthly upload status is unavailable until live file data is available. No month statuses are shown.',
          'Der monatliche Upload-Status ist erst verfügbar, wenn Live-Dateidaten vorliegen. Es werden keine Monatsstatus angezeigt.',
          'حالة الرفع الشهرية غير متاحة حتى تتوفر بيانات الملفات المباشرة. لا يتم عرض حالات الأشهر.',
        )}
      </section>
    );
  }

  const uploadedMonthsCount = monthCards.filter((m) => m.overallStatus !== 'Not Uploaded').length;
  const approvedMonthsCount = monthCards.filter((m) => m.overallStatus === 'Approved').length;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Money Activity Card (Own client data only) */}
      {clientMoneySummary &&
        (clientMoneySummary.alerts.length > 0 ||
          clientMoneySummary.documents_needed.length > 0 ||
          clientMoneySummary.missing_accounts.length > 0) && (
          <div className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 border border-amber-200/70">
                  <AlertTriangle className="size-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="m-0 text-sm font-extrabold text-slate-900">
                    {t3(portalLang, 'Money activity', 'Finanzübersicht', 'النشاط المالي')}
                  </h3>
                  <p className="m-0 mt-0.5 text-xs text-slate-500">
                    {t3(
                      portalLang,
                      'Statements and transactions that need your attention.',
                      'Kontoauszüge und Transaktionen, die Ihre Aufmerksamkeit erfordern.',
                      'كشوف الحسابات والمعاملات التي تحتاج إلى اهتمامك.',
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-expanded={moneyDetailsOpen}
                onClick={() => setMoneyDetailsOpen((open) => !open)}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 transition cursor-pointer"
              >
                <span>
                  {moneyDetailsOpen
                    ? t3(portalLang, 'Hide', 'Ausblenden', 'إخفاء')
                    : t3(portalLang, 'Review', 'Ansehen', 'عرض')}
                </span>
                <ChevronDown
                  className={`size-4 transition-transform ${moneyDetailsOpen ? 'rotate-180' : ''}`}
                />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-slate-50 border border-slate-100 px-3 py-2.5">
                <p className="m-0 text-[11px] font-semibold text-slate-500">
                  {t3(portalLang, 'Statements', 'Kontoauszüge', 'كشوف الحساب')}
                </p>
                <p className="m-0 mt-0.5 text-sm sm:text-base font-extrabold text-slate-900 tabular-nums">
                  {clientMoneySummary.received_accounts_count}/
                  {Math.max(
                    clientMoneySummary.expected_accounts_count,
                    clientMoneySummary.received_accounts_count,
                  )}
                </p>
              </div>
              <div className="rounded-2xl bg-amber-50/80 border border-amber-100 px-3 py-2.5">
                <p className="m-0 text-[11px] font-semibold text-amber-800">
                  {t3(portalLang, 'Alerts', 'Hinweise', 'تنبيهات')}
                </p>
                <p className="m-0 mt-0.5 text-sm sm:text-base font-extrabold text-amber-950 tabular-nums">
                  {clientMoneySummary.alerts.length}
                </p>
              </div>
              <div className="rounded-2xl bg-rose-50/80 border border-rose-100 px-3 py-2.5">
                <p className="m-0 text-[11px] font-semibold text-rose-800">
                  {t3(portalLang, 'Receipts needed', 'Belege benötigt', 'إيصالات مطلوبة')}
                </p>
                <p className="m-0 mt-0.5 text-sm sm:text-base font-extrabold text-rose-950 tabular-nums">
                  {clientMoneySummary.documents_needed.length}
                </p>
              </div>
            </div>

            {clientMoneySummary.missing_accounts.length > 0 && (
              <div className="flex flex-col gap-2 rounded-2xl border border-teal-200 bg-teal-50/60 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="m-0 text-xs font-extrabold text-slate-900">
                    {t3(
                      portalLang,
                      'Statements to upload',
                      'Kontoauszüge zum Hochladen',
                      'كشوف حسابات للرفع',
                    )}
                  </p>
                  <p className="m-0 mt-0.5 truncate text-xs text-slate-600">
                    {clientMoneySummary.missing_accounts.map((a) => a.label).join(', ')}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full shrink-0 sm:w-auto rounded-xl font-bold"
                  onClick={() => openMonthUpload(selectedMonth, 'Bank statements')}
                >
                  {t3(
                    portalLang,
                    'Upload statement',
                    'Kontoauszug hochladen',
                    'رفع كشف الحساب',
                  )}
                </Button>
              </div>
            )}

            {moneyDetailsOpen && (
              <div className="grid gap-3 border-t border-slate-100 pt-3 lg:grid-cols-2">
                {clientMoneySummary.alerts.length > 0 && (
                  <section className="min-w-0 space-y-2">
                    <h4 className="m-0 text-xs font-extrabold text-slate-700">
                      {t3(portalLang, 'Alerts', 'Hinweise', 'تنبيهات')}
                    </h4>
                    <div className="space-y-1.5">
                      {clientMoneySummary.alerts.slice(0, 4).map((alert) => (
                        <div
                          key={alert.id}
                          className="flex items-start justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs"
                        >
                          <span className="min-w-0 font-medium text-slate-800">{alert.message}</span>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              alert.severity === 'red'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {alert.month || t3(portalLang, 'General', 'Allgemein', 'عام')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {clientMoneySummary.documents_needed.length > 0 && (
                  <section className="min-w-0 space-y-2">
                    <h4 className="m-0 text-xs font-extrabold text-slate-700">
                      {t3(
                        portalLang,
                        'Receipts to upload',
                        'Hochzuladende Belege',
                        'إيصالات للرفع',
                      )}
                    </h4>
                    <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
                      {clientMoneySummary.documents_needed.map((tx) => (
                        <div
                          key={tx.transaction_id}
                          className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="m-0 text-[10px] font-medium text-slate-500">{tx.date}</p>
                            <p className="m-0 truncate text-xs font-bold text-slate-900">
                              {tx.description}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                              <p className="m-0 text-[11px] font-extrabold text-rose-700 tabular-nums">
                                {tx.unexplained_amount} {tx.currency}{' '}
                                {t3(
                                  portalLang,
                                  'needs a receipt',
                                  'Beleg erforderlich',
                                  'يحتاج إلى إيصال',
                                )}
                              </p>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  tx.status === 'partial'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {tx.status}
                              </span>
                            </div>
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            className="w-full shrink-0 sm:w-auto rounded-xl text-xs font-bold"
                            onClick={() =>
                              openMonthUpload(
                                monthLabelFromDate(tx.date) ?? selectedMonth,
                                'Receipts & expense bills',
                              )
                            }
                          >
                            {t3(portalLang, 'Upload receipt', 'Beleg hochladen', 'رفع الإيصال')}
                          </Button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>
        )}

      {/* Notification Banner */}
      <AnimatePresence>
        {submissionNotice && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="flex items-center justify-between gap-3 rounded-2xl border border-teal-300 bg-teal-50 p-3.5 text-xs font-bold text-teal-950 shadow-2xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="size-4 shrink-0 text-teal-600" />
              <span className="truncate">{submissionNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setSubmissionNotice(null)}
              className="rounded-lg p-1 text-teal-700 hover:bg-teal-100 shrink-0"
            >
              <X className="size-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Action Required Banner */}
      {actionRequiredDoc && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50/90 p-3.5 sm:px-4 shadow-2xs"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex size-8 items-center justify-center rounded-xl bg-rose-100 text-rose-700 border border-rose-200 shrink-0">
              <ShieldAlert className="size-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-extrabold text-rose-950">
                  {t3(portalLang, 'Action Required', 'Handlung erforderlich', 'مطلوب إجراء')}
                  {actionRequiredMonthLabel ? ` · ${actionRequiredMonthLabel}` : ''}
                </span>
                <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                  {t3(portalLang, 'Correction Needed', 'Korrektur nötig', 'مطلوب تصحيح')}
                </span>
              </div>
              <p className="m-0 mt-0.5 text-xs text-rose-800 truncate">
                <span className="font-bold text-rose-950">{actionRequiredDoc.name}:</span>{' '}
                {actionRequiredDoc.clientRequest?.reason ||
                  actionRequiredDoc.note ||
                  'Please upload corrected document.'}
              </p>
            </div>
          </div>

          <Button
            variant="primary"
            size="sm"
            className="w-full sm:w-auto min-h-[38px] text-xs bg-rose-600 text-white hover:bg-rose-700 rounded-xl font-bold shrink-0"
            onClick={() => {
              if (actionRequiredMonthLabel) setSelectedMonth(actionRequiredMonthLabel);
              setCorrectionModalDoc(actionRequiredDoc);
            }}
            icon={<UploadCloud className="size-3.5" />}
          >
            {t3(portalLang, 'Replace Document', 'Ersetzen', 'استبدال')}
          </Button>
        </motion.div>
      )}

      {/* TOP ANNUAL HEADER & MOBILE MONTH STRIP */}
      <div className="rounded-3xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Financial Year Selector */}
          <div className="flex items-center gap-2.5" ref={yearDropdownRef}>
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  if (availableFinancialYears.length > 1) setYearDropdownOpen((prev) => !prev);
                }}
                className={`flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border text-xs font-extrabold transition select-none ${
                  availableFinancialYears.length > 1
                    ? 'bg-slate-900 border-slate-900 text-white hover:bg-slate-800 cursor-pointer'
                    : 'bg-slate-900 border-slate-900 text-white cursor-default'
                }`}
              >
                <Calendar className="size-3.5 text-teal-400 shrink-0" />
                <span>
                  {t3(portalLang, 'Financial Year', 'Geschäftsjahr', 'السنة المالية')}{' '}
                  {selectedFinancialYear}
                </span>
                {availableFinancialYears.length > 1 && (
                  <ChevronDown
                    className={`size-3.5 text-slate-300 transition-transform ${
                      yearDropdownOpen ? 'rotate-180' : ''
                    }`}
                  />
                )}
              </button>

              {yearDropdownOpen && availableFinancialYears.length > 1 && (
                <div className="absolute start-0 top-full mt-1.5 z-30 min-w-[140px] rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl space-y-1">
                  {availableFinancialYears.map((year) => (
                    <button
                      key={year}
                      type="button"
                      onClick={() => {
                        setSelectedFinancialYear(year);
                        const idx = CALENDAR_MONTHS.findIndex((m) => selectedMonth.startsWith(m));
                        setSelectedMonth(`${CALENDAR_MONTHS[idx] ?? CALENDAR_MONTHS[0]} ${year}`);
                        setYearDropdownOpen(false);
                      }}
                      className={`w-full text-start px-3 py-2 rounded-xl text-xs font-bold transition ${
                        year === selectedFinancialYear
                          ? 'bg-teal-50 text-teal-800'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {year}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
              <span>
                {uploadedMonthsCount}/12 {t3(portalLang, 'active', 'aktiv', 'نشط')}
              </span>
              <span>·</span>
              <span className="text-teal-700 font-bold">
                {approvedMonthsCount} {t3(portalLang, 'approved', 'freigegeben', 'معتمد')}
              </span>
            </span>
          </div>

          {/* Mobile Toggle to Expand All 12 Month Cards */}
          <button
            type="button"
            onClick={() => setMobileFullYearOpen((v) => !v)}
            className="lg:hidden inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800"
          >
            <Layers className="size-3.5 text-teal-700" />
            <span>
              {mobileFullYearOpen
                ? t3(portalLang, 'Hide 12-month list', 'Liste schließen', 'إخفاء القائمة')
                : t3(portalLang, 'All 12 months', 'Alle 12 Monate', 'كل 12 شهراً')}
            </span>
          </button>
        </div>

        {/* Mobile Swipeable 12-Month Pill Strip */}
        <div
          ref={monthStripRef}
          className="flex lg:hidden items-center gap-1.5 overflow-x-auto pb-1 pt-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden scroll-smooth touch-pan-x"
        >
          {monthCards.map((m) => {
            const isSelected = selectedMonth === m.name;
            const shortName = formatMonthShort(m.monthIndex - 1, portalLang);
            const hasAction = m.overallStatus === 'Action Required';
            const isApproved = m.overallStatus === 'Approved';

            return (
              <button
                key={m.id}
                data-month-index={m.monthIndex}
                type="button"
                onClick={() => handleSelectMonth(m.name)}
                className={`flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs whitespace-nowrap transition-all shrink-0 active:scale-95 ${
                  isSelected
                    ? 'bg-slate-900 text-white font-extrabold shadow-xs'
                    : hasAction
                      ? 'bg-rose-50 border border-rose-300 text-rose-900 font-bold'
                      : isApproved
                        ? 'bg-teal-50 border border-teal-200 text-teal-900 font-bold'
                        : 'bg-slate-50 border border-slate-200 text-slate-700 font-semibold'
                }`}
              >
                <span
                  className={`size-1.5 rounded-full shrink-0 ${
                    isSelected
                      ? 'bg-teal-400'
                      : hasAction
                        ? 'bg-rose-500 animate-pulse'
                        : isApproved
                          ? 'bg-teal-600'
                          : m.documentCount > 0
                            ? 'bg-indigo-500'
                            : 'bg-slate-300'
                  }`}
                />
                <span>{shortName}</span>
                {m.documentCount > 0 && (
                  <span className="text-[10px] opacity-80">({m.documentCount})</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* MAIN SPLIT-PANE WORKSPACE: 12-Month Rail (Left 4 Cols) + Active Month Inspector (Right 8 Cols) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* LEFT 4 COLUMNS: 12-MONTH OVERVIEW RAIL (Always visible on desktop, toggled on mobile) */}
        <aside
          className={`${
            mobileFullYearOpen ? 'block' : 'hidden'
          } lg:block lg:col-span-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3`}
        >
          <div className="flex items-center justify-between">
            <h3 className="m-0 text-xs font-extrabold uppercase tracking-wider text-slate-400">
              {t3(portalLang, '12-Month Overview', '12-Monats-Übersicht', 'نظرة 12 شهراً')}
            </h3>
            <select
              value={monthStatusFilter}
              onChange={(e) => setMonthStatusFilter(e.target.value as any)}
              aria-label={t3(portalLang, 'Filter months', 'Monate filtern', 'تصفية الأشهر')}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 outline-none"
            >
              <option value="all">{t3(portalLang, 'All (12)', 'Alle (12)', 'الكل (12)')}</option>
              <option value="uploaded">
                {t3(portalLang, 'With files', 'Mit Dateien', 'بها ملفات')} ({uploadedMonthsCount})
              </option>
              <option value="action">{t3(portalLang, 'Action needed', 'Handlungsbedarf', 'مطلوب إجراء')}</option>
              <option value="approved">{t3(portalLang, 'Approved', 'Freigegeben', 'معتمد')}</option>
              <option value="not_uploaded">{t3(portalLang, 'Empty', 'Offen', 'فارغ')}</option>
            </select>
          </div>

          <div className="space-y-2 max-h-[680px] overflow-y-auto pr-0.5">
            {filteredMonthCards.map((m) => {
              const isSelected = selectedMonth === m.name;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSelectMonth(m.name)}
                  className={`w-full rounded-2xl border p-3 text-start transition cursor-pointer ${
                    isSelected
                      ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                      : m.overallStatus === 'Action Required'
                        ? 'border-rose-200 bg-rose-50/40 hover:bg-rose-50'
                        : 'border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs sm:text-sm font-extrabold ${
                        isSelected ? 'text-white' : 'text-slate-900'
                      }`}
                    >
                      {localizeMonthName(m.name, portalLang)}
                    </span>
                    {isSelected ? (
                      <span className="rounded-full bg-teal-400/20 px-2 py-0.5 text-[10px] font-bold text-teal-300">
                        {m.completionPct}%
                      </span>
                    ) : (
                      renderStatusBadge(m.overallStatus)
                    )}
                  </div>

                  {/* Mini progress bar */}
                  <div
                    className={`mt-2 h-1.5 w-full rounded-full overflow-hidden ${
                      isSelected ? 'bg-white/15' : 'bg-slate-100'
                    }`}
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isSelected
                          ? 'bg-teal-400'
                          : m.completionPct === 100
                            ? 'bg-teal-600'
                            : m.overallStatus === 'Action Required'
                              ? 'bg-rose-500'
                              : 'bg-indigo-500'
                      }`}
                      style={{ width: `${m.completionPct}%` }}
                    />
                  </div>

                  <div
                    className={`mt-2 flex items-center justify-between text-[11px] ${
                      isSelected ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    <span>
                      {m.documentCount}{' '}
                      {t3(portalLang, 'files', 'Dateien', 'ملفات')}
                    </span>
                    <span>{m.totalSizeMb > 0 ? `${m.totalSizeMb} MB` : '—'}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* RIGHT 8 COLUMNS: ACTIVE MONTH WORKSPACE */}
        <section
          ref={workspaceSectionRef}
          className="lg:col-span-8 rounded-3xl border border-slate-200 bg-white p-4 sm:p-6 shadow-2xs space-y-5"
        >
          {/* Active Month Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-2xl bg-[#132A3A] text-teal-400 font-bold shadow-xs shrink-0">
                <Calendar className="size-5" />
              </span>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="m-0 text-base sm:text-lg font-extrabold text-slate-900">
                    {localizeMonthName(selectedMonth, portalLang)}
                  </h2>
                  {renderStatusBadge(currentActiveMonthData.overallStatus)}
                </div>
                <p className="m-0 mt-0.5 text-xs text-slate-500">
                  {activeCompanyName} · {currentMonthDocuments.length}{' '}
                  {t3(portalLang, 'files', 'Dateien', 'ملفات')} ·{' '}
                  {currentActiveMonthData.completionPct}%{' '}
                  {t3(portalLang, 'complete', 'abgeschlossen', 'مكتمل')}
                </p>
              </div>
            </div>

            {/* Primary Month Actions */}
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setShowUploadDropzone((prev) => !prev)}
                className={`flex-1 sm:flex-initial inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-extrabold transition shadow-2xs cursor-pointer ${
                  showUploadDropzone
                    ? 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                    : 'bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                {showUploadDropzone ? (
                  <>
                    <X className="size-4" />
                    <span>{t3(portalLang, 'Close Upload', 'Schließen', 'إغلاق')}</span>
                  </>
                ) : (
                  <>
                    <UploadCloud className="size-4 text-teal-400" />
                    <span>{t3(portalLang, 'Upload Files', 'Dateien hochladen', 'رفع ملفات')}</span>
                  </>
                )}
              </button>

              {currentMonthDocuments.length > 0 &&
                currentActiveMonthData.overallStatus !== 'Approved' &&
                currentActiveMonthData.overallStatus !== 'Under Staff Review' && (
                  <Button
                    variant="primary"
                    size="sm"
                    className="flex-1 sm:flex-initial min-h-[42px] justify-center bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-extrabold text-xs"
                    onClick={() => requestPeriodSubmission(currentActiveMonthData)}
                    icon={<Send className="size-3.5" />}
                  >
                    {t3(portalLang, 'Submit Month', 'Einreichen', 'إرسال الشهر')}
                  </Button>
                )}
            </div>
          </div>

          {/* Inline Quick Upload Drawer */}
          <AnimatePresence>
            {showUploadDropzone && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="rounded-2xl border border-teal-200 bg-teal-50/40 p-4 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h4 className="m-0 text-xs font-extrabold uppercase tracking-wider text-slate-800">
                      {t3(
                        portalLang,
                        `Upload directly to ${localizeMonthName(selectedMonth, portalLang)}`,
                        `Direkt für ${localizeMonthName(selectedMonth, portalLang)} hochladen`,
                        `رفع مباشر لشهر ${localizeMonthName(selectedMonth, portalLang)}`,
                      )}
                    </h4>
                  </div>

                  {/* Area Pills */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(['accounting', 'payroll', 'formation', 'correspondence'] as UploadAreaId[]).map(
                      (areaId) => {
                        const cfg = AREA_CONFIG[areaId];
                        const Icon = cfg.icon;
                        const isSelected = inlineArea === areaId;
                        const label =
                          areaId === 'accounting'
                            ? t3(portalLang, 'Accounting', 'Buchhaltung', 'المحاسبة')
                            : areaId === 'payroll'
                              ? t3(portalLang, 'Payroll', 'Lohn', 'الرواتب')
                              : areaId === 'formation'
                                ? t3(portalLang, 'Company', 'Firma', 'الشركة')
                                : t3(portalLang, 'Letters', 'Post', 'المراسلات');
                        return (
                          <button
                            key={areaId}
                            type="button"
                            onClick={() => {
                              setInlineArea(areaId);
                              setInlineOption(cfg.options[0]);
                            }}
                            className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition cursor-pointer ${
                              isSelected
                                ? 'bg-slate-900 text-white shadow-2xs'
                                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <Icon className="size-3.5 shrink-0" />
                            <span className="truncate">{label}</span>
                          </button>
                        );
                      },
                    )}
                  </div>

                  {/* Document Type Pills */}
                  <div className="flex flex-wrap gap-1.5">
                    {AREA_CONFIG[inlineArea].options.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setInlineOption(opt)}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                          inlineOption === opt
                            ? 'bg-teal-700 text-white font-bold'
                            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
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
                      void handleInlineFiles(e.dataTransfer.files);
                    }}
                    className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center cursor-pointer transition ${
                      inlineDragOver
                        ? 'border-teal-600 bg-teal-100/50'
                        : 'border-teal-300 bg-white hover:border-teal-600'
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept=".pdf,.png,.jpg,.jpeg,.csv,.xlsx,.docx"
                      onChange={(e) => void handleInlineFiles(e.target.files)}
                      className="hidden"
                    />
                    <input
                      ref={cameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => void handleInlineFiles(e.target.files)}
                      className="hidden"
                    />

                    <UploadCloud className="size-6 text-teal-600 mb-1.5" />
                    <p className="m-0 text-xs sm:text-sm font-extrabold text-slate-900">
                      {inlineUploading
                        ? t3(
                            portalLang,
                            'Uploading & Processing...',
                            'Wird hochgeladen...',
                            'جارٍ الرفع...',
                          )
                        : t3(
                            portalLang,
                            'Drop files here or tap to browse',
                            'Dateien hier ablegen oder auswählen',
                            'أفلت الملفات هنا أو اضغط للاختيار',
                          )}
                    </p>
                    <p className="m-0 mt-0.5 text-xs text-slate-500">
                      {inlineOption} · {localizeMonthName(selectedMonth, portalLang)}
                    </p>

                    <div className="mt-3 flex flex-wrap justify-center gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={inlineUploading}
                        onClick={(e) => {
                          e.stopPropagation();
                          fileInputRef.current?.click();
                        }}
                        className="bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold min-h-[38px]"
                        icon={<Plus className="size-3.5" />}
                      >
                        {t3(portalLang, 'Browse Files', 'Dateien wählen', 'اختر ملفات')}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={inlineUploading}
                        onClick={(e) => {
                          e.stopPropagation();
                          cameraInputRef.current?.click();
                        }}
                        className="sm:hidden rounded-xl text-xs font-bold min-h-[38px]"
                        icon={<Camera className="size-3.5 text-teal-700" />}
                      >
                        {t3(portalLang, 'Camera', 'Kamera', 'الكاميرا')}
                      </Button>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Search & Category Filter Bar */}
          {currentMonthDocuments.length > 0 && (
            <div className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
              <div className="relative">
                <Search className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 size-4 text-slate-400" />
                <input
                  type="search"
                  value={monthDocSearch}
                  onChange={(e) => setMonthDocSearch(e.target.value)}
                  placeholder={t3(
                    portalLang,
                    `Search ${localizeMonthName(selectedMonth, portalLang)} files...`,
                    `${localizeMonthName(selectedMonth, portalLang)} durchsuchen...`,
                    `بحث في ملفات ${localizeMonthName(selectedMonth, portalLang)}...`,
                  )}
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white ps-9 pe-3 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {[
                  {
                    id: 'all',
                    label: `${t3(portalLang, 'All', 'Alle', 'الكل')} (${currentMonthDocuments.length})`,
                  },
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
                    className={`min-h-[34px] shrink-0 rounded-lg px-3 text-xs font-bold transition cursor-pointer ${
                      monthDocFilter === f.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Uploaded Documents List */}
          {currentMonthDocuments.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center space-y-3">
              <FileText className="mx-auto size-9 text-slate-300" />
              <div>
                <p className="m-0 text-sm font-bold text-slate-800">
                  {t3(
                    portalLang,
                    `No documents uploaded for ${localizeMonthName(selectedMonth, portalLang)} yet`,
                    `Noch keine Dokumente für ${localizeMonthName(selectedMonth, portalLang)} hochgeladen`,
                    `لم يتم رفع أي مستندات لشهر ${localizeMonthName(selectedMonth, portalLang)} بعد`,
                  )}
                </p>
                <p className="m-0 mt-1 text-xs text-slate-500">
                  {t3(
                    portalLang,
                    'Upload bank statements, receipts, or payroll records for this month.',
                    'Laden Sie Kontoauszüge, Belege oder Lohnunterlagen für diesen Monat hoch.',
                    'ارفع كشوف الحساب أو الإيصالات أو مستندات الرواتب لهذا الشهر.',
                  )}
                </p>
              </div>
              <Button
                variant="primary"
                size="sm"
                className="mx-auto bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold min-h-[40px]"
                onClick={() => setShowUploadDropzone(true)}
                icon={<Plus className="size-4 text-teal-400" />}
              >
                {t3(portalLang, 'Upload Documents', 'Dokumente hochladen', 'رفع المستندات')}
              </Button>
            </div>
          ) : filteredCurrentMonthDocuments.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-2">
              <p className="m-0 text-sm font-bold text-slate-800">
                {t3(
                  portalLang,
                  'No documents match your filter',
                  'Keine Dokumente gefunden',
                  'لا توجد مستندات مطابقة',
                )}
              </p>
              <button
                type="button"
                onClick={() => {
                  setMonthDocSearch('');
                  setMonthDocFilter('all');
                }}
                className="text-xs font-bold text-teal-700 hover:underline"
              >
                {t3(portalLang, 'Reset filters', 'Filter zurücksetzen', 'إعادة تعيين الفلاتر')}
              </button>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-slate-200 divide-y divide-slate-100">
              {filteredCurrentMonthDocuments.map((doc) => {
                const isInvoice = ['purchase_invoice', 'sales_invoice', 'receipt'].includes(
                  doc.category,
                );
                const isBank = doc.category === 'bank_statement';
                const hasAction =
                  doc.status === 'action_required' || doc.status === 'needs_information';
                const deletionStatus = checkClientDeletionWindow(doc.createdAt);

                return (
                  <div
                    key={doc.id}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 transition-colors ${
                      hasAction ? 'bg-rose-50/40' : 'bg-white hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className={`mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl ${
                          hasAction
                            ? 'bg-rose-100 text-rose-700'
                            : isInvoice
                              ? 'bg-indigo-50 text-indigo-700'
                              : isBank
                                ? 'bg-teal-50 text-teal-700'
                                : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {hasAction ? (
                          <AlertTriangle className="size-4" />
                        ) : isInvoice ? (
                          <Receipt className="size-4" />
                        ) : isBank ? (
                          <Building2 className="size-4" />
                        ) : (
                          <FileText className="size-4" />
                        )}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h5 className="m-0 text-sm font-bold text-slate-900 truncate max-w-[240px] sm:max-w-md">
                            {doc.name}
                          </h5>
                          {doc.documentType && (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                              {doc.documentType}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                          <span>{doc.fields.counterparty || doc.category.replace(/_/g, ' ')}</span>
                          <span>·</span>
                          <span>{(doc.sizeBytes / 1024).toFixed(1)} KB</span>
                          {doc.fields.grossAmount && doc.fields.grossAmount !== '0.00' && (
                            <>
                              <span>·</span>
                              <span className="font-extrabold text-slate-900">
                                €{doc.fields.grossAmount}
                              </span>
                            </>
                          )}
                        </div>

                        {hasAction &&
                          (() => {
                            const rawWarn =
                              doc.clientRequest?.reason || doc.validationWarnings?.[0] || doc.note;
                            const parsed = parseWarningIssues(rawWarn);
                            return parsed.missingFields.length > 0 || parsed.isLowQuality ? (
                              <div className="mt-2 flex flex-wrap items-center gap-1">
                                {parsed.missingFields.map((f, idx) => (
                                  <span
                                    key={idx}
                                    className="rounded bg-rose-100 text-rose-800 text-[10px] font-bold px-2 py-0.5"
                                  >
                                    Missing: {f}
                                  </span>
                                ))}
                                {parsed.isLowQuality && (
                                  <span className="rounded bg-amber-100 text-amber-900 text-[10px] font-bold px-2 py-0.5">
                                    Low Resolution (&lt;300 DPI)
                                  </span>
                                )}
                              </div>
                            ) : null;
                          })()}
                      </div>
                    </div>

                    {/* Status & Actions */}
                    <div className="flex items-center justify-between sm:justify-end gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0">
                      {hasAction ? (
                        <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-800">
                          {t3(portalLang, 'Action Required', 'Korrektur', 'إجراء مطلوب')}
                        </span>
                      ) : doc.status === 'approved' ? (
                        <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                          {t3(portalLang, 'Approved', 'Freigegeben', 'معتمد')}
                        </span>
                      ) : doc.status === 'processing' ? (
                        <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-700">
                          {t3(portalLang, 'Processing', 'Verarbeitung', 'معالجة')}
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                          {t3(portalLang, 'In Review', 'In Prüfung', 'مراجعة')}
                        </span>
                      )}

                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          className="rounded-xl min-h-[36px] px-2.5 text-xs font-bold"
                          onClick={() => setPreviewDoc(doc)}
                          icon={<Eye className="size-3.5" />}
                        >
                          {t3(portalLang, 'Inspect', 'Details', 'معاينة')}
                        </Button>

                        {deletionStatus.canDelete ? (
                          <Button
                            variant="outline"
                            size="sm"
                            className="rounded-xl min-h-[36px] px-2.5 text-xs border-rose-200 text-rose-700 hover:bg-rose-50"
                            onClick={() => void handleDeleteMonthlyDoc(doc)}
                            icon={<Trash2 className="size-3.5 text-rose-600" />}
                            title={
                              deletionStatus.formattedRemaining
                                ? `${t3(portalLang, 'Delete within 30m window', 'Löschen im 30m-Fenster', 'حذف خلال 30 دقيقة')} (${deletionStatus.formattedRemaining})`
                                : undefined
                            }
                          >
                            {t3(portalLang, 'Delete', 'Löschen', 'حذف')}
                          </Button>
                        ) : (
                          <span
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-400 cursor-not-allowed"
                            title={t3(
                              portalLang,
                              'Locked after 30 minutes. Contact FinTax to remove.',
                              'Nach 30 Minuten gesperrt. Bitte FinTax kontaktieren.',
                              'مغلق بعد 30 دقيقة. تواصل مع FinTax.',
                            )}
                          >
                            <Lock className="size-3" />
                          </span>
                        )}

                        {hasAction && (
                          <Button
                            variant="primary"
                            size="sm"
                            className="rounded-xl min-h-[36px] px-3 text-xs bg-rose-600 hover:bg-rose-700 text-white font-bold"
                            onClick={() => setCorrectionModalDoc(doc)}
                            icon={<UploadCloud className="size-3.5" />}
                          >
                            {t3(portalLang, 'Fix', 'Ersetzen', 'إصلاح')}
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Inspect Document Modal (Bottom Sheet on Mobile, Centered Card on Desktop) */}
      <AnimatePresence>
        {previewDoc && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              className="relative w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4 max-h-[88vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                    <FileText className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="m-0 text-sm font-extrabold text-slate-900 truncate">
                      {previewDoc.name}
                    </h3>
                    <p className="m-0 text-[11px] text-slate-500">
                      {previewDoc.category.replace(/_/g, ' ')} ·{' '}
                      {(previewDoc.sizeBytes / 1024).toFixed(1)} KB
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">
                    Counterparty
                  </span>
                  <p className="m-0 mt-0.5 font-bold text-slate-900 truncate">
                    {previewDoc.fields.counterparty || 'Not specified'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">
                    Document Date
                  </span>
                  <p className="m-0 mt-0.5 font-bold text-slate-900">
                    {previewDoc.fields.documentDate || 'N/A'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">
                    Reference #
                  </span>
                  <p className="m-0 mt-0.5 font-bold text-slate-900 font-mono">
                    {previewDoc.fields.reference || 'None'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">
                    Gross Amount
                  </span>
                  <p className="m-0 mt-0.5 font-extrabold text-teal-800">
                    {previewDoc.fields.grossAmount ? `€${previewDoc.fields.grossAmount}` : 'N/A'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">
                    VAT Rate & Amount
                  </span>
                  <p className="m-0 mt-0.5 font-bold text-slate-900">
                    {previewDoc.fields.vatRate
                      ? `${previewDoc.fields.vatRate}% (€${previewDoc.fields.vatAmount || '0.00'})`
                      : 'N/A'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">
                    SKR03 Booking
                  </span>
                  <p className="m-0 mt-0.5 font-mono font-bold text-indigo-700">
                    {previewDoc.fields.debitAccount
                      ? `S: ${previewDoc.fields.debitAccount} / H: ${previewDoc.fields.creditAccount}`
                      : 'N/A'}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewDoc(null)}
                  className="rounded-xl text-xs"
                >
                  {t3(portalLang, 'Close', 'Schließen', 'إغلاق')}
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
                    {t3(portalLang, 'Replace Document', 'Ersetzen', 'استبدال')}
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