'use client';

import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  FileText,
  Info,
  Mail,
  MessageSquare,
  Phone,
  Plus,
  Receipt,
  Send,
  Users,
  Wallet,
} from 'lucide-react';
import { Button, Panel } from '@/components/ui/primitives';
import {
  PORTAL_SYNC_EVENT,
  readPortalItems,
  readSyncedInvoices,
  saveSyncedInvoices,
  transitionPortalItemStatus,
  type PortalItem,
  type SyncedInvoiceRecord,
} from '../../shared/portalSync';
import { PORTAL_ITEM_TYPES } from '../../client/domain/itemTypes';
import { getClientStatusMessage } from '../../client/domain/clientMessages';
import type { ItemWorkflowStatus } from '../../client/domain/clientStatus';
import type { StaffInvoiceStatus } from '../../client/domain/invoiceStatus';

export const ADMIN_SCREEN_DESCRIPTIONS: Record<string, { title: string; summary: string; details?: string[] }> = {
  overview: {
    title: 'FinTax Office Overview',
    summary:
      'Central command center combining live client onboarding completeness, open to-dos & deadlines, client app submissions, Money Tracking reconciliation, and PaddleOCR extraction.',
  },
  clients: {
    title: 'Client overview (Mandantenübersicht)',
    summary:
      'Main list of all active clients. It is the former “Mandanten Onboarding Tracker” integrated into the web app. Shows at a glance how complete each client’s master data is, whether items from the app are waiting, and whether to-dos or invoices are overdue.',
  },
  'company-details': {
    title: 'Company details from the client app',
    summary:
      'Review company master-data submissions, attachments, deadlines, assigned staff, client-facing status, and the processing history in one dedicated workspace.',
  },
  client: {
    title: 'Client page (Mandant & Company details)',
    summary:
      'Everything about one client on one page: master-data completeness, documents with links to Google Drive, internal tasks, and entry points to app items, to-dos, Drive, invoices and CRM.',
  },
  tasks: {
    title: 'To-dos & deadlines (all clients)',
    summary:
      'All open recurring to-dos of all active clients with their deadlines, so staff see deadlines without opening each client. Filterable by Overdue, Next 14 days, and All open, with By client and By deadline views.',
  },
  uploads: {
    title: 'Client uploads (Intake & Drive)',
    summary:
      'Live feed of all documents uploaded from the Client App or Office Portal, synced with Google Drive and queued for PaddleOCR and Money Tracking.',
  },
  review: {
    title: 'Review queue',
    summary:
      'Documents awaiting staff verification, classification, or client follow-up before final bookkeeping approval.',
  },
  bookkeeping: {
    title: 'Bookkeeping from the client app',
    summary:
      'Review client bookkeeping submissions, bank statements, receipts, and cash records.',
  },
  correspondence: {
    title: 'Correspondence from the client app',
    summary:
      'Letters from authorities (tax office, health insurers, pension insurance, employment agency, BG, city, customs, IHK) submitted by clients, with client request type (info only / check / reply / objection).',
  },
  contracts: {
    title: 'Contracts from the client app',
    summary:
      'Review client-submitted contracts, deadlines, accounting details, and follow-up history.',
  },
  payroll: {
    title: 'Payroll (Lohnbuchhaltung)',
    summary:
      'Same structure as the payroll area of the client app: Immediate notifications (Sofortmeldung), New employees, Timesheets, Sick/Change/Exit events, and monthly Payslip distribution.',
  },
  banking: {
    title: 'Money Tracking (Bank & Cash Reconciliation)',
    summary:
      'Track every client’s money in and out, match bank/cash statement lines with receipts, detect missing receipts or IBAN/balance mismatches, and export Excel/PDF reports.',
  },
  exports: {
    title: 'PaddleOCR Records',
    summary:
      'Structured OCR text and table extractions (.txt / .xlsx) from uploaded statements, invoices, and receipts.',
  },
  admin: {
    title: 'Administration (Settings, Invoices, CRM & App Items)',
    summary:
      'Values and operational modules that control the office web app and the client app: Global settings & dunning rules, FinTax Invoices synced to the client app, CRM quick entry & timeline, and App items review.',
  },
  invoices: {
    title: 'Invoices (admin)',
    summary:
      'All invoices FinTax issues to its clients. Invoices, payments and dunning stages are synced directly to the client app (“Invoices from FinTax”).',
  },
  crm: {
    title: 'CRM – quick entry & client timeline',
    summary:
      'All communication with the client in one place: contacts (with WhatsApp consent), follow-ups, and a timeline of calls, emails, WhatsApp messages and notes. App items and invoices are added automatically.',
  },
};

