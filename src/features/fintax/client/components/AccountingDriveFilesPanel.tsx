'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  FolderOpen,
  Loader2,
  Lock,
  Receipt,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  UploadCloud,
  Users,
} from 'lucide-react';
import {
  checkClientDeletionWindow,
  deleteAccountingDriveFile,
  getAccountingCsvExports,
  getAccountingDriveFiles,
  getDriveSyncStatus,
  uploadAccountingDriveFile,
  type DriveFile,
} from '@/services/driveFiles';
import { openProtectedFile } from '../api/portalApi';
import { useDemoDocumentsStore } from '@/stores/demoDocumentsStore';
import { readDemoSession } from '@/features/fintax/shared/demoAuth';
import { parseWarningIssues } from '@/services/paddleOcr';
import safeStorage from '@/lib/safeStorage';

export type PanelCategory = 'formation' | 'payroll' | 'accounting' | 'correspondence' | 'all' | 'action';

export interface CategoryCounts {
  all: number;
  formation: number;
  payroll: number;
  accounting: number;
  correspondence: number;
}

interface AccountingDriveFilesPanelProps {
  clientFolder: string;
  category?: PanelCategory | string;
  search?: string;
  isAdmin?: boolean;
  onCountChange?: (count: number | null) => void;
  onCategoryCountsChange?: (counts: CategoryCounts) => void;
  onFilesChange?: (files: DriveFile[]) => void;
  onSwitchCategory?: (category: PanelCategory) => void;
  onBackToDashboard?: () => void;
  onOpenUploadWizard?: (area: 'formation' | 'payroll' | 'accounting' | 'correspondence') => void;
  onReplaceDocument?: (doc: any) => void;
}

interface AreaInfo {
  id: 'formation' | 'payroll' | 'accounting' | 'correspondence';
  title: string;
  backendCategory: string;
  icon: typeof Building2;
  options: string[];
  emptyText: string;
}

const AREA_DEFINITIONS: Record<'formation' | 'payroll' | 'accounting' | 'correspondence', AreaInfo> = {
  formation: {
    id: 'formation',
    title: 'Formation',
    backendCategory: 'Formation',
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
    emptyText: 'No Formation documents uploaded yet.',
  },
  payroll: {
    id: 'payroll',
    title: 'Payroll',
    backendCategory: 'Payroll',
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
    emptyText: 'No Payroll files uploaded yet.',
  },
  accounting: {
    id: 'accounting',
    title: 'Accounting',
    backendCategory: 'Accounting',
    icon: Receipt,
    options: [
      'Bank statements',
      'Cash Statement',
    ],
    emptyText: 'No Accounting files uploaded yet.',
  },
  correspondence: {
    id: 'correspondence',
    title: 'Correspondence',
    backendCategory: 'Correspondence',
    icon: FolderOpen,
    options: [
      'Letters from authorities',
      'Contracts / lease agreements',
      'Other documents',
    ],
    emptyText: 'No Correspondence documents uploaded yet.',
  },
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatFileDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString();
}

function filePeriod(file: DriveFile): string {
  return file.is_csv || file.month === null
    ? `CSVs · ${file.year}`
    : `${String(file.month).padStart(2, '0')} · ${file.year}`;
}

export function inferDocumentType(file: DriveFile): string {
  if (file.document_type && file.document_type !== 'Document') {
    return file.document_type;
  }
  const lower = file.filename.toLowerCase();
  // Formation
  if (lower.includes('pass') || lower.includes('ausweis') || lower.includes('id_') || lower.includes('id-') || lower.includes('id card')) {
    return 'ID card / Passport';
  }
  if (lower.includes('gewerbe') || lower.includes('business_reg')) {
    return 'Business registration';
  }
  if (lower.includes('handelsregister') || lower.includes('register')) {
    return 'Commercial register extract';
  }
  if (lower.includes('satzung') || lower.includes('articles')) {
    return 'Articles of association';
  }
  if (lower.includes('steuer') || lower.includes('tax')) {
    return 'Tax number';
  }
  if (lower.includes('iban') || lower.includes('bank details') || lower.includes('bankverbindung')) {
    return 'Bank details (IBAN)';
  }
  if (lower.includes('sozial') || lower.includes('social security')) {
    return 'Social security documents';
  }
  // Accounting
  if (lower.includes('kasse') || lower.includes('cash')) {
    return 'Cash Statement';
  }
  if (lower.includes('konto') || lower.includes('bank') || lower.includes('auszug') || lower.includes('statement')) {
    return 'Bank statements';
  }
  // Payroll
  if (lower.includes('lohn') || lower.includes('gehalt') || lower.includes('payslip') || lower.includes('salary')) {
    return 'Payslips';
  }
  if (lower.includes('report') || lower.includes('bericht') || lower.includes('journal')) {
    return 'Payroll Reports';
  }
  // Correspondence
  if (lower.includes('brief') || lower.includes('letter') || lower.includes('bescheid') || lower.includes('amt') || lower.includes('behorde')) {
    return 'Letters from authorities';
  }
  if (lower.includes('vertrag') || lower.includes('contract') || lower.includes('lease') || lower.includes('miet')) {
    return 'Contracts / lease agreements';
  }
  if (file.is_csv) {
    return 'DATEV CSV';
  }
  return file.document_type || 'Document';
}

