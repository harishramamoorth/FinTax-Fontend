'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  Trash2,
  UploadCloud,
  Wallet,
  X,
} from 'lucide-react';
import { Button, Panel } from '@/components/ui/primitives';
import StatementUploadWizard from '../../../client/components/StatementUploadWizard';
import { formatMoneyLocale, maskIban } from '@/lib/ibanAndCurrency';
import {
  approveMoneyAccount,
  bulkRequestMissingDocuments,
  cleanupClientMoneyData,
  decideSuggestedMatch,
  deleteMoneyStatementCascade,
  editTransactionRow,
  downloadAdminMoneyExport,
  fetchAdminClientBookkeepingFile,
  fetchAdminClientBookkeepingRecords,
  fetchAdminClientMoneyDetail,
  fetchAdminMoneyClients,
  manualMatchTransaction,
  markTransactionExplained,
  requestMissingDocumentForAlert,
  requestMissingStatement,
  type AdminClientBookkeepingRecord,
  type AdminClientMoneyDetail,
  type AdminMoneyClientSummary,
  type ClientHealthStatus,
  type MoneyTransactionItem,
} from '@/services/moneyTracking';
import { getBackendBaseUrl } from '@/services/driveFiles';
import { subscribeLiveEvents } from '@/services/liveEvents';

const TX_SEPA_PREFIX_RE = /^(?:EURO-UEBERWEISUNG|UEBERWEISUNG|AUSLANDSGESCHAEFT|LASTSCHRIFT|SEPA-LASTSCHRIFT|BASISLASTSCHRIFT|GUTSCHRIFT|KARTENZAHLUNG)(?:\s+PN\s*:\s*\d+)?\s*/i;

function formatTxTitle(tx: MoneyTransactionItem): { title: string; subtitle: string } {
  const raw = (tx.description || '').trim();
  const cpRaw = (tx.counterparty || '').trim();
  const cleanCp = cpRaw.replace(TX_SEPA_PREFIX_RE, '').trim();
  const cleanDesc = raw.replace(TX_SEPA_PREFIX_RE, '').trim();
  const title = cleanCp || cleanDesc.split(/\s{2,}|\s·\s|\s\|\s/)[0] || raw || 'Transaction';
  const subtitle = raw && raw !== title ? raw : '';
  return { title, subtitle };
}

const STATEMENT_ALERT_TYPES = new Set(['balance_mismatch', 'balance_continuity', 'iban_mismatch']);
const ALERT_SEVERITY_ORDER = { red: 0, yellow: 1, info: 2 } as const;
const ALERT_TYPE_LABELS: Record<string, string> = {
  balance_mismatch: 'Statement balance mismatch',
  balance_continuity: 'Balance does not carry over',
  currency_mismatch: 'Currency mismatch',
  duplicate_transactions: 'Possible duplicate transactions',
  iban_mismatch: 'Bank account mismatch',
  missing_receipts: 'Receipts needed',
  missing_statement: 'Bank statement missing',
  near_miss: 'Receipt amount does not match',
  orphan_document: 'Receipt not matched',
  round_amount_outlier: 'Large round-number payment',
  withdrawal_not_in_cash: 'Cash withdrawal not recorded',
};

function alertTypeLabel(type: string) {
  return ALERT_TYPE_LABELS[type] ?? type.replace(/_/g, ' ').replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function alertSeverityLabel(severity: 'red' | 'yellow' | 'info') {
  if (severity === 'red') return 'High priority';
  if (severity === 'yellow') return 'Needs attention';
  return 'Information';
}

function alertSeverityClasses(severity: 'red' | 'yellow' | 'info') {
  if (severity === 'red') return 'border-rose-200 bg-rose-50 text-rose-800';
  if (severity === 'yellow') return 'border-amber-200 bg-amber-50 text-amber-800';
  return 'border-sky-200 bg-sky-50 text-sky-800';
}

function alertActionLabel(type: string) {
  if (STATEMENT_ALERT_TYPES.has(type)) return 'Request corrected statement';
  if (type === 'missing_receipts') return 'Request receipts';
  return 'Review details';
}

function alertReviewTab(type: string): 'statements' | 'transactions' | 'documents' | 'alerts' {
  if (STATEMENT_ALERT_TYPES.has(type) || type === 'missing_statement') return 'statements';
  if (['currency_mismatch', 'near_miss', 'orphan_document'].includes(type)) return 'documents';
  if (['duplicate_transactions', 'round_amount_outlier', 'withdrawal_not_in_cash'].includes(type)) {
    return 'transactions';
  }
  return 'transactions';
}

function alertDescription(alert: AdminClientMoneyDetail['alerts'][number], detail: AdminClientMoneyDetail) {
  const statement = alert.statement_id
    ? detail.statements.find((item) => item.id === alert.statement_id)
    : undefined;
  const transaction = alert.transaction_id
    ? detail.transactions.find((item) => item.id === alert.transaction_id)
    : undefined;
  const account = statement?.account_id
    ? detail.accounts.find((item) => item.id === statement.account_id)
    : undefined;
  const period = statement?.period_from && statement.period_to
    ? `${statement.period_from} to ${statement.period_to}`
    : statement?.month;

  if (alert.type === 'iban_mismatch' && statement) {
    const accountDetails = account
      ? `saved ${account.bank_name || 'bank'} account ${maskIban(account.iban)}`
      : `IBAN entered on upload ${maskIban(statement.iban)}`;
    return `File "${statement.filename || 'Bank statement'}" (${period || 'period unavailable'}) contains IBAN ${maskIban(statement.file_iban)}, but the ${accountDetails}. It is excluded from account totals and reconciliation.`;
  }
  if (alert.type === 'balance_mismatch' && statement) {
    const opening = Number(statement.opening_balance) || 0;
    const totalIn = Number(statement.total_in) || 0;
    const totalOut = Number(statement.total_out) || 0;
    const expectedClosing = opening + totalIn - totalOut;
    const difference = Number(statement.balance_diff) || 0;
    const direction = difference > 0 ? 'higher' : 'lower';
    return `File "${statement.filename || 'Bank statement'}" (${period || 'period unavailable'}): opening balance ${formatMoneyLocale(opening, statement.currency)} + money in ${formatMoneyLocale(totalIn, statement.currency)} - money out ${formatMoneyLocale(totalOut, statement.currency)} = expected closing ${formatMoneyLocale(expectedClosing, statement.currency)}. The statement reports ${formatMoneyLocale(statement.closing_balance, statement.currency)}, a difference of ${formatMoneyLocale(Math.abs(difference), statement.currency)} (${direction} than expected).`;
  }
  if (alert.type === 'balance_continuity' && statement) {
    const accountIban = account?.iban || statement.iban;
    const safeMessage = accountIban && alert.message.includes(accountIban)
      ? alert.message.split(accountIban).join(maskIban(accountIban))
      : alert.message;
    return `File "${statement.filename || 'Bank statement'}" (${period || 'period unavailable'}). ${safeMessage}`;
  }
  const context = [
    statement?.filename ? `Statement: ${statement.filename}${period ? ` (${period})` : ''}` : '',
    transaction ? `${transaction.date} · ${transaction.description}` : '',
  ].filter(Boolean);
  return context.length > 0 ? `${context.join(' · ')} — ${alert.message}` : alert.message;
}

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

type TransactionEvidenceCategory =
  | 'excluded'
  | 'income'
  | 'receipt_matched'
  | 'partial'
  | 'missing'
  | 'manually_explained'
  | 'pending'
  | 'other';

function linkedEvidenceAmount(tx: MoneyTransactionItem) {
  return tx.linked_documents.reduce((sum, document) => sum + Number(document.matched_amount || 0), 0);
}

function canRequestTransactionEvidence(tx: MoneyTransactionItem) {
  return !tx.iban_mismatch && Number(tx.amount_out) > 0 && Number(tx.difference) > 0;
}

function transactionEvidenceCategory(tx: MoneyTransactionItem): TransactionEvidenceCategory {
  if (tx.iban_mismatch) return 'excluded';
  const amountIn = Number(tx.amount_in || 0);
  const amountOut = Number(tx.amount_out || 0);
  const linkedAmount = linkedEvidenceAmount(tx);
  const explainedAmount = Number(tx.matched_amount || 0);
  const difference = Number(tx.difference || 0);

  if (amountOut <= 0 && amountIn > 0) return 'income';
  if (amountOut > 0 && linkedAmount >= amountOut) return 'receipt_matched';
  if (amountOut > 0 && linkedAmount > 0 && difference > 0) return 'partial';
  if (amountOut > 0 && explainedAmount > 0 && difference <= 0) return 'manually_explained';
  if (amountOut > 0 && difference > 0) return 'missing';
  if (tx.status === 'pending') return 'pending';
  return 'other';
}

function txStatusBadge(tx: MoneyTransactionItem) {
  const category = transactionEvidenceCategory(tx);
  if (category === 'income') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 border border-sky-200 px-2.5 py-0.5 text-[10px] font-bold text-sky-700">
        Income · no receipt needed
      </span>
    );
  }
  if (category === 'excluded') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[10px] font-bold text-rose-700">
        Excluded · review only
      </span>
    );
  }
  if (category === 'receipt_matched') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
        ✓ Evidence linked
      </span>
    );
  }
  if (category === 'partial') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-bold text-amber-700">
        ◑ Partially covered
      </span>
    );
  }
  if (category === 'manually_explained') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[10px] font-bold text-blue-700">
        Explained · admin note
      </span>
    );
  }
  if (category === 'pending') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[10px] font-bold text-slate-600">
        ○ Pending review
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[10px] font-bold text-rose-700">
      ! Needs Receipt
    </span>
  );
}

interface GroupedClientBookkeepingRecord {
  record: AdminClientBookkeepingRecord;
  uploadCount: number;
}

