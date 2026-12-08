'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  Mail,
  MessageSquareWarning,
  Play,
  Search,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  driveFileContentUrl,
  getAccountingDriveFiles,
  type DriveFile,
} from '@/services/driveFiles';
import { ensureLiveEventsConnected } from '@/services/liveEvents';
import type { DemoDocument } from '../../../../shared/demoWorkflow';
import {
  markSubmissionReviewed,
  PORTAL_SYNC_EVENT,
  pushAdminQuery,
  readClientSubmissions,
  type ClientPortalSubmission,
} from '../../../../shared/portalSync';
import useAdminClientAccounts from '../../clients/useAdminClientAccounts';

export type CorrespondenceStatus = 'neu' | 'arbeit' | 'rueck' | 'done';

export interface CorrespondenceItem {
  id: string;
  kd: number;
  clientFolder: string;
  clientName: string;
  type: 'letter';
  receivedAt: string; // ISO
  dueAt: string; // ISO
  status: CorrespondenceStatus;
  assignee: string;
  title: string;
  requestType: 'Info only' | 'Please check' | 'Please reply' | 'Objection (Einspruch)';
  submittedData: { label: string; value: string }[];
  files: { id?: string; name: string; drivePath: string }[];
  history: { at: string; note: string }[];
  replyText?: string;
  payableAmountEur?: string;
  submissionId?: string;
}

const TEAM_MEMBERS = ['M. Niazi', 'Mustafa', 'Team Dubai'];

const QUICK_REPLY_TEMPLATES = [
  {
    label: 'Objection filed',
    text: 'We have reviewed the notice and filed a formal objection (Einspruch) with the authority on your behalf. No payment is required until the revised assessment arrives.',
  },
  {
    label: 'Pay amount by due date',
    text: 'We have checked the notice and confirmed the calculation is correct. Please transfer the stated amount using the reference number before the deadline.',
  },
  {
    label: 'AOK / Insurer clarified',
    text: 'We have reconciled the contribution statement with your payroll records and submitted the clarification directly to the health insurer.',
  },
  {
    label: 'Info only — filed',
    text: 'Thank you for forwarding this letter. We have archived it in your FinTax file; no further action is needed from your side.',
  },
];

const SEED_LETTERS: CorrespondenceItem[] = [
  {
    id: 'post-3',
    kd: 750,
    clientFolder: '07_002_haris',
    clientName: 'Muster Gastro GmbH',
    type: 'letter',
    receivedAt: '2026-12-07T20:07:00Z',
    dueAt: '2026-12-15T02:07:00Z',
    status: 'neu',
    assignee: 'Mustafa',
    title: 'AOK: query about October contribution statement',
    requestType: 'Please reply',
    submittedData: [
      { label: 'Sender', value: 'AOK Hessen' },
      { label: 'Reference', value: 'BN-2026-10-4471' },
      { label: 'Client request', value: 'Please reply' },
      { label: 'Received by client', value: '07/12/2026' },
    ],
    files: [
      {
        name: 'aok_rueckfrage.jpg',
        drivePath: 'clientauth/07_002_haris/Correspondence/aok_rueckfrage.jpg',
      },
    ],
    history: [{ at: '07/12, 20:07', note: 'Received via client app' }],
  },
  {
    id: 'post-4',
    kd: 752,
    clientFolder: '07_005_weber',
    clientName: 'Bau & Fassade Weber GmbH',
    type: 'letter',
    receivedAt: '2026-12-08T20:07:00Z',
    dueAt: '2027-01-05T16:07:00Z',
    status: 'neu',
    assignee: 'Mustafa',
    title: 'Tax office: late surcharge VAT €48.00',
    requestType: 'Please check',
    submittedData: [
      { label: 'Sender', value: 'Finanzamt Hanau' },
      { label: 'Reference', value: '035 228 99887' },
      { label: 'Client request', value: 'Please check' },
      { label: 'Received by client', value: '08/12/2026' },
    ],
    files: [
      {
        name: 'saeumnis.jpg',
        drivePath: 'clientauth/07_005_weber/Correspondence/saeumnis.jpg',
      },
    ],
    history: [{ at: '08/12, 20:07', note: 'Received via client app' }],
  },
];