export function getCategoryBadge(category: string) {
  const norm = (category || '').toLowerCase();
  if (norm.includes('formation') || norm.includes('company')) {
    return {
      label: 'Formation',
      icon: Building2,
      className: 'bg-amber-50 text-amber-800 border-amber-200/90',
    };
  }
  if (norm.includes('payroll')) {
    return {
      label: 'Payroll',
      icon: Users,
      className: 'bg-emerald-50 text-emerald-800 border-emerald-200/90',
    };
  }
  if (norm.includes('correspondence') || norm.includes('letter')) {
    return {
      label: 'Correspondence',
      icon: FolderOpen,
      className: 'bg-purple-50 text-purple-800 border-purple-200/90',
    };
  }
  return {
    label: 'Accounting',
    icon: Receipt,
    className: 'bg-sky-50 text-sky-800 border-sky-200/90',
  };
}

export default function AccountingDriveFilesPanel({
  clientFolder,
  category = 'accounting',
  search = '',
  isAdmin = false,
  onCountChange,
  onCategoryCountsChange,
  onFilesChange,
  onSwitchCategory,
  onBackToDashboard,
  onOpenUploadWizard,
  onReplaceDocument,
}: AccountingDriveFilesPanelProps) {
  const isAll = category === 'all';
  const isActionOnly = category === 'action';

  const resolvedCategoryKey: 'formation' | 'payroll' | 'accounting' | 'correspondence' =
    category === 'formation' || category === 'payroll' || category === 'correspondence'
      ? category
      : 'accounting';

  const [activeAreaKey, setActiveAreaKey] = useState<'formation' | 'payroll' | 'accounting' | 'correspondence'>(resolvedCategoryKey);

  useEffect(() => {
    if (category === 'formation' || category === 'payroll' || category === 'correspondence' || category === 'accounting') {
      setActiveAreaKey(category);
    }
  }, [category]);

  const activeAreaDef = AREA_DEFINITIONS[activeAreaKey];
  const [selectedDocType, setSelectedDocType] = useState<string | null>(null);
  const [filterDocType, setFilterDocType] = useState<string>('all');

  // When active area or category changes, reset selected document type and filter (show all, no doc type pre-selected)
  useEffect(() => {
    setSelectedDocType(null);
    setFilterDocType('all');
  }, [activeAreaKey, category]);

  const [allFiles, setAllFiles] = useState<DriveFile[]>(() => {
    try {
      const raw = safeStorage.getItem(`fintax-drive-files-${clientFolder || 'default'}`);
      if (raw) {
        const parsed = JSON.parse(raw) as DriveFile[];
        return parsed.filter((f) => !f.is_csv);
      }
    } catch {}
    return [];
  });
  const [loading, setLoading] = useState(() => allFiles.length === 0);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reuploadTargetFile, setReuploadTargetFile] = useState<DriveFile | null>(null);
  const [csvFiles, setCsvFiles] = useState<DriveFile[]>([]);
  const [driveStatus, setDriveStatus] = useState<{ connected: boolean; error: string | null; pending_local_count: number } | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const reuploadInputRef = useRef<HTMLInputElement>(null);

  // Load all files from Drive once; switching categories filters in memory (0ms delay)
  const loadFiles = useCallback(async () => {
    if (!clientFolder?.trim()) {
      setAllFiles([]);
      setCsvFiles([]);
      setError('File storage is not configured for this client account.');
      setLoading(false);
      return;
    }
    if (allFiles.length === 0) setLoading(true);
    setError('');
    try {
      const [result, csvResult, statusResult] = await Promise.all([
        getAccountingDriveFiles(clientFolder, 'all', { allowLocalFallback: false }),
        clientFolder ? getAccountingCsvExports(clientFolder).catch(() => [] as DriveFile[]) : Promise.resolve([] as DriveFile[]),
        getDriveSyncStatus().catch(() => null),
      ]);
      const scopedFiles = result.filter((f) => {
        if (f.is_csv) return false;
        if (clientFolder && f.client_folder && f.client_folder.toLowerCase() !== clientFolder.toLowerCase()) return false;
        return true;
      });
      setAllFiles(scopedFiles);
      setCsvFiles(csvResult);
      if (statusResult) setDriveStatus(statusResult);
      onFilesChange?.(scopedFiles);
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : '';
      setError(msg || 'Could not load client files from the live service.');
    } finally {
      setLoading(false);
    }
  }, [clientFolder]);

  useEffect(() => {
    void loadFiles();
  }, [loadFiles]);

  useEffect(() => {
    let followUpTimer: ReturnType<typeof setTimeout> | null = null;
    const handleFilesChanged = (e: Event) => {
      const customEvt = e as CustomEvent;
      if (!customEvt.detail?.clientFolder || customEvt.detail.clientFolder === clientFolder) {
        void loadFiles();
        if (customEvt.detail?.action === 'upload') {
          if (followUpTimer) clearTimeout(followUpTimer);
          followUpTimer = setTimeout(() => {
            void loadFiles();
          }, 5000);
        }
      }
    };
    window.addEventListener('fintax-drive-files-changed', handleFilesChanged);
    return () => {
      if (followUpTimer) clearTimeout(followUpTimer);
      window.removeEventListener('fintax-drive-files-changed', handleFilesChanged);
    };
  }, [clientFolder, loadFiles]);

  // Compute category counts once from in-memory allFiles
  const categoryCounts = useMemo<CategoryCounts>(() => {
    let formationCount = 0;
    let payrollCount = 0;
    let accountingCount = 0;
    let correspondenceCount = 0;

    for (const f of allFiles) {
      const c = (f.category || '').toLowerCase();
      if (c.includes('formation') || c.includes('company')) formationCount++;
      else if (c.includes('payroll')) payrollCount++;
      else if (c.includes('correspondence') || c.includes('letter')) correspondenceCount++;
      else accountingCount++;
    }

    return {
      all: allFiles.length,
      formation: formationCount,
      payroll: payrollCount,
      accounting: accountingCount,
      correspondence: correspondenceCount,
    };
  }, [allFiles]);

  useEffect(() => {
    onCategoryCountsChange?.(categoryCounts);
  }, [categoryCounts, onCategoryCountsChange]);

  useEffect(() => {
    const current = isAll ? categoryCounts.all : (categoryCounts[activeAreaKey] ?? categoryCounts.all);
    onCountChange?.(current);
  }, [isAll, activeAreaKey, categoryCounts, onCountChange]);

  const allDemoDocs = useDemoDocumentsStore((s) => s.documents);

  const filteredAreaFiles = useMemo(() => {
    if (isActionOnly) {
      return allFiles.filter((f) => {
        const match = isAdmin
          ? allDemoDocs.find((d) => d.id === f.id || (d.name && d.name.toLowerCase() === f.filename.toLowerCase()))
          : undefined;
        return Boolean(f.warning) || (match && ['action_required', 'needs_information', 'rejected', 'password_required'].includes(match.status));
      });
    }
    if (isAll) return allFiles;
    return allFiles.filter((f) => {
      const c = (f.category || '').toLowerCase();
      if (activeAreaKey === 'formation') return c.includes('formation') || c.includes('company');
      if (activeAreaKey === 'payroll') return c.includes('payroll');
      if (activeAreaKey === 'correspondence') return c.includes('correspondence') || c.includes('letter');
      return c.includes('accounting') || (!c.includes('formation') && !c.includes('payroll') && !c.includes('correspondence'));
    });
  }, [allFiles, isAll, isActionOnly, activeAreaKey, allDemoDocs, isAdmin]);

  // Visible files filtered by Category, Document Type selection, and Search query
  const visibleFiles = useMemo(() => {
    let result = filteredAreaFiles;

    // 1. Filter by selected document type (if not 'all')
    if (!isAll && filterDocType !== 'all') {
      result = result.filter((file) => {
        const inferred = inferDocumentType(file);
        return inferred.toLowerCase() === filterDocType.toLowerCase();
      });
    }

    // 2. Filter by search query
    const query = search.trim().toLowerCase();
    if (query) {
      result = result.filter((file) => {
        const filename = file.filename.toLowerCase();
        const docType = inferDocumentType(file).toLowerCase();
        const categoryName = file.category.toLowerCase();
        const period = filePeriod(file).toLowerCase();

        // Direct matching
        if (filename.includes(query) || docType.includes(query) || categoryName.includes(query) || period.includes(query)) {
          return true;
        }

        // German/English synonyms matching
        const isBankSearch = ['bank', 'konto', 'statement', 'auszug'].some((kw) => query.includes(kw));
        if (isBankSearch && (filename.includes('konto') || filename.includes('bank') || docType.includes('bank'))) {
          return true;
        }

        const isCashSearch = ['cash', 'kasse', 'bar'].some((kw) => query.includes(kw));
        if (isCashSearch && (filename.includes('kasse') || filename.includes('cash') || docType.includes('cash'))) {
          return true;
        }

        const isPassSearch = ['passport', 'pass', 'ausweis', 'id'].some((kw) => query.includes(kw));
        if (isPassSearch && (filename.includes('pass') || filename.includes('ausweis') || filename.includes('id') || docType.includes('passport'))) {
          return true;
        }

        const isPayrollSearch = ['payroll', 'salary', 'lohn', 'gehalt', 'payslip'].some((kw) => query.includes(kw));
        if (isPayrollSearch && (filename.includes('lohn') || filename.includes('gehalt') || filename.includes('payslip') || docType.includes('payslip'))) {
          return true;
        }

        return false;
      });
    }

    return result;
  }, [filteredAreaFiles, isAll, filterDocType, search]);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError('');
    setNotice('');
    setUploading(true);
    const docTypeToUpload = selectedDocType || activeAreaDef.options[0];
    try {
      const res = await uploadAccountingDriveFile(
        file,
        clientFolder,
        activeAreaDef.backendCategory,
        docTypeToUpload,
        undefined,
        { allowLocalFallback: false, createDemoOcrRecord: isAdmin },
      );

      if (res.warning) {
        setError(`⚠️ Notice: ${res.warning}. If uploaded by mistake, please delete it or click Re-upload.`);
      } else {
        setNotice(`✅ "${file.name}" uploaded successfully as "${docTypeToUpload}".`);
      }

      if (isAdmin) {
        try {
          useDemoDocumentsStore.getState().addDocument({
          id: res.id,
          name: res.filename,
          sizeBytes: res.size_bytes,
          category: (activeAreaKey === 'formation'
            ? 'company_formation'
            : activeAreaKey === 'payroll'
            ? 'payroll'
            : activeAreaKey === 'correspondence'
            ? 'correspondence'
            : 'bank_statement') as any,
          area: activeAreaKey,
          documentType: docTypeToUpload,
          status: res.warning ? ('action_required' as any) : ('approved' as any),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          clientId: (typeof window !== 'undefined' ? readDemoSession()?.email : null) || clientFolder,
          sample: false,
          note: res.warning ? `Mismatch notice: ${res.warning}` : docTypeToUpload,
          validationWarnings: res.warning ? [res.warning] : [],
          clientRequest: res.warning ? { reason: res.warning, createdAt: new Date().toISOString() } : undefined,
          fields: {
            documentDate: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`,
            description: docTypeToUpload,
          },
          } as any);
        } catch (storeErr) {
          console.warn('Could not mirror file to demo store:', storeErr);
        }
      }

      await loadFiles();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleReuploadChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const newFile = event.target.files?.[0];
    event.target.value = '';
    if (!newFile || !reuploadTargetFile) return;

    const oldFileId = reuploadTargetFile.id;
    const oldFileName = reuploadTargetFile.filename;
    const docTypeToUse = reuploadTargetFile.document_type || selectedDocType || activeAreaDef.options[0];

    setError('');
    setNotice('');
    setUploading(true);
    try {
      // 1. Upload new replacement file to Drive
      const res = await uploadAccountingDriveFile(
        newFile,
        clientFolder,
        activeAreaDef.backendCategory,
        docTypeToUse,
        { year: reuploadTargetFile.year, month: reuploadTargetFile.month ?? undefined },
        { allowLocalFallback: false, createDemoOcrRecord: isAdmin }
      );

      // 2. Delete the old wrong file from Drive
      try {
        await deleteAccountingDriveFile(oldFileId);
      } catch (delErr) {
        console.warn('Could not remove old file during replacement:', delErr);
      }

      setNotice(`✅ "${oldFileName}" was replaced with "${newFile.name}" as "${docTypeToUse}".`);

      if (isAdmin) {
        try {
          useDemoDocumentsStore.getState().deleteDocument(oldFileId);
          useDemoDocumentsStore.getState().addDocument({
          id: res.id,
          name: res.filename,
          sizeBytes: res.size_bytes,
          category: (activeAreaKey === 'formation'
            ? 'company_formation'
            : activeAreaKey === 'payroll'
            ? 'payroll'
            : activeAreaKey === 'correspondence'
            ? 'correspondence'
            : 'bank_statement') as any,
          area: activeAreaKey,
          documentType: docTypeToUse,
          status: res.warning ? ('action_required' as any) : ('approved' as any),
          validationWarnings: res.warning ? [res.warning] : [],
          clientRequest: res.warning ? { reason: res.warning, createdAt: new Date().toISOString() } : undefined,
          note: res.warning ? `Mismatch notice: ${res.warning}` : docTypeToUse,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          clientId: (typeof window !== 'undefined' ? readDemoSession()?.email : null) || clientFolder,
          sample: false,
          fields: {
            documentDate: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`,
            description: docTypeToUse,
          },
          } as any);
        } catch (storeErr) {
          console.warn('Store update notice:', storeErr);
        }
      }

      await loadFiles();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Re-upload failed.');
    } finally {
      setUploading(false);
      setReuploadTargetFile(null);
    }
  };

  const handleDelete = async (fileId: string, fileName: string) => {
    // 4-hour client deletion window rule
    const targetFile = allFiles.find((f) => f.id === fileId);
    if (!isAdmin && targetFile) {
      const windowStatus = checkClientDeletionWindow(targetFile.uploaded_at);
      if (!windowStatus.canDelete) {
        setError(
          windowStatus.reason ||
            'Deletion window expired: Clients may only delete documents within 30 minutes of upload. Please contact your accountant or administrator to delete this document.'
        );
        return;
      }
    }

    const confirmed = window.confirm(
      `Delete "${fileName}"? This will permanently remove the file from Google Drive.`
    );
    if (!confirmed) return;

    setDeletingId(fileId);
    setError('');
    setNotice('');
    try {
      await deleteAccountingDriveFile(fileId, isAdmin ? 'admin' : 'client');
      setNotice(`"${fileName}" was deleted successfully.`);
      setAllFiles((prev) => prev.filter((f) => f.id !== fileId));
      // Also delete from demoDocumentsStore if present
      try {
        useDemoDocumentsStore.getState().deleteDocument(fileId);
      } catch (storeErr) {
        console.warn('Could not remove file from demo store:', storeErr);
      }
      await loadFiles();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Delete failed.');
    } finally {
      setDeletingId(null);
    }
  };

  const AreaIcon = activeAreaDef.icon;

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.csv,.xlsx,.xls,.doc,.docx,.png,.jpg,.jpeg,.txt,.zip"
        className="sr-only"
        onChange={(event) => void handleFileChange(event)}
        aria-label="Choose a file to upload to Drive"
      />

      <input
        ref={reuploadInputRef}
        type="file"
        accept=".pdf,.csv,.xlsx,.xls,.doc,.docx,.png,.jpg,.jpeg,.txt,.zip"
        className="sr-only"
        onChange={(event) => void handleReuploadChange(event)}
        aria-label="Choose a replacement file to re-upload"
      />

      {/* Top Header */}
      <div className="flex flex-col gap-3 border-b border-slate-100 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {onBackToDashboard && (
              <button
                type="button"
                onClick={onBackToDashboard}
                className="mr-1 grid size-8 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                aria-label="Back to dashboard"
              >
                <ArrowLeft className="size-4" />
              </button>
            )}
            {isActionOnly ? (
              <AlertTriangle className="size-4 shrink-0 text-rose-600" />
            ) : isAll ? (
              <FolderOpen className="size-4 shrink-0 text-[#0B7F99]" />
            ) : (
              <AreaIcon className="size-4 shrink-0 text-[#2B79D4]" />
            )}
            <h4 className="text-sm font-bold text-slate-900">
              {isActionOnly
                ? 'Action Required Documents'
                : isAll
                ? 'All Vault Documents'
                : `${activeAreaDef.title} files`}
            </h4>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                isActionOnly ? 'bg-rose-100 text-rose-800 font-bold' : 'bg-sky-50 text-sky-800'
              }`}
            >
              {visibleFiles.length}
            </span>
          </div>
          <p className="mt-1 truncate text-xs text-slate-500">
            {isActionOnly ? (
              'Documents requiring your immediate attention, re-upload, or correction'
            ) : isAll ? (
              'All business documents stored in Google Drive across all categories'
            ) : (
              <>
                Drive folder: <span className="font-mono text-slate-700">{clientFolder}</span> · Category:{' '}
                <span className="font-semibold text-slate-700">{activeAreaDef.backendCategory}</span>
              </>
            )}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void loadFiles()}
            disabled={loading || uploading}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {/* Upload actions only shown for specific categories, NEVER in 'All' view */}
          {!isAll && onOpenUploadWizard && (
            <button
              type="button"
              onClick={() => onOpenUploadWizard(activeAreaKey)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 text-xs font-bold text-sky-800 hover:bg-sky-100 transition shadow-xs cursor-pointer"
            >
              <Sparkles className="size-3.5 text-[#0B7F99]" />
              Intake Wizard
            </button>
          )}

          {!isAll && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[#0B7F99] px-3.5 text-xs font-bold text-white hover:bg-[#096A80] disabled:cursor-not-allowed disabled:opacity-60 shadow-xs active:scale-95 transition cursor-pointer"
            >
              {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <UploadCloud className="size-3.5" />}
              {uploading ? 'Uploading…' : `Upload to ${activeAreaDef.title}`}
            </button>
          )}
        </div>
      </div>

      {/* 2. TYPE OF DOCUMENTS Selector & Filter - Only rendered when a specific category is selected, NEVER in 'All' */}
      {!isAll && (
        <div className="border-b border-slate-100 bg-[#F8FBFE] p-3 sm:p-4 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
            <div>
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  2. Type of Documents ({activeAreaDef.title.toUpperCase()})
                </label>
                {filterDocType !== 'all' && (
                  <span className="rounded-full bg-sky-100 text-[#0B7F99] px-2 py-0.5 text-[10px] font-bold">
                    Filtering: {filterDocType}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Click a document type to filter files below, or choose a type for upload
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setSelectedDocType(null);
                  setFilterDocType('all');
                }}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                  filterDocType === 'all'
                    ? 'bg-[#0B7F99] text-white shadow-xs'
                    : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                All {activeAreaDef.title} ({filteredAreaFiles.length})
              </button>
              <span className="text-[11px] text-slate-500">
                Selected for upload:{' '}
                <span className="font-bold text-[#0B7F99]">
                  {selectedDocType || `${activeAreaDef.options[0]} (default)`}
                </span>
              </span>
            </div>
          </div>

          {/* Options grid with radio buttons matching user screenshot and showing real count */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
            {activeAreaDef.options.map((option) => {
              const count = filteredAreaFiles.filter((f) => inferDocumentType(f).toLowerCase() === option.toLowerCase()).length;
              const isFilterActive = filterDocType === option;

              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => {
                    // Single click selects this type and filters immediately; clicking again resets to all
                    if (filterDocType === option) {
                      setSelectedDocType(null);
                      setFilterDocType('all');
                    } else {
                      setSelectedDocType(option);
                      setFilterDocType(option);
                    }
                  }}
                  className={`group flex min-w-0 items-center justify-between gap-1.5 rounded-xl border p-2 sm:p-2.5 text-left transition-all cursor-pointer min-h-[44px] ${
                    isFilterActive
                      ? 'border-2 border-[#1E88E5] bg-sky-50/50 text-slate-900 font-bold shadow-xs'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50/70'
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-1.5 truncate">
                    <span className={`text-[11px] sm:text-xs leading-tight truncate ${isFilterActive ? 'font-bold text-slate-900' : 'font-medium text-slate-700'}`}>
                      {option}
                    </span>
                    <span className="rounded-full bg-slate-100 text-slate-600 px-1.5 py-0.2 text-[10px] font-semibold">
                      {count}
                    </span>
                  </div>
                  <span
                    className={`flex size-4.5 shrink-0 items-center justify-center rounded-full border-2 transition-all ${
                      isFilterActive
                        ? 'border-[#1E88E5] bg-transparent'
                        : 'border-slate-300 bg-transparent group-hover:border-slate-400'
                    }`}
                  >
                    {isFilterActive && <span className="size-2 rounded-full bg-[#1E88E5]" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Alerts */}
      {driveStatus && !driveStatus.connected && (
        <div role="status" className="m-3 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 sm:m-4">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
          <div className="min-w-0 flex-1 leading-relaxed">
            <p className="font-bold">Google Drive sync paused (OAuth token expired or revoked)</p>
            <p className="mt-0.5 text-amber-800">
              Your uploaded PDFs and generated DATEV CSVs are safely stored locally ({driveStatus.pending_local_count} pending sync). Refresh <code className="font-mono">GOOGLE_REFRESH_TOKEN</code> via <code className="font-mono">backend/app/get_refresh_token.py</code> to push them to Google Drive.
            </p>
          </div>
        </div>
      )}
      {error && (
        <div role="alert" className="m-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 sm:m-4">
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-rose-600" />
          <div className="min-w-0 flex-1 leading-relaxed">
            <span className="font-semibold">{error}</span>
          </div>
        </div>
      )}
      {notice && (
        <div role="status" className="m-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 sm:m-4">
          <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}
      {(isAll || activeAreaKey === 'accounting') && csvFiles.length > 0 && (
        <div className="mx-3 my-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 sm:mx-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-emerald-950">Generated DATEV CSV Exports (`00_CSV`) · {csvFiles.length}</p>
              <p className="text-[11px] text-emerald-800">Verified with PaddleOCR + Cloud AI SKR 03 accounting rules</p>
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {csvFiles.slice(0, 6).map((csvFile) => (
              <button
                key={csvFile.id}
                type="button"
                onClick={() => void openProtectedFile({ fileId: csvFile.id, filename: csvFile.filename, download: true })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100/70 transition shadow-2xs cursor-pointer"
              >
                <Download className="size-3.5 text-emerald-700" />
                <span className="max-w-[220px] truncate">{csvFile.filename}</span>
                <span className="text-[10px] text-emerald-700">({formatFileSize(csvFile.size_bytes)})</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* File List */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 p-8 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Loading files from Drive…
        </div>
      ) : visibleFiles.length === 0 ? (
        <div className="p-8 text-center">
          <FolderOpen className="mx-auto size-8 text-slate-300" />
          <p className="mt-2 text-sm font-semibold text-slate-700">
            {search.trim()
              ? `No files match "${search}" in ${isAll ? 'all documents' : activeAreaDef.title}.`
              : filterDocType !== 'all'
              ? `No files of type "${filterDocType}" in ${activeAreaDef.title}.`
              : isAll
              ? 'No documents stored in Google Drive.'
              : activeAreaDef.emptyText}
          </p>
          <div className="mt-3 flex items-center justify-center gap-2 flex-wrap">
            {filterDocType !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setSelectedDocType(null);
                  setFilterDocType('all');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition shadow-xs cursor-pointer"
              >
                Show all {activeAreaDef.title} documents ({filteredAreaFiles.length})
              </button>
            )}
            {search.trim() && !isAll && onSwitchCategory && (
              <button
                type="button"
                onClick={() => onSwitchCategory('all')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B7F99] text-white px-3.5 py-1.5 text-xs font-bold hover:bg-[#096A80] transition shadow-xs cursor-pointer"
              >
                Search across All Vault Documents ({allFiles.length})
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {visibleFiles.map((file) => {
            const matchingDemoDoc = isAdmin
              ? allDemoDocs.find(
                  (d) => d.id === file.id || (d.name && d.name.toLowerCase() === file.filename.toLowerCase())
                )
              : undefined;
            const hasActionRequired =
              Boolean(file.warning) ||
              Boolean(
                matchingDemoDoc &&
                  ['action_required', 'needs_information', 'rejected', 'password_required'].includes(
                    matchingDemoDoc.status
                  )
              );
            const hasIssue = Boolean(hasActionRequired);
            const issueWarningText =
              file.warning ||
              matchingDemoDoc?.note ||
              matchingDemoDoc?.validationWarnings?.[0] ||
              'Action Required: Wrong category or mismatched document. Please delete or re-upload to the correct category.';
            const categoryBadge = getCategoryBadge(file.category);
            const docTypeLabel = inferDocumentType(file);

            return (
              <div
                key={file.id}
                className={`flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4 transition-colors ${
                  hasIssue ? 'bg-rose-50/40 hover:bg-rose-50/70 border-l-4 border-l-rose-500' : 'hover:bg-slate-50/70'
                }`}
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className={`grid size-10 shrink-0 place-items-center rounded-xl ${
                      hasIssue
                        ? 'bg-rose-100 text-rose-700 ring-2 ring-rose-200'
                        : categoryBadge.label === 'Formation'
                        ? 'bg-amber-100 text-[#C98A2C]'
                        : categoryBadge.label === 'Payroll'
                        ? 'bg-emerald-100 text-[#22864C]'
                        : categoryBadge.label === 'Correspondence'
                        ? 'bg-purple-100 text-purple-700'
                        : 'bg-sky-100 text-[#2B79D4]'
                    }`}
                  >
                    {hasIssue ? <AlertTriangle className="size-4" /> : <categoryBadge.icon className="size-4" />}
                  </span>

                  <div className="min-w-0 flex-1">
                    {/* Category & Document Type badges directly above filename */}
                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${categoryBadge.className}`}>
                        <categoryBadge.icon className="size-3" />
                        <span>{categoryBadge.label}</span>
                      </span>

                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 text-slate-800 border border-slate-200/90 px-2.5 py-0.5 text-[10px] font-bold">
                        🏷️ {docTypeLabel}
                      </span>

                      {hasIssue && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-800 border border-rose-300 px-2.5 py-0.5 text-[10px] font-bold">
                          <AlertTriangle className="size-3 text-rose-600" />
                          <span>
                            {issueWarningText.toLowerCase().includes('wrong category') || issueWarningText.toLowerCase().includes('mismatch')
                              ? 'Action Required: Wrong Category'
                              : 'Action Required: Re-upload Needed'}
                          </span>
                        </span>
                      )}
                    </div>

                    <p className="truncate text-sm font-bold text-slate-900" title={file.filename}>
                      {file.filename}
                    </p>

                    {/* Genuine Warning Notice Banner with Structured Missing Requirements */}
                    {hasIssue && (() => {
                      const parsed = parseWarningIssues(issueWarningText);
                      return (
                        <div className="mt-1.5 rounded-xl border border-rose-200 bg-rose-50/80 p-2.5 text-xs text-rose-900 leading-relaxed shadow-2xs space-y-1.5">
                          <div className="flex items-start gap-1.5">
                            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-rose-600" />
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-rose-950">{parsed.cleanMessage}</p>
                            </div>
                          </div>

                          {/* Visual Badges of specific missing requirements */}
                          {parsed.missingFields.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              <span className="text-[10px] font-bold text-rose-800 uppercase tracking-wide">Required:</span>
                              {parsed.missingFields.map((field, idx) => (
                                <span
                                  key={idx}
                                  className="inline-flex items-center gap-1 rounded-md bg-white border border-rose-300 text-rose-700 px-2 py-0.5 text-[10px] font-bold shadow-2xs"
                                >
                                  <span className="size-1.5 rounded-full bg-rose-500 animate-pulse" />
                                  {field}
                                </span>
                              ))}
                            </div>
                          )}

                          {parsed.isLowQuality && (
                            <div className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-300 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                              <span>⚠️ Low Resolution: Please upload a sharp scan (&ge;300 DPI)</span>
                            </div>
                          )}

                          <p className="text-[11px] text-rose-700 pt-0.5 font-medium">
                            Click <strong>Replace / Re-upload</strong> to see where these required fields must be on your document and upload the corrected file.
                          </p>
                        </div>
                      );
                    })()}

                    <p className="mt-1 text-xs text-slate-500">
                      {filePeriod(file)} <span className="px-1">·</span> {formatFileSize(file.size_bytes)}{' '}
                      <span className="px-1">·</span> {formatFileDate(file.uploaded_at)}
                    </p>
                  </div>
                </div>

                {/* Action Buttons: Re-upload (ONLY when OCR/validation flags an issue), View, Download, Delete */}
                <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-auto flex-wrap">
                  {/* Re-upload / Replace is shown ONLY when the file has an OCR / wrong-category / missing-details issue */}
                  {hasIssue && !file.is_csv && (
                    <button
                      type="button"
                      onClick={() => {
                        const docForModal: any = matchingDemoDoc || {
                          id: file.id,
                          name: file.filename,
                          category: file.category.toLowerCase() as any,
                          area: file.category.toLowerCase() as any,
                          documentType: docTypeLabel,
                          status: 'rejected' as const,
                          confidence: 0.95,
                          createdAt: file.uploaded_at,
                          sizeBytes: file.size_bytes,
                          validationWarnings: [issueWarningText],
                          clientRequest: {
                            reason: issueWarningText,
                            createdAt: file.uploaded_at,
                          },
                          note: issueWarningText,
                          fields: {
                            documentDate: '',
                            counterparty: '',
                            reference: '',
                            description: issueWarningText,
                            netAmount: '',
                            vatRate: '',
                            vatAmount: '',
                            grossAmount: '',
                            debitAccount: '',
                            creditAccount: '',
                          },
                        };

                        if (onReplaceDocument) {
                          onReplaceDocument(docForModal);
                        } else {
                          setReuploadTargetFile(file);
                          reuploadInputRef.current?.click();
                        }
                      }}
                      disabled={uploading}
                      title="Replace this document with the correct file"
                      className="inline-flex min-h-8 sm:min-h-9 items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-2.5 sm:px-3 text-xs font-bold transition shadow-xs cursor-pointer ring-2 ring-rose-200 active:scale-95"
                    >
                      <RotateCcw className={`size-3.5 ${uploading && reuploadTargetFile?.id === file.id ? 'animate-spin' : ''}`} />
                      <span>Replace / Re-upload</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void openProtectedFile({ fileId: file.id, filename: file.filename, download: false })}
                    className="inline-flex min-h-8 sm:min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 sm:px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                  >
                    <Eye className="size-3.5" /> View
                  </button>
                  <button
                    type="button"
                    onClick={() => void openProtectedFile({ fileId: file.id, filename: file.filename, download: true })}
                    className="inline-flex min-h-8 sm:min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 sm:px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                  >
                    <Download className="size-3.5" /> Download
                  </button>
                  {(() => {
                    const deletionStatus = isAdmin ? { canDelete: true, isExpired: false, formattedRemaining: undefined } : checkClientDeletionWindow(file.uploaded_at);
                    if (deletionStatus.canDelete) {
                      return (
                        <button
                          type="button"
                          onClick={() => void handleDelete(file.id, file.filename)}
                          disabled={deletingId === file.id}
                          title={
                            deletionStatus.formattedRemaining
                              ? `Delete within 4h window (${deletionStatus.formattedRemaining} left)`
                              : 'Delete permanently from Google Drive'
                          }
                          className="inline-flex min-h-8 sm:min-h-9 items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-2.5 sm:px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50 hover:border-rose-300 disabled:cursor-not-allowed disabled:opacity-50 transition cursor-pointer"
                        >
                          {deletingId === file.id ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="size-3.5 text-rose-600" />
                          )}
                          <span>{deletingId === file.id ? 'Deleting…' : 'Delete'}</span>
                          {deletionStatus.formattedRemaining && (
                            <span className="text-[10px] font-mono text-rose-600/90 bg-rose-50 px-1 py-0.2 rounded border border-rose-200">
                              {deletionStatus.formattedRemaining}
                            </span>
                          )}
                        </button>
                      );
                    }
                    return (
                      <div
                        className="inline-flex min-h-8 sm:min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 sm:px-3 text-xs font-medium text-slate-400 cursor-not-allowed select-none"
                        title="Deletion locked: Clients can only delete files within 30 minutes of upload. Contact your administrator or accountant to remove this file."
                      >
                        <Lock className="size-3.5 text-slate-400" />
                        <span>Locked (&gt;4h)</span>
                      </div>
                    );
                  })()}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

