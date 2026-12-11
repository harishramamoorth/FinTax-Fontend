'use client';

import React, { useState, useMemo } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Camera,
  Check,
  ChevronRight,
  FileCheck2,
  FileText,
  Info,
  PenLine,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { t3 } from '../../clientPageUtils';
import { resolveClientUploadPeriod } from '../../domain/clientDocumentArea';
import AreaDocumentPage from './AreaDocumentPage';
import type { ClientAreaPageProps } from './types';
import { uploadAccountingDriveFile } from '@/services/driveFiles';
import { useClientAreaRecords, useCreateClientAreaRecord } from '../../api/clientAreaQueries';
import type { ClientAreaRecord, JsonObject, JsonValue } from '../../api/clientAreaApi';

type ScreenMode = 'list' | 'upVert' | 'check';
type BillingCycle = 'monthly' | 'quarterly' | 'yearly';
type ContractCategory = 'rent' | 'leasing' | 'insurance' | 'telecom' | 'software' | 'loan' | 'service';

interface BusinessContract {
  id: string;
  partner: string;
  category: ContractCategory;
  amountEur: number;
  cycle: BillingCycle;
  startDate: string;
  endDate?: string;
  cancelByDate?: string; // YYYY-MM-DD
  status: 'active' | 'ended';
  workflowStatus: ClientAreaRecord['status'];
  queryText?: string;
  replyText?: string;
}

const CATEGORIES: ContractCategory[] = ['rent', 'leasing', 'insurance', 'telecom', 'software', 'loan', 'service'];
const BILLING_CYCLES: BillingCycle[] = ['monthly', 'quarterly', 'yearly'];

function textValue(value: JsonValue | undefined): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

function contractFromRecords(records: ClientAreaRecord[]): BusinessContract[] {
  const contracts = new Map<string, BusinessContract>();
  const orderedRecords = records
    .filter((record) => record.record_type === 'contract_submission')
    .slice()
    .sort((left, right) => left.created_at.localeCompare(right.created_at));

  for (const record of orderedRecords) {
    const data = record.data;
    const updateType = textValue(data.update_type);
    if (updateType === 'contract_change' || updateType === 'contract_end') {
      const contract = contracts.get(textValue(data.contract_id));
      if (!contract) continue;
      contract.workflowStatus = record.status;
      contract.queryText = textValue(data.query_text) || undefined;
      contract.replyText = textValue(data.fintax_reply) || undefined;
      if (updateType === 'contract_change') {
        const amount = Number(data.amount_eur);
        const cycle = BILLING_CYCLES.find((candidate) => candidate === textValue(data.billing_cycle));
        contract.amountEur = Number.isFinite(amount) ? amount : contract.amountEur;
        if (cycle) contract.cycle = cycle;
        const category = CATEGORIES.find((candidate) => candidate === textValue(data.category));
        if (category) contract.category = category;
      } else {
        contract.status = 'ended';
        contract.endDate = textValue(data.end_date) || contract.endDate;
      }
      continue;
    }

    const amount = Number(data.amount_eur);
    const category = CATEGORIES.find((candidate) => candidate === textValue(data.category));
    const cycle = BILLING_CYCLES.find((candidate) => candidate === textValue(data.billing_cycle));
    contracts.set(record.id, {
      id: record.id,
      partner: textValue(data.partner) || 'Contract',
      category: category || 'service',
      amountEur: Number.isFinite(amount) ? amount : 0,
      cycle: cycle || 'monthly',
      startDate: textValue(data.start_date),
      endDate: textValue(data.end_date) || undefined,
      cancelByDate: textValue(data.cancel_by_date) || undefined,
      status: 'active',
      workflowStatus: record.status,
      queryText: textValue(data.query_text) || undefined,
      replyText: textValue(data.fintax_reply) || undefined,
    });
  }
  return [...contracts.values()];
}

function monthlyEquivalent(amount: number, cycle: BillingCycle): number {
  if (cycle === 'quarterly') return amount / 3;
  if (cycle === 'yearly') return amount / 12;
  return amount;
}

