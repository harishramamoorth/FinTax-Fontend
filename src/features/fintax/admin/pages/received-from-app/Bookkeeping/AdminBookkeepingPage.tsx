'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  Mail,
  MessageSquare,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { formatMoneyLocale, maskIban } from '@/lib/ibanAndCurrency';
import { subscribeLiveEvents } from '@/services/liveEvents';
import {
  bulkRequestMissingDocuments,
  deleteAdminClientBookkeepingRecord,
  deleteMoneyAccountCascade,
  deleteMoneyDocumentCascade,
  deleteMoneyStatementCascade,
  fetchAdminClientBookkeepingFile,
  fetchAdminClientBookkeepingRecords,
  fetchAdminClientMoneyDetail,
  fetchAdminMoneyClients,
  generateAgendaCsv,
  markTransactionExplained,
  requestMissingStatement,
  type AdminClientBookkeepingRecord,
  type AdminClientMoneyDetail,
  type AdminMoneyClientSummary,
  type MoneyDocumentItem,
  type MoneyStatementItem,
  type MoneyTransactionItem,
  type SavedBankAccount,
} from '@/services/moneyTracking';

type ScopeMode = 'root' | 'bank' | 'cash';
type BankSubTab = 'statements' | 'receipts';
type CashSubTab = 'cashbook' | 'receipts';

function clientNumber(clientId: string): number | null {
  const value = Number.parseInt(clientId.replace(/\D+/g, ''), 10);
  return Number.isFinite(value) ? value : null;
}

function formatMonthLabel(ym: string): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym || 'Unspecified Period';
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

