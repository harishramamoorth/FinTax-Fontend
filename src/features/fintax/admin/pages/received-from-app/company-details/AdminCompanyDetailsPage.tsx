'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  Check,
  Clock3,
  FileText,
  RefreshCw,
  Search,
  Send,
  UserRound,
} from 'lucide-react';
import { Button, Panel } from '@/components/ui/primitives';
import { driveFileContentUrl } from '@/services/driveFiles';
import { getClientStatusMessage } from '../../../../client/domain/clientMessages';
import type { ItemWorkflowStatus } from '../../../../client/domain/clientStatus';
import { PORTAL_ITEM_TYPES } from '../../../../client/domain/itemTypes';
import {
  type PortalItem,
} from '../../../../shared/portalSync';
import { subscribeLiveEvents } from '@/services/liveEvents';
import {
  fetchAdminCompanyDetailsWorkspace,
  type AdminCompanyDirectoryClient,
  type AdminCompanyDetailsRecord,
  type AdminCompanyDetailsWorkspace,
  updateAdminCompanyDetailsRecord,
  type AdminCompanyDetailsStatus,
} from '@/services/companyDetails';

interface AdminCompanyDetailsPageProps {
  actorName: string;
  onOpenClient: (clientKey: string) => void;
}

type StatusFilter = 'open' | 'all' | ItemWorkflowStatus;

const STATUS_OPTIONS: ItemWorkflowStatus[] = ['Neu', 'In Bearbeitung', 'Rückfrage', 'Erledigt'];

function workflowStatus(status: string): ItemWorkflowStatus {
  if (status === 'in_review') return 'In Bearbeitung';
  if (status === 'needs_information' || status === 'rejected') return 'Rückfrage';
  if (status === 'approved' || status === 'done') return 'Erledigt';
  return 'Neu';
}

