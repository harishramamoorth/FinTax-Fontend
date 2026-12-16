'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  BellRing,
  CheckCircle2,
  ChevronRight,
  FileUp,
  Inbox,
  MessageSquarePlus,
  MessageSquareText,
  Search,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { t3, type PortalLanguage } from '../../shared/portalLanguage';
import { answerAdminQuery, type AdminToClientQuery, type PortalItem } from '../api/portalApi';
import { PORTAL_ITEM_TYPES } from '../domain/itemTypes';
import { ItemThread } from '../components/portal/shared/ItemThread';
import { StatusBadge } from '../components/portal/shared/StatusBadge';
import ClientMessageComposer from '../components/portal/shared/ClientMessageComposer';
import type { ClientAreaRecord, JsonValue } from '../api/clientAreaApi';

interface ClientMessagesPageProps {
  lang: PortalLanguage;
  clientName: string;
  items: PortalItem[];
  queries: AdminToClientQuery[];
  onRefresh: () => void;
  clientKey: string;
  companyName: string;
  focusItemId?: string | null;
  correspondenceRecords: ClientAreaRecord[];
  bookkeepingRecords: ClientAreaRecord[];
  liveMessagesLoading: boolean;
  liveMessagesError: string;
  onOpenBookkeeping: () => void;
}

type InboxFilter = 'all' | 'action' | 'open' | 'done';

