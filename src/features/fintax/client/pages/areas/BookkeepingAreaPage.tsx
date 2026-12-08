'use client';

import React, { useMemo, useRef, useState } from 'react';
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
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  Plus,
  Receipt,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { t3 } from '../../clientPageUtils';
import {
  useClientAreaRecords,
  useCreateClientAreaRecord,
  useReplyToClientAreaRecord,
} from '../../api/clientAreaQueries';
import type { JsonValue } from '../../api/clientAreaApi';
import { resolveClientUploadPeriod } from '../../domain/clientDocumentArea';
import AreaDocumentPage from './AreaDocumentPage';
import type { ClientAreaPageProps } from './types';
import { uploadAccountingDriveFile } from '@/services/driveFiles';

type SubRoute = 'start' | 'bank' | 'kasse';
type CashMode = 'app' | 'paper' | 'register';
type AddTab = 'iban' | 'card';
type UploadStep = 'closed' | 'source' | 'scanner' | 'format' | 'classify';

interface BankAccountItem {
  id: string;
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

// Deterministic German BLZ directory subset (full lookup runs on backend)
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
  return raw.replace(/\s+/g, '').toUpperCase();
}

function formatIban(raw: string): string {
  return cleanIban(raw).replace(/(.{4})/g, '$1 ').trim();
}

