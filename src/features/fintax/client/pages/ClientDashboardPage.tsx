'use client';

import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Download,
  FileCheck2,
  FileText,
  Home,
  LayoutGrid,
  RefreshCw,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import {
  getAccountingDriveFiles,
  getBackendBaseUrl,
  type DriveFile,
} from '@/services/driveFiles';
import { ensureLiveEventsConnected } from '@/services/liveEvents';
import type { AssistantLanguage } from '../clientAssistant';
import type { DemoCategory, DemoDocument } from '../../shared/demoWorkflow';
import type { MonthlyPeriod } from '../../shared/storage/models';
import type { ClientDemoProfile } from '../../shared/clientDemoData';
import { t3 } from '../clientPageUtils';
import { usePortalLanguage } from '../../shared/portalLanguage';
import ClientMonthlyDashboard from '../components/ClientMonthlyDashboard';
import ClientSettingsView from '../components/ClientSettingsView';
import KanzleiClientPortal, { type ClientPortalAreaKey } from '../components/KanzleiClientPortal';
import ClientHomeDashboard from '../components/portal/ClientHomeDashboard';
import ClientMessagesPage from './ClientMessagesPage';
import { usePortalSync } from '../api/portalSync';
import { inferDocumentType } from '../components/AccountingDriveFilesPanel';
import { readDemoSession } from '../../shared/demoAuth';

type DocumentFilter = 'all' | 'processing' | 'attention' | 'approved';
export type ClientArea = 'formation' | 'payroll' | 'accounting' | 'correspondence';
export type ClientDashboardTab = 'months' | 'areas' | 'tasks' | 'settings';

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
  accounting: ['Bank statements', 'Cash Statement'],
  correspondence: ['Letters from authorities', 'Contracts / lease agreements', 'Other documents'],
};

interface ClientDashboardPageProps {
  activeClient: ClientDemoProfile;
  activeClientEmail: string;
  activeTab?: ClientDashboardTab;
  homeNavigationSignal?: number;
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
  clientFolder?: string;
  darkMode?: boolean;
  onToggleTheme?: () => void;
  onLanguageChange?: (lang: 'en' | 'de' | 'ar') => void;
  onOpenHelp?: () => void;
}

