'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Banknote,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  ArrowUpRight,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  Plus,
  Receipt,
  Upload,
  X,
} from 'lucide-react';
import { t3 } from '../../clientPageUtils';
import {
  clientAreaQueryKeys,
  useClientAreaRecords,
  useCreateClientAreaRecord,
  useReplyToClientAreaRecord,
} from '../../api/clientAreaQueries';
import { replyToClientAreaActionRequest, type JsonValue } from '../../api/clientAreaApi';
import { openProtectedFile } from '../../api/portalApi';
import {
  fetchSavedBankAccounts,
  fetchClientMoneySummary,
  type ClientMoneySummary,
  type MoneyStatementItem,
  type SavedBankAccount,
} from '@/services/moneyTracking';
import {
  IBAN_COUNTRIES,
  IBAN_LENGTH_MAP,
  detectBankFromIban,
  formatIbanGroups,
  formatMoneyLocale,
  validateIbanCountryAware,
} from '@/lib/ibanAndCurrency';
import { resolveClientUploadPeriod } from '../../domain/clientDocumentArea';
import AreaDocumentPage from './AreaDocumentPage';
import type { ClientAreaPageProps } from './types';
import { uploadAccountingDriveFile } from '@/services/driveFiles';
import { triggerPaddleOcr, type PaddleOcrRecord } from '@/services/paddleOcr';
import {
  looksLikeCashStatement,
  parseCashStatementOcr,
  parseOcrMoney,
  type ParsedCashStatement,
  type ParsedCashStatementTransaction,
} from './cashStatementOcr';
import { subscribeLiveEvents } from '@/services/liveEvents';
import StatementUploadWizard from '../../components/StatementUploadWizard';

type SubRoute = 'start' | 'bank' | 'kasse';
type CashMode = 'app' | 'paper' | 'register';
type AddTab = 'iban' | 'card';
type UploadStep = 'closed' | 'source' | 'scanner' | 'format' | 'classify';

interface BankAccountItem {
  id: string;
  moneyAccountId: string;
  bankName: string;
  last4: string;
  ibanClean: string;
  label?: string;
}

interface PendingDoc {
  id: string;
  name: string;
  kind: 'statement' | 'receipt';
  file?: File;
}

interface StatementUploadState {
  type: 'bank' | 'cash';
  month?: string;
  accountId?: string;
  iban?: string;
  bankName?: string;
  file?: File;
}

const DE_BLZ_MAP: Record<string, string> = {
  '37040044': 'Commerzbank',
  '10050000': 'Berliner Sparkasse',
  '37050198': 'Sparkasse KölnBonn',
  '50010517': 'ING-DiBa',
  '10011001': 'N26 Bank',
  '70020270': 'HypoVereinsbank',
  '50070010': 'Deutsche Bank',
};