function isValidIbanMod97(raw: string): boolean {
  const iban = cleanIban(raw);
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  if (iban.startsWith('DE') && iban.length !== 22) return false;
  const moved = iban.slice(4) + iban.slice(0, 4);
  let digits = '';
  for (let i = 0; i < moved.length; i++) {
    const c = moved.charCodeAt(i);
    digits += c >= 65 && c <= 90 ? String(c - 55) : moved[i];
  }
  let rem = 0;
  for (let i = 0; i < digits.length; i += 7) {
    rem = Number(String(rem) + digits.slice(i, i + 7)) % 97;
  }
  return rem === 1;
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

// Default: previous month until the 10th, then current month
function initialPeriod(): Date {
  const now = new Date();
  return now.getDate() <= 10
    ? new Date(now.getFullYear(), now.getMonth() - 1, 1)
    : new Date(now.getFullYear(), now.getMonth(), 1);
}

function strVal(v: JsonValue | undefined): string {
  return typeof v === 'string' || typeof v === 'number' ? String(v) : '';
}

export default function BookkeepingAreaPage(props: ClientAreaPageProps) {
  const { lang } = props;

  // Live API Hooks (No demo data)
  const { data: records = [], isPending } = useClientAreaRecords('fibu');
  const createRecord = useCreateClientAreaRecord('fibu');
  const replyRecord = useReplyToClientAreaRecord('fibu');

  // Navigation & Period State
  const [route, setRoute] = useState<SubRoute>('start');
  const [periodDate, setPeriodDate] = useState<Date>(initialPeriod);
  const [toast, setToast] = useState<string | null>(null);
  const [showArchiveMobile, setShowArchiveMobile] = useState(false);

  // Query Reply State
  const [queryReply, setQueryReply] = useState('');
  const [queryFile, setQueryFile] = useState<File | null>(null);

  // Add Bank Account Modal State
  const [addOpen, setAddOpen] = useState(false);
  const [addTab, setAddTab] = useState<AddTab>('iban');
  const [ibanInput, setIbanInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [ibanError, setIbanError] = useState<string | null>(null);

  // Upload & Scanner Sheet State
  const [targetAccountId, setTargetAccountId] = useState<string | null>(null);
  const [uploadStep, setUploadStep] = useState<UploadStep>('closed');
  const [scanPages, setScanPages] = useState<string[]>([]);
  const [scanFiles, setScanFiles] = useState<File[]>([]);
  const [pendingDocs, setPendingDocs] = useState<PendingDoc[]>([]);
  const [bankNote, setBankNote] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Cash Mode State (Stored per client, changeable anytime)
  const [cashMode, setCashMode] = useState<CashMode>('register');
  const [cashAppAmount, setCashAppAmount] = useState('');
  const [cashAppType, setCashAppType] = useState<'income' | 'expense'>('income');

  const periodKey = `${periodDate.getFullYear()}-${String(periodDate.getMonth() + 1).padStart(2, '0')}`;
  const locale = lang === 'de' ? 'de-DE' : lang === 'ar' ? 'ar-AE' : 'en-US';
  const monthYearLabel = periodDate.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  const monthLabel = periodDate.toLocaleDateString(locale, { month: 'long' });

  // Derive Live Bank Accounts, Period Submissions & Office Queries from Backend Records
  const bankAccounts = useMemo<BankAccountItem[]>(() => {
    const map = new Map<string, BankAccountItem>();
    for (const r of records) {
      if (r.record_type !== 'bank_account') continue;
      const d = r.data as Record<string, JsonValue>;
      const ibanClean = cleanIban(strVal(d.iban));
      if (!ibanClean || map.has(ibanClean)) continue;
      map.set(ibanClean, {
        id: r.id,
        bankName: strVal(d.bank_name) || resolveBankName(ibanClean),
        last4: strVal(d.last4) || ibanClean.slice(-4),
        ibanClean,
        label: strVal(d.label) || undefined,
      });
    }
    return Array.from(map.values());
  }, [records]);

  const periodRecords = useMemo(
    () =>
      records.filter((r) => {
        const d = r.data as Record<string, JsonValue>;
        return strVal(d.period) === periodKey;
      }),
    [records, periodKey],
  );

  // Live Chips per Bank Account
  const accountStats = useMemo(() => {
    const stats: Record<string, { hasStatement: boolean; receipts: number }> = {};
    for (const acc of bankAccounts) stats[acc.id] = { hasStatement: false, receipts: 0 };

    for (const r of periodRecords) {
      const d = r.data as Record<string, JsonValue>;
      const accId = strVal(d.account_id);
      if (!accId || !stats[accId]) continue;
      if (strVal(d.document_group) === 'bank_statement') stats[accId].hasStatement = true;
      if (strVal(d.document_group) === 'receipt') {
        stats[accId].receipts += Number(strVal(d.count)) || 1;
      }
    }
    return stats;
  }, [bankAccounts, periodRecords]);

  const missingStatementsCount = useMemo(
    () => bankAccounts.filter((a) => !accountStats[a.id]?.hasStatement).length,
    [bankAccounts, accountStats],
  );

  // Live Cash Balance & Counts for Selected Period
  const cashMetrics = useMemo(() => {
    let balance = 0;
    let zReports = 0;
    let cashReceipts = 0;
    let paperPages = 0;

    for (const r of periodRecords) {
      const d = r.data as Record<string, JsonValue>;
      const group = strVal(d.document_group);
      if (group === 'cash_entry') {
        const amt = Number(strVal(d.amount)) || 0;
        balance += strVal(d.direction) === 'expense' ? -amt : amt;
      } else if (group === 'z_report') {
        zReports += 1;
      } else if (group === 'cash_receipt') {
        cashReceipts += 1;
      } else if (group === 'cash_book_page') {
        paperPages += 1;
      }
    }
    return { balance, zReports, cashReceipts, paperPages };
  }, [periodRecords]);

  // Live "Query from FinTax" banner item (status === 'needs_information')
  const openQueryRecord = useMemo(
    () => records.find((r) => r.status === 'needs_information') || null,
    [records],
  );

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  // --- Actions ---

  const handleSaveBankAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = cleanIban(ibanInput);
    if (!isValidIbanMod97(cleaned)) {
      setIbanError(
        t3(lang, 'Invalid IBAN checksum. Please check the digits.', 'Ungültige IBAN-Prüfsumme.', 'رقم IBAN غير صالح.'),
      );
      return;
    }
    if (bankAccounts.some((a) => a.ibanClean === cleaned)) {
      setIbanError(
        t3(lang, 'This IBAN is already registered.', 'Diese IBAN ist bereits hinterlegt.', 'رقم IBAN مسجل بالفعل.'),
      );
      return;
    }

    const bankName = resolveBankName(cleaned);
    await createRecord.mutateAsync({
      record_type: 'bank_account',
      status: 'submitted',
      data: {
        iban: cleaned,
        bank_name: bankName,
        last4: cleaned.slice(-4),
        label: labelInput.trim(),
      },
    });

    setIbanInput('');
    setLabelInput('');
    setIbanError(null);
    setAddOpen(false);
    notify(t3(lang, `${bankName} ···· ${cleaned.slice(-4)} added.`, `${bankName} hinzugefügt.`, `تمت إضافة ${bankName}.`));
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
      files.map((f, i) => ({
        id: `doc-${Date.now()}-${i}`,
        name: f.name,
        kind: /auszug|statement|\.csv$/i.test(f.name) ? 'statement' : 'receipt',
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

  const handleConfirmUpload = async () => {
    if (!targetAccountId || !pendingDocs.length) return;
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
    try {
      for (const doc of pendingDocs) {
        if (!doc.file) {
          throw new Error(`The selected page for "${doc.name}" is unavailable. Please select it again.`);
        }
        const documentGroup = doc.kind === 'statement' ? 'bank_statement' : 'receipt';
        const uploaded = await uploadAccountingDriveFile(
          doc.file,
          clientFolder,
          'Accounting',
          documentGroup,
          resolveClientUploadPeriod({
            year: periodDate.getFullYear(),
            month: periodDate.getMonth() + 1,
          }),
          { allowLocalFallback: false, createDemoOcrRecord: false },
        );
        await createRecord.mutateAsync({
          record_type: 'bookkeeping_submission',
          status: 'submitted',
          data: {
            period: periodKey,
            account_id: targetAccountId,
            document_group: documentGroup,
            file_id: uploaded.id,
            file_name: uploaded.filename,
            drive_path: `FiBu/Bank/${periodKey}/`,
          },
        });
      }
      setUploadStep('closed');
      setTargetAccountId(null);
      setPendingDocs([]);
      setScanFiles([]);
      setScanPages([]);
      notify(t3(lang, 'Files classified & saved.', 'Dateien klassifiziert und gespeichert.', 'تم تصنيف الملفات وحفظها.'));
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Upload failed.';
      setUploadError(
        t3(lang, `Upload failed: ${reason}`, `Upload fehlgeschlagen: ${reason}`, `فشل الرفع: ${reason}`),
      );
    } finally {
      setUploadingFiles(false);
    }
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
    group: 'cash_entry' | 'z_report' | 'cash_receipt' | 'cash_book_page',
    extra: Record<string, JsonValue> = {},
  ) => {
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
  };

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

    setUploadError(null);
    setUploadingFiles(true);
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
        { allowLocalFallback: false, createDemoOcrRecord: false },
      );
      await handleRecordCashItem(group, {
        file_id: uploaded.id,
        file_name: uploaded.filename,
        drive_path: `FiBu/Kasse/${periodKey}/`,
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Upload failed.';
      setUploadError(
        t3(lang, `Upload failed: ${reason}`, `Upload fehlgeschlagen: ${reason}`, `فشل الرفع: ${reason}`),
      );
    } finally {
      setUploadingFiles(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f6f8] text-slate-900 antialiased">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-xs font-bold text-white shadow-lg">
          <Check className="size-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}
      {uploadError && uploadStep === 'closed' && (
        <p role="alert" className="fixed bottom-20 left-4 right-4 z-40 mx-auto max-w-xl rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800 shadow-lg">
          {uploadError}
        </p>
      )}

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-5">
        {/* TOP HEADER */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            {route !== 'start' && (
              <button
                type="button"
                onClick={() => setRoute('start')}
                className="flex size-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="size-5" />
              </button>
            )}
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                {route === 'start' && t3(lang, 'Financial accounting', 'Finanzbuchhaltung', 'المحاسبة المالية')}
                {route === 'bank' && t3(lang, 'Bank', 'Bank', 'البنك')}
                {route === 'kasse' && t3(lang, 'Cash', 'Kasse', 'النقد')}
              </h1>
              <p className="text-xs text-slate-500">{monthYearLabel}</p>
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
            {/* ==================== ROUTE: #start ==================== */}
            {route === 'start' && (
              <>
                {/* Period Month Switcher */}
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

                {/* Live Query from FinTax (Rendered only when backend has an open query) */}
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

                {/* TWO CARDS ONLY: Bank & Cash */}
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
                      <div className="mt-3">
                        {bankAccounts.length === 0 ? (
                          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                            {t3(lang, 'No accounts yet', 'Noch keine Konten', 'لا توجد حسابات بعد')}
                          </span>
                        ) : missingStatementsCount > 0 ? (
                          <span className="rounded-md bg-amber-50 border border-amber-200 px-2.5 py-1 text-xs font-bold text-amber-800">
                            {missingStatementsCount}{' '}
                            {t3(lang, 'statement(s) missing', 'Kontoauszug fehlt', 'كشف حساب مفقود')}
                          </span>
                        ) : (
                          <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-bold text-emerald-700">
                            {t3(lang, 'Statements complete ✓', 'Kontoauszüge vollständig ✓', 'مكتمل ✓')}
                          </span>
                        )}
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
                        {cashMetrics.cashReceipts > 0 && (
                          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                            {cashMetrics.cashReceipts} {t3(lang, 'receipts', 'Belege', 'إيصالات')}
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
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900">
                        {t3(lang, 'Statements and receipts', 'Kontoauszüge und Belege', 'كشوف الحساب والإيصالات')}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {t3(
                          lang,
                          'One uniform Upload button per account — files are classified automatically.',
                          'Ein einheitlicher Upload-Button pro Konto — automatische Erkennung.',
                          'زر رفع موحد لكل حساب — يتم تصنيف الملفات تلقائياً.',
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
                        {t3(
                          lang,
                          'No business bank accounts added yet',
                          'Noch keine Geschäftskonten hinterlegt',
                          'لم تتم إضافة حسابات بنكية بعد',
                        )}
                      </p>
                      <p className="text-xs text-slate-500">
                        {t3(
                          lang,
                          'Add your IBAN or scan your debit card to upload statements and receipts.',
                          'Fügen Sie Ihre IBAN hinzu oder fotografieren Sie Ihre Bankkarte.',
                          'أضف رقم IBAN أو صوّر بطاقتك البنكية لبدء الرفع.',
                        )}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden">
                      {bankAccounts.map((acc) => {
                        const st = accountStats[acc.id] || { hasStatement: false, receipts: 0 };
                        return (
                          <div
                            key={acc.id}
                            className="p-4 flex items-center justify-between gap-3 bg-white"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                                <Building2 className="size-5" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-slate-900 truncate">
                                  {acc.bankName} ···· {acc.last4}
                                  {acc.label ? ` (${acc.label})` : ''}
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
                                  <span className="text-xs text-slate-500">
                                    {t3(lang, 'Receipts:', 'Belege:', 'الإيصالات:')} {st.receipts}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setTargetAccountId(acc.id);
                                setScanPages([]);
                                setScanFiles([]);
                                setPendingDocs([]);
                                setUploadError(null);
                                setUploadStep('source');
                              }}
                              className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800"
                            >
                              <Upload className="size-3.5 text-indigo-600" />
                              <span>{t3(lang, 'Upload', 'Hochladen', 'رفع')}</span>
                            </button>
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

            {/* ==================== ROUTE: #kasse ==================== */}
            {route === 'kasse' && (
              <div className="space-y-4">
                {/* Persistent Mode Selector */}
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
                  <label className="block text-sm font-extrabold text-slate-900">
                    {t3(lang, 'How do you keep your cash records?', 'Wie führen Sie Ihre Kasse?', 'كيف تحتفظ بسجلاتك النقدية؟')}
                  </label>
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
                        onClick={() => setCashMode(id)}
                        className={`rounded-xl py-2 text-xs font-bold transition ${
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

                {/* Mode-Specific Block */}
                {cashMode === 'app' && (
                  <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-500">
                        {t3(lang, 'Cash balance', 'Kassenbestand', 'الرصيد النقدي')}
                      </span>
                      <span className="text-xl font-extrabold text-emerald-700">
                        €{cashMetrics.balance.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <select
                        value={cashAppType}
                        onChange={(e) => setCashAppType(e.target.value as 'income' | 'expense')}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
                      >
                        <option value="income">+ {t3(lang, 'Income', 'Einnahme', 'دخل')}</option>
                        <option value="expense">− {t3(lang, 'Expense', 'Ausgabe', 'مصروف')}</option>
                      </select>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="0.00 €"
                        value={cashAppAmount}
                        onChange={(e) => setCashAppAmount(e.target.value)}
                        className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!Number(cashAppAmount)) return;
                          void handleRecordCashItem('cash_entry', {
                            direction: cashAppType,
                            amount: Number(cashAppAmount),
                          });
                          setCashAppAmount('');
                        }}
                        className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
                      >
                        {t3(lang, 'Add', 'Buchen', 'إضافة')}
                      </button>
                    </div>
                  </div>
                )}

                {cashMode === 'paper' && (
                  <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
                    <h3 className="text-sm font-extrabold text-slate-900">
                      {t3(lang, 'Paper cash book pages', 'Papier-Kassenbuch Seiten', 'صفحات سجل النقد الورقي')}
                    </h3>
                    <label className="cursor-pointer flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 py-3 text-xs font-extrabold text-white">
                      <Camera className="size-4" />
                      <span>{t3(lang, 'Photograph page', 'Seite fotografieren', 'تصوير صفحة')}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files?.[0]) {
                            void handleCashDocumentUpload('cash_book_page', e.target.files[0]);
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
                      <label className="cursor-pointer flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 py-3 text-xs font-extrabold text-white">
                        <Camera className="size-4" />
                        <span>{t3(lang, 'Photo', 'Foto', 'صورة')}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files?.[0]) {
                              void handleCashDocumentUpload('z_report', e.target.files[0]);
                            }
                          }}
                        />
                      </label>
                      <label className="cursor-pointer flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 py-3 text-xs font-extrabold text-slate-800">
                        <FileSpreadsheet className="size-4 text-emerald-700" />
                        <span>{t3(lang, 'PDF / export', 'PDF / Export', 'PDF / تصدير')}</span>
                        <input
                          type="file"
                          accept=".pdf,.csv,.xml"
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files?.[0]) {
                              void handleCashDocumentUpload('z_report', e.target.files[0]);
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

                {/* Cash Receipts Row (Always visible in all 3 modes) */}
                <label className="cursor-pointer rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 p-4 flex items-center justify-between shadow-2xs">
                  <div className="flex items-center gap-3">
                    <div className="flex size-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                      <Receipt className="size-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {t3(lang, 'Cash receipts', 'Barbelege', 'الإيصالات النقدية')}
                      </div>
                      <div className="text-xs text-slate-500">
                        {t3(lang, 'Receipts for cash payments', 'Belege für Barzahlungen', 'إيصالات المدفوعات النقدية')}
                      </div>
                    </div>
                  </div>
                  <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-extrabold text-white">
                    {cashMetrics.cashReceipts}
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,image/*"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.[0]) {
                        void handleCashDocumentUpload('cash_receipt', e.target.files[0]);
                      }
                    }}
                  />
                </label>

                <button
                  type="button"
                  onClick={() =>
                    void handleRecordCashItem('cash_entry', {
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

      {/* MODAL: ADD BANK ACCOUNT */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4">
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
              <label className="cursor-pointer flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50/50 py-5 text-center">
                <CreditCard className="size-6 text-indigo-600" />
                <span className="text-xs font-bold text-indigo-900">
                  {t3(lang, 'Take photo of card (card number is never stored)', 'Karte fotografieren (Kartennummer wird nicht gespeichert)', 'صوّر البطاقة (لا يتم حفظ رقم البطاقة)')}
                </span>
                <input type="file" accept="image/*" className="hidden" />
              </label>
            )}

            <form onSubmit={handleSaveBankAccount} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">IBAN</label>
                <input
                  type="text"
                  required
                  value={ibanInput}
                  onChange={(e) => {
                    setIbanInput(formatIban(e.target.value));
                    setIbanError(null);
                  }}
                  placeholder="DE00 0000 0000 0000 0000 00"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm"
                />
                {ibanError && <p className="mt-1 text-xs font-semibold text-rose-600">{ibanError}</p>}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t3(lang, 'Label (optional)', 'Bezeichnung (optional)', 'تسمية (اختياري)')}
                </label>
                <input
                  type="text"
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
        </div>
      )}

      {/* MODAL: UPLOAD SOURCE, MULTI-PAGE SCANNER & AUTO-CLASSIFICATION */}
      {uploadStep !== 'closed' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-6 shadow-2xl space-y-4">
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
        </div>
      )}
    </div>
  );
}