'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileText,
  LoaderCircle,
  MessageSquareText,
  Search,
  Send,
  X,
} from 'lucide-react';
import {
  driveFileContentUrl,
  getAccountingDriveFiles,
  type DriveFile,
} from '@/services/driveFiles';
import { subscribeLiveEvents } from '@/services/liveEvents';
import {
  createAdminCorrespondenceMessage,
  fetchAdminCorrespondenceWorkspace,
  updateAdminCorrespondenceRecord,
  type AdminCorrespondenceClient,
  type AdminCorrespondenceRecord,
  type AdminCorrespondenceStatus,
} from '@/services/correspondence';

export type CorrespondenceStatus = 'neu' | 'arbeit' | 'rueck' | 'done';

export interface CorrespondenceItem {
  id: string;
  clientFolder: string;
  clientName: string;
  type: 'letter';
  receivedAt: string;
  dueAt?: string;
  status: CorrespondenceStatus;
  assignee: string;
  title: string;
  requestType: 'Info only' | 'Please check' | 'Please reply' | 'Objection (Einspruch)' | 'Not specified';
  submittedData: { label: string; value: string }[];
  files: { id?: string; name: string }[];
  history: { at: string; note: string }[];
  replyText?: string;
  payableAmountEur?: string;
  data: Record<string, unknown>;
}

function textValue(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.map(textValue) : [];
}

function mapStatus(status: string): CorrespondenceStatus {
  if (status === 'in_review') return 'arbeit';
  if (status === 'needs_information') return 'rueck';
  if (status === 'done' || status === 'approved') return 'done';
  return 'neu';
}

function mapRequestType(action: string): CorrespondenceItem['requestType'] {
  if (!action) return 'Not specified';
  if (action === 'information') return 'Info only';
  if (action === 'check') return 'Please check';
  if (action === 'reply') return 'Please reply';
  if (action === 'objection') return 'Objection (Einspruch)';
  return 'Not specified';
}

function mapRecord(record: AdminCorrespondenceRecord): CorrespondenceItem {
  const data = record.data || {};
  const fileIds = stringList(data.file_ids);
  const fileNames = stringList(data.file_names);
  const files = fileIds.map((id, index) => ({
    id,
    name: fileNames[index] || `Attachment ${index + 1}`,
  }));
  const requestType = mapRequestType(textValue(data.requested_action));
  const submittedData: CorrespondenceItem['submittedData'] = [];
  const add = (label: string, value: unknown) => {
    const text = textValue(value);
    if (text) submittedData.push({ label, value: text });
  };
  add('Sender', data.sender);
  add('Reference', data.reference);
  add('Letter date', data.letter_date);
  add('Received by client', data.received_date);
  add('Client request', requestType);
  add('Client note', data.notes || data.note);
  add('Amount on letter', data.amount);
  add('Payment due date', data.due_date);
  add('Deadline', data.deadline);

  const history: CorrespondenceItem['history'] = Array.isArray(data.history)
    ? data.history.flatMap((entry) => {
        if (!entry || typeof entry !== 'object') return [];
        const event = entry as Record<string, unknown>;
        const note = textValue(event.note);
        return note ? [{ at: textValue(event.at) || record.updated_at, note }] : [];
      })
    : [];
  if (history.length === 0) {
    history.push({ at: record.created_at, note: 'Received from client portal' });
  }
  if (Array.isArray(data.client_replies)) {
    data.client_replies.forEach((entry) => {
      if (!entry || typeof entry !== 'object') return;
      const reply = entry as Record<string, unknown>;
      const note = textValue(reply.text);
      if (note) history.push({ at: textValue(reply.created_at) || record.updated_at, note: `Client reply: ${note}` });
    });
  }

  const subject = textValue(data.subject) || fileNames[0] || 'Client correspondence';
  const dueAt = textValue(data.deadline);
  return {
    id: record.id,
    clientFolder: record.client_folder,
    clientName: record.company_name || record.client_folder,
    type: 'letter',
    receivedAt: record.created_at,
    dueAt: dueAt || undefined,
    status: mapStatus(record.status),
    assignee: textValue(data.assignee),
    title: subject,
    requestType,
    submittedData,
    files,
    history,
    replyText: textValue(data.fintax_reply || data.staff_reply) || undefined,
    payableAmountEur: textValue(data.payable_amount_eur) || undefined,
    data,
  };
}

