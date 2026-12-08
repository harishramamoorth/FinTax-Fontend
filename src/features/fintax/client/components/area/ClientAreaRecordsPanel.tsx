'use client';

import type { ClientPortalAreaKey } from '../portal/types';
import type { AssistantLanguage } from '../../domain/clientAssistant';
import { t3 } from '../../clientPageUtils';
import { useClientAreaRecords } from '../../api/clientAreaQueries';
import { EmptyState, StatusBadge } from './AreaPrimitives';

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

function recordTitle(data: Record<string, unknown>, recordType: string): string {
  for (const key of ['title', 'subject', 'name', 'topic', 'label']) {
    const value = data[key];
    if (typeof value === 'string' && value.trim()) return value;
  }
  return recordType.replace(/[_-]+/g, ' ');
}

function recordDetails(data: Record<string, unknown>): string[] {
  const keys = [
    'amount_eur',
    'due_date',
    'period',
    'preferred_date',
    'preferred_time',
    'timezone',
    'document_group',
    'document_type',
    'partner',
    'meeting_type',
    'reference',
  ];
  return keys.flatMap((key) => {
    const value = data[key];
    if (typeof value !== 'string' && typeof value !== 'number') return [];
    const normalized = String(value).trim();
    return normalized ? [`${key.replace(/_/g, ' ')}: ${normalized}`] : [];
  });
}

export default function ClientAreaRecordsPanel({
  area,
  lang,
}: {
  area: ClientPortalAreaKey;
  lang: AssistantLanguage;
}) {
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
  if (!records?.length) {
    return (
      <EmptyState
        lang={lang}
        title={t3(lang, 'No live records yet', 'Noch keine Live-Einträge', 'لا توجد سجلات مباشرة بعد')}
        description={t3(lang, 'Records from FinTax will appear here when available.', 'Einträge von FinTax erscheinen hier, sobald sie verfügbar sind.', 'ستظهر سجلات FinTax هنا عند توفرها.')}
      />
    );
  }
  return (
    <section className="overflow-hidden rounded-2xl border border-[var(--portal-line)] bg-[var(--portal-card)]">
      <h2 className="m-0 border-b border-[var(--portal-line)] px-4 py-3 text-sm font-bold text-[var(--portal-ink)]">
        {t3(lang, 'Live records', 'Live-Einträge', 'السجلات المباشرة')}
      </h2>
      <ul className="m-0 divide-y divide-[var(--portal-line)] p-0">
        {records.map((record) => {
          const details = recordDetails(record.data);
          return (
            <li key={record.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="m-0 truncate text-sm font-semibold text-[var(--portal-ink)]">{recordTitle(record.data, record.record_type)}</p>
                {details.length > 0 && (
                  <p className="m-0 mt-1 text-xs capitalize text-[var(--portal-muted)]">{details.join(' · ')}</p>
                )}
                <p className="m-0 mt-1 text-xs text-[var(--portal-muted)]">
                  {new Date(record.updated_at).toLocaleDateString(lang === 'de' ? 'de-DE' : lang === 'ar' || lang === 'fa' ? 'ar' : 'en-GB')}
                </p>
              </div>
              <StatusBadge lang={lang} status={statusForBadge(record.status)} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