export default function ClientDashboardPage({
  activeClient,
  activeClientEmail,
  advisorFirm = '',
  advisorId = '',
  clientFolder,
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
}: ClientDashboardPageProps) {
  const session = typeof window !== 'undefined' ? readDemoSession() : null;
  const resolvedClientFolder = useMemo(() => {
    if (clientFolder?.trim()) return clientFolder.trim();
    if (session?.clientFolder?.trim()) return session.clientFolder.trim();
    return '';
  }, [clientFolder, session]);

  const portalLang =
    usePortalLanguage((state) => state.language) || (language as AssistantLanguage) || 'en';

  // Navigation State
  const [internalTab, setInternalTab] = useState<ClientDashboardTab>('months');
  const activeTab = activeTabProp === 'areas' ? 'months' : activeTabProp ?? internalTab;
  const [dashboardView, setDashboardView] = useState<'home' | 'portal' | 'monthly'>('home');
  const [portalArea, setPortalArea] = useState<ClientPortalAreaKey | null>(null);
  const [portalSubAction, setPortalSubAction] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<DemoDocument | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleTabChange = (tab: ClientDashboardTab) => {
    setInternalTab(tab);
    onTabChangeProp?.(tab);
  };

  useEffect(() => {
    if (activeTabProp && activeTabProp !== 'areas') {
      setInternalTab(activeTabProp);
    }
  }, [activeTabProp]);

  useEffect(() => {
    if (activeTabProp !== 'areas') return;
    setDashboardView('portal');
    setPortalArea(null);
    setPortalSubAction(null);
  }, [activeTabProp]);

  useEffect(() => {
    if (homeNavigationSignal === 0) return;
    setDashboardView('home');
    setPortalArea(null);
    setPortalSubAction(null);
  }, [homeNavigationSignal]);

  const portalSync = usePortalSync(resolvedClientFolder || activeClientEmail, {
    companyName: activeClient?.company || activeClient?.name || '',
    contactName: activeClient?.name || '',
    kd: 0,
  });

  const selectedPeriodDate = activePeriod
    ? new Date(activePeriod.year, activePeriod.month - 1, 1)
    : new Date();
  const selectedMonth = selectedPeriodDate.toLocaleDateString(
    portalLang === 'de' ? 'de-DE' : portalLang === 'ar' ? 'ar-EG' : 'en-US',
    { month: 'long', year: 'numeric' },
  );

  const clientCompanyName =
    session?.userName || activeClient.company || activeClient.name || 'Client Workspace';

  // Live Drive / Vault Files Sync
  const [liveVaultFiles, setLiveVaultFiles] = useState<DriveFile[]>([]);
  const [liveVaultReady, setLiveVaultReady] = useState(false);
  const [vaultLoadError, setVaultLoadError] = useState<string | null>(null);

  const triggerManualSync = () => {
    if (!resolvedClientFolder) return;
    setIsRefreshing(true);
    getAccountingDriveFiles(resolvedClientFolder, 'all', { allowLocalFallback: false })
      .then((files) => {
        if (files) setLiveVaultFiles(files);
        portalSync.refresh?.();
      })
      .finally(() => setTimeout(() => setIsRefreshing(false), 450));
  };

  useEffect(() => {
    let active = true;
    const fetchVault = () => {
      if (!resolvedClientFolder) {
        setLiveVaultFiles([]);
        setVaultLoadError(
          t3(
            portalLang,
            'File storage is not configured for this client account.',
            'Dateispeicher ist für dieses Mandantenkonto nicht konfiguriert.',
            'لم يتم إعداد مساحة تخزين الملفات لهذا الحساب.',
          ),
        );
        setLiveVaultReady(true);
        return;
      }
      setLiveVaultReady(false);
      setVaultLoadError(null);
      getAccountingDriveFiles(resolvedClientFolder, 'all', { allowLocalFallback: false })
        .then((files) => {
          if (active && files) {
            setLiveVaultFiles(files);
            setLiveVaultReady(true);
          }
        })
        .catch((error: unknown) => {
          if (!active) return;
          setLiveVaultFiles([]);
          setVaultLoadError(error instanceof Error ? error.message : 'Could not load client files.');
          setLiveVaultReady(true);
        });
    };

    ensureLiveEventsConnected();
    fetchVault();

    const handleFilesChanged = (e: Event) => {
      const customEvt = e as CustomEvent<{
        clientFolder?: string;
        action?: string;
        file?: DriveFile;
      }>;
      const detail = customEvt.detail;
      if (detail?.clientFolder && detail.clientFolder !== resolvedClientFolder) return;
      const uploadedFile = detail?.action === 'upload' ? detail.file : undefined;
      if (uploadedFile) {
        setLiveVaultFiles((current) => [
          uploadedFile,
          ...current.filter((file) => file.id !== uploadedFile.id),
        ]);
      }
      fetchVault();
    };

    window.addEventListener('fintax-drive-files-changed', handleFilesChanged);
    return () => {
      active = false;
      window.removeEventListener('fintax-drive-files-changed', handleFilesChanged);
    };
  }, [resolvedClientFolder, portalLang]);

  // Safety polling every 30s while files are in OCR/pipeline processing
  useEffect(() => {
    const hasActiveProcessing = liveVaultFiles.some((f) =>
      ['unprocessed', 'extracted', 'mapped'].includes(f.pipeline_status || ''),
    );
    if (!hasActiveProcessing || !resolvedClientFolder) return;
    let active = true;
    const timer = window.setInterval(() => {
      getAccountingDriveFiles(resolvedClientFolder, 'all', { allowLocalFallback: false })
        .then((files) => {
          if (active && files) {
            setLiveVaultFiles(files);
            setVaultLoadError(null);
          }
        })
        .catch((error: unknown) => {
          if (active) {
            setVaultLoadError(
              error instanceof Error ? error.message : 'Could not refresh client files.',
            );
          }
        });
    }, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [liveVaultFiles, resolvedClientFolder]);

  // Map & deduplicate live Vault files
  const syncedClientDocs = useMemo(() => {
    if (liveVaultFiles.length === 0) return [];
    const seen = new Map<string, DemoDocument>();

    for (const file of liveVaultFiles) {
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
      const mapped: DemoDocument = {
        id: file.id,
        name: file.filename,
        clientId: activeClientEmail,
        periodId: file.month
          ? `${activeClientEmail}:${file.year}-${String(file.month).padStart(2, '0')}`
          : undefined,
        category: inferredCat,
        area,
        documentType: docType,
        sizeBytes: file.size_bytes,
        mime: file.mime_type || 'application/pdf',
        createdAt: file.uploaded_at,
        updatedAt: file.uploaded_at,
        status: file.warning
          ? 'action_required'
          : file.is_csv ||
              file.pipeline_status === 'ready_for_export' ||
              file.pipeline_status === 'exported'
            ? 'approved'
            : file.pipeline_status === 'needs_review'
              ? 'review'
              : 'processing',
        workflowStage: file.warning
          ? 'staff_review'
          : file.is_csv ||
              file.pipeline_status === 'ready_for_export' ||
              file.pipeline_status === 'exported'
            ? 'completed'
            : file.pipeline_status === 'needs_review'
              ? 'staff_review'
              : file.pipeline_status === 'extracted' || file.pipeline_status === 'mapped'
                ? 'checks'
                : undefined,
        clientSaved: true,
        sample: false,
        confidence: 0,
        note: file.warning ? `Action needed: ${file.warning}` : docType,
        validationWarnings: file.warning ? [file.warning] : [],
        clientRequest: file.warning
          ? { reason: file.warning, createdAt: file.uploaded_at }
          : undefined,
        contentUrl:
          file.content_url ||
          (file.id ? `${getBackendBaseUrl()}/api/files/${file.id}/content` : undefined),
        fields: {
          documentDate: '',
          reference: '',
          grossAmount: '',
          vatRate: '',
          vatAmount: '',
          netAmount: '',
          counterparty: '',
          description: docType,
          debitAccount: '',
          creditAccount: '',
        },
      };

      const key = (mapped.name || '').trim().toLowerCase();
      const existing = seen.get(key);
      if (!existing) {
        seen.set(key, mapped);
      } else {
        const existingTime = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
        const docTime = new Date(mapped.updatedAt || mapped.createdAt || 0).getTime();
        if (docTime > existingTime) seen.set(key, mapped);
      }
    }

    return Array.from(seen.values());
  }, [liveVaultFiles, activeClientEmail]);

  // Checklist rows synced with activePeriod or live vault documents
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

  const approvedCount = useMemo(
    () => syncedClientDocs.filter((d) => d.status === 'approved').length,
    [syncedClientDocs],
  );
  const attentionCount = useMemo(
    () =>
      syncedClientDocs.filter((d) =>
        ['action_required', 'needs_information', 'rejected', 'password_required'].includes(
          d.status,
        ),
      ).length,
    [syncedClientDocs],
  );

  const viewTabs = [
    {
      id: 'home' as const,
      label: t3(portalLang, 'Overview', 'Übersicht', 'الرئيسية'),
      icon: Home,
    },
    {
      id: 'portal' as const,
      label: t3(portalLang, '7 Areas', '7 Bereiche', 'الأقسام'),
      icon: LayoutGrid,
    },
    {
      id: 'monthly' as const,
      label: t3(portalLang, '12 Months', '12 Monate', 'السنة'),
      icon: Calendar,
    },
  ];

  const handleViewSwitch = (viewId: 'home' | 'portal' | 'monthly') => {
    setDashboardView(viewId);
    setPortalArea(null);
    setPortalSubAction(null);
    if (viewId === 'portal') onTabChangeProp?.('areas');
    else if (activeTabProp === 'areas') onTabChangeProp?.('months');
  };

  return (
    <div
      style={
        {
          '--portal-page': '#F8FAFC',
          '--portal-card': '#FFFFFF',
          '--portal-ink': '#0F172A',
          '--portal-muted': '#475569',
          '--portal-line': '#E2E8F0',
          '--portal-primary': '#0D9488',
          '--portal-deep': '#0F172A',
          '--portal-tint': '#CCFBF1',
          '--portal-accent': '#4F46E5',
        } as React.CSSProperties
      }
      className="mx-auto w-full max-w-7xl px-1 sm:px-0 space-y-4 sm:space-y-5 pb-24 lg:pb-8 text-slate-900"
    >
      {/* Storage / Vault Warning */}
      <AnimatePresence>
        {vaultLoadError && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            role="status"
            className="flex items-center gap-2.5 rounded-2xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-xs sm:text-sm font-medium text-amber-950 shadow-2xs"
          >
            <AlertTriangle className="size-4 shrink-0 text-amber-600" />
            <span>{vaultLoadError}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MOBILE COMPACT ACTION BAR (Only visible on < lg when inside sub-views so home screen stays uncluttered) */}
      {activeTab === 'months' && dashboardView !== 'home' && (
        <div className="flex lg:hidden items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => handleViewSwitch('home')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 shadow-2xs active:scale-95 transition"
          >
            <ArrowLeft className="size-4 text-teal-600" />
            <span>{t3(portalLang, 'Overview', 'Übersicht', 'الرئيسية')}</span>
          </button>

          <button
            type="button"
            onClick={triggerManualSync}
            aria-label={t3(portalLang, 'Refresh sync', 'Aktualisieren', 'تحديث')}
            className="flex size-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 active:scale-95 transition"
          >
            <RefreshCw className={`size-4 ${isRefreshing ? 'animate-spin text-teal-600' : ''}`} />
          </button>
        </div>
      )}

      {/* DESKTOP GLASS WORKSPACE HEADER (Hidden on mobile to eliminate double headers) */}
      <motion.header
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="hidden lg:block sticky top-0 z-30 rounded-2xl border border-slate-200/90 bg-white/90 px-5 py-3.5 backdrop-blur-md shadow-xs"
      >
        <div className="flex items-center justify-between gap-4">
          {/* Workspace Context */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-slate-900 via-indigo-950 to-teal-900 text-white font-extrabold text-sm shadow-xs">
              {clientCompanyName.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="m-0 truncate text-lg font-extrabold tracking-tight text-slate-900">
                  {clientCompanyName}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 border border-teal-200/80 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                  <Sparkles className="size-3 text-teal-600" />
                  {selectedMonth}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                {advisorFirm && <span>{advisorFirm}</span>}
                {advisorFirm && <span>·</span>}
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
                  <span className="size-1.5 rounded-full bg-teal-500 animate-pulse" />
                  {liveVaultReady
                    ? `${liveVaultFiles.length} ${t3(portalLang, 'documents synced', 'Dokumente synchronisiert', 'مستندات متزامنة')}`
                    : t3(portalLang, 'Syncing vault...', 'Synchronisiert...', 'جارٍ المزامنة...')}
                </span>
                <span>·</span>
                <span className="inline-flex items-center gap-1 font-semibold text-teal-700">
                  <FileCheck2 className="size-3.5" />
                  {approvedCount} {t3(portalLang, 'verified', 'geprüft', 'معتمد')}
                </span>
                {attentionCount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleViewSwitch('portal')}
                    className="inline-flex items-center gap-1 rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
                  >
                    <span>
                      {attentionCount} {t3(portalLang, 'action needed', 'Handlungsbedarf', 'إجراء مطلوب')}
                    </span>
                    <ArrowUpRight className="size-3" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Right Controls: View Switcher + Refresh + Quick Upload */}
          <div className="flex items-center gap-2.5">
            {activeTab === 'months' && (
              <div
                role="group"
                aria-label={t3(portalLang, 'Workspace views', 'Ansichten', 'طرق العرض')}
                className="relative inline-flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-1"
              >
                {viewTabs.map((tab) => {
                  const Icon = tab.icon;
                  const active = dashboardView === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleViewSwitch(tab.id)}
                      className={`relative z-10 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition-colors cursor-pointer ${
                        active ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="desktopWorkspacePill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 -z-10 rounded-lg bg-white shadow-xs border border-slate-200/70"
                        />
                      )}
                      <Icon className={`size-3.5 ${active ? 'text-teal-600' : ''}`} />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={triggerManualSync}
              title={t3(portalLang, 'Refresh sync', 'Aktualisieren', 'تحديث')}
              className="flex size-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition cursor-pointer"
            >
              <RefreshCw className={`size-4 ${isRefreshing ? 'animate-spin text-teal-600' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => {
                setDashboardView('portal');
                setPortalArea('fibu');
                if (activeTab !== 'months') handleTabChange('months');
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-slate-900 to-indigo-950 hover:from-slate-800 hover:to-indigo-900 px-3.5 text-xs font-bold text-white shadow-xs transition cursor-pointer"
            >
              <UploadCloud className="size-3.5 text-teal-400" />
              <span>{t3(portalLang, 'Quick Upload', 'Schnell-Upload', 'رفع سريع')}</span>
            </button>
          </div>
        </div>
      </motion.header>

      {/* ANIMATED MAIN VIEWPORT */}
      <AnimatePresence mode="wait">
        {activeTab === 'months' && (
          <motion.div
            key={`months-${dashboardView}-${portalArea || 'root'}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="space-y-4 sm:space-y-5"
          >
            {dashboardView === 'home' && (
              <ClientHomeDashboard
                lang={portalLang}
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
                onOpenMonthlyView={() => handleViewSwitch('monthly')}
                onOpenArea={(area, subAction) => {
                  setPortalArea(area);
                  setPortalSubAction(subAction || null);
                  setDashboardView('portal');
                }}
              />
            )}

            {dashboardView === 'portal' && (
              <div id="client-portal-areas">
                <KanzleiClientPortal
                  lang={portalLang}
                  companyName={clientCompanyName}
                  advisorFirm={advisorFirm}
                  activePeriodLabel={
                    activePeriod ? `${activePeriod.month}/${activePeriod.year}` : ''
                  }
                  activePeriod={activePeriod}
                  liveDocCount={liveVaultFiles.length || syncedClientDocs.length}
                  documents={syncedClientDocs}
                  clientKey={resolvedClientFolder}
                  activeClientName={activeClient?.name}
                  activeClientEmail={activeClientEmail}
                  categoryCounts={null}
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
                liveDataAvailable={liveVaultReady && !vaultLoadError}
                periods={clientPeriods}
                activePeriod={activePeriod}
                onSubmitPeriod={(periodId) => {
                  onSelectPeriod?.(periodId);
                  onFinishPeriod?.();
                }}
              />
            )}
          </motion.div>
        )}

        {activeTab === 'tasks' && (
          <motion.div
            key="tasks-view"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            <ClientMessagesPage
              lang={portalLang}
              clientName={portalSync.capabilities.contactName || activeClient?.name || 'Client'}
              items={portalSync.items}
              queries={portalSync.queries}
              clientKey={resolvedClientFolder}
              companyName={clientCompanyName}
              onRefresh={portalSync.refresh}
            />
          </motion.div>
        )}

        {activeTab === 'settings' && (
          <motion.div
            key="settings-view"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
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
          </motion.div>
        )}
      </AnimatePresence>

      {/* FLOATING 3-ITEM MOBILE VIEW PILL (Non-duplicative: switches only Overview / 7 Areas / 12 Months) */}
      <div className="fixed bottom-3 inset-x-0 z-40 flex justify-center px-4 pb-[env(safe-area-inset-bottom)] pointer-events-none lg:hidden">
        <nav
          aria-label={t3(portalLang, 'View switcher', 'Ansicht wechseln', 'تبديل العرض')}
          className="pointer-events-auto inline-flex items-center gap-1 rounded-2xl border border-slate-200/90 bg-white/95 p-1.5 shadow-xl backdrop-blur-md"
        >
          {viewTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === 'months' && dashboardView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (activeTab !== 'months') handleTabChange('months');
                  handleViewSwitch(tab.id);
                }}
                className={`relative z-10 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold transition-colors active:scale-95 ${
                  active ? 'text-white' : 'text-slate-600'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobileFloatingPill"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="absolute inset-0 -z-10 rounded-xl bg-slate-900 shadow-xs"
                  />
                )}
                <Icon className={`size-4 ${active ? 'text-teal-400' : 'text-slate-500'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* INSPECT DOCUMENT MODAL */}
      <AnimatePresence>
        {previewDoc && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ type: 'spring', stiffness: 380, damping: 30 }}
              className="relative w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700 shrink-0">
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
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">
                    {t3(portalLang, 'Status', 'Status', 'الحالة')}
                  </span>
                  <span className="font-bold text-slate-900 capitalize">
                    {previewDoc.status.replace(/_/g, ' ')}
                  </span>
                </div>
                {previewDoc.fields?.counterparty && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">
                      {t3(portalLang, 'Counterparty / Issuer', 'Aussteller', 'الطرف الآخر')}
                    </span>
                    <span className="font-bold text-slate-900">
                      {previewDoc.fields.counterparty}
                    </span>
                  </div>
                )}
                {previewDoc.fields?.grossAmount && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">
                      {t3(portalLang, 'Gross Amount', 'Bruttobetrag', 'المبلغ الإجمالي')}
                    </span>
                    <span className="font-bold text-teal-700">
                      {previewDoc.fields.grossAmount}
                    </span>
                  </div>
                )}
                {previewDoc.fields?.documentDate && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">
                      {t3(portalLang, 'Document Date', 'Belegdatum', 'تاريخ المستند')}
                    </span>
                    <span className="font-medium text-slate-800">
                      {previewDoc.fields.documentDate}
                    </span>
                  </div>
                )}
                {previewDoc.fields?.reference && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">
                      {t3(portalLang, 'Reference Number', 'Referenz', 'الرقم المرجعي')}
                    </span>
                    <span className="font-mono text-slate-800">{previewDoc.fields.reference}</span>
                  </div>
                )}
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
                  className="bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold"
                  onClick={() => {
                    if (previewDoc.contentUrl) {
                      window.open(previewDoc.contentUrl, '_blank', 'noopener,noreferrer');
                      return;
                    }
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
                  {t3(portalLang, 'Download', 'Herunterladen', 'تنزيل')}
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}