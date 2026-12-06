'use client';

import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CalendarClock,
  Upload,
  ArrowLeft,
  Calendar,
  FileSpreadsheet,
  FolderOpen,
  UploadCloud,
  CheckCircle2,
  ListChecks,
  FileSearch,
  AlertCircle,
  Building2,
  Users,
  Receipt,
  Mail,
  Clock,
  ChevronRight,
  Sparkles,
  Search,
  X,
  Eye,
  Download,
  FileText,
  Plus,
  AlertTriangle,
  Tag,
  Filter,
  Check,
  Trash2,
  Loader2,
} from 'lucide-react';
import { Badge, Button } from '@/components/ui/primitives';
import {
  checkClientDeletionWindow,
  deleteAccountingDriveFile,
  getAccountingDriveFiles,
  uploadAccountingDriveFile,
  getBackendBaseUrl,
  type DriveFile,
} from '@/services/driveFiles';
import { ensureLiveEventsConnected } from '@/services/liveEvents';
import type { AssistantLanguage } from '../clientAssistant';
import type { DemoCategory, DemoDocument } from '../../shared/demoWorkflow';
import type { MonthlyPeriod } from '../../shared/storage/models';
import type { ClientDemoProfile } from '../../shared/clientDemoData';
import { t3 } from '../clientPageUtils';
import { portalText, usePortalLanguage } from '../../shared/portalLanguage';
import ClientMonthlyDashboard from '../components/ClientMonthlyDashboard';
import ClientUploadInterface, { type UploadAreaId } from '../components/ClientUploadInterface';
import ClientDocumentRegister from '../components/ClientDocumentRegister';
import ClientCorrectionModal from '../components/ClientCorrectionModal';
import ClientSettingsView from '../components/ClientSettingsView';
import AccountingDriveFilesPanel, { type CategoryCounts, inferDocumentType } from '../components/AccountingDriveFilesPanel';
import { useDemoDocumentsStore } from '@/stores/demoDocumentsStore';
import { readDemoSession } from '../../shared/demoAuth';
import safeStorage from '@/lib/safeStorage';

type DocumentFilter = 'all' | 'processing' | 'attention' | 'approved';
export type ClientArea = 'formation' | 'payroll' | 'accounting' | 'correspondence';
export type ClientDashboardTab = 'months' | 'upload' | 'documents' | 'tasks' | 'settings';

const ACCOUNTING_DRIVE_CLIENT_FOLDER = process.env.NEXT_PUBLIC_DRIVE_CLIENT_FOLDER?.trim() || '07_002_haris';

export const AREA_DOCUMENT_TYPES: Record<string, string[]> = {
  formation: [
    'ID card / Passport',
    'Business registration',
    'Commercial register extract',
    'Articles of association',
    'Tax number',
    'Bank details (IBAN)',
    'Social security documents',
    'Other',
  ],
  payroll: [
    'Payslips',
    'Payroll Reports',
    'Salary Certificates',
    'Overtime Records',
    'Allowances & Deductions',
    'WPS / SIF Files',
    'Final Settlement',
    'Others',
  ],
  accounting: [
    'Bank statements',
    'Cash Statement',
  ],
  correspondence: [
    'Letters from authorities',
    'Contracts / lease agreements',
    'Other documents',
  ],
};

interface ClientDashboardPageProps {
  activeClient: ClientDemoProfile;
  activeClientEmail: string;
  activeTab?: ClientDashboardTab;
  onTabChange?: (tab: ClientDashboardTab) => void;
  advisorFirm?: string;
  advisorId?: string;
  documents: DemoDocument[];
  clientPeriods?: MonthlyPeriod[];
  activePeriod?: MonthlyPeriod;
  periodReadOnly?: boolean;
  canFinishPeriod?: boolean;
  finishBlockers?: string[];
  language: AssistantLanguage;
  greeting: string;
  quotaWarning?: boolean;
  storageError?: string | null;
  documentFilter?: DocumentFilter;
  onDocumentFilterChange?: (filter: DocumentFilter) => void;
  onOpenDocuments?: () => void;
  onOpenUpload?: (area?: ClientArea, category?: DemoCategory) => void;
  onSelectPeriod?: (periodId: string) => void;
  onSetNotApplicable?: (periodId: string, key: string, reason: string, clientId: string, state: 'missing' | 'not_applicable') => void;
  onFinishPeriod?: () => void;
  onRespondToRequest?: (documentId: string, response: string) => void;
  onUploadReplacement?: (document: DemoDocument) => void;
  onUploadForRequest?: (document: DemoDocument) => void;
  clientFolder?: string;
  darkMode?: boolean;
  onToggleTheme?: () => void;
  onLanguageChange?: (lang: 'en' | 'de' | 'ar') => void;
  onOpenHelp?: () => void;
}

