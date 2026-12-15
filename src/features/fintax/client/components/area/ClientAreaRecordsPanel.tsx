'use client';

import { useState } from 'react';
import type { ClientPortalAreaKey } from '../portal/types';
import type { AssistantLanguage } from '../../domain/clientAssistant';
import { t3 } from '../../clientPageUtils';
import { useClientAreaRecords } from '../../api/clientAreaQueries';
import { EmptyState, StatusBadge } from './AreaPrimitives';
import { Banknote, Building2, FileSpreadsheet, FileText, Receipt, Send } from 'lucide-react';

function statusForBadge(status: string) {
  switch (status) {
    case 'draft':
      return 'draft';
    case 'processing':
      return 'processing';
    case 'in_review':
    case 'review':
      return 'review';
    case 'submitted':
      return 'processing';
    case 'approved':
    case 'done':
      return 'approved';
    case 'needs_information':
    case 'rejected':
    case 'overdue':
      return 'needs-action';
    case 'paid':
      return 'paid';
    default:
      return 'new';
  }
}

function formatFriendlyPeriod(period: unknown, lang: AssistantLanguage): string {
  const s = typeof period === 'string' ? period.trim() : '';
  const m = s.match(/^(\d{4})-(\d{2})$/);
  if (!m) return s;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, 1);
  const locale = lang === 'de' ? 'de-DE' : lang === 'ar' || lang === 'fa' ? 'ar-AE' : 'en-US';
  return date.toLocaleDateString(locale, { month: 'short', year: 'numeric' });
}

function friendlyGroupLabel(group: string, lang: AssistantLanguage): string {
  switch (group) {
    case 'bank_account':
      return t3(lang, 'Bank Account', 'Bankkonto', 'حساب بنكي');
    case 'bank_statement':
      return t3(lang, 'Bank Statement', 'Kontoauszug', 'كشف حساب');
    case 'receipt':
      return t3(lang, 'Receipt / Bill', 'Beleg / Rechnung', 'إيصال / فاتورة');
    case 'bank_month_submitted':
      return t3(lang, 'Bank Month Sent', 'Bankmonat gesendet', 'تم إرسال شهر البنك');
    case 'cash_entry':
      return t3(lang, 'Cash Entry', 'Kassenbuchung', 'قيد نقدي');
    case 'cash_statement':
      return t3(lang, 'Cash Statement', 'Kassenbericht', 'كشف نقدي');
    case 'cash_receipt':
      return t3(lang, 'Cash Receipt', 'Barbeleg', 'إيصال نقدي');
    case 'z_report':
      return 'Z-Report';
    case 'cash_book_page':
      return t3(lang, 'Cash Book Page', 'Kassenbuch-Seite', 'صفحة دفتر نقدي');
    case 'cash_month_submitted':
      return t3(lang, 'Cash Month Sent', 'Kassenmonat gesendet', 'تم إرسال شهر النقد');
    default:
      return group.replace(/[_-]+/g, ' ');
  }
}

