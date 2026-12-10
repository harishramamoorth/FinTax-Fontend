'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Link2,
  Mail,
  RefreshCw,
  Search,
  ShieldCheck,
  UploadCloud,
  Wallet,
  X,
} from 'lucide-react';
import { Button, Panel } from '@/components/ui/primitives';
import StatementUploadWizard from '../../../client/components/StatementUploadWizard';
import { formatMoneyLocale, maskIban } from '@/lib/ibanAndCurrency';
import {
  bulkRequestMissingDocuments,
  decideSuggestedMatch,
  editTransactionRow,
  downloadAdminMoneyExport,
  fetchAdminClientBookkeepingFile,
  fetchAdminClientBookkeepingRecords,
  fetchAdminClientMoneyDetail,
  fetchAdminMoneyClients,
  manualMatchTransaction,
  markTransactionExplained,
  requestMissingDocumentForAlert,
  type AdminClientBookkeepingRecord,
  type AdminClientMoneyDetail,
  type AdminMoneyClientSummary,
  type ClientHealthStatus,
  type MoneyTransactionItem,
} from '@/services/moneyTracking';
import { getBackendBaseUrl } from '@/services/driveFiles';

function healthBadge(health: ClientHealthStatus) {
  switch (health) {
    case 'healthy':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
          <CheckCircle2 className="size-3" /> All Matched
        </span>
      );
    case 'needs_attention':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
          <AlertTriangle className="size-3" /> Check Mismatch
        </span>
      );
    case 'critical':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
          <AlertTriangle className="size-3" /> Action Needed
        </span>
      );
    case 'waiting':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 border border-sky-200 px-2.5 py-0.5 text-[11px] font-bold text-sky-700">
          <Clock className="size-3" /> Waiting for Upload
        </span>
      );
    case 'no_data':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
          No Uploads Yet
        </span>
      );
  }
}

function txStatusBadge(status: MoneyTransactionItem['status']) {
  if (status === 'matched') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
        ✓ Matched
      </span>
    );
  }
  if (status === 'partial') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-bold text-amber-700">
        ◑ Partial
      </span>
    );
  }
  if (status === 'pending') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[10px] font-bold text-slate-600">
        ○ Pending
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[10px] font-bold text-rose-700">
      ! Needs Receipt
    </span>
  );
}