function daysUntil(dateIso?: string): number | null {
  if (!dateIso) return null;
  const target = new Date(`${dateIso}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / 86_400_000);
}

export default function ContractsAreaPage(props: ClientAreaPageProps) {
  const { lang } = props;
  const recordsQuery = useClientAreaRecords('vert');
  const createContractRecord = useCreateClientAreaRecord('vert');

  const contracts = useMemo(
    () => contractFromRecords(recordsQuery.data || []),
    [recordsQuery.data],
  );
  const [screen, setScreen] = useState<ScreenMode>('list');
  const [selectedId, setSelectedId] = useState<string>('');
  const [editMode, setEditMode] = useState<'none' | 'change' | 'end'>('none');
  const [showDocs, setShowDocs] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savingContract, setSavingContract] = useState(false);

  // Upload & OCR Draft State (`upVert` -> `check`)
  const [files, setFiles] = useState<File[]>([]);
  const [draft, setDraft] = useState({
    partner: '',
    category: 'service' as ContractCategory,
    amountEur: '',
    cycle: 'monthly' as BillingCycle,
    startDate: '2026-12-01',
    endDate: '',
    cancelByDate: '',
  });

  // Inline "Report change" / "Contract ended" state
  const [changeAmount, setChangeAmount] = useState('');
  const [changeCycle, setChangeCycle] = useState<BillingCycle>('monthly');
  const [endDateInput, setEndDateInput] = useState('');

  const activeContracts = useMemo(
    () => contracts.filter((c) => c.status === 'active'),
    [contracts],
  );
  const endedContracts = useMemo(
    () => contracts.filter((c) => c.status === 'ended'),
    [contracts],
  );

  // Top card: sum of active contracts normalized per month (quarterly / 3, yearly / 12)
  const totalMonthlyRunRate = useMemo(
    () => activeContracts.reduce((sum, c) => sum + monthlyEquivalent(c.amountEur, c.cycle), 0),
    [activeContracts],
  );

  // Action needed: active contracts with cancel-by date <= 14 days
  const urgentNoticeContracts = useMemo(
    () =>
      activeContracts.filter((c) => {
        const days = daysUntil(c.cancelByDate);
        return days !== null && days <= 14;
      }),
    [activeContracts],
  );

  const selectedContract = useMemo(
    () => contracts.find((c) => c.id === selectedId) || activeContracts[0] || null,
    [contracts, selectedId, activeContracts],
  );

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const formatEur = (val: number) =>
    val.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';

  const categoryLabel = (cat: ContractCategory) => {
    const labels: Record<ContractCategory, [string, string, string]> = {
      rent: ['Rent', 'Miete', 'إيجار'],
      leasing: ['Leasing', 'Leasing', 'تأجير تمويلي'],
      insurance: ['Insurance', 'Versicherung', 'تأمين'],
      telecom: ['Phone / internet', 'Telefon / Internet', 'هاتف وإنترنت'],
      software: ['Software / subscription', 'Software / Abo', 'برمجيات واشتراكات'],
      loan: ['Loan', 'Darlehen', 'قرض'],
      service: ['Service', 'Dienstleistung', 'خدمات'],
    };
    return t3(lang, ...labels[cat]);
  };

  const cycleLabel = (cycle: BillingCycle) => {
    if (cycle === 'quarterly') return t3(lang, 'quarterly', 'vierteljährlich', 'ربع سنوي');
    if (cycle === 'yearly') return t3(lang, 'yearly', 'jährlich', 'سنوياً');
    return t3(lang, 'monthly', 'monatlich', 'شهرياً');
  };

  const workflowStatusLabel = (status: ClientAreaRecord['status']) => {
    if (status === 'in_review') return t3(lang, 'Under review', 'In Prüfung', 'قيد المراجعة');
    if (status === 'needs_information' || status === 'rejected') return t3(lang, 'Action needed', 'Rückfrage', 'مطلوب إجراء');
    if (status === 'approved' || status === 'done') return t3(lang, 'Completed', 'Erledigt', 'مكتمل');
    if (status === 'draft') return t3(lang, 'Draft', 'Entwurf', 'مسودة');
    return t3(lang, 'Sent to FinTax', 'An FinTax gesendet', 'تم الإرسال إلى FinTax');
  };

  const handleReadContract = () => {
    const firstName = files[0]?.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') || 'Contract';
    setDraft({
      partner: firstName,
      category: 'service',
      amountEur: '',
      cycle: 'monthly',
      startDate: new Date().toISOString().slice(0, 10),
      endDate: '',
      cancelByDate: '',
    });
    setScreen('check');
  };

  const handleSaveNewContract = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(draft.amountEur) || 0;
    if (!draft.partner.trim() || amount <= 0) return;

    const clientFolder = props.clientKey?.trim();
    if (files.length > 0 && !clientFolder) {
      setSaveError(
        t3(
          lang,
          'Your client folder is not available. Please sign in again before uploading.',
          'Ihr Mandantenordner ist nicht verfügbar. Bitte melden Sie sich erneut an.',
          'مجلد العميل غير متاح. يرجى تسجيل الدخول مرة أخرى قبل الرفع.',
        ),
      );
      return;
    }

    setSavingContract(true);
    setSaveError(null);
    let uploadedCount = 0;
    const uploadedFiles: Array<{ id: string; name: string }> = [];
    try {
      if (clientFolder) {
        const period = resolveClientUploadPeriod(props.activePeriod);
        for (const file of files) {
          const uploaded = await uploadAccountingDriveFile(
            file,
            clientFolder,
            'Contracts',
            draft.category,
            period,
            { allowLocalFallback: false, createDemoOcrRecord: false },
          );
          uploadedFiles.push({ id: uploaded.id, name: uploaded.filename });
          uploadedCount += 1;
        }
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Upload failed.';
      setSaveError(
        uploadedCount > 0
          ? t3(
              lang,
              `${uploadedCount} file(s) uploaded, but the contract could not be completed: ${reason}`,
              `${uploadedCount} Datei(en) hochgeladen, aber der Vertrag konnte nicht abgeschlossen werden: ${reason}`,
              `تم رفع ${uploadedCount} ملف(ات)، لكن تعذر إكمال العقد: ${reason}`,
            )
          : t3(lang, `Upload failed: ${reason}`, `Upload fehlgeschlagen: ${reason}`, `فشل الرفع: ${reason}`),
      );
      setSavingContract(false);
      return;
    }

    try {
      const savedRecord = await createContractRecord.mutateAsync({
        record_type: 'contract_submission',
        status: 'submitted',
        data: {
          update_type: 'new_contract',
          partner: draft.partner.trim(),
          category: draft.category,
          amount_eur: amount,
          billing_cycle: draft.cycle,
          start_date: draft.startDate,
          end_date: draft.endDate || '',
          cancel_by_date: draft.cancelByDate || '',
          files: uploadedFiles,
        } as JsonObject,
      });
      await recordsQuery.refetch();
      setSelectedId(savedRecord.id);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Could not save the contract submission.';
      setSaveError(t3(lang, reason, reason, reason));
      setSavingContract(false);
      return;
    }

    setFiles([]);
    setScreen('list');
    notify(
      t3(
        lang,
        'Contract details and the uploaded file are saved in your account and shared with FinTax.',
        'Vertragsdaten und Datei wurden in Ihrem Konto gespeichert und mit FinTax geteilt.',
        'تم رفع ملف العقد إلى FinTax؛ وتظهر التفاصيل المدخلة في هذه الصفحة.',
      ),
    );
    setSavingContract(false);
  };

  const handleReportChange = async () => {
    if (!selectedContract) return;
    const updatedAmount = Number(changeAmount) || selectedContract.amountEur;
    try {
      await createContractRecord.mutateAsync({
        record_type: 'contract_submission',
        status: 'submitted',
        data: {
          update_type: 'contract_change',
          contract_id: selectedContract.id,
          partner: selectedContract.partner,
          category: selectedContract.category,
          amount_eur: updatedAmount,
          billing_cycle: changeCycle,
        } as JsonObject,
      });
      await recordsQuery.refetch();
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Could not save the contract change.';
      notify(t3(lang, reason, reason, reason));
      return;
    }
    setEditMode('none');
    notify(
      t3(lang, 'Contract change reported to FinTax.', 'Vertragsänderung an FinTax gemeldet.', 'تم إبلاغ FinTax بالتعديل.'),
    );
  };

  const handleEndContract = async () => {
    if (!selectedContract || !endDateInput) return;
    try {
      await createContractRecord.mutateAsync({
        record_type: 'contract_submission',
        status: 'submitted',
        data: {
          update_type: 'contract_end',
          contract_id: selectedContract.id,
          partner: selectedContract.partner,
          end_date: endDateInput,
        } as JsonObject,
      });
      await recordsQuery.refetch();
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Could not save the contract ending.';
      notify(t3(lang, reason, reason, reason));
      return;
    }
    setEditMode('none');
    notify(
      t3(lang, 'Contract moved to Ended contracts.', 'Vertrag unter Beendete Verträge verschoben.', 'تم نقل العقد إلى العقود المنتهية.'),
    );
  };

  return (
    <div className="min-h-screen bg-[#f5f6f8] text-slate-900 antialiased">
      {toast && (
        <div className="fixed bottom-5 right-5 left-5 sm:left-auto sm:w-96 z-50 flex items-center gap-2.5 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-xl">
          <Check className="size-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
      {recordsQuery.isPending && screen === 'list' && (
        <p role="status" className="mx-auto max-w-6xl px-4 pt-4 text-xs text-slate-500">
          {t3(lang, 'Loading saved contracts…', 'Gespeicherte Verträge werden geladen…', 'جارٍ تحميل العقود المحفوظة…')}
        </p>
      )}
      {recordsQuery.isError && (
        <p role="alert" className="mx-auto max-w-6xl px-4 pt-4 text-xs font-semibold text-rose-700">
          {recordsQuery.error instanceof Error ? recordsQuery.error.message : t3(lang, 'Could not load saved contracts.', 'Gespeicherte Verträge konnten nicht geladen werden.', 'تعذر تحميل العقود المحفوظة.')}
        </p>
      )}

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        {/* HEADER */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            {screen !== 'list' && (
              <button
                type="button"
                onClick={() => setScreen(screen === 'check' ? 'upVert' : 'list')}
                className="flex size-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="size-5" />
              </button>
            )}
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                {screen === 'list'
                  ? t3(lang, 'Contracts', 'Verträge', 'العقود')
                  : t3(lang, 'Add contract', 'Vertrag hinzufügen', 'إضافة عقد')}
              </h1>
              <p className="text-xs text-slate-500">
                {t3(
                  lang,
                  'All your company’s running contracts in one place — synced with FinTax bookkeeping.',
                  'Alle laufenden Verträge Ihres Unternehmens an einem Ort — synchronisiert mit der Buchhaltung.',
                  'جميع عقود شركتك السارية في مكان واحد — متزامنة مع المحاسبة.',
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowDocs((v) => !v)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            {t3(lang, 'Contract files', 'Vertragsdokumente', 'ملفات العقود')}
          </button>
        </header>

        {/* ==================== SCREEN: upVert (Upload & Read Contract) ==================== */}
        {screen === 'upVert' && (
          <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-6 shadow-2xs space-y-5">
            <div className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50/80 p-3.5 text-xs text-sky-950 leading-relaxed">
              <Info className="size-4 shrink-0 text-sky-600 mt-0.5" />
              <span>
                {t3(
                  lang,
                  'Employment contracts go to the employee file in Payroll; articles of association belong in Company details.',
                  'Arbeitsverträge gehören in die Personalakte unter Lohn; Gesellschaftsverträge in die Unternehmensdaten.',
                  'تندرج عقود العمل ضمن ملف الموظف في قسم الرواتب، وعقود التأسيس ضمن بيانات الشركة.',
                )}
              </span>
            </div>

            <label className="cursor-pointer flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 hover:border-emerald-600 p-8 text-center transition">
              <Camera className="size-7 text-emerald-600" />
              <span className="text-sm font-bold text-slate-900">
                {t3(lang, 'Take photo or choose file', 'Foto aufnehmen oder Datei wählen', 'التقط صورة أو اختر ملفاً')}
              </span>
              <span className="text-xs text-slate-500">
                {t3(lang, 'Several pages allowed (PDF, JPG, PNG)', 'Mehrere Seiten möglich', 'يُسمح بعدة صفحات')}
              </span>
              <input
                type="file"
                accept="application/pdf,image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    setFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
                  }
                }}
              />
            </label>

            {files.length > 0 && (
              <ul className="space-y-1.5">
                {files.map((f, idx) => (
                  <li
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold"
                  >
                    <span className="truncate">{f.name}</span>
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              disabled={files.length === 0}
              onClick={handleReadContract}
              className="w-full rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 py-3.5 text-sm font-extrabold text-white transition flex items-center justify-center gap-2"
            >
              <Sparkles className="size-4" />
              <span>{t3(lang, 'Enter contract details', 'Vertragsdaten eingeben', 'إدخال تفاصيل العقد')}</span>
            </button>
          </div>
        )}

        {/* ==================== SCREEN: check (Verify Extracted Terms) ==================== */}
        {screen === 'check' && (
          <form
            onSubmit={handleSaveNewContract}
            className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-6 shadow-2xs space-y-4"
          >
            <h2 className="text-lg font-extrabold text-slate-900">
              {t3(lang, 'Confirm contract details', 'Vertragsdaten bestätigen', 'تأكيد تفاصيل العقد')}
            </h2>
            {saveError && (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                {saveError}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t3(lang, 'Counterparty *', 'Vertragspartner *', 'الطرف المتعاقد *')}
                </label>
                <input
                  type="text"
                  required
                  value={draft.partner}
                  onChange={(e) => setDraft((d) => ({ ...d, partner: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t3(lang, 'Type', 'Vertragsart', 'نوع العقد')}
                </label>
                <select
                  value={draft.category}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, category: e.target.value as ContractCategory }))
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
                >
                  {(['rent', 'leasing', 'insurance', 'telecom', 'software', 'loan', 'service'] as const).map(
                    (cat) => (
                      <option key={cat} value={cat}>
                        {categoryLabel(cat)}
                      </option>
                    ),
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t3(lang, 'Rhythm', 'Intervall', 'الدورة')}
                </label>
                <select
                  value={draft.cycle}
                  onChange={(e) => setDraft((d) => ({ ...d, cycle: e.target.value as BillingCycle }))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
                >
                  <option value="monthly">{cycleLabel('monthly')}</option>
                  <option value="quarterly">{cycleLabel('quarterly')}</option>
                  <option value="yearly">{cycleLabel('yearly')}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t3(lang, 'Amount (€) *', 'Betrag (€) *', 'المبلغ (€) *')}
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={draft.amountEur}
                  onChange={(e) => setDraft((d) => ({ ...d, amountEur: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t3(lang, 'Start date', 'Vertragsbeginn', 'تاريخ البدء')}
                </label>
                <input
                  type="date"
                  value={draft.startDate}
                  onChange={(e) => setDraft((d) => ({ ...d, startDate: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t3(lang, 'End date (optional)', 'Vertragsende', 'تاريخ الانتهاء')}
                </label>
                <input
                  type="date"
                  value={draft.endDate}
                  onChange={(e) => setDraft((d) => ({ ...d, endDate: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t3(lang, 'Cancel by (notice deadline)', 'Kündigungsfrist bis', 'آخر موعد للإلغاء')}
                </label>
                <input
                  type="date"
                  value={draft.cancelByDate}
                  onChange={(e) => setDraft((d) => ({ ...d, cancelByDate: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingContract}
              className="w-full rounded-2xl bg-slate-900 hover:bg-slate-800 disabled:cursor-wait disabled:opacity-60 py-3.5 text-sm font-extrabold text-white transition"
            >
              {savingContract
                ? t3(lang, 'Uploading…', 'Wird hochgeladen…', 'جارٍ الرفع…')
                : t3(lang, 'Save & share with FinTax', 'Speichern & mit FinTax teilen', 'حفظ ومشاركة مع FinTax')}
            </button>
          </form>
        )}

        {/* ==================== SCREEN: list (Contracts Overview & Inspector) ==================== */}
        {screen === 'list' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
            {/* LEFT 7 COLUMNS: Running Costs KPI, Add CTA, Active & Ended Lists */}
            <div className="lg:col-span-7 space-y-4">
              {/* Urgent Action Needed Banner (red at <= 14 days) */}
              {urgentNoticeContracts.length > 0 && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs font-bold text-rose-900">
                    <Bell className="size-4 text-rose-600 shrink-0" />
                    <span>
                      {t3(
                        lang,
                        `${urgentNoticeContracts.length} contract cancellation deadline(s) within 14 days`,
                        `${urgentNoticeContracts.length} Kündigungsfrist(en) innerhalb von 14 Tagen`,
                        `${urgentNoticeContracts.length} مواعيد إلغاء خلال 14 يوماً`,
                      )}
                    </span>
                  </div>
                  <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-extrabold text-white">
                    {urgentNoticeContracts.length}
                  </span>
                </div>
              )}

              {/* KPI + Add Contract Row */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-6 rounded-2xl bg-emerald-600 p-5 text-white shadow-xs flex flex-col justify-between">
                  <div className="text-xs font-semibold text-emerald-100">
                    {t3(lang, 'Running costs per month', 'Laufende Kosten pro Monat', 'التكاليف الشهرية الجارية')}
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <span className="text-2xl font-extrabold tracking-tight">
                      {formatEur(totalMonthlyRunRate)}
                    </span>
                    <span className="text-xs font-semibold text-emerald-100">
                      {activeContracts.length} {t3(lang, 'contracts', 'Verträge', 'عقود')}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setFiles([]);
                    setScreen('upVert');
                  }}
                  className="sm:col-span-6 rounded-2xl border-2 border-emerald-600/30 bg-white hover:border-emerald-600 hover:bg-emerald-50/40 p-4 text-left transition flex items-center justify-between gap-3 group"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                      <Camera className="size-5" />
                    </div>
                    <div>
                      <div className="text-sm font-extrabold text-slate-900">
                        {t3(lang, 'Add contract', 'Vertrag hinzufügen', 'إضافة عقد')}
                      </div>
                      <div className="text-xs text-slate-500">
                        {t3(lang, 'Photo or PDF, we read key details', 'Foto oder PDF, wir erkennen Details', 'صورة أو PDF، نقرأ التفاصيل')}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="size-4 text-emerald-700 group-hover:translate-x-0.5 transition-transform" />
                </button>
              </div>

              {/* Active Contracts List */}
              <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-2xs overflow-hidden">
                {activeContracts.length === 0 && !recordsQuery.isPending && (
                  <p className="m-0 px-4 py-8 text-center text-sm text-slate-500">
                    {t3(lang, 'No active contracts have been submitted yet. Add a contract to share it with FinTax.', 'Es wurden noch keine aktiven Verträge übermittelt. Fügen Sie einen Vertrag hinzu, um ihn mit FinTax zu teilen.', 'لم يتم إرسال عقود نشطة بعد. أضف عقداً لمشاركته مع FinTax.')}
                  </p>
                )}
                {activeContracts.map((c) => {
                  const days = daysUntil(c.cancelByDate);
                  const soon = days !== null && days <= 60;
                  const urgent = days !== null && days <= 14;
                  const selected = selectedContract?.id === c.id;

                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(c.id);
                        setEditMode('none');
                      }}
                      className={`w-full p-4 text-left transition flex items-start justify-between gap-3 ${
                        selected ? 'bg-indigo-50/60 ring-1 ring-inset ring-indigo-200' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600">
                          <FileText className="size-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900">{c.partner}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {categoryLabel(c.category)} · {formatEur(c.amountEur)} {cycleLabel(c.cycle)}
                          </div>
                          <span className="mt-1 inline-flex rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
                            {workflowStatusLabel(c.workflowStatus)}
                          </span>
                          {c.cancelByDate && (
                            <div
                              className={`text-xs font-bold mt-1 ${
                                urgent ? 'text-rose-600' : 'text-amber-700'
                              }`}
                            >
                              {t3(lang, 'Cancel by:', 'Kündbar bis:', 'الإلغاء قبل:')}{' '}
                              {new Date(c.cancelByDate).toLocaleDateString('de-DE')}
                            </div>
                          )}
                        </div>
                      </div>

                      {soon && (
                        <span
                          className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                            urgent
                              ? 'bg-rose-100 text-rose-800 border border-rose-200'
                              : 'bg-amber-100 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {t3(lang, 'Notice deadline soon', 'Kündigungsfrist bald', 'موعد الإلغاء قريب')}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Ended Contracts Section (Contracts are never deleted) */}
              {endedContracts.length > 0 && (
                <div className="space-y-2 pt-2">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                    {t3(lang, 'Ended contracts', 'Beendete Verträge', 'العقود المنتهية')}
                  </h2>
                  <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
                    {endedContracts.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(c.id);
                          setEditMode('none');
                        }}
                        className="w-full p-4 text-left hover:bg-slate-50 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                            <FileText className="size-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-700 truncate">{c.partner}</div>
                            <div className="text-xs text-slate-400">
                              {categoryLabel(c.category)} · {formatEur(c.amountEur)} {cycleLabel(c.cycle)}
                            </div>
                          </div>
                        </div>
                        <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                          {t3(lang, 'Ended', 'Beendet', 'منتهي')}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT 5 COLUMNS: Contract Lifecycle Inspector (Report Change / Contract Ended) */}
            <aside className="lg:col-span-5 space-y-4 lg:sticky lg:top-6">
              {selectedContract && (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
                  <div className="border-b border-slate-100 pb-3.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      {categoryLabel(selectedContract.category)}
                    </span>
                    <h2 className="text-lg font-extrabold text-slate-900 mt-0.5">
                      {selectedContract.partner}
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      {formatEur(selectedContract.amountEur)} {cycleLabel(selectedContract.cycle)} (≈{' '}
                      {formatEur(monthlyEquivalent(selectedContract.amountEur, selectedContract.cycle))}/mo)
                    </p>
                  </div>

                  <dl className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <dt className="text-slate-400">{t3(lang, 'Start date', 'Beginn', 'البدء')}</dt>
                      <dd className="font-bold text-slate-900 mt-0.5">{selectedContract.startDate}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-400">
                        {selectedContract.status === 'ended'
                          ? t3(lang, 'Ended on', 'Beendet am', 'انتهى في')
                          : t3(lang, 'Cancel by', 'Kündbar bis', 'الإلغاء قبل')}
                      </dt>
                      <dd className="font-bold text-slate-900 mt-0.5">
                        {selectedContract.status === 'ended'
                          ? selectedContract.endDate || '—'
                          : selectedContract.cancelByDate || '—'}
                      </dd>
                    </div>
                  </dl>
                  {selectedContract.queryText && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                      <strong>{t3(lang, 'Question from FinTax', 'Rückfrage von FinTax', 'سؤال من FinTax')}:</strong>{' '}
                      {selectedContract.queryText}
                    </div>
                  )}
                  {selectedContract.replyText && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
                      <strong>{t3(lang, 'Reply from FinTax', 'Antwort von FinTax', 'رد FinTax')}:</strong>{' '}
                      {selectedContract.replyText}
                    </div>
                  )}

                  {/* Non-destructive actions: Report change or Contract ended */}
                  {selectedContract.status === 'active' && (
                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setChangeAmount(String(selectedContract.amountEur));
                          setChangeCycle(selectedContract.cycle);
                          setEditMode('change');
                        }}
                        className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 py-2.5 text-xs font-bold text-slate-800"
                      >
                        {t3(lang, 'Report change', 'Änderung melden', 'إبلاغ عن تعديل')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEndDateInput(new Date().toISOString().slice(0, 10));
                          setEditMode('end');
                        }}
                        className="rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 py-2.5 text-xs font-bold text-rose-800"
                      >
                        {t3(lang, 'Contract ended', 'Vertrag beendet', 'انتهاء العقد')}
                      </button>
                    </div>
                  )}

                  {editMode === 'change' && (
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          step="0.01"
                          value={changeAmount}
                          onChange={(e) => setChangeAmount(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold"
                        />
                        <select
                          value={changeCycle}
                          onChange={(e) => setChangeCycle(e.target.value as BillingCycle)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                        >
                          <option value="monthly">{cycleLabel('monthly')}</option>
                          <option value="quarterly">{cycleLabel('quarterly')}</option>
                          <option value="yearly">{cycleLabel('yearly')}</option>
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={handleReportChange}
                        className="w-full rounded-lg bg-slate-900 py-2 text-xs font-bold text-white"
                      >
                        {t3(lang, 'Save change', 'Änderung speichern', 'حفظ التعديل')}
                      </button>
                    </div>
                  )}

                  {editMode === 'end' && (
                    <div className="rounded-xl bg-rose-50/70 border border-rose-200 p-3.5 space-y-2.5">
                      <label className="block text-xs font-bold text-rose-950">
                        {t3(lang, 'Contract end date', 'Beendigungsdatum', 'تاريخ انتهاء العقد')}
                      </label>
                      <input
                        type="date"
                        value={endDateInput}
                        onChange={(e) => setEndDateInput(e.target.value)}
                        className="w-full rounded-lg border border-rose-300 bg-white px-2.5 py-2 text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleEndContract}
                        className="w-full rounded-lg bg-rose-600 py-2 text-xs font-bold text-white"
                      >
                        {t3(lang, 'Confirm contract ended', 'Beendigung bestätigen', 'تأكيد الانتهاء')}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {showDocs && (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                  <AreaDocumentPage
                    {...props}
                    area="vert"
                    description={t3(
                      lang,
                      'Recurring business contracts shared with FinTax bookkeeping.',
                      'Laufende Geschäftsverträge für Ihre Buchhaltung.',
                      'العقود التجارية المتكررة المرتبطة بالمحاسبة.',
                    )}
                  />
                </div>
              )}
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}