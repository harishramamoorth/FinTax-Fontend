import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  Check,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Mail,
  MessageSquareText,
  Receipt,
  Users,
} from 'lucide-react';
import { t3, type PortalLanguage } from '../../../shared/portalLanguage';
import type { ClientCapabilitiesConfig, PortalItem, SyncedInvoiceRecord } from '../../../shared/portalSync';
import { getHeroSnoozedUntil, snoozeHeroReminder } from '../../api/portalApi';
import { isInvoiceVisibleToClient, mapInvoiceStatusForClient } from '../../domain/invoiceStatus';
import { mapDocToPortalArea } from '../../domain/clientDocumentArea';
import { ActionNeededCard } from './shared/ActionNeededCard';
import { ui } from '../../clientUi';
import type { DemoDocument } from '../../../shared/demoWorkflow';
import type { ClientPortalAreaKey } from './types';

interface ClientHomeDashboardProps {
  lang: PortalLanguage;
  greeting: string;
  contactName: string;
  companyName: string;
  documents: DemoDocument[];
  items: PortalItem[];
  invoices: SyncedInvoiceRecord[];
  capabilities: ClientCapabilitiesConfig;
  selectedMonth: string;
  checklistRows: { key: string; label: string; done: boolean }[];
  onChangeLanguage?: (next: PortalLanguage) => void;
  onOpenMonthlyView?: () => void;
  onOpenArea: (area: ClientPortalAreaKey, subAction?: string) => void;
}