function recordTitle(data: Record<string, unknown>, recordType: string, lang: AssistantLanguage): string {
  if (recordType === 'bank_account') {
    const bank = typeof data.bank_name === 'string' && data.bank_name.trim() ? data.bank_name.trim() : 'Bank Account';
    const last4 = typeof data.last4 === 'string' && data.last4.trim() ? ` ···· ${data.last4.trim()}` : '';
    const label = typeof data.label === 'string' && data.label.trim() ? ` (${data.label.trim()})` : '';
    return `${bank}${last4}${label}`;
  }
  const group = typeof data.document_group === 'string' ? data.document_group : '';
  if (group === 'cash_month_submitted') {
    return t3(lang, 'Monthly Cash Submitted', 'Kassenmonat eingereicht', 'تم إرسال كشف النقد الشهري');
  }
  if (group === 'bank_month_submitted') {
    return t3(lang, 'Monthly Bank Submitted', 'Bankmonat eingereicht', 'تم إرسال كشف البنك الشهري');
  }
  for (const key of ['file_name', 'description', 'title', 'subject', 'name', 'topic', 'label']) {
    const value = data[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  if (group) return friendlyGroupLabel(group, lang);
  return recordType.replace(/[_-]+/g, ' ');
}

function recordSubtitleParts(data: Record<string, unknown>, recordType: string, lang: AssistantLanguage): string[] {
  const parts: string[] = [];
  const group = typeof data.document_group === 'string' ? data.document_group : '';
  if (recordType === 'bank_account') {
    parts.push(t3(lang, 'Bank Account', 'Bankkonto', 'حساب بنكي'));
    if (typeof data.iban === 'string' && data.iban.trim()) {
      const iban = data.iban.trim();
      parts.push(iban.length > 8 ? `${iban.slice(0, 4)} … ${iban.slice(-4)}` : iban);
    }
    return parts;
  }
  if (group === 'cash_month_submitted' || group === 'bank_month_submitted') {
    if (typeof data.period === 'string' && data.period.trim()) {
      parts.push(formatFriendlyPeriod(data.period, lang));
    }
    return parts;
  }
  if (group) parts.push(friendlyGroupLabel(group, lang));
  if (typeof data.period === 'string' && data.period.trim()) {
    parts.push(formatFriendlyPeriod(data.period, lang));
  }
  if (typeof data.date === 'string' && data.date.trim() && group === 'cash_entry') {
    parts.push(data.date.trim());
  }
  for (const key of ['document_type', 'partner', 'meeting_type', 'due_date', 'preferred_date', 'preferred_time']) {
    const value = data[key];
    if (typeof value === 'string' && value.trim()) {
      parts.push(value.trim());
    }
  }
  if (typeof data.amount_eur === 'string' || typeof data.amount_eur === 'number') {
    const num = Number(data.amount_eur);
    if (Number.isFinite(num)) parts.push(`€${num.toFixed(2)}`);
  }
  return parts;
}

function recordVisual(data: Record<string, unknown>, recordType: string) {
  const group = typeof data.document_group === 'string' ? data.document_group : '';
  if (recordType === 'bank_account') {
    return {
      bg: 'bg-indigo-50 text-indigo-700',
      icon: <Building2 className="size-4" />,
    };
  }
  if (group === 'bank_statement') {
    return {
      bg: 'bg-indigo-50 text-indigo-700',
      icon: <FileSpreadsheet className="size-4" />,
    };
  }
  if (group === 'receipt' || group === 'cash_receipt') {
    return {
      bg: 'bg-sky-50 text-sky-700',
      icon: <Receipt className="size-4" />,
    };
  }
  if (group === 'cash_entry') {
    const isExpense = data.direction === 'expense';
    return {
      bg: isExpense ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700',
      icon: <span className="text-sm font-extrabold leading-none">{isExpense ? '−' : '+'}</span>,
    };
  }
  if (group === 'cash_statement' || group === 'z_report' || group === 'cash_book_page') {
    return {
      bg: 'bg-emerald-50 text-emerald-700',
      icon: <Banknote className="size-4" />,
    };
  }
  if (group === 'cash_month_submitted' || group === 'bank_month_submitted') {
    return {
      bg: 'bg-teal-50 text-teal-700',
      icon: <Send className="size-3.5" />,
    };
  }
  return {
    bg: 'bg-slate-100 text-slate-600',
    icon: <FileText className="size-4" />,
  };
}

const BANK_GROUPS = new Set(['bank_statement', 'receipt', 'bank_month_submitted']);
const CASH_GROUPS = new Set(['cash_entry', 'cash_statement', 'cash_receipt', 'z_report', 'cash_book_page', 'cash_month_submitted']);

export default function ClientAreaRecordsPanel({
  area,
  lang,
  subFilter,
}: {
  area: ClientPortalAreaKey;
  lang: AssistantLanguage;
  subFilter?: 'bank' | 'cash';
}) {
  const [tab, setTab] = useState<'all' | 'bank' | 'cash'>('all');
  const { data: records, error, isPending, refetch } = useClientAreaRecords(area);
  if (isPending) {
    return (
      <div role="status" aria-live="polite" className="space-y-3 rounded-2xl border border-[var(--portal-line)] bg-[var(--portal-card)] p-4">
        <div className="h-4 w-36 animate-pulse rounded bg-[var(--portal-page)]" />
        <div className="h-12 animate-pulse rounded-xl bg-[var(--portal-page)]" />
      </div>
    );
  }
  if (error) {
    return (
      <section className="space-y-3 rounded-2xl border border-[var(--portal-danger)] bg-[var(--portal-danger-bg)] p-4" role="alert">
        <p className="m-0 text-sm font-semibold text-[var(--portal-danger)]">
          {error instanceof Error ? error.message : t3(lang, 'Could not load live area data.', 'Live-Bereichsdaten konnten nicht geladen werden.', 'تعذر تحميل بيانات القسم المباشرة.')}
        </p>
        <button type="button" onClick={() => void refetch()} className="min-h-11 rounded-xl border border-[var(--portal-danger)] px-4 text-sm font-semibold text-[var(--portal-danger)]">
          {t3(lang, 'Try again', 'Erneut versuchen', 'حاول مرة أخرى')}
        </button>
      </section>
    );
  }
  const seenMonthSubs = new Set<string>();
  const seenFiles = new Set<string>();
  const dedupedRecords = (records ?? []).filter((rec) => {
    if (
      rec.record_type === 'bank_account' ||
      rec.record_type === 'action_request' ||
      rec.record_type === 'cash_settings' ||
      rec.record_type === 'cash_mode'
    ) {
      return false;
    }
    const g = typeof rec.data?.document_group === 'string' ? rec.data.document_group : '';
    const period = String(rec.data?.period || '');
    if (g === 'cash_month_submitted' || g === 'bank_month_submitted') {
      const key = `${g}|${period}`;
      if (seenMonthSubs.has(key)) return false;
      seenMonthSubs.add(key);
    }
    const fileId = typeof rec.data?.file_id === 'string' ? rec.data.file_id.trim() : '';
    const fileName = typeof rec.data?.file_name === 'string' ? rec.data.file_name.trim() : '';
    const fileKeys = [
      fileId ? `${g}|id:${fileId}` : '',
      fileName ? `${g}|name:${fileName.toLowerCase()}|${period}` : '',
    ].filter(Boolean);
    if (fileKeys.some((key) => seenFiles.has(key))) return false;
    fileKeys.forEach((key) => seenFiles.add(key));
    return true;
  });

  const activeScope = subFilter || (area === 'fibu' ? tab : 'all');
  const bankCount = dedupedRecords.filter((rec) => {
    const g = typeof rec.data?.document_group === 'string' ? rec.data.document_group : '';
    return rec.record_type === 'bank_account' || BANK_GROUPS.has(g);
  }).length;
  const cashCount = dedupedRecords.filter((rec) => {
    const g = typeof rec.data?.document_group === 'string' ? rec.data.document_group : '';
    return CASH_GROUPS.has(g);
  }).length;

  const filteredRecords = dedupedRecords.filter((rec) => {
    if (activeScope === 'all') return true;
    if (rec.status === 'needs_information') return true;
    const g = typeof rec.data?.document_group === 'string' ? rec.data.document_group : '';
    if (activeScope === 'bank') {
      return rec.record_type === 'bank_account' || BANK_GROUPS.has(g);
    }
    if (activeScope === 'cash') {
      return CASH_GROUPS.has(g);
    }
    return true;
  });

  if (!dedupedRecords.length) {
    return (
      <EmptyState
        lang={lang}
        title={t3(lang, 'No uploaded records yet', 'Noch keine hochgeladenen Einträge', 'لا توجد سجلات مرفوعة بعد')}
        description={t3(lang, 'Your uploaded statements, receipts, and entries will appear here.', 'Ihre hochgeladenen Kontoauszüge, Belege und Buchungen erscheinen hier.', 'ستظهر كشوف الحساب والإيصالات والقيود المرفوعة هنا.')}
      />
    );
  }
  return (
    <section className="overflow-hidden rounded-2xl border border-[var(--portal-line)] bg-[var(--portal-card)]">
      <div className="border-b border-[var(--portal-line)] bg-slate-50/70 px-4 py-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="m-0 text-sm font-extrabold text-[var(--portal-ink)]">
            {subFilter === 'bank'
              ? t3(lang, 'Bank activity', 'Bank-Aktivität', 'نشاط البنك')
              : subFilter === 'cash'
                ? t3(lang, 'Cash activity', 'Kassen-Aktivität', 'نشاط النقد')
                : t3(lang, 'Live records', 'Live-Einträge', 'السجلات المباشرة')}
          </h2>
          <span className="rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-700 tabular-nums">
            {filteredRecords.length}
          </span>
        </div>

        {area === 'fibu' && !subFilter && (
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-200/70 p-1">
            {(
              [
                ['all', `${t3(lang, 'All', 'Alle', 'الكل')} (${dedupedRecords.length})`],
                ['bank', `${t3(lang, 'Bank', 'Bank', 'البنك')} (${bankCount})`],
                ['cash', `${t3(lang, 'Cash', 'Kasse', 'النقد')} (${cashCount})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`rounded-lg py-1.5 text-[11px] font-bold transition ${
                  tab === id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <ul className="m-0 max-h-[420px] overflow-y-auto divide-y divide-[var(--portal-line)] p-0">
        {filteredRecords.length === 0 ? (
          <li className="px-4 py-6 text-center text-xs text-[var(--portal-muted)]">
            {t3(lang, 'No records in this category yet.', 'Noch keine Einträge in dieser Kategorie.', 'لا توجد سجلات في هذه الفئة بعد.')}
          </li>
        ) : (
          filteredRecords.map((record) => {
            const data = record.data || {};
            const group = typeof data.document_group === 'string' ? data.document_group : '';
            const isCashEntry = group === 'cash_entry';
            const isExpense = isCashEntry && data.direction === 'expense';
            const cashAmt = isCashEntry ? Number(data.amount || 0) : null;
            const details = recordSubtitleParts(data, record.record_type, lang);
            const visual = recordVisual(data, record.record_type);
            return (
              <li key={record.id} className="flex min-w-0 items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/70 transition">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${visual.bg}`}>
                    {visual.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="m-0 truncate text-xs sm:text-sm font-bold text-[var(--portal-ink)]">
                      {recordTitle(data, record.record_type, lang)}
                    </p>
                    {details.length > 0 && (
                      <p className="m-0 mt-0.5 text-[11px] text-[var(--portal-muted)] truncate">
                        {details.join(' · ')}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0 text-right">
                  {cashAmt !== null && Number.isFinite(cashAmt) && (
                    <span className={`font-mono text-xs font-extrabold tabular-nums ${isExpense ? 'text-rose-700' : 'text-emerald-700'}`}>
                      {isExpense ? `−€${cashAmt.toFixed(2)}` : `+€${cashAmt.toFixed(2)}`}
                    </span>
                  )}
                  <StatusBadge lang={lang} status={statusForBadge(record.status)} />
                </div>
              </li>
            );
          })
        )}
      </ul>
    </section>
  );
}