export function AdminScreenDescriptionBanner({ screenKey }: { screenKey: string }) {
  const [expanded, setExpanded] = useState(false);
  const info = ADMIN_SCREEN_DESCRIPTIONS[screenKey];
  if (!info) return null;

  return (
    <div className="rounded-xl border border-slate-200/90 bg-slate-50/90 px-3.5 py-2.5 text-xs text-slate-700">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2 min-w-0">
          <Info className="mt-0.5 size-3.5 shrink-0 text-[#0B7F99]" />
          <div className="min-w-0">
            <span className="font-bold text-slate-900">{info.title}</span>
            <span className="text-slate-500"> — </span>
            <span className={expanded ? '' : 'line-clamp-1 sm:line-clamp-none'}>{info.summary}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="shrink-0 text-[11px] font-semibold text-[#0B7F99] hover:underline sm:hidden"
        >
          {expanded ? 'Hide' : 'Details'}
        </button>
      </div>
    </div>
  );
}

interface InvoiceRecord {
  id: string;
  kd: number;
  clientName: string;
  period: string;
  date: string;
  due: string;
  amount: number;
  status: 'draft' | 'open' | 'over' | 'dunning' | 'paid' | 'credited' | 'cancelled' | 'offset';
  stage?: string;
}

const INITIAL_INVOICES: InvoiceRecord[] = [
  { id: 'FT-2026-1142', kd: 750, clientName: 'Muster GmbH', period: 'Nov 2026', date: '2026-11-18', due: '2026-12-02', amount: 745.0, status: 'open' },
  { id: 'FT-2026-1089', kd: 750, clientName: 'Muster GmbH', period: 'Oct 2026', date: '2026-10-15', due: '2026-10-29', amount: 690.0, status: 'over' },
  { id: 'FT-2026-0912', kd: 751, clientName: 'Fintax', period: 'Q3 2026', date: '2026-09-10', due: '2026-09-24', amount: 420.0, status: 'dunning', stage: 'Dunning 1' },
  { id: 'FT-2026-0840', kd: 750, clientName: 'Muster GmbH', period: 'Aug 2026', date: '2026-08-14', due: '2026-08-28', amount: 710.0, status: 'paid' },
];