export default function ClientHomeDashboard({
  lang,
  greeting,
  contactName,
  companyName,
  documents = [],
  items,
  invoices,
  capabilities,
  checklistRows,
  onChangeLanguage,
  onOpenMonthlyView,
  onOpenArea,
}: ClientHomeDashboardProps) {
  const [snoozedUntil, setSnoozedUntil] = useState<number>(() => getHeroSnoozedUntil());

  const openQuestions = useMemo(
    () => items.filter((item) => item.status === 'Rückfrage'),
    [items],
  );
  const heroItem = Date.now() < snoozedUntil ? null : openQuestions[0] || null;

  const doneChecklistCount = checklistRows.filter((c) => c.done).length;
  const totalChecklistCount = checklistRows.length;
  const percentDone = totalChecklistCount
    ? Math.round((doneChecklistCount / totalChecklistCount) * 100)
    : 0;

  const visibleInvoices = useMemo(
    () => invoices.filter((inv) => isInvoiceVisibleToClient(inv)),
    [invoices],
  );
  const uploadedFileCounts = useMemo(() => {
    const counts: Record<ClientPortalAreaKey, number> = {
      stamm: 0,
      inv: 0,
      vert: 0,
      post: 0,
      fibu: 0,
      lohn: 0,
      term: 0,
    };

    for (const document of documents) {
      if (document.isDeleted) continue;
      counts[mapDocToPortalArea(document)] += 1;
    }

    return counts;
  }, [documents]);
  const urgentInvoice = useMemo(() => {
    for (const inv of visibleInvoices) {
      const mapped = mapInvoiceStatusForClient(inv, lang);
      if (mapped && mapped.urgent) return { inv, mapped };
    }
    return null;
  }, [visibleInvoices, lang]);

  // Per-area status sentences derived live from synced items & invoices
  const areaStatuses = useMemo(() => {
    const countFor = (area: string, status?: string) =>
      items.filter((i) => i.area === area && (!status || i.status === status)).length;
    const unavailable = t3(lang, 'No live status available', 'Kein Live-Status verfügbar', 'لا تتوفر حالة مباشرة');

    const stammMissing = countFor('stamm', 'Rückfrage');
    const stammActive = countFor('stamm', 'Neu') + countFor('stamm', 'In Bearbeitung');
    const vertActive = countFor('vert', 'In Bearbeitung') + countFor('vert', 'Neu');
    const vertCount = countFor('vert');
    const postAreaCount = countFor('post');
    const postCount = items.filter((i) => i.area === 'post' && i.status !== 'Erledigt').length;
    const fibuQueries = countFor('fibu', 'Rückfrage');
    const fibuActive = items.filter((item) => item.area === 'fibu' && item.status !== 'Erledigt').length;
    const lohnActive = items.filter((i) => i.area === 'lohn' && i.status !== 'Erledigt').length;
    const lohnCount = countFor('lohn');
    const invCount = countFor('inv');
    const openInvCount = visibleInvoices.filter((inv) => inv.status !== 'paid').length;
    const overdueCount = visibleInvoices.filter((inv) => inv.status === 'over' || inv.status === 'dunning' || inv.status === 'collection').length;
    const queryCounts: Record<ClientPortalAreaKey, number> = {
      stamm: countFor('stamm', 'Rückfrage'),
      inv: countFor('inv', 'Rückfrage'),
      vert: countFor('vert', 'Rückfrage'),
      post: countFor('post', 'Rückfrage'),
      fibu: countFor('fibu', 'Rückfrage'),
      lohn: countFor('lohn', 'Rückfrage'),
      term: countFor('term', 'Rückfrage'),
    };

    return {
      queryCounts,
      actionCounts: { ...queryCounts, inv: queryCounts.inv + overdueCount },
      stamm:
        stammMissing > 0
          ? t3(lang, `${stammMissing} question from FinTax`, `${stammMissing} Rückfrage von FinTax`, `${stammMissing} استفسار من FinTax`)
          : stammActive > 0
            ? t3(lang, `${stammActive} in review`, `${stammActive} in Prüfung`, `${stammActive} قيد المراجعة`)
            : countFor('stamm') > 0
              ? t3(lang, 'No pending request', 'Keine offene Rückfrage', 'لا توجد طلبات معلقة')
              : unavailable,
      vert:
        vertActive > 0
          ? t3(lang, 'FinTax is setting it up', 'FinTax richtet ein', 'تقوم FinTax بالإعداد')
          : vertCount > 0
            ? t3(lang, 'No pending request', 'Keine offene Rückfrage', 'لا توجد طلبات معلقة')
            : unavailable,
      post:
        postCount > 0
          ? t3(lang, `${postCount} letter received`, `${postCount} Schreiben eingegangen`, `${postCount} خطاب مستلم`)
          : postAreaCount > 0
            ? t3(lang, 'No open letters', 'Keine offenen Schreiben', 'لا توجد خطابات مفتوحة')
            : unavailable,
      fibu:
        fibuQueries > 0
          ? t3(lang, `${fibuQueries} question from FinTax`, `${fibuQueries} Rückfrage von FinTax`, `${fibuQueries} استفسار من FinTax`)
          : countFor('fibu', 'In Bearbeitung') > 0
            ? t3(lang, 'FinTax is checking receipts', 'FinTax prüft Belege', 'تفحص FinTax الإيصالات')
            : countFor('fibu') > 0
              ? t3(lang, 'No pending request', 'Keine offene Rückfrage', 'لا توجد طلبات معلقة')
              : unavailable,
      lohn:
        lohnActive > 0
          ? t3(lang, `${lohnActive} items in progress`, `${lohnActive} Vorgänge in Arbeit`, `${lohnActive} قيد التنفيذ`)
          : lohnCount > 0
            ? t3(lang, 'No pending request', 'Keine offene Rückfrage', 'لا توجد طلبات معلقة')
            : unavailable,
      inv:
        overdueCount > 0
          ? t3(lang, `${overdueCount} overdue`, `${overdueCount} überfällig`, `${overdueCount} متأخرة`)
          : openInvCount > 0
            ? t3(lang, `${openInvCount} open`, `${openInvCount} offen`, `${openInvCount} مفتوحة`)
            : visibleInvoices.length > 0 || invCount > 0
              ? t3(lang, 'No open invoices', 'Keine offenen Rechnungen', 'لا توجد فواتير مفتوحة')
              : unavailable,
    };
  }, [items, visibleInvoices, lang]);

  const timelineItems = useMemo(() => {
    const sorted = [...items].sort((a, b) => b.received.localeCompare(a.received)).slice(0, 4);
    return sorted.map((it) => ({
      id: it.id,
      title: it.title,
      date: it.received,
      status: it.status,
    }));
  }, [items]);

  const firstName = contactName.split(/\s+/)[0] || contactName;
  const accountLabel = companyName || firstName || t3(lang, 'your account', 'Ihr Konto', 'حسابك');

  // Hide areas client does not have per Part A/E capabilities
  const areaTiles = [
    capabilities.userRole !== 'accounting' && {
      key: 'stamm' as const,
      title: t3(lang, 'Company details', 'Stammdaten', 'بيانات الشركة'),
      description: t3(lang, 'Master data & IDs', 'Stammdaten & Ausweise', 'البيانات الأساسية والهويات'),
      uploadedFileCount: uploadedFileCounts.stamm,
      subtitle: areaStatuses.stamm,
      queryCount: areaStatuses.queryCounts.stamm,
      actionCount: areaStatuses.actionCounts.stamm,
      urgent: areaStatuses.queryCounts.stamm > 0,
      iconBg: 'bg-[#E4F4EE] text-[#0A6B4D]',
      icon: Building2,
    },
    {
      key: 'inv' as const,
      title: t3(lang, 'Invoices', 'Rechnungen', 'الفواتير'),
      description: t3(lang, 'Outgoing invoices & payments', 'Rechnungen & Zahlungen', 'الفواتير والمدفوعات'),
      uploadedFileCount: uploadedFileCounts.inv,
      subtitle: areaStatuses.inv,
      queryCount: areaStatuses.queryCounts.inv,
      actionCount: areaStatuses.actionCounts.inv,
      urgent: areaStatuses.actionCounts.inv > 0,
      iconBg: 'bg-[#FDECEA] text-[#B42318]',
      icon: Receipt,
    },
    {
      key: 'vert' as const,
      title: t3(lang, 'Contracts', 'Verträge', 'العقود'),
      description: t3(lang, 'Rent, leasing & loans', 'Miete, Leasing & Darlehen', 'الإيجار والتأجير والقروض'),
      uploadedFileCount: uploadedFileCounts.vert,
      subtitle: areaStatuses.vert,
      queryCount: areaStatuses.queryCounts.vert,
      actionCount: areaStatuses.actionCounts.vert,
      urgent: areaStatuses.queryCounts.vert > 0,
      iconBg: 'bg-[#F0EBFD] text-[#6D28D9]',
      icon: FileText,
    },
    {
      key: 'post' as const,
      title: t3(lang, 'Correspondence', 'Behördenpost', 'المراسلات'),
      description: t3(lang, 'Authority letters', 'Schreiben von Behörden', 'خطابات الجهات الرسمية'),
      uploadedFileCount: uploadedFileCounts.post,
      subtitle: areaStatuses.post,
      queryCount: areaStatuses.queryCounts.post,
      actionCount: areaStatuses.actionCounts.post,
      urgent: areaStatuses.queryCounts.post > 0,
      iconBg: 'bg-[#E8EEFD] text-[#1D4ED8]',
      icon: Mail,
    },
    {
      key: 'fibu' as const,
      title: t3(lang, 'Bookkeeping', 'Buchhaltung', 'المحاسبة'),
      description: t3(lang, 'Bank & Cash', 'Bank & Kasse', 'البنك والصندوق'),
      uploadedFileCount: uploadedFileCounts.fibu,
      subtitle: areaStatuses.fibu,
      queryCount: areaStatuses.queryCounts.fibu,
      actionCount: areaStatuses.actionCounts.fibu,
      urgent: areaStatuses.queryCounts.fibu > 0,
      iconBg: 'bg-[#FEF3E2] text-[#92400E]',
      icon: FileSpreadsheet,
    },
    capabilities.payrollEnabled && {
      key: 'lohn' as const,
      title: t3(lang, 'Payroll', 'Lohn & Gehalt', 'الرواتب'),
      description: t3(lang, 'Team documents & hours', 'Teamunterlagen & Stunden', 'مستندات الفريق وساعات العمل'),
      uploadedFileCount: uploadedFileCounts.lohn,
      subtitle: areaStatuses.lohn,
      queryCount: areaStatuses.queryCounts.lohn,
      actionCount: areaStatuses.actionCounts.lohn,
      urgent: areaStatuses.queryCounts.lohn > 0,
      iconBg: 'bg-[#F0EBFD] text-[#6D28D9]',
      icon: Users,
    },
    {
      key: 'term' as const,
      title: t3(lang, 'Appointments', 'Termine', 'المواعيد'),
      description: t3(lang, 'Meetings with your advisor', 'Gespräche mit Ihrem Berater', 'اجتماعات مع مستشارك'),
      uploadedFileCount: uploadedFileCounts.term,
      subtitle: t3(lang, 'View and manage appointments', 'Termine ansehen und verwalten', 'عرض المواعيد وإدارتها'),
      queryCount: areaStatuses.queryCounts.term,
      actionCount: areaStatuses.actionCounts.term,
      urgent: areaStatuses.queryCounts.term > 0,
      iconBg: 'bg-[#E4F4EE] text-[#0A6B4D]',
      icon: Calendar,
    },
  ].filter(Boolean) as {
    key: ClientPortalAreaKey;
    title: string;
    description: string;
    subtitle: string;
    queryCount: number;
    actionCount: number;
    uploadedFileCount: number;
    urgent: boolean;
    iconBg: string;
    icon: typeof Building2;
  }[];
  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <header className="order-1 cp-rise">
        <section className="relative overflow-hidden rounded-[22px] border border-[#0A3D2E] bg-[#0A3D2E] p-4 text-white shadow-[0_16px_34px_rgba(10,61,46,0.2)] sm:hidden">
          <div className="relative flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-[.14em] text-[#BEE9D8]">
              {t3(lang, 'FinTax client portal', 'FinTax Mandantenportal', 'بوابة عملاء FinTax')}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/90">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-[#4DD6A5]" />
              {t3(lang, 'Client portal', 'Mandantenportal', 'بوابة العميل')}
            </span>
          </div>
          <h1 className="relative m-0 mt-4 text-[clamp(22px,6vw,26px)] font-bold leading-tight text-white">
            {greeting}, <span className="text-[#C4F1DE]">{accountLabel}</span>
          </h1>
          <p className="relative mb-0 mt-1 text-[14px] leading-relaxed text-white/80">
            {t3(lang, 'Your documents and monthly checklist, all in one place.', 'Ihre Dokumente und Monats-Checkliste an einem Ort.', 'مستنداتك وقائمة المهام الشهرية في مكان واحد.')}
          </p>
        </section>

        <div className="hidden min-w-0 flex-wrap items-center justify-between gap-3 sm:flex">
          <div className="min-w-0 flex-1">
            <h1 className="m-0 text-[24px] font-bold leading-tight text-[var(--portal-ink,#10231C)] sm:text-[28px]">
              {greeting}, {firstName}
              <span className="mt-0.5 block text-[14px] font-normal text-[var(--portal-muted,#5A6B65)]">
                {t3(lang, 'Here is what matters today', 'Das steht heute an', 'إليك ما يهم اليوم')}
              </span>
            </h1>
          </div>

          <div className="flex w-full items-center gap-2.5 sm:w-auto sm:justify-end">
          {onChangeLanguage && (
            <div
              role="group"
              aria-label="Language"
              className="hidden rounded-[10px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)] p-[3px] sm:flex"
            >
              {(['en', 'de', 'ar'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onChangeLanguage(code)}
                  className={`min-h-[36px] rounded-[8px] px-3 text-[13px] font-semibold uppercase transition ${
                    lang === code
                      ? 'bg-[var(--portal-ink,#10231C)] text-white'
                      : 'text-[var(--portal-muted,#5A6B65)] hover:text-[var(--portal-ink,#10231C)]'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
          )}

          </div>
        </div>
      </header>

      {/* Deep Emerald Next-Step Hero with Animated Task Ring */}
      <div className="order-3">
        <ActionNeededCard
          lang={lang}
          openItem={heroItem}
          percentDone={percentDone}
          dataAvailable={checklistRows.length > 0 || items.length > 0 || visibleInvoices.length > 0}
          onAnswerNow={heroItem ? () => onOpenArea(heroItem.area) : undefined}
          onRemindLater={() => {
            snoozeHeroReminder(4);
            setSnoozedUntil(Date.now() + 4 * 3600 * 1000);
          }}
        />
      </div>

      {/* Slim Red Overdue Invoice Alert (never shown for drafts) */}
      {urgentInvoice && (
        <div
          className="order-4 cp-rise flex flex-wrap items-center gap-3 rounded-[14px] border border-[#F3B8B1] bg-[#FDECEA] px-4 py-3 text-[#7A1A12]"
          style={{ animationDelay: '0.18s' }}
        >
          <AlertTriangle className="size-5 shrink-0 text-[#B42318]" />
          <p className="m-0 flex-1 text-[14px]">
            <strong className="font-bold">
              {t3(
                lang,
                `Invoice ${urgentInvoice.inv.id} is overdue`,
                `Rechnung ${urgentInvoice.inv.id} ist überfällig`,
                `الفاتورة ${urgentInvoice.inv.id} متأخرة`,
              )}
            </strong>{' '}
            · €{urgentInvoice.inv.amount.toFixed(2)}
          </p>
          <button
            type="button"
            onClick={() => onOpenArea('inv')}
            className="min-h-[38px] rounded-[10px] border border-[#F3B8B1] bg-white px-3.5 text-[13.5px] font-semibold text-[#B42318] hover:bg-[#FDECEA]/60 transition"
          >
            {t3(lang, 'Pay or view', 'Ansehen & zahlen', 'عرض وسداد')}
          </button>
        </div>
      )}

      {/* Main dashboard grid: area cards and supporting updates */}
      <div className="order-4 contents min-[640px]:grid min-[640px]:grid-cols-1 min-[640px]:gap-4 min-[640px]:items-start min-[1025px]:grid-cols-[minmax(0,1fr)_330px] min-[1025px]:gap-5">
        <div className="contents min-[640px]:flex min-[640px]:min-w-0 min-[640px]:flex-col min-[640px]:gap-3 min-[1025px]:gap-5">
          <section className={`${ui.card} order-2 min-[640px]:order-1 p-4 cp-rise`}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="m-0 text-[17px] font-bold text-[var(--portal-ink,#10231C)]">
                {t3(lang, 'Your areas', 'Ihre Bereiche', 'أقسامك')}
              </h3>
              {onOpenMonthlyView && (
                <button
                  type="button"
                  onClick={onOpenMonthlyView}
                  className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-[10px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)] px-2.5 text-xs font-semibold text-[var(--portal-ink,#10231C)] transition hover:bg-[var(--portal-page,#F5F7F6)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--portal-primary,#0E7A5A)]"
                >
                  <Calendar className="size-3.5 text-[var(--portal-primary,#0E7A5A)]" />
                  {t3(lang, '12 months', '12 Monate', '12 شهراً')}
                </button>
              )}
            </div>
            <p className="m-0 mb-3 text-[14px] leading-relaxed text-[var(--portal-muted,#5A6B65)]">
              {t3(lang, 'Badges show questions waiting for your reply or overdue items.', 'Zahlen zeigen Rückfragen oder überfällige Vorgänge.', 'تُظهر العلامات الأسئلة بانتظار ردك أو العناصر المتأخرة.')}
            </p>
            <div className="grid grid-cols-2 gap-3 min-[1025px]:grid-cols-3">
              {areaTiles.map((tile, idx) => {
                const Icon = tile.icon;
                return (
                  <button
                    key={tile.key}
                    type="button"
                    onClick={() => onOpenArea(tile.key)}
                    style={{ animationDelay: `${0.32 + idx * 0.04}s` }}
                    aria-label={`${tile.title}: ${tile.description}, ${tile.uploadedFileCount} ${t3(lang, 'uploaded files', 'hochgeladene Dateien', 'ملفات مرفوعة')}${tile.queryCount > 0 ? `, ${tile.queryCount} ${t3(lang, 'question from FinTax', 'Rückfrage von FinTax', 'استفسار من FinTax')}` : ''}`}
                    className={`${ui.tile} cp-rise group flex min-h-[164px] min-w-0 flex-col items-start gap-2 p-3 text-start transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_24px_rgba(16,35,28,0.1)] hover:border-[var(--portal-primary,#0E7A5A)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--portal-primary,#0E7A5A)] active:scale-[0.99] cursor-pointer min-[640px]:min-h-[156px] min-[640px]:gap-1.5 min-[640px]:p-3.5`}
                  >
                    <div className={`grid size-10 shrink-0 place-items-center rounded-[12px] transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105 ${tile.iconBg}`}>
                      <Icon className="size-5" strokeWidth={1.8} />
                    </div>
                    <div className="w-full min-w-0 flex-1">
                      <strong className="block text-[15px] font-bold text-[var(--portal-ink,#10231C)]">
                        {tile.title}
                      </strong>
                      <span className="block text-[14px] text-[var(--portal-muted,#5A6B65)] leading-snug">
                        {tile.description}
                      </span>
                      <span className="mt-1 flex items-center gap-1.5 text-[13px] font-medium text-[var(--portal-muted,#5A6B65)] leading-snug">
                        <span className={`size-1.5 shrink-0 rounded-full ${tile.urgent ? 'bg-[#B42318]' : 'bg-[var(--portal-primary,#0E7A5A)]'}`} />
                        <span className="line-clamp-1">{tile.subtitle}</span>
                      </span>
                      {tile.queryCount > 0 && (
                        <span className="mt-1 inline-flex max-w-full items-center gap-1 rounded-[6px] bg-[#F8E4E1] px-1.5 py-0.5 text-[10px] font-bold text-[#B8372B]">
                          <MessageSquareText className="size-3 shrink-0" />
                          <span className="truncate">
                            {t3(lang, 'Query from FinTax', 'Rückfrage von FinTax', 'استفسار من FinTax')}
                            {tile.queryCount > 1 ? ` · ${tile.queryCount}` : ''}
                          </span>
                        </span>
                      )}
                    </div>
                    <div className="flex w-full shrink-0 items-center justify-between gap-2">
                      <span className="inline-flex min-w-0 items-center gap-1 text-[11px] font-semibold text-[var(--portal-muted,#5A6B65)]">
                        <FileText className="size-3.5 shrink-0" />
                        <span className="truncate">
                          {tile.uploadedFileCount}{' '}
                          {t3(lang, 'files', 'Dateien', 'ملفات')}
                        </span>
                      </span>
                      <div className="flex shrink-0 items-center gap-2">
                        {tile.actionCount > 0 && (
                          <span className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white ${tile.urgent ? 'bg-[#B42318]' : 'bg-[#B07400]'}`}>
                            {tile.actionCount}
                          </span>
                        )}
                        <ChevronRight className="size-4 text-[var(--portal-muted,#5A6B65)] transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right Aside Column */}
        <aside className="order-5 contents min-[640px]:order-2 min-[1025px]:order-none min-[640px]:flex min-[640px]:min-w-0 min-[640px]:flex-col min-[640px]:gap-3 min-[1025px]:gap-5">
          {/* This Month Checklist (Client Deliverables Only) */}
          <section className={`${ui.card} order-6 p-4 cp-rise`} style={{ animationDelay: '0.38s' }}>
            <h3 className="m-0 mb-2.5 text-[17px] font-bold text-[var(--portal-ink,#10231C)]">
              {t3(lang, 'This month', 'Diesen Monat', 'هذا الشهر')}
            </h3>
            <ul className="m-0 p-0 list-none space-y-3">
              {checklistRows.map((row) => (
                <li key={row.key} className="flex items-center gap-2.5 py-1 text-[14.5px]">
                  {row.done ? (
                    <span className="size-[22px] shrink-0 rounded-full bg-[var(--portal-primary,#0E7A5A)] flex items-center justify-center">
                      <Check className="size-3.5 text-white cp-check-draw" strokeWidth={3} />
                    </span>
                  ) : (
                    <span className="size-[22px] shrink-0 rounded-full border-2 border-[var(--portal-line,#E3E9E6)]" />
                  )}
                  <span
                    className={
                      row.done
                        ? 'text-[var(--portal-muted,#5A6B65)] line-through'
                        : 'text-[var(--portal-ink,#10231C)] font-medium'
                    }
                  >
                    {row.label}
                  </span>
                </li>
              ))}
              {checklistRows.length === 0 && (
                <li className="rounded-[10px] bg-[var(--portal-page,#F5F7F6)] px-3 py-3 text-[14px] leading-relaxed text-[var(--portal-muted,#5A6B65)]">
                  {t3(lang, 'Monthly checklist data is not available yet.', 'Die Monats-Checkliste ist noch nicht verfügbar.', 'قائمة مهام الشهر غير متاحة بعد.')}
                </li>
              )}
            </ul>
          </section>

          {/* Latest Updates */}
          <section className={`${ui.card} order-8 p-4 cp-rise`} style={{ animationDelay: '0.44s' }}>
            <h3 className="m-0 mb-2.5 text-[17px] font-bold text-[var(--portal-ink,#10231C)]">
              {t3(lang, 'Latest updates', 'Letzte Aktualisierungen', 'أحدث التحديثات')}
            </h3>
            <ul className="m-0 p-0 list-none text-[14px]">
              {timelineItems.map((tl) => (
                <li key={tl.id} className="relative ps-5 py-1.5">
                  <span
                    aria-hidden="true"
                    className="absolute start-0 top-3 size-[9px] rounded-full bg-[var(--portal-primary,#0E7A5A)]"
                  />
                  <span className="block font-medium text-[var(--portal-ink,#10231C)] leading-snug">
                    {tl.title}
                  </span>
                  <small className="block text-[12px] text-[var(--portal-muted,#5A6B65)] mt-0.5">
                    {tl.date}
                  </small>
                </li>
              ))}
              {timelineItems.length === 0 && (
                <li className="py-2 text-[14px] leading-relaxed text-[var(--portal-muted,#5A6B65)]">
                  {t3(lang, 'No recent updates are available.', 'Es sind keine aktuellen Updates verfügbar.', 'لا تتوفر تحديثات حديثة.')}
                </li>
              )}
            </ul>
          </section>

          {/* Next Appointment */}
          <section className={`${ui.card} order-7 p-4 cp-rise`} style={{ animationDelay: '0.5s' }}>
            <h3 className="m-0 mb-2 text-[17px] font-bold text-[var(--portal-ink,#10231C)]">
              {t3(lang, 'Next appointment', 'Nächster Termin', 'الموعد القادم')}
            </h3>
            <p className="m-0 text-[14px] text-[var(--portal-ink,#10231C)]">
              <span className="text-[var(--portal-muted,#5A6B65)]">
                {t3(lang, 'No live appointment data is available yet.', 'Es sind noch keine Live-Termindaten verfügbar.', 'لا تتوفر بيانات مواعيد مباشرة بعد.')}
              </span>
            </p>
            <button
              type="button"
              onClick={() => onOpenArea('term')}
              className="mt-3 flex min-h-11 w-full items-center justify-center rounded-[10px] px-3 text-center text-[14px] font-semibold text-[var(--portal-primary,#0E7A5A)] transition hover:bg-[var(--portal-tint,#E4F4EE)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--portal-primary,#0E7A5A)]"
            >
              {t3(lang, 'Manage appointments →', 'Termine verwalten →', 'إدارة المواعيد ←')}
            </button>
          </section>
        </aside>
      </div>
    </div>
  );
}
