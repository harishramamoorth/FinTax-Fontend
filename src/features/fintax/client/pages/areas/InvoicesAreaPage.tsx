'use client';

import React, { useState, useMemo } from 'react';
import {
  BellRing,
  CheckCircle2,
  ChevronRight,
  Copy,
  Check,
  Download,
  FileText,
  HelpCircle,
  LockKeyhole,
  Receipt,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { t3 } from '../../clientPageUtils';
import ClientAreaRecordsPanel from '../../components/area/ClientAreaRecordsPanel';
import type { ClientAreaPageProps } from './types';

// --- Types & Business Rules ---

type InvoiceTab = 'open' | 'overdue' | 'dunning' | 'paid' | 'other';

type InvoiceLifecycleStatus =
  | 'open'
  | 'overdue'
  | 'payment_reminder'
  | 'dunning_1'
  | 'dunning_2'
  | 'dunning_3'
  | 'final_reminder'
  | 'paid'
  | 'credited'
  | 'cancelled'
  | 'offset';

interface FinTaxInvoice {
  id: string;
  invoiceNumber: string;
  title: string;
  issueDate: string;
  dueDate: string;
  amountEur: number;
  status: InvoiceLifecycleStatus;
  dueLabel?: string;
  paidDate?: string;
  lineItems: { label: string; netEur: number; vatRate: number }[];
}

// --- Seed Data (Mirrors Office Web App Sync, Drafts Excluded) ---

const INITIAL_INVOICES: FinTaxInvoice[] = [
  {
    id: 'inv-129',
    invoiceNumber: 'R-2026-129',
    title: 'Payroll November 2026 (4 employees)',
    issueDate: '02/12/2026',
    dueDate: '11/12/2026',
    amountEur: 142.8,
    status: 'open',
    dueLabel: 'due in 3 days',
    lineItems: [
      { label: 'Monthly payroll accounting (4 employees)', netEur: 120.0, vatRate: 19 },
    ],
  },
  {
    id: 'inv-131',
    invoiceNumber: 'R-2026-131',
    title: 'Bookkeeping November 2026',
    issueDate: '04/12/2026',
    dueDate: '18/12/2026',
    amountEur: 476.0,
    status: 'open',
    dueLabel: 'due in 10 days',
    lineItems: [
      { label: 'Financial accounting & VAT return Nov 2026', netEur: 400.0, vatRate: 19 },
    ],
  },
  {
    id: 'inv-118',
    invoiceNumber: 'R-2026-118',
    title: 'Quarterly VAT & Advisory Q3/2026',
    issueDate: '12/11/2026',
    dueDate: '26/11/2026',
    amountEur: 476.0,
    status: 'overdue',
    dueLabel: '12 days overdue',
    lineItems: [
      { label: 'Q3 tax advisory & reconciliation', netEur: 400.0, vatRate: 19 },
    ],
  },
  {
    id: 'inv-104',
    invoiceNumber: 'R-2026-104',
    title: 'Annual Financial Statement 2025',
    issueDate: '15/10/2026',
    dueDate: '30/10/2026',
    amountEur: 1190.0,
    status: 'dunning_1',
    dueLabel: 'Dunning 1',
    lineItems: [
      { label: 'Preparation of annual balance sheet & EÜR', netEur: 1000.0, vatRate: 19 },
    ],
  },
  {
    id: 'inv-092',
    invoiceNumber: 'R-2026-092',
    title: 'Bookkeeping October 2026',
    issueDate: '03/11/2026',
    dueDate: '17/11/2026',
    amountEur: 476.0,
    status: 'paid',
    paidDate: '14/11/2026',
    lineItems: [
      { label: 'Financial accounting & VAT return Oct 2026', netEur: 400.0, vatRate: 19 },
    ],
  },
  {
    id: 'inv-084',
    invoiceNumber: 'R-2026-084',
    title: 'Payroll October 2026 (4 employees)',
    issueDate: '02/11/2026',
    dueDate: '16/11/2026',
    amountEur: 142.8,
    status: 'paid',
    paidDate: '10/11/2026',
    lineItems: [
      { label: 'Monthly payroll accounting (4 employees)', netEur: 120.0, vatRate: 19 },
    ],
  },
  {
    id: 'inv-071',
    invoiceNumber: 'R-2026-071',
    title: 'Credit Note – Fee Adjustment',
    issueDate: '19/09/2026',
    dueDate: '19/09/2026',
    amountEur: 119.0,
    status: 'credited',
    lineItems: [{ label: 'Fee credit adjustment', netEur: 100.0, vatRate: 19 }],
  },
];

const FINTAX_SEPA_DETAILS = {
  recipient: 'FinTax Steuerberatungsgesellschaft mbH',
  iban: 'DE89 3704 0044 0532 0130 00',
  bic: 'COBADEFFXXX',
  bank: 'Commerzbank Frankfurt',
};

// --- Formatting & Classification Helpers ---

function formatEuro(amount: number, lang: ClientAreaPageProps['lang']): string {
  const formatted = amount.toLocaleString('de-DE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return lang === 'en' ? `€${formatted}` : `${formatted} €`;
}

function getBucketForStatus(status: InvoiceLifecycleStatus): InvoiceTab {
  if (status === 'open') return 'open';
  if (status === 'overdue' || status === 'payment_reminder') return 'overdue';
  if (
    status === 'dunning_1' ||
    status === 'dunning_2' ||
    status === 'dunning_3' ||
    status === 'final_reminder'
  ) {
    return 'dunning';
  }
  if (status === 'paid') return 'paid';
  return 'other';
}

// --- Main Component ---

export default function InvoicesAreaPage({ lang }: ClientAreaPageProps) {
  const [invoices] = useState<FinTaxInvoice[]>(INITIAL_INVOICES);
  const [activeTab, setActiveTab] = useState<InvoiceTab>('open');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(INITIAL_INVOICES[0].id);
  const [mobileDetailOpen, setMobileDetailOpen] = useState<boolean>(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [showBackendSync, setShowBackendSync] = useState<boolean>(false);
  const [inquirySentFor, setInquirySentFor] = useState<string | null>(null);

  // Partition invoices into tabs
  const grouped = useMemo(() => {
    const map: Record<InvoiceTab, FinTaxInvoice[]> = {
      open: [],
      overdue: [],
      dunning: [],
      paid: [],
      other: [],
    };
    for (const inv of invoices) {
      map[getBucketForStatus(inv.status)].push(inv);
    }
    return map;
  }, [invoices]);

  // Total still to pay = Open + Overdue + Dunning
  const totalStillToPay = useMemo(() => {
    return [...grouped.open, ...grouped.overdue, ...grouped.dunning].reduce(
      (sum, inv) => sum + inv.amountEur,
      0,
    );
  }, [grouped]);

  // Action needed count = Overdue + Reminder + Dunning
  const actionNeededCount = grouped.overdue.length + grouped.dunning.length;

  // Latest active dunning/reminder banner item
  const urgentDunningInvoice = grouped.dunning[0] || grouped.overdue[0] || null;

  // Tabs list: "Other" is shown ONLY if records exist
  const visibleTabs = useMemo(() => {
    const base: { key: InvoiceTab; label: string; count: number }[] = [
      { key: 'open', label: t3(lang, 'Open', 'Offen', 'مفتوحة'), count: grouped.open.length },
      {
        key: 'overdue',
        label: t3(lang, 'Overdue', 'Überfällig', 'متأخرة'),
        count: grouped.overdue.length,
      },
      {
        key: 'dunning',
        label: t3(lang, 'Dunning', 'Mahnung', 'إنذار دفع'),
        count: grouped.dunning.length,
      },
      { key: 'paid', label: t3(lang, 'Paid', 'Bezahlt', 'مدفوعة'), count: grouped.paid.length },
    ];
    if (grouped.other.length > 0) {
      base.push({
        key: 'other',
        label: t3(lang, 'Other', 'Sonstige', 'أخرى'),
        count: grouped.other.length,
      });
    }
    return base;
  }, [grouped, lang]);

  const currentList = grouped[activeTab] || [];

  const selectedInvoice = useMemo(
    () => invoices.find((i) => i.id === selectedInvoiceId) || currentList[0] || invoices[0],
    [invoices, selectedInvoiceId, currentList],
  );

  // Helpers
  const copyText = (value: string, key: string) => {
    navigator.clipboard?.writeText(value);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const renderStatusPill = (inv: FinTaxInvoice) => {
    switch (inv.status) {
      case 'open':
        return (
          <span className="inline-flex items-center rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-xs font-semibold text-amber-800">
            {inv.dueLabel || t3(lang, 'Open', 'Offen', 'مفتوحة')}
          </span>
        );
      case 'overdue':
        return (
          <span className="inline-flex items-center rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-xs font-semibold text-rose-700">
            {inv.dueLabel || t3(lang, 'Overdue', 'Überfällig', 'متأخرة')}
          </span>
        );
      case 'payment_reminder':
        return (
          <span className="inline-flex items-center rounded-md bg-orange-50 border border-orange-200 px-2 py-0.5 text-xs font-semibold text-orange-800">
            {t3(lang, 'Payment reminder', 'Zahlungserinnerung', 'تذكير بالدفع')}
          </span>
        );
      case 'dunning_1':
      case 'dunning_2':
      case 'dunning_3': {
        const stageNum = inv.status.split('_')[1];
        return (
          <span className="inline-flex items-center rounded-md bg-red-600 px-2 py-0.5 text-xs font-bold text-white">
            {t3(lang, `Dunning ${stageNum}`, `Mahnung ${stageNum}`, `إنذار ${stageNum}`)}
          </span>
        );
      }
      case 'final_reminder':
        return (
          <span className="inline-flex items-center rounded-md bg-red-800 px-2 py-0.5 text-xs font-bold text-white">
            {t3(lang, 'Final reminder', 'Letzte Mahnung', 'إنذار نهائي')}
          </span>
        );
      case 'paid':
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="size-3" />
            {t3(lang, 'Paid', 'Bezahlt', 'مدفوعة')}
          </span>
        );
      case 'credited':
        return (
          <span className="inline-flex items-center rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700">
            {t3(lang, 'Credited', 'Gutgeschrieben', 'رصيد دائن')}
          </span>
        );
      case 'cancelled':
        return (
          <span className="inline-flex items-center rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-600">
            {t3(lang, 'Cancelled', 'Storniert', 'ملغاة')}
          </span>
        );
      case 'offset':
        return (
          <span className="inline-flex items-center rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-xs font-semibold text-indigo-700">
            {t3(lang, 'Offset', 'Verrechnet', 'مقاصة')}
          </span>
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f6f8] text-slate-900 antialiased">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        {/* TOP HEADER & READ-ONLY TRUST STRIP */}
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200/90 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-indigo-950 text-white shadow-xs">
              <Receipt className="size-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900">
                {t3(lang, 'Invoices from FinTax', 'Rechnungen von FinTax', 'فواتير FinTax')}
              </h1>
              <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                <LockKeyhole className="size-3.5 text-slate-400" />
                <span>
                  {t3(
                    lang,
                    'Official billing ledger · Status synced automatically by FinTax',
                    'Offizielle Rechnungsübersicht · Status wird automatisch von FinTax aktualisiert',
                    'سجل الفواتير الرسمي · يتم تحديث الحالة تلقائياً بواسطة FinTax',
                  )}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowBackendSync((prev) => !prev)}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-2xs"
          >
            <Sparkles className="size-3.5 text-indigo-600" />
            <span>
              {showBackendSync
                ? t3(lang, 'Hide synced records', 'Synchronisierte Einträge ausblenden', 'إخفاء السجلات')
                : t3(lang, 'Portal sync log', 'Portal-Sync-Protokoll', 'سجل المزامنة')}
            </span>
          </button>
        </header>

        {/* MAIN RESPONSIVE WORKSPACE (7 Cols List / 5 Cols Payment & Detail Inspector) */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* LEFT COLUMN: Summary Cards, Filter Tabs & Invoice Feed */}
          <div className="lg:col-span-7 space-y-4">
            {/* Push Notification Banner for Active Dunning / Overdue */}
            {urgentDunningInvoice && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab(getBucketForStatus(urgentDunningInvoice.status));
                  setSelectedInvoiceId(urgentDunningInvoice.id);
                  setMobileDetailOpen(true);
                }}
                className="w-full text-left rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs hover:border-slate-300 transition flex items-start gap-3.5"
              >
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-xs font-extrabold tracking-wider text-white">
                  FT
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">FinTax</span>
                    <span className="text-[11px] font-medium text-slate-400">
                      {t3(lang, 'Action required', 'Handlungsbedarf', 'مطلوب إجراء')}
                    </span>
                  </div>
                  <p className="mt-0.5 text-sm text-slate-700 leading-snug">
                    {t3(
                      lang,
                      `${urgentDunningInvoice.dueLabel || 'Overdue'} for invoice ${urgentDunningInvoice.invoiceNumber}: please pay ${formatEuro(urgentDunningInvoice.amountEur, lang)} immediately.`,
                      `${urgentDunningInvoice.dueLabel || 'Überfällig'} für Rechnung ${urgentDunningInvoice.invoiceNumber}: Bitte zahlen Sie ${formatEuro(urgentDunningInvoice.amountEur, lang)} umgehend.`,
                      `تنبيه بخصوص الفاتورة ${urgentDunningInvoice.invoiceNumber}: يرجى سداد ${formatEuro(urgentDunningInvoice.amountEur, lang)} فوراً.`,
                    )}
                  </p>
                </div>
              </button>
            )}

            {/* KPI Summary Row: "Still to pay" Hero Card + "Action needed" Alert Pill */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              {/* Still to pay card */}
              <div
                className={`${
                  actionNeededCount > 0 ? 'sm:col-span-7' : 'sm:col-span-12'
                } rounded-2xl bg-indigo-950 p-5 text-white shadow-sm flex items-center justify-between`}
              >
                <div>
                  <div className="text-xs font-medium uppercase tracking-wider text-indigo-200">
                    {t3(lang, 'Still to pay', 'Noch zu zahlen', 'المبلغ المتبقي للدفع')}
                  </div>
                  <div className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight">
                    {formatEuro(totalStillToPay, lang)}
                  </div>
                </div>
                <div className="rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-indigo-100">
                  {grouped.open.length + grouped.overdue.length + grouped.dunning.length}{' '}
                  {t3(lang, 'unpaid', 'offen', 'غير مدفوعة')}
                </div>
              </div>

              {/* Action needed card (Overdue + Reminder + Dunning) */}
              {actionNeededCount > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab(grouped.dunning.length > 0 ? 'dunning' : 'overdue')}
                  className="sm:col-span-5 rounded-2xl border border-rose-200 bg-rose-50 hover:bg-rose-100/80 p-4 text-left transition flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">
                      <BellRing className="size-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-rose-950">
                        {t3(lang, 'Action needed', 'Handlungsbedarf', 'إجراء مطلوب')}
                      </div>
                      <div className="text-xs text-rose-700">
                        {actionNeededCount}{' '}
                        {t3(lang, 'overdue / dunning', 'überfällig / Mahnung', 'متأخرة / إنذار')}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="size-4 text-rose-500 shrink-0" />
                </button>
              )}
            </div>

            {/* Segmented Filter Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xs">
              {visibleTabs.map((tab) => {
                const isActive = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={`flex-1 min-w-[78px] rounded-xl px-3 py-2 text-center transition ${
                      isActive
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <div className="text-xs font-bold whitespace-nowrap">{tab.label}</div>
                    <div
                      className={`text-[11px] font-semibold mt-0.5 ${
                        isActive ? 'text-slate-300' : 'text-slate-400'
                      }`}
                    >
                      {tab.count}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Invoice List Container */}
            <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-2xs overflow-hidden">
              {currentList.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  {t3(
                    lang,
                    'No invoices in this category.',
                    'Keine Rechnungen in dieser Kategorie.',
                    'لا توجد فواتير في هذه الفئة.',
                  )}
                </div>
              ) : (
                currentList.map((inv) => {
                  const isSelected = selectedInvoice?.id === inv.id;
                  return (
                    <button
                      key={inv.id}
                      type="button"
                      onClick={() => {
                        setSelectedInvoiceId(inv.id);
                        setMobileDetailOpen(true);
                      }}
                      className={`w-full text-left p-4 sm:p-5 transition flex items-start justify-between gap-4 ${
                        isSelected
                          ? 'bg-indigo-50/60 ring-1 ring-inset ring-indigo-200'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div
                          className={`mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl border ${
                            isSelected
                              ? 'border-indigo-200 bg-white text-indigo-700'
                              : 'border-slate-200 bg-slate-50 text-slate-600'
                          }`}
                        >
                          <FileText className="size-5" />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                            {inv.title}
                          </div>
                          <div className="text-xs font-medium text-slate-500">
                            {inv.invoiceNumber} · {inv.issueDate}
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 text-right space-y-1.5">
                        <div className="text-sm sm:text-base font-extrabold text-slate-900">
                          {formatEuro(inv.amountEur, lang)}
                        </div>
                        <div>{renderStatusPill(inv)}</div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Settlement Timing Notice (Read-only explanation) */}
            <p className="text-xs text-slate-500 leading-relaxed px-1">
              {t3(
                lang,
                'As soon as your bank transfer reaches us, FinTax marks the invoice as paid. Bank reconciliation usually takes 1 to 3 working days.',
                'Sobald Ihre Überweisung bei uns eingeht, markiert FinTax die Rechnung als bezahlt. Dies dauert in der Regel 1 bis 3 Werktage.',
                'بمجرد وصول التحويل البنكي إلينا، تقوم FinTax بتحديث حالة الفاتورة إلى مدفوعة. يستغرق ذلك عادةً من 1 إلى 3 أيام عمل.',
              )}
            </p>
          </div>

          {/* RIGHT COLUMN: Desktop Invoice Detail & SEPA Payment Instructions */}
          <aside className="hidden lg:block lg:col-span-5 sticky top-6">
            {selectedInvoice && (
              <InvoiceInspectorCard
                invoice={selectedInvoice}
                lang={lang}
                copiedField={copiedField}
                onCopy={copyText}
                renderStatusPill={renderStatusPill}
                inquirySent={inquirySentFor === selectedInvoice.id}
                onSendInquiry={() => setInquirySentFor(selectedInvoice.id)}
              />
            )}
          </aside>
        </div>

        {/* OPTIONAL BACKEND RECORDS PANEL (Collapsible so primary ledger stays uncluttered) */}
        {showBackendSync && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <ClientAreaRecordsPanel area="inv" lang={lang} />
          </div>
        )}
      </div>

      {/* MOBILE BOTTOM SHEET: Invoice Detail & Payment Reference */}
      {mobileDetailOpen && selectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-2xs lg:hidden">
          <div className="w-full max-w-lg rounded-t-3xl bg-white p-5 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                {selectedInvoice.invoiceNumber}
              </span>
              <button
                type="button"
                onClick={() => setMobileDetailOpen(false)}
                className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="size-5" />
              </button>
            </div>
            <InvoiceInspectorCard
              invoice={selectedInvoice}
              lang={lang}
              copiedField={copiedField}
              onCopy={copyText}
              renderStatusPill={renderStatusPill}
              inquirySent={inquirySentFor === selectedInvoice.id}
              onSendInquiry={() => setInquirySentFor(selectedInvoice.id)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// --- Sub-Component: Read-Only Invoice Detail & SEPA Payment Card ---

function InvoiceInspectorCard({
  invoice,
  lang,
  copiedField,
  onCopy,
  renderStatusPill,
  inquirySent,
  onSendInquiry,
}: {
  invoice: FinTaxInvoice;
  lang: ClientAreaPageProps['lang'];
  copiedField: string | null;
  onCopy: (val: string, key: string) => void;
  renderStatusPill: (inv: FinTaxInvoice) => React.ReactNode;
  inquirySent: boolean;
  onSendInquiry: () => void;
}) {
  const isPayable =
    invoice.status !== 'paid' &&
    invoice.status !== 'credited' &&
    invoice.status !== 'cancelled' &&
    invoice.status !== 'offset';

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-5">
      {/* Header */}
      <div className="space-y-2 border-b border-slate-100 pb-4">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs font-semibold text-slate-500">
            {invoice.invoiceNumber}
          </span>
          {renderStatusPill(invoice)}
        </div>
        <h2 className="text-lg font-bold text-slate-900 leading-snug">{invoice.title}</h2>
        <div className="flex items-baseline justify-between pt-1">
          <span className="text-xs text-slate-500">
            {t3(lang, 'Issued', 'Ausgestellt', 'تاريخ الإصدار')}: {invoice.issueDate} ·{' '}
            {t3(lang, 'Due', 'Fällig', 'الاستحقاق')}: {invoice.dueDate}
          </span>
          <span className="text-xl font-extrabold text-slate-900">
            {formatEuro(invoice.amountEur, lang)}
          </span>
        </div>
      </div>

      {/* Line Items Breakdown */}
      <div className="space-y-2">
        <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
          {t3(lang, 'Positions', 'Positionen', 'البنود')}
        </div>
        <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 space-y-2">
          {invoice.lineItems.map((item, idx) => (
            <div key={idx} className="flex items-start justify-between gap-3 text-xs">
              <span className="text-slate-700 font-medium">{item.label}</span>
              <span className="shrink-0 font-bold text-slate-900">
                {formatEuro(item.netEur * (1 + item.vatRate / 100), lang)}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* SEPA Transfer Details (for unpaid invoices) */}
      {isPayable && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              {t3(lang, 'SEPA Bank Transfer', 'SEPA-Überweisung', 'بيانات التحويل البنكي')}
            </span>
            <span className="text-[11px] font-medium text-slate-400">
              {FINTAX_SEPA_DETAILS.bank}
            </span>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 divide-y divide-slate-200/80 text-xs">
            <div className="flex items-center justify-between px-3 py-2.5">
              <span className="text-slate-500">IBAN</span>
              <button
                type="button"
                onClick={() => onCopy(FINTAX_SEPA_DETAILS.iban.replace(/\s+/g, ''), 'iban')}
                className="inline-flex items-center gap-1.5 font-mono font-bold text-slate-900 hover:text-indigo-700"
              >
                <span>{FINTAX_SEPA_DETAILS.iban}</span>
                {copiedField === 'iban' ? (
                  <Check className="size-3.5 text-emerald-600" />
                ) : (
                  <Copy className="size-3.5 text-slate-400" />
                )}
              </button>
            </div>

            <div className="flex items-center justify-between px-3 py-2.5">
              <span className="text-slate-500">
                {t3(lang, 'Reference', 'Verwendungszweck', 'المرجع')}
              </span>
              <button
                type="button"
                onClick={() => onCopy(invoice.invoiceNumber, 'ref')}
                className="inline-flex items-center gap-1.5 font-mono font-bold text-indigo-700 hover:text-indigo-900"
              >
                <span>{invoice.invoiceNumber}</span>
                {copiedField === 'ref' ? (
                  <Check className="size-3.5 text-emerald-600" />
                ) : (
                  <Copy className="size-3.5 text-slate-400" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Read-Only Client Actions: Download PDF & Ask FinTax */}
      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-3.5 py-2.5 text-xs font-bold text-white transition"
        >
          <Download className="size-3.5" />
          <span>{t3(lang, 'Invoice PDF', 'Rechnung (PDF)', 'فاتورة PDF')}</span>
        </button>

        <button
          type="button"
          onClick={onSendInquiry}
          disabled={inquirySent}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:bg-emerald-50 disabled:border-emerald-200 disabled:text-emerald-800 px-3.5 py-2.5 text-xs font-bold text-slate-700 transition"
        >
          {inquirySent ? (
            <>
              <Check className="size-3.5 text-emerald-600" />
              <span>{t3(lang, 'Query sent', 'Anfrage gesendet', 'تم الإرسال')}</span>
            </>
          ) : (
            <>
              <HelpCircle className="size-3.5 text-slate-500" />
              <span>{t3(lang, 'Question on invoice', 'Rückfrage stellen', 'استفسار')}</span>
            </>
          )}
        </button>
      </div>

      <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
        <ShieldAlert className="size-4 shrink-0 text-slate-400" />
        <span>
          {t3(
            lang,
            'Payment status is updated exclusively by FinTax accounting.',
            'Der Zahlungsstatus wird ausschließlich durch FinTax aktualisiert.',
            'يتم تحديث حالة الدفع حصرياً بواسطة محاسبة FinTax.',
          )}
        </span>
      </div>
    </div>
  );
}