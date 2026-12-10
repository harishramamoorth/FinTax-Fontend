'use client';

import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Badge, Button, ProgressBar } from '@/components/ui/primitives';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  FileText,
  Folder,
  History,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type { AssistantLanguage } from '../domain/clientAssistant';
import type { DemoDocument } from '../../shared/demoWorkflow';
import { categoryLabel, formatBytes, PIPELINE, t3 } from '../clientPageUtils';
import { portalText, usePortalLanguage } from '../../shared/portalLanguage';

export type ClientDocumentFilter = 'all' | 'processing' | 'attention' | 'approved';

interface ClientDocumentHistoryPageProps {
  documents: DemoDocument[];
  visibleDocuments: DemoDocument[];
  documentFolders: string[];
  filter: ClientDocumentFilter;
  documentSearch: string;
  folderFilter: string;
  expandedId: string | null;
  lang: AssistantLanguage;
  reduceMotion: boolean | null;
  onFilterChange: (filter: ClientDocumentFilter) => void;
  onDocumentSearchChange: (search: string) => void;
  onFolderFilterChange: (folder: string) => void;
  onExpandedIdChange: (id: string | null) => void;
  onUploadReplacement?: (document: DemoDocument) => void;
  onRefresh?: () => Promise<void>;
}

export function maskSensitive(key: string, value: string, show: boolean): string {
  if (!value || show) return value;
  const k = key.toLowerCase();
  if (k.includes('iban')) {
    const clean = value.replace(/\s+/g, '');
    if (clean.length > 8) {
      return `${clean.slice(0, 4)} •••• •••• •••• ${clean.slice(-4)}`;
    }
    return '•••• •••• ••••';
  }
  if (
    k.includes('tax') ||
    k.includes('steuer') ||
    k.includes('passport') ||
    k.includes('idnumber') ||
    k.includes('social')
  ) {
    if (value.length > 4) {
      return `••••••••${value.slice(-4)}`;
    }
    return '••••••••';
  }
  return value;
}

