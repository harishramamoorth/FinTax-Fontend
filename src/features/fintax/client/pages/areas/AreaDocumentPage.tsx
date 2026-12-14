'use client';

import React, { memo, useMemo } from 'react';
import { FileText } from 'lucide-react';
import { t3 } from '../../clientPageUtils';
import type { DemoDocument } from '../../../shared/demoWorkflow';
import type { DocumentAreaKey } from './types';
import type { AssistantLanguage } from '../../domain/clientAssistant';
import { ActionNeededList, EmptyState, StatusBadge } from '../../components/area/AreaPrimitives';
import ClientAreaRecordsPanel from '../../components/area/ClientAreaRecordsPanel';
import { ui } from '../../clientUi';

export interface AreaDocumentPageProps {
  area: DocumentAreaKey;
  lang: AssistantLanguage;
  documents: DemoDocument[];
  description: string;
  subFilter?: 'bank' | 'cash';
  onSelectActionDocument?: (document: DemoDocument) => void;
}

/* ---------- constants: created once, not on every filter call ---------- */

const STAMM_CATEGORIES = new Set<string>(['company_formation', 'commercial_register', 'identity_document']);
const POST_CATEGORIES = new Set<string>(['correspondence', 'other_correspondence']);
const FIBU_CATEGORIES = new Set<string>(['bank_statement', 'purchase_invoice', 'sales_invoice', 'receipt', 'cash_book']);
const LOHN_CATEGORIES = new Set<string>(['payroll', 'timesheet', 'sick_note', 'employee_record']);
const ATTENTION_STATUSES = new Set<string>(['action_required', 'needs_information', 'rejected', 'password_required']);

const AREA_MATCHERS: Record<DocumentAreaKey, (document: DemoDocument) => boolean> = {
  stamm: (d) => d.area === 'formation' || STAMM_CATEGORIES.has(d.category),
  vert: (d) => d.category === 'contract',
  post: (d) => d.area === 'correspondence' || POST_CATEGORIES.has(d.category),
  fibu: (d) => d.area === 'accounting' || FIBU_CATEGORIES.has(d.category),
  lohn: (d) => d.area === 'payroll' || LOHN_CATEGORIES.has(d.category),
};

const needsAttention = (document: DemoDocument) =>
  ATTENTION_STATUSES.has(document.status) || Boolean(document.clientRequest?.reason);

function badgeStatus(status: DemoDocument['status']) {
  if (status === 'approved') return 'approved';
  if (status === 'processing') return 'processing';
  if (status === 'review') return 'review';
  return 'needs-action';
}

function localeFor(lang: AssistantLanguage) {
  return lang === 'de' ? 'de-DE' : lang === 'ar' ? 'ar' : 'en-GB';
}

/* ---------- row: memoized so unchanged rows skip re-rendering ---------- */

interface DocumentRowProps {
  document: DemoDocument;
  dateLabel: string;
  lang: AssistantLanguage;
}

const DocumentRow = memo(function DocumentRow({ document, dateLabel, lang }: DocumentRowProps) {
  const reason = document.clientRequest?.reason;
  return (
    <li
      id={`area-document-${document.id}`}
      className="flex min-h-14 min-w-0 scroll-mt-24 items-center justify-between gap-3 px-4 py-3"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[var(--portal-page)] text-[var(--portal-muted)]">
          <FileText className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="m-0 truncate text-sm font-semibold text-[var(--portal-ink)]">{document.name}</p>
          <p className="m-0 mt-0.5 text-xs text-[var(--portal-muted)]">{dateLabel}</p>
          {reason && <p className="m-0 mt-0.5 line-clamp-2 text-xs text-[var(--portal-muted)]">{reason}</p>}
        </div>
      </div>
      <StatusBadge lang={lang} status={badgeStatus(document.status)} />
    </li>
  );
});

/* ---------- page ---------- */

export default function AreaDocumentPage({ area, lang, documents, description, subFilter, onSelectActionDocument }: AreaDocumentPageProps) {
  const { areaDocuments, attentionDocuments } = useMemo(() => {
    const matches = AREA_MATCHERS[area];
    const list = documents.filter((d) => !d.sample && !d.isDeleted && matches(d));
    list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return { areaDocuments: list, attentionDocuments: list.filter(needsAttention) };
  }, [area, documents]);

  const formatDate = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(localeFor(lang), { day: '2-digit', month: 'short', year: 'numeric' });
    const unavailable = t3(lang, 'Date unavailable', 'Datum nicht verfügbar', 'التاريخ غير متاح');
    return (value?: string) => {
      if (!value) return unavailable;
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? unavailable : formatter.format(date);
    };
  }, [lang]);

  const actionItems = useMemo(
    () =>
      attentionDocuments.map((document) => ({
        id: document.id,
        title: document.name,
        detail: document.clientRequest?.reason || document.status,
        targetId: `area-document-${document.id}`,
        onSelect: onSelectActionDocument ? () => onSelectActionDocument(document) : undefined,
      })),
    [attentionDocuments, onSelectActionDocument],
  );

  return (
    <div className="space-y-4">
      <ClientAreaRecordsPanel area={area} lang={lang} subFilter={subFilter} />
      <p className={`${ui.card} m-0 p-4 text-sm leading-relaxed text-[var(--portal-muted)]`}>{description}</p>

      <ActionNeededList lang={lang} items={actionItems} />

      <section className={`${ui.card} overflow-hidden`}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--portal-line)] px-4 py-3">
          <h3 className="m-0 text-sm font-bold text-[var(--portal-ink)]">
            {t3(lang, 'Documents', 'Dokumente', 'المستندات')}
          </h3>
          <span className="rounded-full bg-[var(--portal-page)] px-2.5 py-1 text-xs font-semibold text-[var(--portal-muted)]">
            {areaDocuments.length} {t3(lang, 'files', 'Dateien', 'ملفات')}
          </span>
        </div>
        {areaDocuments.length > 0 ? (
          <ul className="m-0 list-none divide-y divide-[var(--portal-line)] p-0">
            {areaDocuments.map((document) => (
              <DocumentRow key={document.id} document={document} dateLabel={formatDate(document.createdAt)} lang={lang} />
            ))}
          </ul>
        ) : (
          <div className="p-4">
            <EmptyState
              lang={lang}
              title={t3(lang, 'No documents yet', 'Noch keine Dokumente', 'لا توجد مستندات بعد')}
              description={t3(lang, 'No live documents are available in this area yet.', 'In diesem Bereich sind noch keine Live-Dokumente verfügbar.', 'لا توجد مستندات مباشرة متاحة في هذا القسم حتى الآن.')}
            />
          </div>
        )}
      </section>
    </div>
  );
}
