'use client';

import { useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CalendarClock,
  Upload,
  Calendar,
  Clock,
  Sparkles,
  X,
  Download,
  FileText,
} from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import {
  checkClientDeletionWindow,
  deleteAccountingDriveFile,
  getAccountingDriveFiles,
  uploadAccountingDriveFile,
  getBackendBaseUrl,
  type DriveFile,
} from '@/services/driveFiles';
import { ensureLiveEventsConnected } from '@/services/liveEvents';
import type { AssistantLanguage } from '../domain/clientAssistant';
import type { DemoCategory, DemoDocument } from '../../shared/demoWorkflow';
import type { MonthlyPeriod } from '../../shared/storage/models';
import type { ClientProfile } from '../domain/clientProfile';
import { t3 } from '../clientPageUtils';
import { usePortalLanguage } from '../../shared/portalLanguage';
import type { ClientAreaRecord } from '../api/clientAreaApi';
const ClientMonthlyDashboard = dynamic(() => import('../components/ClientMonthlyDashboard'), { ssr: false });
const ClientUploadInterface = dynamic(() => import('../components/ClientUploadInterface'), { ssr: false });
import type { UploadAreaId } from '../components/portal/types';
const ClientDocumentHistoryPage = dynamic(() => import('./ClientDocumentHistoryPage'), { ssr: false });
import type { ClientDocumentFilter } from './ClientDocumentHistoryPage';
const ClientCorrectionModal = dynamic(() => import('../components/ClientCorrectionModal'), { ssr: false });
const ClientSettingsView = dynamic(() => import('../components/ClientSettingsView'), { ssr: false });
const KanzleiClientPortal = dynamic(() => import('../components/KanzleiClientPortal'), { ssr: false });
import type { ClientPortalAreaKey } from '../components/KanzleiClientPortal';
const ClientHomeDashboard = dynamic(() => import('../components/portal/ClientHomeDashboard'), { ssr: false });
const ClientMessagesPage = dynamic(() => import('./ClientMessagesPage'), { ssr: false });
import { usePortalSync } from '../api/portalSync';
import { type CategoryCounts } from '../components/AccountingDriveFilesPanel';
import { useDemoDocumentsStore } from '@/stores/demoDocumentsStore';
import { readDemoSession } from '../../shared/demoAuth';
import safeStorage from '@/lib/safeStorage';

function inferDocumentType(file: DriveFile): string {
  return file.document_type || file.category || 'other';
}

type DocumentFilter = 'all' | 'processing' | 'attention' | 'approved';
export type ClientArea = 'formation' | 'payroll' | 'accounting' | 'correspondence';
export type ClientDashboardTab = 'months' | 'areas' | 'upload' | 'documents' | 'tasks' | 'settings';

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
    'Immediate notification (Sofortmeldung)',
    'New employee',
    'Sick notes',
    'Timesheets',
    'Pay / hours change',
    'Employee leaving',
    'Others',
  ],
  accounting: ['Bank statements', 'Cash Statement'],
  correspondence: ['Letters from authorities', 'Contracts / lease agreements', 'Other documents'],
};