function hoursUntil(iso?: string): number {
  if (!iso) return Number.POSITIVE_INFINITY;
  const timestamp = new Date(iso).getTime();
  return Number.isFinite(timestamp)
    ? Math.round((timestamp - Date.now()) / 3_600_000)
    : Number.POSITIVE_INFINITY;
}

function urgencyScore(item: CorrespondenceItem): number {
  if (item.status === 'done') return 9;
  const h = hoursUntil(item.dueAt);
  if (h <= 24) return 1;
  if (h <= 72) return 2;
  return 3;
}

function formatStamp(iso?: string): string {
  if (!iso || !Number.isFinite(new Date(iso).getTime())) return 'Not provided';
  const d = new Date(iso);
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function clientAppPreviewText(item: CorrespondenceItem): string {
  const status = {
    neu: 'Submitted — awaiting review.',
    arbeit: 'In progress.',
    rueck: 'Waiting for the client to answer a FinTax question.',
    done: 'Completed.',
  }[item.status];
  const reply = item.replyText ? ` Reply: ${item.replyText}` : '';
  const amount = item.payableAmountEur ? ` Payable amount: €${item.payableAmountEur}.` : '';
  return `${status}${reply}${amount}`;
}

export default function AdminCorrespondencePage({
  actorName,
  onOpenClientPage,
}: {
  actorName?: string;
  onOpenClientPage?: (clientFolder: string) => void;
}) {
  const [items, setItems] = useState<CorrespondenceItem[]>([]);
  const [clients, setClients] = useState<AdminCorrespondenceClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [creatingMessage, setCreatingMessage] = useState(false);
  const [selectedClientFolder, setSelectedClientFolder] = useState('');
  const [driveRefreshKey, setDriveRefreshKey] = useState(0);
  const [clientFiles, setClientFiles] = useState<DriveFile[]>([]);
  const [clientFilesLoading, setClientFilesLoading] = useState(false);
  const [clientFilesError, setClientFilesError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'open' | CorrespondenceStatus | 'all'>('open');
  const [selectedId, setSelectedId] = useState('');
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [collapsedClients, setCollapsedClients] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<string | null>(null);

  // Process Form State
  const [replyInput, setReplyInput] = useState('');
  const [payInput, setPayInput] = useState('');
  const [askMode, setAskMode] = useState(false);
  const [askInput, setAskInput] = useState('');
  const [newMessageSubject, setNewMessageSubject] = useState('');
  const [newMessageText, setNewMessageText] = useState('');
  const [newMessageError, setNewMessageError] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<{ name: string; url?: string; clientFolder: string } | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const refreshRecords = useCallback(async (): Promise<boolean> => {
    try {
      const workspace = await fetchAdminCorrespondenceWorkspace();
      const liveItems = workspace.records
        .filter((record) => record.status !== 'draft' && ['correspondence', 'letter'].includes(record.record_type))
        .map(mapRecord);
      setClients(workspace.clients);
      setItems(liveItems);
      setSelectedId((current) => current && liveItems.some((item) => item.id === current)
        ? current
        : liveItems[0]?.id || '');
      setSelectedClientFolder((current) => workspace.clients.some((client) => client.client_folder === current)
        ? current
        : '');
      setLoadError('');
      return true;
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load correspondence.');
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedClientFolder) {
      setClientFiles([]);
      setClientFilesError('');
      setClientFilesLoading(false);
      return;
    }
    let active = true;
    setClientFilesLoading(true);
    setClientFilesError('');
    getAccountingDriveFiles(selectedClientFolder, 'Correspondence', { allowLocalFallback: false })
      .then((files) => {
        if (active) setClientFiles(files.filter((file) => !file.is_deleted && !file.is_csv));
      })
      .catch((error) => {
        if (active) {
          setClientFilesError(error instanceof Error ? error.message : 'Could not load client correspondence files.');
        }
      })
      .finally(() => {
        if (active) setClientFilesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedClientFolder, driveRefreshKey]);

  useEffect(() => {
    void refreshRecords();
    const unsubscribe = subscribeLiveEvents((event) => {
      if (event.type === 'client_area_updated' && (!event.area || event.area === 'post')) {
        void refreshRecords();
      }
      if (event.type === 'files_updated' && event.client_folder === selectedClientFolder) {
        setDriveRefreshKey((current) => current + 1);
      }
    });
    const poll = window.setInterval(() => void refreshRecords(), 30_000);
    return () => {
      unsubscribe();
      window.clearInterval(poll);
    };
  }, [refreshRecords, selectedClientFolder]);

  // KPI Counters
  const kpis = useMemo(() => {
    const open = items.filter((i) => i.status !== 'done');
    const inProgress = open.filter((i) => i.status === 'arbeit').length;
    const waitingClient = open.filter((i) => i.status === 'rueck').length;
    const done = items.filter((i) => i.status === 'done').length;
    return { openTotal: open.length, inProgress, waitingClient, done };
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
          item.clientFolder.toLowerCase().includes(q) ||
          item.clientName.toLowerCase().includes(q) ||
          item.title.toLowerCase().includes(q) ||
          item.submittedData.some((row) => row.value.toLowerCase().includes(q))
        );
      })
      .sort(
        (a, b) =>
          urgencyScore(a) - urgencyScore(b) ||
          (a.dueAt ? new Date(a.dueAt).getTime() : Number.POSITIVE_INFINITY) -
            (b.dueAt ? new Date(b.dueAt).getTime() : Number.POSITIVE_INFINITY),
      );
  }, [items, search, statusFilter]);

  // Group items by client when a client has >1 letter
  const groupedByClient = useMemo(() => {
    const order = Array.from(new Set(filteredItems.map((i) => i.clientFolder)));
    return order.map((clientFolder) => {
      const clientItems = filteredItems
        .filter((i) => i.clientFolder === clientFolder)
        .sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime());
      const mostUrgent = [...clientItems].sort((a, b) => urgencyScore(a) - urgencyScore(b))[0];
      return {
        clientFolder,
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
    setSelectedClientFolder('');
    setSelectedId(item.id);
    setReplyInput(item.replyText || '');
    setPayInput(item.payableAmountEur || '');
    setAskMode(false);
    setAskInput('');
    setValidationError(null);
    setMobileDetailOpen(true);
  };

  const matchingClients = useMemo(() => {
    const query = search.trim().toLowerCase();
    return clients
      .filter((client) => !query || [
        client.company_name,
        client.client_folder,
        client.username,
        client.email,
      ].some((value) => value.toLowerCase().includes(query)))
      .sort((left, right) => left.company_name.localeCompare(right.company_name));
  }, [clients, search]);

  const selectedClient = clients.find((client) => client.client_folder === selectedClientFolder) || null;
  const selectedClientItems = selectedClient
    ? items.filter((item) => item.clientFolder === selectedClient.client_folder)
    : [];

  const renderDeadlineBadge = (item: CorrespondenceItem) => {
    if (item.status === 'done') return null;
    if (!item.dueAt || !Number.isFinite(new Date(item.dueAt).getTime())) {
      return (
        <span className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
          No deadline
        </span>
      );
    }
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

  const saveUpdate = async (
    status: AdminCorrespondenceStatus,
    updates: Record<string, unknown>,
    successMessage: string,
  ): Promise<boolean> => {
    if (!activeItem) return false;
    setSaving(true);
    setLoadError('');
    try {
      await updateAdminCorrespondenceRecord(activeItem.id, status, updates);
      const refreshed = await refreshRecords();
      notify(refreshed
        ? successMessage
        : 'Changes were saved, but the latest records could not be reloaded. Use Refresh to try again.');
      return true;
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not update correspondence.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const historyWith = (note: string) => [
    ...(Array.isArray(activeItem?.data.history) ? activeItem.data.history : []),
    { at: new Date().toISOString(), note },
  ];

  const handleAssigneeChange = (newAssignee: string) => {
    if (!activeItem) return;
    const history = historyWith(newAssignee ? `Assigned to ${newAssignee}` : 'Assignment cleared');
    void saveUpdate(
      activeItem.status === 'neu' ? 'submitted' : activeItem.status === 'arbeit' ? 'in_review' :
        activeItem.status === 'rueck' ? 'needs_information' : 'done',
      { data: { assignee: newAssignee, history } },
      'Assignment saved.',
    );
  };

  const handleStartWorking = () => {
    if (!activeItem) return;
    void saveUpdate('in_review', { data: { history: historyWith('Started working') } }, 'Status updated to In progress.');
  };

  const handleDone = () => {
    if (!activeItem) return;
    if (!replyInput.trim()) {
      setValidationError('Reply to the client is required before marking this letter Done.');
      return;
    }
    setValidationError(null);
    const amount = payInput.trim();
    if (amount && (!Number.isFinite(Number(amount)) || Number(amount) < 0)) {
      setValidationError('Enter a valid non-negative amount using a decimal point.');
      return;
    }
    const note = `Completed — reply sent to client${amount ? `; payable amount ${amount} EUR` : ''}`;
    void saveUpdate('done', {
      fintax_reply: replyInput.trim(),
      data: {
        history: historyWith(note),
        ...(amount ? { payable_amount_eur: amount } : {}),
      },
    }, 'Completed. The client can see the reply and updated status.');
  };

  const handleSendQuery = async () => {
    if (!activeItem) return;
    if (!askInput.trim()) {
      setValidationError('Please enter your question for the client.');
      return;
    }
    setValidationError(null);
    const saved = await saveUpdate('needs_information', {
      query_text: askInput.trim(),
      data: { history: historyWith(`Question sent to client: ${askInput.trim()}`) },
    }, 'Question sent to the client portal.');
    if (saved) {
      setAskMode(false);
      setAskInput('');
    }
  };

  const handleStartConversation = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedClient || !newMessageSubject.trim() || !newMessageText.trim()) return;

    setCreatingMessage(true);
    setNewMessageError('');
    try {
      const created = await createAdminCorrespondenceMessage(
        selectedClient.client_folder,
        newMessageSubject.trim(),
        newMessageText.trim(),
        actorName?.trim() || 'FinTax',
      );
      setNewMessageSubject('');
      setNewMessageText('');
      const refreshed = await refreshRecords();
      if (refreshed) {
        setSelectedClientFolder('');
        setSelectedId(created.id);
        setMobileDetailOpen(true);
        notify('Message sent. The conversation is now open in Correspondence.');
      } else {
        notify('Message sent, but the inbox could not refresh. Use Refresh to view the conversation.');
      }
    } catch (error) {
      setNewMessageError(error instanceof Error ? error.message : 'Could not send message to the client.');
    } finally {
      setCreatingMessage(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
        <div>
          <h1 className="m-0 text-sm font-bold text-slate-900">Client correspondence</h1>
          <p className="m-0 mt-1 text-xs text-slate-600">Live submissions from client accounts</p>
        </div>
        <button
          type="button"
          onClick={() => void refreshRecords()}
          disabled={loading || saving}
          className="min-h-9 rounded-lg border border-emerald-300 bg-white px-3 text-xs font-bold text-emerald-900 disabled:opacity-50"
        >
          Refresh
        </button>
      </div>

      {loadError && (
        <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {loadError}
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 left-5 sm:left-auto sm:w-96 z-50 flex items-center gap-2.5 rounded-2xl bg-[#13332B] px-4 py-3 text-xs font-bold text-white shadow-xl"
        >
          <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* Live record counts and status filters */}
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
                placeholder="Search client name or folder"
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
              {loading ? 'Loading client submissions…' : items.length === 0
                ? 'No correspondence has been submitted by clients yet.'
                : 'No letters match this filter.'}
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
                            {item.clientName} · {item.clientFolder}
                          </div>
                        )}
                        <div className="text-xs sm:text-sm font-bold text-slate-900 leading-snug mt-0.5">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1">
                          Received {formatStamp(item.receivedAt)} · {item.assignee || 'Unassigned'}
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

                const isOpen = !collapsedClients[group.clientFolder];
                return (
                  <div key={group.clientFolder}>
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedClients((prev) => ({
                          ...prev,
                          [group.clientFolder]: !prev[group.clientFolder],
                        }))
                      }
                      className="w-full flex items-center justify-between gap-2 bg-slate-100/80 px-3.5 py-2.5 text-left text-xs font-bold text-slate-900"
                    >
                      <span>
                        {group.clientName} · {group.clientFolder} ({group.items.length} letters)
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

          <section className="border-t border-slate-100 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="m-0 text-xs font-bold text-slate-800">Client directory</h3>
              <span className="text-[10px] text-slate-500">{matchingClients.length} of {clients.length}</span>
            </div>
            {matchingClients.length === 0 ? (
              <p className="m-0 py-3 text-center text-[11px] text-slate-500">
                {loading ? 'Loading registered clients…' : 'No registered clients match this search.'}
              </p>
            ) : (
              <div className="max-h-56 space-y-1 overflow-y-auto">
                {matchingClients.map((client) => {
                  const submissionCount = items.filter((item) => item.clientFolder === client.client_folder).length;
                  const selected = selectedClientFolder === client.client_folder;
                  return (
                    <button
                      key={client.id}
                      type="button"
                      disabled={creatingMessage}
                      onClick={() => {
                        setSelectedClientFolder(client.client_folder);
                        setNewMessageSubject('');
                        setNewMessageText('');
                        setNewMessageError('');
                        setMobileDetailOpen(true);
                      }}
                      aria-current={selected ? 'true' : undefined}
                      className={`w-full rounded-lg border px-3 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${selected ? 'border-emerald-200 bg-emerald-50' : 'border-transparent hover:border-slate-200 hover:bg-slate-50'}`}
                    >
                      <span className="block truncate text-xs font-semibold text-slate-800">{client.company_name}</span>
                      <span className="mt-0.5 flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-500">
                        <span>{client.client_folder}</span>
                        <span>{submissionCount ? `${submissionCount} submission${submissionCount === 1 ? '' : 's'}` : 'No submission yet'}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </aside>

        {/* RIGHT 7 COLUMNS: LETTER DETAIL & PROCESSING CHECKLIST */}
        <section
          className={`${
            mobileDetailOpen ? 'block' : 'hidden lg:block'
          } lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-5`}
        >
          {selectedClient ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <p className="m-0 text-[11px] font-bold uppercase tracking-wide text-slate-500">Registered client account</p>
                  <h2 className="m-0 mt-1 text-lg font-bold text-slate-900">{selectedClient.company_name}</h2>
                  <p className="m-0 mt-1 text-xs text-slate-500">{selectedClient.client_folder}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenClientPage?.(selectedClient.client_folder)}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800"
                  >
                    {selectedClient.company_name} · Client workspace <ExternalLink className="size-3" />
                  </button>
                  {selectedClient.is_active
                    ? <span className="inline-flex min-h-9 items-center rounded-full bg-emerald-50 px-3 text-[10px] font-bold text-emerald-800">Active account</span>
                    : <span className="inline-flex min-h-9 items-center rounded-full bg-slate-100 px-3 text-[10px] font-bold text-slate-600">Inactive account</span>}
                </div>
              </div>
              <p className="m-0 text-xs text-slate-600">
                {selectedClientItems.length
                  ? `${selectedClientItems.length} saved correspondence submission${selectedClientItems.length === 1 ? '' : 's'} for this client.`
                  : 'No correspondence submission is saved yet. Files uploaded to the client’s Correspondence folder are listed below.'}
              </p>
              <form
                onSubmit={handleStartConversation}
                className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5"
              >
                <div className="flex items-start gap-2">
                  <MessageSquareText className="mt-0.5 size-4 shrink-0 text-emerald-700" />
                  <div>
                    <h3 className="m-0 text-xs font-bold text-slate-900">Start a conversation</h3>
                    <p className="m-0 mt-1 text-[11px] leading-relaxed text-slate-600">
                      Send a message directly to this client. They can reply from their Correspondence area.
                    </p>
                  </div>
                </div>
                <label className="block text-xs font-semibold text-slate-700">
                  Subject
                  <input
                    value={newMessageSubject}
                    onChange={(event) => setNewMessageSubject(event.target.value)}
                    maxLength={160}
                    required
                    disabled={creatingMessage}
                    placeholder="What is this conversation about?"
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-700"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Message
                  <textarea
                    value={newMessageText}
                    onChange={(event) => setNewMessageText(event.target.value)}
                    maxLength={4000}
                    rows={4}
                    required
                    disabled={creatingMessage}
                    placeholder="Write your message to the client…"
                    className="mt-1 min-h-24 w-full resize-y rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900 outline-none focus:border-emerald-700"
                  />
                </label>
                {newMessageError && (
                  <p role="alert" className="m-0 rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                    {newMessageError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={creatingMessage || !newMessageSubject.trim() || !newMessageText.trim()}
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-xs font-bold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {creatingMessage ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-3.5" />}
                  {creatingMessage ? 'Sending…' : 'Send message'}
                </button>
              </form>
              {clientFilesError && <p role="alert" className="m-0 rounded-lg bg-rose-50 p-3 text-xs text-rose-800">{clientFilesError}</p>}
              <section className="overflow-hidden rounded-xl border border-slate-200">
                <div className="border-b border-slate-100 px-3 py-2">
                  <h3 className="m-0 text-xs font-bold text-slate-800">Files in the client’s Correspondence folder</h3>
                </div>
                {clientFilesLoading ? (
                  <p className="m-0 px-3 py-5 text-center text-xs text-slate-500">Loading client uploads…</p>
                ) : clientFiles.length ? (
                  <div className="divide-y divide-slate-100">
                    {clientFiles.map((file) => (
                      <a
                        key={file.id}
                        href={driveFileContentUrl(file.id, false)}
                        target="_blank"
                        rel="noreferrer"
                        className="flex min-h-12 items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-slate-50"
                      >
                        <span className="flex min-w-0 items-center gap-2 font-semibold text-slate-800">
                          <FileText className="size-4 shrink-0 text-emerald-700" />
                          <span className="truncate">{file.filename}</span>
                        </span>
                        <span className="shrink-0 text-[10px] text-slate-500">{formatStamp(file.uploaded_at)}</span>
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="m-0 px-3 py-5 text-center text-xs text-slate-500">
                    No files are currently stored in this client folder.
                  </p>
                )}
              </section>
              {selectedClientItems.length > 0 && (
                <section className="space-y-2">
                  <h3 className="m-0 text-xs font-bold text-slate-800">Submissions</h3>
                  {selectedClientItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectItem(item)}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-left hover:bg-slate-50"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-semibold text-slate-800">{item.title}</span>
                        <span className="mt-0.5 block text-[10px] text-slate-500">{formatStamp(item.receivedAt)}</span>
                      </span>
                      {renderStatusBadge(item.status)}
                    </button>
                  ))}
                </section>
              )}
            </div>
          ) : !activeItem ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Select a client account or correspondence submission on the left.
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
                    onClick={() => onOpenClientPage?.(activeItem.clientFolder)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#1E7A4F] hover:underline cursor-pointer"
                  >
                    <span>
                      {activeItem.clientName} · {activeItem.clientFolder}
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
                      disabled={saving}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-900"
                    >
                      <option value="">Unassigned</option>
                      {Array.from(new Set([actorName || '', ...items.map((item) => item.assignee)].filter(Boolean))).map((m) => (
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
                  Client-submitted details
                </h3>
                {activeItem.submittedData.length ? (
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
                ) : (
                  <p className="m-0 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
                    The client did not provide additional details.
                  </p>
                )}
              </div>

              {textValue(activeItem.data.query_text) && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
                  <strong>FinTax question to the client:</strong>{' '}
                  {textValue(activeItem.data.query_text)}
                </div>
              )}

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
                            clientFolder: activeItem.clientFolder,
                          })
                        }
                        disabled={!f.id}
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
                        disabled={saving}
                        placeholder="Write the response that will appear in the client's Correspondence page."
                        className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#13332B] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-800 mb-1.5">
                        Amount for the client to pay (optional)
                      </label>
                      <input
                        type="number"
                        value={payInput}
                        onChange={(e) => setPayInput(e.target.value)}
                        disabled={saving}
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#13332B] focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      {activeItem.status === 'neu' && (
                        <button
                          type="button"
                          onClick={handleStartWorking}
                          disabled={saving}
                          className="min-h-[40px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 text-xs font-bold text-slate-800 cursor-pointer"
                        >
                          Start working
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleDone}
                        disabled={saving}
                        className="min-h-[40px] rounded-xl bg-[#1E7A4F] hover:bg-[#17633f] px-4 text-xs font-extrabold text-white shadow-xs cursor-pointer"
                      >
                        Done
                      </button>
                      {!askMode && (
                        <button
                          type="button"
                          onClick={() => setAskMode(true)}
                          disabled={saving}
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
                          disabled={saving}
                          placeholder="Your question to the client..."
                          className="w-full rounded-xl border border-amber-300 bg-white p-2.5 text-xs text-slate-900"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={handleSendQuery}
                            disabled={saving}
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

                {/* Preview of the persisted client-facing state */}
                <div className="rounded-xl border border-violet-200 bg-violet-50/80 px-3.5 py-2.5 text-xs text-violet-950">
                  <strong>Client portal:</strong> {clientAppPreviewText(activeItem)}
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
                      <span className="text-slate-400 mr-2">{formatStamp(h.at)}</span>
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
                <p className="m-0 text-[11px] text-slate-500">Client folder: {previewUrl.clientFolder}</p>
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
                  A file link is not available for this attachment.
                </p>
                <p className="m-0 text-[11px] text-slate-500">
                  Ask the client to upload the file again if it is needed.
                </p>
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