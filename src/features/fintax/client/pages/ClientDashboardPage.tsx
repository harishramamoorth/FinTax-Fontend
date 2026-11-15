'use client';

import { useState, useEffect } from 'react';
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
} from 'lucide-react';
import type { AssistantLanguage } from '../clientAssistant';
import type { DemoCategory, DemoDocument } from '../../shared/demoWorkflow';
import type { MonthlyPeriod } from '../../shared/storage/models';
import type { ClientDemoProfile } from '../../shared/clientDemoData';
import { t3 } from '../clientPageUtils';
import { portalText, usePortalLanguage } from '../../shared/portalLanguage';
import ClientMonthlyDashboard from '../components/ClientMonthlyDashboard';
import ClientUploadInterface, { type UploadAreaId } from '../components/ClientUploadInterface';
import ClientApprovedCsvSection from '../components/ClientApprovedCsvSection';
import ClientDocumentRegister from '../components/ClientDocumentRegister';
import ClientCorrectionModal from '../components/ClientCorrectionModal';
import { useDemoDocumentsStore } from '@/stores/demoDocumentsStore';

type DocumentFilter = 'all' | 'processing' | 'attention' | 'approved';
export type ClientArea = 'formation' | 'payroll' | 'accounting' | 'correspondence';
export type ClientDashboardTab = 'months' | 'upload' | 'csv' | 'documents' | 'tasks';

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
}