export default function AdminMoneyTrackingPage({ adminName = 'Admin' }: { adminName?: string }) {
  const [clients, setClients] = useState<AdminMoneyClientSummary[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminClientMoneyDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Master Table Filters
  const [clientSearch, setClientSearch] = useState('');
  const [healthFilter, setHealthFilter] = useState<string>('all');
  const [masterMonth, setMasterMonth] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'priority' | 'unexplained' | 'alerts'>('priority');

  // Detail Tabs & Filters
  const [detailTab, setDetailTab] = useState<
    'overview' | 'statements' | 'transactions' | 'documents' | 'client_bookkeeping' | 'alerts'
  >('overview');
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [filterIban, setFilterIban] = useState<string>('all');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [txSearch, setTxSearch] = useState<string>('');
  const [unlinkedDocsOnly, setUnlinkedDocsOnly] = useState<boolean>(false);

  // Side Panel & Selection
  const [activeTxId, setActiveTxId] = useState<string | null>(null);
  const [selectedTxIds, setSelectedTxIds] = useState<string[]>([]);

  // Modals / Inline Actions
  const [explainTx, setExplainTx] = useState<MoneyTransactionItem | null>(null);
  const [explainNote, setExplainNote] = useState<string>('');
  const [matchTx, setMatchTx] = useState<MoneyTransactionItem | null>(null);
  const [matchDocId, setMatchDocId] = useState<string>('');
  const [matchAmount, setMatchAmount] = useState<string>('');
  const [editTx, setEditTx] = useState<MoneyTransactionItem | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editIn, setEditIn] = useState('');
  const [editOut, setEditOut] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadModalType, setUploadModalType] = useState<'bank' | 'cash'>('bank');
  const [clientBookkeeping, setClientBookkeeping] = useState<AdminClientBookkeepingRecord[]>([]);
  const [clientBookkeepingLoading, setClientBookkeepingLoading] = useState(false);
  const [clientBookkeepingError, setClientBookkeepingError] = useState<string | null>(null);
  const [downloadingClientFileId, setDownloadingClientFileId] = useState<string | null>(null);

  const loadClients = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchAdminMoneyClients(masterMonth);
      setClients(list);
    } catch (err: any) {
      setError(err?.message || 'Failed to load client money tracking.');
    } finally {
      setLoading(false);
    }
  };

  const loadClientDetail = async (cid: string) => {
    setDetailLoading(true);
    setError(null);
    try {
      const data = await fetchAdminClientMoneyDetail(cid, {
        month: filterMonth,
        iban: filterIban,
        type: filterType,
        status: filterStatus,
      });
      setDetail(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to load client detail.');
    } finally {
      setDetailLoading(false);
    }
  };

  const loadClientBookkeeping = async (cid: string) => {
    setClientBookkeepingLoading(true);
    setClientBookkeepingError(null);
    try {
      setClientBookkeeping(await fetchAdminClientBookkeepingRecords(cid));
    } catch (err) {
      setClientBookkeepingError(
        err instanceof Error ? err.message : 'Failed to load client bookkeeping submissions.',
      );
    } finally {
      setClientBookkeepingLoading(false);
    }
  };

  const downloadClientBookkeepingFile = async (fileId: string, fileName?: string) => {
    setDownloadingClientFileId(fileId);
    setClientBookkeepingError(null);
    try {
      const blob = await fetchAdminClientBookkeepingFile(fileId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName || 'client-bookkeeping-file';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setClientBookkeepingError(err instanceof Error ? err.message : 'Failed to download client file.');
    } finally {
      setDownloadingClientFileId(null);
    }
  };

  const downloadMoneyReport = async (format: 'xlsx' | 'pdf') => {
    setError(null);
    try {
      await downloadAdminMoneyExport(selectedClientId, filterMonth, format);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download money report.');
    }
  };

  useEffect(() => {
    void loadClients();
  }, [masterMonth]);

  useEffect(() => {
    if (selectedClientId) void loadClientDetail(selectedClientId);
  }, [selectedClientId, filterMonth, filterIban, filterType, filterStatus]);

  useEffect(() => {
    if (selectedClientId) void loadClientBookkeeping(selectedClientId);
  }, [selectedClientId]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    const list = clients.filter((c) => {
      if (healthFilter !== 'all' && c.health !== healthFilter) return false;
      if (q && !c.company_name.toLowerCase().includes(q) && !c.client_id.toLowerCase().includes(q)) return false;
      return true;
    });
    if (sortBy === 'unexplained') {
      return [...list].sort((a, b) => Number(b.unexplained) - Number(a.unexplained));
    }
    if (sortBy === 'alerts') {
      return [...list].sort((a, b) => b.open_alerts - a.open_alerts);
    }
    return list;
  }, [clients, clientSearch, healthFilter, sortBy]);

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return (detail?.transactions || []).filter((t) => {
      if (q && !t.description.toLowerCase().includes(q) && !t.counterparty.toLowerCase().includes(q) && !t.date.includes(q)) {
        return false;
      }
      return true;
    });
  }, [detail, txSearch]);

  const filteredClientBookkeeping = useMemo(
    () =>
      clientBookkeeping.filter(
        (record) => filterMonth === 'all' || !record.data.period || record.data.period === filterMonth,
      ),
    [clientBookkeeping, filterMonth],
  );

  const activeTx = useMemo(
    () => (detail?.transactions || []).find((t) => t.id === activeTxId) || null,
    [detail, activeTxId],
  );

  const availableIbans = useMemo(() => {
    const s = new Set<string>();
    (detail?.statements || []).forEach((st) => st.iban && s.add(st.iban));
    return Array.from(s).sort();
  }, [detail]);

  const handleExplainSubmit = async () => {
    if (!explainTx || !explainNote.trim() || !selectedClientId) return;
    setActionBusy(true);
    try {
      await markTransactionExplained(explainTx.id, explainNote.trim(), adminName);
      setNotice(`Marked transaction as explained (${explainNote.trim()}).`);
      setExplainTx(null);
      setExplainNote('');
      await loadClientDetail(selectedClientId);
      await loadClients();
    } catch (err: any) {
      setError(err?.message || 'Could not mark transaction as explained.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleEditTxSubmit = async () => {
    if (!editTx || !selectedClientId) return;
    setActionBusy(true);
    try {
      await editTransactionRow(editTx.id, {
        date: editDate,
        description: editDesc,
        amount_in: editIn,
        amount_out: editOut,
        actor_name: adminName,
      });
      setNotice('Transaction row updated and logged to audit trail.');
      setEditTx(null);
      await loadClientDetail(selectedClientId);
      await loadClients();
    } catch (err: any) {
      setError(err?.message || 'Failed to update transaction.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleManualMatchSubmit = async () => {
    if (!matchTx || !matchDocId || !selectedClientId) return;
    setActionBusy(true);
    try {
      await manualMatchTransaction(matchTx.id, matchDocId, matchAmount.trim() || undefined, adminName);
      setNotice('Transaction manually matched to document.');
      setMatchTx(null);
      setMatchDocId('');
      setMatchAmount('');
      await loadClientDetail(selectedClientId);
      await loadClients();
    } catch (err: any) {
      setError(err?.message || 'Manual match failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleDecideSuggested = async (matchId: string, decision: 'confirm' | 'reject') => {
    if (!selectedClientId) return;
    setActionBusy(true);
    try {
      await decideSuggestedMatch(matchId, decision, adminName);
      setNotice(`Suggested match ${decision === 'confirm' ? 'accepted' : 'rejected'}.`);
      await loadClientDetail(selectedClientId);
      await loadClients();
    } catch (err: any) {
      setError(err?.message || 'Failed to update suggested match.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleRequestMissingDoc = async (alertId: string) => {
    setActionBusy(true);
    try {
      const res = await requestMissingDocumentForAlert(alertId, '', adminName);
      setNotice(`Missing document request sent to client: ${res.message_sent}`);
      if (selectedClientId) await loadClientDetail(selectedClientId);
    } catch (err: any) {
      setError(err?.message || 'Failed to send missing document request.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleBulkRequest = async () => {
    if (!selectedClientId || selectedTxIds.length === 0) return;
    setActionBusy(true);
    try {
      const res = await bulkRequestMissingDocuments(selectedClientId, selectedTxIds, '', adminName);
      setNotice(`Sent missing document request for ${res.count} transaction(s).`);
      setSelectedTxIds([]);
      await loadClientDetail(selectedClientId);
    } catch (err: any) {
      setError(err?.message || 'Bulk request failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const backendBase = getBackendBaseUrl();

  const masterStats = useMemo(() => {
    const active = clients.filter((c) => c.statements_count > 0).length;
    const attention = clients.filter((c) => c.health === 'critical' || c.health === 'needs_attention').length;
    const openAlerts = clients.reduce((sum, c) => sum + c.open_alerts, 0);
    const totalUnexplained = clients.reduce((sum, c) => sum + (Number(c.unexplained) || 0), 0);
    const primaryCurrency = clients.find((c) => c.statements_count > 0)?.currency || 'EUR';
    return { active, attention, openAlerts, totalUnexplained, primaryCurrency };
  }, [clients]);

  const txStatusCounts = useMemo(() => {
    const txs = detail?.transactions || [];
    return {
      all: txs.length,
      unmatched: txs.filter((t) => t.status === 'unmatched').length,
      partial: txs.filter((t) => t.status === 'partial').length,
      matched: txs.filter((t) => t.status === 'matched').length,
      pending: txs.filter((t) => t.status === 'pending').length,
      suggested: txs.filter((t) => t.suggested_matches.length > 0).length,
    };
  }, [detail]);

  // ==================== MASTER VIEW ====================
  if (!selectedClientId) {
    return (
      <div className="space-y-4">
        {/* Practice-Wide Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Panel className="p-4">
            <span className="text-[11px] font-medium text-muted">Clients with Uploads</span>
            <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
              {masterStats.active} <span className="text-xs font-normal text-muted">of {clients.length}</span>
            </p>
            <p className="mt-0.5 text-[11px] text-muted">Sent bank or cash statements</p>
          </Panel>
          <Panel className="p-4">
            <span className="text-[11px] font-medium text-muted">Need Your Review</span>
            <p className={`mt-1 text-2xl font-bold tabular-nums ${masterStats.attention > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
              {masterStats.attention}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">Missing receipts or mismatches</p>
          </Panel>
          <Panel className="p-4">
            <span className="text-[11px] font-medium text-muted">Missing Receipts</span>
            <p className={`mt-1 text-2xl font-bold tabular-nums ${masterStats.totalUnexplained > 0 ? 'text-rose-700' : 'text-slate-900'}`}>
              {formatMoneyLocale(masterStats.totalUnexplained, masterStats.primaryCurrency)}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">Spending without a linked receipt</p>
          </Panel>
          <Panel className="p-4">
            <span className="text-[11px] font-medium text-muted">Open Issues</span>
            <p className={`mt-1 text-2xl font-bold tabular-nums ${masterStats.openAlerts > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
              {masterStats.openAlerts}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">Alerts waiting for follow-up</p>
          </Panel>
        </div>

        {/* Filter & Search Bar */}
        <Panel className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-2xl bg-[#13332B] text-white">
                <Wallet className="size-5" />
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900">Money Tracking — Clients</h2>
                <p className="text-xs text-muted">
                  Clients needing attention appear first. Click any client to check money in, money out, and missing receipts.
                </p>
              </div>
            </div>
            <Button size="sm" variant="outline" icon={<RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />} onClick={loadClients}>
              Refresh
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t hairline">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {[
                { id: 'all', label: `All (${clients.length})` },
                { id: 'critical', label: `Action Needed (${clients.filter((c) => c.health === 'critical').length})` },
                { id: 'needs_attention', label: `Check Mismatch (${clients.filter((c) => c.health === 'needs_attention').length})` },
                { id: 'healthy', label: `All Matched (${clients.filter((c) => c.health === 'healthy').length})` },
                { id: 'no_data', label: `No Uploads (${clients.filter((c) => c.health === 'no_data').length})` },
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setHealthFilter(pill.id)}
                  className={`min-h-[34px] rounded-full px-3 py-1 font-semibold transition ${
                    healthFilter === pill.id
                      ? 'bg-[#13332B] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs w-full sm:w-auto">
              <label className="relative flex-1 sm:w-52">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted" />
                <input
                  type="text"
                  value={clientSearch}
                  onChange={(e) => setClientSearch(e.target.value)}
                  placeholder="Search client name..."
                  className="h-9 w-full rounded-xl border hairline bg-white pl-8 pr-3"
                />
              </label>
              <input
                type="month"
                value={masterMonth === 'all' ? '' : masterMonth}
                onChange={(e) => setMasterMonth(e.target.value || 'all')}
                className="h-9 rounded-xl border hairline bg-white px-3"
                title="Filter by month"
              />
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} className="h-9 rounded-xl border hairline bg-white px-3">
                <option value="priority">Priority First</option>
                <option value="unexplained">Highest Missing Receipts</option>
                <option value="alerts">Most Open Issues</option>
              </select>
            </div>
          </div>
        </Panel>

        {error && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-800">{error}</div>
        )}

        {/* Client Cards */}
        <div className="space-y-5">
          {loading ? (
            <Panel className="p-8 text-center text-xs text-muted">Loading client money tracking...</Panel>
          ) : filteredClients.length === 0 ? (
            <Panel className="p-8 text-center text-xs text-muted">No clients match your filter.</Panel>
          ) : (
            (() => {
              const activeClients = filteredClients.filter((c) => c.statements_count > 0);
              const waitingClients = filteredClients.filter((c) => c.statements_count === 0);
              const renderClientCard = (c: AdminMoneyClientSummary) => {
                const hasActivity = c.statements_count > 0;
                return (
                  <Panel
                    key={c.client_id}
                    onClick={() => {
                      setFilterMonth(masterMonth);
                      setFilterIban('all');
                      setFilterType('all');
                      setFilterStatus('all');
                      setDetailTab('overview');
                      setActiveTxId(null);
                      setSelectedClientId(c.client_id);
                    }}
                    className={`p-4 sm:p-5 cursor-pointer transition hover:shadow-md ${
                      c.health === 'critical' ? 'border-rose-200/90 hover:border-rose-300' : 'hover:border-emerald-300'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-slate-900">{c.company_name}</h3>
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                            {c.client_id}
                          </span>
                          {healthBadge(c.health)}
                          {c.open_alerts > 0 && (
                            <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              {c.open_alerts} {c.open_alerts === 1 ? 'issue' : 'issues'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted">
                          {hasActivity
                            ? `${c.statements_count} statement${c.statements_count === 1 ? '' : 's'} · ${c.accounts_count} account${c.accounts_count === 1 ? '' : 's'} · Last upload ${c.last_upload_at ? c.last_upload_at.slice(0, 10) : '—'}`
                            : 'Waiting for client to upload their first bank or cash statement'}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-5 items-center text-xs">
                        <div>
                          <span className="block text-[10px] text-muted">Money In</span>
                          <span className="font-mono font-bold text-emerald-700 tabular-nums">
                            {formatMoneyLocale(c.total_in, c.currency)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-muted">Money Out</span>
                          <span className="font-mono font-bold text-slate-900 tabular-nums">
                            {formatMoneyLocale(c.total_out, c.currency)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-muted">Missing Receipts</span>
                          <span className={`font-mono font-bold tabular-nums ${Number(c.unexplained) > 0 ? 'text-rose-700' : 'text-slate-600'}`}>
                            {formatMoneyLocale(c.unexplained, c.currency)}
                          </span>
                        </div>
                        <div className="min-w-[100px]">
                          <div className="flex items-center justify-between text-[10px] text-muted mb-1">
                            <span>Matched</span>
                            <span className="font-bold text-slate-900">{c.documented_pct}%</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full ${c.documented_pct >= 90 ? 'bg-emerald-600' : c.documented_pct > 0 ? 'bg-blue-600' : 'bg-slate-300'}`}
                              style={{ width: `${Math.min(100, c.documented_pct)}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 flex justify-end">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                            hasActivity
                              ? 'bg-[#13332B] text-white hover:bg-[#1a4439]'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {hasActivity ? 'Review Client' : 'Open Client'} <ChevronRight className="size-3.5" />
                        </span>
                      </div>
                    </div>
                  </Panel>
                );
              };

              return (
                <>
                  {activeClients.length > 0 && (
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-1">
                        Active Clients with Statements ({activeClients.length})
                      </p>
                      <div className="space-y-2.5">{activeClients.map(renderClientCard)}</div>
                    </div>
                  )}
                  {waitingClients.length > 0 && (
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-1">
                        Clients Waiting for First Upload ({waitingClients.length})
                      </p>
                      <div className="space-y-2.5">{waitingClients.map(renderClientCard)}</div>
                    </div>
                  )}
                </>
              );
            })()
          )}
        </div>
      </div>
    );
  }

  // ==================== DETAIL VIEW ====================
  const companyLabel = clients.find((c) => c.client_id === selectedClientId)?.company_name || selectedClientId;

  return (
    <div className="space-y-4">
      <Panel className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setSelectedClientId(null)}
              className="inline-flex min-h-[34px] items-center gap-1 font-bold text-[#1E7A4F] hover:underline"
            >
              <ArrowLeft className="size-3.5" /> All Clients
            </button>
            <ChevronRight className="size-3.5 text-slate-400" />
            <select
              value={selectedClientId}
              onChange={(e) => {
                setActiveTxId(null);
                setSelectedTxIds([]);
                setSelectedClientId(e.target.value);
              }}
              aria-label="Switch client"
              className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-bold text-slate-900"
            >
              {clients.map((c) => (
                <option key={c.client_id} value={c.client_id}>
                  {c.company_name} ({c.client_id})
                </option>
              ))}
            </select>
            {detail && healthBadge(detail.health)}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="primary"
              icon={<UploadCloud className="size-3.5" />}
              onClick={() => {
                setUploadModalType('bank');
                setUploadModalOpen(true);
              }}
            >
              Upload Statement
            </Button>
            <button
              type="button"
              onClick={() => void downloadMoneyReport('xlsx')}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
            >
              <FileSpreadsheet className="size-3.5" /> Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => void downloadMoneyReport('pdf')}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800 hover:bg-blue-100"
            >
              <FileText className="size-3.5" /> PDF Report
            </button>
            <Button
              size="sm"
              variant="outline"
              icon={<RefreshCw className={`size-3.5 ${detailLoading ? 'animate-spin' : ''}`} />}
              onClick={() => {
                void loadClientDetail(selectedClientId);
                void loadClientBookkeeping(selectedClientId);
              }}
            >
              Refresh
            </Button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t hairline text-xs">
          <select value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)} className="h-9 rounded-xl border hairline bg-white px-3">
            <option value="all">All Months</option>
            {(detail?.all_months || []).map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <select value={filterIban} onChange={(e) => setFilterIban(e.target.value)} className="h-9 rounded-xl border hairline bg-white px-3">
            <option value="all">All IBANs</option>
            {availableIbans.map((ib) => <option key={ib} value={ib}>{maskIban(ib)}</option>)}
          </select>
          <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="h-9 rounded-xl border hairline bg-white px-3">
            <option value="all">Bank &amp; Cash</option>
            <option value="bank">Bank Only</option>
            <option value="cash">Cash Only</option>
          </select>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="h-9 rounded-xl border hairline bg-white px-3">
            <option value="all">All Statuses</option>
            <option value="matched">Matched</option>
            <option value="partial">Partial</option>
            <option value="unmatched">Unmatched</option>
            <option value="pending">Pending</option>
          </select>
        </div>

        {/* Detail Navigation Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t hairline text-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'statements', label: `Statements (${detail?.statements.length ?? 0})` },
            { id: 'transactions', label: `Transactions (${detail?.transactions.length ?? 0})` },
            { id: 'documents', label: `Receipts & Invoices (${detail?.documents.length ?? 0})` },
            { id: 'client_bookkeeping', label: `Client Bookkeeping (${filteredClientBookkeeping.length})` },
            { id: 'alerts', label: `Issues & Log (${detail?.alerts.length ?? 0})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setDetailTab(t.id as any)}
              className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-xl px-3 py-1.5 font-bold transition ${
                detailTab === t.id ? 'bg-[#13332B] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </Panel>

      {notice && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)}><X className="size-3.5" /></button>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">{error}</div>
      )}

      {detailLoading || !detail ? (
        <Panel className="p-8 text-center text-xs text-muted">Loading client money tracking data...</Panel>
      ) : (
        <>
          {/* Statement Mismatch Warning */}
          {detail.alerts.some(
            (a) =>
              !a.resolved &&
              (a.type === 'balance_mismatch' || a.type === 'balance_continuity' || a.type === 'iban_mismatch'),
          ) && (
            <div className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3.5 text-xs text-rose-950 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-rose-800">
                  <AlertTriangle className="size-4 shrink-0" />
                  <span>Statement Balance or Continuity Mismatch Detected</span>
                </div>
                <Button size="sm" variant="outline" onClick={() => setDetailTab('statements')}>
                  Inspect Statements
                </Button>
              </div>
              <div className="space-y-1.5">
                {detail.alerts
                  .filter(
                    (a) =>
                      !a.resolved &&
                      (a.type === 'balance_mismatch' || a.type === 'balance_continuity' || a.type === 'iban_mismatch'),
                  )
                  .map((al) => (
                    <div key={al.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/80 border border-rose-200 px-3 py-2">
                      <span className="font-medium text-rose-900">{al.message}</span>
                      <Button size="sm" variant="outline" icon={<Mail className="size-3" />} onClick={() => void handleRequestMissingDoc(al.id)}>
                        Request Corrected Statement
                      </Button>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Guided Workflow Next-Step Banner */}
          <div
            className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
              detail.summary.progress_pct >= 100 && detail.alerts.every((a) => a.resolved)
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                : 'border-blue-200 bg-blue-50/70 text-slate-800'
            }`}
          >
            <div className="space-y-0.5">
              <p className="font-bold">
                {detail.summary.progress_pct >= 100 && detail.alerts.every((a) => a.resolved)
                  ? 'Reconciliation Complete — Ready to Export'
                  : detail.transactions.length === 0
                    ? 'Next Step: Waiting for client bank or cash statements'
                    : detail.documents.length === 0
                      ? `Next Step: ${txStatusCounts.unmatched} unmatched transaction(s) — Review ledger, mark known items Explained, or request receipts`
                      : `Next Step: ${txStatusCounts.suggested > 0 ? `${txStatusCounts.suggested} suggested match(es) ready · ` : ''}${txStatusCounts.unmatched} unmatched transaction(s) remaining`}
              </p>
              <p className="text-[11px] text-muted">
                {detail.statements.length} statement(s) · {detail.transactions.length} transaction(s) · {detail.documents.length} supporting document(s) · {detail.alerts.filter((a) => !a.resolved).length} open alert(s)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {txStatusCounts.unmatched > 0 && (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    setFilterStatus('unmatched');
                    setDetailTab('transactions');
                  }}
                >
                  Review Unmatched ({txStatusCounts.unmatched})
                </Button>
              )}
              {detail.alerts.some((a) => !a.resolved) && (
                <Button size="sm" variant="outline" onClick={() => setDetailTab('alerts')}>
                  View Alerts ({detail.alerts.filter((a) => !a.resolved).length})
                </Button>
              )}
            </div>
          </div>

          {/* Header KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <Panel className="p-3.5">
              <span className="text-[11px] text-muted">Money In</span>
              <p className="mt-1 text-lg font-bold text-emerald-700 tabular-nums">+{formatMoneyLocale(detail.summary.total_in, detail.currency)}</p>
            </Panel>
            <Panel className="p-3.5">
              <span className="text-[11px] text-muted">Money Out</span>
              <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">{formatMoneyLocale(detail.summary.total_out, detail.currency)}</p>
            </Panel>
            <Panel className="p-3.5">
              <span className="text-[11px] text-muted">Receipts Matched</span>
              <p className="mt-1 text-lg font-bold text-blue-700 tabular-nums">{formatMoneyLocale(detail.summary.documented, detail.currency)}</p>
            </Panel>
            <Panel className="p-3.5">
              <span className="text-[11px] text-muted">Missing Receipts</span>
              <p className="mt-1 text-lg font-bold text-rose-700 tabular-nums">{formatMoneyLocale(detail.summary.unexplained, detail.currency)}</p>
            </Panel>
            <Panel className="p-3.5 col-span-2 sm:col-span-1">
              <span className="text-[11px] text-muted">Completion</span>
              <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">{detail.summary.progress_pct}%</p>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full bg-emerald-600" style={{ width: `${Math.min(100, detail.summary.progress_pct)}%` }} />
              </div>
            </Panel>
          </div>

          {/* TAB 1: OVERVIEW */}
          {detailTab === 'overview' && (
            <div className="space-y-4">
              {/* Bank vs Cash Breakdown + Reconciliation & Missing Value Breakdown */}
              {(() => {
                const cur = detail.statements[0]?.currency || 'EUR';
                const bankStmtIds = new Set(detail.statements.filter((s) => s.type === 'bank').map((s) => s.id));
                const cashStmtIds = new Set(detail.statements.filter((s) => s.type === 'cash').map((s) => s.id));
                const bankTx = detail.transactions.filter((t) => bankStmtIds.has(t.statement_id));
                const cashTx = detail.transactions.filter((t) => cashStmtIds.has(t.statement_id));

                const sumIn = (txs: typeof detail.transactions) => txs.reduce((s, t) => s + Number(t.amount_in || 0), 0);
                const sumOut = (txs: typeof detail.transactions) => txs.reduce((s, t) => s + Number(t.amount_out || 0), 0);

                const bankIn = sumIn(bankTx);
                const bankOut = sumOut(bankTx);
                const cashIn = sumIn(cashTx);
                const cashOut = sumOut(cashTx);

                const bankMismatches = detail.statements.filter((s) => s.type === 'bank' && s.balance_status === 'mismatch').length;
                const cashMismatches = detail.statements.filter((s) => s.type === 'cash' && s.balance_status === 'mismatch').length;

                const statusGroups = ['matched', 'partial', 'unmatched', 'pending', 'explained'].map((st) => {
                  const txs = detail.transactions.filter((t) => t.status === st);
                  return {
                    status: st,
                    count: txs.length,
                    totalOut: sumOut(txs),
                    totalIn: sumIn(txs),
                  };
                }).filter((g) => g.count > 0);

                return (
                  <div className="grid gap-4 lg:grid-cols-2">
                    <Panel className="p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900">Bank vs Cash Breakdown</h3>
                        <span className="text-[11px] text-slate-500">Where money & mismatches are</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
                          <div className="flex items-center justify-between font-bold text-slate-900">
                            <span>Bank</span>
                            {bankMismatches > 0 && (
                              <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] text-rose-700">
                                {bankMismatches} diff
                              </span>
                            )}
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">In:</span>
                            <span className="font-mono font-bold text-emerald-700">+{formatMoneyLocale(bankIn, cur)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Out:</span>
                            <span className="font-mono font-bold text-rose-700">-{formatMoneyLocale(bankOut, cur)}</span>
                          </div>
                          <div className="flex justify-between border-t border-slate-200 pt-1">
                            <span className="text-slate-600 font-semibold">Net:</span>
                            <span className="font-mono font-extrabold text-slate-900">{formatMoneyLocale(bankIn - bankOut, cur)}</span>
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
                          <div className="flex items-center justify-between font-bold text-slate-900">
                            <span>Cash</span>
                            {cashMismatches > 0 && (
                              <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] text-rose-700">
                                {cashMismatches} diff
                              </span>
                            )}
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">In:</span>
                            <span className="font-mono font-bold text-emerald-700">+{formatMoneyLocale(cashIn, cur)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Out:</span>
                            <span className="font-mono font-bold text-rose-700">-{formatMoneyLocale(cashOut, cur)}</span>
                          </div>
                          <div className="flex justify-between border-t border-slate-200 pt-1">
                            <span className="text-slate-600 font-semibold">Net:</span>
                            <span className="font-mono font-extrabold text-slate-900">{formatMoneyLocale(cashIn - cashOut, cur)}</span>
                          </div>
                        </div>
                      </div>
                    </Panel>

                    <Panel className="p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900">Reconciliation & Missing Value Breakdown</h3>
                        <button
                          type="button"
                          onClick={() => setDetailTab('transactions')}
                          className="text-xs font-bold text-emerald-700 hover:underline"
                        >
                          Open ledger →
                        </button>
                      </div>
                      <div className="space-y-2 text-xs">
                        {statusGroups.map((g) => (
                          <div key={g.status} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2">
                            <div className="flex items-center gap-2">
                              <span className="capitalize font-bold text-slate-800">{g.status}</span>
                              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                                {g.count} tx
                              </span>
                            </div>
                            <div className="font-mono text-[11px] space-x-3">
                              <span className="text-emerald-700">+{formatMoneyLocale(g.totalIn, cur)}</span>
                              <span className="text-rose-700">-{formatMoneyLocale(g.totalOut, cur)}</span>
                            </div>
                          </div>
                        ))}
                        {statusGroups.length === 0 && (
                          <div className="text-slate-500 py-4 text-center">No transactions recorded yet.</div>
                        )}
                      </div>
                    </Panel>
                  </div>
                );
              })()}

              <div className="grid gap-4 lg:grid-cols-2">
              <Panel className="p-4 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Monthly Money Flow (In vs Out)</h3>
                {detail.monthly_flow.length === 0 ? (
                  <p className="text-xs text-muted">No statements yet. Send a reminder to the client.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {detail.monthly_flow.map((m) => (
                      <div key={m.month} className="rounded-xl border hairline p-2.5 flex items-center justify-between">
                        <span className="font-mono font-bold">{m.month}</span>
                        <div className="flex gap-4 font-mono tabular-nums">
                          <span className="text-emerald-700">+{formatMoneyLocale(m.total_in, detail.currency)}</span>
                          <span className="text-rose-700">-{formatMoneyLocale(m.total_out, detail.currency)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>

              <Panel className="p-4 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Top Spending Counterparties</h3>
                {detail.top_counterparties.length === 0 ? (
                  <p className="text-xs text-muted">No outgoing transactions recorded yet.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {detail.top_counterparties.map((cp) => (
                      <div key={cp.name} className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                        <span className="font-medium text-slate-800 truncate pr-2">{cp.name}</span>
                        <span className="font-mono font-bold text-slate-900 tabular-nums">{formatMoneyLocale(cp.total_out, detail.currency)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>

              <Panel className="p-4 space-y-3 lg:col-span-2">
                <h3 className="text-sm font-bold text-slate-900">Alerts (Ordered by Severity)</h3>
                {detail.alerts.length === 0 ? (
                  <p className="text-xs text-emerald-700">No open alerts for this client.</p>
                ) : (
                  <div className="space-y-2">
                    {detail.alerts.map((al) => (
                      <div key={al.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border hairline bg-slate-50 px-3 py-2 text-xs">
                        <div>
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold mr-2 ${al.severity === 'red' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>
                            {al.type}
                          </span>
                          <span className="font-medium text-slate-900">{al.message}</span>
                        </div>
                        {!al.resolved && (
                          <Button size="sm" variant="outline" icon={<Mail className="size-3" />} onClick={() => void handleRequestMissingDoc(al.id)}>
                            Request missing document
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Panel>
            </div>
            </div>
          )}

          {/* TAB 2: STATEMENTS */}
          {detailTab === 'statements' && (
            <div className="space-y-4">
              {detail.accounts.length > 0 && detail.all_months.length > 0 && (
                <Panel className="p-4 space-y-2">
                  <h3 className="text-sm font-bold text-slate-900">Expected Statements Checklist (Account × Month)</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b hairline">
                        <tr>
                          <th className="px-3 py-2">Account</th>
                          {detail.all_months.map((m) => <th key={m} className="px-3 py-2 text-center font-mono">{m}</th>)}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {detail.accounts.map((acc) => (
                          <tr key={acc.id}>
                            <td className="px-3 py-2 font-medium">
                              {acc.type === 'bank' ? `${acc.bank_name} · ${maskIban(acc.iban)}` : `${acc.cash_method} · ${acc.custodian}`}
                            </td>
                            {detail.all_months.map((m) => {
                              const found = detail.statements.some((s) => s.account_id === acc.id && s.month === m);
                              return (
                                <td key={m} className="px-3 py-2 text-center font-bold">
                                  {found ? <span className="text-emerald-700">✓</span> : <span className="text-rose-600">✗</span>}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Panel>
              )}

              {/* Client-wise Money In / Money Out / Remaining / Mistakes Summary */}
              {(() => {
                const moneyIn = detail.transactions
                  .reduce((sum, t) => sum + Number(t.amount_in || 0), 0);
                const moneyOut = detail.transactions
                  .reduce((sum, t) => sum + Number(t.amount_out || 0), 0);
                const remaining = moneyIn - moneyOut;
                const mismatchCount = detail.statements.filter((s) => s.balance_status === 'mismatch').length;
                const unmatchedCount = detail.transactions.filter((t) => t.status === 'unmatched').length;
                const cur = detail.statements[0]?.currency || 'EUR';
                return (
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <Panel className="p-3.5 border-emerald-200 bg-emerald-50/50">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Money In</div>
                      <div className="mt-1 text-lg font-extrabold font-mono text-emerald-900">
                        +{formatMoneyLocale(moneyIn, cur)}
                      </div>
                    </Panel>
                    <Panel className="p-3.5 border-rose-200 bg-rose-50/50">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-rose-700">Money Out</div>
                      <div className="mt-1 text-lg font-extrabold font-mono text-rose-900">
                        -{formatMoneyLocale(moneyOut, cur)}
                      </div>
                    </Panel>
                    <Panel className="p-3.5 border-slate-200 bg-white">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">Remaining (Net)</div>
                      <div className={`mt-1 text-lg font-extrabold font-mono ${remaining >= 0 ? 'text-slate-900' : 'text-rose-700'}`}>
                        {formatMoneyLocale(remaining, cur)}
                      </div>
                    </Panel>
                    <Panel className={`p-3.5 ${mismatchCount + unmatchedCount > 0 ? 'border-amber-300 bg-amber-50/60' : 'border-emerald-200 bg-emerald-50/40'}`}>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-700">Mistakes / Unmatched</div>
                      <div className="mt-1 text-sm font-extrabold text-slate-900">
                        {mismatchCount} statement diff · {unmatchedCount} unmatched
                      </div>
                    </Panel>
                  </div>
                );
              })()}

              <Panel className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-muted border-b hairline">
                      <tr>
                        <th className="px-4 py-2.5">Type</th>
                        <th className="px-4 py-2.5">Bank / Cash Method</th>
                        <th className="px-4 py-2.5">IBAN / Custodian</th>
                        <th className="px-4 py-2.5">Period</th>
                        <th className="px-4 py-2.5 text-right">Opening</th>
                        <th className="px-4 py-2.5 text-right">Closing</th>
                        <th className="px-4 py-2.5">Balance Check</th>
                        <th className="px-4 py-2.5">Source</th>
                        <th className="px-4 py-2.5">File</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detail.statements.map((st) => (
                        <tr key={st.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 uppercase font-bold text-[10px]">{st.type}</td>
                          <td className="px-4 py-2.5 font-medium">{st.bank_name || st.cash_method}</td>
                          <td className="px-4 py-2.5 font-mono text-[11px]">{st.iban ? maskIban(st.iban) : st.custodian}</td>
                          <td className="px-4 py-2.5 font-mono text-[11px]">{st.period_from || st.month}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatMoneyLocale(st.opening_balance, st.currency)}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatMoneyLocale(st.closing_balance, st.currency)}</td>
                          <td className="px-4 py-2.5">
                            {st.balance_status === 'verified' ? (
                              <span className="text-emerald-700 font-bold">✓ Balanced</span>
                            ) : st.balance_status === 'mismatch' ? (
                              <span className="text-rose-700 font-bold">✗ Diff {formatMoneyLocale(st.balance_diff, st.currency)}</span>
                            ) : (
                              <span className="text-slate-500">Pending</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 uppercase text-[10px] font-mono">{st.source}</td>
                          <td className="px-4 py-2.5">
                            {st.file_url ? (
                              <a href={`${backendBase}${st.file_url}`} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline inline-flex items-center gap-1">
                                <Download className="size-3" /> File
                              </a>
                            ) : '—'}
                          </td>
                        </tr>
                      ))}
                      {detail.statements.length === 0 && (
                        <tr><td colSpan={9} className="px-4 py-6 text-center text-muted">No statements yet. Send reminder to client.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </div>
          )}

          {/* CLIENT BOOKKEEPING SUBMISSIONS TAB */}
          {detailTab === 'client_bookkeeping' && (
            <section className="space-y-3">
              <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-950">
                Client cash entries and bank/cash statements flow into the reconciliation ledger. Receipt files are available as matching documents; Z-reports and paper pages remain here for office review.
              </div>
              {clientBookkeepingError && (
                <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                  {clientBookkeepingError}
                </div>
              )}
              {clientBookkeepingLoading ? (
                <Panel className="p-8 text-center text-xs text-muted">Loading client bookkeeping submissions...</Panel>
              ) : filteredClientBookkeeping.length === 0 ? (
                <Panel className="p-8 text-center text-xs text-muted">No client bookkeeping entries found for this period.</Panel>
              ) : (
                <div className="space-y-2">
                  {filteredClientBookkeeping.map((record) => {
                    const isAccount = record.record_type === 'bank_account';
                    const group = record.data.document_group || '';
                    const amount = Number(record.data.amount);
                    const fileId = record.data.file_id;
                    const isInLedger = ['bank_statement', 'cash_statement', 'receipt', 'cash_receipt', 'cash_entry'].includes(group);
                    const label = isAccount
                      ? `${record.data.bank_name || 'Bank account'} ···· ${record.data.last4 || '----'}`
                      : ({
                          bank_statement: 'Bank statement',
                          receipt: 'Bank receipt',
                          bank_month_submitted: 'Bank month submitted',
                          cash_statement: 'Cash statement',
                          cash_entry: 'Cash entry',
                          cash_month_submitted: 'Cash month submitted',
                          z_report: 'Cash Z-report',
                          cash_receipt: 'Cash receipt',
                          cash_book_page: 'Cash book page',
                        } as Record<string, string>)[group] || 'Cash bookkeeping submission';

                    return (
                      <Panel key={record.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">{label}</span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                isAccount
                                  ? 'bg-slate-100 text-slate-700'
                                  : isInLedger
                                    ? 'bg-emerald-50 text-emerald-800'
                                    : 'bg-amber-50 text-amber-800'
                              }`}
                            >
                              {isAccount ? 'Account registered' : isInLedger ? 'In Money Tracking' : 'Office review'}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-muted">
                            {record.data.period || new Date(record.created_at).toLocaleDateString()} · {record.data.drive_path || record.status}
                          </p>
                          {record.data.file_name && <p className="mt-1 truncate text-xs text-slate-700">{record.data.file_name}</p>}
                          {record.data.description && <p className="mt-1 text-xs text-slate-700">{record.data.description}</p>}
                          {record.data.notes && <p className="mt-1 text-xs text-slate-600">{record.data.notes}</p>}
                        </div>
                        <div className="flex items-center gap-3">
                          {Number.isFinite(amount) && record.data.amount !== undefined && (
                            <span
                              className={`text-sm font-bold tabular-nums ${
                                record.data.direction === 'expense' ? 'text-rose-700' : 'text-emerald-700'
                              }`}
                            >
                              {record.data.direction === 'expense' ? '−' : '+'}
                              {formatMoneyLocale(Math.abs(amount), detail.currency)}
                            </span>
                          )}
                          {fileId && (
                            <button
                              type="button"
                              disabled={downloadingClientFileId === fileId}
                              onClick={() => void downloadClientBookkeepingFile(fileId, record.data.file_name)}
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-bold text-blue-700 hover:bg-blue-50"
                            >
                              <Download className="size-3.5" />
                              {downloadingClientFileId === fileId ? 'Downloading…' : 'File'}
                            </button>
                          )}
                        </div>
                      </Panel>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB 3: TRANSACTIONS LEDGER + SIDE PANEL */}
          {detailTab === 'transactions' && (
            <div className="grid gap-4 lg:grid-cols-3">
              <div className={activeTx ? 'lg:col-span-2 space-y-3' : 'lg:col-span-3 space-y-3'}>
                <Panel className="p-3 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="relative flex-1 min-w-[200px]">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted" />
                      <input
                        type="text"
                        value={txSearch}
                        onChange={(e) => setTxSearch(e.target.value)}
                        placeholder="Search description, counterparty, date..."
                        className="h-9 w-full rounded-xl border hairline bg-white pl-8 pr-3"
                      />
                    </label>
                    {selectedTxIds.length > 0 && (
                      <Button size="sm" variant="primary" icon={<Mail className="size-3.5" />} onClick={() => void handleBulkRequest()}>
                        Request Missing Docs ({selectedTxIds.length})
                      </Button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { id: 'all', label: `All (${txStatusCounts.all})` },
                      { id: 'unmatched', label: `Unmatched (${txStatusCounts.unmatched})` },
                      { id: 'partial', label: `Partial (${txStatusCounts.partial})` },
                      { id: 'matched', label: `Matched (${txStatusCounts.matched})` },
                      { id: 'pending', label: `Pending (${txStatusCounts.pending})` },
                    ].map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setFilterStatus(st.id)}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                          filterStatus === st.id
                            ? 'bg-[#13332B] text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </Panel>

                {/* Client-wise Money In / Money Out / Remaining / Mistakes Summary */}
              {(() => {
                const moneyIn = detail.transactions
                  .reduce((sum, t) => sum + Number(t.amount_in || 0), 0);
                const moneyOut = detail.transactions
                  .reduce((sum, t) => sum + Number(t.amount_out || 0), 0);
                const remaining = moneyIn - moneyOut;
                const mismatchCount = detail.statements.filter((s) => s.balance_status === 'mismatch').length;
                const unmatchedCount = detail.transactions.filter((t) => t.status === 'unmatched').length;
                const cur = detail.statements[0]?.currency || 'EUR';
                return (
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <Panel className="p-3.5 border-emerald-200 bg-emerald-50/50">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Money In</div>
                      <div className="mt-1 text-lg font-extrabold font-mono text-emerald-900">
                        +{formatMoneyLocale(moneyIn, cur)}
                      </div>
                    </Panel>
                    <Panel className="p-3.5 border-rose-200 bg-rose-50/50">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-rose-700">Money Out</div>
                      <div className="mt-1 text-lg font-extrabold font-mono text-rose-900">
                        -{formatMoneyLocale(moneyOut, cur)}
                      </div>
                    </Panel>
                    <Panel className="p-3.5 border-slate-200 bg-white">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">Remaining (Net)</div>
                      <div className={`mt-1 text-lg font-extrabold font-mono ${remaining >= 0 ? 'text-slate-900' : 'text-rose-700'}`}>
                        {formatMoneyLocale(remaining, cur)}
                      </div>
                    </Panel>
                    <Panel className={`p-3.5 ${mismatchCount + unmatchedCount > 0 ? 'border-amber-300 bg-amber-50/60' : 'border-emerald-200 bg-emerald-50/40'}`}>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-700">Mistakes / Unmatched</div>
                      <div className="mt-1 text-sm font-extrabold text-slate-900">
                        {mismatchCount} statement diff · {unmatchedCount} unmatched
                      </div>
                    </Panel>
                  </div>
                );
              })()}

              <Panel className="overflow-hidden">
                  <div className="overflow-auto max-h-[520px]">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-100 text-muted border-b hairline">
                        <tr>
                          <th className="px-3 py-2.5 w-8">
                            <input
                              type="checkbox"
                              aria-label="Select all visible transactions"
                              checked={filteredTransactions.length > 0 && filteredTransactions.every((t) => selectedTxIds.includes(t.id))}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedTxIds(filteredTransactions.map((t) => t.id));
                                } else {
                                  setSelectedTxIds([]);
                                }
                              }}
                            />
                          </th>
                          <th className="px-3 py-2.5">Date</th>
                          <th className="px-3 py-2.5">Description</th>
                          <th className="px-3 py-2.5 text-right">Amount</th>
                          <th className="px-3 py-2.5 text-right">Matched</th>
                          <th className="px-3 py-2.5 text-right">Unexplained</th>
                          <th className="px-3 py-2.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredTransactions.map((tx) => {
                          const isOut = Number(tx.amount_out) > 0;
                          const amt = isOut ? -Number(tx.amount_out) : Number(tx.amount_in);
                          return (
                            <tr
                              key={tx.id}
                              onClick={() => setActiveTxId(tx.id)}
                              className={`cursor-pointer transition ${activeTxId === tx.id ? 'bg-blue-50/70' : 'hover:bg-slate-50/80'}`}
                            >
                              <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  checked={selectedTxIds.includes(tx.id)}
                                  onChange={(e) => {
                                    setSelectedTxIds((prev) =>
                                      e.target.checked ? [...prev, tx.id] : prev.filter((id) => id !== tx.id),
                                    );
                                  }}
                                />
                              </td>
                              <td className="px-3 py-2 font-mono whitespace-nowrap">{tx.date}</td>
                              <td className="px-3 py-2 max-w-xs">
                                <p className="font-medium text-slate-900 truncate">{tx.description}</p>
                                {tx.suggested_matches.length > 0 && (
                                  <span className="text-[10px] font-bold text-blue-700">{tx.suggested_matches.length} suggested match(es)</span>
                                )}
                              </td>
                              <td className={`px-3 py-2 text-right font-mono font-bold tabular-nums whitespace-nowrap ${isOut ? 'text-rose-700' : 'text-emerald-700'}`}>
                                {formatMoneyLocale(amt, tx.currency)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                                {formatMoneyLocale(tx.matched_amount, tx.currency)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono font-bold text-rose-700 tabular-nums whitespace-nowrap">
                                {Number(tx.difference) > 0 ? formatMoneyLocale(tx.difference, tx.currency) : '—'}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap">{txStatusBadge(tx.status)}</td>
                            </tr>
                          );
                        })}
                        {filteredTransactions.length === 0 && (
                          <tr><td colSpan={7} className="px-4 py-8 text-center text-muted">No transactions found.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </Panel>
              </div>

              {/* Right Side Panel */}
              {activeTx && (
                <Panel className="p-4 space-y-4 h-fit">
                  <div className="flex items-start justify-between gap-2 border-b hairline pb-3">
                    <div>
                      <p className="text-xs font-mono text-muted">{activeTx.date}</p>
                      <h4 className="text-sm font-bold text-slate-900 break-words">{activeTx.description}</h4>
                    </div>
                    <button type="button" onClick={() => setActiveTxId(null)}><X className="size-4 text-slate-500" /></button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-xl">
                    <div><span className="text-muted block">Amount</span><strong className="font-mono">{Number(activeTx.amount_out) > 0 ? `-${activeTx.amount_out}` : `+${activeTx.amount_in}`} {activeTx.currency}</strong></div>
                    <div><span className="text-muted block">Unexplained</span><strong className="font-mono text-rose-700">{activeTx.difference} {activeTx.currency}</strong></div>
                  </div>

                  {activeTx.statement_file_url && (
                    <a href={`${backendBase}${activeTx.statement_file_url}`} target="_blank" rel="noreferrer" className="text-xs font-bold text-blue-600 hover:underline inline-flex items-center gap-1">
                      <Download className="size-3.5" /> Open Original Statement ({activeTx.statement_filename})
                    </a>
                  )}

                  {/* Linked Documents */}
                  <div className="space-y-1.5">
                    <h5 className="text-xs font-bold text-slate-700">Linked Documents ({activeTx.linked_documents.length})</h5>
                    {activeTx.linked_documents.map((d) => (
                      <div key={d.match_id} className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2 text-xs flex justify-between">
                        <span className="truncate">{d.filename}</span>
                        <strong className="font-mono">{d.matched_amount}</strong>
                      </div>
                    ))}
                  </div>

                  {/* Suggested Matches */}
                  {activeTx.suggested_matches.length > 0 && (
                    <div className="space-y-2">
                      <h5 className="text-xs font-bold text-blue-800">Suggested Matches (60–89%)</h5>
                      {activeTx.suggested_matches.map((s) => (
                        <div key={s.match_id} className="rounded-xl border border-blue-200 bg-blue-50/50 p-2.5 text-xs space-y-2">
                          <div className="flex justify-between">
                            <span className="font-bold truncate">{s.filename}</span>
                            <span className="font-mono text-blue-700">{s.score}%</span>
                          </div>
                          <div className="flex gap-1.5">
                            <Button size="sm" variant="primary" icon={<Check className="size-3" />} onClick={() => void handleDecideSuggested(s.match_id, 'confirm')}>Accept</Button>
                            <Button size="sm" variant="outline" icon={<X className="size-3" />} onClick={() => void handleDecideSuggested(s.match_id, 'reject')}>Reject</Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap gap-2 pt-2 border-t hairline">
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<Link2 className="size-3" />}
                      onClick={() => {
                        setMatchTx(activeTx);
                        setMatchDocId(detail.documents[0]?.id || '');
                        setMatchAmount(activeTx.difference);
                      }}
                    >
                      Manual Match
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<ShieldCheck className="size-3 text-emerald-600" />}
                      onClick={() => {
                        setExplainTx(activeTx);
                        setExplainNote('');
                      }}
                    >
                      Mark Explained
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<Edit3 className="size-3" />}
                      onClick={() => {
                        setEditTx(activeTx);
                        setEditDate(activeTx.date);
                        setEditDesc(activeTx.description);
                        setEditIn(activeTx.amount_in);
                        setEditOut(activeTx.amount_out);
                      }}
                    >
                      Edit Row
                    </Button>
                  </div>
                </Panel>
              )}
            </div>
          )}

          {/* TAB 4: DOCUMENTS */}
          {detailTab === 'documents' && (
            <Panel className="overflow-hidden">
              <div className="p-3 border-b hairline flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800">Supporting Documents ({detail.documents.length})</span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={unlinkedDocsOnly} onChange={(e) => setUnlinkedDocsOnly(e.target.checked)} />
                  <span>Unlinked only</span>
                </label>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-muted border-b hairline">
                    <tr>
                      <th className="px-4 py-2.5">File</th>
                      <th className="px-4 py-2.5">Type</th>
                      <th className="px-4 py-2.5">Vendor</th>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detail.documents
                      .filter((d) => !unlinkedDocsOnly || !d.is_linked)
                      .map((d) => (
                        <tr key={d.id}>
                          <td className="px-4 py-2.5 font-medium">{d.filename}</td>
                          <td className="px-4 py-2.5">{d.document_type}</td>
                          <td className="px-4 py-2.5">{d.vendor || '—'}</td>
                          <td className="px-4 py-2.5 font-mono">{d.date || '—'}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatMoneyLocale(d.amount, d.currency)}</td>
                          <td className="px-4 py-2.5">
                            {d.is_linked ? (
                              <span className="text-emerald-700 font-bold">Linked</span>
                            ) : (
                              <span className="text-amber-700 font-bold">Unlinked</span>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}

          {/* TAB 5: ALERTS & AUDIT LOG */}
          {detailTab === 'alerts' && (
            <div className="space-y-4">
              <Panel className="p-4 space-y-2">
                <h3 className="text-sm font-bold text-slate-900">Alerts ({detail.alerts.length})</h3>
                {detail.alerts.map((al) => (
                  <div key={al.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border hairline p-2.5 text-xs">
                    <span>
                      <strong className="mr-2 uppercase text-[10px]">[{al.severity}]</strong>
                      {al.message}
                    </span>
                    {!al.resolved && (
                      <Button size="sm" variant="outline" icon={<Mail className="size-3" />} onClick={() => void handleRequestMissingDoc(al.id)}>
                        Request missing document
                      </Button>
                    )}
                  </div>
                ))}
              </Panel>

              <Panel className="p-4 space-y-2">
                <h3 className="text-sm font-bold text-slate-900">Audit Trail ({detail.audit_logs.length})</h3>
                <div className="divide-y divide-slate-100 text-xs">
                  {detail.audit_logs.map((log) => (
                    <div key={log.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong className="text-slate-900">{log.actor_name}</strong> · <span className="font-mono text-blue-700">{log.action}</span> — {log.note}
                        {log.before && log.after && (
                          <p className="text-[10px] font-mono text-muted">
                            Before: {JSON.stringify(log.before)} → After: {JSON.stringify(log.after)}
                          </p>
                        )}
                      </div>
                      <span className="text-[10px] text-muted font-mono">{log.created_at}</span>
                    </div>
                  ))}
                </div>
              </Panel>
            </div>
          )}
        </>
      )}

      {/* Mark as Explained Modal */}
      {explainTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Mark Transaction as Explained</h3>
            <p className="text-xs text-muted">{explainTx.date} · {explainTx.description}</p>
            <div className="flex flex-wrap gap-1.5">
              {['Bank fee', 'Salary / Payroll', 'Tax payment', 'Owner transfer', 'Internal transfer'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setExplainNote(preset)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    explainNote === preset
                      ? 'bg-[#13332B] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={explainNote}
              onChange={(e) => setExplainNote(e.target.value)}
              placeholder="Pick a quick reason above or type a note..."
              className="w-full rounded-xl border border-slate-200 p-2.5 text-xs"
            />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => setExplainTx(null)}>Cancel</Button>
              <Button size="sm" variant="primary" disabled={!explainNote.trim() || actionBusy} onClick={() => void handleExplainSubmit()}>
                Save &amp; Mark Explained
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Transaction Row Modal */}
      {editTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Edit Extracted Transaction Row</h3>
            <div className="space-y-2 text-xs">
              <input type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} className="h-9 w-full rounded-xl border border-slate-200 px-3" />
              <input type="text" value={editDesc} onChange={(e) => setEditDesc(e.target.value)} className="h-9 w-full rounded-xl border border-slate-200 px-3" />
              <div className="grid grid-cols-2 gap-2">
                <input type="text" value={editIn} onChange={(e) => setEditIn(e.target.value)} placeholder="Money In" className="h-9 rounded-xl border border-slate-200 px-3 font-mono" />
                <input type="text" value={editOut} onChange={(e) => setEditOut(e.target.value)} placeholder="Money Out" className="h-9 rounded-xl border border-slate-200 px-3 font-mono" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => setEditTx(null)}>Cancel</Button>
              <Button size="sm" variant="primary" disabled={actionBusy} onClick={() => void handleEditTxSubmit()}>Save Changes</Button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Match Modal */}
      {matchTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Manual Match Transaction ↔ Document</h3>
            <p className="text-xs text-muted">{matchTx.date} · {matchTx.description} (Unexplained: {matchTx.difference})</p>
            {(detail?.documents.length ?? 0) === 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-2">
                <p className="font-semibold">No supporting invoices or receipts have been uploaded for this client yet.</p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const tx = matchTx;
                    setMatchTx(null);
                    setExplainTx(tx);
                    setExplainNote('');
                  }}
                >
                  Mark as Explained Instead
                </Button>
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Select Document</label>
                  <select value={matchDocId} onChange={(e) => setMatchDocId(e.target.value)} className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs">
                    {detail?.documents.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.filename} ({d.amount} {d.currency} · {d.date})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Matched Amount</label>
                  <input type="number" step="0.01" value={matchAmount} onChange={(e) => setMatchAmount(e.target.value)} className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs" />
                </div>
              </>
            )}
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => setMatchTx(null)}>Cancel</Button>
              <Button size="sm" variant="primary" disabled={!matchDocId || actionBusy} onClick={() => void handleManualMatchSubmit()}>Link Document</Button>
            </div>
          </div>
        </div>
      )}

      {/* Upload Statement Modal */}
      {uploadModalOpen && selectedClientId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-xl space-y-4 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 border-b hairline pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Upload Statement for {companyLabel}</h3>
                <p className="text-[11px] text-muted">
                  Saved directly to <span className="font-mono">{selectedClientId}</span> and checked for balance &amp; continuity mismatches.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-xl border border-slate-200 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setUploadModalType('bank')}
                    className={`rounded-lg px-2.5 py-1 font-semibold ${uploadModalType === 'bank' ? 'bg-[#13332B] text-white' : 'text-slate-600'}`}
                  >
                    Bank
                  </button>
                  <button
                    type="button"
                    onClick={() => setUploadModalType('cash')}
                    className={`rounded-lg px-2.5 py-1 font-semibold ${uploadModalType === 'cash' ? 'bg-[#13332B] text-white' : 'text-slate-600'}`}
                  >
                    Cash
                  </button>
                </div>
                <button type="button" onClick={() => setUploadModalOpen(false)}>
                  <X className="size-4 text-slate-500" />
                </button>
              </div>
            </div>

            <StatementUploadWizard
              clientFolder={selectedClientId}
              stmtType={uploadModalType}
              defaultMonth={filterMonth !== 'all' ? filterMonth : new Date().toISOString().slice(0, 7)}
              uploadedBy={adminName}
              onCompleted={(stmt) => {
                setUploadModalOpen(false);
                setNotice(`Uploaded ${stmt.filename} for ${companyLabel} (${stmt.balance_status}).`);
                void loadClientDetail(selectedClientId);
                void loadClients();
                void loadClientBookkeeping(selectedClientId);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}