export default function ClientDocumentHistoryPage({
  documents,
  visibleDocuments,
  documentFolders,
  filter,
  documentSearch,
  folderFilter,
  expandedId,
  lang,
  reduceMotion,
  onFilterChange,
  onDocumentSearchChange,
  onFolderFilterChange,
  onExpandedIdChange,
  onUploadReplacement,
  onRefresh,
}: ClientDocumentHistoryPageProps) {
  const [showSensitive, setShowSensitive] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshStatus, setRefreshStatus] = useState('');
  const touchStartY = useRef<number | null>(null);
  const portalLang = usePortalLanguage((state) => state.language) || lang;

  const statusCounts = useMemo(
    () => ({
      all: documents.length,
      processing: documents.filter((d) => d.status === 'processing' || d.status === 'review').length,
      attention: documents.filter((d) =>
        ['needs_information', 'rejected', 'action_required', 'password_required'].includes(d.status),
      ).length,
      approved: documents.filter((d) => d.status === 'approved').length,
    }),
    [documents],
  );

  const refresh = async () => {
    if (!onRefresh || refreshing) return;
    setRefreshing(true);
    setRefreshStatus(
      t3(portalLang, 'Refreshing documents…', 'Dokumente werden aktualisiert…', 'جارٍ تحديث المستندات…'),
    );
    try {
      await onRefresh();
      setRefreshStatus(
        t3(portalLang, 'Documents are up to date.', 'Dokumente sind aktuell.', 'المستندات محدّثة.'),
      );
      setTimeout(() => setRefreshStatus(''), 2500);
    } catch (error) {
      setRefreshStatus(
        error instanceof Error
          ? error.message
          : t3(portalLang, 'Could not refresh documents.', 'Aktualisierung fehlgeschlagen.', 'تعذر تحديث المستندات.'),
      );
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <section
      id="client-documents"
      onTouchStart={(event) => {
        touchStartY.current = event.touches[0]?.clientY ?? null;
      }}
      onTouchEnd={(event) => {
        const start = touchStartY.current;
        const end = event.changedTouches[0]?.clientY;
        touchStartY.current = null;
        const pageScroller = document.querySelector<HTMLElement>('[data-client-portal]');
        if (
          start !== null &&
          end !== undefined &&
          end - start > 70 &&
          (pageScroller?.scrollTop ?? window.scrollY) <= 0
        ) {
          void refresh();
        }
      }}
      className="scroll-mt-24 overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-2xs"
      aria-label={t3(portalLang, 'Your documents', 'Ihre Dokumente', 'مستنداتك')}
    >
      {/* Pull-to-refresh / Sync Status Banner */}
      {refreshStatus && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 border-b border-teal-100 bg-teal-50/80 px-4 py-2 text-xs font-semibold text-teal-900"
        >
          <RefreshCw className={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshStatus}</span>
        </div>
      )}

      {/* HEADER & MOBILE-FIRST FILTER CONTROLS */}
      <div className="space-y-3.5 border-b border-slate-100 p-4 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="m-0 text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
              {t3(portalLang, 'Your documents & files', 'Ihre Dokumente & Dateien', 'مستنداتك وملفاتك')}
            </h2>
            <p className="m-0 mt-1 text-xs text-slate-500 leading-relaxed">
              {t3(
                portalLang,
                'Sensitive numbers (IBANs, Tax IDs) are masked by default for your privacy.',
                'Sensible Nummern (IBAN, Steuer-ID) sind zum Schutz Ihrer Daten standardmäßig maskiert.',
                'يتم إخفاء الأرقام الحساسة (IBAN والرقم الضريبي) افتراضياً لحماية خصوصيتك.',
              )}
            </p>
          </div>

          {onRefresh && (
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={refreshing}
              aria-label={t3(portalLang, 'Refresh', 'Aktualisieren', 'تحديث')}
              className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 active:scale-95 transition"
            >
              <RefreshCw className={`size-4 ${refreshing ? 'animate-spin text-teal-600' : ''}`} />
            </button>
          )}
        </div>

        {/* Search + Folder + Sensitive Mask Row */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <label className="relative sm:col-span-5">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={documentSearch}
              onChange={(event) => onDocumentSearchChange(event.target.value)}
              placeholder={t3(
                portalLang,
                'Search name, IBAN, or text…',
                'Name, IBAN oder Text suchen…',
                'البحث بالاسم أو النص…',
              )}
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50/70 ps-9 pe-3 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-teal-600 focus:bg-white transition"
            />
          </label>

          <div className="grid grid-cols-2 gap-2 sm:col-span-7 sm:flex sm:items-center sm:justify-end">
            <label className="relative flex-1 sm:flex-none">
              <Folder className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
              <select
                value={folderFilter}
                onChange={(event) => onFolderFilterChange(event.target.value)}
                aria-label={t3(portalLang, 'Folder', 'Ordner', 'المجلد')}
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white ps-8 pe-3 text-xs font-bold text-slate-700 outline-none focus:border-teal-600 sm:w-44"
              >
                <option value="all">
                  {t3(portalLang, 'All folders', 'Alle Ordner', 'كل المجلدات')}
                </option>
                {documentFolders.map((folder) => (
                  <option key={folder} value={folder}>
                    {folder}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => setShowSensitive((show) => !show)}
              className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition active:scale-95 cursor-pointer ${
                showSensitive
                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {showSensitive ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              <span className="truncate">
                {showSensitive
                  ? portalText(portalLang === 'fa' ? 'en' : portalLang, 'hideSensitive')
                  : portalText(portalLang === 'fa' ? 'en' : portalLang, 'showSensitive')}
              </span>
            </button>
          </div>
        </div>

        {/* Horizontally Swipeable Status Filter Pills */}
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="tablist"
          aria-label={t3(portalLang, 'Filter documents', 'Dokumente filtern', 'تصفية المستندات')}
        >
          {(
            [
              ['all', t3(portalLang, 'All', 'Alle', 'الكل'), statusCounts.all],
              ['processing', t3(portalLang, 'In review', 'In Prüfung', 'قيد المراجعة'), statusCounts.processing],
              ['attention', t3(portalLang, 'Needs you', 'Handlungsbedarf', 'يحتاج إجراء'), statusCounts.attention],
              ['approved', t3(portalLang, 'Approved', 'Freigegeben', 'معتمد'), statusCounts.approved],
            ] as const
          ).map(([value, label, count]) => {
            const active = filter === value;
            return (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onFilterChange(value)}
                className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'border border-slate-200 bg-slate-50/80 text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-extrabold ${
                    active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* EMPTY STATE OR DOCUMENT LIST */}
      {visibleDocuments.length === 0 ? (
        <div className="px-5 py-14 text-center space-y-2">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <FileText className="size-6" />
          </div>
          <p className="m-0 text-sm font-bold text-slate-800">
            {documents.length
              ? t3(portalLang, 'No documents match this filter', 'Keine Dokumente gefunden', 'لا توجد مستندات مطابقة')
              : t3(portalLang, 'No documents added yet', 'Noch keine Dokumente vorhanden', 'لم تتم إضافة مستندات بعد')}
          </p>
          <p className="m-0 text-xs text-slate-500">
            {t3(portalLang, 'Files you upload will appear here automatically.', 'Hochgeladene Dateien erscheinen automatisch hier.', 'ستظهر الملفات التي ترفعها هنا تلقائياً.')}
          </p>
        </div>
      ) : (
        <ul key={filter} className="m-0 p-0 divide-y divide-slate-100">
          <AnimatePresence initial={false}>
            {visibleDocuments.map((item) => {
              const active = expandedId === item.id;
              const stageIndex = Math.max(
                0,
                PIPELINE.findIndex(([stage]) => stage === item.workflowStage),
              );

              return (
                <motion.li
                  key={item.id}
                  layout={!reduceMotion}
                  initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  id={`client-demo-document-${item.id}`}
                  className={`transition-colors ${active ? 'bg-slate-50/70' : 'bg-white'}`}
                >
                  {/* Row Trigger (Mobile-optimized 2-row stack on phones, single row on desktop) */}
                  <button
                    type="button"
                    aria-expanded={active}
                    onClick={() => onExpandedIdChange(active ? null : item.id)}
                    className="flex w-full items-start sm:items-center justify-between gap-3 p-4 sm:px-6 text-start hover:bg-slate-50/90 transition cursor-pointer"
                  >
                    <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                      <span
                        className={`mt-0.5 sm:mt-0 grid size-10 shrink-0 place-items-center rounded-xl ${
                          item.status === 'approved'
                            ? 'bg-teal-50 text-teal-700'
                            : item.status === 'action_required' || item.status === 'needs_information'
                              ? 'bg-rose-50 text-rose-600'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        <FileText className="size-4" />
                      </span>

                      <div className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-slate-900">
                          {item.name}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-slate-500">
                          {categoryLabel(item.category)} · {formatBytes(item.sizeBytes)}
                          {item.pageCount ? ` · ${item.pageCount}p` : ''}
                          {item.previousVersions?.length
                            ? ` · v${item.previousVersions.length + 1}`
                            : ''}
                        </span>

                        {/* Mobile-only Status + Confidence Sub-Row */}
                        <div className="mt-2 flex sm:hidden flex-wrap items-center gap-2">
                          <Badge
                            tone={
                              item.status === 'approved'
                                ? 'ok'
                                : item.status === 'review'
                                  ? 'warn'
                                  : item.status === 'processing'
                                    ? 'cyan'
                                    : 'bad'
                            }
                          >
                            {item.status === 'review'
                              ? t3(portalLang, 'Staff review', 'Prüfung', 'مراجعة')
                              : item.status === 'needs_information'
                                ? t3(portalLang, 'Needs info', 'Rückfrage', 'مطلوب رد')
                                : item.status.replace(/_/g, ' ')}
                          </Badge>
                          <span className="font-mono text-[11px] font-semibold text-slate-400">
                            {Math.round(item.confidence * 100)}%
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Desktop Status + Confidence + Chevron */}
                    <div className="flex shrink-0 items-center gap-2.5">
                      {item.status === 'processing' && (
                        <span className="hidden md:block w-24">
                          <ProgressBar value={item.processingProgress ?? 0} active />
                        </span>
                      )}
                      <div className="hidden sm:flex items-center gap-2">
                        <Badge
                          tone={
                            item.status === 'approved'
                              ? 'ok'
                              : item.status === 'review'
                                ? 'warn'
                                : item.status === 'processing'
                                  ? 'cyan'
                                  : 'bad'
                          }
                        >
                          {item.status === 'review'
                            ? 'Staff review'
                            : item.status === 'needs_information'
                              ? 'Needs information'
                              : item.status.replace(/_/g, ' ')}
                        </Badge>
                        <span className="font-mono text-xs text-slate-400">
                          {Math.round(item.confidence * 100)}%
                        </span>
                      </div>
                      <ChevronDown
                        className={`size-4 text-slate-400 transition-transform duration-200 ${
                          active ? 'rotate-180 text-slate-900' : ''
                        }`}
                      />
                    </div>
                  </button>

                  {/* EXPANDED INSPECTOR DRAWER */}
                  <AnimatePresence initial={false}>
                    {active && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.24, ease: 'easeOut' }}
                        className="overflow-hidden"
                      >
                        <div className="mx-3 mb-4 sm:mx-6 space-y-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
                          {/* Staff Verification Banner */}
                          <div className="flex items-start sm:items-center gap-2.5 rounded-xl border border-teal-200/80 bg-teal-50/70 p-3 text-xs text-teal-950">
                            <ShieldCheck className="size-4 shrink-0 text-teal-700 mt-0.5 sm:mt-0" />
                            <span>
                              {t3(
                                portalLang,
                                'FinTax staff perform final verification and booking approval. Automated extraction is provisional.',
                                'FinTax-Mitarbeiter führen die endgültige Prüfung durch. Automatisch erkannte Daten sind vorläufig.',
                                'يقوم فريق FinTax بالمراجعة النهائية والاعتماد. الاستخراج الآلي مبدئي.',
                              )}
                            </span>
                          </div>

                          {/* Validation Warnings */}
                          {item.validationWarnings?.length ? (
                            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900 space-y-1">
                              <p className="m-0 font-bold flex items-center gap-1.5 text-rose-700">
                                <AlertTriangle className="size-4 shrink-0" />
                                {t3(portalLang, 'Validation warnings', 'Prüfhinweise', 'تنبيهات التحقق')}
                              </p>
                              <ul className="m-0 list-inside list-disc space-y-0.5 text-rose-800">
                                {item.validationWarnings.map((warning) => (
                                  <li key={warning}>{warning}</li>
                                ))}
                              </ul>
                            </div>
                          ) : null}

                          {/* Extracted Fields with Masking */}
                          {Object.entries(item.fields).some(([, value]) => Boolean(value)) && (
                            <div className="space-y-2">
                              <p className="m-0 text-xs font-extrabold uppercase tracking-wider text-slate-400">
                                {t3(
                                  portalLang,
                                  'Extracted document fields',
                                  'Erkannte Belegfelder',
                                  'الحقول المستخرجة',
                                )}
                              </p>
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                                {Object.entries(item.fields)
                                  .filter(([, value]) => Boolean(value))
                                  .map(([key, value]) => (
                                    <div
                                      key={key}
                                      className="rounded-xl border border-slate-100 bg-slate-50/80 p-2.5 text-xs"
                                    >
                                      <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-400">
                                        {key.replace(/([A-Z])/g, ' $1')}
                                      </span>
                                      <span className="mt-0.5 block font-bold text-slate-900 break-all">
                                        {maskSensitive(key, value, showSensitive)}
                                      </span>
                                    </div>
                                  ))}
                              </div>
                            </div>
                          )}

                          {/* Workflow Pipeline */}
                          <div className="space-y-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-bold text-slate-700">
                                {t3(portalLang, 'Processing pipeline', 'Verarbeitungsstatus', 'مراحل المعالجة')}
                              </span>
                              <span className="text-slate-500 capitalize">
                                {item.workflowStage?.replace(/_/g, ' ') ?? 'received'}
                              </span>
                            </div>
                            <ProgressBar
                              value={
                                item.processingProgress ?? (item.status === 'approved' ? 100 : 85)
                              }
                              active={item.status === 'processing'}
                            />
                            <ol className="m-0 p-0 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                              {PIPELINE.map(([stage, label], index) => {
                                const done = index <= stageIndex || item.status === 'approved';
                                return (
                                  <li
                                    key={stage}
                                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold flex items-center gap-1.5 ${
                                      done
                                        ? 'border-teal-200 bg-teal-50/60 text-teal-900'
                                        : 'border-slate-100 bg-slate-50 text-slate-400'
                                    }`}
                                  >
                                    {done ? (
                                      <CheckCircle2 className="size-3 shrink-0 text-teal-600" />
                                    ) : (
                                      <span className="size-1.5 rounded-full bg-slate-300 shrink-0" />
                                    )}
                                    <span className="truncate">{label}</span>
                                  </li>
                                );
                              })}
                            </ol>
                          </div>

                          {/* Metadata Strip */}
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 border-t border-slate-100 pt-2.5">
                            <span>
                              <strong className="text-slate-700">Language:</strong>{' '}
                              {item.detectedLanguage ?? 'Auto'}
                            </span>
                            <span>
                              <strong className="text-slate-700">Pages:</strong>{' '}
                              {item.pageCount ?? '1'}
                            </span>
                            <span>
                              <strong className="text-slate-700">Confidence:</strong>{' '}
                              {Math.round(item.confidence * 100)}%
                            </span>
                          </div>

                          {/* Version History */}
                          {item.previousVersions && item.previousVersions.length > 0 && (
                            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
                              <div className="flex items-center gap-1.5 font-bold text-slate-800">
                                <History className="size-3.5 text-amber-600" />
                                <span>Version History ({item.previousVersions.length + 1})</span>
                              </div>
                              <ul className="m-0 p-0 space-y-1 text-[11px]">
                                <li className="flex items-center justify-between font-bold text-slate-900">
                                  <span className="truncate">
                                    v{item.previousVersions.length + 1} (Current): {item.name}
                                  </span>
                                  <span className="shrink-0 text-slate-500">
                                    {new Date(item.createdAt).toLocaleDateString()}
                                  </span>
                                </li>
                                {item.previousVersions.map((prev, idx) => (
                                  <li
                                    key={prev.id || idx}
                                    className="flex items-center justify-between text-slate-500"
                                  >
                                    <span className="truncate">
                                      v{idx + 1}: {prev.name} ({formatBytes(prev.sizeBytes)})
                                    </span>
                                    <span className="shrink-0">
                                      {new Date(prev.uploadedAt).toLocaleDateString()}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* Notes & Review History */}
                          {(item.clientNote || item.reviewHistory?.length) && (
                            <div className="space-y-2">
                              {item.clientNote && (
                                <p className="m-0 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800">
                                  <span className="font-bold">
                                    {t3(portalLang, 'Your note', 'Ihre Notiz', 'ملاحظتك')}:
                                  </span>{' '}
                                  {item.clientNote}
                                </p>
                              )}
                              {item.reviewHistory?.length ? (
                                <details className="text-xs">
                                  <summary className="cursor-pointer font-bold text-slate-700">
                                    {t3(portalLang, 'Review history', 'Prüfverlauf', 'سجل المراجعة')}
                                  </summary>
                                  <ul className="m-0 mt-1.5 space-y-1 pl-4 text-[11px] text-slate-500 list-disc">
                                    {item.reviewHistory.map((event, index) => (
                                      <li key={`${event.at}-${index}`}>
                                        {new Date(event.at).toLocaleString()} · {event.action}:{' '}
                                        {event.details}
                                      </li>
                                    ))}
                                  </ul>
                                </details>
                              ) : null}
                            </div>
                          )}

                          {/* Action Buttons (Full-width stack on mobile, inline on desktop) */}
                          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap pt-1">
                            {item.file && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="min-h-10 w-full sm:w-auto rounded-xl text-xs font-bold"
                                icon={<Download className="size-3.5" />}
                                onClick={() => {
                                  const url = URL.createObjectURL(item.file!);
                                  const anchor = document.createElement('a');
                                  anchor.href = url;
                                  anchor.download = item.name;
                                  anchor.click();
                                  URL.revokeObjectURL(url);
                                }}
                              >
                                {t3(portalLang, 'Download original', 'Original laden', 'تنزيل الأصل')}
                              </Button>
                            )}
                            {item.extractedText && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="min-h-10 w-full sm:w-auto rounded-xl text-xs font-bold"
                                onClick={() => {
                                  const blob = new Blob([item.extractedText ?? ''], {
                                    type: 'text/plain;charset=utf-8',
                                  });
                                  const url = URL.createObjectURL(blob);
                                  const anchor = document.createElement('a');
                                  anchor.href = url;
                                  anchor.download = `${item.name}.txt`;
                                  anchor.click();
                                  URL.revokeObjectURL(url);
                                }}
                              >
                                {t3(portalLang, 'Download text (.txt)', 'Text (.txt)', 'نص (.txt)')}
                              </Button>
                            )}
                            {onUploadReplacement && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="min-h-10 w-full sm:w-auto rounded-xl text-xs font-bold text-teal-800 hover:bg-teal-50"
                                icon={<Upload className="size-3.5" />}
                                onClick={() => onUploadReplacement(item)}
                              >
                                {t3(
                                  portalLang,
                                  'Upload replacement version',
                                  'Neue Version hochladen',
                                  'رفع نسخة بديلة',
                                )}
                              </Button>
                            )}
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}