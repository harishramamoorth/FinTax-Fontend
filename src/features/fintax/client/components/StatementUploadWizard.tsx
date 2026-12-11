'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import {
  IBAN_COUNTRIES,
  detectBankFromIban,
  formatIbanGroups,
  formatMoneyLocale,
  getAllIsoCurrencies,
  maskIban,
  parseFlexibleDecimal,
  validateIbanCountryAware,
} from '@/lib/ibanAndCurrency';
import {
  fetchSavedBankAccounts,
  previewStatementExtraction,
  uploadMoneyStatement,
  type MoneyStatementItem,
  type SavedBankAccount,
} from '@/services/moneyTracking';

interface EditableTxRow {
  id: string;
  date: string;
  description: string;
  amount_in: string;
  amount_out: string;
}

interface StatementUploadWizardProps {
  clientFolder: string;
  stmtType: 'bank' | 'cash';
  defaultMonth: string; // YYYY-MM
  uploadedBy?: string;
  initialAccountId?: string;
  initialIban?: string;
  initialBankName?: string;
  initialFile?: File;
  onCompleted?: (stmt: MoneyStatementItem) => void;
}

function monthBounds(ym: string): { from: string; to: string } {
  const m = ym.match(/^(\d{4})-(\d{2})$/);
  if (!m) return { from: '', to: '' };
  const year = Number(m[1]);
  const month = Number(m[2]);
  const lastDay = new Date(year, month, 0).getDate();
  return {
    from: `${m[1]}-${m[2]}-01`,
    to: `${m[1]}-${m[2]}-${String(lastDay).padStart(2, '0')}`,
  };
}

function inferSingleTransactionMonth(transactions: Array<{ date: string }>): string | null {
  const months = new Set<string>();
  for (const transaction of transactions) {
    const match = transaction.date.match(/^(\d{4})-(\d{2})-\d{2}$/);
    if (!match) continue;
    const month = Number(match[2]);
    if (month >= 1 && month <= 12) months.add(`${match[1]}-${match[2]}`);
  }
  return months.size === 1 ? Array.from(months)[0] : null;
}