export default function AdminMoneyTrackingPage({ adminName = 'Admin' }: { adminName?: string }) {
  const [clients, setClients] = useState<AdminMoneyClientSummary[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminClientMoneyDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lastPdfExportVersion, setLastPdfExportVersion] = useState<string | null>(null);

  // Master Table Filters
  const [clientSearch, setClientSearch] = useState('');
  const [healthFilter, setHealthFilter] = useState<string>('all');
  const [masterMonth, setMasterMonth] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'priority' | 'unexplained' | 'alerts'>('priority');

  // Detail Tabs & Filters
  const [detailTab, setDetailTab] = useState<
    'overview' | 'statements' | 'cash' | 'transactions' | 'documents' | 'client_bookkeeping' | 'alerts'
  >('overview');
  const [statementNavigation, setStatementNavigation] = useState<{ id: string | null; request: number }>({
    id: null,
    request: 0,
  });
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [filterIban, setFilterIban] = useState<string>('all');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [txSearch, setTxSearch] = useState<string>('');
  const [unlinkedDocsOnly, setUnlinkedDocsOnly] = useState<boolean>(false);
  const [ibanOptionsByClient, setIbanOptionsByClient] = useState<Record<string, string[]>>({});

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
  const [requestPreviewModal, setRequestPreviewModal] = useState<{
    mode: 'alert' | 'bulk';
    alertId?: string;
    title: string;
    items: Array<{ id: string; date: string; counterparty: string; amount: string; currency: string; reason: string }>;
    txIds: string[];
    note: string;
    presets: string[];
  } | null>(null);

  const loadClients = useCallback(async () => {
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
  }, [masterMonth]);

  const loadClientDetail = useCallback(async (cid: string) => {
    setDetailLoading(true);
    setError(null);
    try {
      const data = await fetchAdminClientMoneyDetail(cid, {
        month: filterMonth,
        iban: filterIban,
        type: filterType,
        status: 'all',
      });
      if (filterIban === 'all') {
        const ibans = [
          ...data.accounts.map((account) => account.iban).filter(Boolean),
          ...data.statements.map((statement) => statement.iban).filter(Boolean),
        ];
        setIbanOptionsByClient((previous) => ({
          ...previous,
          [data.client_id]: Array.from(new Set([...(previous[data.client_id] || []), ...ibans])).sort(),
        }));
      }
      setDetail(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to load client detail.');
    } finally {
      setDetailLoading(false);
    }
  }, [filterMonth, filterIban, filterType]);

  const loadClientBookkeeping = useCallback(async (cid: string) => {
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
  }, []);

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
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin';
      const meta = await downloadAdminMoneyExport(
        selectedClientId,
        { month: filterMonth, iban: filterIban, type: filterType, tz },
        format,
      );
      if (format === 'pdf') {
        const ver = meta.dataVersion || detail?.data_version || null;
        if (ver) setLastPdfExportVersion(ver);
        if (meta.isProvisional || detail?.is_provisional) {
          setNotice('Provisional PDF downloaded — some files are still processing. Totals may update once OCR & matching complete.');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download money report.');
    }
  };

  useEffect(() => {
    void loadClients();
  }, [masterMonth]);

  useEffect(() => {
    if (selectedClientId) void loadClientDetail(selectedClientId);
  }, [selectedClientId, filterMonth, filterIban, filterType]);

  useEffect(() => {
    if (selectedClientId) void loadClientBookkeeping(selectedClientId);
  }, [selectedClientId, loadClientBookkeeping]);

  useEffect(() => {
    const unsub = subscribeLiveEvents((event) => {
      const isConnectionEvt = event.type === 'live_events_connected';
      const isMoneyEvt = event.type === 'money_tracking_updated';
      const isFibuEvt = event.type === 'client_area_updated' && (!event.area || event.area === 'fibu');
      const isFileEvt = event.type === 'files_updated';
      const isClientAccountEvt = event.type === 'client_accounts_updated' || event.type === 'clients_updated';
      if (!isConnectionEvt && !isMoneyEvt && !isFibuEvt && !isFileEvt && !isClientAccountEvt) return;
      void loadClients();
      if (isClientAccountEvt) {
        if (event.action === 'delete' && event.client_folder === selectedClientId) {
          setSelectedClientId(null);
          setDetail(null);
          setClientBookkeeping([]);
          setClientBookkeepingError(null);
        } else if (selectedClientId && event.client_folder === selectedClientId) {
          void loadClientDetail(selectedClientId);
          void loadClientBookkeeping(selectedClientId);
        }
        return;
      }
      if (!selectedClientId || (event.client_folder && event.client_folder !== selectedClientId)) return;
      void loadClientDetail(selectedClientId);
      void loadClientBookkeeping(selectedClientId);
    });
    return () => {
      unsub();
    };
  }, [loadClients, loadClientBookkeeping, loadClientDetail, selectedClientId]);

  useEffect(() => {
    if (detailTab !== 'statements' || !statementNavigation.id) return;
    document
      .getElementById(`money-statement-${statementNavigation.id}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [detailTab, statementNavigation]);

  const navigateToStatement = (statementId?: string | null) => {
    setStatementNavigation((previous) => ({
      id: statementId || null,
      request: previous.request + 1,
    }));
    setDetailTab('statements');
  };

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
      if (
        q &&
        !t.description.toLowerCase().includes(q) &&
        !t.counterparty.toLowerCase().includes(q) &&
        !t.date.includes(q) &&
        !t.statement_filename.toLowerCase().includes(q)
      ) {
        return false;
      }
      const category = transactionEvidenceCategory(t);
      if (filterStatus === 'income' && category !== 'income') return false;
      if (filterStatus === 'receipt_matched' && category !== 'receipt_matched') return false;
      if (filterStatus === 'partial' && category !== 'partial') return false;
      if (filterStatus === 'needs_proof' && category !== 'missing' && category !== 'partial') return false;
      if (filterStatus === 'suggested' && t.suggested_matches.length === 0) return false;
      if (filterStatus === 'missing' && category !== 'missing') return false;
      if (filterStatus === 'manually_explained' && category !== 'manually_explained') return false;
      if (filterStatus === 'excluded' && category !== 'excluded') return false;
      if (filterStatus === 'pending' && category !== 'pending') return false;
      return true;
    });
  }, [detail, filterStatus, txSearch]);
  const requestableTransactions = useMemo(
    () => filteredTransactions.filter(canRequestTransactionEvidence),
    [filteredTransactions],
  );
  const filteredDocuments = useMemo(
    () => (detail?.documents || []).filter((document) => !unlinkedDocsOnly || !document.is_linked),
    [detail, unlinkedDocsOnly],
  );

  const filteredClientBookkeeping = useMemo(() => {
    const cashGroups = new Set([
      'cash_entry',
      'cash_book_page',
      'z_report',
      'cash_receipt',
      'cash_statement',
      'cash_mode',
      'cash_month_submitted',
    ]);
    const normFilterIban = filterIban === 'all' ? '' : filterIban.replace(/\s+/g, '').toUpperCase();
    return clientBookkeeping.filter((record) => {
      const rdata = (record.data || {}) as Record<string, unknown>;
      const period = String(rdata.period || rdata.date || '').slice(0, 7);
      if (filterMonth !== 'all' && period && period !== filterMonth) {
        return false;
      }
      const grp = String(rdata.document_group || '').toLowerCase();
      const isCashRec = cashGroups.has(grp) || String(record.record_type) === 'cash_mode';
      if (filterType === 'cash' && !isCashRec) return false;
      if (filterType === 'bank' && isCashRec) return false;
      if (normFilterIban) {
        const recIban = String(rdata.account_iban || rdata.iban || '')
          .replace(/\s+/g, '')
          .toUpperCase();
        if (recIban && recIban !== normFilterIban) return false;
      }
      return true;
    });
  }, [clientBookkeeping, filterMonth, filterType, filterIban]);

  const clientBookkeepingView = useMemo(() => {
    const files = new Map<string, GroupedClientBookkeepingRecord>();
    const otherEntries: GroupedClientBookkeepingRecord[] = [];
    const accountRecords: AdminClientBookkeepingRecord[] = [];
    const actionRequests: AdminClientBookkeepingRecord[] = [];
    let fileUploadEvents = 0;

    for (const record of filteredClientBookkeeping) {
      if (record.record_type === 'action_request') {
        actionRequests.push(record);
        continue;
      }
      if (record.record_type === 'bank_account') {
        accountRecords.push(record);
        continue;
      }

      const fileId = record.data.file_id;
      if (!fileId) {
        otherEntries.push({ record, uploadCount: 1 });
        continue;
      }

      fileUploadEvents += 1;
      const identity = record.data.file_hash
        ? `hash:${record.data.file_hash}`
        : `file:${fileId}`;
      const existing = files.get(identity);
      if (existing) {
        existing.uploadCount += 1;
      } else {
        files.set(identity, { record, uploadCount: 1 });
      }
    }

    const items = [...files.values(), ...otherEntries].sort((a, b) =>
      b.record.created_at.localeCompare(a.record.created_at),
    );
    return {
      items,
      accountRecords,
      actionRequests,
      uniqueFileCount: files.size,
      fileUploadEvents,
    };
  }, [filteredClientBookkeeping]);

  const activeTx = useMemo(
    () => (detail?.transactions || []).find((t) => t.id === activeTxId) || null,
    [detail, activeTxId],
  );

  const availableIbans = useMemo(() => {
    const clientId = detail?.client_id;
    const s = new Set(ibanOptionsByClient[clientId || ''] || []);
    (detail?.accounts || []).forEach((account) => account.iban && s.add(account.iban));
    (detail?.statements || []).forEach((statement) => statement.iban && s.add(statement.iban));
    return Array.from(s).sort();
  }, [detail, ibanOptionsByClient]);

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

  const handleAlertAction = (alert: AdminClientMoneyDetail['alerts'][number]) => {
    if (STATEMENT_ALERT_TYPES.has(alert.type) || alert.type === 'missing_receipts') {
      void handleRequestMissingDoc(alert.id);
      return;
    }
    setDetailTab(alertReviewTab(alert.type));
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

  const openAlertRequestPreview = (alertId: string) => {
    const alert = detail?.alerts.find((item) => item.id === alertId);
    if (!alert) return;
    const isStmt = STATEMENT_ALERT_TYPES.has(alert.type);
    const matchingTxs = isStmt
      ? []
      : (detail?.transactions || []).filter((tx) => {
          if (!canRequestTransactionEvidence(tx)) return false;
          if (alert.transaction_id) return tx.id === alert.transaction_id;
          if (alert.statement_id) return tx.statement_id === alert.statement_id;
          return true;
        });
    const items = isStmt
      ? [{
          id: alert.statement_id || alert.id,
          date: alert.month || '',
          counterparty: alert.message,
          amount: '—',
          currency: detail?.currency || 'EUR',
          reason: alert.type,
        }]
      : matchingTxs.map((tx) => ({
          id: tx.id,
          date: tx.date,
          counterparty: tx.counterparty || tx.description,
          amount: tx.amount_out,
          currency: tx.currency,
          reason: tx.status === 'partial' ? 'Partial receipt' : 'Missing receipt',
        }));
    const presets = isStmt
      ? [
          'Please upload a complete bank statement for this period.',
          'Please upload a corrected statement with matching opening and closing balances.',
        ]
      : [
          'Please upload the missing invoices/receipts for these payments.',
          'Please clarify or provide proof for these expenses.',
        ];
    setRequestPreviewModal({
      mode: 'alert',
      alertId,
      title: isStmt ? 'Request Corrected Statement' : 'Request Missing Receipts',
      items,
      txIds: matchingTxs.map((t) => t.id),
      note: presets[0],
      presets,
    });
  };

  const openBulkRequestPreview = (candidateIds: string[]) => {
    if (!selectedClientId || candidateIds.length === 0) return;
    const requestable = (detail?.transactions || []).filter(
      (tx) => candidateIds.includes(tx.id) && canRequestTransactionEvidence(tx),
    );
    if (requestable.length === 0) {
      setError('Select an account expense that still needs a receipt or explanation.');
      return;
    }
    const presets = [
      'Please upload the missing invoices/receipts for these payments.',
      'Please clarify or provide proof for these expenses.',
    ];
    setRequestPreviewModal({
      mode: 'bulk',
      title: `Request Receipts (${requestable.length} item${requestable.length === 1 ? '' : 's'})`,
      items: requestable.map((tx) => ({
        id: tx.id,
        date: tx.date,
        counterparty: tx.counterparty || tx.description,
        amount: tx.amount_out,
        currency: tx.currency,
        reason: tx.status === 'partial' ? 'Partial receipt' : 'Missing receipt',
      })),
      txIds: requestable.map((t) => t.id),
      note: presets[0],
      presets,
    });
  };

  const confirmSendRequestPreview = async () => {
    if (!requestPreviewModal || !selectedClientId) return;
    setActionBusy(true);
    try {
      if (requestPreviewModal.mode === 'alert' && requestPreviewModal.alertId) {
        const res = await requestMissingDocumentForAlert(
          requestPreviewModal.alertId,
          requestPreviewModal.note,
          adminName,
        );
        setNotice(`Action request sent to client (${requestPreviewModal.items.length} item(s)): ${res.message_sent}`);
      } else {
        const res = await bulkRequestMissingDocuments(
          selectedClientId,
          requestPreviewModal.txIds,
          requestPreviewModal.note,
          adminName,
        );
        setNotice(`Sent action request for ${res.count} expense(s) to the client portal.`);
        setSelectedTxIds([]);
      }
      setRequestPreviewModal(null);
      await loadClientDetail(selectedClientId);
    } catch (err: any) {
      setError(err?.message || 'Failed to send action request to client.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleRequestMissingDoc = (alertId: string) => {
    openAlertRequestPreview(alertId);
  };

  const handleBulkRequest = () => {
    openBulkRequestPreview(selectedTxIds);
  };

  const backendBase = getBackendBaseUrl();
  const statementIssueAlerts = (detail?.alerts ?? []).filter(
    (alert) =>
      !alert.resolved &&
      ['balance_mismatch', 'balance_continuity', 'iban_mismatch'].includes(alert.type),
  );
  const statementIssueLabels = [
    statementIssueAlerts.some((alert) => alert.type === 'balance_mismatch') ? 'balance mismatch' : '',
    statementIssueAlerts.some((alert) => alert.type === 'balance_continuity') ? 'continuity mismatch' : '',
    statementIssueAlerts.some((alert) => alert.type === 'iban_mismatch') ? 'IBAN mismatch' : '',
  ].filter(Boolean);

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
    const reportableTxs = txs.filter((t) => !t.iban_mismatch);
    const expensesNeedingProof = reportableTxs.filter(
      (t) => Number(t.amount_out) > 0 && Number(t.difference) > 0,
    );
    return {
      all: txs.length,
      income: reportableTxs.filter((t) => transactionEvidenceCategory(t) === 'income').length,
      receiptMatched: reportableTxs.filter((t) => transactionEvidenceCategory(t) === 'receipt_matched').length,
      partial: reportableTxs.filter((t) => transactionEvidenceCategory(t) === 'partial').length,
      needsProof: expensesNeedingProof.length,
      noFileLinked: reportableTxs.filter((t) => transactionEvidenceCategory(t) === 'missing').length,
      manuallyExplained: reportableTxs.filter((t) => transactionEvidenceCategory(t) === 'manually_explained').length,
      pending: reportableTxs.filter((t) => transactionEvidenceCategory(t) === 'pending').length,
      excluded: txs.filter((t) => t.iban_mismatch).length,
      accountUnmatched: expensesNeedingProof.length,
      excludedUnmatched: txs.filter(
        (t) => t.iban_mismatch && Number(t.amount_out) > 0 && Number(t.difference) > 0,
      ).length,
      receiptLinkedTotal: reportableTxs.reduce((sum, tx) => sum + linkedEvidenceAmount(tx), 0),
      receiptLinkedExpenses: reportableTxs.filter((tx) => linkedEvidenceAmount(tx) > 0).length,
      suggested: reportableTxs.filter((t) => t.suggested_matches.length > 0).length,
    };
  }, [detail]);
  const sortedAlerts = useMemo(
    () =>
      [...(detail?.alerts || [])].sort(
        (a, b) =>
          Number(a.resolved) - Number(b.resolved) ||
          ALERT_SEVERITY_ORDER[a.severity] - ALERT_SEVERITY_ORDER[b.severity] ||
          b.created_at.localeCompare(a.created_at),
      ),
    [detail],
  );
  const openAlerts = sortedAlerts.filter((alert) => !alert.resolved);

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
                        {c.excluded_iban_mismatch_statements_count > 0 && (
                          <p className="text-[11px] font-semibold text-rose-700">
                            {c.excluded_iban_mismatch_statements_count} IBAN-mismatch statement
                            {c.excluded_iban_mismatch_statements_count === 1 ? '' : 's'} excluded from totals
                          </p>
                        )}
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
              title="Upload a bank or cash statement for this client"
              icon={<UploadCloud className="size-3.5" />}
              onClick={() => {
                setUploadModalType('bank');
                setUploadModalOpen(true);
              }}
            >
              + Upload Bank / Cash Statement
            </Button>
            {requestableTransactions.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                title="Request missing receipts from the client"
                icon={<Mail className="size-3.5" />}
                onClick={() => openBulkRequestPreview(requestableTransactions.map((t) => t.id))}
              >
                Request Receipts
              </Button>
            )}
            <button
              type="button"
              title="Download styled Excel reconciliation workbook"
              onClick={() => void downloadMoneyReport('xlsx')}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
            >
              <FileSpreadsheet className="size-3.5" /> Excel (.xlsx)
            </button>
            <button
              type="button"
              title="Download structured PDF reconciliation report"
              onClick={() => void downloadMoneyReport('pdf')}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800 hover:bg-blue-100"
            >
              <FileText className="size-3.5" /> PDF Report
              {detail?.is_provisional && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                  Provisional
                </span>
              )}
            </button>
            {lastPdfExportVersion && detail?.data_version && lastPdfExportVersion !== detail.data_version && (
              <span
                className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800"
                title="Data has changed since your last PDF download. Click PDF Report to download the latest version."
              >
                Newer data available
              </span>
            )}
            <Button
              size="sm"
              variant="outline"
              title="Remove stale alerts, orphan rows, and re-sync OCR receipts"
              disabled={actionBusy}
              onClick={async () => {
                if (!selectedClientId) return;
                try {
                  setActionBusy(true);
                  const res = await cleanupClientMoneyData(selectedClientId);
                  setNotice(
                    `Cleaned up stale alerts (${res.unresolved_alerts_cleared ?? 0} cleared, ${res.orphans_deleted ?? 0} orphan row(s) removed).`,
                  );
                  await Promise.all([loadClientDetail(selectedClientId), loadClients()]);
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Cleanup failed.');
                } finally {
                  setActionBusy(false);
                }
              }}
            >
              Clean Up Duplicates &amp; Alerts
            </Button>
            <Button
              size="sm"
              variant="outline"
              title="Refresh live data"
              icon={<RefreshCw className={`size-3.5 ${detailLoading || actionBusy ? 'animate-spin' : ''}`} />}
              onClick={() => {
                void loadClientDetail(selectedClientId);
                void loadClientBookkeeping(selectedClientId);
              }}
            >
              {detailLoading || actionBusy ? 'Processing…' : 'Refresh'}
            </Button>
            {detail?.last_updated && (
              <span className="text-[10px] text-slate-500 font-mono whitespace-nowrap" title={detail.last_updated}>
                Updated {new Date(detail.last_updated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            )}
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
          <select
            value={filterType}
            onChange={(e) => {
              const nextType = e.target.value;
              setFilterType(nextType);
              if (nextType === 'cash') setFilterIban('all');
            }}
            className="h-9 rounded-xl border hairline bg-white px-3"
          >
            <option value="all">Bank &amp; Cash</option>
            <option value="bank">Bank Only</option>
            <option value="cash">Cash Only</option>
          </select>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="h-9 rounded-xl border hairline bg-white px-3">
            <option value="all">All Transactions</option>
            <option value="income">Income · No Receipt Needed</option>
            <option value="receipt_matched">Receipt File Matched</option>
            <option value="partial">Partially Covered</option>
            <option value="needs_proof">Needs Receipt / Explanation</option>
            <option value="missing">No File Linked</option>
            <option value="manually_explained">Admin Explanation Added</option>
            <option value="excluded">Excluded Statement Rows</option>
            <option value="pending">Pending Review</option>
          </select>
        </div>

        {/* Detail Navigation Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t hairline text-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {[
            {
              id: 'overview',
              label: 'Overview',
              active: detailTab === 'overview',
              onClick: () => setDetailTab('overview'),
            },
            {
              id: 'statements',
              label: `1. Bank Statements (${detail?.bank?.statements_count ?? detail?.statements.filter((s) => s.type === 'bank').length ?? 0})`,
              active: detailTab === 'statements',
              onClick: () => setDetailTab('statements'),
            },
            {
              id: 'cash',
              label: `2. Cash Book (${detail?.cash?.entries_count ?? 0})`,
              active: detailTab === 'cash',
              onClick: () => setDetailTab('cash'),
            },
            {
              id: 'documents',
              label: `3. Receipts & Invoices (${detail?.receipts?.total_count ?? detail?.documents.length ?? 0})`,
              active: detailTab === 'documents',
              onClick: () => setDetailTab('documents'),
            },
            {
              id: 'needs_receipt',
              label: `4. Needs Receipt (${txStatusCounts.needsProof})`,
              active: detailTab === 'transactions' && filterStatus === 'needs_proof',
              onClick: () => {
                setFilterStatus('needs_proof');
                setDetailTab('transactions');
              },
            },
            {
              id: 'transactions',
              label: `5. All Transactions (${detail?.transactions.length ?? 0})`,
              active: detailTab === 'transactions' && filterStatus !== 'needs_proof',
              onClick: () => {
                if (filterStatus === 'needs_proof') setFilterStatus('all');
                setDetailTab('transactions');
              },
            },
            {
              id: 'alerts',
              label: `Audit Log (${detail?.alerts.length ?? 0})`,
              active: detailTab === 'alerts',
              onClick: () => setDetailTab('alerts'),
            },
            {
              id: 'client_bookkeeping',
              label: `Client Files (${clientBookkeepingView.uniqueFileCount})`,
              active: detailTab === 'client_bookkeeping',
              onClick: () => setDetailTab('client_bookkeeping'),
            },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={t.onClick}
              className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-xl px-3 py-1.5 font-bold transition ${
                t.active ? 'bg-[#13332B] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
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
          {statementIssueAlerts.length > 0 && (
            <div className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3.5 text-xs text-rose-950 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-rose-800">
                  <AlertTriangle className="size-4 shrink-0" />
                  <span>
                    {statementIssueAlerts.length === 1 ? 'Statement issue' : `${statementIssueAlerts.length} statement issues`}
                    {statementIssueLabels.length > 0 ? ` · ${statementIssueLabels.join(' · ')}` : ''}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  icon={<ChevronRight className="size-3" />}
                  onClick={() => navigateToStatement(statementIssueAlerts[0]?.statement_id)}
                >
                  Open affected statement
                </Button>
              </div>
              <div className="space-y-1.5">
                {statementIssueAlerts.map((al) => {
                  const statement = detail.statements.find((item) => item.id === al.statement_id);
                  return (
                    <div key={al.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/80 border border-rose-200 px-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-rose-900">{alertTypeLabel(al.type)}</p>
                        <p className="mt-0.5 text-rose-900">{alertDescription(al, detail)}</p>
                        {statement && (
                          <p className="mt-1 text-[10px] text-slate-600">
                            {statement.type === 'bank' ? 'Bank statement' : 'Cash statement'}
                            {' · '}Uploaded {new Date(statement.created_at).toLocaleDateString()}
                            {statement.drive_sync_status === 'failed' && ' · Drive sync failed'}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          icon={<ChevronRight className="size-3" />}
                          onClick={() => navigateToStatement(al.statement_id)}
                        >
                          View statement
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          icon={<Mail className="size-3" />}
                          onClick={() => void handleRequestMissingDoc(al.id)}
                        >
                          Request corrected statement
                        </Button>
                      </div>
                    </div>
                  );
                })}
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
                  : detail.transactions.length === 0 && detail.documents.length > 0
                    ? `Next Step: ${detail.documents.length} receipt(s) uploaded (${formatMoneyLocale(detail.receipts?.total_amount ?? 0, detail.currency)}) — Waiting for bank or cash statement to match`
                    : detail.transactions.length === 0
                      ? 'Next Step: Ready for uploads — Upload a bank/cash statement or client receipts to begin tracking'
                    : detail.documents.length === 0
                    ? `Next Step: ${txStatusCounts.accountUnmatched} account expense(s) still need a receipt or explanation${txStatusCounts.excludedUnmatched > 0 ? ` · ${txStatusCounts.excludedUnmatched} excluded expense(s) remain reviewable` : ''} — Review the ledger or request receipts`
                    : `Next Step: ${txStatusCounts.suggested > 0 ? `${txStatusCounts.suggested} suggested match(es) ready · ` : ''}${txStatusCounts.accountUnmatched} account expense(s) still need proof${txStatusCounts.excludedUnmatched > 0 ? ` · ${txStatusCounts.excludedUnmatched} excluded expense(s) remain reviewable` : ''}`}
              </p>
              <p className="text-[11px] text-muted">
                {detail.statements.length} statement(s) · {detail.transactions.length} transaction(s) · {detail.documents.length} supporting document(s) · {detail.alerts.filter((a) => !a.resolved).length} open alert(s)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {detail.statements.length === 0 && detail.documents.length > 0 && (
                <>
                  <Button size="sm" variant="primary" onClick={() => setDetailTab('documents')}>
                    View Receipts ({detail.documents.length})
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      const months = Array.from(
                        new Set(
                          detail.documents
                            .map((d) => (d.month || (d.date ? d.date.slice(0, 7) : '')).trim())
                            .filter((m) => m && m !== 'Unknown'),
                        ),
                      ).sort((a, b) => b.localeCompare(a));
                      if (months.length === 0) {
                        setUploadModalOpen(true);
                        return;
                      }
                      setError(null);
                      try {
                        for (const m of months) {
                          const cnt = detail.documents.filter((d) => (d.month || (d.date ? d.date.slice(0, 7) : '')).trim() === m).length;
                          await requestMissingStatement(detail.client_id, {
                            month: m,
                            note: `Please upload the bank statement for ${m} to match ${cnt} uploaded receipt(s).`,
                          });
                        }
                        setNotice(`Statement request sent to client for ${months.join(', ')}.`);
                        await loadClientDetail(detail.client_id);
                      } catch (err: any) {
                        setError(err?.message || 'Failed to send statement request.');
                      }
                    }}
                  >
                    Request Missing Statement
                  </Button>
                </>
              )}
              {detail.statements.length === 0 && detail.documents.length === 0 && (
                <Button size="sm" variant="primary" onClick={() => setUploadModalOpen(true)}>
                  + Upload Statement
                </Button>
              )}
              {txStatusCounts.suggested > 0 && (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    setFilterStatus('suggested');
                    setDetailTab('transactions');
                  }}
                >
                  Review Suggested ({txStatusCounts.suggested})
                </Button>
              )}
              {txStatusCounts.needsProof > 0 && (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    setFilterStatus('needs_proof');
                    setDetailTab('transactions');
                  }}
                >
                  Review Missing Proof ({txStatusCounts.needsProof})
                </Button>
              )}
              {txStatusCounts.excluded > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setFilterStatus('excluded');
                    setDetailTab('transactions');
                  }}
                >
                  Review Excluded File ({txStatusCounts.excluded})
                </Button>
              )}
              {detail.alerts.some((a) => !a.resolved) && (
                <Button size="sm" variant="outline" onClick={() => setDetailTab('alerts')}>
                  View Alerts ({detail.alerts.filter((a) => !a.resolved).length})
                </Button>
              )}
            </div>
          </div>

          {/* 4 Equal-Height High-Contrast KPI Cards */}
          {(() => {
            const activeBankStmts = detail.statements.filter((s) => s.type === 'bank' && !s.iban_mismatch);
            const openTotal = Number(detail.bank?.opening_balance ?? activeBankStmts.reduce((acc, s) => acc + Number(s.opening_balance || 0), 0));
            const closeTotal = Number(detail.bank?.closing_balance ?? activeBankStmts.reduce((acc, s) => acc + Number(s.closing_balance || 0), 0));
            const bankIn = Number(detail.bank?.total_in ?? 0);
            const bankOut = Number(detail.bank?.total_out ?? 0);
            const hasMismatch = detail.bank?.has_mismatch ?? activeBankStmts.some((s) => s.balance_status === 'mismatch');

            const cashClose = Number(detail.cash?.closing_balance ?? 0);
            const cashIn = Number(detail.cash?.total_in ?? 0);
            const cashOut = Number(detail.cash?.total_out ?? 0);
            const cashEntries = detail.cash?.entries_count ?? 0;
            const cashStmtsCount = detail.cash?.statements_count ?? 0;

            const linkedCount = detail.receipts?.linked_count ?? detail.documents.filter((d) => d.is_linked).length;
            const unlinkedCount = detail.receipts?.unlinked_count ?? detail.documents.filter((d) => !d.is_linked).length;
            const totalDocs = detail.receipts?.total_count ?? detail.documents.length;
            const uploadedDocsTotal = Number(detail.receipts?.total_amount ?? detail.documents.reduce((acc, d) => acc + Number(d.amount || 0), 0));
            const bankAccounts = detail.accounts.filter((a) => a.type === 'bank');
            const missingStatementMonths = Array.from(
              new Set(
                detail.documents
                  .map((d) => (d.month || (d.date ? d.date.slice(0, 7) : '')).trim())
                  .filter(Boolean),
              ),
            );

            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-stretch">
                <Panel className="p-3.5 border-slate-200 bg-white flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">Bank Accounts</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        activeBankStmts.length === 0
                          ? totalDocs > 0
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-600'
                          : hasMismatch
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-emerald-100 text-emerald-700'
                      }`}>
                        {activeBankStmts.length === 0 ? 'Awaiting Statement' : hasMismatch ? 'Mismatch' : 'Verified'}
                      </span>
                    </div>
                    {activeBankStmts.length === 0 ? (
                      <p className="mt-1.5 text-sm font-extrabold text-slate-900">
                        {bankAccounts.length > 0 ? `${bankAccounts.length} account(s) connected` : 'No account linked'}
                      </p>
                    ) : (
                      <p className="mt-1.5 text-sm font-extrabold text-slate-900 font-mono tabular-nums">
                        {formatMoneyLocale(openTotal, detail.currency)} → {formatMoneyLocale(closeTotal, detail.currency)}
                      </p>
                    )}
                  </div>
                  {activeBankStmts.length === 0 ? (
                    <p className="mt-2 text-[10px] text-slate-500 truncate">
                      {bankAccounts.length > 0
                        ? `${bankAccounts[0].bank_name || 'Bank'} ${bankAccounts[0].iban ? maskIban(bankAccounts[0].iban) : ''}`.trim()
                        : 'Upload a statement or add an IBAN in client portal'}
                    </p>
                  ) : (
                    <p className="mt-2 text-[10px] text-slate-500 font-mono tabular-nums">
                      +{formatMoneyLocale(bankIn, detail.currency)} · -{formatMoneyLocale(bankOut, detail.currency)}
                    </p>
                  )}
                </Panel>

                <Panel className="p-3.5 border-slate-200 bg-white flex flex-col justify-between">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">Cash Book (Kasse)</span>
                    <p className="mt-1.5 text-lg font-extrabold text-slate-900 font-mono tabular-nums">
                      {formatMoneyLocale(cashClose, detail.currency)}
                    </p>
                  </div>
                  <div className="mt-2 space-y-0.5">
                    <p className="text-[10px] text-slate-500 font-mono tabular-nums">
                      +{formatMoneyLocale(cashIn, detail.currency)} · -{formatMoneyLocale(cashOut, detail.currency)}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {cashEntries} entry(ies) · {cashStmtsCount} period(s)
                    </p>
                  </div>
                </Panel>

                <Panel className="p-3.5 border-blue-200/80 bg-blue-50/30 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-blue-800">
                        {detail.statements.length === 0 ? 'Uploaded Receipts' : 'Receipts & Coverage'}
                      </span>
                      <span className="text-xs font-extrabold text-blue-800 tabular-nums" title="Coverage counts receipt matches only">{detail.summary.progress_pct}%</span>
                    </div>
                    <p className="mt-1.5 text-lg font-extrabold text-blue-700 font-mono tabular-nums">
                      {detail.statements.length === 0
                        ? formatMoneyLocale(uploadedDocsTotal, detail.currency)
                        : formatMoneyLocale(detail.summary.receipt_matched ?? detail.summary.documented, detail.currency)}
                    </p>
                    {detail.statements.length === 0 ? (
                      <p className="mt-0.5 text-[10px] text-slate-600">
                        {totalDocs} uploaded · Waiting for bank statement to match
                      </p>
                    ) : (
                      <>
                        <p className="mt-0.5 text-[10px] text-slate-600">
                          Matched to receipt · Explained: {formatMoneyLocale(detail.summary.explained_only ?? '0.00', detail.currency)}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-600">
                          {linkedCount} linked · {unlinkedCount} unlinked out of {totalDocs} uploaded
                        </p>
                      </>
                    )}
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-blue-100 overflow-hidden">
                    <div className="h-full bg-emerald-600" style={{ width: `${Math.min(100, detail.summary.progress_pct)}%` }} />
                  </div>
                </Panel>

                {detail.statements.length === 0 && totalDocs > 0 ? (
                  <Panel className="p-3.5 flex flex-col justify-between border-amber-200 bg-amber-50/40">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                          Pending Statements
                        </span>
                      </div>
                      <p className="mt-1.5 text-lg font-extrabold font-mono tabular-nums text-amber-800">
                        {missingStatementMonths.length} month(s)
                      </p>
                    </div>
                    <p className="mt-2 text-[10px] text-amber-900">
                      {totalDocs} uploaded receipt(s) waiting for statement
                    </p>
                  </Panel>
                ) : (
                  <Panel className={`p-3.5 flex flex-col justify-between ${txStatusCounts.needsProof > 0 ? 'border-rose-200 bg-rose-50/40' : 'border-emerald-200 bg-emerald-50/30'}`}>
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-[11px] font-bold uppercase tracking-wider ${txStatusCounts.needsProof > 0 ? 'text-rose-800' : 'text-emerald-800'}`}>
                          Missing Proof
                        </span>
                        {txStatusCounts.needsProof > 0 && (
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => openBulkRequestPreview(requestableTransactions.map((t) => t.id))}
                          >
                            Request Receipts
                          </Button>
                        )}
                      </div>
                      <p className={`mt-1.5 text-lg font-extrabold font-mono tabular-nums ${txStatusCounts.needsProof > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                        {formatMoneyLocale(detail.summary.unexplained, detail.currency)}
                      </p>
                    </div>
                    <p className="mt-2 text-[10px] text-slate-600">
                      {txStatusCounts.needsProof} expense(s) missing receipts
                    </p>
                  </Panel>
                )}
              </div>
            );
          })()}

          {detail.accounts.some((a) => a.needs_admin_check) && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong>New bank account(s) detected automatically — New, please check:</strong>
                <span className="ml-1.5">
                  {detail.accounts
                    .filter((a) => a.needs_admin_check)
                    .map((a) => `${a.bank_name || 'Bank'} (${a.iban ? maskIban(a.iban) : a.id})`)
                    .join(', ')}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {detail.accounts
                  .filter((a) => a.needs_admin_check)
                  .map((a) => (
                    <Button
                      key={a.id}
                      size="sm"
                      variant="primary"
                      onClick={async () => {
                        setError(null);
                        try {
                          await approveMoneyAccount(a.id);
                          setNotice(`Approved new account ${a.bank_name || ''} (${a.iban ? maskIban(a.iban) : ''}).`);
                          await loadClientDetail(detail.client_id);
                        } catch (err: any) {
                          setError(err?.message || 'Failed to approve account.');
                        }
                      }}
                    >
                      Approve {a.iban ? `···· ${a.iban.slice(-4)}` : 'Account'}
                    </Button>
                  ))}
              </div>
            </div>
          )}

          {detail.excluded_iban_mismatch.statements_count > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
              <strong>{detail.excluded_iban_mismatch.statements_count} statement(s) excluded from account totals</strong>
              <span>
                {' '}because the IBAN in the file does not match the saved bank account.
                {' '}Its {detail.excluded_iban_mismatch.transactions_count} transactions remain available for review
                ({formatMoneyLocale(detail.excluded_iban_mismatch.total_in, detail.currency)} in / {formatMoneyLocale(detail.excluded_iban_mismatch.total_out, detail.currency)} out).
              </span>
            </div>
          )}

          {/* TAB 1: OVERVIEW */}
          {detailTab === 'overview' && (
            <div className="space-y-4">
              {detail.statements.length === 0 && (
                <>
                  {detail.documents.length > 0 && (() => {
                    const byMonth = new Map<string, { count: number; total: number }>();
                    for (const doc of detail.documents) {
                      const m = (doc.month || (doc.date ? doc.date.slice(0, 7) : '') || 'Unknown').trim();
                      const cur = byMonth.get(m) || { count: 0, total: 0 };
                      cur.count += 1;
                      cur.total += Number(doc.amount || 0);
                      byMonth.set(m, cur);
                    }
                    const entries = Array.from(byMonth.entries()).sort((a, b) => b[0].localeCompare(a[0]));
                    return (
                      <Panel className="p-4 border-sky-200 bg-sky-50/40 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-bold text-slate-900">
                              Uploaded Receipts Waiting for Bank Statement
                            </h3>
                            <p className="text-xs text-slate-600">
                              {detail.documents.length} receipt(s) uploaded, but no bank or cash statement exists yet for their month(s).
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setDetailTab('documents')}
                            className="text-xs font-semibold text-sky-700 hover:underline"
                          >
                            View all receipts →
                          </button>
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {entries.map(([m, info]) => (
                            <div
                              key={m}
                              className="flex items-center justify-between gap-3 rounded-lg border border-sky-200 bg-white px-3 py-2.5"
                            >
                              <div className="min-w-0">
                                <div className="font-mono text-xs font-bold text-slate-900">{m}</div>
                                <div className="text-[11px] text-slate-600">
                                  {info.count} receipt(s) · {formatMoneyLocale(info.total, detail.currency)}
                                </div>
                              </div>
                              {m !== 'Unknown' && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={async () => {
                                    setError(null);
                                    try {
                                      await requestMissingStatement(detail.client_id, {
                                        month: m,
                                        note: `Please upload the bank statement for ${m} to match ${info.count} uploaded receipt(s).`,
                                      });
                                      setNotice(`Statement request sent to client for ${m}.`);
                                      await loadClientDetail(detail.client_id);
                                    } catch (err: any) {
                                      setError(err?.message || `Failed to request statement for ${m}.`);
                                    }
                                  }}
                                >
                                  Request {m} Statement
                                </Button>
                              )}
                            </div>
                          ))}
                        </div>
                      </Panel>
                    );
                  })()}

                  {detail.accounts.length > 0 && (
                    <Panel className="p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900">Connected Bank &amp; Cash Accounts</h3>
                        <span className="text-[11px] text-slate-500">{detail.accounts.length} account(s)</span>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {detail.accounts.map((acc) => (
                          <div key={acc.id} className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5 text-xs flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate">{acc.bank_name || (acc.type === 'cash' ? 'Cash Book (Kasse)' : 'Bank Account')}</div>
                              <div className="font-mono text-[11px] text-slate-500 truncate">
                                {acc.iban ? maskIban(acc.iban) : acc.type.toUpperCase()}
                              </div>
                            </div>
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 shrink-0">
                              Awaiting Statement
                            </span>
                          </div>
                        ))}
                      </div>
                    </Panel>
                  )}
                </>
              )}

              {/* Bank vs Cash Breakdown + Reconciliation & Missing Value Breakdown (shown once statements exist) */}
              {detail.statements.length > 0 && (() => {
                const cur = detail.statements[0]?.currency || 'EUR';
                const bankStmtIds = new Set(detail.statements.filter((s) => s.type === 'bank' && !s.iban_mismatch).map((s) => s.id));
                const cashStmtIds = new Set(detail.statements.filter((s) => s.type === 'cash').map((s) => s.id));
                const reportableTxs = detail.transactions.filter((t) => !t.iban_mismatch);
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
                const expenses = reportableTxs.filter((t) => Number(t.amount_out) > 0);
                const incoming = reportableTxs.filter((t) => Number(t.amount_in) > 0 && Number(t.amount_out) <= 0);
                const evidenceRows = [
                  {
                    id: 'income',
                    label: 'Incoming money · no receipt expected',
                    count: incoming.length,
                    amount: sumIn(incoming),
                    detail: 'Income is not counted as a matched receipt.',
                    tone: 'text-emerald-700',
                  },
                  {
                    id: 'receipt_matched',
                    label: 'Expenses fully covered by linked files',
                    count: expenses.filter((t) => transactionEvidenceCategory(t) === 'receipt_matched').length,
                    amount: expenses
                      .filter((t) => transactionEvidenceCategory(t) === 'receipt_matched')
                      .reduce((sum, tx) => sum + linkedEvidenceAmount(tx), 0),
                    detail: 'Amount shown is from actual receipt or invoice links.',
                    tone: 'text-blue-700',
                  },
                  {
                    id: 'partial',
                    label: 'Expenses partly covered',
                    count: expenses.filter((t) => transactionEvidenceCategory(t) === 'partial').length,
                    amount: expenses
                      .filter((t) => transactionEvidenceCategory(t) === 'partial')
                      .reduce((sum, t) => sum + Number(t.difference || 0), 0),
                    detail: 'Remaining amount still needs a receipt or explanation.',
                    tone: 'text-amber-700',
                  },
                  {
                    id: 'missing',
                    label: 'Expenses with no linked file',
                    count: expenses.filter((t) => transactionEvidenceCategory(t) === 'missing').length,
                    amount: expenses
                      .filter((t) => transactionEvidenceCategory(t) === 'missing')
                      .reduce((sum, t) => sum + Number(t.difference || 0), 0),
                    detail: 'These expenses need a receipt or an explanation.',
                    tone: 'text-rose-700',
                  },
                  {
                    id: 'manually_explained',
                    label: 'Expenses covered by an admin explanation',
                    count: expenses.filter((t) => transactionEvidenceCategory(t) === 'manually_explained').length,
                    amount: expenses
                      .filter((t) => transactionEvidenceCategory(t) === 'manually_explained')
                      .reduce((sum, t) => sum + Math.max(0, Number(t.matched_amount || 0) - linkedEvidenceAmount(t)), 0),
                    detail: 'An admin note covers the remaining amount; linked files are shown per transaction.',
                    tone: 'text-slate-700',
                  },
                ];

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
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">Receipt and Expense Matching</h3>
                          <p className="mt-0.5 text-[11px] text-muted">Only linked client files count as receipt matches.</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setFilterStatus('all');
                            setDetailTab('transactions');
                          }}
                          className="text-xs font-bold text-emerald-700 hover:underline"
                        >
                          All transactions →
                        </button>
                      </div>
                      <div className="space-y-2 text-xs">
                        {evidenceRows.map((row) => (
                          <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-slate-800">{row.label}</span>
                                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                                  {row.count} transaction(s)
                                </span>
                              </div>
                              <p className="mt-0.5 text-[10px] text-muted">{row.detail}</p>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className={`font-mono text-[11px] font-bold ${row.tone}`}>
                                {row.id === 'income' ? '+' : ''}{formatMoneyLocale(row.amount, cur)}
                              </span>
                              {row.count > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFilterStatus(row.id);
                                    setDetailTab('transactions');
                                  }}
                                  className="text-[10px] font-bold text-emerald-700 hover:underline"
                                >
                                  Review
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                        {detail.transactions.length === 0 && (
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

              {(detail.notices?.length ?? 0) > 0 && (
                <Panel className="p-4 space-y-3 lg:col-span-2 border-amber-200 bg-amber-50/30">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Notices, Reminders &amp; Court Documents</h3>
                      <p className="text-[11px] text-muted">Listed separately from regular receipts and invoices with extracted due dates.</p>
                    </div>
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                      {detail.notices!.length} notice(s)
                    </span>
                  </div>
                  <div className="divide-y divide-amber-100 rounded-xl border border-amber-200 bg-white">
                    {detail.notices!.map((n) => (
                      <div key={n.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                        <div className="min-w-0 flex-1">
                          <span className="font-bold text-slate-900">{n.vendor || n.filename}</span>
                          <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">{n.document_type}</span>
                          <p className="text-[11px] text-slate-500 truncate">{n.filename}</p>
                        </div>
                        <div className="flex items-center gap-4 font-mono">
                          <span className="text-[11px] text-slate-600">Due: {n.due_date || '—'}</span>
                          <span className="font-bold text-slate-900">{formatMoneyLocale(n.amount, n.currency)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </Panel>
              )}

              <Panel className="p-4 space-y-3 lg:col-span-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Open Issues to Review</h3>
                    <p className="mt-0.5 text-[11px] text-muted">
                      Highest priority first. Sending a request does not close an issue; it closes when corrected records are received.
                    </p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
                    {openAlerts.length} open
                  </span>
                </div>
                {openAlerts.length === 0 ? (
                  <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                    No open issues. This client has no alerts that need attention.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {(() => {
                      const stmtById = new Map(detail.statements.map((s) => [s.id, s]));
                      const seenAlerts = new Set<string>();
                      const groups = new Map<string, { label: string; sub?: string; alerts: typeof openAlerts }>();
                      for (const al of openAlerts) {
                        const desc = alertDescription(al, detail);
                        const dedupKey = `${al.type}|${al.month || ''}|${desc}`;
                        if (seenAlerts.has(dedupKey)) continue;
                        seenAlerts.add(dedupKey);
                        const stmt = al.statement_id ? stmtById.get(al.statement_id) : undefined;
                        const doc = !stmt ? detail.documents.find((d) => d.filename && desc.includes(d.filename)) : undefined;
                        const key = stmt ? `stmt:${stmt.id}` : doc ? `doc:${doc.filename}` : 'general';
                        const label = stmt ? stmt.filename : doc ? doc.filename : 'General / Account-wide Issues';
                        const sub = stmt ? `${stmt.type.toUpperCase()} · ${stmt.month}` : doc ? `RECEIPT · ${al.month || ''}` : undefined;
                        if (!groups.has(key)) groups.set(key, { label, sub, alerts: [] });
                        groups.get(key)!.alerts.push(al);
                      }
                      return Array.from(groups.entries()).map(([key, grp]) => (
                        <div key={key} className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-3.5 py-2.5">
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText className="size-4 shrink-0 text-slate-500" />
                              <span className="text-xs font-extrabold text-slate-900 truncate">{grp.label}</span>
                              {grp.sub && (
                                <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                                  {grp.sub}
                                </span>
                              )}
                            </div>
                            <span className="rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                              {grp.alerts.length} {grp.alerts.length === 1 ? 'issue' : 'issues'}
                            </span>
                          </div>
                          <div className="divide-y divide-slate-100">
                            {grp.alerts.map((al) => (
                              <div key={al.id} className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs hover:bg-slate-50/60">
                                <div className="min-w-0 flex-1">
                                  <div className="mb-1 flex flex-wrap items-center gap-2">
                                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${alertSeverityClasses(al.severity)}`}>
                                      {alertSeverityLabel(al.severity)}
                                    </span>
                                    <span className="font-bold text-slate-900">{alertTypeLabel(al.type)}</span>
                                    {al.month && <span className="text-[10px] text-muted">Period: {al.month}</span>}
                                  </div>
                                  <p className="break-words text-slate-700">{alertDescription(al, detail)}</p>
                                  {al.type === 'missing_receipts' && (() => {
                                    const missingList = detail.transactions
                                      .filter((t) => t.status === 'unmatched' && Number(t.amount_out || 0) > 0 && (!al.month || t.date.startsWith(al.month)))
                                      .slice(0, 4);
                                    if (missingList.length === 0) return null;
                                    return (
                                      <ul className="mt-1.5 space-y-0.5 text-[11px] text-slate-600">
                                        {missingList.map((t) => (
                                          <li key={t.id} className="flex items-center justify-between gap-2 rounded bg-slate-50 px-2 py-0.5">
                                            <span className="truncate">{t.date} · {t.counterparty || t.description}</span>
                                            <span className="font-mono font-bold text-rose-700 shrink-0">-{formatMoneyLocale(Number(t.amount_out || 0), t.currency || detail.currency)}</span>
                                          </li>
                                        ))}
                                      </ul>
                                    );
                                  })()}
                                </div>
                                <div className="flex items-center gap-2">
                                  {al.type === 'missing_receipts' && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => {
                                        setFilterStatus('needs_proof');
                                        setDetailTab('transactions');
                                        window.scrollTo({ top: 0, behavior: 'smooth' });
                                      }}
                                    >
                                      View
                                    </Button>
                                  )}
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={actionBusy}
                                    icon={STATEMENT_ALERT_TYPES.has(al.type) || al.type === 'missing_receipts' ? <Mail className="size-3" /> : undefined}
                                    onClick={() => handleAlertAction(al)}
                                  >
                                    {alertActionLabel(al.type)}
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                )}
              </Panel>
            </div>
            </div>
          )}

          {/* TAB 2A: CASH BOOK (KASSE) */}
          {detailTab === 'cash' && (() => {
            const cashStmtIds = new Set(detail.statements.filter((s) => s.type === 'cash').map((s) => s.id));
            const cashEntries = detail.transactions.filter((t) => cashStmtIds.has(t.statement_id));
            const cashDocs = detail.documents.filter((d) => d.document_type.toLowerCase().includes('cash') || d.document_type.toLowerCase().includes('z-report'));
            return (
              <div className="space-y-4">
                <Panel className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Cash Book (Kasse)</h3>
                    <p className="text-xs text-slate-500">
                      Closing balance: <span className="font-mono font-bold text-slate-900">{formatMoneyLocale(detail.cash?.closing_balance ?? 0, detail.currency)}</span> · {cashEntries.length} cash entry(ies) · {cashDocs.length} Z-report/receipt(s)
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="primary"
                    icon={<UploadCloud className="size-3.5" />}
                    onClick={() => {
                      setUploadModalType('cash');
                      setUploadModalOpen(true);
                    }}
                  >
                    + Upload Cash Statement / Z-Report
                  </Button>
                </Panel>

                <Panel className="overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-muted border-b hairline">
                        <tr>
                          <th className="px-4 py-2.5">K-No.</th>
                          <th className="px-4 py-2.5">Source</th>
                          <th className="px-4 py-2.5">Date</th>
                          <th className="px-4 py-2.5">Description</th>
                          <th className="px-4 py-2.5 text-right">Amount</th>
                          <th className="px-4 py-2.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {cashEntries.map((tx, idx) => {
                          const isOut = Number(tx.amount_out) > 0;
                          const amt = isOut ? -Number(tx.amount_out) : Number(tx.amount_in);
                          const stObj = detail.statements.find((s) => s.id === tx.statement_id);
                          const srcLabel =
                            stObj?.cash_method === 'Client app cash book' || stObj?.cash_method === 'App'
                              ? 'App'
                              : stObj?.cash_method === 'Z Report'
                                ? 'Z Report'
                                : 'Paper OCR';
                          const srcCls =
                            srcLabel === 'App'
                              ? 'bg-emerald-50 text-emerald-700'
                              : srcLabel === 'Z Report'
                                ? 'bg-indigo-50 text-indigo-700'
                                : 'bg-slate-100 text-slate-700';
                          return (
                            <tr
                              key={tx.id}
                              onClick={() => {
                                setActiveTxId(tx.id);
                                setDetailTab('transactions');
                              }}
                              className="cursor-pointer hover:bg-slate-50"
                            >
                              <td className="px-4 py-2 font-mono text-slate-500">K-{String(idx + 1).padStart(3, '0')}</td>
                              <td className="px-4 py-2">
                                <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${srcCls}`}>
                                  {srcLabel}
                                </span>
                              </td>
                              <td className="px-4 py-2 font-mono whitespace-nowrap">{tx.date}</td>
                              <td className="px-4 py-2 font-medium text-slate-900">{tx.description}</td>
                              <td className={`px-4 py-2 text-right font-mono font-bold ${isOut ? 'text-rose-700' : 'text-emerald-700'}`}>
                                {formatMoneyLocale(amt, tx.currency)}
                              </td>
                              <td className="px-4 py-2">
                                {!isOut && tx.result_label === 'No receipt linked' ? (
                                  <span className="inline-block rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                                    No receipt linked
                                  </span>
                                ) : (
                                  txStatusBadge(tx)
                                )}
                              </td>
                            </tr>
                          );
                        })}
                        {cashEntries.length === 0 && (
                          <tr>
                            <td colSpan={6} className="px-4 py-8 text-center text-muted">
                              No cash book entries recorded yet. Upload a cash statement or Z-report above.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </Panel>
              </div>
            );
          })()}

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
                        <th className="px-4 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detail.statements.map((st) => {
                        const expectedClosing =
                          (Number(st.opening_balance) || 0) +
                          (Number(st.total_in) || 0) -
                          (Number(st.total_out) || 0);
                        const continuityAlerts = detail.alerts.filter(
                          (alert) =>
                            !alert.resolved &&
                            alert.statement_id === st.id &&
                            alert.type === 'balance_continuity',
                        );
                        const isFocused = statementNavigation.id === st.id;
                        return (
                        <tr
                          id={`money-statement-${st.id}`}
                          key={st.id}
                          className={isFocused ? 'bg-rose-50 ring-2 ring-inset ring-rose-300' : 'hover:bg-slate-50/70'}
                        >
                          <td className="px-4 py-2.5 uppercase font-bold text-[10px]">{st.type}</td>
                          <td className="px-4 py-2.5 font-medium">{st.bank_name || st.cash_method}</td>
                          <td className="px-4 py-2.5 font-mono text-[11px]">
                            {st.iban ? (
                              <>
                                <span className="block">Account: {maskIban(detail.accounts.find((account) => account.id === st.account_id)?.iban || st.iban)}</span>
                                {st.iban_mismatch && (
                                  <span className="mt-1 block font-bold text-rose-700">File: {maskIban(st.file_iban)}</span>
                                )}
                              </>
                            ) : st.custodian}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px]">{st.period_from || st.month}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatMoneyLocale(st.opening_balance, st.currency)}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatMoneyLocale(st.closing_balance, st.currency)}</td>
                          <td className="px-4 py-2.5">
                            {st.iban_mismatch ? (
                              <span className="text-rose-700 font-bold">IBAN mismatch · excluded from totals</span>
                            ) : st.balance_status === 'verified' ? (
                              <span className="text-emerald-700 font-bold">✓ Balanced</span>
                            ) : st.balance_status === 'mismatch' ? (
                              <div>
                                <span className="text-rose-700 font-bold">
                                  ✗ Closing balance differs by {formatMoneyLocale(Math.abs(Number(st.balance_diff) || 0), st.currency)}
                                </span>
                                <span className="mt-1 block text-[10px] text-slate-600">
                                  Expected {formatMoneyLocale(expectedClosing, st.currency)} · reported {formatMoneyLocale(st.closing_balance, st.currency)}
                                </span>
                              </div>
                            ) : (
                              <span className="text-slate-500">Pending</span>
                            )}
                            {continuityAlerts.map((alert) => (
                              <span key={alert.id} className="mt-1 block text-[10px] font-medium text-rose-700">
                                {alertDescription(alert, detail)}
                              </span>
                            ))}
                          </td>
                          <td className="px-4 py-2.5 uppercase text-[10px] font-mono">{st.source}</td>
                          <td className="px-4 py-2.5">
                            {st.file_url ? (
                              <div>
                                <a href={`${backendBase}${st.file_url}`} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline inline-flex max-w-[220px] items-center gap-1">
                                  <Download className="size-3 shrink-0" />
                                  <span className="truncate">{st.filename || 'Open statement file'}</span>
                                </a>
                                <span className={`mt-1 block text-[10px] ${st.drive_sync_status === 'failed' ? 'text-rose-700' : 'text-muted'}`}>
                                  {st.drive_sync_status === 'synced'
                                    ? 'Saved to Drive'
                                    : st.drive_sync_status === 'failed'
                                      ? 'Drive sync failed'
                                      : 'Drive status unavailable'}
                                </span>
                              </div>
                            ) : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={async () => {
                                if (!selectedClientId) return;
                                const label = st.filename || `${st.type} ${st.month}`;
                                if (!window.confirm(`Delete "${label}" from Money Tracking, Admin Bookkeeping, Client Portal, and OCR?`)) return;
                                try {
                                  setActionBusy(true);
                                  await deleteMoneyStatementCascade(st.id);
                                  setNotice(`Deleted "${label}" across Money Tracking, Bookkeeping, Client Portal, and OCR.`);
                                  await Promise.all([loadClientDetail(selectedClientId), loadClients(), loadClientBookkeeping(selectedClientId)]);
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : 'Failed to delete statement.');
                                } finally {
                                  setActionBusy(false);
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                              title="Delete statement from Money Tracking, Bookkeeping, Client Portal, and OCR"
                            >
                              <Trash2 className="size-3" /> Delete
                            </button>
                          </td>
                        </tr>
                        );
                      })}
                      {detail.statements.length === 0 && (
                        <tr><td colSpan={10} className="px-4 py-6 text-center text-muted">No statements yet. Send reminder to client.</td></tr>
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
                Files uploaded by the client are listed below. Identical file contents are grouped together, while every upload event remains in the history. Bank account details are shown separately because they are not files.
              </div>
              {clientBookkeepingError && (
                <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                  {clientBookkeepingError}
                </div>
              )}
              {clientBookkeepingLoading ? (
                <Panel className="p-8 text-center text-xs text-muted">Loading client bookkeeping submissions...</Panel>
              ) : (
                <>
                  {clientBookkeepingView.uniqueFileCount > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-700">
                      <strong>{clientBookkeepingView.uniqueFileCount} unique file{clientBookkeepingView.uniqueFileCount === 1 ? '' : 's'}</strong>
                      {' · '}{clientBookkeepingView.fileUploadEvents} upload event{clientBookkeepingView.fileUploadEvents === 1 ? '' : 's'}
                      {clientBookkeepingView.fileUploadEvents > clientBookkeepingView.uniqueFileCount && ' (identical re-uploads grouped)'}
                    </div>
                  )}
                  {clientBookkeepingView.items.length === 0 &&
                  clientBookkeepingView.accountRecords.length === 0 &&
                  clientBookkeepingView.actionRequests.length === 0 ? (
                    <Panel className="p-8 text-center text-xs text-muted">No client files or bookkeeping entries found for this period.</Panel>
                  ) : (
                    <div className="space-y-4">
                      {clientBookkeepingView.actionRequests.length > 0 && (
                        <div className="space-y-2">
                          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                            Client responses to requests
                          </h3>
                          {clientBookkeepingView.actionRequests.map((record) => (
                            <Panel key={record.id} className="space-y-3 p-3.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-sm font-bold text-slate-900">
                                  {record.data.message || record.data.admin_note || 'Bookkeeping action request'}
                                </span>
                                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                  {record.status.replace(/_/g, ' ')}
                                </span>
                              </div>
                              <div className="space-y-2">
                                {(record.data.items || []).map((item, index) => {
                                  const answer = item.client_response?.answer;
                                  const responseText =
                                    answer === 'receipt_will_follow'
                                      ? 'Receipt will follow'
                                      : answer === 'no_receipt_available'
                                        ? 'No receipt available'
                                        : answer === 'comment'
                                          ? 'Client comment'
                                          : 'Awaiting client response';
                                  return (
                                    <div
                                      key={`${record.id}:${item.transaction_id || item.statement_id || index}`}
                                      className="rounded-lg border border-slate-200 bg-slate-50 p-3"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-xs font-semibold text-slate-800">
                                          {item.clean_counterparty || 'Requested document'}
                                          {item.month ? ` · ${item.month}` : ''}
                                        </span>
                                        <span className="text-[11px] font-bold text-indigo-700">
                                          {responseText}
                                        </span>
                                      </div>
                                      {item.client_response?.comment && (
                                        <p className="mt-1 text-xs text-slate-600">
                                          {item.client_response.comment}
                                        </p>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </Panel>
                          ))}
                        </div>
                      )}
                      {clientBookkeepingView.items.map(({ record, uploadCount }) => {
                    const group = record.data.document_group || '';
                    const amount = Number(record.data.amount);
                    const fileId = record.data.file_id;
                    const isInLedger = ['bank_statement', 'cash_statement', 'receipt', 'cash_receipt', 'cash_entry'].includes(group);
                    const label = ({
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
                    const mismatchedStatement = detail.statements.find(
                      (statement) =>
                        statement.iban_mismatch &&
                        ((fileId && statement.drive_file_id === fileId) ||
                          (statement.filename === record.data.file_name && statement.month === record.data.period)),
                    );

                    return (
                      <Panel key={`${record.id}:${record.data.file_hash || fileId || 'entry'}`} className="flex flex-wrap items-center justify-between gap-3 p-3.5">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">{label}</span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                isInLedger
                                  ? 'bg-emerald-50 text-emerald-800'
                                  : 'bg-amber-50 text-amber-800'
                              }`}
                            >
                              {isInLedger ? 'In Money Tracking' : 'Office review'}
                            </span>
                            {uploadCount > 1 && (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                                Same file uploaded {uploadCount} times
                              </span>
                            )}
                            {mismatchedStatement && (
                              <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                                IBAN mismatch · excluded from totals
                              </span>
                            )}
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
                  {clientBookkeepingView.accountRecords.length > 0 && (
                    <div className="space-y-2 pt-2">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Saved accounts · not uploaded files</h3>
                      {clientBookkeepingView.accountRecords.map((record) => (
                        <Panel key={record.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5">
                          <span className="text-sm font-bold text-slate-900">
                            {record.data.bank_name || 'Bank account'} ···· {record.data.last4 || '----'}
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                            Account registered
                          </span>
                        </Panel>
                      ))}
                    </div>
                  )}
                </>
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
                      { id: 'income', label: `Income (${txStatusCounts.income})` },
                      { id: 'receipt_matched', label: `Receipt file matched (${txStatusCounts.receiptMatched})` },
                      { id: 'partial', label: `Partly covered (${txStatusCounts.partial})` },
                      { id: 'suggested', label: `Suggested (${txStatusCounts.suggested})` },
                      { id: 'needs_proof', label: `Needs proof (${txStatusCounts.needsProof})` },
                      { id: 'missing', label: `No file linked (${txStatusCounts.noFileLinked})` },
                      { id: 'manually_explained', label: `Admin explanation (${txStatusCounts.manuallyExplained})` },
                      { id: 'pending', label: `Pending (${txStatusCounts.pending})` },
                      { id: 'excluded', label: `Excluded (${txStatusCounts.excluded})` },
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

              <Panel className="overflow-hidden">
                  <div className="overflow-auto max-h-[520px]">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-100 text-muted border-b hairline">
                        <tr>
                          <th className="px-3 py-2.5 w-8">
                            <input
                              type="checkbox"
                              aria-label="Select all visible expenses that need proof"
                              checked={requestableTransactions.length > 0 && requestableTransactions.every((t) => selectedTxIds.includes(t.id))}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedTxIds(requestableTransactions.map((t) => t.id));
                                } else {
                                  setSelectedTxIds((prev) => prev.filter((id) => !requestableTransactions.some((t) => t.id === id)));
                                }
                              }}
                            />
                          </th>
                          <th className="px-3 py-2.5">Date</th>
                          <th className="px-3 py-2.5">Description</th>
                          <th className="px-3 py-2.5 text-right">Amount</th>
                          <th className="px-3 py-2.5">Client file matched</th>
                          <th className="px-3 py-2.5 text-right">Still missing</th>
                          <th className="px-3 py-2.5">Result</th>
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
                              className={`cursor-pointer transition ${activeTxId === tx.id ? 'bg-blue-50/70' : tx.iban_mismatch ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-slate-50/80'}`}
                            >
                              <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  disabled={!canRequestTransactionEvidence(tx)}
                                  title={canRequestTransactionEvidence(tx) ? 'Select this expense to request a receipt.' : 'Only included expenses still needing proof can be requested.'}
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
                                {(() => {
                                  const { title, subtitle } = formatTxTitle(tx);
                                  return (
                                    <>
                                      <p className="font-semibold text-slate-900 truncate">{title}</p>
                                      {subtitle && (
                                        <span className="block truncate text-[11px] text-slate-500">{subtitle}</span>
                                      )}
                                    </>
                                  );
                                })()}
                                {tx.statement_filename && (
                                  <span className="block truncate text-[10px] text-slate-500">
                                    Statement: {tx.statement_filename}
                                  </span>
                                )}
                                {tx.iban_mismatch && (
                                  <span className="text-[10px] font-bold text-rose-700">
                                    Excluded from totals · IBAN mismatch
                                  </span>
                                )}
                                {tx.suggested_matches.length > 0 && (
                                  <div className="mt-1 flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                                    <span className="text-[10px] font-bold text-blue-700">
                                      {tx.suggested_matches.length} suggested: {tx.suggested_matches[0].filename}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={actionBusy}
                                      onClick={() => void handleDecideSuggested(tx.suggested_matches[0].match_id, 'confirm')}
                                      className="rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                                    >
                                      Accept
                                    </button>
                                  </div>
                                )}
                              </td>
                              <td className={`px-3 py-2 text-right font-mono font-bold tabular-nums whitespace-nowrap ${isOut ? 'text-rose-700' : 'text-emerald-700'}`}>
                                {formatMoneyLocale(amt, tx.currency)}
                              </td>
                              <td className="px-3 py-2 max-w-[220px]">
                                {tx.linked_documents.length > 0 ? (
                                  <div className="space-y-0.5">
                                    {tx.linked_documents.map((document) => (
                                      <a
                                        key={document.match_id}
                                        href={document.file_url ? `${backendBase}${document.file_url}` : undefined}
                                        target={document.file_url ? '_blank' : undefined}
                                        rel={document.file_url ? 'noreferrer' : undefined}
                                        onClick={(event) => event.stopPropagation()}
                                        className="block truncate font-medium text-blue-700 hover:underline"
                                        title={document.filename}
                                      >
                                        {document.filename}
                                      </a>
                                    ))}
                                    <span className="block font-mono text-[10px] text-slate-500">
                                      File-linked amount: {formatMoneyLocale(linkedEvidenceAmount(tx), tx.currency)}
                                    </span>
                                  </div>
                                ) : transactionEvidenceCategory(tx) === 'income' ? (
                                  <span className="text-slate-500">Not needed for income</span>
                                ) : transactionEvidenceCategory(tx) === 'manually_explained' ? (
                                  <span className="text-blue-700">Explained manually · no file linked</span>
                                ) : tx.iban_mismatch ? (
                                  <span className="text-rose-700">Excluded from account matching</span>
                                ) : (
                                  <span className="text-rose-700">No supporting file linked</span>
                                )}
                              </td>
                              <td className="px-3 py-2 text-right font-mono font-bold text-rose-700 tabular-nums whitespace-nowrap">
                                {Number(tx.difference) > 0 ? formatMoneyLocale(tx.difference, tx.currency) : '—'}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap">{txStatusBadge(tx)}</td>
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
                    <div><span className="text-muted block">Still missing proof</span><strong className="font-mono text-rose-700">{activeTx.difference} {activeTx.currency}</strong></div>
                  </div>

                  {activeTx.statement_file_url && (
                    <a href={`${backendBase}${activeTx.statement_file_url}`} target="_blank" rel="noreferrer" className="text-xs font-bold text-blue-600 hover:underline inline-flex items-center gap-1">
                      <Download className="size-3.5" /> Open Original Statement ({activeTx.statement_filename})
                    </a>
                  )}

                  {/* Linked Documents */}
                  <div className="space-y-1.5">
                    <h5 className="text-xs font-bold text-slate-700">Client Files Matched ({activeTx.linked_documents.length})</h5>
                    {activeTx.linked_documents.map((d) => (
                      <div key={d.match_id} className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2 text-xs flex justify-between">
                        {d.file_url ? (
                          <a href={`${backendBase}${d.file_url}`} target="_blank" rel="noreferrer" className="truncate text-blue-700 hover:underline">
                            {d.filename}
                          </a>
                        ) : (
                          <span className="truncate">{d.filename}</span>
                        )}
                        <strong className="font-mono">{formatMoneyLocale(d.matched_amount, activeTx.currency)}</strong>
                      </div>
                    ))}
                    {activeTx.linked_documents.length === 0 && (
                      <p className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px] text-slate-600">
                        {transactionEvidenceCategory(activeTx) === 'income'
                          ? 'This is incoming money; a receipt is not expected.'
                          : activeTx.iban_mismatch
                            ? 'This row belongs to an excluded statement and is not matched against account receipts.'
                            : transactionEvidenceCategory(activeTx) === 'manually_explained'
                              ? 'An admin explanation covers this expense, but no client file is linked.'
                              : Number(activeTx.difference) > 0
                                ? `No client file is linked yet. Amount still needing proof: ${formatMoneyLocale(activeTx.difference, activeTx.currency)}.`
                                : 'No supporting file is linked to this transaction.'}
                      </p>
                    )}
                  </div>

                  {/* Suggested Matches */}
                  {!activeTx.iban_mismatch && Number(activeTx.amount_out) > 0 && activeTx.suggested_matches.length > 0 && (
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
                    {!activeTx.iban_mismatch && Number(activeTx.amount_out) > 0 && (
                      <>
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
                          Match Client File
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
                          Explain Without Receipt
                        </Button>
                      </>
                    )}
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
                <span className="font-bold text-slate-800">
                  Client Receipts &amp; Invoices ({detail.documents.length})
                  <span className="ml-2 font-normal text-muted">
                    {detail.documents.filter((document) => document.is_linked).length} linked · {detail.documents.filter((document) => !document.is_linked).length} unlinked
                  </span>
                </span>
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
                      <th className="px-4 py-2.5">Matched transaction</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDocuments.map((d) => {
                        const linkedTransactions = detail.transactions.filter((tx) =>
                          tx.linked_documents.some((match) => match.document_id === d.id),
                        );
                        return (
                        <tr key={d.id}>
                          <td className="px-4 py-2.5 font-medium">
                            {d.file_url ? (
                              <a href={`${backendBase}${d.file_url}`} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">
                                {d.filename}
                              </a>
                            ) : d.filename}
                          </td>
                          <td className="px-4 py-2.5">{d.document_type}</td>
                          <td className="px-4 py-2.5">{d.vendor || '—'}</td>
                          <td className="px-4 py-2.5 font-mono">{d.date || '—'}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatMoneyLocale(d.amount, d.currency)}</td>
                          <td className="px-4 py-2.5">
                            {(() => {
                              const rs = d.receipt_status || (d.is_linked ? 'Matched' : 'Not found on this statement');
                              const cls =
                                rs === 'Matched' || rs === 'Cash book'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : rs === 'Needs review'
                                    ? 'bg-rose-50 text-rose-700'
                                    : rs === 'Other account'
                                      ? 'bg-blue-50 text-blue-700'
                                      : rs === 'Waiting for statement'
                                        ? 'bg-sky-50 text-sky-700'
                                        : 'bg-amber-50 text-amber-700';
                              return (
                                <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${cls}`}>
                                  {rs}
                                </span>
                              );
                            })()}
                          </td>
                          <td className="px-4 py-2.5">
                            {linkedTransactions.length > 0 ? (
                              <div className="space-y-1">
                                {linkedTransactions.map((tx) => (
                                  <button
                                    key={tx.id}
                                    type="button"
                                    onClick={() => {
                                      setFilterStatus('all');
                                      setTxSearch('');
                                      setActiveTxId(tx.id);
                                      setDetailTab('transactions');
                                    }}
                                    className="block text-left text-blue-700 hover:underline"
                                  >
                                    <span className="block font-medium">{tx.date} · {tx.description}</span>
                                    <span className="block max-w-[240px] truncate text-[10px] text-muted">{tx.statement_filename}</span>
                                  </button>
                                ))}
                              </div>
                            ) : d.is_linked ? (
                              <span className="text-[11px] text-slate-500">Linked outside the current statement filters</span>
                            ) : (
                              <span className="text-[11px] text-amber-700">No transaction linked yet</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {filteredDocuments.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-muted">
                          {unlinkedDocsOnly
                            ? 'No unlinked client files found.'
                            : 'No receipt or invoice files uploaded for this client in the selected period.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}

          {/* TAB 5: ALERTS & AUDIT LOG */}
          {detailTab === 'alerts' && (
            <div className="space-y-4">
              <Panel className="p-4 space-y-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Issues &amp; Alerts ({openAlerts.length} open)</h3>
                  <p className="text-[11px] text-muted">Open items are listed first by priority; resolved items remain below for history.</p>
                </div>
                {sortedAlerts.length === 0 ? (
                  <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">No alerts have been recorded for this client.</p>
                ) : (
                  <div className="space-y-2">
                    {sortedAlerts.map((al) => (
                      <div key={al.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border hairline p-2.5 text-xs">
                        <div className="min-w-0 flex-1">
                          <div className="mb-1 flex flex-wrap items-center gap-2">
                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${alertSeverityClasses(al.severity)}`}>
                              {al.resolved ? 'Resolved' : alertSeverityLabel(al.severity)}
                            </span>
                            <span className="font-bold text-slate-900">{alertTypeLabel(al.type)}</span>
                            {al.month && <span className="text-[10px] text-muted">Period: {al.month}</span>}
                          </div>
                          <p className="break-words text-slate-700">{alertDescription(al, detail)}</p>
                        </div>
                        {!al.resolved && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={actionBusy}
                            icon={STATEMENT_ALERT_TYPES.has(al.type) || al.type === 'missing_receipts' ? <Mail className="size-3" /> : undefined}
                            onClick={() => handleAlertAction(al)}
                          >
                            {alertActionLabel(al.type)}
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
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
            <h3 className="text-sm font-bold text-slate-900">Link a Client File to This Expense</h3>
            <p className="text-xs text-muted">
              {matchTx.date} · {matchTx.description}
              {matchTx.statement_filename ? ` · Statement: ${matchTx.statement_filename}` : ''}
              {' · '}Still needing proof: {formatMoneyLocale(matchTx.difference, matchTx.currency)}
            </p>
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Select the client-uploaded receipt or invoice</label>
                  <select value={matchDocId} onChange={(e) => setMatchDocId(e.target.value)} className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs">
                    {detail?.documents.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.filename} ({d.amount} {d.currency} · {d.date})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Amount this file covers</label>
                  <input type="number" step="0.01" value={matchAmount} onChange={(e) => setMatchAmount(e.target.value)} className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs" />
                </div>
              </>
            )}
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => setMatchTx(null)}>Cancel</Button>
              <Button size="sm" variant="primary" disabled={!matchDocId || actionBusy} onClick={() => void handleManualMatchSubmit()}>Link Client File</Button>
            </div>
          </div>
        </div>
      )}

      {/* Upload Statement Modal */}
      {requestPreviewModal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{requestPreviewModal.title}</h3>
                <p className="text-[11px] text-slate-500">
                  Review the itemized list and note before sending to the client portal.
                </p>
              </div>
              <button type="button" onClick={() => setRequestPreviewModal(null)}>
                <X className="size-4 text-slate-500" />
              </button>
            </div>

            <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 text-xs">
              {requestPreviewModal.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{item.counterparty}</p>
                    <p className="text-[11px] text-slate-500 font-mono">
                      {item.date || '—'} · {item.reason}
                    </p>
                  </div>
                  <span className="font-mono font-bold text-rose-700 shrink-0">
                    {item.amount === '—' ? '—' : formatMoneyLocale(item.amount, item.currency)}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Quick Presets</p>
              <div className="flex flex-wrap gap-1.5">
                {requestPreviewModal.presets.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRequestPreviewModal((prev) => (prev ? { ...prev, note: preset } : null))}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                      requestPreviewModal.note === preset
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-700">Message to Client</label>
              <textarea
                rows={3}
                value={requestPreviewModal.note}
                onChange={(e) => setRequestPreviewModal((prev) => (prev ? { ...prev, note: e.target.value } : null))}
                className="w-full rounded-xl border border-slate-200 p-2.5 text-xs focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Button size="sm" variant="outline" onClick={() => setRequestPreviewModal(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={actionBusy}
                onClick={() => void confirmSendRequestPreview()}
              >
                Send Action Request to Client ({requestPreviewModal.items.length})
              </Button>
            </div>
          </div>
        </div>
      )}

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