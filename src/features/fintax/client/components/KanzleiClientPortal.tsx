'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  Landmark,
  Layers,
  ListChecks,
  Mail,
  MessageSquareWarning,
  Receipt,
  Users,
} from 'lucide-react';
import type { DemoDocument } from '../../shared/demoWorkflow';
import type { CategoryCounts } from './AccountingDriveFilesPanel';
import { mapDocToPortalArea } from '../domain/clientDocumentArea';
import { t3 } from '../clientPageUtils';
import type { AssistantLanguage } from '../domain/clientAssistant';
import type { ClientPortalAreaKey, FinTaxQueryItem, PortalAreaTile } from './portal/types';
import ClientAreaPage from '../pages/areas/ClientAreaPage';

export type { ClientPortalAreaKey, FinTaxQueryItem } from './portal/types';

interface KanzleiClientPortalProps {
  lang: AssistantLanguage;
  companyName: string;
  advisorFirm: string;
  activePeriodLabel: string;
  activePeriod?: { year: number; month: number };
  onOpenMonthlyView?: () => void;
  liveDocCount?: number;
  documents?: DemoDocument[];
  clientKey?: string;
  activeClientName?: string;
  activeClientEmail?: string;
  categoryCounts?: CategoryCounts | null;
  onRespondToRequest?: (documentId: string, response: string) => void;
  controlledArea?: ClientPortalAreaKey | null;
  controlledSubAction?: string | null;
  onAreaChange?: (area: ClientPortalAreaKey | null) => void;
  visibleAreas?: ClientPortalAreaKey[];
  headerTitle?: string;
  headerSubtitle?: string;
  onOpenHelp?: () => void;
}

interface EnrichedAreaTile extends PortalAreaTile {
  docCount: number;
  pendingCount: number;
  doneCount: number;
  actionCount: number;
}