function isDataObject(value: unknown): value is Record<string, JsonValue> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function dataText(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

function requestItems(record: ClientAreaRecord): Record<string, JsonValue>[] {
  const items = record.data.items;
  return Array.isArray(items)
    ? items.filter((item): item is Record<string, JsonValue> => isDataObject(item) && item.resolved !== true)
    : [];
}

function formatRecordDate(value: string): string {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : value;
}

export default function ClientMessagesPage({
  lang,
  clientName,
  items,
  queries,
  onRefresh,
  clientKey,
  companyName,
  focusItemId,
  correspondenceRecords,
  bookkeepingRecords,
  liveMessagesLoading,
  liveMessagesError,
  onOpenBookkeeping,
}: ClientMessagesPageProps) {
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(focusItemId || null);
  const [mobileThreadOpen, setMobileThreadOpen] = useState<boolean>(Boolean(focusItemId));
  const [composerOpen, setComposerOpen] = useState<boolean>(false);
  const [quickReplies, setQuickReplies] = useState<Record<string, string>>({});
  const [sendingQueryId, setSendingQueryId] = useState<string | null>(null);

  // Sync focusItemId when navigated from a dashboard alert
  useEffect(() => {
    if (focusItemId) {
      setSelectedItemId(focusItemId);
      setMobileThreadOpen(true);
    }
  }, [focusItemId]);

  const unansweredQueries = useMemo(
    () => queries.filter((q) => !q.answered),
    [queries],
  );
  const liveCorrespondence = useMemo(
    () => correspondenceRecords
      .filter((record) => ['correspondence', 'letter'].includes(record.record_type))
      .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [correspondenceRecords],
  );
  const liveActionRequests = useMemo(
    () => bookkeepingRecords
      .filter((record) => record.record_type === 'action_request')
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    [bookkeepingRecords],
  );
  const activeLiveRequestCount = liveActionRequests.filter((record) => (
    record.status === 'needs_information' && requestItems(record).length > 0
  )).length;
  const activeLiveQueryCount = liveCorrespondence.filter((record) => (
    record.status === 'needs_information'
  )).length;

  const visibleLiveCorrespondence = liveCorrespondence.filter((record) => {
    const isDone = ['done', 'approved', 'rejected'].includes(record.status);
    if (filter === 'action' && record.status !== 'needs_information') return false;
    if (filter === 'open' && isDone) return false;
    if (filter === 'done' && !isDone) return false;
    const term = search.trim().toLowerCase();
    if (!term) return true;
    const data = record.data;
    return [
      record.id,
      dataText(data.subject),
      dataText(data.notes),
      dataText(data.query_text),
      dataText(data.fintax_reply),
      dataText(data.staff_reply),
    ].some((value) => value.toLowerCase().includes(term));
  });
  const visibleLiveActionRequests = liveActionRequests.filter((record) => {
    const unresolvedItems = requestItems(record);
    const isOpen = record.status === 'needs_information' && unresolvedItems.length > 0;
    if (filter === 'action' && !isOpen) return false;
    if (filter === 'open' && !isOpen) return false;
    if (filter === 'done' && isOpen) return false;
    const term = search.trim().toLowerCase();
    if (!term) return true;
    const data = record.data;
    const itemText = unresolvedItems.map((item) => [
      dataText(item.clean_counterparty),
      dataText(item.account_label),
      dataText(item.date),
      dataText(item.amount),
    ].join(' ')).join(' ');
    return `${record.id} ${dataText(data.message)} ${dataText(data.admin_note)} ${itemText}`
      .toLowerCase()
      .includes(term);
  });

  // Sort items: Open Rückfrage first -> In Bearbeitung -> Neu -> Erledigt
  const sortedItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = items.filter((item) => {
      if (filter === 'action' && item.status !== 'Rückfrage') return false;
      if (
        filter === 'open' &&
        !['Rückfrage', 'Neu', 'In Bearbeitung'].includes(item.status)
      ) {
        return false;
      }
      if (filter === 'done' && item.status !== 'Erledigt') return false;

      if (!q) return true;
      const typeMeta = PORTAL_ITEM_TYPES[item.type];
      const haystack = `${item.title || ''} ${item.id} ${typeMeta?.en || ''} ${typeMeta?.de || ''}`.toLowerCase();
      return haystack.includes(q);
    });

    return [...filtered].sort((a, b) => {
      const priority = (status: string) =>
        status === 'Rückfrage' ? 0 : status === 'In Bearbeitung' ? 1 : status === 'Neu' ? 2 : 3;
      const diff = priority(a.status) - priority(b.status);
      if (diff !== 0) return diff;
      return b.received.localeCompare(a.received);
    });
  }, [items, filter, search]);

  // Active conversation for desktop split pane & mobile detail view
  const activeItem = useMemo(() => {
    if (selectedItemId) {
      const found = items.find((i) => i.id === selectedItemId);
      if (found) return found;
    }
    return sortedItems[0] || null;
  }, [items, selectedItemId, sortedItems]);

  const counts = useMemo(
    () => ({
      all: items.length + queries.length + liveCorrespondence.length + liveActionRequests.length,
      action: items.filter((i) => i.status === 'Rückfrage').length + activeLiveQueryCount + activeLiveRequestCount,
      open: items.filter((i) => i.status !== 'Erledigt').length
        + liveCorrespondence.filter((record) => !['done', 'approved', 'rejected'].includes(record.status)).length
        + activeLiveRequestCount
        + unansweredQueries.length,
      done: items.filter((i) => i.status === 'Erledigt').length
        + liveCorrespondence.filter((record) => ['done', 'approved', 'rejected'].includes(record.status)).length
        + liveActionRequests.filter((record) => requestItems(record).length === 0).length,
    }),
    [items, queries, liveCorrespondence, liveActionRequests, activeLiveQueryCount, activeLiveRequestCount],
  );

  const handleQuickQueryReply = (queryId: string) => {
    const ans = (quickReplies[queryId] || '').trim();
    if (!ans) return;
    setSendingQueryId(queryId);
    try {
      answerAdminQuery(queryId, ans);
      setQuickReplies((prev) => ({ ...prev, [queryId]: '' }));
      onRefresh();
    } finally {
      setSendingQueryId(null);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* TOP INBOX HEADER BAR */}
      <header className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200/80 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                <MessageSquareText className="size-3.5 text-teal-600" />
                {t3(lang, 'FinTax Inbox', 'FinTax Postfach', 'صندوق رسائل FinTax')}
              </span>
              {counts.action + unansweredQueries.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-extrabold text-white">
                  {counts.action + unansweredQueries.length}{' '}
                  {t3(lang, 'waiting', 'offen', 'بانتظار الرد')}
                </span>
              )}
            </div>
            <h1 className="m-0 mt-1.5 text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
              {t3(lang, 'Messages & Questions', 'Nachrichten & Rückfragen', 'الرسائل والاستفسارات')}
            </h1>
            <p className="m-0 mt-0.5 text-xs sm:text-sm text-slate-500">
              {t3(
                lang,
                'Reply directly inside each item thread to update its status for your advisor.',
                'Antworten Sie direkt im jeweiligen Vorgang, um den Status für Ihre Kanzlei zu aktualisieren.',
                'أجب مباشرة داخل كل محادثة لتحديث حالتها لدى مستشارك.',
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setComposerOpen((prev) => !prev)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-95 px-4 text-xs sm:text-sm font-extrabold text-white shadow-xs transition cursor-pointer"
          >
            {composerOpen ? (
              <>
                <X className="size-4 text-slate-300" />
                <span>{t3(lang, 'Close composer', 'Schließen', 'إغلاق')}</span>
              </>
            ) : (
              <>
                <MessageSquarePlus className="size-4 text-teal-400" />
                <span>{t3(lang, 'New message', 'Neue Nachricht', 'رسالة جديدة')}</span>
              </>
            )}
          </button>
        </div>

        {/* Collapsible New Message Composer */}
        <AnimatePresence>
          {composerOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden border-t border-slate-100 pt-4"
            >
              <ClientMessageComposer
                lang={lang}
                clientKey={clientKey}
                companyName={companyName}
                area="fibu"
                allowAreaChange
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Search + Filter Pills */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {(
              [
                ['all', t3(lang, 'All', 'Alle', 'الكل'), counts.all],
                ['action', t3(lang, 'Needs reply', 'Rückfrage', 'تحتاج رد'), counts.action],
                ['open', t3(lang, 'In progress', 'Offen', 'قيد التنفيذ'), counts.open],
                ['done', t3(lang, 'Done', 'Erledigt', 'مكتمل'), counts.done],
              ] as const
            ).map(([key, label, count]) => {
              const active = filter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'border border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-slate-100'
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

          <label className="relative block w-full sm:w-64">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t3(lang, 'Search threads...', 'Vorgänge suchen...', 'بحث في الرسائل...')}
              className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-slate-50/70 ps-9 pe-3 text-xs font-medium text-slate-900 placeholder-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </label>
        </div>
      </header>

      {liveMessagesError && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {t3(lang, 'Messages could not be refreshed:', 'Nachrichten konnten nicht aktualisiert werden:', 'تعذر تحديث الرسائل:')} {liveMessagesError}
        </div>
      )}
      {liveMessagesLoading && correspondenceRecords.length === 0 && bookkeepingRecords.length === 0 && (
        <div role="status" className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
          {t3(lang, 'Loading messages and requests…', 'Nachrichten und Anfragen werden geladen…', 'جارٍ تحميل الرسائل والطلبات…')}
        </div>
      )}

      {(visibleLiveCorrespondence.length > 0 || visibleLiveActionRequests.length > 0) && (
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-3 sm:px-5">
            <div>
              <h2 className="m-0 flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <MessageSquareText className="size-4 text-teal-700" />
                {t3(lang, 'Live messages and requests', 'Aktuelle Nachrichten und Anfragen', 'الرسائل والطلبات المباشرة')}
              </h2>
              <p className="m-0 mt-1 text-[11px] text-slate-500">
                {t3(lang, 'Updates from your FinTax team appear here automatically.', 'Nachrichten Ihres FinTax-Teams erscheinen hier automatisch.', 'تظهر تحديثات فريق FinTax هنا تلقائيًا.')}
              </p>
            </div>
            {activeLiveQueryCount + activeLiveRequestCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-bold text-rose-800">
                <BellRing className="size-3.5" />
                {activeLiveQueryCount + activeLiveRequestCount} {t3(lang, 'need your attention', 'benötigen Ihre Aufmerksamkeit', 'تحتاج إلى انتباهك')}
              </span>
            )}
          </div>

          <div className="divide-y divide-slate-100">
            {visibleLiveCorrespondence.map((record) => {
              const data = record.data;
              const subject = dataText(data.subject) || t3(lang, 'Message to FinTax', 'Nachricht an FinTax', 'رسالة إلى FinTax');
              const clientMessage = dataText(data.notes) || dataText(data.note);
              const adminQuestion = dataText(data.query_text) || dataText(data.query);
              const adminReply = dataText(data.fintax_reply) || dataText(data.staff_reply);
              const statusLabel = record.status === 'needs_information'
                ? t3(lang, 'Action needed', 'Aktion erforderlich', 'مطلوب إجراء')
                : ['done', 'approved'].includes(record.status)
                  ? t3(lang, 'Completed', 'Abgeschlossen', 'مكتمل')
                  : t3(lang, 'Sent to FinTax', 'An FinTax gesendet', 'أُرسلت إلى FinTax');
              const fileNames = Array.isArray(data.file_names)
                ? data.file_names.map(dataText).filter(Boolean)
                : [];
              return (
                <article key={record.id} className="space-y-3 p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="m-0 break-words text-sm font-extrabold text-slate-900">{subject}</h3>
                      <p className="m-0 mt-1 text-[11px] text-slate-500">{formatRecordDate(record.created_at)}</p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                      record.status === 'needs_information'
                        ? 'bg-rose-100 text-rose-800'
                        : ['done', 'approved'].includes(record.status)
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-700'
                    }`}>
                      {statusLabel}
                    </span>
                  </div>
                  {clientMessage && (
                    <div className="rounded-xl bg-slate-50 px-3.5 py-3">
                      <p className="m-0 mb-1 text-[10px] font-extrabold uppercase tracking-wide text-slate-500">
                        {t3(lang, 'Your message', 'Ihre Nachricht', 'رسالتك')}
                      </p>
                      <p className="m-0 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-800">{clientMessage}</p>
                    </div>
                  )}
                  {adminQuestion && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3">
                      <p className="m-0 mb-1 text-[10px] font-extrabold uppercase tracking-wide text-amber-800">
                        {t3(lang, 'Message from FinTax', 'Nachricht von FinTax', 'رسالة من FinTax')}
                      </p>
                      <p className="m-0 whitespace-pre-wrap break-words text-xs leading-relaxed text-amber-950">{adminQuestion}</p>
                    </div>
                  )}
                  {adminReply && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3">
                      <p className="m-0 mb-1 text-[10px] font-extrabold uppercase tracking-wide text-emerald-800">
                        {t3(lang, 'FinTax reply', 'Antwort von FinTax', 'رد FinTax')}
                      </p>
                      <p className="m-0 whitespace-pre-wrap break-words text-xs leading-relaxed text-emerald-950">{adminReply}</p>
                    </div>
                  )}
                  {fileNames.length > 0 && (
                    <p className="m-0 text-[11px] text-slate-500">
                      {t3(lang, 'Attachments:', 'Anhänge:', 'المرفقات:')} {fileNames.join(', ')}
                    </p>
                  )}
                </article>
              );
            })}

            {visibleLiveActionRequests.map((record) => {
              const unresolvedItems = requestItems(record);
              const isOpen = record.status === 'needs_information' && unresolvedItems.length > 0;
              const message = dataText(record.data.message) || dataText(record.data.admin_note);
              return (
                <article key={record.id} className="space-y-3 p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="m-0 text-sm font-extrabold text-slate-900">
                        {t3(lang, 'Receipt or document requested', 'Beleg oder Dokument angefordert', 'مطلوب إيصال أو مستند')}
                      </h3>
                      <p className="m-0 mt-1 text-[11px] text-slate-500">{formatRecordDate(record.updated_at)}</p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${isOpen ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}`}>
                      {isOpen
                        ? t3(lang, 'Upload needed', 'Upload erforderlich', 'الرفع مطلوب')
                        : t3(lang, 'Responded', 'Beantwortet', 'تم الرد')}
                    </span>
                  </div>
                  {message && <p className="m-0 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700">{message}</p>}
                  {unresolvedItems.length > 0 && (
                    <ul className="m-0 list-none space-y-1.5 p-0">
                      {unresolvedItems.map((item, index) => {
                        const details = [
                          dataText(item.date),
                          dataText(item.clean_counterparty) || t3(lang, 'Missing document', 'Fehlender Beleg', 'مستند مفقود'),
                          dataText(item.account_label),
                          [dataText(item.amount), dataText(item.currency) || 'EUR'].filter(Boolean).join(' '),
                        ].filter(Boolean);
                        return (
                          <li key={`${record.id}-${dataText(item.transaction_id) || dataText(item.statement_id) || index}`} className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                            {details.join(' · ')}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {isOpen && (
                    <button
                      type="button"
                      onClick={onOpenBookkeeping}
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-teal-700 px-3.5 text-xs font-bold text-white transition hover:bg-teal-800"
                    >
                      <FileUp className="size-4" />
                      {t3(lang, 'Open Bookkeeping to upload', 'Buchhaltung öffnen und hochladen', 'افتح المحاسبة للرفع')}
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* DIRECT ADVISOR QUICK-ASK BANNER (When Admin sends a direct question) */}
      {queries.length > 0 && (
        <section className="rounded-3xl border border-rose-200 bg-rose-50/60 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="m-0 text-sm font-extrabold text-rose-950 flex items-center gap-2">
              <BellRing className="size-4 text-rose-600 shrink-0" />
              <span>
                {t3(
                  lang,
                  'Direct advisor requests',
                  'Direkte Rückfragen der Kanzlei',
                  'استفسارات مباشرة من المستشار',
                )}
              </span>
            </h2>
            {unansweredQueries.length > 0 && (
              <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-extrabold text-white">
                {unansweredQueries.length} {t3(lang, 'open', 'offen', 'مفتوح')}
              </span>
            )}
          </div>

          <div className="space-y-2.5">
            {queries.map((q) => (
              <div
                key={q.id}
                className="rounded-2xl border border-rose-200/80 bg-white p-3.5 sm:p-4 space-y-2.5 shadow-2xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-900">
                    {q.refLabel} · {q.from}
                  </span>
                  <span className="text-slate-400">{q.createdAt}</span>
                </div>
                <p className="m-0 text-xs sm:text-sm text-slate-800 leading-relaxed">{q.text}</p>
                {q.answered ? (
                  <p className="m-0 inline-flex items-center gap-1.5 text-xs font-bold text-teal-700">
                    <CheckCircle2 className="size-4 shrink-0" />
                    <span>
                      {t3(lang, 'Answered:', 'Beantwortet:', 'تم الرد:')} {q.answer}
                    </span>
                  </p>
                ) : (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={quickReplies[q.id] || ''}
                      onChange={(e) =>
                        setQuickReplies((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleQuickQueryReply(q.id);
                        }
                      }}
                      placeholder={t3(lang, 'Type your reply…', 'Antwort eingeben…', 'اكتب ردك…')}
                      className="min-h-[42px] flex-1 rounded-xl border border-slate-300 bg-slate-50/60 px-3.5 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={sendingQueryId === q.id || !(quickReplies[q.id] || '').trim()}
                      onClick={() => handleQuickQueryReply(q.id)}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 px-4 text-xs font-extrabold text-white transition cursor-pointer"
                    >
                      <Send className="size-3.5" />
                      <span>{t3(lang, 'Reply', 'Antworten', 'إرسال')}</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* RESPONSIVE SPLIT-PANE INBOX (Left Thread List / Right Active Conversation) */}
      {sortedItems.length === 0 ? visibleLiveCorrespondence.length === 0 && visibleLiveActionRequests.length === 0 && queries.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center space-y-2 shadow-2xs">
          <Inbox className="mx-auto size-8 text-slate-400" />
          <div className="text-sm font-bold text-slate-800">
            {t3(
              lang,
              'No messages in this view',
              'Keine Nachrichten in dieser Ansicht',
              'لا توجد رسائل في هذا العرض',
            )}
          </div>
          <p className="m-0 text-xs text-slate-500">
            {t3(
              lang,
              'Start a new conversation with FinTax or clear your search filter.',
              'Starten Sie eine neue Nachricht an FinTax oder setzen Sie den Filter zurück.',
              'ابدأ محادثة جديدة مع FinTax أو امسح عامل التصفية.',
            )}
          </p>
        </div>
      ) : null : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          {/* LEFT 5 COLUMNS: CONVERSATION LIST (Hidden on mobile when a thread is open) */}
          <div
            className={`${
              mobileThreadOpen ? 'hidden lg:block' : 'block'
            } lg:col-span-5 rounded-3xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-2xs overflow-hidden`}
          >
            {sortedItems.map((item) => {
              const typeMeta = PORTAL_ITEM_TYPES[item.type];
              const areaLabel = typeMeta
                ? t3(lang, typeMeta.en, typeMeta.de, typeMeta.ar)
                : item.type;
              const isSelected = activeItem?.id === item.id;
              const needsReply = item.status === 'Rückfrage';

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedItemId(item.id);
                    setMobileThreadOpen(true);
                  }}
                  className={`w-full p-4 text-start transition flex items-start justify-between gap-3 cursor-pointer ${
                    isSelected
                      ? 'bg-teal-50/60 lg:ring-2 lg:ring-inset lg:ring-teal-600/30'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                        {areaLabel}
                      </span>
                      {needsReply && (
                        <span className="inline-flex items-center rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-extrabold text-rose-800">
                          {t3(lang, 'Action needed', 'Rückfrage', 'مطلوب رد')}
                        </span>
                      )}
                    </div>

                    <div className="text-sm font-extrabold text-slate-900 truncate">
                      {item.title || areaLabel}
                    </div>

                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span>{item.received}</span>
                    </div>
                  </div>

                  <div className="shrink-0 flex flex-col items-end gap-2">
                    <StatusBadge status={item.status} lang={lang} />
                    <ChevronRight className="size-4 text-slate-400 lg:hidden" />
                  </div>
                </button>
              );
            })}
          </div>

          {/* RIGHT 7 COLUMNS: ACTIVE THREAD & REPLY WORKBENCH */}
          {activeItem && (
            <div
              className={`${
                mobileThreadOpen ? 'block' : 'hidden lg:block'
              } lg:col-span-7 lg:sticky lg:top-4 space-y-3`}
            >
              {/* Mobile Back-to-Inbox Bar */}
              <div className="flex lg:hidden items-center justify-between">
                <button
                  type="button"
                  onClick={() => setMobileThreadOpen(false)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-extrabold text-slate-800 shadow-2xs active:scale-95 transition"
                >
                  <ArrowLeft className="size-4 text-teal-600" />
                  <span>{t3(lang, 'Back to inbox', 'Zurück zum Postfach', 'العودة للرسائل')}</span>
                </button>
                <StatusBadge status={activeItem.status} lang={lang} />
              </div>

              <motion.section
                key={activeItem.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-6 shadow-2xs space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                  <div>
                    <span className="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                      {PORTAL_ITEM_TYPES[activeItem.type]
                        ? t3(
                            lang,
                            PORTAL_ITEM_TYPES[activeItem.type].en,
                            PORTAL_ITEM_TYPES[activeItem.type].de,
                            PORTAL_ITEM_TYPES[activeItem.type].ar,
                          )
                        : activeItem.type}
                    </span>
                    <h2 className="m-0 mt-1 text-base sm:text-lg font-extrabold text-slate-900">
                      {activeItem.title ||
                        t3(lang, 'Conversation thread', 'Vorgangsverlauf', 'تفاصيل المحادثة')}
                    </h2>
                  </div>
                  <div className="hidden lg:block">
                    <StatusBadge status={activeItem.status} lang={lang} />
                  </div>
                </div>

                <ItemThread
                  item={activeItem}
                  clientName={clientName}
                  lang={lang}
                  onUpdated={onRefresh}
                />
              </motion.section>
            </div>
          )}
        </div>
      )}
    </div>
  );
}