function backendStatus(status: ItemWorkflowStatus): AdminCompanyDetailsStatus {
  if (status === 'In Bearbeitung') return 'in_review';
  if (status === 'Rückfrage') return 'needs_information';
  if (status === 'Erledigt') return 'done';
  return 'submitted';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function asWorkflowStatus(value: unknown): ItemWorkflowStatus | undefined {
  return value === 'Neu' || value === 'In Bearbeitung' || value === 'Rückfrage' || value === 'Erledigt'
    ? value
    : undefined;
}

function mapCompanyRecord(record: AdminCompanyDetailsRecord): PortalItem {
  const rawData = record.data;
  const companyName = record.company_name || record.client_folder;
  const status = workflowStatus(record.status);
  const answers = isRecord(rawData.answers) ? rawData.answers : {};
  const displayData: PortalItem['data'] = {
    company_name: asString(rawData.company_name) || companyName,
    address: asString(rawData.address),
    industry: asString(rawData.industry),
    legal_form: asString(rawData.legal_form),
    situation: rawData.situation === 'switching_adviser'
      ? 'Switching adviser'
      : rawData.situation === 'existing_no_adviser'
        ? 'Existing company without adviser'
        : rawData.situation === 'new'
          ? 'New business'
          : '',
    has_employees: rawData.has_employees === true ? 'Yes' : rawData.has_employees === false ? 'No' : '',
    vat_id: asString(rawData.vat_id),
    poa_signed: rawData.poa_signed === true ? 'Signed' : 'Not signed',
    poa_signer_name: asString(rawData.poa_signer_name),
  };
  if (Array.isArray(rawData.contacts)) {
    displayData.contacts = rawData.contacts
      .filter(isRecord)
      .map((contact) => [
        asString(contact.name),
        asString(contact.role),
        [asString(contact.phone), asString(contact.email)].filter(Boolean).join(' · '),
      ].filter(Boolean).join(' — '))
      .filter(Boolean)
      .join('; ');
  }
  if (isRecord(rawData.adviser_handover)) {
    displayData.previous_adviser = [
      asString(rawData.adviser_handover.firmName),
      asString(rawData.adviser_handover.contact),
      rawData.adviser_handover.consent === true ? 'Consent given' : '',
    ].filter(Boolean).join(' · ');
  }
  if (Array.isArray(rawData.client_replies)) {
    displayData.client_replies = rawData.client_replies
      .filter(isRecord)
      .map((reply) => asString(reply.text))
      .filter(Boolean)
      .join(' · ');
  }
  for (const [key, value] of Object.entries(answers)) {
    if (isRecord(value) && typeof value.summary === 'string' && value.summary.trim()) {
      displayData[key] = value.summary;
    }
  }
  for (const [key, value] of Object.entries(displayData)) {
    if (value === '') delete displayData[key];
  }

  const files: PortalItem['files'] = [];
  const seenFileIds = new Set<string>();
  const addFile = (fileId: string, name: string) => {
    if (!fileId || seenFileIds.has(fileId)) return;
    seenFileIds.add(fileId);
    files.push({ id: fileId, name: name || 'Uploaded document', driveFileId: fileId });
  };
  for (const value of Object.values(answers)) {
    if (isRecord(value)) addFile(asString(value.fileId), asString(value.fileName));
  }
  if (Array.isArray(rawData.file_ids)) {
    for (const value of rawData.file_ids) {
      if (typeof value === 'string') addFile(value, '');
    }
  }
  if (Array.isArray(rawData.client_replies)) {
    for (const reply of rawData.client_replies.filter(isRecord)) {
      if (Array.isArray(reply.file_ids)) {
        for (const fileId of reply.file_ids) {
          if (typeof fileId === 'string') addFile(fileId, 'Client reply attachment');
        }
      }
    }
  }

  const storedHistory = Array.isArray(rawData.history) ? rawData.history : [];
  const history: PortalItem['history'] = storedHistory.filter(isRecord).map((entry) => ({
    at: asString(entry.at),
    actor: asString(entry.actor) || 'FinTax',
    fromStatus: asWorkflowStatus(entry.fromStatus),
    toStatus: asWorkflowStatus(entry.toStatus) || status,
    note: asString(entry.note) || undefined,
  }));
  if (!history.length) {
    history.push({
      at: record.created_at,
      actor: companyName,
      toStatus: status,
      note: record.status === 'draft' ? 'Draft saved' : 'Company details submitted',
    });
  }

  const clientNumber = /^\d+$/.test(record.client_folder) ? Number.parseInt(record.client_folder, 10) : 0;
  const queryText = asString(rawData.query_text);
  const hasClientReply = Array.isArray(rawData.client_replies) && rawData.client_replies.length > 0;
  return {
    id: record.id,
    type: 'stamm',
    area: 'stamm',
    kd: Number.isFinite(clientNumber) ? clientNumber : 0,
    clientKey: record.client_folder,
    companyName,
    received: record.created_at,
    status,
    assignee: asString(rawData.assignee),
    title: queryText && record.status === 'needs_information'
      ? queryText
      : hasClientReply
        ? 'Client replied — company details'
        : record.status === 'draft'
          ? 'Company details draft'
          : 'Company details submitted',
    data: displayData,
    files,
    history,
    thread: [],
    clientMessage: record.status === 'needs_information' ? queryText || undefined : undefined,
    staffChecklist: isRecord(rawData.staff_checklist)
      ? Object.fromEntries(Object.entries(rawData.staff_checklist).filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean'))
      : {},
  };
}

function deadlineInfo(due?: string) {
  if (!due) return { rank: 4, label: 'No deadline', color: 'bg-slate-100 text-slate-600' };
  const parsed = new Date(/^\d{4}-\d{2}-\d{2}$/.test(due) ? `${due}T23:59:59` : due);
  if (Number.isNaN(parsed.getTime())) return { rank: 4, label: 'No deadline', color: 'bg-slate-100 text-slate-600' };
  const hours = Math.ceil((parsed.getTime() - Date.now()) / 3_600_000);
  if (hours < 0) return { rank: 0, label: `${Math.abs(hours)} h overdue`, color: 'bg-rose-100 text-rose-800' };
  if (hours <= 24) return { rank: 1, label: `${hours} h left`, color: 'bg-rose-100 text-rose-800' };
  if (hours <= 72) return { rank: 2, label: `${hours} h left`, color: 'bg-amber-100 text-amber-900' };
  const days = Math.ceil(hours / 24);
  return { rank: 3, label: `${days} days left`, color: 'bg-slate-100 text-slate-600' };
}

function formatReceived(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function labelForDataKey(key: string) {
  return key.replace(/([A-Z])/g, ' $1').replace(/[_-]+/g, ' ').replace(/^./, (letter) => letter.toUpperCase());
}

function isSwitchingAdviser(item: PortalItem) {
  return Object.entries(item.data).some(([key, value]) =>
    /situation|adviser|advisor/i.test(key) && /switch|wechsel/i.test(String(value ?? '')),
  );
}

function processChecks(item: PortalItem) {
  const checks = [
    { id: 'submitted-data', label: 'Submitted company details reviewed' },
    { id: 'master-data', label: 'Required master-data fields completed' },
  ];
  if (item.files.length) checks.push({ id: 'documents', label: 'Documents opened and reviewed' });
  if (isSwitchingAdviser(item)) checks.push({ id: 'previous-adviser', label: 'Previous adviser details and consent checked' });
  return checks;
}

function urgencyBar(item: PortalItem) {
  const rank = deadlineInfo(item.due).rank;
  if (rank <= 1) return 'border-rose-500';
  if (rank === 2) return 'border-amber-500';
  return 'border-slate-300';
}

function statusStyle(status: ItemWorkflowStatus) {
  switch (status) {
    case 'Neu': return 'bg-blue-50 text-blue-700';
    case 'In Bearbeitung': return 'bg-violet-50 text-violet-700';
    case 'Rückfrage': return 'bg-amber-50 text-amber-800';
    case 'Erledigt': return 'bg-emerald-50 text-emerald-700';
  }
}

export default function AdminCompanyDetailsPage({ actorName, onOpenClient }: AdminCompanyDetailsPageProps) {
  const [records, setRecords] = useState<AdminCompanyDetailsWorkspace['records']>([]);
  const [clients, setClients] = useState<AdminCompanyDirectoryClient[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [selectedClientFolder, setSelectedClientFolder] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('open');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [queryText, setQueryText] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [collapsedClients, setCollapsedClients] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updating, setUpdating] = useState(false);

  const items = useMemo(() => records.map(mapCompanyRecord), [records]);
  const assigneeOptions = useMemo(
    () => [...new Set([actorName, ...items.map((item) => item.assignee).filter((value): value is string => Boolean(value))])],
    [actorName, items],
  );
  const selectedRecord = records.find((record) => record.id === selectedId) ?? null;
  const selectedClient = clients.find((client) => client.client_folder === selectedClientFolder) ?? null;
  const selectedClientRecords = selectedClient
    ? records
      .filter((record) => record.client_folder === selectedClient.client_folder)
      .sort((left, right) => right.updated_at.localeCompare(left.updated_at))
    : [];
  const selectedClientLatestRecord = selectedClientRecords[0] ?? null;
  const matchingClients = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return clients.filter((client) => !normalized || [
      client.company_name,
      client.client_folder,
      client.username,
      client.email,
      client.country,
    ].some((value) => value.toLowerCase().includes(normalized)));
  }, [clients, query]);

  useEffect(() => {
    setQueryText('');
  }, [selectedId]);

  const refreshItems = useCallback(async (background = false) => {
    if (background) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const workspace = await fetchAdminCompanyDetailsWorkspace();
      const companyRecords = workspace.records.filter((record) => record.record_type === 'company_details');
      setRecords(companyRecords);
      setSelectedId((current) => companyRecords.some((record) => record.id === current)
        ? current
        : companyRecords[0]?.id ?? '');
      setClients(workspace.clients);
      setSelectedClientFolder((current) => (
        workspace.clients.some((client) => client.client_folder === current)
          ? current
          : ''
      ));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load live company details and clients.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refreshItems();
    const unsubscribe = subscribeLiveEvents((event) => {
      if (event.type === 'client_area_updated' && (!event.area || event.area === 'stamm')) {
        void refreshItems(true);
      }
    });
    const interval = window.setInterval(() => void refreshItems(true), 30_000);
    return () => {
      unsubscribe();
      window.clearInterval(interval);
    };
  }, [refreshItems]);

  const filteredItems = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return items
      .filter((item) => {
        if (statusFilter === 'open' && item.status === 'Erledigt') return false;
        if (statusFilter !== 'open' && statusFilter !== 'all' && item.status !== statusFilter) return false;
        if (assigneeFilter !== 'all' && item.assignee !== assigneeFilter) return false;
        if (!normalized) return true;
        const clientNameMatches = item.companyName.toLowerCase().includes(normalized);
        const clientNumberMatches = String(item.kd).startsWith(normalized);
        return clientNameMatches || clientNumberMatches;
      })
      .sort((left, right) => {
        const urgency = deadlineInfo(left.due).rank - deadlineInfo(right.due).rank;
        if (urgency !== 0) return urgency;
        const deadline = (left.due || '9999-12-31').localeCompare(right.due || '9999-12-31');
        if (deadline !== 0) return deadline;
        return right.received.localeCompare(left.received);
      });
  }, [items, query, statusFilter, assigneeFilter]);

  const clientGroups = useMemo(() => {
    const groups = new Map<string, PortalItem[]>();
    filteredItems.forEach((item) => {
      const key = item.clientKey || String(item.kd);
      groups.set(key, [...(groups.get(key) ?? []), item]);
    });
    return [...groups.entries()]
      .map(([key, groupItems]) => ({
        key,
        items: groupItems.sort((left, right) => right.received.localeCompare(left.received)),
        mostUrgent: Math.min(...groupItems.map((item) => deadlineInfo(item.due).rank)),
      }))
      .sort((left, right) => left.mostUrgent - right.mostUrgent);
  }, [filteredItems]);

  const selectedItem = items.find((item) => item.id === selectedId) ?? null;
  const checks = selectedItem ? processChecks(selectedItem) : [];
  const allChecksComplete = Boolean(selectedItem && checks.every((check) => selectedItem.staffChecklist?.[check.id]));

  const persistWorkflowUpdate = async (
    nextStatus: ItemWorkflowStatus,
    messageToClient?: string,
    patch?: { assignee?: string; checklist?: Record<string, boolean> },
  ) => {
    if (!selectedItem || !selectedRecord) return;
    setUpdating(true);
    setError('');
    const now = new Date().toISOString();
    const history = [
      ...selectedItem.history,
      {
        at: now,
        actor: actorName,
        fromStatus: selectedItem.status,
        toStatus: nextStatus,
        note: messageToClient || (patch?.assignee !== undefined ? `Assignee changed to ${patch.assignee || 'unassigned'}.` : 'Review checklist updated.'),
      },
    ];
    const data: Record<string, unknown> = {
      ...selectedRecord.data,
      history,
      ...(patch?.assignee !== undefined ? { assignee: patch.assignee } : {}),
      ...(patch?.checklist ? { staff_checklist: patch.checklist } : {}),
      ...(messageToClient ? { query_author: actorName } : {}),
    };
    if (nextStatus === 'Erledigt' && !allChecksComplete) {
      setError('Complete the required process checks before marking this item as done.');
      setUpdating(false);
      return;
    }
    try {
      await updateAdminCompanyDetailsRecord(selectedItem.id, {
        status: backendStatus(nextStatus),
        ...(messageToClient ? { query_text: messageToClient } : {}),
        data,
      });
      setNotice(nextStatus === 'Rückfrage' ? 'Question sent to the client app.' : `Company details updated to ${nextStatus}.`);
      setError('');
      setQueryText('');
      await refreshItems(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The item status could not be updated.');
    } finally {
      setUpdating(false);
    }
  };

  const handleStatusChange = (nextStatus: ItemWorkflowStatus, messageToClient?: string) => {
    void persistWorkflowUpdate(nextStatus, messageToClient);
  };

  const handleAssigneeChange = (assignee: string) => {
    if (!selectedItem) return;
    void persistWorkflowUpdate(selectedItem.status, undefined, { assignee });
  };

  const handleChecklistChange = (checkId: string, checked: boolean) => {
    if (!selectedItem) return;
    const checklist = { ...selectedItem.staffChecklist, [checkId]: checked };
    void persistWorkflowUpdate(selectedItem.status, undefined, { checklist });
  };

  const sendQuestion = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const message = queryText.trim();
    if (!message) return;
    handleStatusChange('Rückfrage', message);
  };

  const matchingStatusCounts = {
    open: items.filter((item) => item.status !== 'Erledigt').length,
    all: items.length,
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="grid size-9 place-items-center rounded-xl bg-violet-100 text-violet-700"><Building2 className="size-5" /></span>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900">Company details</h1>
              <p className="text-xs text-slate-500">App submissions · master data, identity documents, and adviser changes</p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-800">
            <span className="size-2 rounded-full bg-emerald-500" />
            Live client submissions
          </div>
          <button type="button" onClick={() => void refreshItems(true)} disabled={refreshing} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            <RefreshCw className={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} />Refresh
          </button>
        </div>
      </header>

      {notice && <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"><span>{notice}</span><button type="button" onClick={() => setNotice('')} className="text-xs font-semibold">Dismiss</button></div>}
      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"><AlertCircle className="mt-0.5 size-4 shrink-0" />{error}</div>}
      {refreshing && <p role="status" className="text-[11px] text-slate-500">Refreshing client submissions…</p>}
      {loading && <p role="status" className="rounded-xl border border-slate-200 bg-white px-3 py-4 text-sm text-slate-600">Loading live client submissions…</p>}
      <p className="rounded-xl border border-slate-200 bg-white/70 px-3 py-2 text-xs text-slate-600">
        This inbox lists submitted company details. Registered clients without a submission are shown separately in the client directory.
      </p>

      <div className="grid gap-4 xl:grid-cols-[minmax(320px,0.82fr)_minmax(0,1.5fr)]">
        <Panel className="overflow-hidden p-0">
          <div className="space-y-3 border-b border-slate-100 p-3">
            <label className="flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 text-slate-400 focus-within:border-violet-300 focus-within:ring-2 focus-within:ring-violet-100">
              <Search className="size-4" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search client name or number" aria-label="Search client name or number" className="min-w-0 flex-1 bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as StatusFilter)} aria-label="Filter by item status" className="min-h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs">
                <option value="open">Open ({matchingStatusCounts.open})</option>
                <option value="all">All ({matchingStatusCounts.all})</option>
                {STATUS_OPTIONS.map((status) => <option key={status} value={status}>{status}</option>)}
              </select>
              <select value={assigneeFilter} onChange={(event) => setAssigneeFilter(event.target.value)} aria-label="Filter by assignee" className="min-h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs">
                <option value="all">All assignees</option>
                {assigneeOptions.map((assignee) => <option key={assignee} value={assignee}>{assignee}</option>)}
              </select>
            </div>
            <p className="text-[11px] text-slate-500">{filteredItems.length} submission{filteredItems.length === 1 ? '' : 's'} · updates appear automatically</p>
          </div>

          <div className="max-h-[70vh] overflow-y-auto p-2">
            {clientGroups.length === 0 && !loading && <div className="px-3 py-10 text-center text-xs text-slate-500">{items.length ? 'No company details match these filters.' : error ? 'Could not load client submissions. Refresh to try again.' : 'No company details have been submitted by clients yet.'}</div>}
            <div className="space-y-2">
              {clientGroups.map((group) => {
                const collapsed = collapsedClients[group.key] ?? false;
                const urgentItem = [...group.items].sort((a, b) => deadlineInfo(a.due).rank - deadlineInfo(b.due).rank)[0];
                const urgency = deadlineInfo(urgentItem?.due);
                return (
                  <section key={group.key} className="overflow-hidden rounded-xl border border-slate-200">
                    <button type="button" onClick={() => setCollapsedClients((current) => ({ ...current, [group.key]: !collapsed }))} aria-expanded={!collapsed} className="flex min-h-12 w-full items-center justify-between gap-2 bg-slate-50 px-3 text-left">
                      <span className="min-w-0"><span className="block truncate text-xs font-bold text-slate-900">{group.items[0]?.companyName || 'Client'} · {group.items[0]?.kd ? `KD ${group.items[0].kd}` : group.key}</span><span className="text-[10px] text-slate-500">{group.items.length} submission{group.items.length === 1 ? '' : 's'} · {urgency.label}</span></span>
                      <span className="grid size-6 shrink-0 place-items-center rounded-md bg-white text-[10px] text-slate-500">{collapsed ? '+' : '−'}</span>
                    </button>
                    {!collapsed && <div className="divide-y divide-slate-100">
                      {group.items.map((item) => {
                        const deadline = deadlineInfo(item.due);
                        return (
                          <button key={item.id} type="button" onClick={() => { setSelectedClientFolder(''); setSelectedId(item.id); }} aria-current={!selectedClientFolder && selectedId === item.id ? 'true' : undefined} className={`w-full border-s-4 px-3 py-3 text-left transition hover:bg-slate-50 ${urgencyBar(item)} ${!selectedClientFolder && selectedId === item.id ? 'bg-violet-50/70' : 'bg-white'}`}>
                            <span className="flex items-start justify-between gap-2">
                              <span className="min-w-0">
                                <span className="block truncate text-[10px] font-semibold text-slate-500">{item.companyName} · Company details</span>
                                <span className="mt-0.5 block text-xs font-bold text-slate-900">{item.title}</span>
                              </span>
                              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ${deadline.color}`}>{deadline.label}</span>
                            </span>
                            <span className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                              <span>Received {formatReceived(item.received)}</span>
                              <span>·</span><span>{item.assignee || 'Unassigned'}</span>
                              <span className={`rounded-full px-2 py-0.5 font-semibold ${statusStyle(item.status)}`}>{item.status}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>}
                  </section>
                );
              })}
            </div>
            <section className="mt-4 border-t border-slate-200 pt-3">
              <div className="mb-2 flex items-center justify-between gap-2 px-1">
                <h2 className="m-0 text-xs font-bold text-slate-800">Client directory</h2>
                <span className="text-[10px] text-slate-500">{matchingClients.length} of {clients.length}</span>
              </div>
              {matchingClients.length === 0 ? (
                <p className="m-0 px-2 py-4 text-center text-xs text-slate-500">
                  {loading ? 'Loading registered clients…' : clients.length ? 'No clients match this search.' : 'No registered clients were returned by the backend.'}
                </p>
              ) : (
                <div className="space-y-1">
                  {matchingClients.map((client) => {
                    const submissionCount = records.filter((record) => record.client_folder === client.client_folder).length;
                    const selected = selectedClientFolder === client.client_folder;
                    return (
                      <button
                        key={client.id}
                        type="button"
                        onClick={() => setSelectedClientFolder(client.client_folder)}
                        aria-current={selected ? 'true' : undefined}
                        className={`w-full rounded-lg border px-3 py-2 text-left transition ${selected ? 'border-violet-200 bg-violet-50' : 'border-transparent hover:border-slate-200 hover:bg-slate-50'}`}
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
          </div>
        </Panel>

        <div className="min-w-0">
          {selectedClient ? (
            <Panel className="space-y-4 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="m-0 text-xs font-semibold uppercase tracking-wide text-slate-500">Registered client account</p>
                  <h2 className="m-0 mt-1 text-lg font-bold text-slate-900">{selectedClient.company_name}</h2>
                  <p className="m-0 mt-1 text-xs text-slate-500">{selectedClient.client_folder}</p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${selectedClient.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                  {selectedClient.is_active ? 'Active account' : 'Inactive account'}
                </span>
              </div>
              <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {[
                  ['Username', selectedClient.username],
                  ['Email', selectedClient.email],
                  ['Country', selectedClient.country],
                  ['Currency', selectedClient.currency],
                  ['Account created', formatReceived(selectedClient.created_at)],
                ].filter(([, value]) => value).map(([label, value]) => (
                  <div key={label} className="flex flex-wrap justify-between gap-2 px-3 py-2 text-xs">
                    <dt className="font-medium text-slate-500">{label}</dt>
                    <dd className="m-0 max-w-[70%] break-words text-right font-semibold text-slate-800">{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-xs text-slate-700">
                {selectedClientRecords.length
                  ? `${selectedClientRecords.length} company-details record${selectedClientRecords.length === 1 ? '' : 's'} from this client.`
                  : 'No company-details submission has been saved for this client yet. This account is not a submission.'}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => onOpenClient(selectedClient.client_folder)} variant="outline" size="sm">
                  <ArrowUpRight className="me-1 size-3.5" />Open client workspace
                </Button>
                {selectedClientLatestRecord && (
                  <Button
                    onClick={() => {
                      setSelectedClientFolder('');
                      setStatusFilter('all');
                      setSelectedId(selectedClientLatestRecord.id);
                    }}
                    variant="primary"
                    size="sm"
                  >
                    <FileText className="me-1 size-3.5" />Review latest submission
                  </Button>
                )}
              </div>
            </Panel>
          ) : !selectedItem ? (
            <Panel className="flex min-h-72 flex-col items-center justify-center p-8 text-center">
              <FileText className="size-8 text-slate-300" />
              <p className="mt-3 text-sm font-semibold text-slate-700">Select a client or submission</p>
              <p className="mt-1 max-w-md text-xs text-slate-500">
                Choose a client from the directory to view their registered account details, or select a submission to review its submitted data and documents.
              </p>
            </Panel>
          ) : (
            <Panel className="space-y-4 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <button type="button" onClick={() => onOpenClient(selectedItem.clientKey)} className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-700 hover:underline">
                    {selectedItem.companyName} · {selectedItem.kd ? `KD ${selectedItem.kd}` : selectedItem.clientKey}<ArrowUpRight className="size-3" />
                  </button>
                  <h2 className="mt-1 text-base font-bold text-slate-900">{selectedItem.title}</h2>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                    <span>Received: {formatReceived(selectedItem.received)}</span>
                    <span>Deadline: {selectedItem.due ? formatReceived(selectedItem.due) : 'Not set'} · {deadlineInfo(selectedItem.due).label}</span>
                    <span className={`rounded-full px-2 py-0.5 font-semibold ${statusStyle(selectedItem.status)}`}>{selectedItem.status}</span>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-[11px] text-slate-500"><UserRound className="size-4" /><span>Assignee</span><select disabled={updating} value={selectedItem.assignee || ''} onChange={(event) => handleAssigneeChange(event.target.value)} className="min-h-8 max-w-40 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800 disabled:opacity-50"><option value="">Unassigned</option>{[...new Set([...assigneeOptions, selectedItem.assignee].filter((value): value is string => Boolean(value)))].map((assignee) => <option key={assignee} value={assignee}>{assignee}</option>)}</select></label>
              </div>

              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Submitted data</h3>
                {Object.keys(selectedItem.data).length === 0
                  ? <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">No structured data was submitted with this item.</p>
                  : <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {Object.entries(selectedItem.data).map(([key, value]) => <div key={key} className="flex flex-wrap justify-between gap-2 px-3 py-2 text-xs"><dt className="font-medium text-slate-500">{labelForDataKey(key)}</dt><dd className="max-w-[70%] break-words text-right font-semibold text-slate-800">{value === null || value === undefined || value === '' ? '—' : String(value)}</dd></div>)}
                  </dl>}
              </section>

              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Documents from the app</h3>
                {selectedItem.files.length === 0
                  ? <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">No files attached to this submission.</p>
                  : <ul className="flex flex-wrap gap-2">{selectedItem.files.map((file) => <li key={file.id}><a href={file.driveFileId ? driveFileContentUrl(file.driveFileId, false) : undefined} target={file.driveFileId ? '_blank' : undefined} rel={file.driveFileId ? 'noreferrer' : undefined} aria-disabled={!file.driveFileId} className={`inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-xs font-semibold ${file.driveFileId ? 'border-slate-200 text-slate-700 hover:bg-slate-50' : 'border-slate-100 text-slate-400'}`}><FileText className="size-3.5" />{file.name}{file.driveFileId ? <ArrowUpRight className="size-3" /> : <span className="text-[9px]">No Drive link</span>}</a></li>)}</ul>}
              </section>

              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Process · {PORTAL_ITEM_TYPES[selectedItem.type]?.en ?? 'Company details'}</h3>
                <div className="space-y-1.5 rounded-xl border border-slate-200 p-3">
                  {checks.map((check) => <label key={check.id} className="flex min-h-9 items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={Boolean(selectedItem.staffChecklist?.[check.id])} disabled={selectedItem.status === 'Erledigt' || updating} onChange={(event) => handleChecklistChange(check.id, event.target.checked)} className="size-4 rounded border-slate-300 text-violet-700 focus:ring-violet-500" />{check.label}</label>)}
                  {isSwitchingAdviser(selectedItem) && <p className="border-t border-slate-100 pt-2 text-[11px] text-amber-800">Switching adviser: verify the previous adviser’s contact data and the client’s consent to request documents.</p>}
                </div>
                <p className="rounded-lg bg-blue-50 px-3 py-2 text-[11px] text-blue-800">Verify the attached files above before completion. Status updates are reflected in the client-facing item preview.</p>
              </section>

              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Client status preview</h3>
                <div className="rounded-xl border border-violet-200 bg-violet-50 px-3 py-2.5 text-xs leading-5 text-violet-900"><strong>Client sees:</strong> {getClientStatusMessage(selectedItem.type, selectedItem.status, 'en', selectedItem.clientMessage)}</div>
              </section>

              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">History</h3>
                <ol className="space-y-2 border-s-2 border-slate-200 ps-3">
                  {[...selectedItem.history].reverse().map((entry, index) => <li key={`${entry.at}-${index}`} className="relative text-[11px] text-slate-600"><span className="absolute -start-[18px] top-1 size-2 rounded-full bg-emerald-500 ring-2 ring-white" /><span className="font-semibold">{formatReceived(entry.at)} · {entry.actor}</span><span className="block">{entry.fromStatus ? `${entry.fromStatus} → ` : ''}{entry.toStatus}{entry.note ? ` · ${entry.note}` : ''}</span></li>)}
                </ol>
              </section>

              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                {selectedItem.status === 'Neu' && <Button onClick={() => handleStatusChange('In Bearbeitung')} disabled={updating} variant="outline" size="sm"><Clock3 className="me-1 size-3.5" />Start working</Button>}
                {selectedItem.status !== 'Erledigt' && <Button onClick={() => handleStatusChange('Erledigt')} disabled={!allChecksComplete || updating} variant="primary" size="sm"><Check className="me-1 size-3.5" />Done</Button>}
                {selectedItem.status !== 'Erledigt' && <form onSubmit={sendQuestion} className="flex min-w-[min(100%,360px)] flex-1 gap-2"><input value={queryText} onChange={(event) => setQueryText(event.target.value)} placeholder="Ask the client a question…" aria-label="Question for the client" className="min-h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-xs" /><Button type="submit" variant="danger" size="sm" disabled={!queryText.trim() || updating}><Send className="me-1 size-3.5" />Ask client</Button></form>}
                {!allChecksComplete && selectedItem.status !== 'Erledigt' && <span className="text-[10px] text-slate-500">Complete the process checks before Done.</span>}
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