export function AdminInvoicesPanel({ filterKd }: { filterKd?: number }) {
  const [invoices, setInvoices] = useState<SyncedInvoiceRecord[]>(() => readSyncedInvoices());
  const [tab, setTab] = useState<'all' | StaffInvoiceStatus>('all');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const refresh = () => setInvoices(readSyncedInvoices());
    window.addEventListener(PORTAL_SYNC_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(PORTAL_SYNC_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const visible = invoices.filter((inv) => {
    if (filterKd && inv.kd !== filterKd) return false;
    if (tab !== 'all' && inv.status !== tab) return false;
    return true;
  });

  return (
    <div className="space-y-3">
      <AdminScreenDescriptionBanner screenKey="invoices" />
      {notice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800">
          {notice}
        </div>
      )}
      <Panel className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'open', 'over', 'dunning', 'collection', 'paid', 'draft'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold capitalize ${
                  tab === t ? 'bg-[#13332B] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {t === 'over' ? 'Overdue' : t}
              </button>
            ))}
          </div>
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              const nextId = `R-2026-${135 + invoices.length}`;
              const created: SyncedInvoiceRecord = {
                id: nextId,
                kd: filterKd || 750,
                clientKey: '07_002_haris',
                clientName: filterKd ? `Client #${filterKd}` : 'Muster Gastro GmbH',
                period: 'Dec 2026',
                date: new Date().toISOString().slice(0, 10),
                due: '2026-12-20',
                amount: 745.0,
                status: 'open',
                paymentReference: `KD ${filterKd || 750} · ${nextId}`,
              };
              setInvoices(saveSyncedInvoices([created, ...invoices]));
              setNotice(`Created invoice ${nextId} and synced live to Client Portal.`);
            }}
          >
            <Plus className="size-3.5 mr-1" /> New invoice
          </Button>
        </div>

        <div className="divide-y divide-slate-100">
          {visible.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No invoices in this filter.</p>
          ) : (
            visible.map((inv) => (
              <div key={inv.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                <div>
                  <div className="font-bold text-slate-900">
                    {inv.id} · {inv.clientName} <span className="font-normal text-slate-500">({inv.period})</span>
                  </div>
                  <div className="text-slate-500">Issued {inv.date} · Due {inv.due}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900">€{inv.amount.toFixed(2)}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      inv.status === 'paid'
                        ? 'bg-emerald-100 text-emerald-800'
                        : inv.status === 'dunning' || inv.status === 'collection'
                          ? 'bg-red-100 text-red-800'
                          : inv.status === 'over'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {inv.stage || inv.status}
                  </span>
                  {inv.status !== 'paid' && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = invoices.map((x) => (x.id === inv.id ? { ...x, status: 'paid' as const, stage: undefined } : x));
                        setInvoices(saveSyncedInvoices(next));
                        setNotice(`Marked ${inv.id} as paid (synced to Client Portal).`);
                      }}
                      className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 font-bold text-emerald-800 hover:bg-emerald-100"
                    >
                      Mark as paid
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </Panel>
    </div>
  );
}

interface CrmEvent {
  id: string;
  kd: number;
  kind: 'call' | 'mail' | 'wa' | 'note' | 'fu';
  author: string;
  at: string;
  text: string;
}

const INITIAL_CRM: CrmEvent[] = [
  { id: 'c1', kd: 750, kind: 'call', author: 'M. Niazi', at: 'Today 10:15', text: 'Confirmed Q4 VAT prepayment and missing REWE receipt.' },
  { id: 'c2', kd: 750, kind: 'wa', author: 'Mustafa', at: 'Yesterday 16:40', text: 'Client sent photo of commercial register extract via app.' },
  { id: 'c3', kd: 751, kind: 'mail', author: 'Team Dubai', at: '2026-12-03', text: 'Sent monthly Money Tracking reconciliation summary.' },
];

export function AdminCrmPanel({ clientKd, clientName }: { clientKd?: number; clientName?: string }) {
  const [events, setEvents] = useState<CrmEvent[]>(INITIAL_CRM);
  const [kind, setKind] = useState<CrmEvent['kind']>('call');
  const [note, setNote] = useState('');

  const filtered = clientKd ? events.filter((e) => e.kd === clientKd) : events;

  const addEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setEvents((prev) => [
      {
        id: `c${Date.now()}`,
        kd: clientKd || 750,
        kind,
        author: 'M. Niazi',
        at: 'Just now',
        text: note.trim(),
      },
      ...prev,
    ]);
    setNote('');
  };

  return (
    <div className="space-y-3">
      <AdminScreenDescriptionBanner screenKey="crm" />
      <Panel className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            CRM Timeline {clientName ? `— ${clientName}` : '(All Clients)'}
          </h3>
          <span className="text-xs text-slate-500">{filtered.length} entries</span>
        </div>

        <form onSubmit={addEntry} className="flex flex-wrap gap-2">
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as CrmEvent['kind'])}
            className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold"
          >
            <option value="call">📞 Call</option>
            <option value="mail">✉️ Email</option>
            <option value="wa">💬 WhatsApp</option>
            <option value="note">📝 Note</option>
            <option value="fu">⏰ Follow-up</option>
          </select>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Log call, email, WhatsApp message, or follow-up…"
            className="h-9 flex-1 min-w-[200px] rounded-xl border border-slate-200 px-3 text-xs"
          />
          <Button type="submit" size="sm" variant="primary">Add</Button>
        </form>

        <div className="divide-y divide-slate-100">
          {filtered.map((ev) => (
            <div key={ev.id} className="flex items-start justify-between gap-3 py-2.5 text-xs">
              <div>
                <span className="font-bold uppercase text-[10px] rounded bg-slate-100 px-1.5 py-0.5 text-slate-700 mr-2">
                  {ev.kind}
                </span>
                <span className="font-semibold text-slate-900">{ev.text}</span>
                <div className="text-slate-500 mt-0.5">Client #{ev.kd} · {ev.author}</div>
              </div>
              <span className="text-slate-400 shrink-0">{ev.at}</span>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

interface AppItemRecord {
  id: string;
  area: 'a_stamm' | 'a_vert' | 'a_post' | 'a_fibu' | 'a_lohn';
  areaLabel: string;
  clientName: string;
  title: string;
  status: 'New' | 'In progress' | 'Done';
  querySent?: string;
}

const INITIAL_APP_ITEMS: AppItemRecord[] = [
  { id: 'ai1', area: 'a_stamm', areaLabel: 'Company details', clientName: 'Muster GmbH', title: 'ID back side blurry — re-upload requested', status: 'In progress', querySent: 'Please retake photo of back of ID.' },
  { id: 'ai2', area: 'a_vert', areaLabel: 'Contracts', clientName: 'Muster GmbH', title: 'Kitchen equipment leasing — handover protocol', status: 'New' },
  { id: 'ai3', area: 'a_post', areaLabel: 'Correspondence', clientName: 'Muster GmbH', title: 'Finanzamt Mitte — USt Q3 query (Due 8 Dec)', status: 'In progress' },
  { id: 'ai4', area: 'a_fibu', areaLabel: 'Bookkeeping', clientName: 'Fintax', title: 'Receipt K-0017 missing (REWE €48.20)', status: 'New' },
  { id: 'ai5', area: 'a_lohn', areaLabel: 'Payroll', clientName: 'Muster GmbH', title: 'Sofortmeldung Lukas Weber — full data missing', status: 'New' },
];

export function AdminAppItemsPanel({
  onOpenArea,
  actorName = 'FinTax Team',
  actorRole = 'admin',
}: {
  onOpenArea?: (area: 'a_stamm' | 'a_vert' | 'a_post' | 'a_fibu' | 'a_lohn') => void;
  actorName?: string;
  actorRole?: 'admin' | 'staff';
}) {
  const [items, setItems] = useState<PortalItem[]>(() => readPortalItems());
  const [statusFilter, setStatusFilter] = useState<'all' | ItemWorkflowStatus>('all');
  const [queryText, setQueryText] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const refresh = () => setItems(readPortalItems());
    window.addEventListener(PORTAL_SYNC_EVENT, refresh);
    window.addEventListener('storage', refresh);
    const id = window.setInterval(refresh, 15000);
    return () => {
      window.removeEventListener(PORTAL_SYNC_EVENT, refresh);
      window.removeEventListener('storage', refresh);
      window.clearInterval(id);
    };
  }, []);

  const openAreaForSync = (syncArea: PortalItem['area']): 'a_stamm' | 'a_vert' | 'a_post' | 'a_fibu' | 'a_lohn' => {
    if (syncArea === 'stamm') return 'a_stamm';
    if (syncArea === 'vert') return 'a_vert';
    if (syncArea === 'post') return 'a_post';
    if (syncArea === 'lohn') return 'a_lohn';
    return 'a_fibu';
  };

  const statusPillClass = (status: ItemWorkflowStatus) => {
    if (status === 'Erledigt') return 'bg-emerald-100 text-emerald-800';
    if (status === 'Rückfrage') return 'bg-amber-100 text-amber-800';
    if (status === 'In Bearbeitung') return 'bg-violet-100 text-violet-800';
    return 'bg-sky-100 text-sky-800';
  };

  const filtered = items.filter((item) => statusFilter === 'all' || item.status === statusFilter);

  return (
    <div className="space-y-3">
      {notice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-900">
          {notice}
        </div>
      )}
      <Panel className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Live Client Portal Items (Synced across Client, Staff & Admin)
            </h3>
            <p className="text-[11px] text-slate-500">
              {items.filter((i) => i.status !== 'Erledigt').length} open · Status changes and questions update the client portal live
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {(['all', 'Neu', 'In Bearbeitung', 'Rückfrage', 'Erledigt'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                  statusFilter === st ? 'bg-[#0E7A5A] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st === 'all' ? `All (${items.length})` : st}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {filtered.map((item) => {
            const typeMeta = PORTAL_ITEM_TYPES[item.type];
            const clientSentence = getClientStatusMessage(item.type, item.status, 'en', item.clientMessage);
            return (
              <div key={item.id} className="py-3.5 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-[#0A6B4D] mr-2">
                      {typeMeta?.en || item.area}
                    </span>
                    <span className="font-bold text-slate-900">{item.companyName} (KD {item.kd}):</span>{' '}
                    <span className="text-slate-700 font-semibold">{item.title}</span>
                    <span className="ml-2 text-[11px] text-slate-400">
                      {item.received} · {item.files?.length || 0} file(s)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusPillClass(item.status)}`}>
                      {item.status}
                    </span>
                    {item.status === 'Neu' && (
                      <button
                        type="button"
                        onClick={() => {
                          setItems(
                            transitionPortalItemStatus({
                              itemId: item.id,
                              nextStatus: 'In Bearbeitung',
                              actorName,
                              actorRole,
                            }),
                          );
                          setNotice(`Marked "${item.title}" as In Bearbeitung.`);
                        }}
                        className="rounded-lg border border-violet-200 bg-violet-50 px-2 py-1 font-semibold text-violet-800 hover:bg-violet-100"
                      >
                        Start check
                      </button>
                    )}
                    {item.status !== 'Erledigt' && (
                      <button
                        type="button"
                        onClick={() => {
                          setItems(
                            transitionPortalItemStatus({
                              itemId: item.id,
                              nextStatus: 'Erledigt',
                              actorName,
                              actorRole,
                            }),
                          );
                          setNotice(`Marked "${item.title}" as Erledigt (Client Portal updated).`);
                        }}
                        className="rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        Done
                      </button>
                    )}
                    {onOpenArea && (
                      <button
                        type="button"
                        onClick={() => onOpenArea(openAreaForSync(item.area))}
                        className="rounded-lg text-[#0B7F99] font-bold hover:underline px-1"
                      >
                        Open →
                      </button>
                    )}
                  </div>
                </div>

                {/* Violet specification box showing exact sentence rendered to Client */}
                <div className="rounded-lg border border-violet-200 bg-violet-50/70 px-3 py-1.5 text-[11px] text-violet-900">
                  <strong className="font-bold">Client sees:</strong> {clientSentence}
                </div>

                {/* Recent messages / client replies */}
                {(item.thread?.length ?? 0) > 0 && (
                  <div className="space-y-1 pl-3 border-l-2 border-slate-200">
                    {item.thread.slice(-3).map((msg) => (
                      <div key={msg.id} className="text-[11px] text-slate-700">
                        <span className="font-bold">{msg.authorName}:</span> {msg.text}
                        {msg.files && msg.files.length > 0 && (
                          <span className="ml-1.5 text-[#0E7A5A] font-semibold">
                            [{msg.files.map((f) => f.name).join(', ')}]
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={queryText[item.id] || ''}
                    onChange={(e) => setQueryText((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    placeholder="Ask client (flips item to Rückfrage & surfaces in Client Messages + Hero)…"
                    className="h-8 flex-1 rounded-lg border border-slate-200 px-2.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const txt = (queryText[item.id] || '').trim();
                      if (!txt) return;
                      setItems(
                        transitionPortalItemStatus({
                          itemId: item.id,
                          nextStatus: 'Rückfrage',
                          actorName,
                          actorRole,
                          messageToClient: txt,
                        }),
                      );
                      setQueryText((prev) => ({ ...prev, [item.id]: '' }));
                      setNotice(`Sent Rückfrage to ${item.companyName} in Client Portal.`);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#B42318] px-3 py-1 font-bold text-white hover:bg-[#911B12]"
                  >
                    <Send className="size-3" /> Ask client
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}