export default function StatementUploadWizard({
  clientFolder,
  stmtType,
  defaultMonth,
  uploadedBy = '',
  initialAccountId,
  initialIban,
  initialBankName,
  initialFile,
  onCompleted,
}: StatementUploadWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [savedAccounts, setSavedAccounts] = useState<SavedBankAccount[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [accountLoadError, setAccountLoadError] = useState<string | null>(null);
  const [showNewForm, setShowNewForm] = useState(false);
  const [lockedSavedAccount, setLockedSavedAccount] = useState(false);

  // Step 1 fields
  const [country, setCountry] = useState<string>('DE');
  const [countrySearch, setCountrySearch] = useState<string>('');
  const [ibanRaw, setIbanRaw] = useState<string>('');
  const [bankName, setBankName] = useState<string>('Sparkasse');
  const [bic, setBic] = useState<string>('');
  const [accountNo, setAccountNo] = useState<string>('');
  const [cashMethod, setCashMethod] = useState<string>('Petty cash box');
  const [cashMethodOther, setCashMethodOther] = useState<string>('');
  const [custodian, setCustodian] = useState<string>('');
  const [linkedBankAccountId, setLinkedBankAccountId] = useState<string>('');
  const [currency, setCurrency] = useState<string>('EUR');
  const [currencySearch, setCurrencySearch] = useState<string>('');
  const [currencyOpen, setCurrencyOpen] = useState<boolean>(false);
  const [stmtMonth, setStmtMonth] = useState<string>(defaultMonth);
  const [periodFrom, setPeriodFrom] = useState<string>(() => monthBounds(defaultMonth).from);
  const [periodTo, setPeriodTo] = useState<string>(() => monthBounds(defaultMonth).to);
  const [openingBalance, setOpeningBalance] = useState<string>('');
  const [closingBalance, setClosingBalance] = useState<string>('');

  // Step 2 upload & duplicate
  const fileInputRef = useRef<HTMLInputElement>(null);
  const altCsvInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(() => initialFile || null);
  const [extracting, setExtracting] = useState(false);
  const [extractProgress, setExtractProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [duplicateInfo, setDuplicateInfo] = useState<{ id: string; filename: string; month: string; iban: string } | null>(null);
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [suggestedMonth, setSuggestedMonth] = useState<string | null>(null);
  const [acknowledgedPeriodMismatch, setAcknowledgedPeriodMismatch] = useState<string | null>(null);

  // Step 3 review & confirm
  const [txRows, setTxRows] = useState<EditableTxRow[]>([]);
  const [quickDate, setQuickDate] = useState<string>(() => monthBounds(defaultMonth).from || new Date().toISOString().slice(0, 10));
  const [quickDesc, setQuickDesc] = useState<string>('');
  const [quickDir, setQuickDir] = useState<'out' | 'in'>('out');
  const [quickAmt, setQuickAmt] = useState<string>('');
  const [clientNote, setClientNote] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmedStmt, setConfirmedStmt] = useState<MoneyStatementItem | null>(null);

  useEffect(() => {
    setStmtMonth(defaultMonth);
    const b = monthBounds(defaultMonth);
    setPeriodFrom(b.from);
    setPeriodTo(b.to);
    if (b.from) setQuickDate(b.from);
  }, [defaultMonth]);

  useEffect(() => {
    fetchSavedBankAccounts(clientFolder).then((list) => {
      setSavedAccounts(list);
      if (list.length === 0) setShowNewForm(true);
    }).catch((error: unknown) => {
      setAccountLoadError(error instanceof Error ? error.message : 'Failed to load saved accounts.');
    }).finally(() => setAccountsLoading(false));
  }, [clientFolder]);

  useEffect(() => {
    if (stmtType === 'bank' && initialIban) {
      const cleaned = initialIban.replace(/\s+/g, '').toUpperCase();
      if (cleaned) {
        setCountry(cleaned.slice(0, 2) || 'DE');
        setIbanRaw(formatIbanGroups(cleaned, cleaned.slice(0, 2) || 'DE'));
        const detected = detectBankFromIban(cleaned);
        setBankName(initialBankName || detected?.bank || 'Bank');
        if (detected?.bic) setBic(detected.bic);
        setLockedSavedAccount(true);
        setShowNewForm(false);
        return;
      }
    }
    if (!initialAccountId) return;
    const account = savedAccounts.find((item) => item.id === initialAccountId && item.type === stmtType);
    if (!account) return;
    if (account.type === 'bank') {
      setCountry(account.country || account.iban.slice(0, 2) || 'DE');
      setIbanRaw(formatIbanGroups(account.iban, account.country || account.iban.slice(0, 2) || 'DE'));
      setBankName(account.bank_name);
      setBic(account.bic || '');
      setAccountNo(account.account_no || '');
      setCurrency(account.currency || 'EUR');
    } else {
      setCashMethod(account.cash_method || 'Petty cash box');
      setCustodian(account.custodian || '');
      setCurrency(account.currency || 'EUR');
    }
    setLockedSavedAccount(true);
    setShowNewForm(false);
  }, [initialAccountId, initialIban, initialBankName, savedAccounts, stmtType]);

  const allCurrencies = useMemo(() => getAllIsoCurrencies(), []);
  const filteredCurrencies = useMemo(() => {
    const q = currencySearch.trim().toLowerCase();
    if (!q) return allCurrencies;
    return allCurrencies.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.symbol.toLowerCase().includes(q)
    );
  }, [allCurrencies, currencySearch]);

  const selectedCountrySpec = useMemo(
    () => IBAN_COUNTRIES.find((c) => c.code === country) || IBAN_COUNTRIES[0],
    [country]
  );

  const filteredCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return IBAN_COUNTRIES;
    return IBAN_COUNTRIES.filter((c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q));
  }, [countrySearch]);

  const selectedCurrencyObj = useMemo(
    () => allCurrencies.find((c) => c.code === currency) || { code: currency, symbol: currency, name: currency },
    [allCurrencies, currency]
  );

  const periodMismatchKey =
    suggestedMonth && suggestedMonth !== stmtMonth ? `${stmtMonth}:${suggestedMonth}` : null;
  const periodMismatchNeedsAcknowledgement =
    periodMismatchKey !== null && periodMismatchKey !== acknowledgedPeriodMismatch;

  const ibanCheck = useMemo(() => validateIbanCountryAware(ibanRaw, country), [ibanRaw, country]);
  const openNum = parseFlexibleDecimal(openingBalance);
  const closeNum = parseFlexibleDecimal(closingBalance);
  const expectedMovement = openNum !== null && closeNum !== null ? closeNum - openNum : null;
  const effectiveCashMethod = cashMethod === 'Other' ? cashMethodOther.trim() : cashMethod.trim();

  const step1DisabledReason = useMemo(() => {
    if (accountsLoading) return 'Loading saved accounts...';
    if (accountLoadError) return accountLoadError;
    if (stmtType === 'bank') {
      if (!ibanCheck.valid) return ibanCheck.error || 'Enter a valid IBAN to continue.';
      if (!bankName.trim()) return 'Enter a bank name to continue.';
    } else {
      if (!effectiveCashMethod) return 'Select a cash method to continue.';
      if (!custodian.trim()) return 'Enter a custodian or cash box name to continue.';
    }
    if (!periodFrom || !periodTo) return 'Select statement period dates.';
    if (openNum === null) return 'Enter a valid opening balance.';
    if (closeNum === null) return 'Enter a valid closing balance.';
    return null;
  }, [accountsLoading, accountLoadError, stmtType, ibanCheck, bankName, effectiveCashMethod, custodian, periodFrom, periodTo, openNum, closeNum]);

  const handleSelectSavedAccount = (acct: SavedBankAccount) => {
    if (acct.type === 'bank') {
      setCountry(acct.country || acct.iban.slice(0, 2) || 'DE');
      setIbanRaw(formatIbanGroups(acct.iban, acct.country || acct.iban.slice(0, 2) || 'DE'));
      setBankName(acct.bank_name);
      setBic(acct.bic || '');
      setAccountNo(acct.account_no || '');
      setCurrency(acct.currency || 'EUR');
    } else {
      setCashMethod(acct.cash_method || 'Petty cash box');
      setCustodian(acct.custodian || '');
      setCurrency(acct.currency || 'EUR');
    }
    setLockedSavedAccount(true);
    setShowNewForm(false);
  };

  const handleIbanChange = (val: string) => {
    const cleanPrefix = val.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 2);
    const activeCountry = IBAN_COUNTRIES.some((c) => c.code === cleanPrefix) ? cleanPrefix : country;
    if (activeCountry !== country && IBAN_COUNTRIES.some((c) => c.code === cleanPrefix)) {
      setCountry(activeCountry);
    }
    const formatted = formatIbanGroups(val, activeCountry);
    setIbanRaw(formatted);
    const detected = detectBankFromIban(formatted);
    if (detected) {
      setBankName(detected.bank);
      if (detected.bic) setBic(detected.bic);
    }
  };

  const handleFileExtract = async (file: File, isAltCsv = false) => {
    setSelectedFile(file);
    setUploadError(null);
    setDuplicateInfo(null);
    setReplaceExisting(false);
    setSuggestedMonth(null);
    setAcknowledgedPeriodMismatch(null);
    setExtracting(true);
    setExtractProgress(25);

    try {
      const form = new FormData();
      form.append('file', file);
      form.append('client_id', clientFolder);
      form.append('type', stmtType);
      form.append('month', stmtMonth);
      form.append('iban', ibanCheck.normalized);
      form.append('period_from', periodFrom);
      form.append('period_to', periodTo);

      setExtractProgress(65);
      const preview = await previewStatementExtraction(form);
      setExtractProgress(100);
      const detectedMonth = inferSingleTransactionMonth(preview.transactions);
      setSuggestedMonth(detectedMonth && detectedMonth !== stmtMonth ? detectedMonth : null);

      if (preview.duplicate && !isAltCsv) {
        setDuplicateInfo(preview.duplicate);
      }

      setTxRows(
        preview.transactions.map((t, idx) => ({
          id: `row-${Date.now()}-${idx}`,
          date: t.date,
          description: t.description,
          amount_in: t.amount_in,
          amount_out: t.amount_out,
        }))
      );

      if (!preview.duplicate || isAltCsv) {
        setStep(3);
      }
    } catch (err: any) {
      setUploadError(err?.message || 'Could not extract file. You can still proceed to enter rows manually.');
      setTxRows([]);
      setStep(3);
    } finally {
      setExtracting(false);
    }
  };

  const liveTotals = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    for (const r of txRows) {
      totalIn += Math.abs(parseFlexibleDecimal(r.amount_in) ?? 0);
      totalOut += Math.abs(parseFlexibleDecimal(r.amount_out) ?? 0);
    }
    const open = openNum ?? 0;
    const close = closeNum ?? 0;
    const expectedClose = open + totalIn - totalOut;
    const diff = close - expectedClose;
    return {
      totalIn,
      totalOut,
      expectedClose,
      diff,
      isBalanced: Math.abs(diff) < 0.005,
    };
  }, [txRows, openNum, closeNum]);

  const handleAddManualRow = () => {
    const amt = Math.abs(parseFlexibleDecimal(quickAmt) ?? 0);
    if (!quickDate || !quickDesc.trim() || amt <= 0) return;
    setTxRows((prev) => [
      ...prev,
      {
        id: `manual-${Date.now()}`,
        date: quickDate,
        description: quickDesc.trim(),
        amount_in: quickDir === 'in' ? amt.toFixed(2) : '0.00',
        amount_out: quickDir === 'out' ? amt.toFixed(2) : '0.00',
      },
    ]);
    setQuickDesc('');
    setQuickAmt('');
  };

  const handleDownloadCsvTemplate = () => {
    const csv = 'Date,Description,Money In,Money Out\n2026-12-01,Example Vendor Payment,0.00,150.00\n2026-12-05,Customer Transfer,1200.00,0.00\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'FinTax_Statement_Template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleConfirmUpload = async () => {
    if (!selectedFile) return;
    if (periodMismatchNeedsAcknowledgement) {
      setUploadError('The transaction dates differ from the selected statement month. Apply the detected month or confirm that the selected month is intentional.');
      return;
    }
    if (!liveTotals.isBalanced && !clientNote.trim()) {
      setUploadError('Because there is a balance difference, please add a short note for your advisor before confirming.');
      return;
    }
    setSubmitting(true);
    setUploadError(null);
    try {
      const form = new FormData();
      form.append('file', selectedFile);
      form.append('client_id', clientFolder);
      form.append('type', stmtType);
      form.append('month', stmtMonth);
      form.append('currency', currency);
      form.append('opening_balance', String(openNum ?? 0));
      form.append('closing_balance', String(closeNum ?? 0));
      form.append('country', country);
      form.append('period_from', periodFrom);
      form.append('period_to', periodTo);
      form.append('uploaded_by', uploadedBy || clientFolder);
      form.append('client_note', clientNote.trim());
      form.append('replace_existing', String(replaceExisting));
      form.append('manual_transactions_json', JSON.stringify(txRows));
      if (stmtType === 'bank') {
        form.append('bank_name', bankName.trim());
        form.append('bic', bic.trim());
        form.append('iban', ibanCheck.normalized);
        form.append('account_no', accountNo.trim());
      } else {
        form.append('cash_method', effectiveCashMethod);
        form.append('custodian', custodian.trim());
        form.append('linked_bank_account_id', linkedBankAccountId);
      }

      const stmt = await uploadMoneyStatement(form);
      setConfirmedStmt(stmt);
      onCompleted?.(stmt);
    } catch (err: any) {
      setUploadError(err?.message || 'Failed to save statement.');
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmedStmt) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-2xl bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="size-6" />
            </span>
            <div>
              <h3 className="text-base font-bold text-slate-900">Statement Saved &amp; Reconciled</h3>
              <p className="text-xs text-slate-600">
                {confirmedStmt.type === 'bank'
                  ? `${confirmedStmt.bank_name} · ${maskIban(confirmedStmt.iban)}`
                  : `${confirmedStmt.cash_method} · ${confirmedStmt.custodian}`}
              </p>
            </div>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${
              confirmedStmt.status === 'Verified'
                ? 'bg-emerald-100 text-emerald-800'
                : confirmedStmt.status === 'Needs attention'
                ? 'bg-amber-100 text-amber-800'
                : 'bg-sky-100 text-sky-800'
            }`}
          >
            {confirmedStmt.status}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-slate-50 p-3.5 text-xs">
          <div><span className="text-slate-500 block">Transactions</span><strong>{confirmedStmt.transactions_count ?? txRows.length}</strong></div>
          <div><span className="text-slate-500 block">Total In</span><strong className="text-emerald-700">+{formatMoneyLocale(confirmedStmt.total_in, confirmedStmt.currency)}</strong></div>
          <div><span className="text-slate-500 block">Total Out</span><strong className="text-rose-700">-{formatMoneyLocale(confirmedStmt.total_out, confirmedStmt.currency)}</strong></div>
          <div><span className="text-slate-500 block">Balance Check</span><strong>{confirmedStmt.balance_status}</strong></div>
        </div>

        <div className="flex justify-end">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setConfirmedStmt(null);
              setSelectedFile(null);
              setTxRows([]);
              setClientNote('');
              setStep(1);
            }}
          >
            Upload Another Statement
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-5">
      {/* 3-Step Progress Indicator */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 text-xs">
        {[
          { num: 1, label: '1. Details' },
          { num: 2, label: '2. Upload file' },
          { num: 3, label: '3. Review & confirm' },
        ].map((item) => (
          <div
            key={item.num}
            className={`flex-1 rounded-xl px-3 py-2 text-center font-bold transition ${
              step === item.num
                ? 'bg-[#0B7F99] text-white shadow-xs'
                : step > item.num
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-slate-100 text-slate-500'
            }`}
          >
            {item.label}
          </div>
        ))}
      </div>

      {/* STEP 1: DETAILS */}
      {step === 1 && (
        <div className="space-y-5">
          {accountLoadError && (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">
              {accountLoadError}
            </p>
          )}
          {/* Saved Accounts Card List (hidden when launched from inside a specific account) */}
          {!initialIban && !initialAccountId && !accountsLoading && savedAccounts.filter((a) => a.type === stmtType).length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Saved {stmtType === 'bank' ? 'Bank' : 'Cash'} Accounts (1-tap fill)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setIbanRaw('');
                    setBankName(selectedCountrySpec.banks[0] || '');
                    setBic('');
                    setCustodian('');
                    setLockedSavedAccount(false);
                    setShowNewForm(true);
                  }}
                  className="text-xs font-bold text-[#0B7F99] hover:underline flex items-center gap-1"
                >
                  <Plus className="size-3.5" /> Add new account
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {savedAccounts
                  .filter((a) => a.type === stmtType)
                  .map((acc) => {
                    const active = stmtType === 'bank' ? ibanCheck.normalized === acc.iban : custodian === acc.custodian;
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => handleSelectSavedAccount(acc)}
                        className={`flex items-center justify-between rounded-xl border p-3 text-left transition min-h-[48px] ${
                          active ? 'border-2 border-[#0B7F99] bg-sky-50/50' : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">
                            {acc.type === 'bank'
                              ? `${acc.bank_name} · ${maskIban(acc.iban)} · ${acc.currency}`
                              : `${acc.cash_method} · ${acc.custodian} · ${acc.currency}`}
                          </p>
                        </div>
                        {active && <Check className="size-4 text-[#0B7F99] shrink-0" />}
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          {!accountsLoading && !accountLoadError && stmtType === 'bank' && savedAccounts.filter((a) => a.type === 'bank').length === 0 && !initialIban && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
              Add your bank account details (IBAN & Bank Name) below first — bank statements can only be uploaded into an account.
            </div>
          )}

          {lockedSavedAccount && !showNewForm && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-emerald-900">
                  {stmtType === 'bank'
                    ? `${bankName} · ${maskIban(ibanRaw)} · ${currency}`
                    : `${effectiveCashMethod} · ${custodian} · ${currency}`}
                </p>
                <p className="text-[11px] text-emerald-700">
                  Account locked (saved accounts cannot be edited or deleted).
                </p>
              </div>
              <span className="rounded-full bg-white border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                Locked ✓
              </span>
            </div>
          )}

          {!accountsLoading && !accountLoadError && !lockedSavedAccount && (showNewForm || savedAccounts.filter((a) => a.type === stmtType).length === 0) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {stmtType === 'bank' ? (
                <>
                  {/* Country */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Country *</label>
                    <input
                      type="text"
                      value={countrySearch}
                      onChange={(e) => setCountrySearch(e.target.value)}
                      placeholder="Filter country (e.g. Germany, UAE)..."
                      className="mb-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-base sm:text-sm"
                    />
                    <select
                      value={country}
                      onChange={(e) => {
                        const nextCode = e.target.value;
                        setCountry(nextCode);
                        const spec = IBAN_COUNTRIES.find((c) => c.code === nextCode);
                        if (spec) {
                          setCurrency(spec.defaultCurrency);
                          if (spec.banks[0]) setBankName(spec.banks[0]);
                        }
                      }}
                      className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base sm:text-sm font-medium"
                    >
                      {filteredCountries.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.name} ({c.code}) · {c.length} chars
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* IBAN */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-slate-700">IBAN * (mod-97 validated)</label>
                      <span className="text-[11px] font-mono text-slate-500">
                        {ibanCheck.normalized.length}/{selectedCountrySpec.length}
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        type="text"
                        value={ibanRaw}
                        maxLength={selectedCountrySpec.length + Math.floor((selectedCountrySpec.length - 1) / 4)}
                        onChange={(e) => handleIbanChange(e.target.value)}
                        placeholder={selectedCountrySpec.placeholder}
                        className={`h-11 w-full rounded-xl border px-3 pr-9 font-mono text-base sm:text-sm ${
                          ibanRaw
                            ? ibanCheck.valid
                              ? 'border-emerald-400 bg-emerald-50/30'
                              : 'border-rose-400 bg-rose-50/30'
                            : 'border-slate-200 bg-white'
                        }`}
                      />
                      {ibanRaw && (
                        <span className={`absolute right-3 top-1/2 -translate-y-1/2 font-bold ${ibanCheck.valid ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {ibanCheck.valid ? '✓' : '✗'}
                        </span>
                      )}
                    </div>
                    {ibanRaw && !ibanCheck.valid && (
                      <p className="mt-1 text-xs font-medium text-rose-600">{ibanCheck.error}</p>
                    )}
                  </div>

                  {/* Bank Name + BIC */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Bank name *</label>
                    <input
                      type="text"
                      list="fintax-bank-suggestions"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="Type or select bank name"
                      className="h-11 w-full rounded-xl border border-slate-200 px-3 text-base sm:text-sm"
                    />
                    <datalist id="fintax-bank-suggestions">
                      {selectedCountrySpec.banks.map((b) => (
                        <option key={b} value={b} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">BIC / SWIFT (optional)</label>
                    <input
                      type="text"
                      value={bic}
                      onChange={(e) => setBic(e.target.value.toUpperCase())}
                      placeholder="e.g. SOLADES1VSS"
                      className="h-11 w-full rounded-xl border border-slate-200 px-3 font-mono text-base sm:text-sm"
                    />
                  </div>
                </>
              ) : (
                <>
                  {/* Cash Method */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Cash method / source *</label>
                    <select
                      value={cashMethod}
                      onChange={(e) => setCashMethod(e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base sm:text-sm"
                    >
                      <option value="Petty cash box">Petty cash box</option>
                      <option value="Shop till / register">Shop till / register</option>
                      <option value="Owner's cash">Owner&apos;s cash</option>
                      <option value="Bank withdrawal">Bank withdrawal</option>
                      <option value="Customer cash payments">Customer cash payments</option>
                      <option value="Other">Other</option>
                    </select>
                    {cashMethod === 'Other' && (
                      <input
                        type="text"
                        value={cashMethodOther}
                        onChange={(e) => setCashMethodOther(e.target.value)}
                        placeholder="Specify cash source"
                        className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3 text-base sm:text-sm"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Custodian / cash box name *</label>
                    <input
                      type="text"
                      value={custodian}
                      onChange={(e) => setCustodian(e.target.value)}
                      placeholder="e.g. Main till – Ahmed"
                      className="h-11 w-full rounded-xl border border-slate-200 px-3 text-base sm:text-sm"
                    />
                  </div>

                  {cashMethod === 'Bank withdrawal' && savedAccounts.filter((a) => a.type === 'bank').length > 0 && (
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1">Linked bank account</label>
                      <select
                        value={linkedBankAccountId}
                        onChange={(e) => setLinkedBankAccountId(e.target.value)}
                        className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base sm:text-sm"
                      >
                        <option value="">-- Select linked bank account --</option>
                        {savedAccounts
                          .filter((a) => a.type === 'bank')
                          .map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.bank_name} · {maskIban(a.iban)} ({a.currency})
                            </option>
                          ))}
                      </select>
                    </div>
                  )}
                </>
              )}

              {/* Searchable Full ISO 4217 Currency */}
              <div className="relative">
                <label className="block text-xs font-bold text-slate-700 mb-1">Currency * (All ISO 4217)</label>
                <button
                  type="button"
                  onClick={() => setCurrencyOpen((o) => !o)}
                  className="flex h-11 w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-3 text-left text-base sm:text-sm font-medium"
                >
                  <span>
                    <strong>{selectedCurrencyObj.code}</strong> ({selectedCurrencyObj.symbol}) — {selectedCurrencyObj.name}
                  </span>
                  <Search className="size-4 text-slate-400" />
                </button>
                {currencyOpen && (
                  <div className="absolute z-30 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-xl p-2 space-y-1.5">
                    <input
                      type="text"
                      autoFocus
                      value={currencySearch}
                      onChange={(e) => setCurrencySearch(e.target.value)}
                      placeholder="Search currency (e.g. swiss, CHF, euro, dirham)..."
                      className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                    />
                    <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                      {filteredCurrencies.map((c) => (
                        <button
                          key={c.code}
                          type="button"
                          onClick={() => {
                            setCurrency(c.code);
                            setCurrencyOpen(false);
                            setCurrencySearch('');
                          }}
                          className="flex w-full items-center justify-between px-2.5 py-2 text-left text-xs hover:bg-sky-50"
                        >
                          <span>
                            <strong>{c.code}</strong> ({c.symbol}) · {c.name}
                          </span>
                          {c.favourite && <span className="text-[10px] font-bold text-[#0B7F99]">★</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {!accountsLoading && !accountLoadError && (showNewForm || lockedSavedAccount || savedAccounts.filter((a) => a.type === stmtType).length === 0) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Statement Period */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Period from *</label>
                  <input
                    type="date"
                    value={periodFrom}
                    onChange={(e) => {
                      setPeriodFrom(e.target.value);
                      if (e.target.value.length >= 7) setStmtMonth(e.target.value.slice(0, 7));
                    }}
                    className="h-11 w-full rounded-xl border border-slate-200 px-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Period to *</label>
                  <input
                    type="date"
                    value={periodTo}
                    onChange={(e) => setPeriodTo(e.target.value)}
                    className="h-11 w-full rounded-xl border border-slate-200 px-2.5 text-sm"
                  />
                </div>
              </div>

              {/* Opening & Closing Balances */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Opening balance *</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                    {selectedCurrencyObj.symbol}
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={openingBalance}
                    onChange={(e) => setOpeningBalance(e.target.value)}
                    placeholder="5.000,00 or 5000.00"
                    className="h-12 w-full rounded-xl border border-slate-200 pl-10 pr-3 text-right font-mono text-base font-bold tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Closing balance *</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                    {selectedCurrencyObj.symbol}
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={closingBalance}
                    onChange={(e) => setClosingBalance(e.target.value)}
                    placeholder="6.500,00 or 6500.00"
                    className="h-12 w-full rounded-xl border border-slate-200 pl-10 pr-3 text-right font-mono text-base font-bold tabular-nums"
                  />
                </div>
              </div>

              {/* Live Expected Movement */}
              {expectedMovement !== null && (
                <div className="sm:col-span-2 rounded-xl bg-slate-50 border border-slate-200 px-4 py-2.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600">Expected movement (Closing − Opening):</span>
                  <span className={`font-mono font-bold tabular-nums ${expectedMovement >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {expectedMovement >= 0 ? '+' : ''}
                    {formatMoneyLocale(expectedMovement, currency)}
                  </span>
                </div>
              )}
            </div>
          )}

          {selectedFile && (
            <div className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-sky-900 truncate">
                Selected file: <strong>{selectedFile.name}</strong>
              </span>
              <span className="shrink-0 rounded-full bg-white border border-sky-200 px-2 py-0.5 text-[11px] font-bold text-sky-700">
                Ready ✓
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <span className="text-xs font-medium text-amber-700">
              {step1DisabledReason ||
                (selectedFile
                  ? `Ready to analyze ${selectedFile.name}.`
                  : 'Ready for Step 2: Upload your statement file.')}
            </span>
            <Button
              size="md"
              variant="primary"
              disabled={Boolean(step1DisabledReason) || extracting}
              icon={<ArrowRight className="size-4" />}
              onClick={() => {
                if (selectedFile && txRows.length > 0) {
                  setStep(3);
                } else if (selectedFile) {
                  void handleFileExtract(selectedFile);
                } else {
                  setStep(2);
                }
              }}
            >
              {extracting
                ? `Analyzing (${extractProgress}%)...`
                : selectedFile && txRows.length > 0
                  ? 'Review & Confirm'
                  : selectedFile
                    ? 'Analyze & Review'
                    : 'Next: Upload File'}
            </Button>
          </div>
        </div>
      )}

      {/* STEP 2: UPLOAD FILE */}
      {step === 2 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <Button size="sm" variant="outline" icon={<ArrowLeft className="size-3.5" />} onClick={() => setStep(1)}>
              Back to Details
            </Button>
            <span className="text-xs text-slate-500">
              Accepted: PDF, PNG, JPG, WEBP, CSV, MT940, CAMT.053 XML, XLSX
            </span>
          </div>

          {selectedFile && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 p-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900">Selected statement</p>
                <p className="truncate text-xs text-slate-600">{selectedFile.name}</p>
              </div>
              <Button
                size="sm"
                variant="primary"
                disabled={extracting}
                onClick={() => void handleFileExtract(selectedFile)}
              >
                {extracting ? `Analyzing (${extractProgress}%)...` : 'Analyze statement'}
              </Button>
            </div>
          )}

          <div
            onClick={() => fileInputRef.current?.click()}
            className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/50 p-8 text-center cursor-pointer hover:border-[#0B7F99] hover:bg-sky-50/40 transition"
          >
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.mt940,.sta,.xml,.xlsx,.xls"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFileExtract(f);
              }}
            />
            <UploadCloud className="size-10 text-[#0B7F99] mb-2" />
            <p className="text-sm font-bold text-slate-900">
              {extracting ? `Extracting transactions (${extractProgress}%)...` : 'Tap or drop statement file here'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              CSV, MT940, CAMT.053 &amp; XLSX give the highest extraction accuracy.
            </p>
          </div>

          {duplicateInfo && (
            <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-4 text-xs space-y-2">
              <p className="font-bold text-amber-950 flex items-center gap-1.5">
                <AlertTriangle className="size-4 text-amber-600" />
                This statement for {maskIban(duplicateInfo.iban) || custodian} / {duplicateInfo.month} is already uploaded ({duplicateInfo.filename}).
              </p>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    setReplaceExisting(true);
                    setDuplicateInfo(null);
                    setStep(3);
                  }}
                >
                  Replace existing
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setDuplicateInfo(null);
                    setSelectedFile(null);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* STEP 3: REVIEW & CONFIRM (NEVER DEAD-ENDS) */}
      {step === 3 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button size="sm" variant="outline" icon={<ArrowLeft className="size-3.5" />} onClick={() => setStep(2)}>
              Back to Upload
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={altCsvInputRef}
                type="file"
                className="hidden"
                accept=".csv,.xlsx,.xls"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFileExtract(f, true);
                }}
              />
              <Button size="sm" variant="outline" icon={<Download className="size-3.5" />} onClick={handleDownloadCsvTemplate}>
                CSV Template
              </Button>
              <Button size="sm" variant="outline" icon={<FileSpreadsheet className="size-3.5" />} onClick={() => altCsvInputRef.current?.click()}>
                Import CSV/XLSX instead
              </Button>
            </div>
          </div>

          {/* Live Balance Check Banner */}
          <div
            className={`rounded-xl border p-3.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
              liveTotals.isBalanced
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-rose-300 bg-rose-50 text-rose-900'
            }`}
          >
            <div className="space-y-0.5">
              <p className="font-bold">
                {liveTotals.isBalanced
                  ? '✓ Balanced: Opening + In − Out matches Closing'
                  : `✗ Balance mismatch: Difference ${formatMoneyLocale(Math.abs(liveTotals.diff), currency)}`}
              </p>
              <p className="font-mono text-[11px] tabular-nums">
                Open {formatMoneyLocale(openNum ?? 0, currency)} + In {formatMoneyLocale(liveTotals.totalIn, currency)} − Out {formatMoneyLocale(liveTotals.totalOut, currency)} = {formatMoneyLocale(liveTotals.expectedClose, currency)} (Target Closing: {formatMoneyLocale(closeNum ?? 0, currency)})
              </p>
            </div>
          </div>

          {txRows.length === 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-1">
              <p className="font-bold">No rows were auto-extracted from {selectedFile?.name}. You can:</p>
              <p>(a) Add transactions manually below, or (b) Import CSV/XLSX instead using our template.</p>
            </div>
          )}

          {periodMismatchKey && (
            <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-2">
              <p className="font-bold">
                The uploaded transactions are dated {suggestedMonth}, but the selected statement month is {stmtMonth}.
                Correct the period before saving so the admin totals are grouped with the right month.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    const bounds = monthBounds(suggestedMonth);
                    setStmtMonth(suggestedMonth);
                    setPeriodFrom(bounds.from);
                    setPeriodTo(bounds.to);
                    setAcknowledgedPeriodMismatch(null);
                    setUploadError(null);
                  }}
                >
                  Use detected month ({suggestedMonth})
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setAcknowledgedPeriodMismatch(periodMismatchKey);
                    setUploadError(null);
                  }}
                >
                  Keep selected month ({stmtMonth})
                </Button>
              </div>
            </div>
          )}

          {/* Quick-Add Transaction Row */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
            <input type="date" value={quickDate} onChange={(e) => setQuickDate(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2" />
            <input type="text" value={quickDesc} onChange={(e) => setQuickDesc(e.target.value)} placeholder="Description / counterparty" className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 sm:col-span-2" />
            <div className="flex gap-1">
              <select value={quickDir} onChange={(e) => setQuickDir(e.target.value as 'in' | 'out')} className="h-9 rounded-lg border border-slate-200 bg-white px-2">
                <option value="out">Out (-)</option>
                <option value="in">In (+)</option>
              </select>
              <input type="text" inputMode="decimal" value={quickAmt} onChange={(e) => setQuickAmt(e.target.value)} placeholder="0.00" className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-right font-mono" />
            </div>
            <Button size="sm" variant="outline" icon={<Plus className="size-3.5" />} onClick={handleAddManualRow}>
              Add Row
            </Button>
          </div>

          {/* Editable Transactions Table */}
          {txRows.length > 0 && (
            <div className="rounded-xl border border-slate-200 overflow-auto max-h-72">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-100 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-2.5 py-2">Date</th>
                    <th className="px-2.5 py-2">Description</th>
                    <th className="px-2.5 py-2 text-right">Money In</th>
                    <th className="px-2.5 py-2 text-right">Money Out</th>
                    <th className="px-2.5 py-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {txRows.map((row) => (
                    <tr key={row.id}>
                      <td className="px-2 py-1.5">
                        <input
                          type="date"
                          value={row.date}
                          onChange={(e) => setTxRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, date: e.target.value } : r)))}
                          className="h-8 rounded border border-slate-200 px-1.5 font-mono text-[11px]"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          value={row.description}
                          onChange={(e) => setTxRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, description: e.target.value } : r)))}
                          className="h-8 w-full min-w-[160px] rounded border border-slate-200 px-2 text-xs"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          value={row.amount_in}
                          onChange={(e) => setTxRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, amount_in: e.target.value } : r)))}
                          className="h-8 w-24 rounded border border-slate-200 px-2 text-right font-mono text-xs tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          value={row.amount_out}
                          onChange={(e) => setTxRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, amount_out: e.target.value } : r)))}
                          className="h-8 w-24 rounded border border-slate-200 px-2 text-right font-mono text-xs tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        <button type="button" onClick={() => setTxRows((prev) => prev.filter((r) => r.id !== row.id))} className="text-rose-600 hover:text-rose-800">
                          <Trash2 className="size-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!liveTotals.isBalanced && (
            <div>
              <label className="block text-xs font-bold text-rose-800 mb-1">
                Client note required for balance difference *
              </label>
              <input
                type="text"
                value={clientNote}
                onChange={(e) => setClientNote(e.target.value)}
                placeholder="Explain why opening + in - out differs from closing (flagged for admin)..."
                className="h-11 w-full rounded-xl border border-rose-300 px-3 text-sm"
              />
            </div>
          )}

          {uploadError && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">{uploadError}</div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button
              size="md"
              variant="primary"
              disabled={submitting || !selectedFile || (!liveTotals.isBalanced && !clientNote.trim())}
              icon={submitting ? <RefreshCw className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
              onClick={() => void handleConfirmUpload()}
            >
              {submitting ? 'Saving Statement...' : 'Confirm & Save Statement'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