export default function ClientDashboardPage({
  activeClient,
  activeClientEmail,
  advisorFirm = 'FinTax Consulting',
  advisorId = '7',
  documents: allDocuments,
  clientPeriods = [],
  activePeriod,
  onSelectPeriod,
  onFinishPeriod,
  language,
  greeting,
  activeTab: activeTabProp,
  onTabChange: onTabChangeProp,
}: ClientDashboardPageProps) {
  const [internalTab, setInternalTab] = useState<ClientDashboardTab>('months');
  const activeTab = activeTabProp ?? internalTab;
  const handleTabChange = (tab: ClientDashboardTab) => {
    setInternalTab(tab);
    onTabChangeProp?.(tab);
  };

  useEffect(() => {
    if (activeTabProp) {
      setInternalTab(activeTabProp);
      if (activeTabProp === 'months') {
        setDashboardView('monthly');
      }
    }
  }, [activeTabProp]);

  const [dashboardView, setDashboardView] = useState<'monthly' | 'categories'>('monthly');
  const [selectedUploadArea, setSelectedUploadArea] = useState<UploadAreaId>('accounting');

  const updateDocument = useDemoDocumentsStore((state) => state.updateDocument);
  const addDocument = useDemoDocumentsStore((state) => state.addDocument);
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
  const financialYearStart = selectedPeriodDate.getMonth() + 1 >= 4
    ? selectedPeriodDate.getFullYear()
    : selectedPeriodDate.getFullYear() - 1;
  const selectedFinancialYear = `${financialYearStart}–${financialYearStart + 1}`;

  const clientCompanyName = activeClient.company || activeClient.name || 'Your company';
  const clientDocs = allDocuments.filter((d) => d.clientId === activeClientEmail || !d.clientId);

  const processing = clientDocs.filter((d) => d.status === 'processing' || d.status === 'review');
  const attention = clientDocs.filter((d) => ['needs_information', 'rejected', 'action_required', 'password_required'].includes(d.status));
  const approved = clientDocs.filter((d) => d.status === 'approved');

  const companyDocs = clientDocs.filter((d) => d.area === 'formation' || ['company_formation', 'commercial_register', 'identity_document'].includes(d.category));
  const payrollDocs = clientDocs.filter((d) => d.area === 'payroll' || ['payroll', 'timesheet', 'sick_note', 'employee_record'].includes(d.category));
  const accountingDocs = clientDocs.filter((d) => (!d.area || d.area === 'accounting') && ['bank_statement', 'purchase_invoice', 'sales_invoice', 'receipt', 'cash_book'].includes(d.category));
  const correspondenceDocs = clientDocs.filter((d) => d.area === 'correspondence' || ['correspondence', 'other_correspondence', 'other'].includes(d.category));

  const handleOpenUploadForArea = (area: UploadAreaId) => {
    setSelectedUploadArea(area);
    handleTabChange('upload');
  };

  const handleReplaceDocument = (docId: string, newFile: File, clientNote?: string) => {
    updateDocument(docId, {
      name: newFile.name,
      sizeBytes: newFile.size,
      status: 'processing',
      workflowStage: 'validation',
      note: clientNote ? `Client uploaded corrected file: ${clientNote}` : 'Client replaced document. Re-checking arithmetic.',
      reviewHistory: [
        {
          at: new Date().toISOString(),
          action: 'Document Replaced',
          details: `Uploaded corrected replacement: ${newFile.name}`,
        },
      ],
    });
    setCorrectionModalDoc(null);
  };

  return (
    <div className="space-y-5">
      {/* ─────────────────────────────────────────────────────────────
          PAGE 1: MONTHS / OVERVIEW (Matching design mockup)
         ───────────────────────────────────────────────────────────── */}
      {activeTab === 'months' && (
        <>
          {/* 1. Hero / Welcome Section (Mobile-First Responsive) */}
          <section
            aria-label="Client dashboard greeting"
            className="relative overflow-hidden rounded-2xl border border-[#22375d] bg-gradient-to-br from-[#0f1f3d] via-[#18345d] to-[#244b77] p-4 sm:p-7 text-white shadow-[0_16px_38px_-24px_rgba(15,31,61,.65)]"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -end-12 -top-20 size-56 rounded-full border-[28px] border-white/[.04]"
            />
            <div className="relative flex flex-col gap-3.5 sm:gap-4">
              {/* Portal Heading & Active Client Badge */}
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-[#e3c36d]">
                  {t3(portalLang, 'FinTax Consulting Client Portal', 'FinTax Consulting Mandantenportal', 'بوابة عملاء FinTax للاستشارات')}
                </p>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[10px] font-medium text-white/90">
                  <span className="size-1.5 rounded-full bg-emerald-400" />
                  {t3(portalLang, 'Active Client', 'Aktiver Mandant', 'عميل نشط')}
                </span>
              </div>

              {/* Responsive Greeting Text (Never cuts off) */}
              <div>
                <h1 className="font-serif text-xl sm:text-3xl font-semibold tracking-tight text-white leading-tight break-words">
                  {greeting},{' '}
                  <span className="text-[#e3c36d]">{clientCompanyName}</span>
                </h1>
                <p className="mt-1 text-xs sm:text-sm leading-relaxed text-white/80">
                  {t3(portalLang, 'Your documents and monthly checklist, all in one place.', 'Ihre Dokumente und monatliche Checkliste an einem Ort.', 'مستنداتك وقائمتك الشهرية، كلها في مكان واحد.')}
                  <span className="hidden sm:inline"> · {advisorFirm} · {t3(portalLang, 'Advisor ID:', 'Berater-ID:', 'معرف المستشار:')} {advisorId}</span>
                </p>
              </div>

              {/* Next Step Information: Compact Notification Card */}
              <button
                type="button"
                onClick={() => handleTabChange('tasks')}
                className="flex items-center gap-2.5 rounded-xl border border-white/15 bg-white/10 p-2.5 sm:px-3.5 sm:py-2 text-xs text-white text-left hover:bg-white/15 transition cursor-pointer"
              >
                <CalendarClock className="size-4 text-[#F0D18B] shrink-0" />
                <span className="font-medium text-white/80">{t3(portalLang, 'Next step:', 'Nächster Schritt:', 'الخطوة التالية:')}</span>
                <span className="font-semibold text-white">
                  {checklistSummary}
                </span>
                <span className="ms-auto text-[10px] text-[#e3c36d] underline font-bold">{t3(portalLang, 'View checklist →', 'Checkliste ansehen →', 'عرض القائمة ←')}</span>
              </button>

              {/* Upload a Document Button: Full-width on mobile */}
              <button
                type="button"
                onClick={() => handleTabChange('upload')}
                className="client-main-upload-action flex w-full sm:w-auto sm:self-start min-h-11 items-center justify-center gap-2 rounded-xl bg-[#0B7F99] px-5 text-xs sm:text-sm font-bold text-white shadow-sm transition hover:bg-[#096A80] active:scale-[0.99]"
              >
                <Upload className="size-4" />
                <span>{t3(portalLang, 'Upload a document', 'Dokument hochladen', 'رفع مستند')}</span>
              </button>
            </div>
          </section>

          {/* Quick Sub-View Selector (Monthly Dashboard vs Company Vault & Tasks) */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 pb-2">
            <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setDashboardView('monthly')}
                className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  dashboardView === 'monthly'
                    ? 'bg-white text-[#0B7F99] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Calendar className="size-3.5" />
                <span className="sm:hidden">{t3(portalLang, 'Months', 'Monate', 'الأشهر')}</span>
                <span className="hidden sm:inline">{t3(portalLang, 'Monthly Accounting (12 Months)', 'Monatliche Buchhaltung (12 Monate)', 'المحاسبة الشهرية (12 شهرًا)')}</span>
              </button>
              <button
                type="button"
                onClick={() => setDashboardView('categories')}
                className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  dashboardView === 'categories'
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
            </div>
          </div>

          {/* VIEW A: Primary Monthly Accounting Command Center */}
          {dashboardView === 'monthly' && (
            <ClientMonthlyDashboard
              documents={clientDocs}
              currentClientEmail={activeClientEmail}
              companyName={clientCompanyName}
              activeTab="months"
              onTabChange={(t) => handleTabChange(t as ClientDashboardTab)}
              onUpdateDocument={(docId, update) => updateDocument(docId, update)}
              onAddDocuments={(newDocs) => {
                newDocs.forEach((document) => addDocument({ ...document, clientId: activeClientEmail, sample: false } as DemoDocument));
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
                <div className="flex-1 flex flex-col items-center justify-center rounded-xl bg-[#FDF6E9] py-2 px-1 text-center border border-[#F6E9D5]/70">
                  <div className="flex items-center gap-1.5 font-extrabold text-slate-900 text-sm sm:text-base">
                    <ListChecks className="size-4 text-[#C98A2C]" />
                    <span>{allDocuments.length}</span>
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

                {/* 3. Action */}
                <div className="flex-1 flex flex-col items-center justify-center py-2 px-1 text-center">
                  <div className="flex items-center gap-1 font-bold text-slate-800 text-sm sm:text-base">
                    <AlertCircle className="size-3.5 sm:size-4 text-slate-600" />
                    <span>{attention.length}</span>
                  </div>
                  <span className="text-[11px] font-medium text-slate-500 mt-0.5">Action</span>
                </div>

                {/* 4. Done */}
                <div className="flex-1 flex flex-col items-center justify-center py-2 px-1 text-center">
                  <div className="flex items-center gap-1 font-bold text-slate-800 text-sm sm:text-base">
                    <CheckCircle2 className="size-3.5 sm:size-4 text-slate-600" />
                    <span>{approved.length}</span>
                  </div>
                  <span className="text-[11px] font-medium text-slate-500 mt-0.5">Done</span>
                </div>
              </div>

              {/* 4 Category Cards in 2x2 Grid: Compact on Mobile */}
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3 sm:grid-cols-4">
                {/* Card 1: Company documents */}
                <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-2.5 sm:p-3.5 shadow-xs hover:shadow-sm transition-all min-h-[110px] sm:min-h-[136px]">
                  <div>
                    <span className="flex size-7 sm:size-9 items-center justify-center rounded-lg sm:rounded-xl bg-[#FFF7E8] text-[#C98A2C] mb-1.5 sm:mb-2 shadow-xs">
                      <Building2 className="size-3.5 sm:size-4" />
                    </span>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">Company documents</h4>
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-2.5 sm:mt-4 pt-1">
                    <span className="text-[11px] sm:text-xs text-slate-500 font-medium">
                      {companyDocs.length} {companyDocs.length === 1 ? 'file' : 'files'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenUploadForArea('formation')}
                      className="flex items-center gap-1 rounded-lg sm:rounded-xl bg-[#0F1E36] hover:bg-[#1A2E4E] text-white px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-bold transition shadow-xs active:scale-95"
                    >
                      <Upload className="size-3" />
                      <span>Upload</span>
                    </button>
                  </div>
                </div>

                {/* Card 2: Payroll */}
                <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-2.5 sm:p-3.5 shadow-xs hover:shadow-sm transition-all min-h-[110px] sm:min-h-[136px]">
                  <div>
                    <span className="flex size-7 sm:size-9 items-center justify-center rounded-lg sm:rounded-xl bg-[#EAF7EE] text-[#22864C] mb-1.5 sm:mb-2 shadow-xs">
                      <Users className="size-3.5 sm:size-4" />
                    </span>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">Payroll</h4>
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-2.5 sm:mt-4 pt-1">
                    <span className="text-[11px] sm:text-xs text-slate-500 font-medium">
                      {payrollDocs.length} {payrollDocs.length === 1 ? 'file' : 'files'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenUploadForArea('payroll')}
                      className="flex items-center gap-1 rounded-lg sm:rounded-xl bg-[#0F1E36] hover:bg-[#1A2E4E] text-white px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-bold transition shadow-xs active:scale-95"
                    >
                      <Upload className="size-3" />
                      <span>Upload</span>
                    </button>
                  </div>
                </div>

                {/* Card 3: Accounting */}
                <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-2.5 sm:p-3.5 shadow-xs hover:shadow-sm transition-all min-h-[110px] sm:min-h-[136px]">
                  <div>
                    <span className="flex size-7 sm:size-9 items-center justify-center rounded-lg sm:rounded-xl bg-[#EDF5FD] text-[#2B79D4] mb-1.5 sm:mb-2 shadow-xs">
                      <Receipt className="size-3.5 sm:size-4" />
                    </span>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">Accounting</h4>
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-2.5 sm:mt-4 pt-1">
                    <span className="text-[11px] sm:text-xs text-slate-500 font-medium">
                      {accountingDocs.length} {accountingDocs.length === 1 ? 'file' : 'files'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenUploadForArea('accounting')}
                      className="flex items-center gap-1 rounded-lg sm:rounded-xl bg-[#0F1E36] hover:bg-[#1A2E4E] text-white px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-bold transition shadow-xs active:scale-95"
                    >
                      <Upload className="size-3" />
                      <span>Upload</span>
                    </button>
                  </div>
                </div>

                {/* Card 4: Correspondence */}
                <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-2.5 sm:p-3.5 shadow-xs hover:shadow-sm transition-all min-h-[110px] sm:min-h-[136px]">
                  <div>
                    <span className="flex size-7 sm:size-9 items-center justify-center rounded-lg sm:rounded-xl bg-[#F7EEFB] text-[#8E44AD] mb-1.5 sm:mb-2 shadow-xs">
                      <Mail className="size-3.5 sm:size-4" />
                    </span>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">Correspondence</h4>
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-2.5 sm:mt-4 pt-1">
                    <span className="text-[11px] sm:text-xs text-slate-500 font-medium">
                      {correspondenceDocs.length} {correspondenceDocs.length === 1 ? 'file' : 'files'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenUploadForArea('correspondence')}
                      className="flex items-center gap-1 rounded-lg sm:rounded-xl bg-[#0F1E36] hover:bg-[#1A2E4E] text-white px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-bold transition shadow-xs active:scale-95"
                    >
                      <Upload className="size-3" />
                      <span>Upload</span>
                    </button>
                  </div>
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
          onUploadSuccess={(newDocs) => {
            newDocs.forEach((document) => addDocument({ ...document, clientId: activeClientEmail, sample: false } as DemoDocument));
          }}
          onGoToDashboard={() => handleTabChange('months')}
          onGoToRegister={() => handleTabChange('documents')}
        />
      )}

      {/* ─────────────────────────────────────────────────────────────
          PAGE 4: DEDICATED APPROVED CSVS PAGE
         ───────────────────────────────────────────────────────────── */}
      {activeTab === 'csv' && (
        <ClientApprovedCsvSection
          selectedCompany={clientCompanyName}
          selectedYear={selectedFinancialYear}
          onBack={() => handleTabChange('months')}
        />
      )}

      {/* ─────────────────────────────────────────────────────────────
          PAGE 5: DEDICATED DOCUMENT REGISTER PAGE
         ───────────────────────────────────────────────────────────── */}
      {activeTab === 'documents' && (
        <ClientDocumentRegister
          documents={clientDocs}
          companyName={clientCompanyName}
          initialMonthFilter="all"
          onBack={() => handleTabChange('months')}
          onReplaceDocument={(doc) => setCorrectionModalDoc(doc)}
          onOpenUploadTab={() => handleTabChange('upload')}
        />
      )}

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