function hoursUntil(iso: string): number {
  return Math.round((new Date(iso).getTime() - Date.now()) / 3_600_000);
}

function urgencyScore(item: CorrespondenceItem): number {
  if (item.status === 'done') return 9;
  const h = hoursUntil(item.dueAt);
  if (h <= 24) return 1;
  if (h <= 72) return 2;
  return 3;
}

function formatStamp(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AdminCorrespondencePage({
  documents = [],
  onOpenClientPage,
}: {
  documents?: DemoDocument[];
  onOpenClientPage?: (kd: number) => void;
}) {
  const { clientAccounts } = useAdminClientAccounts();

  const [items, setItems] = useState<CorrespondenceItem[]>(SEED_LETTERS);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'open' | CorrespondenceStatus | 'all'>('open');
  const [selectedId, setSelectedId] = useState<string>(SEED_LETTERS[0].id);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [collapsedClients, setCollapsedClients] = useState<Record<number, boolean>>({});
  const [toast, setToast] = useState<string | null>(null);

  // Process Form State
  const [replyInput, setReplyInput] = useState('');
  const [payInput, setPayInput] = useState('');
  const [askMode, setAskMode] = useState(false);
  const [askInput, setAskInput] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<{ name: string; url?: string; path: string } | null>(
    null,
  );

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  // Merge live client portal correspondence submissions & uploaded correspondence documents
  useEffect(() => {
    const syncLiveItems = () => {
      const subs = readClientSubmissions().filter((s) => s.area === 'post');
      const corrDocs = documents.filter(
        (d) =>
          d.area === 'correspondence' ||
          ['correspondence', 'other_correspondence'].includes(d.category),
      );

      setItems((prev) => {
        const existingIds = new Set(prev.map((i) => i.id));
        const additions: CorrespondenceItem[] = [];

        subs.forEach((sub, idx) => {
          const id = `sub-${sub.id}`;
          if (existingIds.has(id)) return;
          const matchedClient = clientAccounts.find(
            (c) =>
              (c.client_folder || c.clientFolder || '').toLowerCase() ===
              sub.clientKey.toLowerCase(),
          );
          additions.push({
            id,
            kd: 760 + idx,
            clientFolder: sub.clientKey,
            clientName: sub.companyName || matchedClient?.company || sub.clientKey,
            type: 'letter',
            receivedAt: sub.createdAt,
            dueAt: new Date(new Date(sub.createdAt).getTime() + 5 * 86400_000).toISOString(),
            status: sub.status === 'reviewed' ? 'done' : 'neu',
            assignee: 'Mustafa',
            title: sub.title,
            requestType: 'Please reply',
            submittedData: [
              { label: 'Client message', value: sub.detail },
              { label: 'Submitted via', value: 'Client Web / Mobile Portal' },
            ],
            files: (sub.files || []).map((f) => ({
              id: f.id,
              name: f.name,
              drivePath: `clientauth/${sub.clientKey}/Correspondence/${f.name}`,
            })),
            history: [{ at: formatStamp(sub.createdAt), note: 'Submitted from client portal' }],
            submissionId: sub.id,
          });
        });

        corrDocs.forEach((doc, idx) => {
          const id = `doc-${doc.id}`;
          if (existingIds.has(id)) return;
          additions.push({
            id,
            kd: 770 + idx,
            clientFolder: doc.clientId || '07_002_haris',
            clientName: (doc as any).company || doc.clientId || 'Client',
            type: 'letter',
            receivedAt: doc.createdAt || new Date().toISOString(),
            dueAt: new Date(Date.now() + 4 * 86400_000).toISOString(),
            status: doc.status === 'approved' ? 'done' : 'neu',
            assignee: 'M. Niazi',
            title: doc.name,
            requestType: 'Please check',
            submittedData: [
              { label: 'Document type', value: doc.documentType || 'Authority letter' },
              { label: 'Note', value: doc.note || 'Uploaded by client' },
            ],
            files: [
              {
                id: doc.id,
                name: doc.name,
                drivePath: `clientauth/${doc.clientId || 'vault'}/Correspondence/${doc.name}`,
              },
            ],
            history: [
              {
                at: formatStamp(doc.createdAt || new Date().toISOString()),
                note: 'Uploaded via client portal',
              },
            ],
          });
        });

        return additions.length > 0 ? [...additions, ...prev] : prev;
      });
    };

    ensureLiveEventsConnected();
    syncLiveItems();
    window.addEventListener(PORTAL_SYNC_EVENT, syncLiveItems);
    window.addEventListener('storage', syncLiveItems);
    return () => {
      window.removeEventListener(PORTAL_SYNC_EVENT, syncLiveItems);
      window.removeEventListener('storage', syncLiveItems);
    };
  }, [documents, clientAccounts]);

  // KPI Counters
  const kpis = useMemo(() => {
    const open = items.filter((i) => i.status !== 'done');
    const urgent = open.filter((i) => hoursUntil(i.dueAt) <= 72).length;
    const inProgress = open.filter((i) => i.status === 'arbeit').length;
    const waitingClient = open.filter((i) => i.status === 'rueck').length;
    const done = items.filter((i) => i.status === 'done').length;
    return { openTotal: open.length, urgent, inProgress, waitingClient, done };
  }, [items]);

  // Filter & Sort by urgency then deadline
  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((item) => {
        if (statusFilter === 'open' && item.status === 'done') return false;
        if (statusFilter !== 'open' && statusFilter !== 'all' && item.status !== statusFilter) {
          return false;
        }
        if (!q) return true;
        return (
          String(item.kd).startsWith(q) ||
          item.clientName.toLowerCase().includes(q) ||
          item.title.toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          urgencyScore(a) - urgencyScore(b) ||
          new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime(),
      );
  }, [items, search, statusFilter]);

  // Group items by client when a client has >1 letter
  const groupedByClient = useMemo(() => {
    const order = Array.from(new Set(filteredItems.map((i) => i.kd)));
    return order.map((kd) => {
      const clientItems = filteredItems
        .filter((i) => i.kd === kd)
        .sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime());
      const mostUrgent = [...clientItems].sort((a, b) => urgencyScore(a) - urgencyScore(b))[0];
      return {
        kd,
        clientName: clientItems[0].clientName,
        items: clientItems,
        mostUrgent,
      };
    });
  }, [filteredItems]);

  const activeItem = useMemo(
    () => items.find((i) => i.id === selectedId) || filteredItems[0] || null,
    [items, selectedId, filteredItems],
  );

  const selectItem = (item: CorrespondenceItem) => {
    setSelectedId(item.id);
    setReplyInput(item.replyText || '');
    setPayInput(item.payableAmountEur || '');
    setAskMode(false);
    setAskInput('');
    setValidationError(null);
    setMobileDetailOpen(true);
  };

  const renderDeadlineBadge = (item: CorrespondenceItem) => {
    if (item.status === 'done') return null;
    const h = hoursUntil(item.dueAt);
    if (h < 0) {
      return (
        <span className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
          {-h} h overdue
        </span>
      );
    }
    if (h <= 24) {
      return (
        <span className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
          {h} h left
        </span>
      );
    }
    if (h <= 72) {
      return (
        <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
          {h} h left
        </span>
      );
    }
    return (
      <span className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
        {Math.round(h / 24)} days left
      </span>
    );
  };

  const renderStatusBadge = (status: CorrespondenceStatus) => {
    const map: Record<CorrespondenceStatus, { label: string; cls: string }> = {
      neu: { label: 'New', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
      arbeit: { label: 'In progress', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
      rueck: { label: 'Query', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
      done: { label: 'Done', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    };
    return (
      <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${map[status].cls}`}>
        {map[status].label}
      </span>
    );
  };

  const clientAppPreviewText = (item: CorrespondenceItem): string => {
    const base =
      item.status === 'done'
        ? `Letter “Done” with your reply${item.payableAmountEur ? ` (Amount to pay: €${item.payableAmountEur})` : ''}.`
        : item.status === 'arbeit'
          ? 'Letter “In progress”.'
          : 'Letter “New”.';
    return item.status === 'rueck' ? `Query from FinTax (push). ${base}` : base;
  };

  const handleAssigneeChange = (newAssignee: string) => {
    if (!activeItem) return;
    const nowLabel = formatStamp(new Date().toISOString());
    setItems((prev) =>
      prev.map((it) =>
        it.id === activeItem.id
          ? {
              ...it,
              assignee: newAssignee,
              history: [...it.history, { at: nowLabel, note: `Assigned to ${newAssignee}` }],
            }
          : it,
      ),
    );
  };

  const handleStartWorking = () => {
    if (!activeItem) return;
    const nowLabel = formatStamp(new Date().toISOString());
    setItems((prev) =>
      prev.map((it) =>
        it.id === activeItem.id
          ? {
              ...it,
              status: 'arbeit',
              history: [...it.history, { at: nowLabel, note: 'Started working' }],
            }
          : it,
      ),
    );
    notify('Status updated to In progress.');
  };

  const handleDone = () => {
    if (!activeItem) return;
    if (!replyInput.trim()) {
      setValidationError('Reply to the client is required before marking this letter Done.');
      return;
    }
    setValidationError(null);
    const nowLabel = formatStamp(new Date().toISOString());
    setItems((prev) =>
      prev.map((it) =>
        it.id === activeItem.id
          ? {
              ...it,
              status: 'done',
              replyText: replyInput.trim(),
              payableAmountEur: payInput.trim() || undefined,
              history: [
                ...it.history,
                {
                  at: nowLabel,
                  note: `Done — reply sent to client app${payInput.trim() ? ` (€${payInput.trim()} payable)` : ''}`,
                },
              ],
            }
          : it,
      ),
    );
    if (activeItem.submissionId) {
      markSubmissionReviewed(activeItem.submissionId);
    }
    notify('Done. The client sees your reply and updated status in the app.');
  };

  const handleSendQuery = () => {
    if (!activeItem) return;
    if (!askInput.trim()) {
      setValidationError('Please enter your question for the client.');
      return;
    }
    setValidationError(null);
    const nowLabel = formatStamp(new Date().toISOString());
    pushAdminQuery({
      clientKey: activeItem.clientFolder,
      area: 'post',
      refLabel: activeItem.title,
      from: activeItem.assignee || 'FinTax',
      text: askInput.trim(),
    });
    setItems((prev) =>
      prev.map((it) =>
        it.id === activeItem.id
          ? {
              ...it,
              status: 'rueck',
              history: [...it.history, { at: nowLabel, note: `Query sent to client: ${askInput.trim()}` }],
            }
          : it,
      ),
    );
    setAskMode(false);
    setAskInput('');
    notify('Query pushed directly to the client portal.');
  };

  return (
    <div className="space-y-4">
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 left-5 sm:left-auto sm:w-96 z-50 flex items-center gap-2.5 rounded-2xl bg-[#13332B] px-4 py-3 text-xs font-bold text-white shadow-xl"
        >
          <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* TOP KPI & FILTER STRIP (Matches Light Kanzlei Admin Workspace) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter('open')}
          className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
            statusFilter === 'open'
              ? 'border-[#13332B] bg-white ring-2 ring-[#13332B]/15'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Open Letters
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
            {kpis.openTotal}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('arbeit')}
          className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
            statusFilter === 'arbeit'
              ? 'border-indigo-600 bg-indigo-50/40 ring-2 ring-indigo-600/15'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
            In Progress
          </div>
          <div className="mt-1 text-2xl font-extrabold text-indigo-950 tabular-nums">
            {kpis.inProgress}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('rueck')}
          className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
            statusFilter === 'rueck'
              ? 'border-amber-500 bg-amber-50/40 ring-2 ring-amber-500/15'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
            Client Query
          </div>
          <div className="mt-1 text-2xl font-extrabold text-amber-950 tabular-nums">
            {kpis.waitingClient}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('done')}
          className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
            statusFilter === 'done'
              ? 'border-emerald-600 bg-emerald-50/40 ring-2 ring-emerald-600/15'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            Completed
          </div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-950 tabular-nums">
            {kpis.done}
          </div>
        </button>
      </div>

      {/* SPLIT-PANE WORKSPACE */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
        {/* LEFT 5 COLUMNS: SEARCH, STATUS FILTER & GROUPED LETTER LIST */}
        <aside
          className={`${
            mobileDetailOpen ? 'hidden lg:block' : 'block'
          } lg:col-span-5 rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden`}
        >
          <div className="flex flex-wrap gap-2 border-b border-slate-100 bg-slate-50/70 p-3">
            <label className="relative flex-1 min-w-[160px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search client: name or no."
                className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#13332B] focus:outline-none"
              />
            </label>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              aria-label="Status filter"
              className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 focus:border-[#13332B] focus:outline-none"
            >
              <option value="open">Open ({kpis.openTotal})</option>
              <option value="neu">New</option>
              <option value="arbeit">In progress</option>
              <option value="rueck">Query</option>
              <option value="done">Done ({kpis.done})</option>
              <option value="all">All ({items.length})</option>
            </select>
          </div>

          {groupedByClient.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No letters match this filter.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {groupedByClient.map((group) => {
                const renderRow = (item: CorrespondenceItem, indented = false) => {
                  const urg = urgencyScore(item);
                  const barCls =
                    urg <= 1 ? 'bg-rose-600' : urg === 2 ? 'bg-amber-500' : 'bg-slate-300';
                  const isCurrent = activeItem?.id === item.id;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectItem(item)}
                      className={`w-full flex items-stretch gap-3 p-3.5 text-left transition cursor-pointer ${
                        indented ? 'pl-7' : ''
                      } ${isCurrent ? 'bg-emerald-50/70' : 'hover:bg-slate-50'}`}
                    >
                      <span className={`w-1 shrink-0 rounded-full ${barCls}`} />
                      <div className="min-w-0 flex-1">
                        {!indented && (
                          <div className="text-xs font-medium text-slate-500 truncate">
                            {item.clientName} · KdNr {item.kd}
                          </div>
                        )}
                        <div className="text-xs sm:text-sm font-bold text-slate-900 leading-snug mt-0.5">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1">
                          Received {formatStamp(item.receivedAt)} · {item.assignee}
                        </div>
                      </div>
                      <div className="shrink-0 flex flex-col items-end justify-between gap-1.5">
                        {renderDeadlineBadge(item)}
                        {renderStatusBadge(item.status)}
                      </div>
                    </button>
                  );
                };

                if (group.items.length === 1) {
                  return renderRow(group.items[0], false);
                }

                const isOpen = !collapsedClients[group.kd];
                return (
                  <div key={group.kd}>
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedClients((prev) => ({ ...prev, [group.kd]: !prev[group.kd] }))
                      }
                      className="w-full flex items-center justify-between gap-2 bg-slate-100/80 px-3.5 py-2.5 text-left text-xs font-bold text-slate-900"
                    >
                      <span>
                        {group.kd} · {group.clientName} ({group.items.length} letters)
                      </span>
                      <div className="flex items-center gap-2">
                        {renderDeadlineBadge(group.mostUrgent)}
                        <span>{isOpen ? '▾' : '▸'}</span>
                      </div>
                    </button>
                    {isOpen && (
                      <div className="divide-y divide-slate-100">
                        {group.items.map((it) => renderRow(it, true))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </aside>

        {/* RIGHT 7 COLUMNS: LETTER DETAIL & PROCESSING CHECKLIST */}
        <section
          className={`${
            mobileDetailOpen ? 'block' : 'hidden lg:block'
          } lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-5`}
        >
          {!activeItem ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Choose an item on the left to inspect and reply.
            </div>
          ) : (
            <>
              {/* Mobile Back Button */}
              <div className="lg:hidden">
                <button
                  type="button"
                  onClick={() => setMobileDetailOpen(false)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800"
                >
                  <ArrowLeft className="size-3.5" />
                  <span>Back to letters</span>
                </button>
              </div>

              {/* Header */}
              <div className="space-y-2 border-b border-slate-100 pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenClientPage?.(activeItem.kd)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#1E7A4F] hover:underline cursor-pointer"
                  >
                    <span>
                      {activeItem.clientName} · KdNr {activeItem.kd}
                    </span>
                    <ExternalLink className="size-3" />
                  </button>

                  <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">
                    Request: {activeItem.requestType}
                  </span>
                </div>

                <h2 className="m-0 text-lg sm:text-xl font-bold text-slate-900">
                  Letter: {activeItem.title}
                </h2>

                <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500">
                  <span>Received: {formatStamp(activeItem.receivedAt)}</span>
                  <span>·</span>
                  <span>Deadline: {formatStamp(activeItem.dueAt)}</span>
                  {renderDeadlineBadge(activeItem)}
                  {renderStatusBadge(activeItem.status)}

                  <label className="inline-flex items-center gap-1.5 ml-auto">
                    <span>Assignee:</span>
                    <select
                      value={activeItem.assignee}
                      onChange={(e) => handleAssigneeChange(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-900"
                    >
                      {TEAM_MEMBERS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              {/* Submitted Data */}
              <div className="space-y-2">
                <h3 className="m-0 text-xs font-bold uppercase tracking-wider text-slate-400">
                  Submitted data
                </h3>
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 divide-y divide-slate-200/70 px-4">
                  {activeItem.submittedData.map((row, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4 py-2.5 text-xs"
                    >
                      <span className="text-slate-500 font-medium">{row.label}</span>
                      <span className="font-bold text-slate-900 sm:text-right">{row.value}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Documents (Drive Links) */}
              {activeItem.files.length > 0 && (
                <div className="space-y-2">
                  <h3 className="m-0 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Documents
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {activeItem.files.map((f, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() =>
                          setPreviewUrl({
                            name: f.name,
                            url: f.id ? driveFileContentUrl(f.id, false) : undefined,
                            path: f.drivePath,
                          })
                        }
                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white hover:border-[#1E7A4F] hover:bg-emerald-50/40 px-3 py-2 text-xs font-semibold text-slate-800 shadow-2xs transition cursor-pointer"
                      >
                        <FileText className="size-3.5 text-[#1E7A4F]" />
                        <span>{f.name}</span>
                        <Eye className="size-3 text-slate-400" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Process Section */}
              <div className="space-y-3 border-t border-slate-100 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="m-0 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Process
                  </h3>
                  {activeItem.status !== 'done' && (
                    <div className="flex flex-wrap gap-1">
                      {QUICK_REPLY_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.label}
                          type="button"
                          onClick={() => setReplyInput(tpl.text)}
                          className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 px-2 py-1 text-[11px] font-semibold text-slate-700 transition cursor-pointer"
                        >
                          + {tpl.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {validationError && (
                  <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                    {validationError}
                  </div>
                )}

                {activeItem.status === 'done' ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-semibold text-emerald-900 space-y-1">
                    <div>Done – {clientAppPreviewText(activeItem)}</div>
                    {activeItem.replyText && (
                      <div className="font-normal text-slate-800">
                        Reply sent: “{activeItem.replyText}”
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-slate-800 mb-1.5">
                        Reply to the client <span className="text-rose-600">*</span>
                      </label>
                      <textarea
                        rows={4}
                        value={replyInput}
                        onChange={(e) => setReplyInput(e.target.value)}
                        placeholder="Write the office response or pick a quick template above..."
                        className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#13332B] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-800 mb-1.5">
                        Amount for the client to pay (optional)
                      </label>
                      <input
                        type="text"
                        value={payInput}
                        onChange={(e) => setPayInput(e.target.value)}
                        placeholder="0,00"
                        className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#13332B] focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      {activeItem.status === 'neu' && (
                        <button
                          type="button"
                          onClick={handleStartWorking}
                          className="min-h-[40px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 text-xs font-bold text-slate-800 cursor-pointer"
                        >
                          Start working
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleDone}
                        className="min-h-[40px] rounded-xl bg-[#1E7A4F] hover:bg-[#17633f] px-4 text-xs font-extrabold text-white shadow-xs cursor-pointer"
                      >
                        Done
                      </button>
                      {!askMode && (
                        <button
                          type="button"
                          onClick={() => setAskMode(true)}
                          className="min-h-[40px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 text-xs font-bold text-slate-800 cursor-pointer"
                        >
                          Ask client
                        </button>
                      )}
                    </div>

                    {askMode && (
                      <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 space-y-2.5">
                        <label className="block text-xs font-bold text-amber-950">
                          Ask client (sends push notification)
                        </label>
                        <textarea
                          rows={2}
                          value={askInput}
                          onChange={(e) => setAskInput(e.target.value)}
                          placeholder="Your question to the client..."
                          className="w-full rounded-xl border border-amber-300 bg-white p-2.5 text-xs text-slate-900"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={handleSendQuery}
                            className="min-h-[36px] rounded-xl bg-amber-600 hover:bg-amber-700 px-3.5 text-xs font-bold text-white"
                          >
                            Send query
                          </button>
                          <button
                            type="button"
                            onClick={() => setAskMode(false)}
                            className="min-h-[36px] rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* Consistent Client App Status Preview Box */}
                <div className="rounded-xl border border-violet-200 bg-violet-50/80 px-3.5 py-2.5 text-xs text-violet-950">
                  <strong>The client sees in the app:</strong> {clientAppPreviewText(activeItem)}
                </div>
              </div>

              {/* Audit History */}
              <div className="space-y-2 border-t border-slate-100 pt-4">
                <h3 className="m-0 text-xs font-bold uppercase tracking-wider text-slate-400">
                  History
                </h3>
                <div className="border-l-2 border-slate-200 ml-1.5 pl-4 space-y-2">
                  {activeItem.history.map((h, idx) => (
                    <div key={idx} className="relative text-xs">
                      <span className="absolute -left-[21px] top-1 size-2.5 rounded-full bg-[#1E7A4F]" />
                      <span className="text-slate-400 mr-2">{h.at}</span>
                      <span className="text-slate-800 font-medium">{h.note}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Document Preview Modal */}
      {previewUrl && (
        <div
          onClick={() => setPreviewUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="m-0 text-sm font-bold text-slate-900">{previewUrl.name}</h3>
                <p className="m-0 text-[11px] font-mono text-slate-400">{previewUrl.path}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="size-4" />
              </button>
            </div>

            {previewUrl.url ? (
              <iframe
                src={previewUrl.url}
                title={previewUrl.name}
                className="h-[60vh] w-full rounded-xl border border-slate-200"
              />
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center space-y-2">
                <FileText className="mx-auto size-10 text-slate-400" />
                <p className="m-0 text-xs font-bold text-slate-800">
                  Google Drive Archive File: {previewUrl.name}
                </p>
                <p className="m-0 text-[11px] font-mono text-slate-500">{previewUrl.path}</p>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}