interface ClientDashboardPageProps {
  activeClient: ClientProfile;
  activeClientEmail: string;
  activeTab?: ClientDashboardTab;
  homeNavigationSignal?: number;
  helpBotOpenSignal?: number;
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
  onSetNotApplicable?: (
    periodId: string,
    key: string,
    reason: string,
    clientId: string,
    state: 'missing' | 'not_applicable',
  ) => void;
  onFinishPeriod?: () => void;
  onRespondToRequest?: (documentId: string, response: string) => void;
  onUploadReplacement?: (document: DemoDocument) => void;
  onUploadForRequest?: (document: DemoDocument) => void;
  clientFolder?: string;
  darkMode?: boolean;
  onToggleTheme?: () => void;
  onLanguageChange?: (lang: 'en' | 'de' | 'ar') => void;
  onOpenHelp?: () => void;
  correspondenceRecords?: ClientAreaRecord[];
  bookkeepingRecords?: ClientAreaRecord[];
  liveMessagesLoading?: boolean;
  liveMessagesError?: string;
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
  onRespondToRequest,
  language,
  greeting,
  activeTab: activeTabProp,
  homeNavigationSignal = 0,
  onTabChange: onTabChangeProp,
  darkMode,
  onToggleTheme,
  onLanguageChange,
  onOpenHelp,
  correspondenceRecords = [],
  bookkeepingRecords = [],
  liveMessagesLoading = false,
  liveMessagesError = '',
}: ClientDashboardPageProps) {
  const session = typeof window !== 'undefined' ? readDemoSession() : null;
  const resolvedClientFolder = useMemo(() => {
    if (clientFolder && clientFolder.trim()) return clientFolder.trim();
    if (session?.clientFolder && session.clientFolder.trim()) return session.clientFolder.trim();

    return process.env.NEXT_PUBLIC_DRIVE_CLIENT_FOLDER?.trim() || '';
  }, [clientFolder, session, advisorId, activeClientEmail, activeClient]);

  const [internalTab, setInternalTab] = useState<ClientDashboardTab>('months');
  const activeTab = activeTabProp === 'areas' ? 'months' : activeTabProp ?? internalTab;
  const handleTabChange = (tab: ClientDashboardTab) => {
    setInternalTab(tab);
    onTabChangeProp?.(tab);
  };

  useEffect(() => {
    if (activeTabProp && activeTabProp !== 'areas') {
      setInternalTab(activeTabProp);
    }
  }, [activeTabProp]);

  const [dashboardView, setDashboardView] = useState<'home' | 'areas' | 'monthly'>('home');
  const [portalArea, setPortalArea] = useState<ClientPortalAreaKey | null>(null);
  const [portalSubAction, setPortalSubAction] = useState<string | null>(null);
  const [selectedUploadArea, setSelectedUploadArea] = useState<UploadAreaId>('accounting');

  // Document history filter & search state (for ClientDocumentHistoryPage)
  const [docHistoryFilter, setDocHistoryFilter] = useState<ClientDocumentFilter>('all');
  const [docHistorySearch, setDocHistorySearch] = useState('');
  const [docFolderFilter, setDocFolderFilter] = useState('all');
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);

  useEffect(() => {
    if (activeTabProp === 'areas') {
      setDashboardView('areas');
      setPortalArea(null);
      setPortalSubAction(null);
    }
  }, [activeTabProp]);

  useEffect(() => {
    if (homeNavigationSignal === 0) return;
    setDashboardView('home');
    setPortalArea(null);
    setPortalSubAction(null);
  }, [homeNavigationSignal]);

  const portalSync = usePortalSync(resolvedClientFolder, {
    companyName: activeClient?.company || activeClient?.name || 'Muster Gastro GmbH',
    contactName: activeClient?.name || 'Client',
    kd: Number((resolvedClientFolder || '').match(/\d+/)?.[0]) || 750,
  });

  const updateDocument = useDemoDocumentsStore((state) => state.updateDocument);
  const deleteDocument = useDemoDocumentsStore((state) => state.deleteDocument);
  const [replacementNotice, setReplacementNotice] = useState<string | null>(null);
  const [replacementError, setReplacementError] = useState<string | null>(null);
  const portalLang =
    usePortalLanguage((state) => state.language) || (language as AssistantLanguage) || 'en';
  const [correctionModalDoc, setCorrectionModalDoc] = useState<DemoDocument | null>(null);

  const openTasks =
    activePeriod?.checklist.filter((item) => item.required && item.state === 'missing') ?? [];
  const checklistSummary = !activePeriod
    ? t3(portalLang, 'No active period', 'Keine aktive Periode', 'لا توجد فترة نشطة')
    : openTasks.length
      ? `${openTasks.length} ${t3(portalLang, 'checklist items to finish', 'Punkte auf der Checkliste offen', 'عناصر متبقية في القائمة')}`
      : t3(portalLang, 'Checklist complete', 'Checkliste vollständig', 'اكتملت القائمة');

  const selectedPeriodDate = activePeriod
    ? new Date(activePeriod.year, activePeriod.month - 1, 1)
    : new Date();
  const selectedMonth = selectedPeriodDate.toLocaleDateString(
    portalLang === 'de' ? 'de-DE' : portalLang === 'ar' ? 'ar-EG' : 'en-US',
    { month: 'long', year: 'numeric' },
  );

  const clientCompanyName =
    session?.userName || activeClient.company || activeClient.name || 'Client Workspace';

  const [liveVaultFiles, setLiveVaultFiles] = useState<DriveFile[]>(() => {
    try {
      const key = `fintax-drive-files-${resolvedClientFolder || 'default'}`;
      const raw = safeStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as DriveFile[];
        return parsed.filter((f) => !f.is_csv);
      }
    } catch { }
    return [];
  });

  const [liveVaultReady, setLiveVaultReady] = useState(false);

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
    } catch { }
  }, [resolvedClientFolder]);

  const refreshVault = async () => {
    if (!resolvedClientFolder) return;
    const files = await getAccountingDriveFiles(resolvedClientFolder, 'all');
    if (files) {
      setLiveVaultFiles(files);
      setLiveVaultReady(true);
    }
  };

  useEffect(() => {
    let active = true;
    const fetchVault = () => {
      if (resolvedClientFolder) {
        getAccountingDriveFiles(resolvedClientFolder, 'all')
          .then((files) => {
            if (active && files) {
              setLiveVaultFiles(files);
              setLiveVaultReady(true);
            }
          })
          .catch(() => {
            if (active) setLiveVaultReady(true);
          });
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

  // Safety fallback poll every 30s while files are processing
  useEffect(() => {
    const hasActiveProcessing = liveVaultFiles.some((f) =>
      ['unprocessed', 'extracted', 'mapped'].includes(f.pipeline_status || ''),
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
    const normUser = (activeClient.company || activeClient.name || session?.userName || '')
      .toLowerCase()
      .trim();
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

  // Synchronize & deduplicate documents with live Vault files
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
        const isContract = ['contract', 'lease', 'loan', 'rent', 'vertrag', 'miet'].some((term) =>
          catLower.includes(term),
        );
        const area: ClientArea =
          catLower.includes('formation') || catLower.includes('company')
            ? 'formation'
            : catLower.includes('payroll')
              ? 'payroll'
              : catLower.includes('correspondence') || catLower.includes('letter')
                ? 'correspondence'
                : 'accounting';

        const inferredCat: DemoCategory = isContract
          ? 'contract'
          : area === 'formation'
            ? 'company_formation'
            : area === 'payroll'
              ? 'payroll'
              : area === 'correspondence'
                ? 'correspondence'
                : 'bank_statement';

        const docType = inferDocumentType(file);
        const matchDoc = clientDocs.find(
          (d) =>
            !d.sample &&
            (d.id === file.id || d.name.toLowerCase() === file.filename.toLowerCase()),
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
            : file.is_csv ||
              file.pipeline_status === 'ready_for_export' ||
              file.pipeline_status === 'exported'
              ? ('approved' as const)
              : file.pipeline_status === 'needs_review'
                ? ('review' as const)
                : matchDoc?.status || ('processing' as const),
          workflowStage: file.warning
            ? ('staff_review' as const)
            : file.is_csv ||
              file.pipeline_status === 'ready_for_export' ||
              file.pipeline_status === 'exported'
              ? ('completed' as const)
              : file.pipeline_status === 'needs_review'
                ? ('staff_review' as const)
                : file.pipeline_status === 'extracted' || file.pipeline_status === 'mapped'
                  ? ('checks' as const)
                  : matchDoc?.workflowStage || ('extraction' as const),
          clientSaved: true,
          sample: false,
          confidence: matchDoc?.confidence ?? 0.95,
          note: file.warning ? `Action needed: ${file.warning}` : docType,
          validationWarnings: file.warning ? [file.warning] : matchDoc?.validationWarnings || [],
          clientRequest: file.warning
            ? { reason: file.warning, createdAt: file.uploaded_at }
            : matchDoc?.clientRequest,
          contentUrl:
            file.content_url ||
            (file.id ? `${getBackendBaseUrl()}/api/files/${file.id}/content` : undefined),
          fields: {
            documentDate:
              matchDoc?.fields?.documentDate ||
              `${file.year}-${String(file.month || 1).padStart(2, '0')}-01`,
            reference:
              matchDoc?.fields?.reference ||
              (file.id.startsWith('doc_') ? `#${file.id.slice(4, 12)}` : `#${file.id.slice(0, 8)}`),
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
  }, [liveVaultFiles, clientDocs, activeClientEmail, clientCompanyName]);

  const [previewDoc, setPreviewDoc] = useState<DemoDocument | null>(null);
  const [driveCategoryCounts] = useState<CategoryCounts | null>(null);

  const visibleHistoryDocs = useMemo(() => {
    const q = docHistorySearch.trim().toLowerCase();
    return syncedClientDocs.filter((doc) => {
      if (docHistoryFilter === 'processing' && doc.status !== 'processing' && doc.status !== 'review') {
        return false;
      }
      if (
        docHistoryFilter === 'attention' &&
        !['needs_information', 'rejected', 'action_required', 'password_required'].includes(
          doc.status,
        )
      ) {
        return false;
      }
      if (docHistoryFilter === 'approved' && doc.status !== 'approved') {
        return false;
      }
      if (docFolderFilter !== 'all' && (doc.area || 'accounting') !== docFolderFilter) {
        return false;
      }
      if (!q) return true;
      return (
        doc.name.toLowerCase().includes(q) ||
        (doc.documentType || '').toLowerCase().includes(q) ||
        (doc.fields?.counterparty || '').toLowerCase().includes(q)
      );
    });
  }, [syncedClientDocs, docHistoryFilter, docFolderFilter, docHistorySearch]);

  const enrichedChecklistRows = useMemo(() => {
    const rawChecklist =
      activePeriod?.checklist?.filter(
        (c) =>
          !c.label.toLowerCase().includes('agenda') &&
          !c.label.toLowerCase().includes('elster'),
      ) ?? [];

    if (rawChecklist.length > 0) {
      return rawChecklist.map((c) => ({
        key: c.key,
        label: c.label,
        done: c.state === 'uploaded' || c.state === 'not_applicable',
      }));
    }

    return [
      {
        key: 'fibu_docs',
        label: t3(portalLang, 'Bank statements & receipts', 'Kontoauszüge & Belege', 'كشوف الحساب والإيصالات'),
        done: syncedClientDocs.some((d) => d.area === 'accounting'),
      },
      {
        key: 'payroll_docs',
        label: t3(portalLang, 'Monthly payroll & hours', 'Lohnunterlagen & Stunden', 'كشوف الرواتب والساعات'),
        done: syncedClientDocs.some((d) => d.area === 'payroll'),
      },
      {
        key: 'stamm_docs',
        label: t3(portalLang, 'Company master data', 'Unternehmens-Stammdaten', 'البيانات الأساسية للشركة'),
        done: syncedClientDocs.some((d) => d.area === 'formation'),
      },
      {
        key: 'contracts_correspondence',
        label: t3(portalLang, 'Contracts & authority letters', 'Verträge & Behördenschreiben', 'العقود والمراسلات'),
        done: syncedClientDocs.some(
          (d) => d.area === 'correspondence' || d.category === 'contract',
        ),
      },
    ];
  }, [activePeriod, syncedClientDocs, portalLang]);

  const handleOpenUploadForArea = (area: UploadAreaId) => {
    setSelectedUploadArea(area);
    handleTabChange('upload');
  };

  const handleReplaceDocument = async (docId: string, newFile: File, clientNote?: string) => {
    const existingDoc = clientDocs.find((d) => d.id === docId);
    const category = existingDoc?.category || 'accounting';
    const blobUrl = typeof URL !== 'undefined' ? URL.createObjectURL(newFile) : undefined;
    setReplacementError(null);
    setReplacementNotice(null);
    try {
      if (!resolvedClientFolder) {
        throw new Error('Your client storage folder is missing. Sign in again before replacing this file.');
      }
      const uploaded = await uploadAccountingDriveFile(
        newFile,
        resolvedClientFolder,
        category,
        undefined,
        activePeriod ? { year: activePeriod.year, month: activePeriod.month } : undefined,
        { allowLocalFallback: false, createDemoOcrRecord: false },
      );
      let cleanupWarning = '';
      if (docId && !docId.startsWith('doc_new_') && !docId.startsWith('doc_default_')) {
        try {
          await deleteAccountingDriveFile(docId, 'client');
        } catch (error) {
          console.warn('Replacement was saved, but the prior Drive file could not be removed:', error);
          cleanupWarning = ' The previous file could not be removed and may still appear in your file list.';
        }
      }
      updateDocument(docId, {
        name: newFile.name,
        sizeBytes: newFile.size,
        status: 'processing',
        workflowStage: 'validation',
        contentUrl: blobUrl,
        validationWarnings: [],
        clientRequest: undefined,
        note: clientNote
          ? `Client uploaded corrected file: ${clientNote}`
          : 'Corrected replacement uploaded. Verifying details.',
        reviewHistory: [
          ...(existingDoc?.reviewHistory || []),
          {
            at: new Date().toISOString(),
            action: 'Document Replaced',
            details: `Uploaded corrected replacement: ${uploaded.filename}`,
          },
        ],
      });
      setCorrectionModalDoc(null);
      setReplacementNotice(`Corrected document "${uploaded.filename}" was saved to your client folder.${cleanupWarning}`);
      setTimeout(() => setReplacementNotice(null), 8000);
    } catch (err) {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      setReplacementError(err instanceof Error ? err.message : 'The replacement was not saved. Please try again.');
    }
  };

  const safeLang = portalLang === 'fa' ? 'en' : portalLang;

  return (
    <div className="space-y-5">
      {/* Replacement Success Banner */}
      {replacementNotice && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-900 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-full bg-emerald-200 text-emerald-800">
              ✓
            </span>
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
      {replacementError && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-900 shadow-sm">
          <span>{replacementError}</span>
          <button type="button" onClick={() => setReplacementError(null)} aria-label="Dismiss error" className="text-rose-700 hover:text-rose-900">
            <X className="size-4" />
          </button>
        </div>
      )}

      {/* PAGE 1: HOME / AREAS / MONTHLY OVERVIEW */}
      {activeTab === 'months' && (
        <>
          {/* Hero / Welcome Section */}
          {dashboardView !== 'areas' && (
            <section
              aria-label="Client dashboard greeting"
              className="relative overflow-hidden rounded-2xl border border-[#22375d] bg-gradient-to-br from-[#0f1f3d] via-[#18345d] to-[#244b77] p-3.5 sm:p-5 text-white shadow-[0_16px_38px_-24px_rgba(15,31,61,.65)]"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -end-12 -top-20 size-40 sm:size-56 rounded-full border-[20px] sm:border-[28px] border-white/[.04]"
              />
              <div className="relative flex flex-col gap-2.5 sm:gap-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[.14em] text-[#e3c36d]">
                    {t3(
                      safeLang,
                      'FinTax Consulting Client Portal',
                      'FinTax Consulting Mandantenportal',
                      'بوابة عملاء FinTax للاستشارات',
                    )}
                  </p>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-medium text-white/90 shrink-0">
                    <span className="size-1.5 rounded-full bg-emerald-400" />
                    {t3(safeLang, 'Active Client', 'Aktiver Mandant', 'عميل نشط')}
                  </span>
                </div>

                <div>
                  <h1 className="font-serif text-lg sm:text-2xl font-semibold tracking-tight text-white leading-tight break-words">
                    {greeting}, <span className="text-[#e3c36d]">{clientCompanyName}</span>
                  </h1>
                  <p className="mt-0.5 text-[11px] sm:text-xs text-white/80 line-clamp-1 sm:line-clamp-none">
                    {t3(
                      safeLang,
                      'Your documents and monthly checklist, all in one place.',
                      'Ihre Dokumente und monatliche Checkliste an einem Ort.',
                      'مستنداتك وقائمتك الشهرية، كلها في مكان واحد.',
                    )}
                    <span className="hidden sm:inline">
                      {' '}
                      · {advisorFirm} · {t3(safeLang, 'Advisor ID:', 'Berater-ID:', 'معرف المستشار:')}{' '}
                      {advisorId}
                    </span>
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] items-center gap-2.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => handleTabChange('tasks')}
                    className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs text-white text-left hover:bg-white/15 transition cursor-pointer min-h-[42px]"
                  >
                    <CalendarClock className="size-3.5 text-[#F0D18B] shrink-0" />
                    <span className="font-medium text-white/80">
                      {t3(safeLang, 'Next:', 'Weiter:', 'التالي:')}
                    </span>
                    <span className="font-semibold text-white truncate text-[11px] sm:text-xs">
                      {checklistSummary}
                    </span>
                    <span className="ms-auto text-[10px] text-[#e3c36d] font-bold shrink-0">
                      {t3(safeLang, 'Checklist →', 'Liste →', 'القائمة ←')}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTabChange('areas')}
                    className="client-main-upload-action flex items-center justify-center gap-2 rounded-xl bg-[#0B7F99] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#096A80] active:scale-[0.99] min-h-[42px] w-full sm:w-auto shrink-0 cursor-pointer"
                  >
                    <Upload className="size-3.5" />
                    <span>
                      {t3(safeLang, 'Upload a document', 'Dokument hochladen', 'رفع مستند')}
                    </span>
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Sub-View Selector */}
          <div className="flex items-center justify-between gap-3">
            <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-100/90 border border-slate-200/80 shadow-inner w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setDashboardView('home')}
                className={`flex items-center justify-center gap-1.5 rounded-xl px-3 sm:px-4 py-2 min-h-[38px] text-xs font-bold transition-all cursor-pointer ${dashboardView === 'home'
                  ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/70'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                <span>{t3(safeLang, 'Home', 'Start', 'الرئيسية')}</span>
              </button>
              <button
                type="button"
                onClick={() => setDashboardView('areas')}
                className={`flex items-center justify-center gap-1.5 rounded-xl px-3 sm:px-4 py-2 min-h-[38px] text-xs font-bold transition-all cursor-pointer ${dashboardView === 'areas'
                  ? 'bg-white text-[#1E7A4F] shadow-sm ring-1 ring-slate-200/70'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                <Sparkles className="size-3.5" />
                <span>{t3(safeLang, 'Your areas', 'Ihre Bereiche', 'مجالاتك')}</span>
                {openTasks.length > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-black flex items-center justify-center">
                    {openTasks.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setDashboardView('monthly')}
                className={`flex items-center justify-center gap-1.5 rounded-xl px-3 sm:px-4 py-2 min-h-[38px] text-xs font-bold transition-all cursor-pointer ${dashboardView === 'monthly'
                  ? 'bg-white text-[#0B7F99] shadow-sm ring-1 ring-slate-200/70'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                <Calendar className="size-3.5" />
                <span className="sm:hidden">{t3(safeLang, 'Months', 'Monate', 'الأشهر')}</span>
                <span className="hidden sm:inline">
                  {t3(safeLang, '12-Month Overview', '12-Monats-Übersicht', 'نظرة 12 شهراً')}
                </span>
              </button>
            </div>
          </div>

          {dashboardView === 'home' && (
            <ClientHomeDashboard
              lang={safeLang}
              greeting={greeting}
              contactName={portalSync.capabilities.contactName || activeClient?.name || ''}
              companyName={clientCompanyName}
              items={portalSync.items}
              invoices={portalSync.invoices}
              capabilities={portalSync.capabilities}
              selectedMonth={selectedMonth}
              checklistRows={enrichedChecklistRows}
              documents={syncedClientDocs}
              onChangeLanguage={onLanguageChange}
              onOpenMonthlyView={() => setDashboardView('monthly')}
              onOpenArea={(area, subAction) => {
                setPortalArea(area);
                setPortalSubAction(subAction || null);
                setDashboardView('areas');
              }}
            />
          )}

          {dashboardView === 'areas' && (
            <div id="client-portal-areas">
              <KanzleiClientPortal
                lang={safeLang}
                companyName={clientCompanyName}
                advisorFirm={advisorFirm}
                activePeriodLabel={activePeriod ? `${activePeriod.month}/${activePeriod.year}` : ''}
                liveDocCount={liveVaultFiles.length || syncedClientDocs.length}
                documents={syncedClientDocs}
                clientKey={resolvedClientFolder}
                activeClientName={activeClient?.name}
                activeClientEmail={activeClientEmail}
                categoryCounts={driveCategoryCounts}
                onRespondToRequest={onRespondToRequest}
                controlledArea={portalArea}
                controlledSubAction={portalSubAction}
                onAreaChange={(a) => {
                  setPortalArea(a);
                  if (!a) setPortalSubAction(null);
                }}
                onOpenMonthlyView={() => setDashboardView('monthly')}
                onOpenHelp={onOpenHelp}
              />
            </div>
          )}

          {dashboardView === 'monthly' && (
            <ClientMonthlyDashboard
              documents={syncedClientDocs}
              currentClientEmail={activeClientEmail}
              companyName={clientCompanyName}
              liveDataAvailable={liveVaultReady || syncedClientDocs.length > 0}
              periods={clientPeriods}
              activePeriod={activePeriod}
              onSubmitPeriod={(periodId) => {
                onSelectPeriod?.(periodId);
                onFinishPeriod?.();
              }}
            />
          )}
        </>
      )}

      {/* PAGE 2: YOUR AREAS UPLOAD VIEW */}
      {activeTab === 'upload' && (
        <ClientUploadInterface
          companyName={clientCompanyName}
          initialArea={selectedUploadArea === 'contracts' ? 'correspondence' : selectedUploadArea}
          clientFolder={resolvedClientFolder}
          onGoToDashboard={() => handleTabChange('months')}
        />
      )}

      {/* PAGE 3: MESSAGES & INBOX */}
      {activeTab === 'tasks' && (
        <motion.div
          key="tasks-view"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2 }}
        >
          <ClientMessagesPage
            lang={safeLang}
            clientName={portalSync.capabilities.contactName || activeClient?.name || 'Client'}
            items={portalSync.items}
            queries={portalSync.queries}
            clientKey={resolvedClientFolder}
            companyName={clientCompanyName}
            onRefresh={portalSync.refresh}
            correspondenceRecords={correspondenceRecords}
            bookkeepingRecords={bookkeepingRecords}
            liveMessagesLoading={liveMessagesLoading}
            liveMessagesError={liveMessagesError}
            onOpenBookkeeping={() => {
              setPortalArea('fibu');
              setPortalSubAction(null);
              setDashboardView('areas');
              handleTabChange('months');
            }}
          />
        </motion.div>
      )}

      {/* PAGE 4: DOCUMENT HISTORY & ARCHIVE */}
      {activeTab === 'documents' && (
        <ClientDocumentHistoryPage
          documents={syncedClientDocs}
          visibleDocuments={visibleHistoryDocs}
          documentFolders={['accounting', 'payroll', 'formation', 'correspondence']}
          filter={docHistoryFilter}
          documentSearch={docHistorySearch}
          folderFilter={docFolderFilter}
          expandedId={expandedDocId}
          lang={safeLang}
          reduceMotion={false}
          onFilterChange={setDocHistoryFilter}
          onDocumentSearchChange={setDocHistorySearch}
          onFolderFilterChange={setDocFolderFilter}
          onExpandedIdChange={setExpandedDocId}
          onUploadReplacement={(doc) => setCorrectionModalDoc(doc)}
          onRefresh={refreshVault}
        />
      )}

      {/* PAGE 5: ACCOUNT & PROFILE SETTINGS */}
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
                    <h3 className="text-sm font-bold text-slate-900 truncate">{previewDoc.name}</h3>
                    <p className="text-[11px] text-slate-500">
                      {previewDoc.category.replace(/_/g, ' ')} ·{' '}
                      {(previewDoc.sizeBytes ? previewDoc.sizeBytes / 1024 : 120).toFixed(0)} KB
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
                    <span className="text-slate-500">
                      {t3(safeLang, 'Status', 'Status', 'الحالة')}
                    </span>
                    <span className="font-bold text-slate-900 capitalize">
                      {previewDoc.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  {previewDoc.fields?.counterparty && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">
                        {t3(safeLang, 'Counterparty / Issuer', 'Aussteller', 'الطرف الآخر')}
                      </span>
                      <span className="font-bold text-slate-900">
                        {previewDoc.fields.counterparty}
                      </span>
                    </div>
                  )}
                  {previewDoc.fields?.grossAmount && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">
                        {t3(safeLang, 'Gross Amount', 'Bruttobetrag', 'المبلغ الإجمالي')}
                      </span>
                      <span className="font-bold text-[#0B7F99]">
                        {previewDoc.fields.grossAmount}
                      </span>
                    </div>
                  )}
                  {previewDoc.fields?.documentDate && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">
                        {t3(safeLang, 'Document Date', 'Belegdatum', 'تاريخ المستند')}
                      </span>
                      <span className="font-medium text-slate-800">
                        {previewDoc.fields.documentDate}
                      </span>
                    </div>
                  )}
                  {previewDoc.fields?.reference && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">
                        {t3(safeLang, 'Reference Number', 'Referenz', 'الرقم المرجعي')}
                      </span>
                      <span className="font-mono text-slate-800">
                        {previewDoc.fields.reference}
                      </span>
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
                  {t3(safeLang, 'Close', 'Schließen', 'إغلاق')}
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  className="bg-[#0B7F99] hover:bg-[#096A80] text-white rounded-xl text-xs font-bold"
                  onClick={() => {
                    const blob = new Blob(
                      [`FinTax Document\nName: ${previewDoc.name}\nStatus: ${previewDoc.status}`],
                      { type: 'text/plain' },
                    );
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = previewDoc.name;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  icon={<Download className="size-3.5" />}
                >
                  {t3(safeLang, 'Download', 'Herunterladen', 'تنزيل')}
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