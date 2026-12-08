'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  Check,
  Clock3,
  FileText,
  Search,
  Send,
  UserRound,
} from 'lucide-react';
import { Button, Panel } from '@/components/ui/primitives';
import { driveFileContentUrl } from '@/services/driveFiles';
import { getClientStatusMessage } from '../../../../client/domain/clientMessages';
import type { ItemWorkflowStatus } from '../../../../client/domain/clientStatus';
import { PORTAL_ITEM_TYPES } from '../../../../client/domain/itemTypes';
import safeStorage from '@/lib/safeStorage';
import {
  PORTAL_SYNC_EVENT,
  readPortalItems,
  savePortalItems,
  transitionPortalItemStatus,
  type PortalItem,
} from '../../../../shared/portalSync';

interface AdminCompanyDetailsPageProps {
  actorName: string;
  onOpenClient: (clientKey: string) => void;
}

type StatusFilter = 'open' | 'all' | ItemWorkflowStatus;

const STATUS_OPTIONS: ItemWorkflowStatus[] = ['Neu', 'In Bearbeitung', 'Rückfrage', 'Erledigt'];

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

function getAssigneeOptions(actorName: string): string[] {
  const values = [actorName];
  const saved = safeStorage.getItem('fintax-admin-staff');
  if (saved) {
    try {
      const parsed: unknown = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        parsed.forEach((value) => {
          if (value && typeof value === 'object' && 'name' in value && typeof value.name === 'string') {
            values.push(value.name);
          }
        });
      }
    } catch {
      return [...new Set(values)];
    }
  }
  return [...new Set(values)];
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
  const [items, setItems] = useState<PortalItem[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('open');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [assigneeOptions, setAssigneeOptions] = useState<string[]>(() => getAssigneeOptions(actorName));
  const [queryText, setQueryText] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [collapsedClients, setCollapsedClients] = useState<Record<string, boolean>>({});

  const refreshItems = () => {
    const companyItems = readPortalItems().filter((item) => item.area === 'stamm' || item.type === 'stamm');
    setItems(companyItems);
    setSelectedId((current) => companyItems.some((item) => item.id === current) ? current : companyItems[0]?.id ?? '');
  };

  useEffect(() => {
    refreshItems();
    setAssigneeOptions(getAssigneeOptions(actorName));
    window.addEventListener(PORTAL_SYNC_EVENT, refreshItems);
    window.addEventListener('storage', refreshItems);
    const interval = window.setInterval(refreshItems, 15_000);
    return () => {
      window.removeEventListener(PORTAL_SYNC_EVENT, refreshItems);
      window.removeEventListener('storage', refreshItems);
      window.clearInterval(interval);
    };
  }, [actorName]);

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

  const updateItems = (next: PortalItem[], message: string) => {
    try {
      savePortalItems(next, 'company-details-staff-update');
      setItems(next.filter((item) => item.area === 'stamm' || item.type === 'stamm'));
      setNotice(message);
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The company details update could not be saved.');
    }
  };

  const handleStatusChange = (nextStatus: ItemWorkflowStatus, messageToClient?: string) => {
    if (!selectedItem) return;
    if (nextStatus === 'Erledigt' && !allChecksComplete) {
      setError('Complete the required process checks before marking this item as done.');
      return;
    }
    try {
      const next = transitionPortalItemStatus({
        itemId: selectedItem.id,
        nextStatus,
        actorName,
        actorRole: 'admin',
        messageToClient,
      });
      setItems(next.filter((item) => item.area === 'stamm' || item.type === 'stamm'));
      setNotice(nextStatus === 'Rückfrage' ? 'Question sent to the client app.' : `Item status changed to ${nextStatus}.`);
      setError('');
      setQueryText('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The item status could not be updated.');
    }
  };

  const handleAssigneeChange = (assignee: string) => {
    if (!selectedItem) return;
    const now = new Date().toISOString();
    const allItems = readPortalItems().map((item) => item.id === selectedItem.id
      ? {
          ...item,
          assignee,
          history: [
            ...(item.history || []),
            { at: now, actor: actorName, fromStatus: item.status, toStatus: item.status, note: `Assignee changed to ${assignee}.` },
          ],
        }
      : item);
    updateItems(allItems, `Assigned to ${assignee}.`);
  };

  const handleChecklistChange = (checkId: string, checked: boolean) => {
    if (!selectedItem) return;
    const allItems = readPortalItems().map((item) => item.id === selectedItem.id
      ? { ...item, staffChecklist: { ...item.staffChecklist, [checkId]: checked } }
      : item);
    updateItems(allItems, 'Process checklist saved.');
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
        <div className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-800">
          Client app item workflow
        </div>
      </header>

      {notice && <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"><span>{notice}</span><button type="button" onClick={() => setNotice('')} className="text-xs font-semibold">Dismiss</button></div>}
      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"><AlertCircle className="mt-0.5 size-4 shrink-0" />{error}</div>}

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
            <p className="text-[11px] text-slate-500">Sorted by urgency, then deadline · {filteredItems.length} item{filteredItems.length === 1 ? '' : 's'}</p>
          </div>

          <div className="max-h-[70vh] overflow-y-auto p-2">
            {clientGroups.length === 0 && <div className="px-3 py-10 text-center text-xs text-slate-500">No Company details items match these filters.</div>}
            <div className="space-y-2">
              {clientGroups.map((group) => {
                const collapsed = collapsedClients[group.key] ?? false;
                const urgentItem = [...group.items].sort((a, b) => deadlineInfo(a.due).rank - deadlineInfo(b.due).rank)[0];
                const urgency = deadlineInfo(urgentItem?.due);
                return (
                  <section key={group.key} className="overflow-hidden rounded-xl border border-slate-200">
                    <button type="button" onClick={() => setCollapsedClients((current) => ({ ...current, [group.key]: !collapsed }))} aria-expanded={!collapsed} className="flex min-h-12 w-full items-center justify-between gap-2 bg-slate-50 px-3 text-left">
                      <span className="min-w-0"><span className="block truncate text-xs font-bold text-slate-900">{group.items[0]?.companyName || 'Client'} · KD {group.items[0]?.kd}</span><span className="text-[10px] text-slate-500">{group.items.length} item{group.items.length === 1 ? '' : 's'} · most urgent: {urgency.label}</span></span>
                      <span className="grid size-6 shrink-0 place-items-center rounded-md bg-white text-[10px] text-slate-500">{collapsed ? '+' : '−'}</span>
                    </button>
                    {!collapsed && <div className="divide-y divide-slate-100">
                      {group.items.map((item) => {
                        const deadline = deadlineInfo(item.due);
                        return (
                          <button key={item.id} type="button" onClick={() => setSelectedId(item.id)} aria-current={selectedId === item.id ? 'true' : undefined} className={`w-full border-s-4 px-3 py-3 text-left transition hover:bg-slate-50 ${urgencyBar(item)} ${selectedId === item.id ? 'bg-violet-50/70' : 'bg-white'}`}>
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
          </div>
        </Panel>

        <div className="min-w-0">
          {!selectedItem ? (
            <Panel className="flex min-h-72 flex-col items-center justify-center p-8 text-center">
              <FileText className="size-8 text-slate-300" />
              <p className="mt-3 text-sm font-semibold text-slate-700">Select a Company details item</p>
              <p className="mt-1 text-xs text-slate-500">Submitted data and review actions will appear here.</p>
            </Panel>
          ) : (
            <Panel className="space-y-4 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <button type="button" onClick={() => onOpenClient(selectedItem.clientKey)} className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-700 hover:underline">
                    {selectedItem.companyName} · KD {selectedItem.kd}<ArrowUpRight className="size-3" />
                  </button>
                  <h2 className="mt-1 text-base font-bold text-slate-900">{selectedItem.title}</h2>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                    <span>Received: {formatReceived(selectedItem.received)}</span>
                    <span>Deadline: {selectedItem.due ? formatReceived(selectedItem.due) : 'Not set'} · {deadlineInfo(selectedItem.due).label}</span>
                    <span className={`rounded-full px-2 py-0.5 font-semibold ${statusStyle(selectedItem.status)}`}>{selectedItem.status}</span>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-[11px] text-slate-500"><UserRound className="size-4" /><span>Assignee</span><select value={selectedItem.assignee || ''} onChange={(event) => handleAssigneeChange(event.target.value)} className="min-h-8 max-w-40 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800"><option value="">Unassigned</option>{[...new Set([...assigneeOptions, selectedItem.assignee].filter((value): value is string => Boolean(value)))].map((assignee) => <option key={assignee} value={assignee}>{assignee}</option>)}</select></label>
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
                  {checks.map((check) => <label key={check.id} className="flex min-h-9 items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={Boolean(selectedItem.staffChecklist?.[check.id])} disabled={selectedItem.status === 'Erledigt'} onChange={(event) => handleChecklistChange(check.id, event.target.checked)} className="size-4 rounded border-slate-300 text-violet-700 focus:ring-violet-500" />{check.label}</label>)}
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
                {selectedItem.status === 'Neu' && <Button onClick={() => handleStatusChange('In Bearbeitung')} variant="outline" size="sm"><Clock3 className="me-1 size-3.5" />Start working</Button>}
                {selectedItem.status !== 'Erledigt' && <Button onClick={() => handleStatusChange('Erledigt')} disabled={!allChecksComplete} variant="primary" size="sm"><Check className="me-1 size-3.5" />Done</Button>}
                {selectedItem.status !== 'Erledigt' && <form onSubmit={sendQuestion} className="flex min-w-[min(100%,360px)] flex-1 gap-2"><input value={queryText} onChange={(event) => setQueryText(event.target.value)} placeholder="Ask the client a question…" aria-label="Question for the client" className="min-h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-xs" /><Button type="submit" variant="danger" size="sm" disabled={!queryText.trim()}><Send className="me-1 size-3.5" />Ask client</Button></form>}
                {!allChecksComplete && selectedItem.status !== 'Erledigt' && <span className="text-[10px] text-slate-500">Complete the process checks before Done.</span>}
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