function formatShortDate(isoDate?: string): string {
  if (!isoDate) return '—';
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}`;
  return isoDate;
}

function cashSourceLabel({
  group,
  sourceGroup,
  cashMethod,
  sourceType,
  description,
}: {
  group?: string;
  sourceGroup?: string;
  cashMethod?: string;
  sourceType?: string;
  description?: string;
}): string {
  const documentGroup = (group || '').toLowerCase();
  const originGroup = (sourceGroup || '').toLowerCase();
  const method = (cashMethod || '').toLowerCase();
  const details = (description || '').toLowerCase();

  if (originGroup === 'z_report' || documentGroup === 'z_report') return 'Cash register';
  if (originGroup === 'cash_book_page' || documentGroup === 'cash_book_page') return 'On paper';
  if (documentGroup === 'cash_entry') return 'In the app';
  if (/cash register|register|till|z[\s-]*report/.test(method) || /^\s*z[- ]?\d+\b|tageslosung/.test(details)) {
    return 'Cash register';
  }
  if (/paper|papier|handwritten/.test(method)) return 'On paper';
  if (originGroup === 'cash_receipt') return 'Uploaded cash document';
  if (/client app|in the app|app cash/.test(method)) return 'In the app';
  if (documentGroup === 'cash_receipt') return 'Cash receipt';
  if (documentGroup === 'cash_statement') return 'Cash statement';
  return sourceType === 'receipt_ocr' ? 'In the app' : 'Cash book';
}

function cashEntryRecordId(note?: string): string | null {
  return note?.match(/^Client cash entry\s+(.+)$/)?.[1]?.trim() || null;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function AdminBookkeepingPage({
  initialKd = null,
}: {
  initialKd?: number | null;
}) {
  const [clients, setClients] = useState<AdminMoneyClientSummary[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const initialSelectionApplied = useRef(false);

  const [detail, setDetail] = useState<AdminClientMoneyDetail | null>(null);
  const [records, setRecords] = useState<AdminClientBookkeepingRecord[]>([]);

  const [scope, setScope] = useState<ScopeMode>('root');
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [bankTab, setBankTab] = useState<BankSubTab>('statements');
  const [cashTab, setCashTab] = useState<CashSubTab>('cashbook');
  const [expandedMonths, setExpandedMonths] = useState<Record<string, boolean>>({});
  const [expandedReceiptFiles, setExpandedReceiptFiles] = useState<Record<string, boolean>>({});
  const [highlightedDocId, setHighlightedDocId] = useState<string | null>(null);
  const [requestedTxIds, setRequestedTxIds] = useState<Record<string, boolean>>({});
  const [requestedStmtMonths, setRequestedStmtMonths] = useState<Record<string, boolean>>({});

  const [search, setSearch] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadingClients, setLoadingClients] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; error: boolean } | null>(null);

  const [accountToDelete, setAccountToDelete] = useState<SavedBankAccount | null>(null);
  const [stmtToDelete, setStmtToDelete] = useState<MoneyStatementItem | null>(null);
  const [docToDelete, setDocToDelete] = useState<MoneyDocumentItem | null>(null);
  const [recordToDelete, setRecordToDelete] = useState<AdminClientBookkeepingRecord | null>(null);
  const [askModal, setAskModal] = useState<{
    title: string;
    txIds: string[];
    statementRequest?: { month: string; account_id?: string; bank_name?: string; iban?: string };
    defaultNote: string;
  } | null>(null);
  const [askNote, setAskNote] = useState('');

  const showToast = (message: string, isError = false) => {
    setToast({ message, error: isError });
    window.setTimeout(() => setToast(null), 4000);
  };

  // Load client list
  useEffect(() => {
    let active = true;
    setLoadingClients(true);
    fetchAdminMoneyClients()
      .then((rows) => {
        if (!active) return;
        setClients(rows);
        if (!initialSelectionApplied.current && initialKd !== null) {
          const match = rows.find((c) => clientNumber(c.client_id) === initialKd);
          if (match) setSelectedClientId(match.client_id);
          initialSelectionApplied.current = true;
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load clients.');
      })
      .finally(() => {
        if (active) setLoadingClients(false);
      });
    return () => {
      active = false;
    };
  }, [initialKd, refreshKey]);

  // Load selected client detail + bookkeeping records
  useEffect(() => {
    if (!selectedClientId) {
      setDetail(null);
      setRecords([]);
      return;
    }
    let active = true;
    setLoadingDetail(true);
    Promise.all([
      fetchAdminClientMoneyDetail(selectedClientId),
      fetchAdminClientBookkeepingRecords(selectedClientId),
    ])
      .then(([moneyDetail, bkRecords]) => {
        if (!active) return;
        setDetail(moneyDetail);
        setRecords(bkRecords);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load client bookkeeping.');
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [selectedClientId, refreshKey]);

  // Real-time WebSocket sync
  useEffect(() => {
    return subscribeLiveEvents((evt) => {
      if (
        evt.type === 'live_events_connected' ||
        evt.type === 'client_area_updated' ||
        evt.type === 'files_updated' ||
        evt.type === 'money_tracking_updated'
      ) {
        setRefreshKey((k) => k + 1);
      }
    });
  }, []);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) => c.client_id.toLowerCase().includes(q) || (c.company_name || '').toLowerCase().includes(q),
    );
  }, [clients, search]);

  const selectedClient = useMemo(
    () => clients.find((c) => c.client_id === selectedClientId) || null,
    [clients, selectedClientId],
  );

  const bankAccounts = useMemo(
    () => (detail?.accounts || []).filter((a) => a.type === 'bank'),
    [detail],
  );
  const cashAccounts = useMemo(
    () => (detail?.accounts || []).filter((a) => a.type === 'cash'),
    [detail],
  );
  const bankStatements = useMemo(
    () => (detail?.statements || []).filter((s) => s.type === 'bank'),
    [detail],
  );
  const bankReceipts = useMemo(
    () => (detail?.documents || []).filter((document) => !document.document_type.toLowerCase().includes('cash')),
    [detail],
  );
  const cashStatements = useMemo(
    () => (detail?.statements || []).filter((s) => s.type === 'cash'),
    [detail],
  );
  const cashEntries = useMemo(
    () => records.filter(
      (record) =>
        record.record_type === 'bookkeeping_submission' &&
        record.status !== 'draft' &&
        record.data.document_group === 'cash_entry' &&
        !record.data.superseded_by_cash_statement_id,
    ),
    [records],
  );

  const selectedAccount = useMemo(
    () => bankAccounts.find((a) => a.id === selectedAccountId) || null,
    [bankAccounts, selectedAccountId],
  );

  const txByStatementId = useMemo(() => {
    const map = new Map<string, MoneyTransactionItem[]>();
    for (const tx of detail?.transactions || []) {
      const list = map.get(tx.statement_id) || [];
      list.push(tx);
      map.set(tx.statement_id, list);
    }
    return map;
  }, [detail]);

  const bankOpenCount = useMemo(() => {
    const stmtIds = new Set(bankStatements.map((s) => s.id));
    return (detail?.transactions || []).filter(
      (t) => stmtIds.has(t.statement_id) && Number(t.amount_out) > 0 && (t.status === 'unmatched' || t.status === 'partial'),
    ).length;
  }, [bankStatements, detail]);

  const cashOpenCount = useMemo(() => {
    const stmtIds = new Set(cashStatements.map((s) => s.id));
    return (detail?.transactions || []).filter(
      (t) => stmtIds.has(t.statement_id) && Number(t.amount_out) > 0 && (t.status === 'unmatched' || t.status === 'partial'),
    ).length;
  }, [cashStatements, detail]);

  const cashBalanceTotal = useMemo(() => {
    if (!cashStatements.length) return 0;
    return cashStatements.reduce((acc, s) => acc + Number(s.closing_balance || 0), 0);
  }, [cashStatements]);

  const generatedCsvKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const log of detail?.audit_logs || []) {
      if (log.action === 'generate_agenda_csv' && log.target_id) {
        keys.add(log.target_id);
      }
    }
    return keys;
  }, [detail]);

  const accountMonths = useMemo(() => {
    if (!selectedAccount) return [];
    const stmts = bankStatements.filter(
      (s) =>
        s.account_id === selectedAccount.id ||
        (selectedAccount.iban && s.iban === selectedAccount.iban) ||
        (bankAccounts.length === 1 && !s.account_id && !s.iban),
    );
    const monthsSet = new Set<string>(stmts.map((s) => s.month || 'Unspecified'));
    for (const d of detail?.documents || []) {
      if (!d.document_type.toLowerCase().includes('cash')) {
        monthsSet.add(d.month || 'Unspecified');
      }
    }
    return Array.from(monthsSet).sort((a, b) => b.localeCompare(a));
  }, [selectedAccount, bankAccounts.length, bankStatements, detail]);

  const cashRecords = useMemo(() => {
    const cashGroups = new Set(['cash_entry', 'cash_book_page', 'z_report', 'cash_receipt', 'cash_statement']);
    return records.filter((r) => {
      if (r.record_type !== 'bookkeeping_submission') return false;
      const data = (r.data || {}) as Record<string, unknown>;
      if (data.superseded_by_cash_statement_id) return false;
      const grp = String(data.document_group || '').toLowerCase();
      return cashGroups.has(grp);
    });
  }, [records]);
  const cashRecordsById = useMemo(
    () => new Map(cashRecords.map((record) => [record.id, record])),
    [cashRecords],
  );
  const cashTransactionSource = (transaction: MoneyTransactionItem, statements: MoneyStatementItem[]) => {
    const linkedRecordId = transaction.note.match(/^Client cash (?:entry|statement)\s+(.+)$/)?.[1]?.trim();
    const linkedRecord = linkedRecordId ? cashRecordsById.get(linkedRecordId) : undefined;
    const data = (linkedRecord?.data || {}) as Record<string, unknown>;
    const statement = statements.find((item) => item.id === transaction.statement_id);
    return cashSourceLabel({
      group: String(data.document_group || ''),
      sourceGroup: String(data.source_document_group || ''),
      cashMethod: String(data.cash_method || statement?.cash_method || ''),
      sourceType: String(data.source_type || ''),
      description: transaction.description,
    });
  };

  const cashMonths = useMemo(() => {
    const monthsSet = new Set<string>(
      cashStatements.map((s) => (s.month || '').slice(0, 7)).filter(Boolean),
    );
    for (const d of detail?.documents || []) {
      const dt = d.document_type.toLowerCase();
      const m = (d.month || '').slice(0, 7);
      if (m && (dt.includes('cash') || dt.includes('z_report') || dt.includes('z-report'))) {
        monthsSet.add(m);
      }
    }
    for (const r of cashRecords) {
      const data = (r.data || {}) as Record<string, unknown>;
      const m = String(data.period || data.date || '').slice(0, 7);
      if (m) monthsSet.add(m);
    }
    return Array.from(monthsSet).sort((a, b) => b.localeCompare(a));
  }, [cashStatements, cashRecords, detail]);

  const openFileInBrowser = async (driveFileId: string, filename: string) => {
    if (!driveFileId) return;
    try {
      const blob = await fetchAdminClientBookkeepingFile(driveFileId);
      const url = URL.createObjectURL(blob);
      const opened = window.open(url, '_blank', 'noopener,noreferrer');
      if (!opened) {
        triggerBlobDownload(blob, filename || 'document.pdf');
      } else {
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not open file.', true);
    }
  };

  const handleMarkNoReceiptNeeded = async (tx: MoneyTransactionItem) => {
    try {
      setBusy(true);
      await markTransactionExplained(tx.id, 'No receipt needed (Admin Bookkeeping)');
      showToast('Marked as explained (no receipt needed).');
      setRefreshKey((k) => k + 1);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update transaction.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleRequestReceipts = async (txIds: string[], customNote = '') => {
    if (!selectedClientId || txIds.length === 0) return;
    try {
      setBusy(true);
      await bulkRequestMissingDocuments(selectedClientId, txIds, customNote, 'Admin');
      setRequestedTxIds((prev) => {
        const next = { ...prev };
        txIds.forEach((id) => {
          next[id] = true;
        });
        return next;
      });
      showToast(`Sent request for ${txIds.length} item(s) to the client app.`);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not send request.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateCsv = async (month: string, targetScope: 'bank' | 'cash', accountId?: string) => {
    if (!selectedClientId) return;
    try {
      setBusy(true);
      const res = await generateAgendaCsv(selectedClientId, month, targetScope, accountId);
      const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8;' });
      triggerBlobDownload(blob, res.filename);
      showToast(`Generated ${res.filename} (${res.rows} row(s)) and saved to FiBu.`);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not generate CSV.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (!accountToDelete) return;
    try {
      setBusy(true);
      await deleteMoneyAccountCascade(accountToDelete.id);
      showToast(`Deleted account ${accountToDelete.bank_name || 'Bank'} across Client, Money Tracking, and OCR.`);
      if (selectedAccountId === accountToDelete.id) setSelectedAccountId(null);
      setAccountToDelete(null);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete account.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteStatement = async () => {
    if (!stmtToDelete) return;
    try {
      setBusy(true);
      await deleteMoneyStatementCascade(stmtToDelete.id);
      showToast(`Deleted statement ${stmtToDelete.filename} across Client, Money Tracking, and PaddleOCR.`);
      setStmtToDelete(null);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete statement.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteDoc = async () => {
    if (!docToDelete) return;
    try {
      setBusy(true);
      await deleteMoneyDocumentCascade(docToDelete.id);
      const matchingRec = records.find(
        (r) =>
          r.record_type === 'bookkeeping_submission' &&
          (r.data.file_name === docToDelete.filename || r.data.file_id === docToDelete.id),
      );
      if (matchingRec) {
        await deleteAdminClientBookkeepingRecord(matchingRec.id).catch(() => undefined);
      }
      showToast(`Removed ${docToDelete.filename} from Client Portal, Money Tracking, and OCR.`);
      setDocToDelete(null);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to remove receipt.', true);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteRecord = async () => {
    if (!recordToDelete) return;
    try {
      setBusy(true);
      await deleteAdminClientBookkeepingRecord(recordToDelete.id);
      const data = (recordToDelete.data || {}) as Record<string, unknown>;
      const label = String(data.file_name || data.description || 'entry');
      showToast(`Deleted ${label} from Client Portal, Bookkeeping, Money Tracking, and OCR.`);
      setRecordToDelete(null);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete entry.', true);
    } finally {
      setBusy(false);
    }
  };

  const statusPill = (openCount: number, stmtMissing = false, csvReady = false) => {
    if (csvReady) {
      return <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">CSV generated</span>;
    }
    if (stmtMissing) {
      return <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">Statement missing</span>;
    }
    if (openCount === 0) {
      return <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">✓ All fine</span>;
    }
    return <span className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">{openCount} open</span>;
  };

  return (
    <div className="space-y-4">
      {toast && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium flex items-center justify-between ${
            toast.error ? 'border-rose-300 bg-rose-50 text-rose-900' : 'border-emerald-300 bg-emerald-50 text-emerald-900'
          }`}
        >
          <span>{toast.message}</span>
          <button type="button" onClick={() => setToast(null)}><X className="size-3.5" /></button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs text-rose-900 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)}><X className="size-3.5" /></button>
        </div>
      )}

      {/* Breadcrumb Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-600">
          <button
            type="button"
            onClick={() => {
              setSelectedClientId(null);
              setScope('root');
              setSelectedAccountId(null);
            }}
            className="hover:text-emerald-800 font-bold text-slate-800"
          >
            All clients
          </button>
          {selectedClient && (
            <>
              <span>›</span>
              <button
                type="button"
                onClick={() => {
                  setScope('root');
                  setSelectedAccountId(null);
                }}
                className={`hover:text-emerald-800 ${scope === 'root' ? 'text-emerald-800 font-bold' : ''}`}
              >
                {selectedClient.company_name || selectedClient.client_id}
              </button>
            </>
          )}
          {selectedClient && scope !== 'root' && (
            <>
              <span>›</span>
              <button
                type="button"
                onClick={() => setSelectedAccountId(null)}
                className={`hover:text-emerald-800 ${!selectedAccountId ? 'text-emerald-800 font-bold' : ''}`}
              >
                {scope === 'bank' ? 'Bank' : 'Cash'}
              </button>
            </>
          )}
          {selectedClient && scope === 'bank' && selectedAccount && (
            <>
              <span>›</span>
              <span className="font-bold text-emerald-800">
                {selectedAccount.bank_name || 'Bank'} ···· {(selectedAccount.iban || '').slice(-4) || '0000'}
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setRefreshKey((k) => k + 1)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
        >
          <RefreshCw className={`size-3.5 ${loadingClients || loadingDetail ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* LEVEL 0: CLIENT PICKER */}
      {!selectedClientId && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Bookkeeping (Finanzbuchhaltung)</h2>
              <p className="text-xs text-slate-500">Select a client to inspect live Bank &amp; Cash statements, transactions, and receipts.</p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="size-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search client name or ID..."
                className="w-full h-9 rounded-xl border border-slate-200 pl-8 pr-3 text-xs focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          {loadingClients ? (
            <p className="py-8 text-center text-xs text-slate-500">Loading live client bookkeeping…</p>
          ) : filteredClients.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">No matching clients found.</p>
          ) : (
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {filteredClients.map((c) => {
                const openCount = Number(c.open_alerts || 0);
                return (
                  <button
                    key={c.client_id}
                    type="button"
                    onClick={() => {
                      setSelectedClientId(c.client_id);
                      setScope('root');
                      setSelectedAccountId(null);
                    }}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50 transition"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{c.company_name || c.client_id}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {c.client_id} · {c.bank_accounts_count} bank account(s) · {c.cash_accounts_count} cash account(s) with recorded activity · {c.statements_count} statement(s)
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {c.statements_count === 0 ? (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">No uploads</span>
                      ) : (
                        statusPill(openCount)
                      )}
                      <ChevronRight className="size-4 text-slate-400" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* LEVEL 1: CLIENT TILE VIEW (BANK TILE + CASH TILE) */}
      {selectedClientId && scope === 'root' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => {
              setScope('bank');
              setSelectedAccountId(null);
            }}
            className="rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-2xs hover:border-emerald-500 hover:shadow-sm transition space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="inline-flex size-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <Building2 className="size-5" />
              </div>
              {statusPill(bankOpenCount, bankAccounts.length > 0 && bankStatements.length === 0)}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Bank</h3>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
                <span>{bankAccounts.length} active bank account(s)</span>
                <span aria-hidden="true">·</span>
                <span>{bankStatements.length} statement(s)</span>
                <span aria-hidden="true">·</span>
                <span>{bankReceipts.length} receipt(s)</span>
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={cashAccounts.length === 0 && cashStatements.length === 0 && cashEntries.length === 0}
            onClick={() => {
              setScope('cash');
              setCashTab('cashbook');
            }}
            className="rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-2xs hover:border-emerald-500 hover:shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="inline-flex size-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <Banknote className="size-5" />
              </div>
              {cashAccounts.length === 0 && cashStatements.length === 0 && cashEntries.length === 0 ? (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500">No cash book</span>
              ) : (
                statusPill(cashOpenCount)
              )}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Cash (Kasse)</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {cashStatements.length > 0
                  ? `Closing balance: ${formatMoneyLocale(cashBalanceTotal, detail?.currency || 'EUR')} · ${cashStatements.length} period(s) · ${cashEntries.length} cash entr${cashEntries.length === 1 ? 'y' : 'ies'}`
                  : cashEntries.length > 0
                    ? `${cashEntries.length} cash entr${cashEntries.length === 1 ? 'y' : 'ies'} recorded · ${cashAccounts.length} account(s) with activity`
                    : 'No recorded cash activity'}
              </p>
            </div>
          </button>
        </div>
      )}

      {/* LEVEL 2A: BANK ACCOUNTS LIST */}
      {selectedClientId && scope === 'bank' && !selectedAccount && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Bank Accounts ({bankAccounts.length})</h3>
            <span className="text-[11px] text-slate-500">SKR03: 1200</span>
          </div>
          {bankAccounts.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No bank accounts found for this client yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {bankAccounts.map((acc) => {
                const accStmts = bankStatements.filter(
                  (s) => s.account_id === acc.id || (acc.iban && s.iban === acc.iban),
                );
                const accStmtIds = new Set(accStmts.map((s) => s.id));
                const accOpen = (detail?.transactions || []).filter(
                  (t) => accStmtIds.has(t.statement_id) && Number(t.amount_out) > 0 && (t.status === 'unmatched' || t.status === 'partial'),
                ).length;
                const last4 = (acc.iban || '').slice(-4) || '0000';
                return (
                  <div key={acc.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAccountId(acc.id);
                        setBankTab('statements');
                      }}
                      className="flex-1 min-w-0 text-left hover:text-emerald-800"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {acc.bank_name || 'Bank Account'} ···· {last4}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono text-slate-600">SKR03 1200</span>
                        {statusPill(accOpen, accStmts.length === 0)}
                      </div>
                      <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {maskIban(acc.iban || '')} · {accStmts.length} statement(s)
                      </p>
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedAccountId(acc.id);
                          setBankTab('statements');
                        }}
                        className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => setAccountToDelete(acc)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="size-3.5" /> Delete Account
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* LEVEL 3A: BANK ACCOUNT DRILL-DOWN (STATEMENTS | RECEIPTS) */}
      {selectedClientId && scope === 'bank' && selectedAccount && (
        <div className="space-y-4">
          <div className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xs">
            <button
              type="button"
              onClick={() => setBankTab('statements')}
              className={`rounded-xl px-4 py-1.5 text-xs font-bold transition ${
                bankTab === 'statements' ? 'bg-[#13332B] text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Statements
            </button>
            <button
              type="button"
              onClick={() => setBankTab('receipts')}
              className={`rounded-xl px-4 py-1.5 text-xs font-bold transition ${
                bankTab === 'receipts' ? 'bg-[#13332B] text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Receipts ({(detail?.documents || []).filter((d) => !d.document_type.toLowerCase().includes('cash')).length})
            </button>
            <button
              type="button"
              onClick={() => setAccountToDelete(selectedAccount)}
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-50 transition"
            >
              <Lock className="size-3.5" />
              Edit / delete account (admin)
            </button>
          </div>

          {accountMonths.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              No statements or receipts uploaded for this account yet.
            </div>
          ) : (
            accountMonths.map((month) => {
              const isExpanded = expandedMonths[month] ?? accountMonths[0] === month;
              const stmt = bankStatements.find(
                (s) =>
                  (s.month || 'Unspecified') === month &&
                  (s.account_id === selectedAccount.id ||
                    (selectedAccount.iban && s.iban === selectedAccount.iban) ||
                    (bankAccounts.length === 1 && !s.account_id && !s.iban)),
              );
              const txs = stmt ? txByStatementId.get(stmt.id) || [] : [];
              const openTxs = txs.filter(
                (t) => Number(t.amount_out) > 0 && (t.status === 'unmatched' || t.status === 'partial'),
              );
              const monthDocs = (detail?.documents || []).filter(
                (d) => (d.month || 'Unspecified') === month && !d.document_type.toLowerCase().includes('cash'),
              );
              const csvDone = generatedCsvKeys.has(`bank:${month}`);

              return (
                <div key={month} className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setExpandedMonths((prev) => ({ ...prev, [month]: !isExpanded }))}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 bg-slate-50/80 hover:bg-slate-100/80 transition text-left"
                  >
                    <div className="flex items-center gap-2">
                      {isExpanded ? <ChevronDown className="size-4 text-slate-500" /> : <ChevronRight className="size-4 text-slate-500" />}
                      <span className="text-sm font-bold text-slate-900">{formatMonthLabel(month)}</span>
                      {statusPill(openTxs.length, !stmt, csvDone)}
                    </div>
                    <span className="text-[11px] text-slate-500 font-mono">
                      {txs.length} tx · {monthDocs.length} receipt(s)
                    </span>
                  </button>

                  {isExpanded && (
                    <div className="p-4 space-y-4">
                      {bankTab === 'statements' ? (
                        <>
                          {stmt ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                              <div className="flex items-center gap-2">
                                <FileText className="size-4 text-blue-700" />
                                <button
                                  type="button"
                                  onClick={() => void openFileInBrowser(stmt.drive_file_id, stmt.filename)}
                                  className="font-bold text-blue-700 hover:underline flex items-center gap-1"
                                  title="Click to open uploaded statement"
                                >
                                  {stmt.filename || 'Bank Statement PDF'}
                                </button>
                              </div>
                              <div className="flex items-center gap-3">
                                <span className="font-mono text-slate-600">
                                  Open: {formatMoneyLocale(stmt.opening_balance, stmt.currency)} → Close: {formatMoneyLocale(stmt.closing_balance, stmt.currency)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setStmtToDelete(stmt)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                                  title="Delete uploaded statement across Client, Money Tracking, and PaddleOCR"
                                >
                                  <Trash2 className="size-3" /> Delete File
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                              <span>
                                Statement missing for <strong>{formatMonthLabel(month)}</strong>.
                              </span>
                              <div className="flex items-center gap-2">
                                {requestedStmtMonths[`${selectedAccount.id}:${month}`] ? (
                                  <span className="rounded-lg bg-amber-100 border border-amber-300 px-2.5 py-1 text-[11px] font-bold text-amber-900">
                                    Requested ✓
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={async () => {
                                      if (!selectedClientId) return;
                                      try {
                                        setBusy(true);
                                        await requestMissingStatement(selectedClientId, {
                                          month,
                                          account_id: selectedAccount.id,
                                          bank_name: selectedAccount.bank_name,
                                          iban: selectedAccount.iban,
                                        });
                                        setRequestedStmtMonths((prev) => ({
                                          ...prev,
                                          [`${selectedAccount.id}:${month}`]: true,
                                        }));
                                        showToast(`Requested missing statement for ${formatMonthLabel(month)} from client.`);
                                        setRefreshKey((k) => k + 1);
                                      } catch (err) {
                                        showToast(err instanceof Error ? err.message : 'Could not send request.', true);
                                      } finally {
                                        setBusy(false);
                                      }
                                    }}
                                    className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                                  >
                                    Request Statement
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    const def = `Please upload the missing bank statement for ${formatMonthLabel(month)} (${selectedAccount.bank_name || 'Bank'} ···· ${(selectedAccount.iban || '').slice(-4)}).`;
                                    setAskModal({
                                      title: `Ask client: ${formatMonthLabel(month)} statement`,
                                      txIds: [],
                                      statementRequest: {
                                        month,
                                        account_id: selectedAccount.id,
                                        bank_name: selectedAccount.bank_name,
                                        iban: selectedAccount.iban,
                                      },
                                      defaultNote: def,
                                    });
                                    setAskNote(def);
                                  }}
                                  className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                                >
                                  Ask client
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="overflow-x-auto rounded-xl border border-slate-200">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                                <tr>
                                  <th className="px-3 py-2">Date</th>
                                  <th className="px-3 py-2">Text</th>
                                  <th className="px-3 py-2 text-right">Amount</th>
                                  <th className="px-3 py-2">Receipt / Status</th>
                                  <th className="px-3 py-2 text-right">Actions</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {txs.map((tx) => {
                                  const isOut = Number(tx.amount_out) > 0;
                                  const amt = isOut ? -Number(tx.amount_out) : Number(tx.amount_in);
                                  const isOpen = isOut && (tx.status === 'unmatched' || tx.status === 'partial');
                                  const isRequested = requestedTxIds[tx.id];
                                  return (
                                    <tr key={tx.id} className={isOpen ? 'bg-rose-50/50' : ''}>
                                      <td className="px-3 py-2 font-mono whitespace-nowrap">{tx.date}</td>
                                      <td className="px-3 py-2 max-w-xs">
                                        <p className="font-semibold text-slate-900 truncate">{tx.counterparty || tx.description}</p>
                                        {tx.counterparty && <p className="text-[11px] text-slate-500 truncate">{tx.description}</p>}
                                      </td>
                                      <td className={`px-3 py-2 text-right font-mono font-bold whitespace-nowrap ${isOut ? 'text-rose-700' : 'text-emerald-700'}`}>
                                        {formatMoneyLocale(amt, tx.currency)}
                                      </td>
                                      <td className="px-3 py-2">
                                        {!isOpen ? (
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                              ✓ {tx.note ? 'Explained' : 'Matched'}
                                            </span>
                                            {tx.linked_documents.map((ld) => (
                                              <button
                                                key={ld.match_id}
                                                type="button"
                                                onClick={() => {
                                                  setHighlightedDocId(ld.document_id);
                                                  setBankTab('receipts');
                                                }}
                                                className="text-[11px] font-semibold text-blue-700 hover:underline"
                                              >
                                                {ld.filename}
                                              </button>
                                            ))}
                                          </div>
                                        ) : (
                                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                                            {isRequested ? 'Requested' : tx.status === 'partial' ? 'Amount differs' : 'Receipt missing'}
                                          </span>
                                        )}
                                      </td>
                                      <td className="px-3 py-2 text-right whitespace-nowrap">
                                        {isOpen && (
                                          <div className="inline-flex items-center gap-1">
                                            <button
                                              type="button"
                                              disabled={busy}
                                              onClick={() => void handleRequestReceipts([tx.id])}
                                              className="rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                                            >
                                              Request
                                            </button>
                                            <button
                                              type="button"
                                              disabled={busy}
                                              onClick={() => void handleMarkNoReceiptNeeded(tx)}
                                              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                                            >
                                              No receipt needed
                                            </button>
                                            <button
                                              type="button"
                                              disabled={busy}
                                              onClick={() => {
                                                setAskNote(`Please upload or clarify receipt for: ${tx.description} (${formatMoneyLocale(tx.amount_out, tx.currency)})`);
                                                setAskModal({
                                                  title: 'Ask Client',
                                                  txIds: [tx.id],
                                                  defaultNote: tx.description,
                                                });
                                              }}
                                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                                            >
                                              Ask client
                                            </button>
                                          </div>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                                {txs.length === 0 && (
                                  <tr>
                                    <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                                      No transactions found in this statement.
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        </>
                      ) : (
                        /* RECEIPTS TAB (separated by uploaded file, a_fibu style) */
                        <div className="space-y-3">
                          {openTxs.length > 0 && (
                            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                              <strong>{openTxs.length} transaction(s) still missing receipts:</strong>{' '}
                              {openTxs.slice(0, 3).map((t) => t.counterparty || t.description).join(', ')}
                              {openTxs.length > 3 ? ` (+${openTxs.length - 3} more)` : ''}
                            </div>
                          )}
                          {(() => {
                            const fileGroups = new Map<string, { baseName: string; fileId: string; docs: MoneyDocumentItem[] }>();
                            for (const doc of monthDocs) {
                              const baseName = doc.filename.replace(/\s*\(p\.\d+(?:-\d+)?\)$/, '') || doc.filename;
                              const fileId = doc.file_url.match(/\/api\/files\/([^/]+)\//)?.[1] || '';
                              const key = fileId || baseName;
                              if (!fileGroups.has(key)) fileGroups.set(key, { baseName, fileId, docs: [] });
                              fileGroups.get(key)!.docs.push(doc);
                            }
                            if (fileGroups.size === 0) {
                              return (
                                <div className="rounded-xl border border-slate-200 bg-white px-3 py-6 text-center text-xs text-slate-500">
                                  No receipts uploaded for {formatMonthLabel(month)}.
                                </div>
                              );
                            }
                            return Array.from(fileGroups.entries()).map(([gKey, grp]) => {
                              const hasHighlighted = Boolean(highlightedDocId && grp.docs.some((d) => d.id === highlightedDocId));
                              const isFileOpen = expandedReceiptFiles[gKey] ?? hasHighlighted;
                              const unmatchedInFile = grp.docs.filter((d) => !d.is_linked).length;
                              return (
                              <div key={gKey} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2 border-b border-slate-200 text-xs">
                                  <div className="flex items-center gap-2 min-w-0 flex-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedReceiptFiles((prev) => ({ ...prev, [gKey]: !isFileOpen }))
                                      }
                                      className="inline-flex items-center gap-1.5 text-slate-700 hover:text-slate-950 font-semibold shrink-0"
                                      title={isFileOpen ? 'Collapse file items' : 'Expand file items'}
                                    >
                                      {isFileOpen ? (
                                        <ChevronDown className="size-4 text-slate-500" />
                                      ) : (
                                        <ChevronRight className="size-4 text-slate-500" />
                                      )}
                                    </button>
                                    <FileText className="size-4 shrink-0 text-blue-700" />
                                    {grp.fileId ? (
                                      <button
                                        type="button"
                                        onClick={() => void openFileInBrowser(grp.fileId, grp.baseName)}
                                        className="font-bold text-blue-700 hover:underline truncate"
                                        title="Click to open uploaded file"
                                      >
                                        {grp.baseName}
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedReceiptFiles((prev) => ({ ...prev, [gKey]: !isFileOpen }))
                                        }
                                        className="font-bold text-slate-900 truncate text-left"
                                      >
                                        {grp.baseName}
                                      </button>
                                    )}
                                    <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                                      {grp.docs.length} page/item(s)
                                    </span>
                                    {unmatchedInFile > 0 ? (
                                      <span className="rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                        {unmatchedInFile} open
                                      </span>
                                    ) : (
                                      <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                        ✓ All matched
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedReceiptFiles((prev) => ({ ...prev, [gKey]: !isFileOpen }))
                                      }
                                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                                    >
                                      {isFileOpen ? 'Close' : 'Open'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setDocToDelete(grp.docs[0])}
                                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                                      title="Delete entire uploaded file from Client, Money Tracking, and PaddleOCR"
                                    >
                                      <Trash2 className="size-3" /> Delete Entire File
                                    </button>
                                  </div>
                                </div>

                                {isFileOpen && (
                                <div className="divide-y divide-slate-100">
                                  {grp.docs.map((doc) => {
                                    const linkedTx = (detail?.transactions || []).find((tx) =>
                                      tx.linked_documents.some((m) => m.document_id === doc.id),
                                    );
                                    const isMatched = doc.is_linked && (!linkedTx || linkedTx.status === 'matched');
                                    const isHighlighted = highlightedDocId === doc.id;
                                    const diffTx = linkedTx && linkedTx.status === 'partial' ? linkedTx : null;
                                    const statusReason = doc.receipt_status && doc.receipt_status !== 'Matched'
                                      ? doc.receipt_status
                                      : diffTx
                                        ? `Amount differs (-${formatMoneyLocale(diffTx.amount_out, diffTx.currency)})`
                                        : 'No matching transaction';

                                    return (
                                      <div
                                        key={doc.id}
                                        className={`flex flex-wrap items-center gap-3 px-3 py-2.5 text-xs ${
                                          !isMatched ? 'bg-rose-50/40' : ''
                                        } ${isHighlighted ? 'ring-2 ring-blue-400 bg-blue-50/50' : ''}`}
                                      >
                                        <span className="w-12 shrink-0 font-mono text-slate-600">{formatShortDate(doc.date)}</span>
                                        <div className="w-40 shrink-0 flex items-center gap-1.5 min-w-0">
                                          <FileText className="size-3.5 shrink-0 text-slate-400" />
                                          {grp.fileId ? (
                                            <button
                                              type="button"
                                              onClick={() => void openFileInBrowser(grp.fileId, grp.baseName)}
                                              className="font-semibold text-blue-700 hover:underline truncate text-left"
                                              title={doc.filename}
                                            >
                                              {doc.filename}
                                            </button>
                                          ) : (
                                            <span className="font-semibold text-slate-900 truncate" title={doc.filename}>{doc.filename}</span>
                                          )}
                                        </div>

                                        <div className="flex-1 min-w-[240px]">
                                          {isMatched ? (
                                            <div className="rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-1.5 text-[11px] font-medium text-emerald-900">
                                              ✓ {doc.document_type || 'Invoice'} · {doc.vendor || '—'} · -{formatMoneyLocale(doc.amount, doc.currency)}
                                              {linkedTx
                                                ? ` · matches transaction ${formatShortDate(linkedTx.date)} · -${formatMoneyLocale(linkedTx.amount_out, linkedTx.currency)}`
                                                : ' · matched'}
                                            </div>
                                          ) : (
                                            <div className="rounded-lg border border-rose-200 bg-rose-50/90 px-3 py-1.5 text-[11px] font-medium text-rose-900">
                                              ! {doc.document_type || 'Invoice'} · {doc.vendor || '—'} · -{formatMoneyLocale(doc.amount, doc.currency)} — {statusReason}
                                            </div>
                                          )}
                                        </div>

                                        <div className="flex items-center gap-1.5 shrink-0">
                                          {!isMatched && (
                                            <>
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  const targetIds = diffTx
                                                    ? [diffTx.id]
                                                    : openTxs.length > 0
                                                      ? [openTxs[0].id]
                                                      : [];
                                                  if (targetIds.length === 0) {
                                                    showToast('No open transaction in this month to attach this query to.', true);
                                                    return;
                                                  }
                                                  setAskModal({
                                                    title: `Ask client: ${doc.filename}`,
                                                    txIds: targetIds,
                                                    defaultNote: `Please clarify or re-upload ${doc.filename} (${doc.vendor || 'receipt'}, ${formatMoneyLocale(doc.amount, doc.currency)}).`,
                                                  });
                                                  setAskNote(`Please clarify or re-upload ${doc.filename} (${doc.vendor || 'receipt'}, ${formatMoneyLocale(doc.amount, doc.currency)}).`);
                                                }}
                                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                                              >
                                                Ask client
                                              </button>
                                              {diffTx && (
                                                <button
                                                  type="button"
                                                  onClick={() => void handleMarkNoReceiptNeeded(diffTx)}
                                                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                                                >
                                                  Accept difference
                                                </button>
                                              )}
                                            </>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                                )}
                              </div>
                            );
                            });
                          })()}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* LEVEL 2B: CASH DRILL-DOWN (CASH BOOK | RECEIPTS) */}
      {selectedClientId && scope === 'cash' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
            <button
              type="button"
              onClick={() => setCashTab('cashbook')}
              className={`rounded-xl px-4 py-1.5 text-xs font-bold transition ${
                cashTab === 'cashbook' ? 'bg-[#13332B] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Cash book
            </button>
            <button
              type="button"
              onClick={() => setCashTab('receipts')}
              className={`rounded-xl px-4 py-1.5 text-xs font-bold transition ${
                cashTab === 'receipts' ? 'bg-[#13332B] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Receipts ({
                (() => {
                  const docs = (detail?.documents || []).filter((d) => {
                    const dt = d.document_type.toLowerCase();
                    return dt.includes('cash') || dt.includes('z_report') || dt.includes('z-report');
                  });
                  const docFileNames = new Set(docs.map((d) => d.filename.toLowerCase()).filter(Boolean));
                  const extraRecs = cashRecords.filter((r) => {
                    const data = (r.data || {}) as Record<string, unknown>;
                    const grp = String(data.document_group || '').toLowerCase();
                    const fname = String(data.file_name || '').toLowerCase();
                    return (grp === 'cash_receipt' || grp === 'z_report' || grp === 'cash_book_page') && (!fname || !docFileNames.has(fname));
                  });
                  return docs.length + extraRecs.length;
                })()
              })
            </button>
          </div>

          {cashMonths.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              No cash book entries or cash statements recorded yet.
            </div>
          ) : (
            cashMonths.map((month) => {
              const isExpanded = expandedMonths[`cash:${month}`] ?? cashMonths[0] === month;
              const monthCashStmts = cashStatements.filter((s) => (s.month || '').slice(0, 7) === month);
              const stmt = monthCashStmts.find((s) => (txByStatementId.get(s.id) || []).length > 0) || monthCashStmts[0];
              const txs = monthCashStmts.flatMap((s) => txByStatementId.get(s.id) || []);
              const stmtFileIds = new Set(cashStatements.map((s) => s.drive_file_id).filter(Boolean));
              const stmtFileNames = new Set(cashStatements.map((s) => (s.filename || '').trim().toLowerCase()).filter(Boolean));
              const monthCashRecords = cashRecords.filter((r) => {
                const data = (r.data || {}) as Record<string, unknown>;
                const m = String(data.period || data.date || '').slice(0, 7);
                const grp = String(data.document_group || '').toLowerCase();
                if (m !== month || grp === 'cash_receipt') return false;
                const fid = String(data.file_id || '');
                const fname = String(data.file_name || '').trim().toLowerCase();
                if ((fid && stmtFileIds.has(fid)) || (fname && stmtFileNames.has(fname))) return false;
                if (grp === 'cash_entry') {
                  return !txs.some((transaction) => cashEntryRecordId(transaction.note) === r.id);
                }
                return txs.length === 0 || Boolean(fid);
              });
              const openTxs = txs.filter(
                (t) => Number(t.amount_out) > 0 && (t.status === 'unmatched' || t.status === 'partial'),
              );
              const csvDone = generatedCsvKeys.has(`cash:${month}`);
              const cashSourceStats = new Map<string, { count: number; cashIn: number; cashOut: number; currency: string }>();
              const addCashSource = (label: string, cashIn: number, cashOut: number, currency: string) => {
                const current = cashSourceStats.get(label) || { count: 0, cashIn: 0, cashOut: 0, currency };
                current.count += 1;
                current.cashIn += cashIn;
                current.cashOut += cashOut;
                cashSourceStats.set(label, current);
              };
              for (const transaction of txs) {
                addCashSource(
                  cashTransactionSource(transaction, monthCashStmts),
                  Number(transaction.amount_in) || 0,
                  Number(transaction.amount_out) || 0,
                  transaction.currency || 'EUR',
                );
              }
              for (const rec of monthCashRecords) {
                const data = (rec.data || {}) as Record<string, unknown>;
                const direction = String(data.direction || '').toLowerCase();
                const amount = Math.abs(Number(data.amount) || 0);
                addCashSource(cashSourceLabel({
                  group: String(data.document_group || ''),
                  sourceGroup: String(data.source_document_group || ''),
                  cashMethod: String(data.cash_method || ''),
                  sourceType: String(data.source_type || ''),
                  description: String(data.description || ''),
                }), direction === 'income' ? amount : 0, direction === 'expense' ? amount : 0, 'EUR');
              }
              const sourceSummaries = Array.from(cashSourceStats, ([label, stats]) => ({ label, ...stats }));
              const sourceLabels = sourceSummaries.map((summary) => summary.label);
              const sourceLabel = sourceLabels.length === 1
                ? sourceLabels[0]
                : sourceLabels.length > 1
                  ? 'Mixed methods'
                  : 'Uploaded & read';
              const cashDocs = (detail?.documents || []).filter((d) => {
                const dt = d.document_type.toLowerCase();
                return (d.month || '').slice(0, 7) === month && (dt.includes('cash') || dt.includes('z_report') || dt.includes('z-report'));
              });
              const cashDocFileNames = new Set(cashDocs.map((d) => d.filename.toLowerCase()).filter(Boolean));
              const monthReceiptRecords = cashRecords.filter((r) => {
                const data = (r.data || {}) as Record<string, unknown>;
                const m = String(data.period || data.date || '').slice(0, 7);
                const grp = String(data.document_group || '').toLowerCase();
                const fname = String(data.file_name || '').toLowerCase();
                return m === month && (grp === 'cash_receipt' || grp === 'z_report' || grp === 'cash_book_page') && (!fname || !cashDocFileNames.has(fname));
              });
              const totalCashEntries = txs.length + monthCashRecords.length;
              const usedKNumbers = new Set(txs.map((_, idx) => `K-${String(idx + 1).padStart(3, '0')}`));

              return (
                <div key={month} className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setExpandedMonths((prev) => ({ ...prev, [`cash:${month}`]: !isExpanded }))}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 bg-slate-50/80 hover:bg-slate-100/80 transition text-left"
                  >
                    <div className="flex items-center gap-2">
                      {isExpanded ? <ChevronDown className="size-4 text-slate-500" /> : <ChevronRight className="size-4 text-slate-500" />}
                      <span className="text-sm font-bold text-slate-900">{formatMonthLabel(month)}</span>
                      <span className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        {sourceLabel}
                      </span>
                      {statusPill(openTxs.length, !stmt && monthCashRecords.length === 0, csvDone)}
                    </div>
                    <span className="text-[11px] font-mono text-slate-500">{totalCashEntries} entry(ies)</span>
                  </button>

                  {isExpanded && (
                    <div className="p-4 space-y-4">
                      {sourceLabels.length > 0 && (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          {sourceSummaries.map(({ label, count, cashIn, cashOut, currency }) => (
                            <div key={label} className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-800">{label}</span>
                                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                  {count} {count === 1 ? 'entry' : 'entries'}
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap gap-x-3 text-[11px]">
                                <span className="font-semibold text-emerald-700">In {formatMoneyLocale(cashIn, currency)}</span>
                                <span className="font-semibold text-rose-700">Out {formatMoneyLocale(cashOut, currency)}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      {monthCashStmts.length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
                          <span className="text-[11px] font-semibold text-slate-600">
                            Cash Statement(s) ({monthCashStmts.length})
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            {monthCashStmts.map((s) => (
                              <div key={s.id} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px]">
                                <span className="font-medium text-slate-800 max-w-[200px] truncate">{s.filename || 'Cash statement'}</span>
                                {s.drive_file_id && (
                                  <button
                                    type="button"
                                    onClick={() => void openFileInBrowser(s.drive_file_id || '', s.filename || 'cash.pdf')}
                                    className="font-semibold text-blue-700 hover:underline"
                                  >
                                    Open
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setStmtToDelete(s)}
                                  className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 hover:bg-rose-100"
                                  title="Delete statement from Client Portal, Bookkeeping, Money Tracking, and OCR"
                                >
                                  <Trash2 className="size-3" /> Delete
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {cashTab === 'cashbook' ? (
                        <div className="overflow-x-auto rounded-xl border border-slate-200">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                              <tr>
                                <th className="px-3 py-2">K-No.</th>
                                <th className="px-3 py-2">Date</th>
                                <th className="px-3 py-2">Text</th>
                                <th className="px-3 py-2 text-right">Amount</th>
                                <th className="px-3 py-2">Receipt / Status</th>
                                <th className="px-3 py-2 text-right">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {txs.map((tx, idx) => {
                                const isOut = Number(tx.amount_out) > 0;
                                const amt = isOut ? -Number(tx.amount_out) : Number(tx.amount_in);
                                const isOpen = isOut && (tx.status === 'unmatched' || tx.status === 'partial');
                                return (
                                  <tr key={tx.id} className={isOpen ? 'bg-rose-50/50' : ''}>
                                    <td className="px-3 py-2 font-mono text-slate-500">K-{String(idx + 1).padStart(3, '0')}</td>
                                    <td className="px-3 py-2 font-mono whitespace-nowrap">{tx.date}</td>
                                    <td className="px-3 py-2 font-medium text-slate-900">
                                      <div>{tx.description}</div>
                                      <span className="mt-1 inline-flex rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                                        {cashTransactionSource(tx, monthCashStmts)}
                                      </span>
                                    </td>
                                    <td className={`px-3 py-2 text-right font-mono font-bold ${isOut ? 'text-rose-700' : 'text-emerald-700'}`}>
                                      {formatMoneyLocale(amt, tx.currency)}
                                    </td>
                                    <td className="px-3 py-2">
                                      {isOpen ? (
                                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                                          {requestedTxIds[tx.id] ? 'Requested' : 'Receipt missing'}
                                        </span>
                                      ) : (
                                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">✓ Matched</span>
                                      )}
                                    </td>
                                    <td className="px-3 py-2 text-right whitespace-nowrap">
                                      <div className="inline-flex items-center gap-1">
                                        {isOpen && (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() => void handleRequestReceipts([tx.id])}
                                              className="rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700"
                                            >
                                              Request
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => void handleMarkNoReceiptNeeded(tx)}
                                              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700"
                                            >
                                              No receipt needed
                                            </button>
                                          </>
                                        )}
                                        {tx.note && tx.note.startsWith('Client cash entry ') && (() => {
                                          const recId = tx.note.replace('Client cash entry ', '').trim();
                                          const rec = records.find((r) => r.id === recId);
                                          if (!rec) return null;
                                          return (
                                            <button
                                              type="button"
                                              onClick={() => setRecordToDelete(rec)}
                                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                                              title="Delete entry from Client Portal, Bookkeeping, and Money Tracking"
                                            >
                                              <Trash2 className="size-3" /> Delete
                                            </button>
                                          );
                                        })()}
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                              {monthCashRecords.map((rec, idx) => {
                                const data = (rec.data || {}) as Record<string, unknown>;
                                const grp = String(data.document_group || '');
                                const isExpense = String(data.direction || '').toLowerCase() === 'expense';
                                const rawAmt = Number(data.amount || 0);
                                const amt = isExpense ? -Math.abs(rawAmt) : rawAmt;
                                const fileId = String(data.file_id || '');
                                const fileName = String(data.file_name || data.description || grp || 'Cash item');
                                const methodLabel = cashSourceLabel({
                                  group: grp,
                                  sourceGroup: String(data.source_document_group || ''),
                                  cashMethod: String(data.cash_method || ''),
                                  sourceType: String(data.source_type || ''),
                                  description: String(data.description || ''),
                                });
                                const preferredKNum = String(data.k_number || '').trim();
                                let nextKNumIndex = txs.length + idx + 1;
                                let kNum = preferredKNum;
                                if (!kNum || usedKNumbers.has(kNum)) {
                                  do {
                                    kNum = `K-${String(nextKNumIndex++).padStart(3, '0')}`;
                                  } while (usedKNumbers.has(kNum));
                                }
                                usedKNumbers.add(kNum);
                                const dateStr = String(data.date || month);
                                return (
                                  <tr key={`rec-${rec.id}`}>
                                    <td className="px-3 py-2 font-mono text-slate-500">{kNum}</td>
                                    <td className="px-3 py-2 font-mono whitespace-nowrap">{dateStr}</td>
                                    <td className="px-3 py-2 font-medium text-slate-900">
                                      {fileId ? (
                                        <button
                                          type="button"
                                          onClick={() => void openFileInBrowser(fileId, fileName)}
                                          className="text-blue-700 hover:underline text-left"
                                        >
                                          {fileName}
                                        </button>
                                      ) : (
                                        <span>{String(data.description || fileName)}</span>
                                      )}
                                      <span className="ml-2 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                        {methodLabel}
                                      </span>
                                    </td>
                                    <td className={`px-3 py-2 text-right font-mono font-bold ${isExpense ? 'text-rose-700' : 'text-emerald-700'}`}>
                                      {rawAmt ? formatMoneyLocale(amt, 'EUR') : '—'}
                                    </td>
                                    <td className="px-3 py-2">
                                      <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                                        {rec.status || 'Received'}
                                      </span>
                                    </td>
                                    <td className="px-3 py-2 text-right whitespace-nowrap">
                                      <div className="inline-flex items-center gap-1">
                                        {fileId && (
                                          <button
                                            type="button"
                                            onClick={() => void openFileInBrowser(fileId, fileName)}
                                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                                          >
                                            Open
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => setRecordToDelete(rec)}
                                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                                          title="Delete from Client Portal, Bookkeeping, Money Tracking, and OCR"
                                        >
                                          <Trash2 className="size-3" /> Delete
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="overflow-x-auto rounded-xl border border-slate-200">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                              <tr>
                                <th className="px-3 py-2">Cash Receipt / Z-Report</th>
                                <th className="px-3 py-2 text-right">Amount</th>
                                <th className="px-3 py-2">Status</th>
                                <th className="px-3 py-2 text-right">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {cashDocs.map((doc) => (
                                <tr key={doc.id}>
                                  <td className="px-3 py-2 font-bold text-blue-700">{doc.filename}</td>
                                  <td className="px-3 py-2 text-right font-mono">{formatMoneyLocale(doc.amount, doc.currency)}</td>
                                  <td className="px-3 py-2">
                                    {doc.is_linked ? (
                                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">✓ Matched</span>
                                    ) : (
                                      <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">! Unmatched</span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2 text-right">
                                    <button
                                      type="button"
                                      onClick={() => setDocToDelete(doc)}
                                      className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700"
                                    >
                                      Remove
                                    </button>
                                  </td>
                                </tr>
                              ))}
                              {monthReceiptRecords.map((rec) => {
                                const data = (rec.data || {}) as Record<string, unknown>;
                                const fileId = String(data.file_id || '');
                                const fileName = String(data.file_name || data.description || 'Cash upload');
                                const rawAmt = Number(data.amount || 0);
                                return (
                                  <tr key={`rec-doc-${rec.id}`}>
                                    <td className="px-3 py-2 font-bold text-blue-700">
                                      {fileId ? (
                                        <button
                                          type="button"
                                          onClick={() => void openFileInBrowser(fileId, fileName)}
                                          className="hover:underline text-left"
                                        >
                                          {fileName}
                                        </button>
                                      ) : (
                                        fileName
                                      )}
                                    </td>
                                    <td className="px-3 py-2 text-right font-mono">{rawAmt ? formatMoneyLocale(rawAmt, 'EUR') : '—'}</td>
                                    <td className="px-3 py-2">
                                      <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                                        {rec.status || 'Uploaded'}
                                      </span>
                                    </td>
                                    <td className="px-3 py-2 text-right whitespace-nowrap">
                                      <div className="inline-flex items-center gap-1">
                                        {fileId && (
                                          <button
                                            type="button"
                                            onClick={() => void openFileInBrowser(fileId, fileName)}
                                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700"
                                          >
                                            Open
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => setRecordToDelete(rec)}
                                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                                          title="Delete from Client Portal, Bookkeeping, Money Tracking, and OCR"
                                        >
                                          <Trash2 className="size-3" /> Delete
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                              {cashDocs.length === 0 && monthReceiptRecords.length === 0 && (
                                <tr>
                                  <td colSpan={4} className="px-3 py-6 text-center text-slate-500">No cash receipts uploaded.</td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* DELETE BANK ACCOUNT MODAL */}
      {accountToDelete && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="size-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-bold text-slate-900">Delete Bank Account?</h4>
                <p className="text-xs text-slate-600 mt-1">
                  This will remove <strong>{accountToDelete.bank_name} ···· {(accountToDelete.iban || '').slice(-4)}</strong> and cascade-remove its statements, transactions, alerts, and OCR records across the Client Portal and Money Tracking (Google Drive archive is preserved).
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAccountToDelete(null)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmDeleteAccount()}
                className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                Delete Account
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE STATEMENT MODAL */}
      {stmtToDelete && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="size-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-bold text-slate-900">Delete Uploaded Statement File?</h4>
                <p className="text-xs text-slate-600 mt-1">
                  This will remove <strong>{stmtToDelete.filename}</strong> and all its transactions and alerts from the Client Portal, Money Tracking, and PaddleOCR (Drive archive is preserved).
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStmtToDelete(null)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmDeleteStatement()}
                className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                Delete Statement File
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE RECEIPT MODAL */}
      {docToDelete && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="size-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-bold text-slate-900">Delete Entire Uploaded Receipt File?</h4>
                <p className="text-xs text-slate-600 mt-1">
                  This will remove <strong>{docToDelete.filename.replace(/\s*\(p\.\d+(?:-\d+)?\)$/, '')}</strong> (all pages) from Money Tracking, Client Portal, and PaddleOCR (Drive archive is preserved).
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDocToDelete(null)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmDeleteDoc()}
                className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                Remove Receipt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CLIENT BOOKKEEPING RECORD MODAL */}
      {recordToDelete && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="size-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-bold text-slate-900">Delete Entry / File?</h4>
                <p className="text-xs text-slate-600 mt-1">
                  This will remove{' '}
                  <strong>
                    {String((recordToDelete.data as Record<string, unknown>)?.file_name || (recordToDelete.data as Record<string, unknown>)?.description || 'this entry')}
                  </strong>{' '}
                  from the Client Portal, Admin Bookkeeping, Money Tracking, and PaddleOCR (Google Drive archive is preserved).
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRecordToDelete(null)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmDeleteRecord()}
                className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                Delete Everywhere
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ASK CLIENT MODAL */}
      {askModal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <MessageSquare className="size-4 text-blue-600" /> {askModal.title}
              </h4>
              <button type="button" onClick={() => setAskModal(null)}><X className="size-4 text-slate-400" /></button>
            </div>
            <textarea
              rows={3}
              value={askNote}
              onChange={(e) => setAskNote(e.target.value)}
              className="w-full rounded-xl border border-slate-200 p-2.5 text-xs focus:outline-none focus:border-emerald-600"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAskModal(null)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || !askNote.trim()}
                onClick={async () => {
                  const ids = askModal.txIds;
                  const stmtReq = askModal.statementRequest;
                  const noteVal = askNote.trim();
                  setAskModal(null);
                  if (stmtReq && selectedClientId) {
                    try {
                      setBusy(true);
                      await requestMissingStatement(selectedClientId, { ...stmtReq, note: noteVal });
                      setRequestedStmtMonths((prev) => ({
                        ...prev,
                        [`${stmtReq.account_id || ''}:${stmtReq.month}`]: true,
                      }));
                      showToast(`Sent statement request for ${formatMonthLabel(stmtReq.month)} to client app.`);
                      setRefreshKey((k) => k + 1);
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Could not send request.', true);
                    } finally {
                      setBusy(false);
                    }
                  } else {
                    await handleRequestReceipts(ids, noteVal);
                  }
                }}
                className="rounded-xl bg-[#13332B] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
              >
                Send to Client App
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