function cleanIban(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

function resolveBankName(raw: string): string {
  const iban = cleanIban(raw);
  if (iban.startsWith('DE') && iban.length === 22) {
    const blz = iban.slice(4, 12);
    if (DE_BLZ_MAP[blz]) return DE_BLZ_MAP[blz];
    const group = blz[3];
    if (group === '5') return 'Sparkasse';
    if (group === '4') return 'Commerzbank';
    if (group === '7') return 'Deutsche Bank';
    if (group === '9') return 'Volksbank Raiffeisenbank';
    return `German Bank (${blz})`;
  }
  return `SEPA Bank (${iban.slice(0, 2)})`;
}

function initialPeriod(): Date {
  const now = new Date();
  return now.getDate() <= 10
    ? new Date(now.getFullYear(), now.getMonth() - 1, 1)
    : new Date(now.getFullYear(), now.getMonth(), 1);
}

function strVal(v: JsonValue | undefined): string {
  return typeof v === 'string' || typeof v === 'number' ? String(v) : '';
}

function cleanClientCounterparty(raw: string): string {
  return (raw || '')
    .replace(/\b(?:SecureGo\s*plus|IBAN|BIC|BLZ|Konto|Auslandszahlung|REF)\b[\s:]*.*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim() || raw;
}

function formatMonthDisplay(ym: string, locale: string): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym;
  const [yy, mm] = ym.split('-').map(Number);
  return new Date(yy, mm - 1, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
}

function protectedFileIdFromUrl(fileUrl: string): string {
  return fileUrl.match(/\/api\/files\/([^/?#]+)\/content(?:[?#]|$)/)?.[1] || '';
}

function formatShortDayMonth(dateStr: string): string {
  if (/^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
    const [, mm, dd] = dateStr.slice(0, 10).split('-');
    return `${dd}/${mm}`;
  }
  return dateStr;
}

function documentMonthKey(document: { periodId?: string; createdAt?: string; updatedAt?: string }): string {
  const periodMonth = document.periodId?.match(/(\d{4}-\d{2})$/)?.[1];
  if (periodMonth) return periodMonth;
  const timestamp = document.updatedAt || document.createdAt || '';
  return /^\d{4}-\d{2}/.test(timestamp) ? timestamp.slice(0, 7) : '';
}

export default function BookkeepingAreaPage(props: ClientAreaPageProps) {
  const { lang } = props;
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Live API Hooks
  const { data: records = [], isPending } = useClientAreaRecords('fibu');
  const queryClient = useQueryClient();
  const createRecord = useCreateClientAreaRecord('fibu');
  const replyRecord = useReplyToClientAreaRecord('fibu');

  // Navigation & Period State
  const [route, setRoute] = useState<SubRoute>('start');
  const [periodDate, setPeriodDate] = useState<Date>(initialPeriod);
  const [moneySummary, setMoneySummary] = useState<ClientMoneySummary | null>(null);
  const [moneySummaryError, setMoneySummaryError] = useState<string | null>(null);
  const [savedMoneyAccounts, setSavedMoneyAccounts] = useState<SavedBankAccount[]>([]);
  const [savedMoneyAccountsError, setSavedMoneyAccountsError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showArchiveMobile, setShowArchiveMobile] = useState(false);
  const [showActionRequests, setShowActionRequests] = useState(false);

  // Query Reply State
  const [queryReply, setQueryReply] = useState('');
  const [queryFile, setQueryFile] = useState<File | null>(null);

  // Add Bank Account Modal State
  const [addOpen, setAddOpen] = useState(false);
  const [addTab, setAddTab] = useState<AddTab>('iban');
  const [ibanCountry, setIbanCountry] = useState<string>('DE');
  const [ibanInput, setIbanInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [ibanError, setIbanError] = useState<string | null>(null);
  const [cardPhotoName, setCardPhotoName] = useState<string | null>(null);

  // Upload & Scanner Sheet State
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string | null>(null);
  const [targetAccountId, setTargetAccountId] = useState<string | null>(null);
  const [uploadStep, setUploadStep] = useState<UploadStep>('closed');
  const [scanPages, setScanPages] = useState<string[]>([]);
  const [scanFiles, setScanFiles] = useState<File[]>([]);
  const [pendingDocs, setPendingDocs] = useState<PendingDoc[]>([]);
  const [statementUpload, setStatementUpload] = useState<StatementUploadState | null>(null);
  const [bankNote, setBankNote] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Month-by-Month #konto State
  const [expandedBankMonths, setExpandedBankMonths] = useState<Record<string, boolean>>({});
  const [bankMonthTabs, setBankMonthTabs] = useState<Record<string, 'statement' | 'receipts'>>({});
  const [showAllMissingReceipts, setShowAllMissingReceipts] = useState<Record<string, boolean>>({});
  const [openAnswerKey, setOpenAnswerKey] = useState<string | null>(null);
  const [actionAnswerDrafts, setActionAnswerDrafts] = useState<Record<string, string>>({});
  const [answeringAction, setAnsweringAction] = useState<string | null>(null);

  const [ibanMismatchAlert, setIbanMismatchAlert] = useState<{
    expectedIban: string;
    detectedIban: string;
    detectedBankName: string;
    message: string;
  } | null>(null);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Cash Mode State (Stored per client, changeable anytime)
  const [cashMode, setCashMode] = useState<CashMode>('register');
  const [cashModeHydrated, setCashModeHydrated] = useState(false);
  const [cashAppAmount, setCashAppAmount] = useState('');
  const [cashAppType, setCashAppType] = useState<'income' | 'expense'>('income');
  const [cashAppDescription, setCashAppDescription] = useState('');
  const [cashAppDate, setCashAppDate] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  });

  const periodKey = `${periodDate.getFullYear()}-${String(periodDate.getMonth() + 1).padStart(2, '0')}`;
  const locale = lang === 'de' ? 'de-DE' : lang === 'ar' ? 'ar-AE' : 'en-US';
  const monthYearLabel = periodDate.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  const monthLabel = periodDate.toLocaleDateString(locale, { month: 'long' });

  const clientFolderKey = props.clientKey?.trim() || '';
  useEffect(() => {
    if (!clientFolderKey) return;
    let active = true;
    const refreshSummary = () => {
      fetchClientMoneySummary(clientFolderKey)
        .then((res) => {
          if (active) {
            setMoneySummary(res);
            setMoneySummaryError(null);
          }
        })
        .catch((error: unknown) => {
          if (active) {
            setMoneySummaryError(
              error instanceof Error ? error.message : 'Failed to load bookkeeping summary.',
            );
          }
        });
      fetchSavedBankAccounts(clientFolderKey)
        .then((accounts) => {
          if (active) {
            setSavedMoneyAccounts(accounts);
            setSavedMoneyAccountsError(null);
          }
        })
        .catch((error: unknown) => {
          if (active) {
            setSavedMoneyAccountsError(
              error instanceof Error ? error.message : 'Failed to load saved bank accounts.',
            );
          }
        });
    };
    refreshSummary();
    const unsub = subscribeLiveEvents((evt) => {
      if (evt.type === 'live_events_connected') {
        refreshSummary();
        return;
      }
      if (
        evt.type === 'money_tracking_updated' ||
        evt.type === 'client_area_updated' ||
        evt.type === 'files_updated'
      ) {
        refreshSummary();
        void queryClient.invalidateQueries({ queryKey: clientAreaQueryKeys.records('fibu') });
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [clientFolderKey, periodKey, records.length, queryClient]);

  const bankAccounts = useMemo<BankAccountItem[]>(() => {
    const map = new Map<string, BankAccountItem>();
    for (const r of records) {
      if (r.record_type !== 'bank_account') continue;
      const d = r.data as Record<string, JsonValue>;
      const ibanClean = cleanIban(strVal(d.iban));
      if (!ibanClean || map.has(ibanClean)) continue;
      map.set(ibanClean, {
        id: r.id,
        moneyAccountId: strVal(d.money_account_id),
        bankName: strVal(d.bank_name) || resolveBankName(ibanClean),
        last4: strVal(d.last4) || ibanClean.slice(-4),
        ibanClean,
        label: strVal(d.label) || undefined,
      });
    }
    for (const account of savedMoneyAccounts) {
      if (account.type !== 'bank') continue;
      const ibanClean = cleanIban(account.iban);
      if (!ibanClean) continue;
      const existing = map.get(ibanClean);
      if (existing) {
        if (!existing.moneyAccountId) existing.moneyAccountId = account.id;
        continue;
      }
      map.set(ibanClean, {
        id: account.id,
        moneyAccountId: account.id,
        bankName: account.bank_name || resolveBankName(ibanClean),
        last4: ibanClean.slice(-4),
        ibanClean,
        label: undefined,
      });
    }
    for (const statement of moneySummary?.statements || []) {
      if (statement.type !== 'bank' || statement.iban_mismatch) continue;
      const ibanClean = cleanIban(statement.iban);
      if (!ibanClean || map.has(ibanClean)) continue;
      map.set(ibanClean, {
        id: statement.account_id || statement.id,
        moneyAccountId: statement.account_id,
        bankName: statement.bank_name || resolveBankName(ibanClean),
        last4: ibanClean.slice(-4),
        ibanClean,
      });
    }
    return Array.from(map.values());
  }, [records, savedMoneyAccounts, moneySummary]);

  const selectedBankAccount = useMemo(
    () => bankAccounts.find((a) => a.id === selectedBankAccountId) || null,
    [bankAccounts, selectedBankAccountId],
  );

  const periodRecords = useMemo(
    () =>
      records.filter((r) => {
        const d = r.data as Record<string, JsonValue>;
        return strVal(d.period) === periodKey;
      }),
    [records, periodKey],
  );

  const accountStats = useMemo(() => {
    const stats: Record<
      string,
      {
        hasStatement: boolean;
        receipts: number;
        latestStmt: MoneyStatementItem | null;
        periodStmt: MoneyStatementItem | null;
        periodStmts: MoneyStatementItem[];
      }
    > = {};
    const moneyStatements = moneySummary?.statements ?? [];
    for (const acc of bankAccounts) {
      const matchingStmts = moneyStatements.filter((s) => {
        if (s.type !== 'bank' || s.iban_mismatch) return false;
        const sIban = cleanIban(s.iban || '');
        return (sIban && sIban === acc.ibanClean) || (acc.moneyAccountId && s.account_id === acc.moneyAccountId);
      });
      const periodStmts = matchingStmts.filter((s) => s.month === periodKey);
      const nonZeroStmt = matchingStmts.find(
        (s) => Number(s.total_in) > 0 || Number(s.total_out) > 0 || Number(s.closing_balance) !== 0,
      );
      const periodStmt = periodStmts[0] || null;
      const latestStmt =
        (periodStmt &&
        (Number(periodStmt.total_in) > 0 || Number(periodStmt.total_out) > 0 || Number(periodStmt.closing_balance) !== 0)
          ? periodStmt
          : null) ||
        nonZeroStmt ||
        periodStmt ||
        matchingStmts[0] ||
        null;
      stats[acc.id] = {
        hasStatement: Boolean(periodStmt || matchingStmts.length > 0),
        receipts: 0,
        latestStmt,
        periodStmt,
        periodStmts,
      };
    }

    const seenReceiptKeys = new Set<string>();
    for (const r of records) {
      const d = r.data as Record<string, JsonValue>;
      const accId = strVal(d.account_id);
      if (!accId || !stats[accId]) continue;
      const fileName = strVal(d.file_name);
      const isMismatchedStatement = moneyStatements.some(
        (s) => s.iban_mismatch && s.filename === fileName,
      );
      if (strVal(d.document_group) === 'bank_statement' && !isMismatchedStatement) {
        stats[accId].hasStatement = true;
      }
      if (strVal(d.document_group) === 'receipt') {
        const dedupKeys = [
          strVal(d.file_id),
          strVal(d.source_file_id),
        ]
          .filter(Boolean)
          .map((fileId) => `${accId}|${strVal(d.period)}|file:${fileId.toLowerCase()}`);
        if (fileName.trim()) {
          dedupKeys.push(`${accId}|${strVal(d.period)}|name:${fileName.trim().toLowerCase()}`);
        }
        if (!dedupKeys.some((key) => seenReceiptKeys.has(key))) {
          dedupKeys.forEach((key) => seenReceiptKeys.add(key));
          stats[accId].receipts += 1;
        }
      }
    }
    return stats;
  }, [bankAccounts, records, moneySummary, periodKey]);

  const totalBankBalance = useMemo(() => {
    let sum = 0;
    let hasAny = false;
    for (const acc of bankAccounts) {
      const stmt = accountStats[acc.id]?.latestStmt;
      if (stmt) {
        const val = Number.parseFloat(stmt.closing_balance || '0');
        if (Number.isFinite(val)) {
          sum += val;
          hasAny = true;
        }
      }
    }
    return hasAny ? sum : null;
  }, [bankAccounts, accountStats]);

  const missingStatementsCount = useMemo(
    () => bankAccounts.filter((a) => !accountStats[a.id]?.hasStatement).length,
    [bankAccounts, accountStats],
  );

  // Live Cash Balance & Counts for Selected Period
  const cashMetrics = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    let cashStatements = 0;
    let zReports = 0;
    let cashReceipts = 0;
    let paperPages = 0;
    const completedStatements: Array<Record<string, JsonValue>> = [];
    const statementSourceIds = new Set<string>();
    const importedTransactions: ParsedCashStatementTransaction[] = [];
    const summaryCashStatements = (moneySummary?.statements || []).filter(
      (statement) => statement.type === 'cash' && statement.month === periodKey,
    );
    for (const statement of summaryCashStatements) {
      if (statement.drive_file_id) statementSourceIds.add(statement.drive_file_id);
    }

    for (const r of periodRecords) {
      const d = r.data as Record<string, JsonValue>;
      const group = strVal(d.document_group);
      if (group === 'cash_statement') {
        if (strVal(d.import_status) === 'complete') {
          completedStatements.push(d);
          const sourceFileId = strVal(d.source_file_id);
          if (sourceFileId) statementSourceIds.add(sourceFileId);
          if (Array.isArray(d.transactions)) {
            for (const item of d.transactions) {
              if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
              const transaction = item as Record<string, JsonValue>;
              const amount = typeof transaction.amount === 'number'
                ? transaction.amount
                : Number(strVal(transaction.amount));
              const direction = strVal(transaction.direction);
              const date = strVal(transaction.date);
              const description = strVal(transaction.description);
              if (
                Number.isFinite(amount) &&
                amount > 0 &&
                (direction === 'income' || direction === 'expense') &&
                date
              ) {
                importedTransactions.push({ date, description, direction, amount });
              }
            }
          }
        } else {
          const sourceFileId = strVal(d.source_file_id);
          if (sourceFileId && strVal(d.import_status) !== 'needs_review') {
            statementSourceIds.add(sourceFileId);
          }
        }
      } else if (group === 'z_report') {
        zReports += 1;
      } else if (group === 'cash_book_page') {
        paperPages += 1;
      }
    }
    const statementRecords = periodRecords.filter(
      (r) => strVal((r.data as Record<string, JsonValue>).document_group) === 'cash_statement',
    );
    const completedStatementIds = new Set(
      statementRecords
        .filter((r) => strVal((r.data as Record<string, JsonValue>).import_status) === 'complete')
        .map((r) => strVal((r.data as Record<string, JsonValue>).source_file_id))
        .filter(Boolean),
    );
    const countedStatementIds = new Set<string>();
    const representedStatementKeys = new Set<string>();
    for (const statement of statementRecords) {
      const data = statement.data as Record<string, JsonValue>;
      const sourceFileId = strVal(data.source_file_id);
      const fileName = strVal(data.file_name).trim().toLowerCase();
      if (sourceFileId) representedStatementKeys.add(`id:${sourceFileId}`);
      if (fileName) representedStatementKeys.add(`name:${fileName}`);
      if (strVal(data.import_status) === 'needs_review' && completedStatementIds.has(sourceFileId)) continue;
      const key = sourceFileId ? `id:${sourceFileId}` : fileName ? `name:${fileName}` : `record:${statement.id}`;
      if (!countedStatementIds.has(key)) {
        countedStatementIds.add(key);
        cashStatements += 1;
      }
    }
    for (const statement of summaryCashStatements) {
      const fileId = statement.drive_file_id || '';
      const fileName = statement.filename.trim().toLowerCase();
      const key = fileId ? `id:${fileId}` : fileName ? `name:${fileName}` : `statement:${statement.id}`;
      const alreadyRepresented = (
        (fileId && representedStatementKeys.has(`id:${fileId}`)) ||
        (fileName && representedStatementKeys.has(`name:${fileName}`))
      );
      if (!alreadyRepresented && !countedStatementIds.has(key)) {
        countedStatementIds.add(key);
        cashStatements += 1;
      }
    }

    const importedKeys = new Map<string, number>();
    for (const transaction of importedTransactions) {
      const key = `${transaction.date}|${transaction.direction}|${transaction.amount.toFixed(2)}`;
      importedKeys.set(key, (importedKeys.get(key) || 0) + 1);
      if (transaction.direction === 'income') totalIn += transaction.amount;
      else totalOut += transaction.amount;
    }

    for (const r of periodRecords) {
      const d = r.data as Record<string, JsonValue>;
      if (strVal(d.document_group) !== 'cash_entry') continue;
      const amount = Number(strVal(d.amount)) || 0;
      const direction = strVal(d.direction) === 'expense' ? 'expense' : 'income';
      const sourceFileId = strVal(d.source_file_id);
      if (strVal(d.source_type) === 'receipt_ocr' && statementSourceIds.has(sourceFileId)) continue;

      const key = `${strVal(d.date)}|${direction}|${amount.toFixed(2)}`;
      const duplicateCount = importedKeys.get(key) || 0;
      if (duplicateCount > 0) {
        importedKeys.set(key, duplicateCount - 1);
        continue;
      }
      if (direction === 'expense') totalOut += amount;
      else totalIn += amount;
    }

    const localTotalIn = totalIn;
    const localTotalOut = totalOut;
    const unrepresentedSummaryStatements = summaryCashStatements.filter((statement) => {
      const fileId = statement.drive_file_id || '';
      const fileName = statement.filename.trim().toLowerCase();
      return !(
        (fileId && representedStatementKeys.has(`id:${fileId}`)) ||
        (fileName && representedStatementKeys.has(`name:${fileName}`))
      );
    });
    for (const statement of unrepresentedSummaryStatements) {
      totalIn += Number(statement.total_in) || 0;
      totalOut += Number(statement.total_out) || 0;
    }

    const statements = periodRecords
      .filter((r) => {
        const data = r.data as Record<string, JsonValue>;
        return strVal(data.document_group) === 'cash_statement' && strVal(data.import_status) !== 'needs_review';
      })
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    const latestStatement = statements[statements.length - 1]?.data as Record<string, JsonValue> | undefined;
    const openingValue = latestStatement ? strVal(latestStatement.opening_balance) : '';
    const closingValue = latestStatement ? strVal(latestStatement.closing_balance) : '';
    const openingBalance = openingValue ? Number(openingValue) : NaN;
    const closingBalance = closingValue ? Number(closingValue) : NaN;
    const closingByAccount = new Map<string, number>();
    for (const statement of [...summaryCashStatements].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
      const accountKey = statement.account_id || [statement.cash_method, statement.custodian].filter(Boolean).join('|') || statement.id;
      const closing = Number(statement.closing_balance);
      if (Number.isFinite(closing)) closingByAccount.set(accountKey, closing);
    }
    const summaryClosingBalance = Array.from(closingByAccount.values()).reduce((sum, value) => sum + value, 0);
    const balance = Number.isFinite(openingBalance)
      ? openingBalance + totalIn - totalOut
      : Number.isFinite(closingBalance)
        ? closingBalance
        : summaryCashStatements.length > 0 && statements.length === 0
          ? summaryClosingBalance + localTotalIn - localTotalOut
          : totalIn - totalOut;
    cashReceipts = periodRecords.filter((r) => {
      const d = r.data as Record<string, JsonValue>;
      return (
        strVal(d.document_group) === 'cash_receipt' &&
        !statementSourceIds.has(strVal(d.file_id))
      );
    }).length;

    return { balance, totalIn, totalOut, cashStatements, zReports, cashReceipts, paperPages };
  }, [moneySummary, periodKey, periodRecords]);

  const cashPeriodRecords = useMemo(
    () =>
      periodRecords.filter((r) => {
        const g = strVal((r.data as Record<string, JsonValue>).document_group);
        return (
          g === 'cash_statement' ||
          g === 'cash_entry' ||
          g === 'z_report' ||
          g === 'cash_receipt' ||
          g === 'cash_book_page'
        );
      }),
    [periodRecords],
  );

  const docs = props.documents ?? [];
  const monthDocs = useMemo(
    () => docs.filter((doc) => documentMonthKey(doc) === periodKey),
    [docs, periodKey],
  );
  const bookkeepingDocs = useMemo(
    () =>
      monthDocs.filter(
        (doc) =>
          doc.area === 'accounting' ||
          (!doc.area && ['bank_statement', 'cash_book', 'receipt'].includes(doc.category)),
      ),
    [monthDocs],
  );
  const cashDocs = useMemo(
    () =>
      bookkeepingDocs.filter((doc) => {
        const text = `${doc.category || ''} ${doc.documentType || ''} ${doc.name || ''} ${doc.note || ''}`.toLowerCase();
        return /(cash|kasse|z_report|z-bon|zbon|cash_receipt|cash_book|cash_statement|\bbar\b)/.test(text);
      }),
    [bookkeepingDocs],
  );

  const bankDocs = useMemo(
    () => bookkeepingDocs.filter((doc) => !cashDocs.some((cashDoc) => cashDoc.id === doc.id)),
    [bookkeepingDocs, cashDocs],
  );

  const bankUploadedFiles = useMemo(() => {
    const files = new Map<string, { id: string; name: string }>();
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    const addFile = (id: string, name: string) => {
      const normalizedId = id.toLowerCase();
      const normalizedName = name.trim().toLowerCase();
      if ((normalizedId && seenIds.has(normalizedId)) || (normalizedName && seenNames.has(normalizedName))) return;
      const key = normalizedId ? `id:${normalizedId}` : normalizedName ? `name:${normalizedName}` : '';
      if (!key) return;
      files.set(key, { id, name: name || 'Bank file' });
      if (normalizedId) seenIds.add(normalizedId);
      if (normalizedName) seenNames.add(normalizedName);
    };
    for (const doc of bankDocs) addFile(doc.id, doc.name);
    for (const statement of moneySummary?.statements || []) {
      if (statement.type === 'bank' && statement.month === periodKey) {
        addFile(statement.drive_file_id, statement.filename);
      }
    }
    for (const record of periodRecords) {
      const data = record.data as Record<string, JsonValue>;
      if (strVal(data.document_group) === 'bank_statement') {
        addFile(strVal(data.file_id), strVal(data.file_name));
      }
    }
    return Array.from(files.values());
  }, [bankDocs, moneySummary, periodKey, periodRecords]);

  const cashFileCount = useMemo(() => {
    const fileIds = new Set<string>();
    const fileNames = new Set<string>();
    const addFile = (id: string, name: string) => {
      const normalizedId = id.toLowerCase();
      const normalizedName = name.trim().toLowerCase();
      if ((normalizedId && fileIds.has(normalizedId)) || (normalizedName && fileNames.has(normalizedName))) return;
      if (normalizedId) fileIds.add(normalizedId);
      if (normalizedName) fileNames.add(normalizedName);
    };
    for (const doc of cashDocs) addFile(doc.id, doc.name);
    for (const statement of moneySummary?.statements || []) {
      if (statement.type === 'cash' && statement.month === periodKey) {
        addFile(statement.drive_file_id, statement.filename);
      }
    }
    for (const record of periodRecords) {
      const data = record.data as Record<string, JsonValue>;
      if (['cash_statement', 'cash_receipt', 'cash_book_page', 'z_report'].includes(strVal(data.document_group))) {
        addFile(strVal(data.file_id) || strVal(data.source_file_id), strVal(data.file_name));
      }
    }
    return fileIds.size;
  }, [cashDocs, moneySummary, periodKey, periodRecords]);

  const openQueryRecord = useMemo(
    () => records.find((r) => r.status === 'needs_information' && r.record_type !== 'action_request') || null,
    [records],
  );

  const openActionRequestItems = useMemo(() => {
    const out: Array<{
      recordId: string;
      transaction_id?: string;
      statement_id?: string;
      client_response?: {
        answer: 'receipt_will_follow' | 'no_receipt_available' | 'comment';
        comment: string;
      };
      date: string;
      clean_counterparty: string;
      amount: string;
      currency: string;
      account_label: string;
      month: string;
      reason: string;
      admin_note: string;
    }> = [];
    const seenActionKeys = new Set<string>();
    for (const r of records) {
      if (r.record_type !== 'action_request' || r.status !== 'needs_information') continue;
      const rdata = r.data;
      const adminNote = strVal(rdata.admin_note) || strVal(rdata.message);
      const items = Array.isArray(rdata.items) ? rdata.items : [];
      for (const rawItem of items) {
        if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) continue;
        const it = rawItem as Record<string, JsonValue>;
        if (it.resolved === true) continue;
        const transactionId = strVal(it.transaction_id);
        const statementId = strVal(it.statement_id);
        const date = strVal(it.date);
        const counterparty = strVal(it.clean_counterparty);
        const amount = strVal(it.amount);
        const key = `${transactionId}|${statementId}|${date}|${counterparty}|${amount}`;
        if (seenActionKeys.has(key)) continue;
        seenActionKeys.add(key);
        let clientResponse: {
          answer: 'receipt_will_follow' | 'no_receipt_available' | 'comment';
          comment: string;
        } | undefined;
        const rawResponse = it.client_response;
        if (rawResponse && typeof rawResponse === 'object' && !Array.isArray(rawResponse)) {
          const answer = rawResponse.answer;
          if (
            answer === 'receipt_will_follow' ||
            answer === 'no_receipt_available' ||
            answer === 'comment'
          ) {
            clientResponse = { answer, comment: strVal(rawResponse.comment) };
          }
        }
        out.push({
          recordId: r.id,
          transaction_id: transactionId || undefined,
          statement_id: statementId || undefined,
          client_response: clientResponse,
          date,
          clean_counterparty: counterparty || 'Missing document',
          amount,
          currency: strVal(it.currency) || 'EUR',
          account_label: strVal(it.account_label),
          month: strVal(it.month),
          reason: strVal(it.reason) || 'missing_receipt',
          admin_note: adminNote,
        });
      }
    }
    return out;
  }, [records]);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const handleOpenBookkeepingFile = async (fileId: string, filename: string) => {
    if (!fileId) {
      notify(t3(lang, 'This file has no saved link. Please upload it again or contact FinTax.', 'Für diese Datei ist kein gespeicherter Link vorhanden. Bitte laden Sie sie erneut hoch oder wenden Sie sich an FinTax.', 'لا يوجد رابط محفوظ لهذا الملف. يرجى إعادة رفعه أو التواصل مع FinTax.'));
      return;
    }
    const result = await openProtectedFile({ fileId, filename, download: false });
    if (!result.ok) {
      notify(result.error || t3(lang, 'Could not open file.', 'Datei konnte nicht geöffnet werden.', 'تعذر فتح الملف.'));
    }
  };

  // --- Actions ---

  const handleSaveBankAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateIbanCountryAware(ibanInput, ibanCountry);
    if (!check.valid) {
      setIbanError(check.error);
      return;
    }
    const cleaned = check.normalized;
    if (bankAccounts.some((a) => a.ibanClean === cleaned)) {
      setIbanError(
        t3(lang, 'This IBAN is already registered.', 'Diese IBAN ist bereits hinterlegt.', 'رقم IBAN مسجل بالفعل.'),
      );
      return;
    }

    const bankName = resolveBankName(cleaned);
    let createdId: string | null = null;
    let createdMoneyAccountId = '';
    try {
      const created = await createRecord.mutateAsync({
        record_type: 'bank_account',
        status: 'submitted',
        data: {
          iban: cleaned,
          bank_name: bankName,
          last4: cleaned.slice(-4),
          label: labelInput.trim(),
        },
      });
      if (created && typeof created === 'object' && 'id' in created && typeof created.id === 'string') {
        createdId = created.id;
        const createdData = (created as { data?: { money_account_id?: string } }).data;
        createdMoneyAccountId = createdData?.money_account_id || '';
      }
    } catch (error) {
      setIbanError(error instanceof Error ? error.message : 'Could not save this bank account.');
      return;
    }

    setIbanInput('');
    setLabelInput('');
    setIbanError(null);
    setAddOpen(false);
    if (createdId) {
      setSelectedBankAccountId(createdId);
      setTargetAccountId(createdId);
    }
    notify(t3(lang, `${bankName} ···· ${cleaned.slice(-4)} added.`, `${bankName} hinzugefügt.`, `تمت إضافة ${bankName}.`));
    if (
      createdId &&
      pendingDocs.length > 0 &&
      ibanMismatchAlert &&
      ibanMismatchAlert.detectedIban.toUpperCase() === cleaned.toUpperCase()
    ) {
      setIbanMismatchAlert(null);
      await uploadPendingDocsToAccount(createdId, {
        id: createdId,
        moneyAccountId: createdMoneyAccountId,
        ibanClean: cleaned,
      });
    }
  };

  const handleFilesSelected = (list: FileList | null, source: 'gallery' | 'file') => {
    if (!list?.length) return;
    const files = Array.from(list);
    if (source === 'gallery') {
      setScanFiles(files);
      setScanPages(files.map((f) => f.name));
      setUploadStep('format');
      return;
    }
    setPendingDocs(
      files.map((f, idx) => ({
        id: `doc-${Date.now()}-${idx}`,
        name: f.name,
        kind: /kontoauszug|auszug|statement|umsatz|\.csv$/i.test(f.name) ? 'statement' : 'receipt',
        file: f,
      })),
    );
    setUploadStep('classify');
  };

  const handleCameraPagesSelected = (list: FileList | null) => {
    if (!list?.length) return;
    const files = Array.from(list);
    setScanFiles((current) => [...current, ...files]);
    setScanPages((current) => [...current, ...files.map((file) => file.name)]);
    setUploadStep('scanner');
    if (cameraRef.current) cameraRef.current.value = '';
  };

  const isActiveUploadedFilename = (name: string, accountIdOverride?: string, ibanOverride?: string) => {
    const target = name.trim().toLowerCase();
    if (!target) return false;
    const activeAccId = accountIdOverride || targetAccountId || selectedBankAccountId || '';
    const targetAcc = bankAccounts.find((a) => a.id === activeAccId);
    const activeIban = (ibanOverride || targetAcc?.ibanClean || '').trim().toUpperCase();
    return (
      records.some((rec) => {
        if (rec.record_type === 'action_request') return false;
        const d = rec.data as Record<string, JsonValue>;
        if (strVal(d.file_name).trim().toLowerCase() !== target) return false;
        const recAccId = strVal(d.account_id);
        return !activeAccId || !recAccId || recAccId === activeAccId;
      }) ||
      (moneySummary?.statements ?? []).some((st) => {
        if (st.filename.trim().toLowerCase() !== target) return false;
        if (activeIban) {
          return cleanIban(st.iban || '').toUpperCase() === activeIban;
        }
        if (!targetAcc) return true;
        return cleanIban(st.iban || '') === targetAcc.ibanClean || st.account_id === targetAcc.moneyAccountId;
      })
    );
  };

  const uploadPendingDocsToAccount = async (
    effectiveAccountId: string,
    accountOverride?: { id: string; moneyAccountId?: string; ibanClean?: string },
  ) => {
    if (!effectiveAccountId || !pendingDocs.length) return;
    const clientFolder = props.clientKey?.trim();
    if (!clientFolder) {
      setUploadError(
        t3(
          lang,
          'Your client folder is not available. Please sign in again before uploading.',
          'Ihr Mandantenordner ist nicht verfügbar. Bitte melden Sie sich erneut an.',
          'مجلد العميل غير متاح. يرجى تسجيل الدخول مرة أخرى قبل الرفع.',
        ),
      );
      return;
    }

    setUploadingFiles(true);
    setUploadError(null);
    let periodToExpand = periodKey;
    const uploadedFileIds: string[] = [];
    try {
      const targetAcc = accountOverride || bankAccounts.find((a) => a.id === effectiveAccountId) || selectedBankAccount;
      const statementDocs = pendingDocs.filter((doc) => doc.kind === 'statement');
      const uploadedReceiptIds: string[] = [];
      if (statementDocs.length > 1) {
        throw new Error('Upload one bank statement at a time so each statement can be reconciled correctly.');
      }
      for (const doc of pendingDocs.filter((item) => item.kind === 'receipt')) {
        if (!doc.file) {
          throw new Error(`The selected page for "${doc.name}" is unavailable. Please select it again.`);
        }
        const alreadyExists = isActiveUploadedFilename(doc.file.name);
        if (alreadyExists) {
          throw new Error(
            t3(
              lang,
              `Duplicate file blocked: "${doc.file.name}" has already been uploaded.`,
              `Duplikat blockiert: "${doc.file.name}" wurde bereits hochgeladen.`,
              `تم حظر الملف المكرر: تم رفع "${doc.file.name}" مسبقاً.`,
            ),
          );
        }
        const uploaded = await uploadAccountingDriveFile(
          doc.file,
          clientFolder,
          'Accounting',
          'receipt',
          resolveClientUploadPeriod({
            year: periodDate.getFullYear(),
            month: periodDate.getMonth() + 1,
          }),
          {
            allowLocalFallback: false,
            createDemoOcrRecord: false,
            accountId: targetAcc?.moneyAccountId || targetAcc?.id,
            expectedIban: targetAcc?.ibanClean,
            documentGroup: 'receipt',
          },
        );
        uploadedFileIds.push(uploaded.id);
        await createRecord.mutateAsync({
          record_type: 'bookkeeping_submission',
          status: 'submitted',
          data: {
            period: periodKey,
            account_id: effectiveAccountId,
            money_account_id: targetAcc?.moneyAccountId || '',
            account_iban: targetAcc?.ibanClean || '',
            document_group: 'receipt',
            file_id: uploaded.id,
            file_name: uploaded.filename,
            drive_path: `FiBu/Bank/${periodKey}/`,
          },
        });
        uploadedReceiptIds.push(uploaded.id);
        setBankMonthTabs((prev) => ({ ...prev, [periodKey]: 'receipts' }));
        setExpandedBankMonths((prev) => ({ ...prev, [periodKey]: true }));
      }
      if (uploadedReceiptIds.length > 0) {
        let latestReceiptSummary: ClientMoneySummary | null = null;
        let receiptDetailsReady = false;
        let summaryFetchError: string | null = null;
        for (let attempt = 0; attempt < 20; attempt += 1) {
          try {
            latestReceiptSummary = await fetchClientMoneySummary(clientFolder);
          } catch (error) {
            summaryFetchError =
              error instanceof Error ? error.message : 'Failed to load receipt details.';
            break;
          }
          receiptDetailsReady = uploadedReceiptIds.every((fileId) =>
            latestReceiptSummary?.documents?.some((document) => document.drive_file_id === fileId),
          );
          if (receiptDetailsReady) break;
          if (attempt < 19) {
            await new Promise((resolve) => window.setTimeout(resolve, 1000));
          }
        }
        if (latestReceiptSummary) setMoneySummary(latestReceiptSummary);
        const detectedReceiptMonths = Array.from(
          new Set(
            (latestReceiptSummary?.documents ?? [])
              .filter((document) => uploadedReceiptIds.includes(document.drive_file_id))
              .map((document) =>
                /^\d{4}-\d{2}$/.test(document.month) ? document.month : document.date.slice(0, 7),
              )
              .filter((month) => /^\d{4}-\d{2}$/.test(month)),
          ),
        );
        if (detectedReceiptMonths.length > 0) {
          setBankMonthTabs((prev) => ({
            ...prev,
            ...Object.fromEntries(detectedReceiptMonths.map((month) => [month, 'receipts'])),
          }));
          setExpandedBankMonths((prev) => ({
            ...prev,
            ...Object.fromEntries(detectedReceiptMonths.map((month) => [month, true])),
          }));
          periodToExpand = detectedReceiptMonths[0];
        }
        if (receiptDetailsReady) {
          setMoneySummaryError(null);
        } else {
          setMoneySummaryError(
            summaryFetchError ||
              t3(
                lang,
                'The receipt was uploaded, but its details are still processing. Please check again shortly.',
                'Der Beleg wurde hochgeladen, aber seine Details werden noch verarbeitet. Bitte prüfen Sie es gleich erneut.',
                'تم رفع الإيصال، لكن تفاصيله ما زالت قيد المعالجة. يرجى التحقق مرة أخرى بعد قليل.',
              ),
          );
        }
      }
      if (statementDocs.length === 1) {
        const statementFile = statementDocs[0].file;
        if (!statementFile) {
          throw new Error(`The selected statement "${statementDocs[0].name}" is unavailable. Please select it again.`);
        }
        const alreadyExists = isActiveUploadedFilename(statementFile.name, effectiveAccountId, targetAcc?.ibanClean);
        if (alreadyExists) {
          throw new Error(
            t3(
              lang,
              `Duplicate file blocked: "${statementFile.name}" has already been uploaded.`,
              `Duplikat blockiert: "${statementFile.name}" wurde bereits hochgeladen.`,
              `تم حظر الملف المكرر: تم رفع "${statementFile.name}" مسبقاً.`,
            ),
          );
        }
        const uploadedStmt = await uploadAccountingDriveFile(
          statementFile,
          clientFolder,
          'Accounting',
          'Bank statements',
          resolveClientUploadPeriod({
            year: periodDate.getFullYear(),
            month: periodDate.getMonth() + 1,
          }),
          {
            allowLocalFallback: false,
            createDemoOcrRecord: false,
            accountId: targetAcc?.moneyAccountId || targetAcc?.id,
            expectedIban: targetAcc?.ibanClean,
            documentGroup: 'bank_statement',
          },
        );
        uploadedFileIds.push(uploadedStmt.id);
        let latestSummary: ClientMoneySummary | null = null;
        let savedStatement: MoneyStatementItem | null = null;
        let summaryFetchError: string | null = null;
        for (let attempt = 0; attempt < 20; attempt += 1) {
          try {
            latestSummary = await fetchClientMoneySummary(clientFolder);
          } catch (error) {
            summaryFetchError =
              error instanceof Error ? error.message : 'Failed to load bookkeeping summary.';
            break;
          }
          savedStatement =
            latestSummary.statements.find((statement) => statement.drive_file_id === uploadedStmt.id) || null;
          if (savedStatement) break;
          if (attempt < 19) {
            await new Promise((resolve) => window.setTimeout(resolve, 1000));
          }
        }

        if (latestSummary) setMoneySummary(latestSummary);
        let uploadedPeriod = periodKey;
        if (savedStatement) {
          setMoneySummaryError(null);
          if (/^\d{4}-\d{2}$/.test(savedStatement.month)) {
            uploadedPeriod = savedStatement.month;
            periodToExpand = uploadedPeriod;
          }
          await createRecord.mutateAsync({
            record_type: 'bookkeeping_submission',
            status: 'submitted',
            data: {
              period: uploadedPeriod,
              account_id: effectiveAccountId,
              money_account_id: targetAcc?.moneyAccountId || '',
              account_iban: targetAcc?.ibanClean || '',
              document_group: 'bank_statement',
              file_id: uploadedStmt.id,
              file_name: uploadedStmt.filename,
              drive_path: `FiBu/Bank/${uploadedPeriod}/`,
            },
          });
        } else {
          setMoneySummaryError(
            summaryFetchError ||
              t3(
                lang,
                'The file was uploaded, but its statement details are still processing. Please check again shortly.',
                'Die Datei wurde hochgeladen, aber die Auszugsdetails werden noch verarbeitet. Bitte prüfen Sie es gleich erneut.',
                'تم رفع الملف، لكن تفاصيل الكشف ما زالت قيد المعالجة. يرجى التحقق مرة أخرى بعد قليل.',
              ),
          );
        }
        setBankMonthTabs((prev) => ({ ...prev, [uploadedPeriod]: 'statement' }));
        setExpandedBankMonths((prev) => ({ ...prev, [uploadedPeriod]: true }));
      }
      await queryClient.invalidateQueries({ queryKey: clientAreaQueryKeys.records('fibu') });
      try {
        const refreshedSummary = await fetchClientMoneySummary(clientFolder);
        setMoneySummary(refreshedSummary);
        const trackedFileIds = new Set([
          ...refreshedSummary.statements.map((statement) => statement.drive_file_id),
          ...(refreshedSummary.documents ?? []).map((document) => document.drive_file_id),
        ]);
        if (uploadedFileIds.every((fileId) => trackedFileIds.has(fileId))) {
          setMoneySummaryError(null);
        } else {
          setMoneySummaryError(
            t3(
              lang,
              'The upload is saved, but its statement or receipt details are still processing. The month will update automatically when processing finishes.',
              'Der Upload wurde gespeichert, aber die Auszugs- oder Belegdetails werden noch verarbeitet. Der Monat wird nach Abschluss der Verarbeitung automatisch aktualisiert.',
              'تم حفظ الملف، لكن تفاصيل الكشف أو الإيصال ما زالت قيد المعالجة. سيتم تحديث الشهر تلقائياً عند اكتمال المعالجة.',
            ),
          );
        }
      } catch (refreshError) {
        setMoneySummaryError(
          refreshError instanceof Error ? refreshError.message : 'Could not refresh the uploaded statement or receipt.',
        );
      }
      setUploadStep('closed');
      setTargetAccountId(null);
      setSelectedBankAccountId(effectiveAccountId);
      setExpandedBankMonths((prev) => ({ ...prev, [periodToExpand]: true }));
      setPendingDocs([]);
      setScanFiles([]);
      setScanPages([]);
      const names = pendingDocs.map((d) => d.name).join(', ');
      notify(
        t3(
          lang,
          `Uploaded ${names || 'files'} to account.`,
          `${names || 'Dateien'} im Konto gespeichert.`,
          `تم حفظ ${names || 'الملفات'} في الحساب.`,
        ),
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Upload failed.';
      const ibanMatch = reason.match(/IBAN\s+([A-Z]{2}\d{2}[A-Z0-9]{10,30}).*?\(([A-Z]{2}\d{2}[A-Z0-9]{10,30})\)/i);
      if (ibanMatch) {
        const detIban = ibanMatch[1].toUpperCase();
        const expIban = ibanMatch[2].toUpperCase();
        const detBank = detectBankFromIban(detIban)?.bank || '';
        const existingMatch = bankAccounts.find((a) => a.ibanClean.toUpperCase() === detIban);
        if (existingMatch && !accountOverride) {
          setSelectedBankAccountId(existingMatch.id);
          setTargetAccountId(existingMatch.id);
          setIbanMismatchAlert(null);
          notify(
            t3(
              lang,
              `You already have this account (${existingMatch.bankName} ···· ${existingMatch.last4}). Placing your uploaded statement in that account now.`,
              `Sie haben dieses Konto bereits (${existingMatch.bankName} ···· ${existingMatch.last4}). Der Auszug wird direkt in dieses Konto hochgeladen.`,
              `لديك هذا الحساب بالفعل (${existingMatch.bankName} ···· ${existingMatch.last4}). يتم الآن وضع الكشف في هذا الحساب.`,
            ),
          );
          await uploadPendingDocsToAccount(existingMatch.id, existingMatch);
          return;
        }
        setUploadStep('closed');
        if (existingMatch) {
          setSelectedBankAccountId(existingMatch.id);
          setIbanMismatchAlert({
            detectedIban: detIban,
            expectedIban: expIban,
            detectedBankName: detBank,
            message: `${reason} Switched to ${existingMatch.bankName} (···· ${existingMatch.last4}).`,
          });
        } else {
          const cc = detIban.slice(0, 2);
          setIbanMismatchAlert({
            detectedIban: detIban,
            expectedIban: expIban,
            detectedBankName: detBank,
            message: reason,
          });
          setIbanCountry(IBAN_LENGTH_MAP[cc] ? cc : 'DE');
          setIbanInput(formatIbanGroups(detIban, cc));
          setLabelInput(detBank || '');
          setIbanError(
            t3(
              lang,
              `This statement belongs to IBAN ${detIban}, not ${expIban}. Create this account to upload it.`,
              `Dieser Auszug gehört zu IBAN ${detIban}, nicht ${expIban}. Konto anlegen, um hochzuladen.`,
              `هذا الكشف يخص الآيبان ${detIban} وليس ${expIban}. أنشئ الحساب للرفع.`,
            ),
          );
          setAddTab('iban');
          setAddOpen(true);
        }
      } else {
        setUploadError(
          t3(lang, `Upload failed: ${reason}`, `Upload fehlgeschlagen: ${reason}`, `فشل الرفع: ${reason}`),
        );
      }
    } finally {
      setUploadingFiles(false);
    }
  };

  const handleConfirmUpload = async () => {
    if (!targetAccountId) return;
    await uploadPendingDocsToAccount(targetAccountId);
  };

  const handleSendBankMonth = async () => {
    await createRecord.mutateAsync({
      record_type: 'bookkeeping_submission',
      status: 'submitted',
      data: {
        period: periodKey,
        document_group: 'bank_month_submitted',
        drive_path: `FiBu/Bank/${periodKey}/`,
        notes: bankNote.trim(),
      },
    });
    setBankNote('');
    notify(
      t3(
        lang,
        `Stored in FiBu/Bank/${periodKey}/ and sent to FinTax.`,
        `In FiBu/Bank/${periodKey}/ gespeichert und gesendet.`,
        `تم الحفظ في FiBu/Bank/${periodKey}/ والإرسال.`,
      ),
    );
  };

  const handleRecordCashItem = async (
    group: 'cash_entry' | 'cash_month_submitted' | 'cash_statement' | 'z_report' | 'cash_receipt' | 'cash_book_page',
    extra: Record<string, JsonValue> = {},
  ): Promise<boolean> => {
    try {
      await createRecord.mutateAsync({
        record_type: 'bookkeeping_submission',
        status: 'submitted',
        data: {
          period: periodKey,
          document_group: group,
          ...extra,
        },
      });
      notify(t3(lang, 'Saved to cash bookkeeping.', 'In der Kasse gespeichert.', 'تم الحفظ في سجل النقد.'));
      return true;
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Could not save this cash-book entry.';
      setUploadError(t3(lang, `Save failed: ${reason}`, `Speichern fehlgeschlagen: ${reason}`, `فشل الحفظ: ${reason}`));
      return false;
    }
  };

  const saveCashStatement = async (
    fileId: string,
    fileName: string,
    sourceGroup: 'z_report' | 'cash_receipt' | 'cash_book_page',
    ocrRecord: PaddleOcrRecord | null,
    parsed: ParsedCashStatement | null,
    statementPeriod = periodKey,
  ): Promise<boolean> =>
    handleRecordCashItem('cash_statement', {
      period: statementPeriod,
      file_id: fileId,
      file_name: fileName,
      source_file_id: fileId,
      source_file_name: fileName,
      drive_path: `FiBu/Kasse/${statementPeriod}/`,
      source_document_group: sourceGroup,
      ocr_record_id: ocrRecord?.id || '',
      ocr_confidence: ocrRecord?.ocr_confidence ?? 0,
      import_status: parsed ? 'complete' : 'needs_review',
      opening_balance: parsed?.openingBalance ?? null,
      closing_balance: parsed?.closingBalance ?? null,
      total_in: parsed?.totalIn ?? null,
      total_out: parsed?.totalOut ?? null,
      transactions: parsed
        ? parsed.transactions.map(
            (transaction): Record<string, JsonValue> => ({
              date: transaction.date,
              description: transaction.description,
              direction: transaction.direction,
              amount: transaction.amount,
            }),
          )
        : [],
    });

  const handleCashDocumentUpload = async (
    group: 'z_report' | 'cash_receipt' | 'cash_book_page',
    file: File,
  ) => {
    const clientFolder = props.clientKey?.trim();
    if (!clientFolder) {
      setUploadError(
        t3(
          lang,
          'Your client folder is not available. Please sign in again before uploading.',
          'Ihr Mandantenordner ist nicht verfügbar. Bitte melden Sie sich erneut an.',
          'مجلد العميل غير متاح. يرجى تسجيل الدخول مرة أخرى قبل الرفع.',
        ),
      );
      return;
    }

    if (file.size > 25 * 1024 * 1024) {
      setUploadError(
        t3(
          lang,
          'File is larger than the 25 MB upload limit.',
          'Die Datei ist größer als das 25-MB-Limit.',
          'حجم الملف أكبر من الحد الأقصى 25 ميجابايت.',
        ),
      );
      return;
    }

    const alreadyUploaded = isActiveUploadedFilename(file.name);
    if (alreadyUploaded) {
      const legacyOcrEntry = records.find((record) => {
        const data = record.data as Record<string, JsonValue>;
        return (
          strVal(data.document_group) === 'cash_entry' &&
          strVal(data.source_type) === 'receipt_ocr' &&
          strVal(data.source_file_name).trim().toLowerCase() === file.name.trim().toLowerCase()
        );
      });
      const pendingStatement = records.find((record) => {
        const data = record.data as Record<string, JsonValue>;
        return (
          strVal(data.document_group) === 'cash_statement' &&
          strVal(data.import_status) === 'needs_review' &&
          strVal(data.source_file_name).trim().toLowerCase() === file.name.trim().toLowerCase()
        );
      });
      const completedStatement = records.some((record) => {
        const data = record.data as Record<string, JsonValue>;
        return (
          strVal(data.document_group) === 'cash_statement' &&
          strVal(data.import_status) === 'complete' &&
          strVal(data.source_file_name).trim().toLowerCase() === file.name.trim().toLowerCase()
        );
      });
      const priorRecord = legacyOcrEntry || pendingStatement;
      if (!completedStatement && priorRecord && (pendingStatement || looksLikeCashStatement(file.name, ''))) {
        const legacyData = priorRecord.data as Record<string, JsonValue>;
        const legacyFileId = strVal(legacyData.source_file_id || legacyData.file_id);
        setUploadError(null);
        setUploadingFiles(true);
        try {
          if (!legacyFileId) throw new Error('The previous OCR entry is missing its source file reference.');
          const ocrRecord = await triggerPaddleOcr(
            file,
            clientFolder,
            'Accounting',
            'Cash statement',
            { allowMockFallback: false },
          );
          const parsed = parseCashStatementOcr(file.name, ocrRecord);
          if (!parsed) {
            throw new Error('The statement transactions did not reconcile with its opening and closing balances.');
          }
          const legacyPeriod = strVal(legacyData.period) || periodKey;
          const saved = await saveCashStatement(legacyFileId, file.name, group, ocrRecord, parsed, legacyPeriod);
          if (!saved) throw new Error('The statement totals could not be saved.');
          notify(
            t3(
              lang,
              `Statement corrected: Cash In €${parsed.totalIn.toFixed(2)}, Cash Out €${parsed.totalOut.toFixed(2)}, balance €${parsed.closingBalance.toFixed(2)}.`,
              `Kassenbericht korrigiert: Einnahmen €${parsed.totalIn.toFixed(2)}, Ausgaben €${parsed.totalOut.toFixed(2)}, Bestand €${parsed.closingBalance.toFixed(2)}.`,
              `تم تصحيح الكشف: نقد وارد €${parsed.totalIn.toFixed(2)}، صادر €${parsed.totalOut.toFixed(2)}، الرصيد €${parsed.closingBalance.toFixed(2)}.`,
            ),
          );
        } catch (error) {
          const reason = error instanceof Error ? error.message : 'Statement reprocessing failed.';
          setUploadError(
            t3(
              lang,
              `Statement was not corrected: ${reason} No new cash totals were added.`,
              `Der Kassenbericht wurde nicht korrigiert: ${reason} Es wurden keine neuen Kassenbeträge hinzugefügt.`,
              `لم يتم تصحيح الكشف: ${reason} لم تتم إضافة مبالغ نقدية جديدة.`,
            ),
          );
        } finally {
          setUploadingFiles(false);
        }
        return;
      }

      const msg = t3(
        lang,
        `Duplicate file blocked: "${file.name}" has already been uploaded.`,
        `Duplikat blockiert: "${file.name}" wurde bereits hochgeladen.`,
        `تم حظر الملف المكرر: تم رفع "${file.name}" مسبقاً.`,
      );
      setUploadError(msg);
      notify(msg);
      return;
    }

    setUploadError(null);
    setUploadingFiles(true);
    let fileUploaded = false;
    try {
      const uploaded = await uploadAccountingDriveFile(
        file,
        clientFolder,
        'Accounting',
        group,
        resolveClientUploadPeriod({
          year: periodDate.getFullYear(),
          month: periodDate.getMonth() + 1,
        }),
        { allowLocalFallback: false, createDemoOcrRecord: false, documentGroup: group },
      );
      fileUploaded = true;
      let ocrRecord: PaddleOcrRecord | null = null;
      let ocrError: unknown = null;
      try {
        ocrRecord = await triggerPaddleOcr(
          file,
          clientFolder,
          'Accounting',
          group === 'cash_receipt' ? 'Cash receipt' : 'Cash statement',
          { allowMockFallback: false },
        );
      } catch (error) {
        ocrError = error;
      }

      if (looksLikeCashStatement(file.name, ocrRecord?.raw_text || '')) {
        const parsed = ocrRecord ? parseCashStatementOcr(file.name, ocrRecord) : null;
        const saved = await saveCashStatement(uploaded.id, uploaded.filename, group, ocrRecord, parsed);
        if (!saved) throw new Error('The file uploaded but its cash statement record could not be saved.');
        if (parsed) {
          notify(
            t3(
              lang,
              `Cash statement imported: Cash In €${parsed.totalIn.toFixed(2)}, Cash Out €${parsed.totalOut.toFixed(2)}, closing balance €${parsed.closingBalance.toFixed(2)}.`,
              `Kassenbericht importiert: Einnahmen €${parsed.totalIn.toFixed(2)}, Ausgaben €${parsed.totalOut.toFixed(2)}, Schlussbestand €${parsed.closingBalance.toFixed(2)}.`,
              `تم استيراد الكشف: نقد وارد €${parsed.totalIn.toFixed(2)}، صادر €${parsed.totalOut.toFixed(2)}، الرصيد الختامي €${parsed.closingBalance.toFixed(2)}.`,
            ),
          );
        } else {
          setUploadError(
            t3(
              lang,
              'Statement file saved for review. OCR could not reconcile its transactions with the opening and closing balances, so no cash totals were changed.',
              'Kassenbericht zur Prüfung gespeichert. Die OCR-Werte stimmen nicht mit Anfangs- und Schlussbestand überein; die Kassenbeträge wurden nicht geändert.',
              'تم حفظ الكشف للمراجعة. تعذر على OCR مطابقة العمليات مع الرصيدين الافتتاحي والختامي، لذلك لم تتغير الإجماليات.',
            ),
          );
        }
        return;
      }

      const saved = await handleRecordCashItem(group, {
        file_id: uploaded.id,
        file_name: uploaded.filename,
        drive_path: `FiBu/Kasse/${periodKey}/`,
        ocr_record_id: ocrRecord?.id || '',
      });
      if (!saved) throw new Error('The file uploaded but its bookkeeping record could not be saved.');

      if (group === 'cash_receipt') {
        try {
          if (ocrError) throw ocrError;
          if (!ocrRecord) throw new Error('OCR did not return a record.');
          const amount = parseOcrMoney(ocrRecord.entities?.gross_amount || '');
          const documentDate = ocrRecord.entities?.document_date?.trim() || '';
          const counterparty = ocrRecord.entities?.counterparty?.trim() || '';
          const missingFields = ocrRecord.required_fields_status?.missing_fields || [];
          const requiredCashFieldsMissing = missingFields.some((field) =>
            ['counterparty', 'document_date', 'gross_amount'].includes(field),
          );
          const unreadable = /unreadable|wrong category/i.test(ocrRecord.status);

          if (
            !amount ||
            amount <= 0 ||
            ocrRecord.entities?.currency?.toUpperCase() !== 'EUR' ||
            !/^\d{4}-\d{2}-\d{2}$/.test(documentDate) ||
            !counterparty ||
            requiredCashFieldsMissing ||
            unreadable ||
            !Number.isFinite(ocrRecord.ocr_confidence) ||
            ocrRecord.ocr_confidence < 0.65
          ) {
            throw new Error('OCR could not reliably confirm the receipt date, vendor, and EUR total.');
          }

          const entrySaved = await handleRecordCashItem('cash_entry', {
            k_number: `K-OCR-${uploaded.id.slice(-8).toUpperCase()}`,
            direction: 'expense',
            amount,
            description: counterparty.slice(0, 120),
            date: documentDate,
            source_type: 'receipt_ocr',
            source_file_id: uploaded.id,
            source_file_name: uploaded.filename,
            ocr_record_id: ocrRecord.id,
            ocr_confidence: ocrRecord.ocr_confidence,
          });
          if (!entrySaved) {
            throw new Error('The receipt was saved, but its cash expense could not be added.');
          }

          notify(
            t3(
              lang,
              `Receipt saved; €${amount.toFixed(2)} was added to Cash Out from OCR.`,
              `Beleg gespeichert; €${amount.toFixed(2)} wurde per OCR zu den Ausgaben hinzugefügt.`,
              `تم حفظ الإيصال وإضافة €${amount.toFixed(2)} إلى النقد الصادر عبر OCR.`,
            ),
          );
        } catch (ocrError) {
          const reason = ocrError instanceof Error ? ocrError.message : 'OCR did not return a reliable amount.';
          setUploadError(
            t3(
              lang,
              `Receipt saved, but no cash amount was added: ${reason} You can enter it manually in the app.`,
              `Beleg gespeichert, aber kein Betrag wurde hinzugefügt: ${reason} Sie können den Betrag manuell in der App eingeben.`,
              `تم حفظ الإيصال، لكن لم تتم إضافة مبلغ: ${reason} يمكنك إدخاله يدويًا في التطبيق.`,
            ),
          );
        }
      } else if (group === 'z_report') {
        const message = ocrError
          ? 'Z-report saved, but OCR was unavailable; no cash totals were changed.'
          : 'Z-report saved. Its gross total was not added because it can include card sales.';
        notify(t3(lang, message, message, message));
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Upload failed.';
      const ibanMatch = reason.match(/IBAN\s+([A-Z]{2}\d{2}[A-Z0-9]{10,30}).*?\(([A-Z]{2}\d{2}[A-Z0-9]{10,30})\)/i);
      if (ibanMatch) {
        const detIban = ibanMatch[1].toUpperCase();
        const expIban = ibanMatch[2].toUpperCase();
        const detBank = detectBankFromIban(detIban)?.bank || '';
        const existingMatch = bankAccounts.find((a) => a.ibanClean.toUpperCase() === detIban);
        setUploadStep('closed');
        if (existingMatch) {
          setSelectedBankAccountId(existingMatch.id);
          setTargetAccountId(existingMatch.id);
          setIbanMismatchAlert(null);
          if (isActiveUploadedFilename(file.name, existingMatch.id, existingMatch.ibanClean)) {
            const dupMsg = t3(
              lang,
              `Duplicate file blocked: "${file.name}" is already uploaded in ${existingMatch.bankName} (···· ${existingMatch.last4}).`,
              `Duplikat blockiert: "${file.name}" ist bereits in ${existingMatch.bankName} (···· ${existingMatch.last4}) hochgeladen.`,
              `تم حظر الملف المكرر: "${file.name}" مرفوع بالفعل في ${existingMatch.bankName}.`,
            );
            setUploadError(dupMsg);
            notify(dupMsg);
            return;
          }
          notify(
            t3(
              lang,
              `You already have this account (${existingMatch.bankName} ···· ${existingMatch.last4}). Placing your uploaded statement in that account now.`,
              `Sie haben dieses Konto bereits (${existingMatch.bankName} ···· ${existingMatch.last4}). Der Auszug wird direkt in dieses Konto hochgeladen.`,
              `لديك هذا الحساب بالفعل (${existingMatch.bankName} ···· ${existingMatch.last4}). يتم الآن وضع الكشف في هذا الحساب.`,
            ),
          );
          const uploadedStmt = await uploadAccountingDriveFile(
            file,
            clientFolder,
            'Accounting',
            'Bank statements',
            resolveClientUploadPeriod({
              year: periodDate.getFullYear(),
              month: periodDate.getMonth() + 1,
            }),
            {
              allowLocalFallback: false,
              createDemoOcrRecord: false,
              accountId: existingMatch.moneyAccountId || existingMatch.id,
              expectedIban: existingMatch.ibanClean,
              documentGroup: 'bank_statement',
            },
          );
          await createRecord.mutateAsync({
            record_type: 'bookkeeping_submission',
            status: 'submitted',
            data: {
              period: periodKey,
              account_id: existingMatch.id,
              money_account_id: existingMatch.moneyAccountId || '',
              account_iban: existingMatch.ibanClean || '',
              document_group: 'bank_statement',
              file_id: uploadedStmt.id,
              file_name: uploadedStmt.filename,
              drive_path: `FiBu/Bank/${periodKey}/`,
            },
          });
          notify(
            t3(
              lang,
              `Uploaded ${file.name} to ${existingMatch.bankName} (···· ${existingMatch.last4}).`,
              `${file.name} in ${existingMatch.bankName} (···· ${existingMatch.last4}) gespeichert.`,
              `تم رفع ${file.name} في ${existingMatch.bankName}.`,
            ),
          );
          return;
        } else {
          setPendingDocs([{ id: `stmt-${Date.now()}`, name: file.name, kind: 'statement', file }]);
          const cc = detIban.slice(0, 2);
          setIbanMismatchAlert({
            detectedIban: detIban,
            expectedIban: expIban,
            detectedBankName: detBank,
            message: reason,
          });
          setIbanCountry(IBAN_LENGTH_MAP[cc] ? cc : 'DE');
          setIbanInput(formatIbanGroups(detIban, cc));
          setLabelInput(detBank || '');
          setIbanError(
            t3(
              lang,
              `This statement belongs to IBAN ${detIban}, not ${expIban}. Create this account to upload it.`,
              `Dieser Auszug gehört zu IBAN ${detIban}, nicht ${expIban}. Konto anlegen, um hochzuladen.`,
              `هذا الكشف يخص الآيبان ${detIban} وليس ${expIban}. أنشئ الحساب للرفع.`,
            ),
          );
          setAddTab('iban');
          setAddOpen(true);
        }
      } else {
        const uploadMessage = fileUploaded
          ? t3(
              lang,
              `File uploaded but its cash record was not saved: ${reason}`,
              `Datei hochgeladen, aber der Kassenbeleg wurde nicht gespeichert: ${reason}`,
              `تم رفع الملف ولكن لم يُحفظ سجل النقد: ${reason}`,
            )
          : /failed to fetch|networkerror|load failed/i.test(reason)
            ? t3(
                lang,
                'Could not reach FinTax file storage. The upload could not be confirmed; check the shared cash file list before retrying. No cash total was added.',
                'Der FinTax-Dateispeicher ist nicht erreichbar. Der Upload konnte nicht bestätigt werden; prüfen Sie vor einem erneuten Versuch die gemeinsame Kassen-Dateiliste. Es wurde kein Betrag hinzugefügt.',
                'تعذر الوصول إلى تخزين FinTax. لم يتم تأكيد الرفع؛ تحقق من قائمة ملفات النقد المشتركة قبل إعادة المحاولة. لم تتم إضافة أي مبلغ.',
              )
            : t3(lang, `Upload failed: ${reason}`, `Upload fehlgeschlagen: ${reason}`, `فشل الرفع: ${reason}`);
        setUploadError(
          uploadMessage,
        );
      }
    } finally {
      setUploadingFiles(false);
    }
  };

  return (
    <div className="bg-[#f5f6f8] text-slate-900 antialiased">
      {toast && (
        <div className="fixed bottom-32 left-4 right-4 z-[60] mx-auto flex max-w-xl items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-xs font-bold text-white shadow-lg sm:bottom-5 sm:left-auto sm:right-5 sm:w-auto">
          <Check className="size-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}
      {(uploadError || moneySummaryError || savedMoneyAccountsError) && uploadStep === 'closed' && (
        <p role="alert" className="fixed bottom-32 left-4 right-4 z-[60] mx-auto max-w-xl rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800 shadow-lg sm:bottom-5">
          {[uploadError, moneySummaryError, savedMoneyAccountsError].filter(Boolean).join(' ')}
        </p>
      )}

      <div className="mx-auto max-w-6xl space-y-5 px-3 py-4 pb-[calc(8rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-6 min-[1025px]:pb-6 lg:px-8">
        {/* TOP HEADER */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            {route !== 'start' && (
              <button
                type="button"
                onClick={() => {
                  if (route === 'bank' && selectedBankAccountId) {
                    setSelectedBankAccountId(null);
                  } else {
                    setSelectedBankAccountId(null);
                    setRoute('start');
                  }
                }}
                className="flex size-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="size-5" />
              </button>
            )}
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                {route === 'start' && t3(lang, 'Financial accounting', 'Finanzbuchhaltung', 'المحاسبة المالية')}
                {route === 'bank' && !selectedBankAccount && t3(lang, 'Bank', 'Bank', 'البنك')}
                {route === 'bank' && selectedBankAccount && `${selectedBankAccount.bankName} ···· ${selectedBankAccount.last4}`}
                {route === 'kasse' && t3(lang, 'Cash', 'Kasse', 'النقد')}
              </h1>
              <p className="text-xs text-slate-500">
                {route === 'bank' && selectedBankAccount
                  ? t3(lang, 'Documents by month', 'Unterlagen nach Monat', 'المستندات حسب الشهر')
                  : monthYearLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowArchiveMobile((v) => !v)}
            className="lg:hidden rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700"
          >
            {t3(lang, 'Archive', 'Archiv', 'الأرشيف')}
          </button>
        </header>

        {/* MAIN 2-COLUMN WORKSPACE */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* LEFT 7 COLUMNS: ACTIVE WORKFLOW */}
          <div className="lg:col-span-7 space-y-4">
            {openActionRequestItems.length > 0 && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50/90 p-3.5 shadow-2xs space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-sm font-extrabold text-amber-950">
                      {t3(
                        lang,
                        `Action Required from Tax Office (${openActionRequestItems.length})`,
                        `Handlungsbedarf vom Steuerbüro (${openActionRequestItems.length})`,
                        `إجراء مطلوب من مكتب الضرائب (${openActionRequestItems.length})`,
                      )}
                    </h2>
                    <p className="mt-0.5 text-xs text-amber-900">
                      {openActionRequestItems[0]?.admin_note &&
                      !openActionRequestItems[0].admin_note.startsWith('Missing documents requested for:')
                        ? openActionRequestItems[0].admin_note
                        : t3(
                            lang,
                            'Please upload the missing receipts or invoices for the requested payments.',
                            'Bitte laden Sie die fehlenden Belege oder Rechnungen für die angeforderten Zahlungen hoch.',
                            'يرجى رفع الإيصالات أو الفواتير المفقودة للمدفوعات المطلوبة.',
                          )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowActionRequests((prev) => !prev)}
                    className="shrink-0 rounded-xl border border-amber-400 bg-white px-3 py-1.5 text-xs font-bold text-amber-950 hover:bg-amber-100 transition"
                  >
                    {showActionRequests
                      ? t3(lang, 'Hide', 'Ausblenden', 'إخفاء')
                      : t3(lang, `Review (${openActionRequestItems.length})`, `Prüfen (${openActionRequestItems.length})`, `مراجعة (${openActionRequestItems.length})`)}
                  </button>
                </div>

                {showActionRequests && (
                <div className="max-h-72 overflow-y-auto divide-y divide-amber-200/80 rounded-xl border border-amber-200 bg-white">
                  {openActionRequestItems.map((item, idx) => (
                    <div key={`${item.recordId}-${item.transaction_id || item.statement_id || idx}`} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 text-xs">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-slate-900 truncate">{cleanClientCounterparty(item.clean_counterparty)}</p>
                        <p className="text-[11px] text-slate-500 font-mono truncate">
                          {item.date || item.month || '—'} · {item.account_label || 'Account'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        {item.amount && item.amount !== '0.00' && (
                          <span className="font-mono font-bold text-rose-700">
                            {formatMoneyLocale(item.amount, item.currency)}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (/^\d{4}-\d{2}$/.test(item.month)) {
                              const [yy, mm] = item.month.split('-').map(Number);
                              setPeriodDate(new Date(yy, mm - 1, 1));
                            }
                            const last4Match = item.account_label.match(/(\d{4})$/);
                            const matchedAcc =
                              (last4Match && bankAccounts.find((a) => a.last4 === last4Match[1])) ||
                              bankAccounts[0] ||
                              null;
                            const isCash = item.account_label.toLowerCase().includes('cash') || item.account_label.toLowerCase().includes('kasse');
                            if (isCash) {
                              setRoute('kasse');
                            } else {
                              if (matchedAcc) {
                                setSelectedBankAccountId(matchedAcc.id);
                                setTargetAccountId(matchedAcc.id);
                                if (/^\d{4}-\d{2}$/.test(item.month)) {
                                  setExpandedBankMonths((prev) => ({ ...prev, [item.month]: true }));
                                  setBankMonthTabs((prev) => ({ ...prev, [item.month]: 'receipts' }));
                                }
                              }
                              setRoute('bank');
                            }
                            setUploadStep('source');
                          }}
                          className="rounded-xl bg-[#13332B] px-3 py-1.5 text-[11px] font-bold text-white hover:opacity-90"
                        >
                          {t3(lang, 'Upload Proof', 'Beleg hochladen', 'رفع الإثبات')}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                )}
              </div>
            )}

            {/* ==================== ROUTE: #start ==================== */}
            {route === 'start' && (
              <>
                <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-2 shadow-2xs">
                  <button
                    type="button"
                    onClick={() =>
                      setPeriodDate((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))
                    }
                    className="flex size-10 items-center justify-center rounded-xl hover:bg-slate-100 text-slate-700"
                  >
                    <ChevronLeft className="size-5" />
                  </button>
                  <div className="text-center">
                    <div className="text-base font-extrabold text-slate-900">{monthYearLabel}</div>
                    <div className="text-[11px] text-slate-500">
                      {t3(lang, 'Documents for this month', 'Unterlagen für diesen Monat', 'مستندات هذا الشهر')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setPeriodDate((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))
                    }
                    className="flex size-10 items-center justify-center rounded-xl hover:bg-slate-100 text-slate-700"
                  >
                    <ChevronRight className="size-5" />
                  </button>
                </div>

                {openQueryRecord && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!queryReply.trim() && !queryFile) return;
                      let fileId: string | undefined;
                      if (queryFile) {
                        const clientFolder = props.clientKey?.trim();
                        if (!clientFolder) {
                          setUploadError(
                            t3(
                              lang,
                              'Your client folder is not available. Please sign in again before uploading.',
                              'Ihr Mandantenordner ist nicht verfügbar. Bitte melden Sie sich erneut an.',
                              'مجلد العميل غير متاح. يرجى تسجيل الدخول مرة أخرى قبل الرفع.',
                            ),
                          );
                          return;
                        }
                        try {
                          const uploaded = await uploadAccountingDriveFile(
                            queryFile,
                            clientFolder,
                            'Accounting',
                            'Bookkeeping query reply',
                            resolveClientUploadPeriod({
                              year: periodDate.getFullYear(),
                              month: periodDate.getMonth() + 1,
                            }),
                            { allowLocalFallback: false, createDemoOcrRecord: false },
                          );
                          fileId = uploaded.id;
                        } catch (error) {
                          const reason = error instanceof Error ? error.message : 'Upload failed.';
                          setUploadError(
                            t3(lang, `Upload failed: ${reason}`, `Upload fehlgeschlagen: ${reason}`, `فشل الرفع: ${reason}`),
                          );
                          return;
                        }
                      }
                      await replyRecord.mutateAsync({
                        id: openQueryRecord.id,
                        reply: { text: queryReply.trim(), file_ids: fileId ? [fileId] : [] },
                      });
                      setQueryReply('');
                      setQueryFile(null);
                      setUploadError(null);
                      notify(t3(lang, 'Reply sent to FinTax.', 'Antwort gesendet.', 'تم إرسال الرد.'));
                    }}
                    className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-2.5"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-900">
                      <MessageSquare className="size-4" />
                      <span>{t3(lang, 'Query from FinTax', 'Rückfrage von FinTax', 'استفسار من FinTax')}</span>
                    </div>
                    <p className="text-xs sm:text-sm text-amber-950">
                      {strVal((openQueryRecord.data as Record<string, JsonValue>).query_text) ||
                        strVal((openQueryRecord.data as Record<string, JsonValue>).query)}
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={queryReply}
                        onChange={(e) => setQueryReply(e.target.value)}
                        placeholder={t3(lang, 'Write answer...', 'Antwort schreiben...', 'اكتب الرد...')}
                        className="flex-1 rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs"
                      />
                      <label className="cursor-pointer rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-bold text-amber-900">
                        {queryFile ? '1 file' : '+ File'}
                        <input
                          type="file"
                          className="hidden"
                          onChange={(e) => setQueryFile(e.target.files?.[0] || null)}
                        />
                      </label>
                      <button
                        type="submit"
                        className="rounded-xl bg-amber-900 px-4 py-2 text-xs font-bold text-white"
                      >
                        {t3(lang, 'Send', 'Senden', 'إرسال')}
                      </button>
                    </div>
                  </form>
                )}

                <p className="text-sm font-medium text-slate-600 px-0.5">
                  {t3(
                    lang,
                    'How was it paid? Choose what you want to submit documents for.',
                    'Wie wurde bezahlt? Wählen Sie aus, wofür Sie Unterlagen einreichen möchten.',
                    'كيف تم الدفع؟ اختر الفئة التي تريد تقديم المستندات لها.',
                  )}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <button
                    type="button"
                    onClick={() => setRoute('bank')}
                    className="rounded-3xl border border-slate-200 bg-white hover:border-indigo-500 p-5 text-left transition shadow-2xs flex flex-col justify-between gap-4 group"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex size-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700">
                        <Building2 className="size-6" />
                      </div>
                      <ChevronRight className="size-5 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                    <div>
                      <h2 className="text-lg font-extrabold text-slate-900">
                        {t3(lang, 'Bank', 'Bank', 'البنك')}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {t3(
                          lang,
                          'Statements and receipts of your business accounts',
                          'Kontoauszüge und Belege Ihrer Geschäftskonten',
                          'كشوف الحساب والإيصالات لحساباتك التجارية',
                        )}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {totalBankBalance !== null && (
                          <span className="rounded-md bg-indigo-50 border border-indigo-200 px-2.5 py-1 text-xs font-bold text-indigo-800">
                            {t3(lang, 'Balance', 'Stand', 'الرصيد')}: €{totalBankBalance.toFixed(2)}
                          </span>
                        )}
                        {bankUploadedFiles.length > 0 && (
                          <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-bold text-emerald-700">
                            {bankUploadedFiles.length}{' '}
                            {t3(lang, 'bank file(s) uploaded', 'Bankdatei(en) hochgeladen', 'ملفات بنكية مرفوعة')}
                          </span>
                        )}
                        {bankAccounts.length === 0 ? (
                          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                            {bankUploadedFiles.length > 0
                              ? t3(lang, 'No bank account linked', 'Kein Bankkonto verknüpft', 'لا يوجد حساب بنكي مرتبط')
                              : t3(lang, 'No accounts yet', 'Noch keine Konten', 'لا توجد حسابات بعد')}
                          </span>
                        ) : missingStatementsCount > 0 ? (
                          <span className="rounded-md bg-amber-50 border border-amber-200 px-2.5 py-1 text-xs font-bold text-amber-800">
                            {missingStatementsCount}{' '}
                            {t3(lang, 'statement(s) missing', 'Kontoauszug fehlt', 'كشف حساب مفقود')}
                          </span>
                        ) : bankUploadedFiles.length === 0 ? (
                          <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-bold text-emerald-700">
                            {t3(lang, 'Statements complete ✓', 'Kontoauszüge vollständig ✓', 'مكتمل ✓')}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRoute('kasse')}
                    className="rounded-3xl border border-slate-200 bg-white hover:border-emerald-600 p-5 text-left transition shadow-2xs flex flex-col justify-between gap-4 group"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex size-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                        <Banknote className="size-6" />
                      </div>
                      <ChevronRight className="size-5 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                    <div>
                      <h2 className="text-lg font-extrabold text-slate-900">
                        {t3(lang, 'Cash', 'Kasse', 'النقد')}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {t3(
                          lang,
                          'Everything paid in cash: cash book, cash receipts, Z reports',
                          'Alles bar Bezahlte: Kassenbuch, Barbelege, Z-Bons',
                          'سجل النقد، الإيصالات النقدية، تقارير Z',
                        )}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-bold text-emerald-800">
                          {t3(lang, 'Balance', 'Bestand', 'الرصيد')}: €
                          {cashMetrics.balance.toFixed(2)}
                        </span>
                        {cashMetrics.cashStatements > 0 && (
                          <span className="rounded-md bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">
                            {cashMetrics.cashStatements} {t3(lang, 'statement(s) ✓', 'Kassenbericht(e) ✓', 'كشف نقدي ✓')}
                          </span>
                        )}
                        {cashFileCount > 0 && (
                          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                            {cashFileCount}{' '}
                            {t3(lang, 'cash file(s) uploaded', 'Kassendatei(en) hochgeladen', 'ملفات نقدية مرفوعة')}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="size-4" />
                  <span>
                    {isPending
                      ? t3(lang, 'Syncing with FinTax...', 'Synchronisiert...', 'جارٍ المزامنة...')
                      : t3(lang, 'Synced with FinTax', 'Mit FinTax synchronisiert', 'متزامن مع FinTax')}
                  </span>
                </div>
              </>
            )}

            {/* ==================== ROUTE: #bank ==================== */}
            {route === 'bank' && (
              <div className="space-y-4">
                {ibanMismatchAlert && (
                  <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 shadow-2xs space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-extrabold text-amber-950">
                          {t3(lang, 'Statement IBAN does not match this account', 'IBAN des Kontoauszugs stimmt nicht überein', 'رقم الآيبان غير مطابق للحساب المحدد')}
                        </p>
                        <p className="mt-1 text-xs text-amber-900">{ibanMismatchAlert.message}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIbanMismatchAlert(null)}
                        className="text-amber-700 hover:text-amber-950"
                      >
                        <X className="size-4" />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {(() => {
                        const existingMatch = bankAccounts.find(
                          (a) => a.ibanClean.toUpperCase() === ibanMismatchAlert.detectedIban,
                        );
                        if (existingMatch) {
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedBankAccountId(existingMatch.id);
                                setIbanMismatchAlert(null);
                              }}
                              className="rounded-xl bg-[#13332B] px-3 py-1.5 text-xs font-bold text-white hover:opacity-90"
                            >
                              Switch to Account ({ibanMismatchAlert.detectedIban})
                            </button>
                          );
                        }
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              const cc = ibanMismatchAlert.detectedIban.slice(0, 2);
                              setIbanCountry(IBAN_LENGTH_MAP[cc] ? cc : 'DE');
                              setIbanInput(formatIbanGroups(ibanMismatchAlert.detectedIban, cc));
                              setLabelInput(ibanMismatchAlert.detectedBankName || '');
                              setAddTab('iban');
                              setAddOpen(true);
                            }}
                            className="rounded-xl bg-[#13332B] px-3 py-1.5 text-xs font-bold text-white hover:opacity-90"
                          >
                            Create Bank Account ({ibanMismatchAlert.detectedIban})
                          </button>
                        );
                      })()}
                    </div>
                  </div>
                )}

                {selectedBankAccount ? (
                  <div className="rounded-3xl border border-slate-200 bg-white p-3 shadow-2xs space-y-4 sm:p-5">
                    {/* Account Header */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700">
                          <Building2 className="size-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-base font-extrabold text-slate-900 truncate">
                            {selectedBankAccount.label
                              ? `${selectedBankAccount.label} · ${selectedBankAccount.bankName} (···· ${selectedBankAccount.last4})`
                              : `${selectedBankAccount.bankName} ···· ${selectedBankAccount.last4}`}
                          </div>
                          <div className="text-xs font-mono text-slate-500 truncate">
                            {selectedBankAccount.ibanClean}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedBankAccountId(null)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700"
                      >
                        <ArrowLeft className="size-3.5" />
                        <span>{t3(lang, 'All accounts', 'Alle Konten', 'كل الحسابات')}</span>
                      </button>
                    </div>

                    {(() => {
                      const st = accountStats[selectedBankAccount.id] || {
                        hasStatement: false,
                        receipts: 0,
                        latestStmt: null,
                        periodStmt: null,
                        periodStmts: [],
                      };
                      const activeStmt = st.periodStmt || st.latestStmt;
                      const activeStmts = st.periodStmts.length
                        ? st.periodStmts
                        : activeStmt
                          ? [activeStmt]
                          : [];
                      const displayedTotalIn = activeStmts.reduce(
                        (sum, stmt) => sum + (Number.parseFloat(stmt.total_in || '0') || 0),
                        0,
                      );
                      const displayedTotalOut = activeStmts.reduce(
                        (sum, stmt) => sum + (Number.parseFloat(stmt.total_out || '0') || 0),
                        0,
                      );

                      const rawAccountMoneyStmts = (moneySummary?.statements ?? []).filter((s) => {
                        if (s.type !== 'bank' || s.iban_mismatch) return false;
                        const sIban = cleanIban(s.iban || '');
                        return (
                          (sIban && sIban === selectedBankAccount.ibanClean) ||
                          (selectedBankAccount.moneyAccountId && s.account_id === selectedBankAccount.moneyAccountId)
                        );
                      });
                      const seenStmtKeys = new Set<string>();
                      const accountMoneyStmts = rawAccountMoneyStmts.filter((s) => {
                        const key = `${(s.filename || '').trim().toLowerCase()}|${s.month || ''}`;
                        if (seenStmtKeys.has(key)) return false;
                        seenStmtKeys.add(key);
                        return true;
                      });

                      const accountRecordRows = records.filter((record) => {
                        const data = record.data as Record<string, JsonValue>;
                        return (
                          strVal(data.account_id) === selectedBankAccount.id ||
                          (selectedBankAccount.moneyAccountId &&
                            strVal(data.money_account_id) === selectedBankAccount.moneyAccountId)
                        );
                      });

                      const monthSet = new Set<string>(
                        accountMoneyStmts.map((stmt) => stmt.month).filter((m) => /^\d{4}-\d{2}$/.test(m)),
                      );
                      monthSet.add(periodKey);
                      for (const record of accountRecordRows) {
                        const data = record.data as Record<string, JsonValue>;
                        if (strVal(data.document_group) !== 'receipt') {
                          const month = strVal(data.period);
                          if (/^\d{4}-\d{2}$/.test(month)) monthSet.add(month);
                        }
                      }

                      const receiptRecords = accountRecordRows.filter(
                        (record) =>
                          strVal((record.data as Record<string, JsonValue>).document_group) === 'receipt',
                      );
                      const receiptMonthsByRecordId = new Map<string, string[]>();
                      for (const record of receiptRecords) {
                        const data = record.data as Record<string, JsonValue>;
                        const fileId = strVal(data.file_id) || strVal(data.source_file_id);
                        const extractedMonths = Array.from(
                          new Set(
                            (moneySummary?.documents ?? [])
                              .filter((document) => document.drive_file_id === fileId)
                              .map((document) =>
                                /^\d{4}-\d{2}$/.test(document.month)
                                  ? document.month
                                  : document.date.slice(0, 7),
                              )
                              .filter((month) => /^\d{4}-\d{2}$/.test(month)),
                          ),
                        );
                        const recordedMonth = strVal(data.period);
                        const receiptMonths =
                          extractedMonths.length > 0
                            ? extractedMonths
                            : /^\d{4}-\d{2}$/.test(recordedMonth)
                              ? [recordedMonth]
                              : [];
                        receiptMonthsByRecordId.set(record.id, receiptMonths);
                        receiptMonths.forEach((month) => monthSet.add(month));
                      }
                      // Deduplicate missing transactions globally by date + description + amount
                      const rawMissingDocs = (moneySummary?.documents_needed || []).filter((tx) => {
                        const txIban = cleanIban(tx.iban || '');
                        if (txIban && selectedBankAccount.ibanClean) return txIban === selectedBankAccount.ibanClean;
                        if (selectedBankAccount.moneyAccountId && tx.account_id) {
                          return tx.account_id === selectedBankAccount.moneyAccountId;
                        }
                        return true;
                      });
                      const seenTxKeys = new Set<string>();
                      const allMissingDocs = rawMissingDocs.filter((tx) => {
                        const key = `${tx.date}|${cleanClientCounterparty(tx.description).toLowerCase()}|${tx.unexplained_amount}`;
                        if (seenTxKeys.has(key)) return false;
                        seenTxKeys.add(key);
                        return true;
                      });
                      const statementMonthById = new Map(
                        accountMoneyStmts.map((statement) => [statement.id, statement.month] as const),
                      );
                      const missingTransactionMonth = (tx: (typeof allMissingDocs)[number]) =>
                        statementMonthById.get(tx.statement_id) || tx.date.slice(0, 7);
                      allMissingDocs.forEach((tx) => {
                        const month = missingTransactionMonth(tx);
                        if (/^\d{4}-\d{2}$/.test(month)) monthSet.add(month);
                      });
                      const months = Array.from(monthSet).sort((a, b) => b.localeCompare(a));

                      const allActionItemsForAccount = openActionRequestItems.filter(
                        (it) => it.account_label.includes(selectedBankAccount.last4) || bankAccounts.length === 1,
                      );

                      return (
                        <div className="space-y-4">
                          {/* Live Account Value Summary Card */}
                          {activeStmt && (
                            <div className="rounded-2xl border border-slate-200/80 bg-slate-50 p-3.5 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <span className="font-bold text-slate-600">
                                  {t3(lang, 'Latest Statement Value', 'Aktueller Kontostand', 'قيمة الكشف الأخيرة')} ·{' '}
                                  {formatMonthDisplay(activeStmt.month, locale)}
                                </span>
                                <span
                                  className={`rounded-full px-2.5 py-0.5 font-bold ${
                                    activeStmt.balance_status === 'verified'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : activeStmt.balance_status === 'mismatch'
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-slate-200 text-slate-700'
                                  }`}
                                >
                                  {activeStmt.balance_status === 'verified'
                                    ? t3(lang, 'Balanced ✓', 'Abgestimmt ✓', 'متوازن ✓')
                                    : activeStmt.balance_status === 'mismatch'
                                      ? t3(lang, 'Check mismatch', 'Abweichung prüfen', 'يحتاج مراجعة')
                                      : t3(lang, 'Checking ...', 'Wird geprüft ...', 'قيد الفحص ...')}
                                </span>
                              </div>
                              <div className="grid grid-cols-3 gap-2">
                                <div>
                                  <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                    {t3(lang, 'Money In', 'Eingänge', 'الوارد')}
                                  </div>
                                  <div className="text-xs sm:text-base font-extrabold text-emerald-700 tabular-nums whitespace-nowrap mt-0.5">
                                    +{formatMoneyLocale(displayedTotalIn, activeStmt.currency || 'EUR')}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                    {t3(lang, 'Money Out', 'Ausgänge', 'الصادر')}
                                  </div>
                                  <div className="text-xs sm:text-base font-extrabold text-rose-700 tabular-nums whitespace-nowrap mt-0.5">
                                    −{formatMoneyLocale(displayedTotalOut, activeStmt.currency || 'EUR')}
                                  </div>
                                </div>
                                <div className="text-left sm:text-right">
                                  <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                    {t3(lang, 'Closing', 'Endsaldo', 'الرصيد')}
                                  </div>
                                  <div className="text-xs sm:text-base font-extrabold text-slate-900 tabular-nums whitespace-nowrap mt-0.5">
                                    {formatMoneyLocale(Number.parseFloat(activeStmt.closing_balance || '0') || 0, activeStmt.currency || 'EUR')}
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* ==================== DOCUMENTS BY MONTH (#konto) ==================== */}
                          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                            <div className="px-0.5 lg:col-span-2">
                              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                                {t3(lang, 'Documents by month', 'Unterlagen nach Monat', 'المستندات حسب الشهر')}
                              </h3>
                              <p className="text-[11px] text-slate-500">
                                {t3(
                                  lang,
                                  'Tap a month to see statement and receipts.',
                                  'Tippen Sie auf einen Monat für Kontoauszug und Belege.',
                                  'اضغط على الشهر لعرض الكشف والإيصالات.',
                                )}
                              </p>
                            </div>

                            {months.map((month, mIdx) => {
                              const isExpanded = expandedBankMonths[month] ?? (mIdx === 0);
                              const activeTab = bankMonthTabs[month] || 'statement';
                              const monthStatements = accountMoneyStmts.filter((stmt) => stmt.month === month);
                              const monthRecords = accountRecordRows.filter(
                                (record) => strVal((record.data as Record<string, JsonValue>).period) === month,
                              );

                              // Deduplicate receipts within the month
                              const seenMonthReceiptFileIds = new Set<string>();
                              const seenMonthReceiptNames = new Set<string>();
                              const monthReceipts = receiptRecords.filter((record) => {
                                const d = record.data as Record<string, JsonValue>;
                                if (!receiptMonthsByRecordId.get(record.id)?.includes(month)) return false;
                                const fileIds = [strVal(d.file_id), strVal(d.source_file_id)]
                                  .map((fileId) => fileId.trim().toLowerCase())
                                  .filter(Boolean);
                                const fileName = strVal(d.file_name).trim().toLowerCase();
                                if (
                                  fileIds.some((fileId) => seenMonthReceiptFileIds.has(fileId)) ||
                                  (fileName && seenMonthReceiptNames.has(fileName))
                                ) {
                                  return false;
                                }
                                fileIds.forEach((fileId) => seenMonthReceiptFileIds.add(fileId));
                                if (fileName) seenMonthReceiptNames.add(fileName);
                                return true;
                              });

                              const monthMissing = allMissingDocs.filter((tx) => missingTransactionMonth(tx) === month);
                              const monthActionItems = allActionItemsForAccount.filter((it) => it.month === month);

                              const isClosedMonth = monthRecords.some(
                                (r) => Boolean((r.data as Record<string, JsonValue>).month_closed),
                              );
                              const isChecking = monthStatements.some(
                                (s) => s.balance_status === 'pending' || s.status === 'Received',
                              );
                              const hasStmt = monthStatements.length > 0;
                              const toCheckCount = monthActionItems.length;
                              const missingCount = monthMissing.length;
                              const missingListKey = `${selectedBankAccount.id}:${month}`;
                              const isMissingListExpanded = showAllMissingReceipts[missingListKey] || false;
                              const monthDisplayName = formatMonthDisplay(month, locale);

                              const openMonthUploadModal = () => {
                                const [yy, mm] = month.split('-').map(Number);
                                setPeriodDate(new Date(yy, mm - 1, 1));
                                setTargetAccountId(selectedBankAccount.id);
                                setScanPages([]);
                                setScanFiles([]);
                                setPendingDocs([]);
                                setUploadError(null);
                                setUploadStep('source');
                              };

                              return (
                                <div
                                  key={month}
                                  className={`rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xs transition ${
                                    isExpanded ? 'lg:col-span-2' : ''
                                  }`}
                                >
                                  {/* Collapsed Month Header */}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedBankMonths((prev) => ({ ...prev, [month]: !isExpanded }))
                                    }
                                    className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-slate-50/80 transition"
                                  >
                                    <div className="min-w-0">
                                      <div className="text-sm font-extrabold text-slate-900">
                                        {monthDisplayName}
                                      </div>
                                      <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                                        <span
                                          className={
                                            hasStmt ? 'font-semibold text-emerald-700' : 'text-amber-700 font-medium'
                                          }
                                        >
                                          {hasStmt
                                            ? t3(lang, 'Statement ✓', 'Kontoauszug ✓', 'الكشف ✓')
                                            : t3(lang, 'statement missing', 'Kontoauszug fehlt', 'الكشف مفقود')}
                                        </span>
                                        <span>·</span>
                                        <span>
                                          {t3(lang, 'Receipts:', 'Belege:', 'الإيصالات:')} {monthReceipts.length}
                                        </span>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-2 shrink-0">
                                      {isClosedMonth ? (
                                        <span className="rounded-full bg-slate-200 px-3 py-1 text-[11px] font-bold text-slate-700">
                                          {t3(lang, 'Closed', 'Abgeschlossen', 'مغلق')}
                                        </span>
                                      ) : isChecking ? (
                                        <span className="rounded-full bg-slate-100 border border-slate-200 px-3 py-1 text-[11px] font-bold text-slate-600">
                                          {t3(lang, 'checking ...', 'wird geprüft ...', 'قيد الفحص ...')}
                                        </span>
                                      ) : !hasStmt ? (
                                        <span className="rounded-full bg-amber-100 border border-amber-200 px-3 py-1 text-[11px] font-bold text-amber-900">
                                          {t3(lang, 'statement missing', 'Auszug fehlt', 'الكشف مفقود')}
                                        </span>
                                      ) : toCheckCount > 0 ? (
                                        <span className="rounded-full bg-amber-100 border border-amber-200 px-3 py-1 text-[11px] font-bold text-amber-900">
                                          {t3(
                                            lang,
                                            `${toCheckCount} to check`,
                                            `${toCheckCount} prüfen`,
                                            `${toCheckCount} للمراجعة`,
                                          )}
                                        </span>
                                      ) : missingCount > 0 ? (
                                        <span className="rounded-full bg-rose-100 border border-rose-200 px-3 py-1 text-[11px] font-bold text-rose-800">
                                          {t3(
                                            lang,
                                            `${missingCount} missing`,
                                            `${missingCount} fehlend`,
                                            `${missingCount} مفقود`,
                                          )}
                                        </span>
                                      ) : (
                                        <span className="rounded-full bg-emerald-100 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-emerald-800">
                                          {t3(lang, 'complete', 'vollständig', 'مكتمل')}
                                        </span>
                                      )}
                                      <ChevronRight
                                        className={`size-4 text-slate-400 transition-transform ${
                                          isExpanded ? 'rotate-90' : ''
                                        }`}
                                      />
                                    </div>
                                  </button>

                                  {!isExpanded && !isClosedMonth && (
                                    <div className="px-4 pb-3">
                                      <button
                                        type="button"
                                        onClick={openMonthUploadModal}
                                        className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 py-2.5 text-xs font-extrabold text-white shadow-2xs transition flex items-center justify-center gap-1.5"
                                      >
                                        <Upload className="size-3.5" />
                                        <span>
                                          {t3(
                                            lang,
                                            `Upload for ${monthDisplayName}`,
                                            `Für ${monthDisplayName} hochladen`,
                                            `رفع مستندات ${monthDisplayName}`,
                                          )}
                                        </span>
                                      </button>
                                    </div>
                                  )}

                                  {/* Expanded Month Content */}
                                  {isExpanded && (
                                    <div className="border-t border-slate-200 bg-slate-50/50 p-3 space-y-3.5 sm:p-4">
                                      {isClosedMonth && (
                                        <div className="rounded-xl border border-slate-300 bg-slate-100 px-3 py-2 text-xs text-slate-700">
                                          {t3(
                                            lang,
                                            'This month is closed for accounting export. Please contact FinTax to agree on any additions.',
                                            'Dieser Monat ist abgeschlossen. Bitte stimmen Sie Ergänzungen mit FinTax ab.',
                                            'هذا الشهر مغلق. يرجى التواصل مع FinTax لأي إضافات.',
                                          )}
                                        </div>
                                      )}

                                      {/* Receipt summary */}
                                      <div className="rounded-2xl border border-indigo-100 bg-white p-3.5 shadow-2xs">
                                        <div className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-900">
                                          <span>{t3(lang, 'Receipt overview', 'Belegübersicht', 'نظرة عامة على الإيصالات')}</span>
                                        </div>
                                        <p className="text-xs text-slate-600 mt-1">
                                          {t3(
                                            lang,
                                            `${monthReceipts.length} with receipt · ${missingCount} without receipt · ${toCheckCount} receipt(s) to check`,
                                            `${monthReceipts.length} mit Beleg · ${missingCount} ohne Beleg · ${toCheckCount} Beleg(e) prüfen`,
                                            `${monthReceipts.length} بإيصال · ${missingCount} بدون إيصال · ${toCheckCount} للمراجعة`,
                                          )}
                                        </p>
                                      </div>

                                      {/* List 1: "Please correct these receipts" */}
                                      {monthActionItems.length > 0 && (
                                        <div className="rounded-2xl border border-amber-300 bg-amber-50/90 p-3.5 space-y-2.5">
                                          <div className="text-xs font-extrabold text-amber-950">
                                            {t3(
                                              lang,
                                              'Please correct these receipts',
                                              'Bitte korrigieren Sie diese Belege',
                                              'يرجى تصحيح هذه الإيصالات',
                                            )}
                                          </div>
                                          <div className="space-y-2">
                                            {monthActionItems.map((act, idx) => {
                                              const itemKey = `${act.recordId}:${act.transaction_id || act.statement_id || idx}`;
                                              const isAnswerOpen = openAnswerKey === itemKey;
                                              return (
                                                <div
                                                  key={itemKey}
                                                  className="rounded-xl border border-amber-200 bg-white p-3 space-y-2.5"
                                                >
                                                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                                                    <div className="min-w-0 flex-1">
                                                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-900">
                                                        <FileText className="size-3.5 text-amber-600 shrink-0" />
                                                        <span className="truncate">
                                                          {cleanClientCounterparty(act.clean_counterparty)}
                                                        </span>
                                                        <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                                          {t3(lang, 'requested by FinTax', 'von FinTax angefordert', 'مطلوب من FinTax')}
                                                        </span>
                                                      </div>
                                                      <div className="text-[11px] text-amber-900 mt-0.5">
                                                        {act.admin_note ||
                                                          (act.amount && act.amount !== '0.00'
                                                            ? t3(
                                                                lang,
                                                                `Amount differs or missing proof (${formatMoneyLocale(act.amount, act.currency)})`,
                                                                `Betrag weicht ab oder Beleg fehlt (${formatMoneyLocale(act.amount, act.currency)})`,
                                                                `المبلغ مختلف أو الإيصال مفقود (${formatMoneyLocale(act.amount, act.currency)})`,
                                                              )
                                                            : t3(lang, 'Proof required by tax office', 'Nachweis erforderlich', 'مطلوب إثبات'))}
                                                      </div>
                                                      {act.client_response && (
                                                        <div className="mt-1 text-[11px] text-emerald-800">
                                                          <span className="font-bold">
                                                            {t3(lang, 'Your response:', 'Ihre Antwort:', 'ردك:')}
                                                          </span>{' '}
                                                          {act.client_response.answer === 'receipt_will_follow'
                                                            ? t3(lang, 'Receipt will follow', 'Beleg folgt', 'الإيصال قادم')
                                                            : act.client_response.answer === 'no_receipt_available'
                                                              ? t3(lang, 'No receipt available', 'Kein Beleg verfügbar', 'لا يوجد إيصال')
                                                              : act.client_response.comment}
                                                          {act.client_response.answer !== 'comment' &&
                                                            act.client_response.comment &&
                                                            ` · ${act.client_response.comment}`}
                                                        </div>
                                                      )}
                                                    </div>
                                                    <div className="flex items-center gap-1.5 shrink-0">
                                                      {!isClosedMonth && (
                                                        <button
                                                          type="button"
                                                          onClick={openMonthUploadModal}
                                                          className="rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
                                                        >
                                                          {t3(lang, 'Upload again', 'Erneut hochladen', 'إعادة الرفع')}
                                                        </button>
                                                      )}
                                                      <button
                                                        type="button"
                                                        onClick={() =>
                                                          setOpenAnswerKey(isAnswerOpen ? null : itemKey)
                                                        }
                                                        className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                                                      >
                                                        {t3(lang, 'Answer', 'Antworten', 'إجابة')}
                                                      </button>
                                                    </div>
                                                  </div>

                                                  {isAnswerOpen && (
                                                    <div className="border-t border-slate-100 pt-2.5 space-y-2">
                                                      <div className="flex flex-wrap gap-1.5">
                                                        <button
                                                          type="button"
                                                          disabled={answeringAction === itemKey}
                                                          onClick={async () => {
                                                            setAnsweringAction(itemKey);
                                                            try {
                                                              await replyToClientAreaActionRequest('fibu', act.recordId, {
                                                                transaction_id: act.transaction_id,
                                                                statement_id: act.statement_id,
                                                                answer: 'receipt_will_follow',
                                                              });
                                                              setOpenAnswerKey(null);
                                                              notify(t3(lang, 'Saved: Receipt will follow.', 'Gespeichert: Beleg folgt.', 'تم الحفظ: الإيصال قادم.'));
                                                              await queryClient.invalidateQueries({ queryKey: clientAreaQueryKeys.records('fibu') });
                                                            } catch (err) {
                                                              setUploadError(err instanceof Error ? err.message : 'Failed to save answer.');
                                                            } finally {
                                                              setAnsweringAction(null);
                                                            }
                                                          }}
                                                          className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-100"
                                                        >
                                                          {t3(lang, 'Receipt will follow', 'Beleg folgt', 'الإيصال قادم')}
                                                        </button>
                                                        <button
                                                          type="button"
                                                          disabled={answeringAction === itemKey}
                                                          onClick={async () => {
                                                            setAnsweringAction(itemKey);
                                                            try {
                                                              await replyToClientAreaActionRequest('fibu', act.recordId, {
                                                                transaction_id: act.transaction_id,
                                                                statement_id: act.statement_id,
                                                                answer: 'no_receipt_available',
                                                              });
                                                              setOpenAnswerKey(null);
                                                              notify(t3(lang, 'Saved: No receipt available.', 'Gespeichert: Kein Beleg verfügbar.', 'تم الحفظ: لا يوجد إيصال.'));
                                                              await queryClient.invalidateQueries({ queryKey: clientAreaQueryKeys.records('fibu') });
                                                            } catch (err) {
                                                              setUploadError(err instanceof Error ? err.message : 'Failed to save answer.');
                                                            } finally {
                                                              setAnsweringAction(null);
                                                            }
                                                          }}
                                                          className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-800 hover:bg-slate-100"
                                                        >
                                                          {t3(lang, 'No receipt available', 'Kein Beleg verfügbar', 'لا يوجد إيصال')}
                                                        </button>
                                                      </div>
                                                      <div className="flex items-center gap-1.5">
                                                        <input
                                                          type="text"
                                                          value={actionAnswerDrafts[itemKey] || ''}
                                                          onChange={(e) =>
                                                            setActionAnswerDrafts((prev) => ({
                                                              ...prev,
                                                              [itemKey]: e.target.value,
                                                            }))
                                                          }
                                                          placeholder={t3(
                                                            lang,
                                                            'Free comment (e.g. discount, partial payment)...',
                                                            'Freier Kommentar (z. B. Skonto, Teilzahlung)...',
                                                            'تعليق حر (مثل خصم أو دفعة جزئية)...',
                                                          )}
                                                          className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px]"
                                                        />
                                                        <button
                                                          type="button"
                                                          disabled={answeringAction === itemKey || !(actionAnswerDrafts[itemKey] || '').trim()}
                                                          onClick={async () => {
                                                            const comment = (actionAnswerDrafts[itemKey] || '').trim();
                                                            if (!comment) return;
                                                            setAnsweringAction(itemKey);
                                                            try {
                                                              await replyToClientAreaActionRequest('fibu', act.recordId, {
                                                                transaction_id: act.transaction_id,
                                                                statement_id: act.statement_id,
                                                                answer: 'comment',
                                                                comment,
                                                              });
                                                              setOpenAnswerKey(null);
                                                              notify(t3(lang, 'Comment sent to FinTax.', 'Kommentar gesendet.', 'تم إرسال التعليق.'));
                                                              await queryClient.invalidateQueries({ queryKey: clientAreaQueryKeys.records('fibu') });
                                                            } catch (err) {
                                                              setUploadError(err instanceof Error ? err.message : 'Failed to send comment.');
                                                            } finally {
                                                              setAnsweringAction(null);
                                                            }
                                                          }}
                                                          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:opacity-40"
                                                        >
                                                          {t3(lang, 'Send', 'Senden', 'إرسال')}
                                                        </button>
                                                      </div>
                                                    </div>
                                                  )}
                                                </div>
                                              );
                                            })}
                                          </div>
                                        </div>
                                      )}

                                      {/* List 2: "Receipt missing for these transactions" — Single Upload Action */}
                                      {monthMissing.length > 0 && (
                                        <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-3.5 space-y-2.5">
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="text-[11px] font-extrabold uppercase tracking-wider text-rose-700">
                                              {t3(
                                                lang,
                                                `Receipt missing for these transactions (${monthMissing.length})`,
                                                `Beleg fehlt für diese Buchungen (${monthMissing.length})`,
                                                `الإيصال مفقود لهذه العمليات (${monthMissing.length})`,
                                              )}
                                            </div>
                                            {!isClosedMonth && (
                                              <button
                                                type="button"
                                                onClick={openMonthUploadModal}
                                                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 text-[11px] font-bold text-white shadow-2xs"
                                              >
                                                <Upload className="size-3" />
                                                <span>
                                                  {t3(
                                                    lang,
                                                    `Upload missing receipts (${monthMissing.length})`,
                                                    `Fehlende Belege hochladen (${monthMissing.length})`,
                                                    `رفع الإيصالات المفقودة (${monthMissing.length})`,
                                                  )}
                                                </span>
                                              </button>
                                            )}
                                          </div>

                                          <div className="divide-y divide-rose-100 rounded-xl border border-rose-200/80 bg-white overflow-hidden">
                                            {monthMissing.map((tx, idx) => {
                                              const linkedAction = monthActionItems.find(
                                                (a) => a.transaction_id === tx.transaction_id,
                                              );
                                              const txAnswerKey = `missing:${tx.transaction_id || idx}`;
                                              const isTxAnswerOpen = openAnswerKey === txAnswerKey;
                                              return (
                                                <div
                                                  key={`${tx.transaction_id || idx}-${tx.date}`}
                                                  className={`px-3 py-2.5 space-y-2 ${
                                                    idx >= 4 && !isMissingListExpanded ? 'hidden min-[1025px]:block' : ''
                                                  }`}
                                                >
                                                  <div className="flex items-center justify-between gap-2.5">
                                                    <div className="min-w-0 flex-1">
                                                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-900">
                                                        <span>
                                                          {formatShortDayMonth(tx.date)} · {cleanClientCounterparty(tx.description)}
                                                        </span>
                                                        {linkedAction && (
                                                          <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                                            {t3(lang, 'requested by FinTax', 'von FinTax angefordert', 'مطلوب من FinTax')}
                                                          </span>
                                                        )}
                                                      </div>
                                                      <div className="text-[11px] font-mono font-bold text-rose-700 mt-0.5">
                                                        −{formatMoneyLocale(tx.unexplained_amount, tx.currency || 'EUR')}
                                                      </div>
                                                    </div>

                                                    <div className="flex items-center gap-1.5 shrink-0">
                                                      {linkedAction && (
                                                        <button
                                                          type="button"
                                                          onClick={() =>
                                                            setOpenAnswerKey(isTxAnswerOpen ? null : txAnswerKey)
                                                          }
                                                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                                                        >
                                                          {t3(lang, 'Answer', 'Antworten', 'إجابة')}
                                                        </button>
                                                      )}
                                                      <span className="flex size-6 items-center justify-center rounded-full bg-rose-100 text-rose-700 text-[11px] font-extrabold">
                                                        !
                                                      </span>
                                                    </div>
                                                  </div>

                                                  {isTxAnswerOpen && linkedAction && (
                                                    <div className="border-t border-slate-100 pt-2 flex flex-wrap items-center gap-1.5">
                                                      <button
                                                        type="button"
                                                        disabled={answeringAction === txAnswerKey}
                                                        onClick={async () => {
                                                          setAnsweringAction(txAnswerKey);
                                                          try {
                                                            await replyToClientAreaActionRequest('fibu', linkedAction.recordId, {
                                                              transaction_id: linkedAction.transaction_id,
                                                              answer: 'receipt_will_follow',
                                                            });
                                                            setOpenAnswerKey(null);
                                                            notify(t3(lang, 'Saved: Receipt will follow.', 'Gespeichert: Beleg folgt.', 'تم الحفظ.'));
                                                            await queryClient.invalidateQueries({ queryKey: clientAreaQueryKeys.records('fibu') });
                                                          } catch (error) {
                                                            setUploadError(error instanceof Error ? error.message : 'Failed to save answer.');
                                                          } finally {
                                                            setAnsweringAction(null);
                                                          }
                                                        }}
                                                        className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-950"
                                                      >
                                                        {t3(lang, 'Receipt will follow', 'Beleg folgt', 'الإيصال قادم')}
                                                      </button>
                                                      <button
                                                        type="button"
                                                        disabled={answeringAction === txAnswerKey}
                                                        onClick={async () => {
                                                          setAnsweringAction(txAnswerKey);
                                                          try {
                                                            await replyToClientAreaActionRequest('fibu', linkedAction.recordId, {
                                                              transaction_id: linkedAction.transaction_id,
                                                              answer: 'no_receipt_available',
                                                            });
                                                            setOpenAnswerKey(null);
                                                            notify(t3(lang, 'Saved: No receipt available.', 'Gespeichert: Kein Beleg verfügbar.', 'تم الحفظ.'));
                                                            await queryClient.invalidateQueries({ queryKey: clientAreaQueryKeys.records('fibu') });
                                                          } catch (error) {
                                                            setUploadError(error instanceof Error ? error.message : 'Failed to save answer.');
                                                          } finally {
                                                            setAnsweringAction(null);
                                                          }
                                                        }}
                                                        className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-800"
                                                      >
                                                        {t3(lang, 'No receipt available', 'Kein Beleg verfügbar', 'لا يوجد إيصال')}
                                                      </button>
                                                    </div>
                                                  )}
                                                </div>
                                              );
                                            })}
                                          </div>
                                          {monthMissing.length > 4 && (
                                            <button
                                              type="button"
                                              aria-expanded={isMissingListExpanded}
                                              onClick={() =>
                                                setShowAllMissingReceipts((prev) => ({
                                                  ...prev,
                                                  [missingListKey]: !isMissingListExpanded,
                                                }))
                                              }
                                              className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-800 hover:bg-rose-50 min-[1025px]:hidden"
                                            >
                                              {isMissingListExpanded
                                                ? t3(lang, 'Show fewer', 'Weniger anzeigen', 'عرض أقل')
                                                : t3(
                                                    lang,
                                                    `Show ${monthMissing.length - 4} more`,
                                                    `Weitere ${monthMissing.length - 4} anzeigen`,
                                                    `عرض ${monthMissing.length - 4} إضافية`,
                                                  )}
                                            </button>
                                          )}
                                        </div>
                                      )}

                                      {/* 2-Tab Segmented Switcher: Statement | Receipts (X) */}
                                      <div className="grid grid-cols-2 rounded-xl bg-slate-200/80 p-1">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setBankMonthTabs((prev) => ({ ...prev, [month]: 'statement' }))
                                          }
                                          className={`rounded-lg py-2 text-xs font-extrabold transition ${
                                            activeTab === 'statement'
                                              ? 'bg-white text-slate-900 shadow-2xs'
                                              : 'text-slate-600 hover:text-slate-900'
                                          }`}
                                        >
                                          {t3(lang, 'Statement', 'Kontoauszug', 'كشف الحساب')}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setBankMonthTabs((prev) => ({ ...prev, [month]: 'receipts' }))
                                          }
                                          className={`rounded-lg py-2 text-xs font-extrabold transition ${
                                            activeTab === 'receipts'
                                              ? 'bg-white text-slate-900 shadow-2xs'
                                              : 'text-slate-600 hover:text-slate-900'
                                          }`}
                                        >
                                          {t3(
                                            lang,
                                            `Receipts (${monthReceipts.length})`,
                                            `Belege (${monthReceipts.length})`,
                                            `الإيصالات (${monthReceipts.length})`,
                                          )}
                                        </button>
                                      </div>

                                      {/* TAB 1: STATEMENT */}
                                      {activeTab === 'statement' && (
                                        <div className="space-y-2">
                                          {monthStatements.length > 0 ? (
                                            monthStatements.map((stmt) => {
                                              const statementRecord = monthRecords.find((record) => {
                                                const data = record.data as Record<string, JsonValue>;
                                                return (
                                                  strVal(data.document_group) === 'bank_statement' &&
                                                  strVal(data.file_name).trim().toLowerCase() === stmt.filename.trim().toLowerCase()
                                                );
                                              });
                                              const statementDocument = props.documents?.find(
                                                (document) =>
                                                  documentMonthKey(document) === month &&
                                                  document.name.trim().toLowerCase() === stmt.filename.trim().toLowerCase(),
                                              );
                                              const statementFileId =
                                                protectedFileIdFromUrl(stmt.file_url) ||
                                                strVal(statementRecord?.data.file_id) ||
                                                statementDocument?.id ||
                                                stmt.drive_file_id;
                                              return (
                                              <div
                                                key={stmt.id}
                                                className="rounded-2xl border border-slate-200 bg-white p-3.5 flex items-center justify-between gap-3"
                                              >
                                                <div className="flex items-center gap-3 min-w-0">
                                                  <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                                                    <FileSpreadsheet className="size-4" />
                                                  </div>
                                                  <div className="min-w-0">
                                                    <button
                                                      type="button"
                                                      onClick={() => void handleOpenBookkeepingFile(statementFileId, stmt.filename)}
                                                      title={t3(lang, 'Open statement', 'Kontoauszug öffnen', 'فتح كشف الحساب')}
                                                      className="inline-flex max-w-full items-center gap-2 text-left text-xs sm:text-sm font-bold text-slate-900 hover:text-indigo-700"
                                                    >
                                                      <span className="truncate">{stmt.filename}</span>
                                                      <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-50 px-2 py-1 text-[10px] font-extrabold text-indigo-700">
                                                        {t3(lang, 'Open file', 'Datei öffnen', 'فتح الملف')}
                                                        <ArrowUpRight className="size-3" aria-hidden="true" />
                                                      </span>
                                                    </button>
                                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                                      {t3(lang, 'Open', 'Anfang', 'البداية')}:{' '}
                                                      {formatMoneyLocale(Number.parseFloat(stmt.opening_balance || '0') || 0, stmt.currency || 'EUR')}{' '}
                                                      · {t3(lang, 'Close', 'Ende', 'النهاية')}:{' '}
                                                      <strong className="text-slate-800">
                                                        {formatMoneyLocale(Number.parseFloat(stmt.closing_balance || '0') || 0, stmt.currency || 'EUR')}
                                                      </strong>
                                                    </div>
                                                  </div>
                                                </div>
                                                <span
                                                  className={`shrink-0 flex size-7 items-center justify-center rounded-full text-xs font-extrabold ${
                                                    stmt.balance_status === 'verified'
                                                      ? 'bg-emerald-100 text-emerald-700'
                                                      : 'bg-amber-100 text-amber-800'
                                                  }`}
                                                  title={stmt.status}
                                                >
                                                  {stmt.balance_status === 'verified' ? '✓' : '!'}
                                                </span>
                                              </div>
                                              );
                                            })
                                          ) : (
                                            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-4 text-center text-xs text-slate-500">
                                              {t3(
                                                lang,
                                                `No bank statement uploaded for ${monthDisplayName} yet.`,
                                                `Für ${monthDisplayName} wurde noch kein Kontoauszug hochgeladen.`,
                                                `لم يتم رفع كشف حساب لشهر ${monthDisplayName} بعد.`,
                                              )}
                                            </div>
                                          )}
                                        </div>
                                      )}

                                      {/* TAB 2: RECEIPTS (X) */}
                                      {activeTab === 'receipts' && (
                                        <div className="space-y-2">
                                          {monthReceipts.length > 0 ? (
                                            monthReceipts.map((record) => {
                                              const d = record.data as Record<string, JsonValue>;
                                              const fname = strVal(d.file_name) || 'Receipt';
                                              const receiptDocument = (moneySummary?.documents || []).find(
                                                (document) =>
                                                  document.filename.trim().toLowerCase() === fname.trim().toLowerCase() &&
                                                  (/^\d{4}-\d{2}$/.test(document.month)
                                                    ? document.month
                                                    : document.date.slice(0, 7)) === month,
                                              );
                                              const clientReceiptDocument = props.documents?.find(
                                                (document) =>
                                                  documentMonthKey(document) === month &&
                                                  document.name.trim().toLowerCase() === fname.trim().toLowerCase(),
                                              );
                                              const fileId =
                                                protectedFileIdFromUrl(receiptDocument?.file_url || '') ||
                                                strVal(d.file_id) ||
                                                strVal(d.source_file_id) ||
                                                receiptDocument?.drive_file_id ||
                                                clientReceiptDocument?.id ||
                                                '';
                                              const receiptDetails = Array.from(
                                                new Map(
                                                  (moneySummary?.documents || [])
                                                    .filter(
                                                      (document) =>
                                                        document.drive_file_id === fileId &&
                                                        (/^\d{4}-\d{2}$/.test(document.month)
                                                          ? document.month
                                                          : document.date.slice(0, 7)) === month,
                                                    )
                                                    .map((document) => [document.drive_file_id || document.id, document] as const),
                                                ).values(),
                                              );
                                              const isPayslip = Boolean(d.payslip_from_fintax) || /lohnabrechnung|payslip/i.test(fname);
                                              const isConfirmed = Boolean(d.confirmed_by_fintax);
                                              const isFlagged = monthActionItems.some((a) =>
                                                fname.toLowerCase().includes(a.clean_counterparty.toLowerCase()),
                                              );
                                              return (
                                                <div
                                                  key={record.id}
                                                  className={`rounded-2xl border p-3 ${
                                                    isFlagged
                                                      ? 'border-amber-300 bg-amber-50/70'
                                                      : isConfirmed
                                                        ? 'border-slate-200 bg-slate-100/70'
                                                        : 'border-slate-200 bg-white'
                                                  }`}
                                                >
                                                  <div className="flex items-center justify-between gap-3">
                                                  <div className="flex items-center gap-3 min-w-0">
                                                    <div
                                                      className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${
                                                        isFlagged
                                                          ? 'bg-amber-100 text-amber-800'
                                                          : isConfirmed
                                                            ? 'bg-slate-200 text-slate-600'
                                                            : 'bg-sky-50 text-sky-700'
                                                      }`}
                                                    >
                                                      <Receipt className="size-4" />
                                                      </div>
                                                    <div className="min-w-0">
                                                      <button
                                                        type="button"
                                                        onClick={() => void handleOpenBookkeepingFile(fileId, fname)}
                                                        title={t3(lang, 'Open receipt', 'Beleg öffnen', 'فتح الإيصال')}
                                                        className="block max-w-full truncate text-left text-xs sm:text-sm font-bold text-slate-900 hover:text-indigo-700 hover:underline disabled:cursor-not-allowed"
                                                      >
                                                        {fname}
                                                      </button>
                                                      <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                                                        <span>{monthDisplayName}</span>
                                                        {isPayslip && (
                                                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                                                            {t3(lang, 'payslip from FinTax', 'Lohnabrechnung von FinTax', 'قسيمة راتب من FinTax')}
                                                          </span>
                                                        )}
                                                        {isConfirmed && (
                                                          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                                                            {t3(lang, 'confirmed by FinTax', 'von FinTax bestätigt', 'مؤكد من FinTax')}
                                                          </span>
                                                        )}
                                                      </div>
                                                    </div>
                                                    </div>
                                                  <span
                                                    className={`shrink-0 flex size-7 items-center justify-center rounded-full text-xs font-extrabold ${
                                                      isFlagged
                                                        ? 'bg-amber-200 text-amber-900'
                                                        : isConfirmed
                                                          ? 'bg-slate-200 text-slate-600'
                                                          : 'bg-emerald-100 text-emerald-700'
                                                    }`}
                                                  >
                                                    {isFlagged ? '!' : '✓'}
                                                  </span>
                                                  </div>
                                                  {receiptDetails.length > 0 ? (
                                                  <div className="mt-3 space-y-1.5 border-t border-slate-200 pt-3">
                                                    {receiptDetails.map((document) => (
                                                      <div
                                                        key={document.id}
                                                        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                                                          document.is_linked
                                                            ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900'
                                                            : 'border-rose-200 bg-rose-50/80 text-rose-900'
                                                        }`}
                                                      >
                                                        <div className="min-w-0">
                                                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                                            <span className="font-mono">{document.date || monthDisplayName}</span>
                                                            <span className="font-semibold">{document.document_type || 'Receipt'}</span>
                                                            <span>{document.vendor || '—'}</span>
                                                            <span className="font-bold">
                                                              -{formatMoneyLocale(document.amount, document.currency)}
                                                            </span>
                                                          </div>
                                                          <div className="mt-0.5 truncate text-[10px] opacity-80">{document.filename}</div>
                                                        </div>
                                                        <span className="shrink-0 font-semibold">
                                                          {document.is_linked ? '✓ ' : '! '}
                                                          {document.receipt_status || (document.is_linked ? 'Matched' : 'Needs review')}
                                                        </span>
                                                      </div>
                                                    ))}
                                                  </div>
                                                  ) : moneySummary?.documents ? (
                                                  <p className="mt-3 border-t border-slate-200 pt-3 text-[11px] text-slate-500">
                                                    {t3(
                                                      lang,
                                                      'Receipt details are still processing.',
                                                      'Belegdetails werden noch verarbeitet.',
                                                      'تفاصيل الإيصال ما زالت قيد المعالجة.',
                                                    )}
                                                  </p>
                                                  ) : null}
                                                </div>
                                              );
                                            })
                                          ) : (
                                            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-4 text-center text-xs text-slate-500">
                                              {t3(
                                                lang,
                                                `No receipts uploaded for ${monthDisplayName} yet.`,
                                                `Für ${monthDisplayName} wurden noch keine Belege hochgeladen.`,
                                                `لم يتم رفع إيصالات لشهر ${monthDisplayName} بعد.`,
                                              )}
                                            </div>
                                          )}
                                        </div>
                                      )}

                                      {/* Single Month Upload Button */}
                                      {!isClosedMonth && (
                                        <button
                                          type="button"
                                          onClick={openMonthUploadModal}
                                          className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 py-2.5 text-xs font-extrabold text-white shadow-2xs transition flex items-center justify-center gap-1.5"
                                        >
                                          <Upload className="size-3.5" />
                                          <span>
                                            {t3(
                                              lang,
                                              `Upload for ${monthDisplayName}`,
                                              `Für ${monthDisplayName} hochladen`,
                                              `رفع مستندات ${monthDisplayName}`,
                                            )}
                                          </span>
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {/* Footer Hint */}
                          <p className="text-xs text-slate-400 flex items-center gap-1.5 pt-1">
                            <Lock className="size-3.5 shrink-0" />
                            <span>
                              {t3(
                                lang,
                                'Change or delete an account? FinTax does that – just let us know.',
                                'Konto ändern oder löschen? FinTax übernimmt das – geben Sie uns einfach Bescheid.',
                                'لتغيير أو حذف حساب، تتولى FinTax ذلك – فقط أخبرنا.',
                              )}
                            </span>
                          </p>
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900">
                        {t3(lang, 'Statements and receipts', 'Kontoauszüge und Belege', 'كشوف الحساب والإيصالات')}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {t3(
                          lang,
                          'Select an account to open it and upload statements or receipts.',
                          'Wählen Sie ein Konto aus, um Kontoauszüge und Belege hochzuladen.',
                          'اختر حساباً لفتحه ورفع كشوف الحساب أو الإيصالات.',
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIbanInput('');
                        setLabelInput('');
                        setIbanError(null);
                        setAddOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 text-xs font-bold text-white"
                    >
                      <Plus className="size-4" />
                      <span>{t3(lang, 'Add bank', 'Bank hinzufügen', 'إضافة بنك')}</span>
                    </button>
                  </div>

                  {bankAccounts.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center space-y-2">
                      <p className="text-sm font-bold text-slate-700">
                        {bankUploadedFiles.length > 0
                          ? t3(lang, 'Bank files are uploaded, but no bank account is linked', 'Bankdateien sind hochgeladen, aber kein Bankkonto ist verknüpft', 'تم رفع ملفات بنكية، لكن لا يوجد حساب بنكي مرتبط')
                          : t3(
                              lang,
                              'No business bank accounts added yet',
                              'Noch keine Geschäftskonten hinterlegt',
                              'لم تتم إضافة حسابات بنكية بعد',
                            )}
                      </p>
                      <p className="text-xs text-slate-500">
                        {bankUploadedFiles.length > 0
                          ? t3(lang, 'Add your IBAN to manage and reconcile statements. Your uploaded files are listed here.', 'Fügen Sie Ihre IBAN hinzu, um Kontoauszüge zu verwalten und abzugleichen. Ihre hochgeladenen Dateien stehen hier.', 'أضف رقم IBAN لإدارة الكشوف ومطابقتها. الملفات المرفوعة مدرجة هنا.')
                          : t3(
                              lang,
                              'Add your IBAN or scan your debit card to upload statements and receipts.',
                              'Fügen Sie Ihre IBAN hinzu oder fotografieren Sie Ihre Bankkarte.',
                              'أضف رقم IBAN أو صوّر بطاقتك البنكية لبدء الرفع.',
                            )}
                      </p>
                      {bankUploadedFiles.length > 0 && (
                        <ul className="mx-auto mt-3 max-w-lg divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white text-left">
                          {bankUploadedFiles.map((file) => (
                            <li key={file.id || file.name} className="flex items-center justify-between gap-3 px-3 py-2.5">
                              <span className="min-w-0 truncate text-xs font-semibold text-slate-700">{file.name}</span>
                              {file.id && (
                                <button
                                  type="button"
                                  onClick={() => void handleOpenBookkeepingFile(file.id, file.name)}
                                  className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-50"
                                >
                                  {t3(lang, 'Open', 'Öffnen', 'فتح')}
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden">
                      {bankAccounts.map((acc) => {
                        const st = accountStats[acc.id] || {
                          hasStatement: false,
                          receipts: 0,
                          latestStmt: null,
                          periodStmt: null,
                          periodStmts: [],
                        };
                        const rowStmt = st.periodStmt || st.latestStmt;
                        const rowStmts = st.periodStmts.length
                          ? st.periodStmts
                          : rowStmt
                            ? [rowStmt]
                            : [];
                        const rowTotalIn = rowStmts.reduce(
                          (sum, stmt) => sum + (Number.parseFloat(stmt.total_in || '0') || 0),
                          0,
                        );
                        const rowTotalOut = rowStmts.reduce(
                          (sum, stmt) => sum + (Number.parseFloat(stmt.total_out || '0') || 0),
                          0,
                        );
                        return (
                          <div
                            key={acc.id}
                            onClick={() => setSelectedBankAccountId(acc.id)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedBankAccountId(acc.id);
                              }
                            }}
                            className="p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 bg-white hover:bg-slate-50/80 transition cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                                <Building2 className="size-5" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-slate-900 truncate">
                                  {acc.label
                                    ? `${acc.label} · ${acc.bankName} (···· ${acc.last4})`
                                    : `${acc.bankName} ···· ${acc.last4}`}
                                </div>
                                <div className="flex flex-wrap items-center gap-2 mt-1">
                                  {st.hasStatement ? (
                                    <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                                      {t3(lang, 'Statement ✓', 'Kontoauszug ✓', 'الكشف ✓')}
                                    </span>
                                  ) : (
                                    <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                                      {t3(lang, 'Statement missing', 'Kontoauszug fehlt', 'الكشف مفقود')}
                                    </span>
                                  )}
                                  {rowStmt && (
                                    <span className="rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-extrabold text-indigo-900 tabular-nums">
                                      {t3(lang, 'Balance', 'Stand', 'الرصيد')}:{' '}
                                      {formatMoneyLocale(Number.parseFloat(rowStmt.closing_balance || '0') || 0, rowStmt.currency || 'EUR')}
                                    </span>
                                  )}
                                  {rowStmt && (
                                    <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                                      (+{formatMoneyLocale(rowTotalIn, rowStmt.currency || 'EUR')} / −
                                      {formatMoneyLocale(rowTotalOut, rowStmt.currency || 'EUR')})
                                    </span>
                                  )}
                                  <span className="text-xs text-slate-500">
                                    {t3(lang, 'Receipts:', 'Belege:', 'الإيصالات:')} {st.receipts}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setTargetAccountId(acc.id);
                                  setScanPages([]);
                                  setScanFiles([]);
                                  setPendingDocs([]);
                                  setUploadError(null);
                                  setUploadStep('source');
                                }}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3 py-2 text-xs font-bold text-white shadow-2xs"
                              >
                                <Upload className="size-3.5" />
                                <span>{t3(lang, 'Upload', 'Hochladen', 'رفع')}</span>
                              </button>
                              <span className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700">
                                <span>{t3(lang, 'Open', 'Öffnen', 'فتح')}</span>
                                <ChevronRight className="size-3.5" />
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <p className="text-xs text-slate-400 flex items-center gap-1.5">
                    <Lock className="size-3.5 shrink-0" />
                    <span>
                      {t3(
                        lang,
                        'Need to edit or delete an account or statement? Contact FinTax — our office team handles changes safely.',
                        'Konto oder Kontoauszug ändern/löschen? Bitte geben Sie FinTax kurz Bescheid.',
                        'لتعديل أو حذف حساب أو كشف حساب، يرجى التواصل مع FinTax.',
                      )}
                    </span>
                  </p>
                </div>
                )}

                {/* Note & Send Month */}
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
                  <label className="block text-xs font-bold text-slate-700">
                    {t3(lang, 'Note for FinTax (optional)', 'Hinweis für FinTax (optional)', 'ملاحظة إلى FinTax')}
                  </label>
                  <textarea
                    rows={2}
                    value={bankNote}
                    onChange={(e) => setBankNote(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={handleSendBankMonth}
                    disabled={createRecord.isPending}
                    className="w-full rounded-2xl bg-emerald-600 hover:bg-emerald-700 py-3.5 text-sm font-extrabold text-white transition"
                  >
                    {t3(lang, 'Send to tax office', 'An Kanzlei senden', 'إرسال إلى مكتب الضرائب')}
                  </button>
                </div>
              </div>
            )}

            {/* ==================== ROUTE: #kasse (UNCHANGED) ==================== */}
            {route === 'kasse' && (
              <div className="space-y-4">
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-sm font-extrabold text-slate-900">
                      {t3(lang, 'How do you keep your cash records?', 'Wie führen Sie Ihre Kasse?', 'كيف تحتفظ بسجلاتك النقدية؟')}
                    </label>
                    <button
                      type="button"
                      onClick={() => setStatementUpload({ type: 'cash' })}
                      className="min-h-11 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                    >
                      {t3(lang, 'Upload cash statement', 'Kassenbericht hochladen', 'رفع كشف النقد')}
                    </button>
                  </div>
                  <div className="grid grid-cols-3 rounded-2xl bg-slate-100 p-1">
                    {(
                      [
                        ['app', t3(lang, 'In the app', 'In der App', 'في التطبيق')],
                        ['paper', t3(lang, 'On paper', 'Auf Papier', 'على الورق')],
                        ['register', t3(lang, 'Cash register', 'Registrierkasse', 'جهاز الكاشير')],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={async () => {
                          const previousMode = cashMode;
                          setCashMode(id);
                          setCashModeHydrated(true);
                          try {
                            await createRecord.mutateAsync({
                              record_type: 'cash_settings',
                              status: 'submitted',
                              data: { cash_mode: id },
                            });
                            setUploadError(null);
                          } catch (error) {
                            setCashMode(previousMode);
                            setUploadError(
                              error instanceof Error ? error.message : 'Failed to save cash mode.',
                            );
                          }
                        }}
                        className={`min-h-11 rounded-xl px-1 py-2 text-[10px] font-bold transition sm:px-2 sm:text-xs ${
                          cashMode === id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-slate-500">
                    {t3(
                      lang,
                      'Set once, change any time. Only the relevant block is shown.',
                      'Einmal festlegen, jederzeit änderbar.',
                      'حددها مرة واحدة وغيّرها في أي وقت.',
                    )}
                  </p>
                </div>

                {(() => {
                  const savedModeRec = records.find((r) => r.record_type === 'cash_settings');
                  const savedModeVal = savedModeRec ? strVal((savedModeRec.data as Record<string, JsonValue>).cash_mode) : '';
                  if (!cashModeHydrated && (savedModeVal === 'app' || savedModeVal === 'paper' || savedModeVal === 'register')) {
                    queueMicrotask(() => {
                      setCashMode(savedModeVal);
                      setCashModeHydrated(true);
                    });
                  }
                  return null;
                })()}

                <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-slate-900">
                      {t3(lang, 'Shared cash overview', 'Gemeinsame Kassenübersicht', 'نظرة عامة موحدة على النقد')}
                    </h3>
                    <span className="text-xs font-semibold text-slate-500">{monthYearLabel}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 border border-slate-200/80 p-2.5 sm:gap-3 sm:p-3">
                    <div className="min-w-0 rounded-xl border border-emerald-100 bg-white px-2 py-2 sm:px-3">
                      <div className="text-[9px] font-bold uppercase tracking-wide text-slate-500 sm:text-[10px] sm:tracking-wider">
                        {t3(lang, 'Cash In', 'Einnahmen', 'الوارد')}
                      </div>
                      <div className="mt-1 whitespace-nowrap text-xs font-extrabold text-emerald-700 tabular-nums sm:text-base">
                        +€{cashMetrics.totalIn.toFixed(2)}
                      </div>
                    </div>
                    <div className="min-w-0 rounded-xl border border-rose-100 bg-white px-2 py-2 sm:px-3">
                      <div className="text-[9px] font-bold uppercase tracking-wide text-slate-500 sm:text-[10px] sm:tracking-wider">
                        {t3(lang, 'Cash Out', 'Ausgaben', 'المصروف')}
                      </div>
                      <div className="mt-1 whitespace-nowrap text-xs font-extrabold text-rose-700 tabular-nums sm:text-base">
                        −€{cashMetrics.totalOut.toFixed(2)}
                      </div>
                    </div>
                    <div className="min-w-0 rounded-xl border border-blue-100 bg-white px-2 py-2 sm:px-3">
                      <div className="text-[9px] font-bold uppercase tracking-wide text-slate-500 sm:text-[10px] sm:tracking-wider">
                        {t3(lang, 'Balance', 'Bestand', 'الرصيد')}
                      </div>
                      <div className="mt-1 whitespace-nowrap text-xs font-extrabold text-slate-900 tabular-nums sm:text-base">
                        €{cashMetrics.balance.toFixed(2)}
                      </div>
                    </div>
                  </div>
                  <p className="m-0 text-[11px] leading-relaxed text-slate-500">
                    {t3(
                      lang,
                      'Totals use saved cash entries and statement balances. Clear receipt OCR is added as Cash Out; paper pages and register reports stay in the shared file list and do not change totals automatically.',
                      'Summen basieren auf gespeicherten Kassenbuchungen und Kassenberichten. Klar erkannte Belege werden automatisch als Ausgabe gebucht; Papierseiten und Kassenberichte bleiben in der gemeinsamen Dateiliste und ändern die Summen nicht automatisch.',
                      'تعتمد الإجماليات على قيود النقد المحفوظة وأرصدة الكشوف. تُضاف الإيصالات التي يتعرف عليها OCR بوضوح كمصروفات؛ أما الصفحات الورقية وتقارير الكاشير فتبقى في قائمة الملفات المشتركة ولا تغيّر الإجماليات تلقائيًا.',
                    )}
                  </p>
                </div>

                {cashMode === 'app' && (() => {
                  const isCashMonthSent = cashPeriodRecords.some(
                    (r) => strVal((r.data as Record<string, JsonValue>).document_group) === 'cash_month_submitted',
                  );
                  return (
                  <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
                    {isCashMonthSent && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
                        {t3(
                          lang,
                          `${monthLabel} sent & numbered — draft entries are locked.`,
                          `${monthLabel} gesendet & nummeriert — Entwürfe gesperrt.`,
                          `تم إرسال ${monthLabel} وترقيمه — المسودات مقفلة.`,
                        )}
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setCashAppType('income')}
                        className={`rounded-xl py-2.5 px-3 text-xs font-extrabold border transition cursor-pointer ${
                          cashAppType === 'income'
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-900 shadow-2xs'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        + {t3(lang, 'Cash Received (Income)', 'Bargeld erhalten (+)', 'نقد مستلم (+)')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCashAppType('expense')}
                        className={`rounded-xl py-2.5 px-3 text-xs font-extrabold border transition cursor-pointer ${
                          cashAppType === 'expense'
                            ? 'border-rose-500 bg-rose-50 text-rose-900 shadow-2xs'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        − {t3(lang, 'Cash Paid Out (Expense)', 'Bar bezahlt (−)', 'نقد مدفوع (−)')}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {t3(lang, 'What was this for?', 'Wofür war das?', 'ما سبب العملية؟')}
                        </label>
                        <input
                          type="text"
                          maxLength={120}
                          value={cashAppDescription}
                          onChange={(e) => setCashAppDescription(e.target.value)}
                          placeholder={t3(lang, 'e.g. Daily shop sales, coffee, taxi', 'z. B. Tagesumsatz, Kaffee, Taxi', 'مثال: مبيعات يومية، قهوة، تاكسي')}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {t3(lang, 'Date', 'Datum', 'التاريخ')}
                        </label>
                        <input
                          type="date"
                          value={cashAppDate}
                          onChange={(e) => setCashAppDate(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {t3(lang, 'Amount (€)', 'Betrag (€)', 'المبلغ (€)')}
                        </label>
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          placeholder="0.00"
                          value={cashAppAmount}
                          onChange={(e) => setCashAppAmount(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-mono font-bold"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={isCashMonthSent || Number(cashAppAmount) <= 0 || !cashAppDescription.trim() || createRecord.isPending}
                        onClick={async () => {
                          if (isCashMonthSent || Number(cashAppAmount) <= 0 || !cashAppDescription.trim()) return;
                          const nextKNum = `K-${String(
                            cashPeriodRecords.filter((r) => strVal((r.data as Record<string, JsonValue>).document_group) === 'cash_entry').length + 1,
                          ).padStart(3, '0')}`;
                          const saved = await handleRecordCashItem('cash_entry', {
                            k_number: nextKNum,
                            direction: cashAppType,
                            amount: Number(cashAppAmount),
                            description: cashAppDescription.trim(),
                            date: cashAppDate,
                          });
                          if (saved) {
                            setCashAppAmount('');
                            setCashAppDescription('');
                          }
                        }}
                        className={`sm:col-span-2 rounded-xl py-3 text-xs font-extrabold text-white transition disabled:opacity-40 ${
                          cashAppType === 'income'
                            ? 'bg-emerald-600 hover:bg-emerald-700'
                            : 'bg-rose-600 hover:bg-rose-700'
                        }`}
                      >
                        {cashAppType === 'income'
                          ? t3(lang, '+ Save Cash Income', '+ Bareinnahme speichern', '+ حفظ دخل نقدي')
                          : t3(lang, '− Save Cash Expense', '− Barausgabe speichern', '− حفظ مصروف نقدي')}
                      </button>
                    </div>
                  </div>
                  );
                })()}

                {cashMode === 'paper' && (
                  <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900">
                        {t3(lang, 'Paper cash book pages', 'Papier-Kassenbuch Seiten', 'صفحات سجل النقد الورقي')}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {t3(
                          lang,
                          'Take a photo or upload a PDF scan of your handwritten cash book pages.',
                          'Fotografieren Sie Ihre Kassenbuch-Seiten oder laden Sie einen PDF-Scan hoch.',
                          'التقط صورة أو ارفع ملف PDF لصفحات دفتر النقد الورقي.',
                        )}
                      </p>
                    </div>
                    <label className="min-h-12 cursor-pointer flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 py-3 text-xs font-extrabold text-white transition">
                      <Camera className="size-4" />
                      <span>
                        {uploadingFiles
                          ? t3(lang, 'Uploading page...', 'Seite wird hochgeladen...', 'جارٍ رفع الصفحة...')
                          : t3(lang, 'Upload photo or PDF page', 'Foto oder PDF-Seite hochladen', 'رفع صورة أو صفحة PDF')}
                      </span>
                      <input
                        type="file"
                        accept="application/pdf,image/*"
                        className="hidden"
                        disabled={uploadingFiles}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) {
                            void handleCashDocumentUpload('cash_book_page', f);
                          }
                        }}
                      />
                    </label>
                    <p className="text-xs text-slate-500">
                      {cashMetrics.paperPages} {t3(lang, 'pages uploaded', 'Seiten hochgeladen', 'صفحات مرفوعة')}
                    </p>
                  </div>
                )}

                {cashMode === 'register' && (
                  <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900">
                        {t3(lang, 'Z reports and cash reports', 'Z-Bons und Kassenberichte', 'تقارير Z وتقارير النقد')}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {t3(
                          lang,
                          'Daily closings from your cash register, as photo or PDF export',
                          'Tagesabschlüsse Ihrer Registrierkasse, als Foto oder PDF-Export',
                          'الإغلاقات اليومية كصورة أو ملف PDF',
                        )}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="min-h-12 cursor-pointer flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 py-3 text-xs font-extrabold text-white transition">
                        <Camera className="size-4" />
                        <span>
                          {uploadingFiles
                            ? t3(lang, 'Uploading...', 'Lädt...', 'جارٍ الرفع...')
                            : t3(lang, 'Photo', 'Foto', 'صورة')}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={uploadingFiles}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) {
                              void handleCashDocumentUpload('z_report', f);
                            }
                          }}
                        />
                      </label>
                      <label className="min-h-12 cursor-pointer flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 py-3 text-xs font-extrabold text-slate-800 transition">
                        <FileSpreadsheet className="size-4 text-emerald-700" />
                        <span>
                          {uploadingFiles
                            ? t3(lang, 'Uploading...', 'Lädt...', 'جارٍ الرفع...')
                            : t3(lang, 'PDF / export', 'PDF / Export', 'PDF / تصدير')}
                        </span>
                        <input
                          type="file"
                          accept=".pdf,.csv,.xml"
                          className="hidden"
                          disabled={uploadingFiles}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) {
                              void handleCashDocumentUpload('z_report', f);
                            }
                          }}
                        />
                      </label>
                    </div>
                    <p className="text-xs text-slate-500">
                      {cashMetrics.zReports} {t3(lang, 'Z reports uploaded', 'Z-Bons hochgeladen', 'تقارير Z مرفوعة')}
                    </p>
                  </div>
                )}

                <label className="min-h-14 cursor-pointer rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 p-4 flex items-center justify-between gap-3 shadow-2xs">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                      <Receipt className="size-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900">
                        {t3(lang, 'Cash receipts & bills', 'Barbelege & Rechnungen', 'الإيصالات والفواتير النقدية')}
                      </div>
                      <div className="text-xs text-slate-500">
                        {t3(lang, 'Tap to upload PDF or photo of cash payments', 'PDF oder Foto von Barzahlungen hochladen', 'اضغط لرفع PDF أو صورة المدفوعات النقدية')}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="rounded-full bg-slate-900 px-2.5 py-1 text-xs font-extrabold text-white">
                      {cashMetrics.cashReceipts}
                    </span>
                    <span className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800">
                      {uploadingFiles
                        ? t3(lang, 'Processing...', 'Wird verarbeitet...', 'جارٍ المعالجة...')
                        : t3(lang, 'Upload', 'Hochladen', 'رفع')}
                    </span>
                  </div>
                  <input
                    type="file"
                    accept="application/pdf,image/*"
                    className="hidden"
                    disabled={uploadingFiles}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) {
                        void handleCashDocumentUpload('cash_receipt', f);
                      }
                    }}
                  />
                </label>

                {(cashMode === 'app' || cashMode === 'paper') && (
                  <label className="cursor-pointer rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 p-4 flex items-center justify-between gap-3 shadow-2xs">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                        <FileSpreadsheet className="size-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900">
                          {t3(lang, 'Z report (optional)', 'Z-Bon / Tagesabschluss (optional)', 'تقرير Z (اختياري)')}
                        </div>
                        <div className="text-xs text-slate-500">
                          {t3(lang, 'Upload cash register Z report photo or PDF', 'Z-Bon Foto oder PDF hochladen', 'رفع صورة أو PDF لتقرير Z')}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-extrabold text-slate-800">
                        {cashMetrics.zReports}
                      </span>
                      <span className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800">
                        {uploadingFiles ? t3(lang, 'Uploading...', 'Lädt...', 'جارٍ الرفع...') : t3(lang, 'Upload', 'Hochladen', 'رفع')}
                      </span>
                    </div>
                    <input
                      type="file"
                      accept="application/pdf,image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) {
                          void handleCashDocumentUpload('z_report', f);
                        }
                      }}
                    />
                  </label>
                )}

                {(() => {
                  const seenCashFileIds = new Set(
                    cashPeriodRecords
                      .map((rec) => {
                        const data = rec.data as Record<string, JsonValue>;
                        return strVal(data.file_id || data.source_file_id).trim();
                      })
                      .filter(Boolean),
                  );
                  const seenCashFileNames = new Set(
                    cashPeriodRecords
                      .map((rec) => {
                        const data = rec.data as Record<string, JsonValue>;
                        return strVal(data.file_name || data.source_file_name).trim().toLowerCase();
                      })
                      .filter(Boolean),
                  );
                  const extraCashDocs = cashDocs.filter((doc) => {
                    if (doc.id && seenCashFileIds.has(String(doc.id).trim())) return false;
                    if (doc.name && seenCashFileNames.has(doc.name.trim().toLowerCase())) return false;
                    return true;
                  });
                  const importedStatementFileIds = new Set(
                    cashPeriodRecords
                      .filter((rec) => {
                        const data = rec.data as Record<string, JsonValue>;
                        return (
                          strVal(data.document_group) === 'cash_statement' &&
                          strVal(data.import_status) === 'complete'
                        );
                      })
                      .map((rec) => strVal((rec.data as Record<string, JsonValue>).source_file_id))
                      .filter(Boolean),
                  );
                  const visibleCashPeriodRecords = cashPeriodRecords.filter((rec) => {
                    const data = rec.data as Record<string, JsonValue>;
                    const group = strVal(data.document_group);
                    const sourceFileId = strVal(data.source_file_id);
                    const fileId = strVal(data.file_id);
                    if (
                      group === 'cash_statement' &&
                      strVal(data.import_status) === 'needs_review' &&
                      importedStatementFileIds.has(sourceFileId)
                    ) {
                      return false;
                    }
                    if (
                      group === 'cash_entry' &&
                      strVal(data.source_type) === 'receipt_ocr' &&
                      importedStatementFileIds.has(sourceFileId)
                    ) {
                      return false;
                    }
                    return !(group === 'cash_receipt' && importedStatementFileIds.has(fileId));
                  });
                  const appEntries = visibleCashPeriodRecords.filter((rec) => strVal((rec.data as Record<string, JsonValue>).document_group) === 'cash_entry');
                  const cashStatements = visibleCashPeriodRecords.filter((rec) => strVal((rec.data as Record<string, JsonValue>).document_group) === 'cash_statement');
                  const paperPages = visibleCashPeriodRecords.filter((rec) => {
                    const g = strVal((rec.data as Record<string, JsonValue>).document_group);
                    return g === 'cash_book_page';
                  });
                  const zReports = visibleCashPeriodRecords.filter((rec) => strVal((rec.data as Record<string, JsonValue>).document_group) === 'z_report');
                  const cashReceipts = visibleCashPeriodRecords.filter((rec) => strVal((rec.data as Record<string, JsonValue>).document_group) === 'cash_receipt');

                  const renderRecordRow = (rec: (typeof cashPeriodRecords)[number]) => {
                    const d = rec.data as Record<string, JsonValue>;
                    const g = strVal(d.document_group);
                    const isEntry = g === 'cash_entry';
                    const isExpense = isEntry && strVal(d.direction) === 'expense';
                    const isOcrEntry = isEntry && strVal(d.source_type) === 'receipt_ocr';
                    const amtVal = Number(strVal(d.amount) || 0).toFixed(2);
                    const closingBalance = Number(strVal(d.closing_balance));
                    const title = isEntry
                      ? strVal(d.description) || 'Cash entry'
                      : strVal(d.file_name) || g.replace(/_/g, ' ');
                    const label =
                      g === 'cash_statement'
                        ? t3(lang, 'Cash Statement', 'Kassenbericht', 'كشف نقدي')
                        : g === 'z_report'
                          ? 'Z-Report'
                          : g === 'cash_book_page'
                            ? t3(lang, 'Paper Cash Book', 'Kassenbuch-Seite', 'صفحة دفتر نقدي')
                            : isEntry
                            ? isOcrEntry
                              ? t3(lang, 'Receipt OCR', 'Beleg-OCR', 'OCR الإيصال')
                              : strVal(d.date) || monthYearLabel
                              : t3(lang, 'Cash Receipt', 'Barbeleg', 'إيصال نقدي');
                    return (
                      <div key={rec.id} className="p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`flex size-9 shrink-0 items-center justify-center rounded-xl font-extrabold text-sm ${
                            isEntry
                              ? isExpense
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-700'
                          }`}>
                            {isEntry ? (isExpense ? '−' : '+') : <Banknote className="size-4" />}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">{title}</div>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                                {label}
                              </span>
                              <span className="text-[11px] text-emerald-700 font-semibold">
                                {t3(lang, 'Synced ✓', 'Gespeichert ✓', 'محفوظ ✓')}
                              </span>
                              {g === 'cash_statement' && strVal(d.import_status) === 'complete' && (
                                <span className="text-[10px] text-slate-500">
                                  {t3(
                                    lang,
                                    `In €${Number(strVal(d.total_in)).toFixed(2)} · Out €${Number(strVal(d.total_out)).toFixed(2)}`,
                                    `Ein €${Number(strVal(d.total_in)).toFixed(2)} · Aus €${Number(strVal(d.total_out)).toFixed(2)}`,
                                    `وارد €${Number(strVal(d.total_in)).toFixed(2)} · صادر €${Number(strVal(d.total_out)).toFixed(2)}`,
                                  )}
                                </span>
                              )}
                              {g === 'cash_statement' && strVal(d.import_status) === 'needs_review' && (
                                <span className="text-[10px] font-semibold text-amber-700">
                                  {t3(lang, 'Needs review · totals unchanged', 'Prüfung nötig · Summen unverändert', 'بحاجة للمراجعة · الإجماليات دون تغيير')}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        {isEntry ? (
                          <span className={`shrink-0 font-mono text-xs sm:text-sm font-extrabold tabular-nums ${isExpense ? 'text-rose-700' : 'text-emerald-700'}`}>
                            {isExpense ? `−€${amtVal}` : `+€${amtVal}`}
                          </span>
                        ) : (
                          g === 'cash_statement' &&
                          strVal(d.import_status) === 'complete' &&
                          Number.isFinite(closingBalance) ? (
                            <span className="shrink-0 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                              €{closingBalance.toFixed(2)}
                            </span>
                          ) : (
                            <span className="shrink-0 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                              {t3(lang, 'File ✓', 'Datei ✓', 'ملف ✓')}
                            </span>
                          )
                        )}
                      </div>
                    );
                  };

                  return (
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-slate-900">
                      {t3(lang, `Cash files & entries (${monthYearLabel})`, `Kassenbelege & Buchungen (${monthYearLabel})`, `ملفات وسجلات النقد (${monthYearLabel})`)}
                    </h3>
                    <span className="text-xs font-bold text-slate-500">
                      {visibleCashPeriodRecords.length + extraCashDocs.length}
                    </span>
                  </div>

                  {visibleCashPeriodRecords.length === 0 && extraCashDocs.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">
                      {t3(
                        lang,
                        'No cash statements, receipts, or entries uploaded for this month yet.',
                        'Für diesen Monat wurden noch keine Kassenbelege oder Buchungen hochgeladen.',
                        'لم يتم رفع كشوف أو إيصالات نقدية لهذا الشهر بعد.',
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {appEntries.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between px-1">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                              {t3(lang, 'Cash transactions', 'Kassenbuchungen', 'حركات النقد')}
                            </span>
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">{appEntries.length}</span>
                          </div>
                          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white overflow-hidden">
                            {appEntries.map(renderRecordRow)}
                          </div>
                        </div>
                      )}

                      {cashStatements.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between px-1">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                              {t3(lang, 'Cash statements', 'Kassenberichte', 'كشوف النقد')}
                            </span>
                            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">{cashStatements.length}</span>
                          </div>
                          <div className="divide-y divide-slate-100 rounded-2xl border border-blue-100 bg-white overflow-hidden">
                            {cashStatements.map(renderRecordRow)}
                          </div>
                        </div>
                      )}

                      {paperPages.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between px-1">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                              {t3(lang, 'On paper · Cash book pages', 'Auf Papier · Kassenbuch-Seiten', 'ورقي · صفحات دفتر الصندوق')}
                            </span>
                            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">{paperPages.length}</span>
                          </div>
                          <div className="divide-y divide-slate-100 rounded-2xl border border-indigo-100 bg-white overflow-hidden">
                            {paperPages.map(renderRecordRow)}
                          </div>
                        </div>
                      )}

                      {zReports.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between px-1">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                              {t3(lang, 'Cash register · Z reports', 'Kasse · Z-Berichte', 'جهاز الكاشير · تقارير Z')}
                            </span>
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">{zReports.length}</span>
                          </div>
                          <div className="divide-y divide-slate-100 rounded-2xl border border-amber-100 bg-white overflow-hidden">
                            {zReports.map(renderRecordRow)}
                          </div>
                        </div>
                      )}

                      {(cashReceipts.length > 0 || extraCashDocs.length > 0) && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between px-1">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                              {t3(lang, 'Cash receipts & bills', 'Barbelege & Quittungen', 'إيصالات وفواتير نقدية')}
                            </span>
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                              {cashReceipts.length + extraCashDocs.length}
                            </span>
                          </div>
                          <div className="divide-y divide-slate-100 rounded-2xl border border-emerald-100 bg-white overflow-hidden">
                            {cashReceipts.map(renderRecordRow)}
                            {extraCashDocs.map((doc) => (
                              <div key={doc.id} className="p-3.5 flex items-center justify-between gap-3 bg-white">
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                                    <FileText className="size-4" />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">{doc.name}</div>
                                    <div className="text-[11px] text-slate-500">{doc.documentType || monthYearLabel}</div>
                                  </div>
                                </div>
                                <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                                  {doc.status || 'Synced'}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
                  );
                })()}

                <button
                  type="button"
                  onClick={() =>
                    void handleRecordCashItem('cash_month_submitted', {
                      month_submitted: true,
                      drive_path: `FiBu/Kasse/${periodKey}/`,
                    })
                  }
                  className="w-full rounded-2xl bg-emerald-600 hover:bg-emerald-700 py-3.5 text-sm font-extrabold text-white shadow-sm"
                >
                  {t3(
                    lang,
                    `Send ${monthLabel} to tax office`,
                    `${monthLabel} an Kanzlei senden`,
                    `إرسال ${monthLabel} إلى مكتب الضرائب`,
                  )}
                </button>
              </div>
            )}
          </div>

          {/* RIGHT 5 COLUMNS: LIVE ARCHIVE */}
          <aside
            className={`${
              showArchiveMobile ? 'block' : 'hidden'
            } lg:block lg:col-span-5 sticky top-6`}
          >
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs">
              <AreaDocumentPage
                {...props}
                subFilter={route === 'bank' ? 'bank' : route === 'kasse' ? 'cash' : undefined}
                onSelectActionDocument={(doc) => {
                  const isCash = `${doc.category || ''} ${doc.name || ''} ${doc.note || ''}`
                    .toLowerCase()
                    .match(/\b(cash|kasse|z-report)\b/);
                  if (isCash) {
                    setRoute('kasse');
                    setCashMode('paper');
                    setUploadStep('source');
                  } else {
                    const matchedAcc =
                      bankAccounts.find((acc) =>
                        `${doc.name || ''} ${doc.note || ''}`.toLowerCase().includes(acc.last4.toLowerCase()),
                      ) || bankAccounts[0] || null;
                    if (matchedAcc) setSelectedBankAccountId(matchedAcc.id);
                    setRoute('bank');
                    setUploadStep('source');
                  }
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                documents={
                  route === 'bank'
                    ? selectedBankAccount
                      ? (() => {
                          const accFileIds = new Set(
                            records
                              .filter(
                                (r) =>
                                  r.record_type === 'bookkeeping_submission' &&
                                  strVal((r.data as Record<string, JsonValue>).account_id) === selectedBankAccount.id,
                              )
                              .map((r) => strVal((r.data as Record<string, JsonValue>).file_id))
                              .filter(Boolean),
                          );
                          return bankDocs.filter(
                            (doc) =>
                              accFileIds.has(doc.id) ||
                              (bankAccounts.length === 1 && !doc.isDeleted) ||
                              `${doc.name || ''} ${doc.note || ''} ${doc.documentType || ''}`
                                .toLowerCase()
                                .includes(selectedBankAccount.last4.toLowerCase()),
                          );
                        })()
                      : bankDocs
                    : route === 'kasse'
                      ? cashDocs
                      : props.documents
                }
                area="fibu"
                description={t3(
                  lang,
                  `Bank statements, receipts, and cash-book documents for ${monthYearLabel}.`,
                  `Kontoauszüge, Belege und Kassenbuchunterlagen für ${monthYearLabel}.`,
                  `كشوف الحساب والإيصالات ومستندات سجل النقد لشهر ${monthYearLabel}.`,
                )}
              />
            </div>
          </aside>
        </div>
      </div>

      {mounted && statementUpload && createPortal(
        <div className="fixed inset-0 z-[80] overflow-y-auto bg-slate-950/50 p-3 sm:p-6">
          <div className="mx-auto my-2 max-w-4xl rounded-2xl bg-white p-3 shadow-2xl sm:my-8 sm:p-5">
            <div className="mb-3 flex justify-end">
              <button
                type="button"
                onClick={() => setStatementUpload(null)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                {t3(lang, 'Close', 'Schließen', 'إغلاق')}
              </button>
            </div>
            <StatementUploadWizard
              clientFolder={props.clientKey?.trim() || ''}
              stmtType={statementUpload.type}
              defaultMonth={statementUpload.month || periodKey}
              initialAccountId={statementUpload.accountId}
              initialIban={statementUpload.iban}
              initialBankName={statementUpload.bankName}
              initialFile={statementUpload.file}
              uploadedBy={props.clientKey?.trim() || ''}
              onCompleted={(stmt) => {
                setStatementUpload(null);
                void queryClient.invalidateQueries({ queryKey: clientAreaQueryKeys.records('fibu') });
                if (clientFolderKey) {
                  fetchClientMoneySummary(clientFolderKey)
                    .then((res) => {
                      setMoneySummary(res);
                      setMoneySummaryError(null);
                    })
                    .catch((error: unknown) => {
                      setMoneySummaryError(
                        error instanceof Error ? error.message : 'Failed to load bookkeeping summary.',
                      );
                    });
                  fetchSavedBankAccounts(clientFolderKey)
                    .then((accounts) => {
                      setSavedMoneyAccounts(accounts);
                      setSavedMoneyAccountsError(null);
                    })
                    .catch((error: unknown) => {
                      setSavedMoneyAccountsError(
                        error instanceof Error ? error.message : 'Failed to load saved bank accounts.',
                      );
                    });
                }
                notify(
                  stmt.drive_sync_status === 'failed'
                    ? t3(
                        lang,
                        'Statement saved in FinTax, but Google Drive sync failed. Please contact your tax office.',
                        'Kontoauszug in FinTax gespeichert, aber die Google-Drive-Synchronisierung ist fehlgeschlagen. Bitte wenden Sie sich an Ihre Kanzlei.',
                        'تم حفظ الكشف في FinTax، لكن فشل مزامنة Google Drive. يرجى التواصل مع مكتب الضرائب.',
                      )
                    : t3(lang, 'Statement saved to Google Drive and sent to FinTax.', 'Kontoauszug in Google Drive gespeichert und zur Abstimmung gesendet.', 'تم حفظ الكشف في Google Drive وإرساله للمطابقة.'),
                );
              }}
            />
          </div>
        </div>,
        document.body,
      )}

      {/* MODAL: ADD BANK ACCOUNT */}
      {mounted && addOpen && createPortal(
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-3xl bg-white p-5 shadow-2xl space-y-4 sm:p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">
                {t3(lang, 'Add account', 'Konto hinzufügen', 'إضافة حساب')}
              </h3>
              <button type="button" onClick={() => setAddOpen(false)} className="text-slate-400">
                <X className="size-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setAddTab('iban')}
                className={`rounded-lg py-2 text-xs font-bold ${
                  addTab === 'iban' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                {t3(lang, 'Enter IBAN', 'IBAN eingeben', 'إدخال IBAN')}
              </button>
              <button
                type="button"
                onClick={() => setAddTab('card')}
                className={`rounded-lg py-2 text-xs font-bold ${
                  addTab === 'card' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                {t3(lang, 'Photograph bank card', 'Bankkarte fotografieren', 'تصوير البطاقة')}
              </button>
            </div>

            {addTab === 'card' && (
              <label className="cursor-pointer flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50/50 py-5 px-4 text-center">
                <CreditCard className="size-6 text-indigo-600" />
                <span className="text-xs font-bold text-indigo-900">
                  {cardPhotoName
                    ? cardPhotoName
                    : t3(lang, 'Take photo of card (max 10 MB, card number is never stored)', 'Karte fotografieren (max. 10 MB, Kartennummer wird nicht gespeichert)', 'صوّر البطاقة (بحد أقصى 10 ميجابايت)')}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/heic"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    if (!f.type.startsWith('image/')) {
                      setIbanError(t3(lang, 'Please select a valid image file.', 'Bitte wählen Sie eine gültige Bilddatei.', 'يرجى اختيار ملف صورة صالح.'));
                      return;
                    }
                    if (f.size > 10 * 1024 * 1024) {
                      setIbanError(t3(lang, 'Card image must be 10 MB or smaller.', 'Kartenfoto darf maximal 10 MB groß sein.', 'يجب ألا يتجاوز حجم الصورة 10 ميجابايت.'));
                      return;
                    }
                    setIbanError(null);
                    setCardPhotoName(f.name);
                  }}
                />
              </label>
            )}

            <form onSubmit={handleSaveBankAccount} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t3(lang, 'Country', 'Land', 'الدولة')}
                </label>
                <select
                  value={ibanCountry}
                  onChange={(e) => {
                    const nextCode = e.target.value;
                    setIbanCountry(nextCode);
                    setIbanInput((prev) => formatIbanGroups(prev, nextCode));
                    setIbanError(null);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
                >
                  {IBAN_COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name} ({c.code}) · {c.length} chars
                    </option>
                  ))}
                </select>
              </div>

              <div>
                {(() => {
                  const spec = IBAN_COUNTRIES.find((c) => c.code === ibanCountry) || IBAN_COUNTRIES[0];
                  const maxFormatted = spec.length + Math.floor((spec.length - 1) / 4);
                  const currentLen = cleanIban(ibanInput).length;
                  const detected = detectBankFromIban(ibanInput);
                  return (
                    <>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-bold text-slate-700">IBAN</label>
                        <span className="text-[11px] font-mono text-slate-500">
                          {currentLen}/{spec.length}
                        </span>
                      </div>
                      <input
                        type="text"
                        required
                        value={ibanInput}
                        maxLength={maxFormatted}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const prefix = cleanIban(raw).slice(0, 2);
                          const targetCountry = IBAN_LENGTH_MAP[prefix] ? prefix : ibanCountry;
                          if (targetCountry !== ibanCountry && IBAN_LENGTH_MAP[prefix]) {
                            setIbanCountry(targetCountry);
                          }
                          setIbanInput(formatIbanGroups(raw, targetCountry));
                          setIbanError(null);
                        }}
                        placeholder={spec.placeholder}
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm"
                      />
                      {detected?.bank && (
                        <p className="mt-1 text-[11px] font-semibold text-emerald-700">{detected.bank}</p>
                      )}
                      {ibanError && <p className="mt-1 text-xs font-semibold text-rose-600">{ibanError}</p>}
                    </>
                  );
                })()}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t3(lang, 'Account name (optional)', 'Kontoname (optional)', 'اسم الحساب (اختياري)')}
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={labelInput}
                  onChange={(e) => setLabelInput(e.target.value)}
                  placeholder={t3(lang, 'e.g. business account', 'z. B. Geschäftskonto', 'مثال: حساب تجاري')}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={createRecord.isPending}
                className="w-full rounded-2xl bg-emerald-600 hover:bg-emerald-700 py-3 text-sm font-extrabold text-white"
              >
                {t3(lang, 'Add account', 'Konto hinzufügen', 'إضافة حساب')}
              </button>
            </form>
          </div>
        </div>,
        document.body,
      )}

      {/* MODAL: UPLOAD SOURCE, MULTI-PAGE SCANNER & AUTO-CLASSIFICATION */}
      {mounted && uploadStep !== 'closed' && createPortal(
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-3xl bg-white p-5 shadow-2xl space-y-4 sm:p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">
                {uploadStep === 'source' && t3(lang, 'Upload document', 'Dokument hochladen', 'رفع مستند')}
                {uploadStep === 'scanner' && t3(lang, 'Multi-page scanner', 'Mehrseiten-Scanner', 'ماسح متعدد الصفحات')}
                {uploadStep === 'format' && t3(lang, 'Choose output format', 'Format wählen', 'اختر الصيغة')}
                {uploadStep === 'classify' && t3(lang, 'What did you upload?', 'Was haben Sie hochgeladen?', 'ماذا قمت برفعه؟')}
              </h3>
              <button type="button" onClick={() => setUploadStep('closed')} className="text-slate-400">
                <X className="size-5" />
              </button>
            </div>

            {uploadStep === 'source' && (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => cameraRef.current?.click()}
                  className="w-full flex items-center gap-3 rounded-2xl border border-slate-200 p-3.5 text-left hover:bg-slate-50"
                >
                  <Camera className="size-5 text-emerald-600" />
                  <span className="text-sm font-bold text-slate-900">
                    {t3(lang, 'Camera (Multi-page scanner)', 'Kamera (Scanner)', 'الكاميرا')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => galleryRef.current?.click()}
                  className="w-full flex items-center gap-3 rounded-2xl border border-slate-200 p-3.5 text-left hover:bg-slate-50"
                >
                  <ImageIcon className="size-5 text-indigo-600" />
                  <span className="text-sm font-bold text-slate-900">
                    {t3(lang, 'Gallery', 'Galerie', 'المعرض')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="w-full flex items-center gap-3 rounded-2xl border border-slate-200 p-3.5 text-left hover:bg-slate-50"
                >
                  <FileText className="size-5 text-amber-600" />
                  <span className="text-sm font-bold text-slate-900">
                    {t3(lang, 'File (PDF / CSV)', 'Datei (PDF / CSV)', 'ملف (PDF / CSV)')}
                  </span>
                </button>
                <input
                  ref={cameraRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => handleCameraPagesSelected(e.target.files)}
                />
                <input
                  ref={galleryRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => handleFilesSelected(e.target.files, 'gallery')}
                />
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,.csv,application/pdf,text/csv"
                  multiple
                  className="hidden"
                  onChange={(e) => handleFilesSelected(e.target.files, 'file')}
                />
              </div>
            )}

            {uploadStep === 'scanner' && (
              <div className="space-y-3">
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {scanPages.map((p, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs font-semibold"
                    >
                      <span>{p}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setScanPages((current) => current.filter((_, i) => i !== idx));
                          setScanFiles((current) => current.filter((_, i) => i !== idx));
                        }}
                        className="text-rose-600"
                      >
                        {t3(lang, 'Delete', 'Löschen', 'حذف')}
                      </button>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => cameraRef.current?.click()}
                    className="rounded-xl border border-slate-300 py-2.5 text-xs font-bold"
                  >
                    + {t3(lang, 'Next page', 'Weitere Seite', 'صفحة أخرى')}
                  </button>
                  <button
                    type="button"
                    disabled={scanFiles.length === 0}
                    onClick={() => setUploadStep('format')}
                    className="rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {t3(lang, 'Done', 'Fertig', 'تم')} ({scanFiles.length})
                  </button>
                </div>
              </div>
            )}

            {uploadStep === 'format' && (
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setPendingDocs([
                      ...scanFiles.map((file, index) => ({
                        id: `doc-${Date.now()}-${index}`,
                        name: file.name,
                        kind: 'receipt' as const,
                        file,
                      })),
                    ]);
                    setUploadStep('classify');
                  }}
                  className="w-full rounded-2xl border-2 border-emerald-600 bg-emerald-50/60 p-3.5 text-left"
                >
                  <div className="text-xs font-extrabold text-slate-900">
                    {t3(lang, 'Upload pages for OCR (Recommended)', 'Seiten für OCR hochladen (Empfohlen)', 'رفع الصفحات للتعرف الضوئي (موصى به)')}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingDocs(
                      scanPages.map((p, i) => ({
                        id: `doc-${Date.now()}-${i}`,
                        name: p,
                        kind: 'receipt',
                        file: scanFiles[i],
                      })),
                    );
                    setUploadStep('classify');
                  }}
                  className="w-full rounded-2xl border border-slate-200 p-3.5 text-left text-xs font-bold text-slate-800"
                >
                  {t3(lang, 'Separate images', 'Einzelne Bilder', 'صور منفصلة')}
                </button>
              </div>
            )}

            {uploadStep === 'classify' && (
              <div className="space-y-3">
                {uploadError && (
                  <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                    {uploadError}
                  </p>
                )}
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {pendingDocs.map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-2.5 text-xs"
                    >
                      <span className="truncate font-semibold">{d.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDocs((prev) =>
                            prev.map((item) =>
                              item.id === d.id
                                ? {
                                    ...item,
                                    kind: item.kind === 'statement' ? 'receipt' : 'statement',
                                  }
                                : item,
                            ),
                          )
                        }
                        className={`shrink-0 rounded-md px-2.5 py-1 font-bold ${
                          d.kind === 'statement'
                            ? 'bg-indigo-100 text-indigo-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {d.kind === 'statement'
                          ? t3(lang, 'Statement', 'Kontoauszug', 'كشف حساب')
                          : t3(lang, 'Receipt', 'Beleg', 'إيصال')}
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={uploadingFiles}
                  onClick={handleConfirmUpload}
                  className="w-full rounded-xl bg-slate-900 py-3 text-xs font-extrabold text-white disabled:cursor-wait disabled:opacity-60"
                >
                  {uploadingFiles
                    ? t3(lang, 'Uploading…', 'Wird hochgeladen…', 'جارٍ الرفع…')
                    : t3(lang, 'Confirm & Save', 'Bestätigen & Speichern', 'تأكيد وحفظ')}
                </button>
              </div>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}