export default function KanzleiClientPortal({
  lang,
  companyName,
  advisorFirm,
  activePeriodLabel,
  activePeriod,
  onOpenMonthlyView,
  liveDocCount = 0,
  documents = [],
  clientKey = '',
  categoryCounts,
  controlledArea,
  onAreaChange,
  visibleAreas,
  headerTitle,
  headerSubtitle,
  onOpenHelp,
}: KanzleiClientPortalProps) {
  const [openArea, setOpenArea] = useState<ClientPortalAreaKey | null>(controlledArea ?? null);
  const [onlyActionAreas, setOnlyActionAreas] = useState<boolean>(false);
  const areaSwitcherRef = useRef<HTMLDivElement | null>(null);
  const selectedAreaTabRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (controlledArea !== undefined) {
      setOpenArea(controlledArea);
    }
  }, [controlledArea]);

  useEffect(() => {
    const scroller = areaSwitcherRef.current;
    const selectedTab = selectedAreaTabRef.current;
    if (!scroller || !selectedTab) return;

    const frame = window.requestAnimationFrame(() => {
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (getComputedStyle(scroller).direction === 'rtl') {
        selectedTab.scrollIntoView({
          behavior: reducedMotion ? 'auto' : 'smooth',
          block: 'nearest',
          inline: 'center',
        });
        return;
      }

      const targetLeft =
        selectedTab.offsetLeft - (scroller.clientWidth - selectedTab.offsetWidth) / 2;
      scroller.scrollTo({
        left: Math.max(0, Math.min(scroller.scrollWidth - scroller.clientWidth, targetLeft)),
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [openArea]);

  const selectArea = (area: ClientPortalAreaKey | null) => {
    setOpenArea(area);
    onAreaChange?.(area);
  };

  // Map documents requiring client response or correction into FinTaxQueryItems
  const liveDocQueries = useMemo<FinTaxQueryItem[]>(() => {
    return documents
      .filter(
        (d) =>
          ['needs_information', 'action_required', 'rejected', 'password_required'].includes(
            d.status,
          ) || Boolean(d.clientRequest),
      )
      .map((d) => {
        const mappedArea = mapDocToPortalArea(d);
        const qText =
          d.clientRequest?.reason ||
          d.note ||
          t3(
            lang,
            `"${d.name}" needs your attention.`,
            `"${d.name}" erfordert Ihre Rückmeldung.`,
            `"${d.name}" يتطلب انتباهك.`,
          );
        return {
          id: `doc_${d.id}`,
          area: mappedArea,
          ref: d.id,
          refLabel: { en: d.name, de: d.name, ar: d.name },
          from: advisorFirm || 'FinTax',
          at:
            (d.createdAt || '').slice(0, 10) ||
            t3(lang, 'Recent', 'Aktuell', 'حديث'),
          text: { en: qText, de: qText, ar: qText },
          answered: false,
          files: [],
        };
      });
  }, [documents, advisorFirm, lang]);

  // Compute live counts per area across all 7 areas
  const areaTiles = useMemo<EnrichedAreaTile[]>(() => {
    const docsByArea: Record<ClientPortalAreaKey, DemoDocument[]> = {
      stamm: [],
      inv: [],
      vert: [],
      post: [],
      fibu: [],
      lohn: [],
      term: [],
    };

    for (const d of documents) {
      const key = mapDocToPortalArea(d);
      docsByArea[key].push(d);
    }

    const buildMetrics = (area: ClientPortalAreaKey, explicitCount?: number) => {
      const areaDocs = docsByArea[area];
      const docCount = explicitCount ?? areaDocs.length;
      const doneCount = areaDocs.filter((d) => d.status === 'approved').length;
      const actionCount = areaDocs.filter((d) =>
        ['needs_information', 'action_required', 'rejected', 'password_required'].includes(
          d.status,
        ),
      ).length;
      const pendingCount = areaDocs.filter(
        (d) => d.status === 'processing' || d.status === 'review',
      ).length;
      const openQueries = liveDocQueries.filter((q) => q.area === area && !q.answered).length;
      const totalAction = Math.max(actionCount, openQueries);

      return {
        docCount,
        doneCount,
        pendingCount,
        actionCount: totalAction,
        openQueries,
      };
    };

    const stammM = buildMetrics('stamm', categoryCounts?.formation);
    const invM = buildMetrics('inv');
    const vertM = buildMetrics('vert');
    const postM = buildMetrics('post', categoryCounts?.correspondence);
    const fibuM = buildMetrics('fibu', categoryCounts?.accounting);
    const lohnM = buildMetrics('lohn', categoryCounts?.payroll);
    const termM = buildMetrics('term');

    const formatSub = (m: ReturnType<typeof buildMetrics>, emptyText: string, prefix = '') => {
      if (m.docCount > 0) {
        return `${prefix}${m.docCount} ${t3(lang, 'files', 'Dateien', 'ملفات')} · ${m.doneCount} ${t3(
          lang,
          'done',
          'erledigt',
          'مكتمل',
        )}`;
      }
      return emptyText;
    };

    return [
      {
        key: 'stamm',
        icon: Building2,
        title: t3(lang, 'Company details', 'Stammdaten', 'بيانات الشركة'),
        sub: formatSub(
          stammM,
          t3(lang, 'Master data & IDs', 'Stammdaten & Ausweise', 'البيانات الأساسية والهويات'),
        ),
        count: stammM.docCount,
        urgent: stammM.actionCount > 0,
        hasQuery: stammM.openQueries > 0,
        dataAvailable: stammM.docCount > 0,
        ...stammM,
      },
      {
        key: 'inv',
        icon: Receipt,
        title: t3(lang, 'Invoices from FinTax', 'Rechnungen von FinTax', 'فواتير FinTax'),
        sub: formatSub(
          invM,
          t3(lang, 'Outgoing invoices & status', 'Rechnungen & Zahlungsstatus', 'الفواتير وحالة الدفع'),
        ),
        count: invM.docCount,
        urgent: invM.actionCount > 0,
        hasQuery: invM.openQueries > 0,
        dataAvailable: true,
        ...invM,
      },
      {
        key: 'vert',
        icon: FileText,
        title: t3(lang, 'Contracts', 'Verträge', 'العقود'),
        sub: formatSub(
          vertM,
          t3(lang, 'Rent, leasing & loans', 'Miete, Leasing & Darlehen', 'الإيجار والتأجير والقروض'),
        ),
        count: vertM.docCount,
        urgent: vertM.actionCount > 0,
        hasQuery: vertM.openQueries > 0,
        dataAvailable: true,
        ...vertM,
      },
      {
        key: 'post',
        icon: Mail,
        title: t3(lang, 'Correspondence', 'Schriftverkehr', 'المراسلات'),
        sub: formatSub(
          postM,
          t3(lang, 'Authority letters & deadlines', 'Behördenschreiben & Fristen', 'خطابات الجهات الرسمية'),
        ),
        count: postM.docCount,
        urgent: postM.actionCount > 0,
        hasQuery: postM.openQueries > 0,
        dataAvailable: true,
        ...postM,
      },
      {
        key: 'fibu',
        icon: Landmark,
        title: t3(lang, 'Bookkeeping', 'Finanzbuchhaltung', 'المحاسبة المالية'),
        sub: formatSub(
          fibuM,
          t3(lang, 'Bank statements & cash', 'Kontoauszüge & Kasse', 'كشوف الحساب والنقد'),
          activePeriodLabel ? `${activePeriodLabel} · ` : '',
        ),
        count: fibuM.docCount,
        urgent: fibuM.actionCount > 0,
        hasQuery: fibuM.openQueries > 0,
        dataAvailable: true,
        ...fibuM,
      },
      {
        key: 'lohn',
        icon: Users,
        title: t3(lang, 'Payroll', 'Lohn', 'الرواتب'),
        sub: formatSub(
          lohnM,
          t3(lang, 'Team & monthly hours', 'Team & Stundenzettel', 'الفريق وساعات العمل'),
        ),
        count: lohnM.docCount,
        urgent: lohnM.actionCount > 0,
        hasQuery: lohnM.openQueries > 0,
        dataAvailable: true,
        ...lohnM,
      },
      {
        key: 'term',
        icon: Calendar,
        title: t3(lang, 'Appointments', 'Termine', 'المواعيد'),
        sub: t3(
          lang,
          'Book & manage advisor calls',
          'Termine buchen & verwalten',
          'حجز وإدارة مواعيد المستشار',
        ),
        count: termM.docCount,
        urgent: false,
        hasQuery: false,
        dataAvailable: true,
        ...termM,
      },
    ];
  }, [lang, liveDocQueries, activePeriodLabel, documents, categoryCounts]);

  const displayedTiles = useMemo(() => {
    const base = visibleAreas
      ? areaTiles.filter((t) => visibleAreas.includes(t.key))
      : areaTiles;
    if (onlyActionAreas) {
      return base.filter((t) => t.actionCount > 0 || t.pendingCount > 0);
    }
    return base;
  }, [areaTiles, visibleAreas, onlyActionAreas]);

  // Global Task & Document Summary Metrics across all visible areas
  const summaryStats = useMemo(() => {
    const scope = visibleAreas
      ? areaTiles.filter((t) => visibleAreas.includes(t.key))
      : areaTiles;
    const totalTasks = Math.max(
      liveDocCount,
      scope.reduce((sum, t) => sum + t.docCount, 0),
    );
    const pending = scope.reduce((sum, t) => sum + t.pendingCount, 0);
    const done = scope.reduce((sum, t) => sum + t.doneCount, 0);
    const actionRequired = scope.reduce((sum, t) => sum + t.actionCount, 0);
    return { totalTasks, pending, done, actionRequired };
  }, [areaTiles, visibleAreas, liveDocCount]);

  // ==================== VIEW 1: ALL 7 AREAS OVERVIEW ====================
  if (!openArea) {
    const toneMap: Record<
      ClientPortalAreaKey,
      { iconBg: string; hoverBorder: string; badgeBg: string }
    > = {
      stamm: {
        iconBg: 'bg-teal-50 text-teal-700 group-hover:bg-teal-700 group-hover:text-white',
        hoverBorder: 'hover:border-teal-500/50',
        badgeBg: 'bg-teal-50 text-teal-800 border-teal-200',
      },
      inv: {
        iconBg: 'bg-indigo-50 text-indigo-700 group-hover:bg-indigo-700 group-hover:text-white',
        hoverBorder: 'hover:border-indigo-400/60',
        badgeBg: 'bg-indigo-50 text-indigo-800 border-indigo-200',
      },
      vert: {
        iconBg: 'bg-slate-100 text-slate-700 group-hover:bg-slate-800 group-hover:text-white',
        hoverBorder: 'hover:border-slate-400/60',
        badgeBg: 'bg-slate-100 text-slate-800 border-slate-200',
      },
      post: {
        iconBg: 'bg-sky-50 text-sky-700 group-hover:bg-sky-700 group-hover:text-white',
        hoverBorder: 'hover:border-sky-400/60',
        badgeBg: 'bg-sky-50 text-sky-800 border-sky-200',
      },
      fibu: {
        iconBg: 'bg-emerald-50 text-emerald-700 group-hover:bg-emerald-700 group-hover:text-white',
        hoverBorder: 'hover:border-emerald-500/50',
        badgeBg: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      },
      lohn: {
        iconBg: 'bg-violet-50 text-violet-700 group-hover:bg-violet-700 group-hover:text-white',
        hoverBorder: 'hover:border-violet-400/60',
        badgeBg: 'bg-violet-50 text-violet-800 border-violet-200',
      },
      term: {
        iconBg: 'bg-cyan-50 text-cyan-700 group-hover:bg-cyan-700 group-hover:text-white',
        hoverBorder: 'hover:border-cyan-500/50',
        badgeBg: 'bg-cyan-50 text-cyan-800 border-cyan-200',
      },
    };

    return (
      <div className="space-y-4 sm:space-y-5">
        {/* TOP SUMMARY HEADER + 4 KPI CARDS (Total Tasks, Pending, Done, Action Required) */}
        <section className="rounded-3xl border border-slate-200/90 bg-white p-4 sm:p-6 shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="m-0 text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
                {headerTitle || t3(lang, 'Your 7 portal areas', 'Ihre 7 Portal-Bereiche', 'أقسام البوابة السبعة')}
              </h2>
              <p className="m-0 mt-0.5 text-xs sm:text-sm text-slate-500">
                {headerSubtitle ||
                  t3(
                    lang,
                    'Select an area to upload files, review status, or reply to FinTax.',
                    'Wählen Sie einen Bereich, um Unterlagen hochzuladen, den Status zu prüfen oder zu antworten.',
                    'اختر قسماً لرفع المستندات أو مراجعة الحالة أو الرد على FinTax.',
                  )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {summaryStats.actionRequired + summaryStats.pending > 0 && (
                <button
                  type="button"
                  onClick={() => setOnlyActionAreas((v) => !v)}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition cursor-pointer ${
                    onlyActionAreas
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <AlertTriangle className="size-3.5 text-rose-500" />
                  <span>
                    {onlyActionAreas
                      ? t3(lang, 'Show all 7 areas', 'Alle 7 anzeigen', 'عرض الكل')
                      : t3(lang, 'Filter active only', 'Nur aktive filtern', 'تصفية النشطة')}
                  </span>
                </button>
              )}

              {onOpenMonthlyView && (
                <button
                  type="button"
                  onClick={onOpenMonthlyView}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 text-xs font-bold text-slate-800 shadow-2xs transition cursor-pointer"
                >
                  <Calendar className="size-3.5 text-teal-700 shrink-0" />
                  <span>{t3(lang, '12-month overview', '12-Monats-Übersicht', 'نظرة 12 شهراً')}</span>
                </button>
              )}
            </div>
          </div>

          {/* 4-Card Summary Bar: Total Tasks | Pending | Done | Action Required */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3 sm:p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>{t3(lang, 'Total items', 'Gesamt', 'إجمالي المهام')}</span>
                <Layers className="size-4 text-slate-400" />
              </div>
              <div className="mt-1 text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums">
                {summaryStats.totalTasks}
              </div>
            </div>

            <div className="rounded-2xl border border-amber-200/80 bg-amber-50/60 p-3 sm:p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-amber-800">
                <span>{t3(lang, 'Pending review', 'In Bearbeitung', 'قيد الانتظار')}</span>
                <Clock className="size-4 text-amber-600" />
              </div>
              <div className="mt-1 text-xl sm:text-2xl font-extrabold text-amber-950 tabular-nums">
                {summaryStats.pending}
              </div>
            </div>

            <div className="rounded-2xl border border-teal-200/80 bg-teal-50/60 p-3 sm:p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-teal-800">
                <span>{t3(lang, 'Done / Verified', 'Erledigt', 'مكتمل')}</span>
                <CheckCircle2 className="size-4 text-teal-600" />
              </div>
              <div className="mt-1 text-xl sm:text-2xl font-extrabold text-teal-950 tabular-nums">
                {summaryStats.done}
              </div>
            </div>

            <div
              className={`rounded-2xl border p-3 sm:p-3.5 ${
                summaryStats.actionRequired > 0
                  ? 'border-rose-300 bg-rose-50/80'
                  : 'border-slate-200/80 bg-slate-50/60'
              }`}
            >
              <div
                className={`flex items-center justify-between text-xs font-semibold ${
                  summaryStats.actionRequired > 0 ? 'text-rose-800' : 'text-slate-500'
                }`}
              >
                <span>{t3(lang, 'Action required', 'Handlungsbedarf', 'إجراء مطلوب')}</span>
                <AlertTriangle
                  className={`size-4 ${
                    summaryStats.actionRequired > 0 ? 'text-rose-600' : 'text-slate-400'
                  }`}
                />
              </div>
              <div
                className={`mt-1 text-xl sm:text-2xl font-extrabold tabular-nums ${
                  summaryStats.actionRequired > 0 ? 'text-rose-900' : 'text-slate-900'
                }`}
              >
                {summaryStats.actionRequired}
              </div>
            </div>
          </div>
        </section>

        {/* 7 AREA TILES GRID */}
        <div
          className={
            displayedTiles.length <= 4
              ? 'grid grid-cols-1 gap-3.5 sm:grid-cols-2'
              : 'grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3'
          }
        >
          {displayedTiles.map((tile, idx) => {
            const Icon = tile.icon;
            const tone = toneMap[tile.key];
            const isFullRow = tile.key === 'term' && displayedTiles.length > 4;

            return (
              <motion.button
                key={tile.key}
                type="button"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: idx * 0.03 }}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.99 }}
                onClick={() => selectArea(tile.key)}
                className={`group flex flex-col justify-between gap-3 rounded-3xl border bg-white p-4 sm:p-5 text-start shadow-2xs transition-all hover:shadow-md cursor-pointer ${
                  tile.actionCount > 0 ? 'border-rose-300 ring-1 ring-rose-200/60' : 'border-slate-200/90'
                } ${tone.hoverBorder} ${
                  isFullRow ? 'sm:col-span-2 lg:col-span-3 sm:flex-row sm:items-center' : ''
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <div
                    className={`grid size-11 shrink-0 place-items-center rounded-2xl transition-colors ${tone.iconBg}`}
                  >
                    <Icon className="size-5" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                        {tile.title}
                      </span>

                      {/* Per-area Total Count Pill */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums ${tone.badgeBg}`}
                        >
                          {tile.docCount}
                        </span>
                        {!isFullRow && (
                          <ChevronRight className="size-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-800" />
                        )}
                      </div>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 leading-snug">{tile.sub}</p>
                  </div>
                </div>

                {/* Footer Status Strip */}
                {isFullRow ? (
                  <div className="flex items-center justify-between sm:justify-end gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0">
                    <span className="inline-flex items-center gap-1.5 rounded-xl bg-teal-50 px-3.5 py-2 text-xs font-extrabold text-teal-800 group-hover:bg-teal-700 group-hover:text-white transition-colors">
                      <span>{t3(lang, 'Open schedule', 'Termine öffnen', 'فتح المواعيد')}</span>
                      <ChevronRight className="size-3.5" />
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100 w-full text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {tile.actionCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 font-extrabold text-rose-800">
                          <MessageSquareWarning className="size-3" />
                          {tile.actionCount}{' '}
                          {t3(lang, 'action required', 'Handlungsbedarf', 'إجراء مطلوب')}
                        </span>
                      )}
                      {tile.pendingCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 font-bold text-amber-800">
                          <Clock className="size-3" />
                          {tile.pendingCount} {t3(lang, 'pending', 'offen', 'قيد الانتظار')}
                        </span>
                      )}
                      {tile.actionCount === 0 && tile.pendingCount === 0 && tile.doneCount > 0 && (
                        <span className="inline-flex items-center gap-1 font-bold text-teal-700">
                          <CheckCircle2 className="size-3.5" />
                          {tile.doneCount} {t3(lang, 'done', 'erledigt', 'مكتمل')}
                        </span>
                      )}
                      {tile.docCount === 0 && (
                        <span className="font-medium text-slate-400">
                          {t3(lang, 'No files yet', 'Noch keine Dateien', 'لا توجد ملفات بعد')}
                        </span>
                      )}
                    </div>

                    <span className="font-bold text-slate-500 group-hover:text-slate-900 transition-colors shrink-0">
                      {t3(lang, 'Open', 'Öffnen', 'فتح')} →
                    </span>
                  </div>
                )}
              </motion.button>
            );
          })}
        </div>
      </div>
    );
  }

  // ==================== VIEW 2: SELECTED AREA WORKSPACE ====================
  const activeTile = areaTiles.find((t) => t.key === openArea)!;

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-3.5 sm:px-5 sm:py-4 shadow-2xs">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => selectArea(null)}
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 active:scale-95 transition cursor-pointer"
              aria-label={t3(lang, 'Back to areas', 'Zurück zu den Bereichen', 'العودة إلى المجالات')}
            >
              <ArrowLeft className="size-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="m-0 text-base sm:text-lg font-extrabold text-slate-900 truncate">
                  {activeTile.title}
                </h2>
                <span className="rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-[11px] font-extrabold text-teal-800">
                  {activeTile.docCount}
                </span>
              </div>
              <p className="m-0 text-xs text-slate-500 truncate">
                {companyName} · {activeTile.sub}
              </p>
            </div>
          </div>
        </div>

        {/* Swipeable Quick Area Switcher Bar with Per-Area Counts */}
        <div
          ref={areaSwitcherRef}
          role="tablist"
          aria-label={t3(lang, 'Switch client area', 'Kundenbereich wechseln', 'تبديل مساحة العميل')}
          className="relative flex min-w-0 snap-x snap-mandatory items-center gap-2 overflow-x-auto border-t border-[var(--portal-line,#DCE6F7)] pt-2.5 pb-1 touch-pan-x scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {areaTiles
            .filter((t) => !visibleAreas || visibleAreas.includes(t.key))
            .map((tile) => {
              const TileIcon = tile.icon;
              const active = tile.key === openArea;
              return (
                <button
                  key={tile.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  ref={active ? selectedAreaTabRef : undefined}
                  onClick={() => selectArea(tile.key)}
                  className={`inline-flex min-h-11 shrink-0 snap-center cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--portal-primary,#2F6BFF)] ${
                    active
                      ? 'border-[var(--portal-primary,#2F6BFF)] bg-[var(--portal-primary,#2F6BFF)] text-white shadow-md shadow-blue-900/15'
                      : 'border-[var(--portal-line,#DCE6F7)] bg-[var(--portal-card,#FFFFFF)] text-[var(--portal-muted,#7B88A6)] hover:bg-[var(--portal-tint,#E6EEFF)] hover:text-[var(--portal-ink,#0F1B3D)]'
                  }`}
                >
                  <TileIcon
                    className={`size-3.5 shrink-0 ${
                      active ? 'text-white' : 'text-[var(--portal-primary,#2F6BFF)]'
                    }`}
                  />
                  <span>{tile.title}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-extrabold ${
                      active
                        ? 'bg-white/20 text-white'
                        : tile.actionCount > 0
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-[var(--portal-tint,#E6EEFF)] text-[var(--portal-ink,#0F1B3D)]'
                    }`}
                  >
                    {tile.docCount}
                  </span>
                </button>
              );
            })}
        </div>
      </div>

      <ClientAreaPage
        area={openArea}
        lang={lang}
        documents={documents}
        companyName={companyName}
        clientKey={clientKey}
        activePeriod={activePeriod}
        onOpenHelp={onOpenHelp}
      />
    </div>
  );
}