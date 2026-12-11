'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CalendarClock, CheckCircle2, Clock, Info, Search } from 'lucide-react';
import { Panel } from '@/components/ui/primitives';
import type { DemoRoleAssignment } from '@/stores/demoDocumentsStore';
import { fetchAdminTodoClients, updateAdminTodoConfiguration, updateAdminTodoStatus } from '@/services/adminTodos';
import { subscribeLiveEvents } from '@/services/liveEvents';
import {
  buildTodoClients,
  computeOpenTodos,
  daysUntilDeadline,
  deadlineOf,
  getTodoStatus,
  loadTodoConfigMap,
  loadTodoStatusMap,
  saveTodoConfigMap,
  saveTodoStatusMap,
  todoSections,
  type ClientTodoConfig,
  type TodoLegalForm,
  type TodoRhythm,
  type TodoStatus,
} from '../../../shared/kanzleiTodos';

type TodoFilter = 'over' | '14' | 'all';
type TodoViewTab = 'cl' | 'due';

const formatShortDate = (date: Date) =>
  date.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });

export default function AdminTasksPage({
  initialClientKey,
}: {
  realClients: DemoRoleAssignment[];
  initialClientKey?: string | null;
}) {
  const [cfgMap, setCfgMap] = useState<Record<string, ClientTodoConfig>>(() => loadTodoConfigMap());
  const [draftConfigMap, setDraftConfigMap] = useState<Record<string, ClientTodoConfig>>({});
  const [statusMap, setStatusMap] = useState<Record<string, Record<string, Record<string, TodoStatus>>>>(() =>
    loadTodoStatusMap(),
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [viewTab, setViewTab] = useState<TodoViewTab>('cl');
  const [filter, setFilter] = useState<TodoFilter>('over');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClientKey, setSelectedClientKey] = useState<string | null>(initialClientKey || null);
  const [now, setNow] = useState(() => new Date());

  const [realClientRows, setRealClientRows] = useState<DemoRoleAssignment[]>([]);

  const reload = useCallback(async () => {
    try {
      const liveClients = await fetchAdminTodoClients();
      const nextCfgMap: Record<string, ClientTodoConfig> = {};
      const nextStatusMap: Record<string, Record<string, Record<string, TodoStatus>>> = {};
      liveClients.forEach((client) => {
        if (client.configuration) nextCfgMap[client.client_folder] = client.configuration;
        nextStatusMap[client.client_folder] = client.statuses || {};
      });
      setCfgMap(nextCfgMap);
      setStatusMap(nextStatusMap);
      saveTodoConfigMap(nextCfgMap);
      saveTodoStatusMap(nextStatusMap);
      setRealClientRows(liveClients.map((client) => ({
        id: client.client_folder,
        client_folder: client.client_folder,
        name: client.company_name,
        email: '',
        role: 'client',
        active: true,
      })));
      setLoadError('');
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load client to-dos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    const unsubscribe = subscribeLiveEvents((event) => {
      if (event.type === 'todos_updated') void reload();
    });
    const interval = window.setInterval(() => void reload(), 30_000);
    return () => {
      unsubscribe();
      window.clearInterval(interval);
    };
  }, [reload]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const clients = useMemo(() => buildTodoClients(realClientRows, cfgMap), [realClientRows, cfgMap]);
  const allOpen = useMemo(() => computeOpenTodos(clients, statusMap, now), [clients, statusMap, now]);

  const counts = useMemo(() => {
    let over = 0;
    let soon14 = 0;
    allOpen.forEach((item) => {
      const d = daysUntilDeadline(item.due, now);
      if (d < 0) over += 1;
      else if (d <= 14) soon14 += 1;
    });
    return { over, soon14, all: allOpen.length };
  }, [allOpen, now]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allOpen
      .filter((item) => {
        if (q && !item.clientName.toLowerCase().includes(q) && !String(item.kd).includes(q) && !item.task.toLowerCase().includes(q)) {
          return false;
        }
        const d = daysUntilDeadline(item.due, now);
        if (filter === 'over') return d < 0;
        if (filter === '14') return d >= 0 && d <= 14;
        return true;
      })
      .sort((a, b) => a.due.getTime() - b.due.getTime());
  }, [allOpen, filter, searchQuery, now]);

  const clientRows = useMemo(() => {
    const keys = Array.from(new Set(filteredItems.map((item) => item.clientKey)));
    return keys
      .map((key) => {
        const client = clients.find((c) => c.key === key);
        const allForClient = allOpen.filter((item) => item.clientKey === key);
        const overdueCount = allForClient.filter((item) => daysUntilDeadline(item.due, now) < 0).length;
        const soonCount = allForClient.filter((item) => {
          const d = daysUntilDeadline(item.due, now);
          return d >= 0 && d <= 14;
        }).length;
        const nextItem = filteredItems.find((item) => item.clientKey === key)!;
        return {
          clientKey: key,
          kd: nextItem.kd,
          name: client?.name || nextItem.clientName,
          overdueCount,
          soonCount,
          totalOpen: allForClient.length,
          nextItem,
        };
      })
      .sort((a, b) => a.nextItem.due.getTime() - b.nextItem.due.getTime());
  }, [filteredItems, clients, allOpen, now]);

  const selectedClient = useMemo(
    () => (selectedClientKey ? clients.find((c) => c.key === selectedClientKey) || null : null),
    [clients, selectedClientKey],
  );

  const updateClientConfig = (clientKey: string, patch: Partial<ClientTodoConfig>) => {
    const current = clients.find((c) => c.key === clientKey)?.cfg;
    if (!current) return;
    setDraftConfigMap((previous) => ({
      ...previous,
      [clientKey]: { ...(previous[clientKey] || current), ...patch },
    }));
  };

  const saveClientConfig = async (clientKey: string) => {
    const configuration = draftConfigMap[clientKey] || clients.find((c) => c.key === clientKey)?.cfg;
    if (!configuration) return;
    try {
      setSaveError('');
      setSavingConfig(true);
      await updateAdminTodoConfiguration(clientKey, configuration);
      const nextMap = { ...cfgMap, [clientKey]: configuration };
      setCfgMap(nextMap);
      setDraftConfigMap((previous) => ({ ...previous, [clientKey]: configuration }));
      saveTodoConfigMap(nextMap);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save client to-do settings.');
    } finally {
      setSavingConfig(false);
    }
  };

  const updateTaskStatus = async (clientKey: string, pid: string, taskId: string, status: TodoStatus) => {
    try {
      setSaveError('');
      await updateAdminTodoStatus(clientKey, pid, taskId, status);
      const nextMap: Record<string, Record<string, Record<string, TodoStatus>>> = {
        ...statusMap,
        [clientKey]: {
          ...(statusMap[clientKey] || {}),
          [pid]: {
            ...(statusMap[clientKey]?.[pid] || {}),
            [taskId]: status,
          },
        },
      };
      setStatusMap(nextMap);
      saveTodoStatusMap(nextMap);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not update task status.');
    }
  };

  const renderDueBadge = (due: Date) => {
    const d = daysUntilDeadline(due, now);
    if (d < 0) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 ring-1 ring-red-200">
          overdue {-d}d
        </span>
      );
    }
    if (d <= 7) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
          {d === 0 ? 'due today' : `${d} days`}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
        {d} days
      </span>
    );
  };

  if (loading) {
    return <Panel className="p-8 text-center text-sm text-slate-500">Loading live client to-dos…</Panel>;
  }

  // ==================== PER-CLIENT TO-DOS DETAIL VIEW ====================
  if (selectedClient) {
    const selectedConfig = draftConfigMap[selectedClient.key] || selectedClient.cfg;
    const sections = todoSections(selectedClient.cfg, now);
    return (
      <div className="space-y-4">
        {(loadError || saveError) && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {saveError || loadError}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedClientKey(null)}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            <ArrowLeft className="size-3.5" />
            Back to To-dos &amp; Deadlines
          </button>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-mono font-semibold text-slate-700">{selectedClient.kd}</span>
            <span>·</span>
            <span className="font-semibold text-slate-900">{selectedClient.name}</span>
          </div>
        </div>

        {/* Client Configuration */}
        <Panel className="p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">To-dos – {selectedClient.name}</h2>
              <p className="text-xs text-slate-500">
                Recurring work per period generated from the client’s configuration.
              </p>
            </div>
          </div>
          {!selectedClient.configured && (
            <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Not configured yet. Choose the correct services and schedules, then save to generate tasks.
            </p>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Payroll</span>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={selectedConfig.lohn}
                  onChange={(e) => updateClientConfig(selectedClient.key, { lohn: e.target.checked })}
                  className="size-4 rounded border-slate-300 text-[#13332B] focus:ring-[#13332B]"
                />
                <span className="text-xs font-medium text-slate-800">
                  {selectedConfig.lohn ? 'Active' : 'Inactive'}
                </span>
              </div>
            </label>

            <label className="block rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Payroll tax to tax office
              </span>
              <select
                value={selectedConfig.lfa}
                onChange={(e) => updateClientConfig(selectedClient.key, { lfa: e.target.value as TodoRhythm })}
                disabled={!selectedConfig.lohn}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none"
              >
                <option value="m">Monthly</option>
                <option value="q">Quarterly</option>
                <option value="j">Yearly</option>
              </select>
            </label>

            <label className="block rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Bookkeeping service</span>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={selectedConfig.fibu_enabled}
                  onChange={(e) => updateClientConfig(selectedClient.key, { fibu_enabled: e.target.checked })}
                  className="size-4 rounded border-slate-300 text-[#13332B] focus:ring-[#13332B]"
                />
                <span className="text-xs font-medium text-slate-800">
                  {selectedConfig.fibu_enabled ? 'Active' : 'Inactive'}
                </span>
              </div>
            </label>

            <label className="block rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Bookkeeping rhythm
              </span>
              <select
                value={selectedConfig.fibu}
                onChange={(e) => updateClientConfig(selectedClient.key, { fibu: e.target.value as TodoRhythm })}
                disabled={!selectedConfig.fibu_enabled}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none"
              >
                <option value="m">Monthly</option>
                <option value="q">Quarterly</option>
                <option value="j">Yearly</option>
              </select>
            </label>

            <label className="block rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Annual tax returns</span>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={selectedConfig.annual_enabled}
                  onChange={(e) => updateClientConfig(selectedClient.key, { annual_enabled: e.target.checked })}
                  className="size-4 rounded border-slate-300 text-[#13332B] focus:ring-[#13332B]"
                />
                <span className="text-xs font-medium text-slate-800">
                  {selectedConfig.annual_enabled ? 'Active' : 'Inactive'}
                </span>
              </div>
            </label>

            <label className="block rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Legal form</span>
              <select
                value={selectedConfig.rf}
                onChange={(e) => updateClientConfig(selectedClient.key, { rf: e.target.value as TodoLegalForm })}
                disabled={!selectedConfig.annual_enabled}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none"
              >
                <option value="eu">Sole proprietorship</option>
                <option value="kg">Corporation (GmbH/UG)</option>
              </select>
            </label>

            <label className="block rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Start from</span>
              <input
                type="month"
                value={selectedConfig.start}
                onChange={(e) => updateClientConfig(selectedClient.key, { start: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 outline-none"
              />
            </label>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">Changes are not applied until you save this schedule.</p>
            <button
              type="button"
              onClick={() => void saveClientConfig(selectedClient.key)}
              disabled={savingConfig}
              className="rounded-lg bg-[#13332B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1b463b] disabled:cursor-wait disabled:opacity-60"
            >
              {savingConfig ? 'Saving…' : 'Save schedule'}
            </button>
          </div>
        </Panel>

        {/* Generated Sections */}
        {selectedClient.configured && sections.map((sec) => {
          let openCount = 0;
          sec.periods.forEach((p) => {
            sec.tasks.forEach((t) => {
              const st = getTodoStatus(statusMap, selectedClient.key, p.id, t.id);
              if (st !== 'e') openCount += 1;
            });
          });

          return (
            <Panel key={sec.id} className="overflow-hidden p-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <span className="size-2.5 rounded-sm" style={{ backgroundColor: sec.color }} />
                  <h3 className="text-sm font-bold text-slate-900">{sec.title}</h3>
                </div>
                {openCount > 0 ? (
                  <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
                    {openCount} open
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                    <CheckCircle2 className="size-3.5" />
                    All done
                  </span>
                )}
              </div>

              {/* Mobile Period Cards (< md) */}
              <div className="divide-y divide-slate-100 md:hidden">
                {sec.periods.map((p) => {
                  const due = deadlineOf(sec.id, p.id);
                  const hasOpen = sec.tasks.some(
                    (t) => getTodoStatus(statusMap, selectedClient.key, p.id, t.id) !== 'e',
                  );
                  const isOverdue = hasOpen && daysUntilDeadline(due, now) < 0;
                  return (
                    <div key={p.id} className="p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className={`text-xs font-bold ${isOverdue ? 'text-red-700' : 'text-slate-900'}`}>
                          {p.lbl} {isOverdue ? '⚠' : ''}
                        </span>
                        <span className="text-[11px] text-slate-500">Due {formatShortDate(due)}</span>
                      </div>
                      <div className="grid grid-cols-1 gap-2">
                        {sec.tasks.map((t) => {
                          const st = getTodoStatus(statusMap, selectedClient.key, p.id, t.id);
                          const selectStyle =
                            st === 'e'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : st === 'b'
                                ? 'border-amber-200 bg-amber-50 text-amber-800'
                                : 'border-slate-200 bg-white text-slate-700';
                          return (
                            <div key={t.id} className="flex items-center justify-between gap-2 text-xs">
                              <span className="text-slate-700 font-medium">{t.label}</span>
                              <select
                                aria-label={`${p.lbl} – ${t.label}`}
                                value={st}
                                onChange={(e) =>
                                  updateTaskStatus(selectedClient.key, p.id, t.id, e.target.value as TodoStatus)
                                }
                                className={`h-8 rounded-lg border px-2 text-xs font-semibold ${selectStyle}`}
                              >
                                <option value="o">Open</option>
                                <option value="b">In progress</option>
                                <option value="e">Done</option>
                              </select>
                            </div>
                          );
                        })}
                        {selectedClient.configured && sections.length === 0 && (
                          <Panel className="p-5 text-center">
                            <p className="text-sm font-semibold text-slate-800">No recurring services are active.</p>
                            <p className="mt-1 text-xs text-slate-500">Enable the services this client actually receives, then save the schedule.</p>
                          </Panel>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table (md+) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-white text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="w-40 px-4 py-2.5">Period</th>
                      {sec.tasks.map((t) => (
                        <th key={t.id} className="px-3 py-2.5">
                          {t.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sec.periods.map((p) => {
                      const due = deadlineOf(sec.id, p.id);
                      const hasOpen = sec.tasks.some(
                        (t) => getTodoStatus(statusMap, selectedClient.key, p.id, t.id) !== 'e',
                      );
                      const isOverdue = hasOpen && daysUntilDeadline(due, now) < 0;
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 align-middle">
                            <div className={`font-semibold ${isOverdue ? 'text-red-700' : 'text-slate-800'}`}>
                              {p.lbl} {isOverdue ? '⚠' : ''}
                            </div>
                            <div className="text-[10px] text-slate-400">Due {formatShortDate(due)}</div>
                          </td>
                          {sec.tasks.map((t) => {
                            const st = getTodoStatus(statusMap, selectedClient.key, p.id, t.id);
                            const selectStyle =
                              st === 'e'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : st === 'b'
                                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                                  : 'border-slate-200 bg-white text-slate-700';
                            return (
                              <td key={t.id} className="px-3 py-2 align-middle">
                                <select
                                  aria-label={`${p.lbl} – ${t.label}`}
                                  value={st}
                                  onChange={(e) =>
                                    updateTaskStatus(selectedClient.key, p.id, t.id, e.target.value as TodoStatus)
                                  }
                                  className={`w-full min-w-[110px] rounded-lg border px-2 py-1.5 text-xs font-medium outline-none transition ${selectStyle}`}
                                >
                                  <option value="o">Open</option>
                                  <option value="b">In progress</option>
                                  <option value="e">Done</option>
                                </select>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Panel>
          );
        })}
      </div>
    );
  }

  // ==================== ALL CLIENTS TO-DOS & DEADLINES VIEW ====================
  return (
    <div className="space-y-4">
      {(loadError || saveError) && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {loadError || saveError}
        </div>
      )}
      <Panel className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* View Tabs: By client / By deadline */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={viewTab === 'cl'}
              onClick={() => setViewTab('cl')}
              className={`min-h-[34px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                viewTab === 'cl' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              By client
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewTab === 'due'}
              onClick={() => setViewTab('due')}
              className={`min-h-[34px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                viewTab === 'due' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              By deadline
            </button>
          </div>

          {/* Filter pills with counts */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'over', label: 'Overdue', count: counts.over, activeCls: 'bg-red-600 text-white border-red-600' },
                { id: '14', label: 'Next 14 days', count: counts.soon14, activeCls: 'bg-amber-600 text-white border-amber-600' },
                { id: 'all', label: 'All open', count: counts.all, activeCls: 'bg-[#13332B] text-white border-[#13332B]' },
              ] as const
            ).map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(f.id)}
                  className={`inline-flex min-h-[34px] items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    active ? f.activeCls : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{f.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {f.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search */}
          <label className="flex h-9 w-full items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-slate-400 focus-within:border-[#13332B] focus-within:bg-white sm:w-64">
            <Search className="size-3.5 shrink-0" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search client or task..."
              className="min-w-0 flex-1 bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400"
            />
          </label>
        </div>

        {/* Internal planning assumptions info note */}
        <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-blue-100 bg-blue-50/60 px-3.5 py-2.5 text-xs text-slate-700">
          <Info className="mt-0.5 size-4 shrink-0 text-blue-600" />
          <p className="leading-relaxed">
            <span className="font-semibold text-slate-900">Internal planning dates only:</span> Payroll tasks are scheduled
            for month-end; payroll tax and bookkeeping/VAT tasks for the 10th after the period; annual returns for 31 July
            of the following year. Verify statutory deadlines and client-specific extensions separately.
          </p>
        </div>
      </Panel>

      {clients.some((client) => !client.configured) && (
        <Panel className="p-4">
          <div className="mb-2">
            <h2 className="text-sm font-bold text-slate-900">Client schedules to set up</h2>
            <p className="text-xs text-slate-500">
              These active clients have no saved schedule yet, so no recurring tasks are assumed for them.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {clients.filter((client) => !client.configured).map((client) => (
              <button
                key={client.key}
                type="button"
                onClick={() => setSelectedClientKey(client.key)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Set up {client.name}
              </button>
            ))}
          </div>
        </Panel>
      )}

      {/* Main Content */}
      {viewTab === 'cl' ? (
        clientRows.length > 0 ? (
          <>
            {/* Mobile Cards (< md) */}
            <div className="grid grid-cols-1 gap-3 md:hidden">
              {clientRows.map((row) => (
                <Panel
                  key={row.clientKey}
                  onClick={() => setSelectedClientKey(row.clientKey)}
                  className={`p-4 space-y-2.5 cursor-pointer ${row.overdueCount > 0 ? 'border-red-200 bg-red-50/20' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs text-slate-500 mr-1.5">{row.kd}</span>
                      <span className="text-sm font-bold text-slate-900">{row.name}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {row.overdueCount > 0 && (
                        <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-700 ring-1 ring-red-200">
                          {row.overdueCount} overdue
                        </span>
                      )}
                      {row.soonCount > 0 && (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200">
                          {row.soonCount} soon
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-slate-800">{formatShortDate(row.nextItem.due)}</span>
                    {renderDueBadge(row.nextItem.due)}
                    <span className="font-medium text-slate-700">{row.nextItem.task}</span>
                  </div>
                </Panel>
              ))}
            </div>

            {/* Desktop Table (md+) */}
            <Panel className="hidden md:block overflow-hidden p-0">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-3">Client folder</th>
                      <th className="px-4 py-3">Client</th>
                      <th className="px-4 py-3">Overdue</th>
                      <th className="px-4 py-3">Within 14 days</th>
                      <th className="px-4 py-3">Next deadline</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {clientRows.map((row) => (
                      <tr
                        key={row.clientKey}
                        onClick={() => setSelectedClientKey(row.clientKey)}
                        className={`cursor-pointer transition hover:bg-slate-50 ${
                          row.overdueCount > 0 ? 'bg-red-50/30' : ''
                        }`}
                      >
                        <td className="px-4 py-3 font-mono font-semibold text-slate-600">{row.kd}</td>
                        <td className="px-4 py-3 font-semibold text-slate-900">{row.name}</td>
                        <td className="px-4 py-3">
                          {row.overdueCount > 0 ? (
                            <span className="inline-flex rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 ring-1 ring-red-200">
                              {row.overdueCount}
                            </span>
                          ) : (
                            <span className="text-slate-400">–</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {row.soonCount > 0 ? (
                            <span className="inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
                              {row.soonCount}
                            </span>
                          ) : (
                            <span className="text-slate-400">–</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-medium text-slate-800">
                              {formatShortDate(row.nextItem.due)}
                            </span>
                            {renderDueBadge(row.nextItem.due)}
                            <span className="font-medium text-slate-700">{row.nextItem.task}</span>
                            <span className="text-slate-400">({row.nextItem.plbl})</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-sm">
                            Open →
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </>
        ) : (
          <Panel className="flex flex-col items-center justify-center gap-2 py-12 text-center">
            <Clock className="size-8 text-slate-300" />
            <p className="text-sm font-medium text-slate-700">
              {loadError
                ? 'Client data could not be loaded.'
                : clients.length === 0
                  ? 'No active clients were returned by the backend.'
                  : 'No tasks match this selection.'}
            </p>
            <p className="text-xs text-slate-500">
              {loadError
                ? 'Resolve the connection or access issue shown above, then retry.'
                : 'Try “All open” or clear the search. New clients need a schedule configured before tasks are generated.'}
            </p>
            {clients.some((client) => !client.configured) && (
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                {clients.filter((client) => !client.configured).map((client) => (
                  <button
                    key={client.key}
                    type="button"
                    onClick={() => setSelectedClientKey(client.key)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Set up {client.name}
                  </button>
                ))}
              </div>
            )}
          </Panel>
        )
      ) : filteredItems.length > 0 ? (
        <Panel className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Deadline</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Task</th>
                  <th className="px-4 py-3">Period</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((item) => (
                  <tr
                    key={`${item.clientKey}|${item.pid}|${item.taskId}`}
                    onClick={() => setSelectedClientKey(item.clientKey)}
                    className="cursor-pointer transition hover:bg-slate-50"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <CalendarClock className="size-3.5 text-slate-400" />
                        <span className="font-mono font-medium text-slate-800">{formatShortDate(item.due)}</span>
                        {renderDueBadge(item.due)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="mr-2 font-mono text-slate-500">{item.kd}</span>
                      <span className="font-semibold text-slate-900">{item.clientName}</span>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">{item.task}</td>
                    <td className="px-4 py-3 text-slate-600">{item.plbl}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : (
        <Panel className="flex flex-col items-center justify-center gap-2 py-12 text-center">
          <Clock className="size-8 text-slate-300" />
          <p className="text-sm font-medium text-slate-700">Nothing open in this selection.</p>
          <p className="text-xs text-slate-500">Try switching to “All open” or clearing the search filter.</p>
        </Panel>
      )}
    </div>
  );
}