export default function ClientDashboardPage({
  activeClient,
  activeClientEmail,
  advisorFirm = 'FinTax Consulting',
  advisorId = '7',
  clientFolder,
  documents: allDocuments,
  clientPeriods = [],
  activePeriod,
  onSelectPeriod,
  onFinishPeriod,
  language,
  greeting,
  activeTab: activeTabProp,
  onTabChange: onTabChangeProp,
  darkMode,
  onToggleTheme,
  onLanguageChange,
  onOpenHelp,
}: ClientDashboardPageProps) {
  const session = typeof window !== 'undefined' ? readDemoSession() : null;
  const resolvedClientFolder = useMemo(() => {
    if (clientFolder && clientFolder.trim()) return clientFolder.trim();
    if (session?.clientFolder && session.clientFolder.trim()) return session.clientFolder.trim();

    // If logged in as client, strictly isolate to their own folder and never default to other clients
    if (session?.role === 'client') {
      const adv = (session.advisorId || advisorId || '07').replace(/^0+/, '').padStart(2, '0');
      const normEmail = (activeClientEmail || session.email || '').toLowerCase().trim();
      const normUser = (session.userName || activeClient.name || activeClient.company || 'client').toLowerCase().replace(/[^a-z0-9]/g, '_');
      // Only legacy demo uses 07_002_haris
      if (normEmail === 'client@fintax.demo' || normUser.includes('muster') || normUser.includes('haris')) {
        return '07_002_haris';
      }
      return `${adv}_005_${normUser}`;
    }

    return process.env.NEXT_PUBLIC_DRIVE_CLIENT_FOLDER?.trim() || '07_002_haris';
  }, [clientFolder, session, advisorId, activeClientEmail, activeClient]);
  const [internalTab, setInternalTab] = useState<ClientDashboardTab>('months');
  const activeTab = activeTabProp ?? internalTab;
  const handleTabChange = (tab: ClientDashboardTab) => {
    setInternalTab(tab);
    onTabChangeProp?.(tab);
  };

  useEffect(() => {
    if (activeTabProp) {
      setInternalTab(activeTabProp);
    }
  }, [activeTabProp]);

  const [dashboardView, setDashboardView] = useState<'monthly' | 'categories'>('categories');
  const [selectedUploadArea, setSelectedUploadArea] = useState<UploadAreaId>('accounting');

  const updateDocument = useDemoDocumentsStore((state) => state.updateDocument);
  const addDocument = useDemoDocumentsStore((state) => state.addDocument);
  const deleteDocument = useDemoDocumentsStore((state) => state.deleteDocument);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);

  const handleDeleteDoc = async (docId: string, docName: string) => {
    // 30-minute client deletion window rule
    const existingDoc = clientDocs.find((d) => d.id === docId);
    if (existingDoc) {
      const windowStatus = checkClientDeletionWindow(existingDoc.createdAt);
      if (!windowStatus.canDelete) {
        alert(
          t3(
            portalLang,
            'Deletion window expired: Clients may only delete documents within 30 minutes of upload. Please contact your accountant or administrator to delete this document.',
            'Löschfrist abgelaufen: Mandanten können Dateien nur innerhalb von 30 Minuten nach Upload löschen. Bitte kontaktieren Sie Ihren Berater.',
            'انتهت مهلة الحذف: يمكن للعملاء حذف المستندات فقط خلال 30 دقيقة من رفعها. يرجى التواصل مع المسؤول أو المحاسب لحذفها.'
          )
        );
        return;
      }
    }

    const confirmed = window.confirm(
      t3(portalLang, `Delete "${docName}"?`, `"${docName}" löschen?`, `هل تريد حذف "${docName}"؟`)
    );
    if (!confirmed) return;

    setDeletingDocId(docId);
    try {
      try {
        await deleteAccountingDriveFile(docId, 'client');
      } catch (e: any) {
        alert(e?.message || 'Delete failed');
        return;
      }
      deleteDocument(docId);
    } catch (err) {
      console.error('Failed to delete document:', err);
    } finally {
      setDeletingDocId(null);
    }
  };
  const [replacementNotice, setReplacementNotice] = useState<string | null>(null);
  const portalLang = usePortalLanguage((state) => state.language) || (language as any) || 'en';
  const [correctionModalDoc, setCorrectionModalDoc] = useState<DemoDocument | null>(null);

  const openTasks = activePeriod?.checklist.filter((item) => item.required && item.state === 'missing') ?? [];
  const checklistSummary = !activePeriod
    ? t3(portalLang, 'No active period', 'Keine aktive Periode', 'لا توجد فترة نشطة')
    : openTasks.length
      ? `${openTasks.length} ${t3(portalLang, 'checklist items to finish', 'Punkte auf der Checkliste offen', 'عناصر متبقية في القائمة')}`
      : t3(portalLang, 'Checklist complete', 'Checkliste vollständig', 'اكتملت القائمة');
  const selectedPeriodDate = activePeriod
    ? new Date(activePeriod.year, activePeriod.month - 1, 1)
    : new Date();
  const selectedMonth = selectedPeriodDate.toLocaleDateString(portalLang === 'de' ? 'de-DE' : portalLang === 'ar' ? 'ar-EG' : 'en-US', { month: 'long', year: 'numeric' });
  const selectedFinancialYear = String(selectedPeriodDate.getFullYear());

  const clientCompanyName = session?.userName || activeClient.company || activeClient.name || 'Client Workspace';

  const [liveVaultFiles, setLiveVaultFiles] = useState<DriveFile[]>(() => {
    try {
      const key = `fintax-drive-files-${resolvedClientFolder || 'default'}`;
      const raw = safeStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as DriveFile[];
        return parsed.filter((f) => !f.is_csv);
      }
    } catch {}
    return [];
  });

  // Ensure client safeStorage cache is synchronized without CSV artifacts
  useEffect(() => {
    try {
      const key = `fintax-drive-files-${resolvedClientFolder || 'default'}`;
      const raw = safeStorage.getItem(key);
      if (raw) {
        const files: DriveFile[] = JSON.parse(raw);
        const cleaned = files.filter((f) => !f.is_csv);
        if (cleaned.length !== files.length) {
          safeStorage.setItem(key, JSON.stringify(cleaned));
          setLiveVaultFiles(cleaned);
        }
      }
    } catch {}
  }, [resolvedClientFolder]);

  // Load real Google Drive / Vault files for this client
  useEffect(() => {
    let active = true;
    const fetchVault = () => {
      if (resolvedClientFolder) {
        getAccountingDriveFiles(resolvedClientFolder, 'all')
          .then((files) => {
            if (active && files) {
              setLiveVaultFiles(files);
            }
          })
          .catch(() => null);
      }
    };

    ensureLiveEventsConnected();
    fetchVault();

    const handleFilesChanged = (e: Event) => {
      const customEvt = e as CustomEvent;
      if (!customEvt.detail?.clientFolder || customEvt.detail.clientFolder === resolvedClientFolder) {
        fetchVault();
      }
    };

    window.addEventListener('fintax-drive-files-changed', handleFilesChanged);
    return () => {
      active = false;
      window.removeEventListener('fintax-drive-files-changed', handleFilesChanged);
    };
  }, [resolvedClientFolder]);

  // Safety fallback poll every 30s if WebSocket is unavailable while files are processing
  useEffect(() => {
    const hasActiveProcessing = liveVaultFiles.some((f) =>
      ['unprocessed', 'extracted', 'mapped'].includes(f.pipeline_status || '')
    );
    if (!hasActiveProcessing || !resolvedClientFolder) return;
    let active = true;
    const timer = window.setInterval(() => {
      getAccountingDriveFiles(resolvedClientFolder, 'all')
        .then((files) => {
          if (active && files) setLiveVaultFiles(files);
        })
        .catch(() => null);
    }, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [liveVaultFiles, resolvedClientFolder]);

  const clientDocs = useMemo(() => {
    const normEmail = (activeClientEmail || session?.email || '').toLowerCase().trim();
    const normUser = (activeClient.company || activeClient.name || session?.userName || '').toLowerCase().trim();
    const normFolder = (resolvedClientFolder || session?.clientFolder || '').toLowerCase().trim();
    return allDocuments.filter((d) => {
      if (!d.clientId) return false;
      const docOwner = d.clientId.toLowerCase().trim();
      return (
        docOwner === normEmail ||
        (normUser && docOwner === normUser) ||
        (normFolder && docOwner === normFolder)
      );
    });
  }, [allDocuments, activeClientEmail, session, activeClient, resolvedClientFolder]);

  // Synchronize documents with live Vault files: deduplicate by filename and scope to authenticated client
  const syncedClientDocs = useMemo(() => {
    const deduplicate = (docs: DemoDocument[]): DemoDocument[] => {
      const seen = new Map<string, DemoDocument>();
      for (const doc of docs) {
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
    };

    if (liveVaultFiles.length > 0) {
      const mapped: DemoDocument[] = liveVaultFiles.map((file) => {
        const catLower = (file.category || '').toLowerCase();
        const area: ClientArea = catLower.includes('formation') || catLower.includes('company')
          ? 'formation'
          : catLower.includes('payroll')
          ? 'payroll'
          : catLower.includes('correspondence') || catLower.includes('letter')
          ? 'correspondence'
          : 'accounting';

        const inferredCat: DemoCategory =
          area === 'formation'
            ? 'company_formation'
            : area === 'payroll'
            ? 'payroll'
            : area === 'correspondence'
            ? 'correspondence'
            : 'bank_statement';

        const docType = inferDocumentType(file);

        const matchDoc = clientDocs.find(
          (d) => !d.sample && (d.id === file.id || d.name.toLowerCase() === file.filename.toLowerCase())
        );

        return {
          id: file.id,
          name: file.filename,
          clientId: activeClientEmail,
          periodId: `${activeClientEmail}:${file.year}-${String(file.month || 1).padStart(2, '0')}`,
          category: inferredCat,
          area,
          documentType: docType,
          sizeBytes: file.size_bytes,
          mimeType: file.mime_type || 'application/pdf',
          uploadedAt: file.uploaded_at,
          createdAt: file.uploaded_at,
          updatedAt: file.uploaded_at,
          status: file.warning
            ? ('action_required' as const)
            : file.is_csv || file.pipeline_status === 'ready_for_export' || file.pipeline_status === 'exported'
            ? ('approved' as const)
            : file.pipeline_status === 'needs_review'
            ? ('review' as const)
            : (matchDoc?.status || ('processing' as const)),
          workflowStage: file.warning
            ? ('staff_review' as const)
            : file.is_csv || file.pipeline_status === 'ready_for_export' || file.pipeline_status === 'exported'
            ? ('completed' as const)
            : file.pipeline_status === 'needs_review'
            ? ('staff_review' as const)
            : file.pipeline_status === 'extracted' || file.pipeline_status === 'mapped'
            ? ('checks' as const)
            : (matchDoc?.workflowStage || ('extraction' as const)),
          clientSaved: true,
          sample: false,
          confidence: matchDoc?.confidence ?? 0.95,
          note: file.warning ? `Action needed: ${file.warning}` : docType,
          validationWarnings: file.warning ? [file.warning] : (matchDoc?.validationWarnings || []),
          clientRequest: file.warning ? { reason: file.warning, createdAt: file.uploaded_at } : matchDoc?.clientRequest,
          contentUrl: file.content_url || (file.id ? `${getBackendBaseUrl()}/api/files/${file.id}/content` : undefined),
          fields: {
            documentDate: matchDoc?.fields?.documentDate || `${file.year}-${String(file.month || 1).padStart(2, '0')}-01`,
            reference: matchDoc?.fields?.reference || (file.id.startsWith('doc_') ? `#${file.id.slice(4, 12)}` : `#${file.id.slice(0, 8)}`),
            grossAmount: matchDoc?.fields?.grossAmount || '',
            vatRate: matchDoc?.fields?.vatRate || '',
            vatAmount: matchDoc?.fields?.vatAmount || '',
            netAmount: matchDoc?.fields?.netAmount || '',
            counterparty: matchDoc?.fields?.counterparty || clientCompanyName,
            description: docType,
            debitAccount: matchDoc?.fields?.debitAccount || '',
            creditAccount: matchDoc?.fields?.creditAccount || '',
          },
        };
      });
      return deduplicate(mapped);
    }

    const cleanClientDocs = clientDocs.filter((d) => !d.sample);
    if (cleanClientDocs.length > 0) {
      return deduplicate(cleanClientDocs);
    }
    return deduplicate(clientDocs);
  }, [liveVaultFiles, clientDocs, activeClientEmail, clientCompanyName, session, resolvedClientFolder]);

  const processing = syncedClientDocs.filter((d) => d.status === 'processing' || d.status === 'review');
  const attention = syncedClientDocs.filter((d) => ['needs_information', 'rejected', 'action_required', 'password_required'].includes(d.status));
  const approved = syncedClientDocs.filter((d) => d.status === 'approved');

  const companyDocs = syncedClientDocs.filter((d) => d.area === 'formation' || ['company_formation', 'commercial_register', 'identity_document'].includes(d.category));
  const payrollDocs = syncedClientDocs.filter((d) => d.area === 'payroll' || ['payroll', 'timesheet', 'sick_note', 'employee_record'].includes(d.category));
  const correspondenceDocs = syncedClientDocs.filter((d) => d.area === 'correspondence' || ['correspondence', 'other_correspondence', 'other'].includes(d.category));

  // Vault explorer state
  const [vaultSelectedArea, setVaultSelectedArea] = useState<UploadAreaId | 'all' | 'action'>('all');
  const [vaultSelectedType, setVaultSelectedType] = useState<string>('all');
  const [vaultSearch, setVaultSearch] = useState('');
  const [previewDoc, setPreviewDoc] = useState<DemoDocument | null>(null);
  const [driveAccountingCount, setDriveAccountingCount] = useState<number | null>(null);
  const [driveCategoryCounts, setDriveCategoryCounts] = useState<CategoryCounts | null>(null);

  const vaultFilteredDocs = useMemo(() => {
    return syncedClientDocs.filter((doc) => {
      if (vaultSelectedArea !== 'all') {
        if (vaultSelectedArea === 'action') {
          return ['action_required', 'needs_information', 'rejected', 'password_required'].includes(doc.status);
        }
        if (vaultSelectedArea === 'formation') {
          const matches = doc.area === 'formation' || ['company_formation', 'commercial_register', 'identity_document'].includes(doc.category);
          if (!matches) return false;
        } else if (vaultSelectedArea === 'payroll') {
          const matches = doc.area === 'payroll' || ['payroll', 'timesheet', 'sick_note', 'employee_record'].includes(doc.category);
          if (!matches) return false;
        } else if (vaultSelectedArea === 'accounting') {
          const matches = (!doc.area || doc.area === 'accounting') && ['bank_statement', 'purchase_invoice', 'sales_invoice', 'receipt', 'cash_book'].includes(doc.category);
          if (!matches) return false;
        } else if (vaultSelectedArea === 'correspondence') {
          const matches = doc.area === 'correspondence' || ['correspondence', 'other_correspondence', 'other'].includes(doc.category);
          if (!matches) return false;
        }
      }
      if (vaultSelectedType !== 'all') {
        const docType = doc.documentType || (doc.note && doc.note.includes('·') ? doc.note.split('·')[1]?.trim() : doc.note);
        if (docType !== vaultSelectedType) return false;
      }
      if (vaultSearch.trim()) {
        const q = vaultSearch.toLowerCase();
        const name = (doc.name || '').toLowerCase();
        const counterparty = (doc.fields?.counterparty || '').toLowerCase();
        const ref = (doc.fields?.reference || '').toLowerCase();
        const amount = (doc.fields?.grossAmount || '').toLowerCase();
        const docType = (doc.documentType || '').toLowerCase();
        if (!name.includes(q) && !counterparty.includes(q) && !ref.includes(q) && !amount.includes(q) && !docType.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [clientDocs, vaultSelectedArea, vaultSelectedType, vaultSearch]);

  const handleOpenUploadForArea = (area: UploadAreaId) => {
    setSelectedUploadArea(area);
    handleTabChange('upload');
  };

  const handleReplaceDocument = async (docId: string, newFile: File, clientNote?: string) => {
    const existingDoc = clientDocs.find((d) => d.id === docId);
    const category = existingDoc?.category || 'accounting';
    const blobUrl = typeof URL !== 'undefined' ? URL.createObjectURL(newFile) : undefined;

    // 1. Update store immediately with clean status and cleared warnings
    updateDocument(docId, {
      name: newFile.name,
      sizeBytes: newFile.size,
      status: 'processing',
      workflowStage: 'validation',
      contentUrl: blobUrl,
      validationWarnings: [],
      clientRequest: undefined,
      note: clientNote ? `Client uploaded corrected file: ${clientNote}` : 'Corrected replacement uploaded. Verifying details.',
      reviewHistory: [
        ...(existingDoc?.reviewHistory || []),
        {
          at: new Date().toISOString(),
          action: 'Document Replaced',
          details: `Uploaded corrected replacement: ${newFile.name}`,
        },
      ],
    });

    setCorrectionModalDoc(null);
    setReplacementNotice(`✅ Corrected document "${newFile.name}" submitted successfully! Sent for verification.`);
    setTimeout(() => setReplacementNotice(null), 8000);

    // 2. Upload to Drive / backend storage and clean up old file
    try {
      await uploadAccountingDriveFile(
        newFile,
        resolvedClientFolder,
        category,
        undefined,
        activePeriod ? { year: activePeriod.year, month: activePeriod.month } : undefined,
      );
      if (docId && !docId.startsWith('doc_new_') && !docId.startsWith('doc_default_')) {
        await deleteAccountingDriveFile(docId, 'client').catch(() => {});
      }
    } catch (err) {
      console.warn('Drive upload error on replacement:', err);
    }
  };

  return (
    <div className="space-y-5">
      {/* Replacement Success Banner */}
      {replacementNotice && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-900 shadow-sm animate-fadeIn">
          <div className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-full bg-emerald-200 text-emerald-800">✓</span>
            <span>{replacementNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setReplacementNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>
      )}
      {/* ─────────────────────────────────────────────────────────────
          PAGE 1: MONTHS / OVERVIEW (Matching design mockup)
         ───────────────────────────────────────────────────────────── */}
      {activeTab === 'months' && (
        <>
          {/* 1. Hero / Welcome Section (Mobile-First Responsive & Compact) */}
          <section
            aria-label="Client dashboard greeting"
            className="relative overflow-hidden rounded-2xl border border-[#22375d] bg-gradient-to-br from-[#0f1f3d] via-[#18345d] to-[#244b77] p-3 sm:p-5 text-white shadow-[0_16px_38px_-24px_rgba(15,31,61,.65)]"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -end-12 -top-20 size-40 sm:size-56 rounded-full border-[20px] sm:border-[28px] border-white/[.04]"
            />
            <div className="relative flex flex-col gap-2.5 sm:gap-3.5">
              {/* Portal Heading & Active Client Badge */}
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-semibold uppercase tracking-[.14em] text-[#e3c36d]">
                  {t3(portalLang, 'FinTax Consulting Client Portal', 'FinTax Consulting Mandantenportal', 'بوابة عملاء FinTax للاستشارات')}
                </p>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-medium text-white/90 shrink-0">
                  <span className="size-1.5 rounded-full bg-emerald-400" />
                  {t3(portalLang, 'Active Client', 'Aktiver Mandant', 'عميل نشط')}
                </span>
              </div>

              {/* Responsive Greeting Text */}
              <div>
                <h1 className="font-serif text-lg sm:text-2xl font-semibold tracking-tight text-white leading-tight break-words">
                  {greeting},{' '}
                  <span className="text-[#e3c36d]">{clientCompanyName}</span>
                </h1>
                <p className="mt-0.5 text-[11px] sm:text-xs text-white/80 line-clamp-1 sm:line-clamp-none">
                  {t3(portalLang, 'Your documents and monthly checklist, all in one place.', 'Ihre Dokumente und monatliche Checkliste an einem Ort.', 'مستنداتك وقائمتك الشهرية، كلها في مكان واحد.')}
                  <span className="hidden sm:inline"> · {advisorFirm} · {t3(portalLang, 'Advisor ID:', 'Berater-ID:', 'معرف المستشار:')} {advisorId}</span>
                </p>
              </div>

              {/* Action Row: Next step & Upload in a compact flex/grid */}
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => handleTabChange('tasks')}
                  className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs text-white text-left hover:bg-white/15 transition cursor-pointer min-h-[38px]"
                >
                  <CalendarClock className="size-3.5 text-[#F0D18B] shrink-0" />
                  <span className="font-medium text-white/80">{t3(portalLang, 'Next:', 'Weiter:', 'التالي:')}</span>
                  <span className="font-semibold text-white truncate text-[11px] sm:text-xs">{checklistSummary}</span>
                  <span className="ms-auto text-[10px] text-[#e3c36d] font-bold shrink-0">{t3(portalLang, 'Checklist →', 'Liste →', 'القائمة ←')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleTabChange('upload')}
                  className="client-main-upload-action flex items-center justify-center gap-1.5 rounded-xl bg-[#0B7F99] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#096A80] active:scale-[0.99] min-h-[38px] shrink-0"
                >
                  <Upload className="size-3.5" />
                  <span>{t3(portalLang, 'Upload a document', 'Dokument hochladen', 'رفع مستند')}</span>
                </button>
              </div>
            </div>
          </section>

          {/* Quick Sub-View Selector (Company Vault & Tasks vs Monthly Dashboard) */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 pb-2">
            <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setDashboardView('categories')}
                className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${dashboardView === 'categories'
                  ? 'bg-white text-[#0B7F99] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                <Building2 className="size-3.5" />
                <span className="sm:hidden">{t3(portalLang, 'Vault', 'Tresor', 'الخزينة')}</span>
                <span className="hidden sm:inline">{t3(portalLang, 'Company Vault & Tasks', 'Unternehmensarchiv & Aufgaben', 'خزينة الشركة والمهام')}</span>
                {openTasks.length > 0 && (
                  <span className="size-4 rounded-full bg-amber-500 text-white text-[10px] font-black flex items-center justify-center">
                    {openTasks.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setDashboardView('monthly')}
                className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${dashboardView === 'monthly'
                  ? 'bg-white text-[#0B7F99] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                <Calendar className="size-3.5" />
                <span className="sm:hidden">{t3(portalLang, 'Months', 'Monate', 'الأشهر')}</span>
                <span className="hidden sm:inline">{t3(portalLang, 'Monthly Accounting (12 Months)', 'Monatliche Buchhaltung (12 Monate)', 'المحاسبة الشهرية (12 شهرًا)')}</span>
              </button>
            </div>
          </div>

          {/* VIEW A: Primary Monthly Accounting Command Center */}
          {dashboardView === 'monthly' && (
            <ClientMonthlyDashboard
              documents={syncedClientDocs}
              currentClientEmail={activeClientEmail}
              companyName={clientCompanyName}
              activeTab="months"
              onTabChange={(t) => handleTabChange(t as ClientDashboardTab)}
              onUpdateDocument={(docId, update) => updateDocument(docId, update)}
              onAddDocuments={(newDocs) => {
                const mapped = newDocs.map((document) => ({ ...document, clientId: activeClientEmail, sample: false } as DemoDocument));
                useDemoDocumentsStore.getState().addDocuments(mapped, activeClientEmail);
              }}
              periods={clientPeriods}
              activePeriod={activePeriod}
              onSubmitPeriod={(periodId) => {
                onSelectPeriod?.(periodId);
                onFinishPeriod?.();
              }}
            />
          )}

          {/* VIEW B: Company Vault & Tasks Overview */}
          {dashboardView === 'categories' && (
            <>
              {/* Top Stat Bar - Files, Review, Action, Done */}
              <div className="flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white p-2.5 sm:p-3 shadow-xs">
                {/* 1. Files */}
                <div
                  onClick={() => {
                    setVaultSelectedArea('all');
                    setVaultSelectedType('all');
                  }}
                  className={`flex-1 flex flex-col items-center justify-center rounded-xl py-2 px-1 text-center transition cursor-pointer ${
                    vaultSelectedArea === 'all'
                      ? 'bg-[#FDF6E9] border-2 border-[#C98A2C] shadow-xs'
                      : 'border border-[#F6E9D5]/70 hover:bg-[#FDF6E9]/60'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-extrabold text-slate-900 text-sm sm:text-base">
                    <ListChecks className="size-4 text-[#C98A2C]" />
                    <span>{syncedClientDocs.length}</span>
                  </div>
                  <span className="text-[11px] font-bold text-[#8A5A1B] mt-0.5 tracking-tight">Files</span>
                </div>

                {/* 2. Review */}
                <div className="flex-1 flex flex-col items-center justify-center py-2 px-1 text-center">
                  <div className="flex items-center gap-1 font-bold text-slate-800 text-sm sm:text-base">
                    <FileSearch className="size-3.5 sm:size-4 text-slate-600" />
                    <span>{processing.length}</span>
                  </div>
                  <span className="text-[11px] font-medium text-slate-500 mt-0.5">Review</span>
                </div>

                {/* 3. Action (only shown when wrong-category or action-required documents exist) */}
                {attention.length > 0 && (
                  <div
                    onClick={() => {
                      setVaultSelectedArea('action' as any);
                      setVaultSelectedType('all');
                      const el = document.getElementById('vault-documents-explorer');
                      if (el) el.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className={`flex-1 flex flex-col items-center justify-center py-2 px-1 text-center rounded-xl transition cursor-pointer ${
                      vaultSelectedArea === 'action'
                        ? 'bg-rose-100 border-2 border-rose-400 ring-2 ring-rose-200 text-rose-900 shadow-xs'
                        : 'bg-rose-50 border-2 border-rose-300 ring-2 ring-rose-200/60 shadow-xs hover:bg-rose-100'
                    }`}
                    title={`${attention.length} documents require your action or re-upload`}
                  >
                    <div className="flex items-center gap-1 font-bold text-sm sm:text-base text-rose-700">
                      <AlertCircle className="size-3.5 sm:size-4 text-rose-600 animate-pulse" />
                      <span>{attention.length}</span>
                    </div>
                    <span className="text-[11px] font-bold mt-0.5 text-rose-800">
                      Action ({attention.length})
                    </span>
                  </div>
                )}

                {/* 4. Done */}
                <div className="flex-1 flex flex-col items-center justify-center py-2 px-1 text-center">
                  <div className="flex items-center gap-1 font-bold text-slate-800 text-sm sm:text-base">
                    <CheckCircle2 className="size-3.5 sm:size-4 text-slate-600" />
                    <span>{approved.length}</span>
                  </div>
                  <span className="text-[11px] font-medium text-slate-500 mt-0.5">Done</span>
                </div>
              </div>

              {/* 4 Category Cards in 2x2 Grid: Interactive Category Filter Tabs */}
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3 sm:grid-cols-4">
                {/* Card 1: Formation */}
                <div
                  onClick={() => setVaultSelectedArea(vaultSelectedArea === 'formation' ? 'all' : 'formation')}
                  className={`flex flex-col justify-between rounded-2xl border p-2.5 sm:p-3.5 shadow-xs transition-all min-h-[110px] sm:min-h-[136px] cursor-pointer ${vaultSelectedArea === 'formation'
                    ? 'border-[#C98A2C] bg-amber-50/40 ring-2 ring-[#C98A2C]/60 shadow-sm'
                    : 'border-slate-200/90 bg-white hover:border-slate-300 hover:shadow-sm'
                    }`}
                >
                  <div>
                    <span className="flex size-7 sm:size-9 items-center justify-center rounded-lg sm:rounded-xl bg-[#FFF7E8] text-[#C98A2C] mb-1.5 sm:mb-2 shadow-xs">
                      <Building2 className="size-3.5 sm:size-4" />
                    </span>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">
                      {t3(portalLang, 'Formation', 'Firmengründung', 'تأسيس الشركة')}
                    </h4>
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-2.5 sm:mt-4 pt-1">
                    <span className="text-[11px] sm:text-xs text-slate-500 font-medium">
                      {driveCategoryCounts?.formation ?? companyDocs.length} {((driveCategoryCounts?.formation ?? companyDocs.length) === 1 ? 'file' : 'files')}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenUploadForArea('formation');
                      }}
                      className="flex items-center gap-1 rounded-lg sm:rounded-xl bg-[#0F1E36] hover:bg-[#1A2E4E] text-white px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-bold transition shadow-xs active:scale-95"
                    >
                      <Upload className="size-3" />
                      <span>{t3(portalLang, 'Upload', 'Upload', 'رفع')}</span>
                    </button>
                  </div>
                </div>

                {/* Card 2: Payroll */}
                <div
                  onClick={() => setVaultSelectedArea(vaultSelectedArea === 'payroll' ? 'all' : 'payroll')}
                  className={`flex flex-col justify-between rounded-2xl border p-2.5 sm:p-3.5 shadow-xs transition-all min-h-[110px] sm:min-h-[136px] cursor-pointer ${vaultSelectedArea === 'payroll'
                    ? 'border-[#22864C] bg-emerald-50/40 ring-2 ring-[#22864C]/60 shadow-sm'
                    : 'border-slate-200/90 bg-white hover:border-slate-300 hover:shadow-sm'
                    }`}
                >
                  <div>
                    <span className="flex size-7 sm:size-9 items-center justify-center rounded-lg sm:rounded-xl bg-[#EAF7EE] text-[#22864C] mb-1.5 sm:mb-2 shadow-xs">
                      <Users className="size-3.5 sm:size-4" />
                    </span>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">
                      {t3(portalLang, 'Payroll', 'Lohnbuchhaltung', 'كشوف الرواتب')}
                    </h4>
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-2.5 sm:mt-4 pt-1">
                    <span className="text-[11px] sm:text-xs text-slate-500 font-medium">
                      {driveCategoryCounts?.payroll ?? payrollDocs.length} {((driveCategoryCounts?.payroll ?? payrollDocs.length) === 1 ? 'file' : 'files')}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenUploadForArea('payroll');
                      }}
                      className="flex items-center gap-1 rounded-lg sm:rounded-xl bg-[#0F1E36] hover:bg-[#1A2E4E] text-white px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-bold transition shadow-xs active:scale-95"
                    >
                      <Upload className="size-3" />
                      <span>{t3(portalLang, 'Upload', 'Upload', 'رفع')}</span>
                    </button>
                  </div>
                </div>

                {/* Card 3: Accounting */}
                <div
                  onClick={() => setVaultSelectedArea(vaultSelectedArea === 'accounting' ? 'all' : 'accounting')}
                  className={`flex flex-col justify-between rounded-2xl border p-2.5 sm:p-3.5 shadow-xs transition-all min-h-[110px] sm:min-h-[136px] cursor-pointer ${vaultSelectedArea === 'accounting'
                    ? 'border-[#2B79D4] bg-sky-50/40 ring-2 ring-[#2B79D4]/60 shadow-sm'
                    : 'border-slate-200/90 bg-white hover:border-slate-300 hover:shadow-sm'
                    }`}
                >
                  <div>
                    <span className="flex size-7 sm:size-9 items-center justify-center rounded-lg sm:rounded-xl bg-[#EDF5FD] text-[#2B79D4] mb-1.5 sm:mb-2 shadow-xs">
                      <Receipt className="size-3.5 sm:size-4" />
                    </span>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">
                      {t3(portalLang, 'Accounting', 'Buchhaltung', 'المحاسبة')}
                    </h4>
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-2.5 sm:mt-4 pt-1">
                    <span className="text-[11px] sm:text-xs text-slate-500 font-medium">
                      {driveCategoryCounts?.accounting ?? driveAccountingCount ?? '—'} {((driveCategoryCounts?.accounting ?? driveAccountingCount ?? 0) === 1 ? 'file' : 'files')}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenUploadForArea('accounting');
                      }}
                      className="flex items-center gap-1 rounded-lg sm:rounded-xl bg-[#0F1E36] hover:bg-[#1A2E4E] text-white px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-bold transition shadow-xs active:scale-95"
                    >
                      <Upload className="size-3" />
                      <span>{t3(portalLang, 'Upload', 'Upload', 'رفع')}</span>
                    </button>
                  </div>
                </div>

                {/* Card 4: Correspondence */}
                <div
                  onClick={() => setVaultSelectedArea(vaultSelectedArea === 'correspondence' ? 'all' : 'correspondence')}
                  className={`flex flex-col justify-between rounded-2xl border p-2.5 sm:p-3.5 shadow-xs transition-all min-h-[110px] sm:min-h-[136px] cursor-pointer ${vaultSelectedArea === 'correspondence'
                    ? 'border-[#8E44AD] bg-purple-50/40 ring-2 ring-[#8E44AD]/60 shadow-sm'
                    : 'border-slate-200/90 bg-white hover:border-slate-300 hover:shadow-sm'
                    }`}
                >
                  <div>
                    <span className="flex size-7 sm:size-9 items-center justify-center rounded-lg sm:rounded-xl bg-[#F7EEFB] text-[#8E44AD] mb-1.5 sm:mb-2 shadow-xs">
                      <Mail className="size-3.5 sm:size-4" />
                    </span>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">
                      {t3(portalLang, 'Correspondence', 'Korrespondenz', 'المراسلات')}
                    </h4>
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-2.5 sm:mt-4 pt-1">
                    <span className="text-[11px] sm:text-xs text-slate-500 font-medium">
                      {driveCategoryCounts?.correspondence ?? correspondenceDocs.length} {((driveCategoryCounts?.correspondence ?? correspondenceDocs.length) === 1 ? 'file' : 'files')}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenUploadForArea('correspondence');
                      }}
                      className="flex items-center gap-1 rounded-lg sm:rounded-xl bg-[#0F1E36] hover:bg-[#1A2E4E] text-white px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-bold transition shadow-xs active:scale-95"
                    >
                      <Upload className="size-3" />
                      <span>{t3(portalLang, 'Upload', 'Upload', 'رفع')}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Vault Documents Explorer Section */}
              <div id="vault-documents-explorer" className="rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-5 shadow-xs space-y-4">
                {/* Header: Title, Category Filter Pills, Search Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2.5">
                    <span className={`flex size-8 items-center justify-center rounded-xl font-bold ${vaultSelectedArea === 'action' ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-[#0B7F99]'}`}>
                      {vaultSelectedArea === 'action' ? <AlertTriangle className="size-4" /> : <FolderOpen className="size-4" />}
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm sm:text-base font-bold text-slate-900">
                          {vaultSelectedArea === 'action'
                            ? t3(portalLang, 'Action Required Documents', 'Dokumente mit Handlungsbedarf', 'مستندات تتطلب اتخاذ إجراء')
                            : vaultSelectedArea === 'formation'
                            ? t3(portalLang, 'Formation', 'Gründungsunterlagen', 'مستندات التأسيس')
                            : vaultSelectedArea === 'payroll'
                              ? t3(portalLang, 'Payroll', 'Lohnunterlagen', 'سجلات الرواتب')
                              : vaultSelectedArea === 'accounting'
                                ? t3(portalLang, 'Accounting', 'Buchhaltungsbelege', 'مستندات المحاسبة')
                                : vaultSelectedArea === 'correspondence'
                                  ? t3(portalLang, 'Correspondence', 'Korrespondenz', 'المراسلات')
                                  : t3(portalLang, 'All Vault Documents', 'Alle Archiv-Dokumente', 'جميع مستندات الخزينة')}
                        </h3>
                        <Badge tone={vaultSelectedArea === 'action' ? 'bad' : 'ok'}>
                          {vaultSelectedArea === 'action'
                            ? `${attention.length} ${t3(portalLang, 'files require action', 'Dateien erfordern Aktion', 'ملفات تتطلب إجراء')}`
                            : driveCategoryCounts
                            ? vaultSelectedArea === 'all'
                              ? driveCategoryCounts.all
                              : driveCategoryCounts[vaultSelectedArea as keyof typeof driveCategoryCounts] ?? 0
                            : vaultSelectedArea === 'accounting'
                              ? driveAccountingCount ?? '—'
                              : vaultFilteredDocs.length}{' '}
                          {vaultSelectedArea !== 'action' ? t3(portalLang, 'files', 'Dateien', 'ملفات') : ''}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-500">
                        {t3(portalLang, 'Search, inspect and download stored business documents', 'Dokumente im Archiv suchen, prüfen und herunterladen', 'ابحث، افحص ونزّل المستندات المخزنة في الخزينة')}
                      </p>
                    </div>
                  </div>

                  {/* Quick Upload action for active area - only show when NOT in 'all' or 'action' view */}
                  {vaultSelectedArea !== 'all' && vaultSelectedArea !== 'action' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenUploadForArea(vaultSelectedArea)}
                        className="flex items-center gap-1.5 rounded-xl bg-[#0B7F99] hover:bg-[#096A80] text-white px-3 py-1.5 text-xs font-bold transition shadow-xs cursor-pointer"
                      >
                        <Upload className="size-3.5" />
                        <span>{t3(portalLang, 'Upload to Vault', 'Ins Archiv hochladen', 'رفع إلى الخزينة')}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Search & Area Filter Bar */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={vaultSearch}
                      onChange={(e) => setVaultSearch(e.target.value)}
                      placeholder={t3(portalLang, 'Search by name, vendor, ref, or amount...', 'Nach Name, Aussteller, Ref oder Betrag suchen...', 'بحث بالاسم، المورد، المرجع، أو المبلغ...')}
                      className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B7F99] focus:bg-white focus:outline-none"
                    />
                    {vaultSearch && (
                      <button
                        type="button"
                        onClick={() => setVaultSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        <X className="size-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {[
                      { id: 'all', label: t3(portalLang, 'All', 'Alle', 'الكل'), count: driveCategoryCounts?.all ?? clientDocs.length },
                      { id: 'formation', label: t3(portalLang, 'Formation', 'Gründung', 'التأسيس'), count: driveCategoryCounts?.formation ?? companyDocs.length },
                      { id: 'payroll', label: t3(portalLang, 'Payroll', 'Lohn', 'الرواتب'), count: driveCategoryCounts?.payroll ?? payrollDocs.length },
                      { id: 'accounting', label: t3(portalLang, 'Accounting', 'Buchhaltung', 'المحاسبة'), count: driveCategoryCounts?.accounting ?? driveAccountingCount ?? '—' },
                      { id: 'correspondence', label: t3(portalLang, 'Correspondence', 'Korrespondenz', 'المراسلات'), count: driveCategoryCounts?.correspondence ?? correspondenceDocs.length },
                    ].map((chip) => (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => {
                          setVaultSelectedArea(chip.id as any);
                          setVaultSelectedType('all');
                        }}
                        className={`rounded-xl px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition cursor-pointer ${vaultSelectedArea === chip.id
                          ? 'bg-[#0B7F99] text-white shadow-xs font-bold'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 border border-slate-200'
                          }`}
                      >
                        {chip.label} ({chip.count})
                      </button>
                    ))}
                    {attention.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setVaultSelectedArea('action' as any);
                          setVaultSelectedType('all');
                        }}
                        className={`rounded-xl px-2.5 py-1 text-xs font-bold whitespace-nowrap transition cursor-pointer flex items-center gap-1.5 ${
                          vaultSelectedArea === 'action'
                            ? 'bg-rose-600 text-white shadow-xs font-bold ring-2 ring-rose-200'
                            : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-300 font-bold'
                        }`}
                      >
                        <AlertTriangle className="size-3.5 text-rose-600" />
                        <span>{t3(portalLang, 'Action Required', 'Handlungsbedarf', 'إجراء مطلوب')} ({attention.length})</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Vault Document Table / List - Live Google Drive Files */}
                <div className="space-y-4">
                  <AccountingDriveFilesPanel
                    clientFolder={resolvedClientFolder}
                    category={vaultSelectedArea}
                    search={vaultSearch}
                    onCountChange={setDriveAccountingCount}
                    onCategoryCountsChange={setDriveCategoryCounts}
                    onFilesChange={setLiveVaultFiles}
                    onSwitchCategory={(cat) => setVaultSelectedArea(cat)}
                    onOpenUploadWizard={(area) => handleOpenUploadForArea(area)}
                    onReplaceDocument={(doc) => setCorrectionModalDoc(doc)}
                  />
                </div>
              </div>

              {/* Your tasks Section */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs space-y-3" id="client-demo-tasks">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-8 items-center justify-center rounded-xl bg-[#FDF6E9] text-[#C98A2C]">
                      <ListChecks className="size-4" />
                    </span>
                    <h3 className="font-serif text-lg font-bold text-slate-900 tracking-tight">Your tasks</h3>
                  </div>
                  <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 border border-amber-200/80">
                    {openTasks.length} open
                  </span>
                </div>

                <ul className="divide-y divide-slate-100">
                  {openTasks.map((task) => (
                    <li key={task.key} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                          <Clock className="size-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate leading-snug">{task.label}</p>
                          <p className="text-[11px] text-slate-400">{selectedMonth}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenUploadForArea('accounting')}
                        className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-[#0B7F99] hover:bg-sky-50 transition"
                        title="Upload document"
                      >
                        <Upload className="size-3.5" />
                      </button>
                    </li>
                  ))}
                  {openTasks.length === 0 && (
                    <li className="py-3 text-xs text-slate-500">
                      {activePeriod ? 'No outstanding checklist items for this period.' : 'No active period is available.'}
                    </li>
                  )}
                </ul>
              </div>
            </>
          )}
        </>
      )}

      {/* ─────────────────────────────────────────────────────────────
          PAGE 2: DEDICATED TASKS PAGE
         ───────────────────────────────────────────────────────────── */}
      {activeTab === 'tasks' && (
        <section className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleTabChange('months')}
                className="flex size-9 items-center justify-center rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                title="Back to Overview"
              >
                <ArrowLeft className="size-4" />
              </button>
              <span className="flex size-9 items-center justify-center rounded-xl bg-[#FDF6E9] text-[#C98A2C]">
                <ListChecks className="size-5" />
              </span>
              <div>
                <h2 className="font-serif text-lg font-bold text-slate-900">Your tasks</h2>
                <p className="text-xs text-slate-500">Items still required for {selectedMonth}</p>
              </div>
            </div>
            <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800 border border-amber-200">
              {openTasks.length} Open
            </span>
          </div>

          <ul className="divide-y divide-slate-100">
            {openTasks.map((task) => (
              <li key={task.key} className="flex items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                    <Clock className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-slate-900 truncate leading-snug">{task.label}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">{selectedMonth}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleOpenUploadForArea('accounting')}
                    className="flex items-center gap-1.5 rounded-xl bg-[#0F1E36] hover:bg-[#1A2E4E] text-white px-3 py-1.5 text-xs font-bold transition shadow-xs"
                  >
                    <Upload className="size-3" />
                    <span>Upload</span>
                  </button>
                </div>
              </li>
            ))}
            {openTasks.length === 0 && (
              <li className="py-4 text-center text-sm text-slate-500">
                {activePeriod ? 'No outstanding checklist items for this period.' : 'No active period is available.'}
              </li>
            )}
          </ul>
        </section>
      )}

      {/* ─────────────────────────────────────────────────────────────
          PAGE 3: DEDICATED UPLOAD DOCUMENTS PAGE
         ───────────────────────────────────────────────────────────── */}
      {activeTab === 'upload' && (
        <ClientUploadInterface
          companyName={clientCompanyName}
          selectedMonth={selectedMonth}
          selectedYear={selectedFinancialYear}
          initialArea={selectedUploadArea}
          clientFolder={resolvedClientFolder}
          onUploadSuccess={(newDocs) => {
            const mapped = newDocs.map((document) => ({ ...document, clientId: activeClientEmail, sample: false } as DemoDocument));
            useDemoDocumentsStore.getState().addDocuments(mapped, activeClientEmail);
            if (resolvedClientFolder) {
              getAccountingDriveFiles(resolvedClientFolder, 'all')
                .then((files) => {
                  if (files) setLiveVaultFiles(files);
                })
                .catch(() => null);
            }
          }}
          onGoToDashboard={() => handleTabChange('months')}
          onGoToRegister={() => handleTabChange('documents')}
        />
      )}

      {/* ─────────────────────────────────────────────────────────────
          PAGE 4: DEDICATED DOCUMENT REGISTER PAGE
         ───────────────────────────────────────────────────────────── */}
      {activeTab === 'documents' && (
        <ClientDocumentRegister
          documents={syncedClientDocs}
          companyName={clientCompanyName}
          initialMonthFilter="all"
          onBack={() => handleTabChange('months')}
          onReplaceDocument={(doc) => setCorrectionModalDoc(doc)}
          onOpenUploadTab={() => handleTabChange('upload')}
        />
      )}

      {/* ─────────────────────────────────────────────────────────────
          PAGE 5: READ-ONLY ACCOUNT & PROFILE SETTINGS
         ───────────────────────────────────────────────────────────── */}
      {activeTab === 'settings' && (
        <ClientSettingsView
          activeClient={activeClient}
          activeClientEmail={activeClientEmail}
          advisorFirm={advisorFirm}
          advisorId={advisorId}
          onBack={() => handleTabChange('months')}
          onOpenHelp={onOpenHelp}
          darkMode={darkMode}
          onToggleTheme={onToggleTheme}
          onLanguageChange={onLanguageChange}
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
              className="relative w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-sky-100 text-[#0B7F99] shrink-0">
                    <FileText className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 truncate">
                      {previewDoc.name}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {previewDoc.category.replace(/_/g, ' ')} · {(previewDoc.sizeBytes ? previewDoc.sizeBytes / 1024 : 120).toFixed(0)} KB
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

              <div className="space-y-2.5 text-xs">
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">{t3(portalLang, 'Status', 'Status', 'الحالة')}</span>
                    <span className="font-bold text-slate-900 capitalize">{previewDoc.status.replace(/_/g, ' ')}</span>
                  </div>
                  {previewDoc.fields?.counterparty && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">{t3(portalLang, 'Counterparty / Issuer', 'Aussteller', 'الطرف الآخر')}</span>
                      <span className="font-bold text-slate-900">{previewDoc.fields.counterparty}</span>
                    </div>
                  )}
                  {previewDoc.fields?.grossAmount && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">{t3(portalLang, 'Gross Amount', 'Bruttobetrag', 'المبلغ الإجمالي')}</span>
                      <span className="font-bold text-[#0B7F99]">{previewDoc.fields.grossAmount}</span>
                    </div>
                  )}
                  {previewDoc.fields?.documentDate && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">{t3(portalLang, 'Document Date', 'Belegdatum', 'تاريخ المستند')}</span>
                      <span className="font-medium text-slate-800">{previewDoc.fields.documentDate}</span>
                    </div>
                  )}
                  {previewDoc.fields?.reference && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">{t3(portalLang, 'Reference Number', 'Referenz', 'الرقم المرجعي')}</span>
                      <span className="font-mono text-slate-800">{previewDoc.fields.reference}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewDoc(null)}
                  className="rounded-xl text-xs"
                >
                  {t3(portalLang, 'Close', 'Schließen', 'إغلاق')}
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  className="bg-[#0B7F99] hover:bg-[#096A80] text-white rounded-xl text-xs font-bold"
                  onClick={() => {
                    const blob = new Blob([`FinTax Document\nName: ${previewDoc.name}\nStatus: ${previewDoc.status}`], { type: 'text/plain' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = previewDoc.name;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  icon={<Download className="size-3.5" />}
                >
                  {t3(portalLang, 'Download', 'Herunterladen', 'تنزيل')}
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Document Replacement Modal */}
      <ClientCorrectionModal
        document={correctionModalDoc}
        isOpen={Boolean(correctionModalDoc)}
        onClose={() => setCorrectionModalDoc(null)}
        onReplaceDocument={handleReplaceDocument}
      />
    </div>
  );
}

