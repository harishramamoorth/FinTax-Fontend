'use client';

import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileSpreadsheet,
  Download,
  Eye,
  History,
  CheckCircle2,
  Calendar,
  Building2,
  UserCheck,
  X,
  FileCheck,
  ShieldCheck,
  FileText,
  Search,
  Filter,
  Check,
  ArrowDownToLine,
  Layers,
  ArrowLeft,
  ChevronDown,
} from 'lucide-react';
import { Badge, Button } from '@/components/ui/primitives';
import { usePortalLanguage, localizeMonthName } from '../../shared/portalLanguage';
import { t3 } from '../clientPageUtils';

export interface ApprovedCsvRecord {
  id: string;
  company: string;
  financialYear: string;
  month: string;
  csvFilename: string;
  approvalDate: string;
  approvedBy: string;
  exportStatus: 'Approved' | 'CSV Available';
  documentCount: number;
  totalGrossAmount: string;
  rows: {
    datum: string;
    belegfeld: string;
    konto: string;
    gegenkonto: string;
    buSchluessel: string;
    umsatz: string;
    buchungstext: string;
  }[];
  history: {
    step: string;
    at: string;
    actor: string;
    details: string;
  }[];
}

export const DEFAULT_APPROVED_CSV_RECORDS: ApprovedCsvRecord[] = [
  {
    id: 'csv-2026-10',
    company: 'Muster GmbH',
    financialYear: '2026–2027',
    month: 'October 2026',
    csvFilename: 'EXTF_Agenda_SKR03_2026_10_MusterGmbH.csv',
    approvalDate: '24.10.2026, 14:30',
    approvedBy: 'Steuerberater Dr. Weber',
    exportStatus: 'Approved',
    documentCount: 5,
    totalGrossAmount: '€ 18,450.20',
    rows: [
      { datum: '12.10.2026', belegfeld: 'RE-2026-881', konto: '8400', gegenkonto: '1200', buSchluessel: '', umsatz: '12450.00', buchungstext: 'Erträge Bürodienstleistung' },
      { datum: '15.10.2026', belegfeld: 'ER-4091', konto: '3400', gegenkonto: '1600', buSchluessel: '9', umsatz: '3200.50', buchungstext: 'Wareneingang Beratungsmaterial' },
      { datum: '18.10.2026', belegfeld: 'TF-102', konto: '4930', gegenkonto: '1200', buSchluessel: '', umsatz: '890.70', buchungstext: 'Bürobedarf Software SaaS' },
      { datum: '22.10.2026', belegfeld: 'BK-10', konto: '1200', gegenkonto: '1360', buSchluessel: '', umsatz: '1909.00', buchungstext: 'Geldtransit Bankkonto' },
    ],
    history: [
      { step: 'Documents Intake', at: '20.10.2026, 09:15', actor: 'Client Upload', details: '5 documents received for October' },
      { step: 'OCR & Arithmetic Audit', at: '21.10.2026, 11:00', actor: 'FinTax AI Engine', details: '100% tax rates validated (19% & 7% USt)' },
      { step: 'Advisor Sign-off', at: '24.10.2026, 14:30', actor: 'Steuerberater Dr. Weber', details: 'Agenda SKR03 format exported and locked' },
    ],
  },
  {
    id: 'csv-2026-09',
    company: 'Muster GmbH',
    financialYear: '2026–2027',
    month: 'September 2026',
    csvFilename: 'EXTF_Agenda_SKR03_2026_09_MusterGmbH.csv',
    approvalDate: '28.09.2026, 16:45',
    approvedBy: 'Steuerberater Dr. Weber',
    exportStatus: 'Approved',
    documentCount: 8,
    totalGrossAmount: '€ 24,190.50',
    rows: [
      { datum: '05.09.2026', belegfeld: 'RE-2026-790', konto: '8400', gegenkonto: '1200', buSchluessel: '', umsatz: '16800.00', buchungstext: 'Beratungshonorar Q3' },
      { datum: '14.09.2026', belegfeld: 'ER-3910', konto: '3400', gegenkonto: '1600', buSchluessel: '9', umsatz: '4500.00', buchungstext: 'Server- und Cloudkosten' },
      { datum: '21.09.2026', belegfeld: 'TF-088', konto: '4980', gegenkonto: '1200', buSchluessel: '', umsatz: '2890.50', buchungstext: 'Telekommunikation & Hosting' },
    ],
    history: [
      { step: 'Documents Intake', at: '18.09.2026, 10:00', actor: 'Client Upload', details: '8 documents received' },
      { step: 'Staff Review Complete', at: '25.09.2026, 15:20', actor: 'Lena M. (FinTax Staff)', details: 'Reconciliation complete' },
      { step: 'Advisor Export Approved', at: '28.09.2026, 16:45', actor: 'Steuerberater Dr. Weber', details: 'Approved for Agenda financial accounting' },
    ],
  },
  {
    id: 'csv-2026-08',
    company: 'Muster GmbH',
    financialYear: '2026–2027',
    month: 'August 2026',
    csvFilename: 'EXTF_Agenda_SKR03_2026_08_MusterGmbH.csv',
    approvalDate: '27.08.2026, 11:10',
    approvedBy: 'FinTax Quality Review',
    exportStatus: 'CSV Available',
    documentCount: 7,
    totalGrossAmount: '€ 19,820.00',
    rows: [
      { datum: '10.08.2026', belegfeld: 'RE-2026-701', konto: '8400', gegenkonto: '1200', buSchluessel: '', umsatz: '15200.00', buchungstext: 'Projektberatung August' },
      { datum: '19.08.2026', belegfeld: 'ER-3801', konto: '4210', gegenkonto: '1200', buSchluessel: '', umsatz: '4620.00', buchungstext: 'Büromiete & Nebenkosten' },
    ],
    history: [
      { step: 'Review Completed', at: '27.08.2026, 11:10', actor: 'FinTax Quality Review', details: 'Export generated and validated' },
    ],
  },
];

interface ClientApprovedCsvSectionProps {
  selectedCompany?: string;
  selectedYear?: string;
  onBack?: () => void;
  records?: ApprovedCsvRecord[];
}

export default function ClientApprovedCsvSection({
  selectedCompany,
  selectedYear,
  onBack,
  records = [],
}: ClientApprovedCsvSectionProps) {
  const [selectedMonthFilter, setSelectedMonthFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewingCsv, setViewingCsv] = useState<ApprovedCsvRecord | null>(null);
  const [viewingHistory, setViewingHistory] = useState<ApprovedCsvRecord | null>(null);
  const [downloadSuccessNotice, setDownloadSuccessNotice] = useState<string | null>(null);

  // Source records: use passed records if non-empty, otherwise use rich defaults adapted to selected company
  const portalLang = usePortalLanguage((state) => state.language) || 'en';
  const effectiveRecords = useMemo(() => {
    const base = records && records.length > 0 ? records : DEFAULT_APPROVED_CSV_RECORDS;
    if (!selectedCompany) return base;
    return base.map((r) => ({
      ...r,
      company: selectedCompany,
      financialYear: selectedYear || r.financialYear,
      csvFilename: r.csvFilename.replace('MusterGmbH', selectedCompany.replace(/[^a-zA-Z0-9]/g, '')),
    }));
  }, [records, selectedCompany, selectedYear]);

  // Filtered CSV records
  const filteredRecords = useMemo(() => {
    return effectiveRecords.filter((rec) => {
      if (selectedYear && rec.financialYear !== selectedYear) return false;
      if (selectedMonthFilter !== 'all' && rec.month !== selectedMonthFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesFile = rec.csvFilename.toLowerCase().includes(q);
        const matchesMonth = rec.month.toLowerCase().includes(q);
        const matchesApprover = rec.approvedBy.toLowerCase().includes(q);
        const matchesRows = rec.rows.some((r) => r.buchungstext.toLowerCase().includes(q) || r.belegfeld.toLowerCase().includes(q));
        if (!matchesFile && !matchesMonth && !matchesApprover && !matchesRows) {
          return false;
        }
      }
      return true;
    });
  }, [effectiveRecords, selectedYear, selectedMonthFilter, searchQuery]);

  const availableMonths = useMemo(
    () => [...new Set(effectiveRecords.map((record) => record.month))],
    [effectiveRecords],
  );

  const handleDownloadCsv = (record: ApprovedCsvRecord) => {
    // Generate valid RFC-4180 CSV text with Agenda SKR03 headers
    const header = 'Datum;Belegfeld 1;Konto;Gegenkonto;BU-Schlüssel;Umsatz;Buchungstext\n';
    const body = record.rows
      .map((r) => `${r.datum};${r.belegfeld};${r.konto};${r.gegenkonto};${r.buSchluessel};${r.umsatz};"${r.buchungstext}"`)
      .join('\n');
    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', record.csvFilename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setDownloadSuccessNotice(`Downloaded ${record.csvFilename} for ${localizeMonthName(record.month, portalLang)}`);
    setTimeout(() => setDownloadSuccessNotice(null), 4000);
  };

  return (
    <div className="space-y-4">
      {/* Download Alert Notice */}
      {downloadSuccessNotice && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5 text-xs font-semibold text-emerald-900 shadow-sm"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 text-emerald-600" />
            <span>{downloadSuccessNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setDownloadSuccessNotice(null)}
            className="rounded p-1 text-emerald-700 hover:bg-emerald-100"
          >
            <X className="size-3.5" />
          </button>
        </motion.div>
      )}

      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-sm">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="flex size-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition shrink-0 cursor-pointer active:scale-95"
              title={t3(portalLang, 'Back to Monthly Dashboard', 'Zurück zur Monatsübersicht', 'العودة إلى لوحة التحكم الشهرية')}
              aria-label={t3(portalLang, 'Back to Monthly Dashboard', 'Zurück zur Monatsübersicht', 'العودة إلى لوحة التحكم الشهرية')}
            >
              <ArrowLeft className="size-4" />
            </button>
          )}
          <span className="flex size-9 sm:size-10 items-center justify-center rounded-xl bg-sky-100 text-[#0B7F99] ring-1 ring-sky-200 shrink-0">
            <FileSpreadsheet className="size-4 sm:size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {t3(portalLang, 'Approved CSV exports', 'Freigegebene CSV-Exporte', 'ملفات CSV المعتمدة')}
              </h3>
              <Badge tone="ok">{effectiveRecords.length} {t3(portalLang, 'Available', 'Verfügbar', 'متاح')}</Badge>
            </div>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {t3(portalLang, `Review and download approved Agenda SKR03 exports for ${selectedCompany || 'this client'}.`, `Freigegebene Agenda-SKR03-Exporte für ${selectedCompany || 'diesen Mandanten'} einsehen und herunterladen.`, `راجع وحمّل ملفات تصدير Agenda SKR03 المعتمدة لـ ${selectedCompany || 'هذا العميل'}.`)}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 w-full sm:w-auto">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200 min-w-0 max-w-full">
            <Building2 className="size-3.5 text-slate-400 shrink-0" />
            <span className="truncate max-w-[140px] sm:max-w-none">{selectedCompany || 'Muster GmbH'}</span>
            <span className="text-slate-300 shrink-0">|</span>
            <Calendar className="size-3.5 text-slate-400 shrink-0" />
            <span className="shrink-0">{selectedYear || '2026–2027'}</span>
          </div>
          {onBack && (
            <Button
              variant="outline"
              size="sm"
              onClick={onBack}
              className="hidden sm:inline-flex rounded-xl text-xs shrink-0 font-bold"
              icon={<ArrowLeft className="size-3.5" />}
            >
              {t3(portalLang, 'Monthly Overview', 'Monatsübersicht', 'نظرة عامة شهرية')}
            </Button>
          )}
        </div>
      </div>

      {/* Quick Month Filter Chips */}
      <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
        <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1 shrink-0">{t3(portalLang, 'FILTER MONTH:', 'MONAT FILTERN:', 'تصفية الشهر:')}</span>
        {[
          { id: 'all', label: t3(portalLang, `All Months (${effectiveRecords.length})`, `Alle Monate (${effectiveRecords.length})`, `جميع الأشهر (${effectiveRecords.length})`) },
          ...availableMonths.map((month) => ({ id: month, label: localizeMonthName(month, portalLang) })),
        ].map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setSelectedMonthFilter(m.id)}
            className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer active:scale-95 ${
              selectedMonthFilter === m.id
                ? 'bg-slate-900 text-white shadow-xs font-bold'
                : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200 shadow-2xs'
            }`}
          >
            {m.label}
          </button>
        ))}
        {(searchQuery || selectedMonthFilter !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSelectedMonthFilter('all');
            }}
            className="text-xs font-bold text-rose-600 hover:text-rose-800 ml-1 shrink-0 whitespace-nowrap cursor-pointer"
          >
            {t3(portalLang, 'Clear Filters', 'Filter löschen', 'مسح الفلاتر')}
          </button>
        )}
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white p-3 sm:p-3.5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:flex-1">
          {/* Search Box */}
          <div className="relative w-full sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t3(portalLang, 'Search export filename, month, or details...', 'Dateiname, Monat oder Details suchen...', 'ابحث عن اسم الملف أو الشهر أو التفاصيل...')}
              className="h-9 sm:h-10 w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-8 pr-3 text-xs text-slate-800 placeholder-slate-400 focus:border-[#0B7F99] focus:bg-white focus:outline-none"
            />
          </div>

          {/* Month Filter Dropdown */}
          <div className="relative w-full sm:w-auto">
            <Calendar className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-slate-400" />
            <select
              value={selectedMonthFilter}
              onChange={(e) => setSelectedMonthFilter(e.target.value)}
              aria-label={t3(portalLang, 'Filter CSV by month', 'CSV nach Monat filtern', 'تصفية ملفات CSV حسب الشهر')}
              className="h-9 sm:h-10 w-full sm:w-auto appearance-none rounded-xl border border-slate-200 bg-white pl-8 pr-8 text-xs font-semibold text-slate-700 hover:border-slate-300 focus:border-[#0B7F99] focus:outline-none cursor-pointer"
            >
              <option value="all">{t3(portalLang, `All Months (${effectiveRecords.length})`, `Alle Monate (${effectiveRecords.length})`, `جميع الأشهر (${effectiveRecords.length})`)}</option>
              {availableMonths.map((month) => <option key={month} value={month}>{localizeMonthName(month, portalLang)}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 size-3.5 text-slate-400" />
          </div>
        </div>

        <div className="text-xs font-bold text-slate-500 shrink-0 text-right sm:text-left">
          {t3(portalLang, 'Showing', 'Angezeigt', 'عرض')} {filteredRecords.length} {t3(portalLang, 'of', 'von', 'من')} {effectiveRecords.length} {t3(portalLang, 'exports', 'Exporte', 'ملفات')}
        </div>
      </div>

      {/* CSV Records - Mobile Card View (< sm) */}
      <div className="block sm:hidden space-y-3">
        {filteredRecords.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <FileSpreadsheet className="mx-auto size-9 text-slate-300 mb-2" />
            <p className="text-xs font-bold text-slate-600">
              {effectiveRecords.length ? t3(portalLang, 'No exports match these filters', 'Keine Exporte entsprechen diesen Filtern', 'لا توجد ملفات تطابق هذه الفلاتر') : t3(portalLang, 'No approved CSV exports yet', 'Noch keine freigegebenen CSV-Exporte', 'لا توجد ملفات CSV معتمدة بعد')}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {effectiveRecords.length ? t3(portalLang, 'Try clearing your search or month filter.', 'Löschen Sie Ihre Suche oder den Monatsfilter.', 'جرّب مسح البحث أو تصفية الشهر.') : t3(portalLang, `Approved exports for ${selectedCompany || 'this client'} will appear here when available.`, `Freigegebene Exporte für ${selectedCompany || 'diesen Mandanten'} erscheinen hier, sobald verfügbar.`, `ستظهر هنا ملفات التصدير المعتمدة لـ ${selectedCompany || 'هذا العميل'} فور توفرها.`)}
            </p>
          </div>
        ) : (
          filteredRecords.map((rec) => {
            const canDownload = rec.exportStatus === 'Approved' || rec.exportStatus === 'CSV Available';
            return (
              <div
                key={rec.id}
                className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-2.5 transition-all"
              >
                {/* Header: Month & Status Badge */}
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-slate-900 truncate">{localizeMonthName(rec.month, portalLang)}</h4>
                    <p className="text-[11px] text-slate-400 truncate">{rec.company} · {rec.financialYear}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200 shrink-0">
                    <CheckCircle2 className="size-3 text-emerald-600" />
                    {rec.exportStatus === 'Approved' ? t3(portalLang, 'Approved', 'Freigegeben', 'معتمد') : t3(portalLang, 'CSV Available', 'CSV verfügbar', 'ملف CSV متاح')}
                  </span>
                </div>

                {/* Compact File & Metrics Strip */}
                <div className="flex items-center justify-between gap-2 rounded-xl bg-sky-50/70 p-2.5 border border-sky-100 text-xs">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <FileSpreadsheet className="size-4 text-[#0B7F99] shrink-0" />
                    <span className="font-mono text-[11px] font-bold text-slate-800 truncate">{rec.csvFilename}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 text-[11px]">
                    <span className="font-semibold text-slate-600">{rec.documentCount} {t3(portalLang, 'docs', 'Dokumente', 'مستندات')}</span>
                    <span className="text-slate-300">·</span>
                    <span className="font-bold text-slate-900">{rec.totalGrossAmount}</span>
                  </div>
                </div>

                {/* Approver & Date Footer */}
                <div className="flex items-center justify-between text-[11px] text-slate-500 px-0.5">
                  <span className="flex items-center gap-1 text-slate-600 truncate">
                    <UserCheck className="size-3 text-emerald-600 shrink-0" />
                    <span className="truncate">{rec.approvedBy}</span>
                  </span>
                  <span className="shrink-0 text-slate-400">{rec.approvalDate}</span>
                </div>

                {/* Action Buttons: Compact Row */}
                <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1 rounded-xl h-9 text-xs text-slate-700 justify-center font-bold"
                    onClick={() => setViewingCsv(rec)}
                    icon={<Eye className="size-3.5" />}
                  >
                    {t3(portalLang, 'View', 'Ansehen', 'عرض')}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-xl h-9 px-3 text-xs text-slate-700 justify-center font-semibold"
                    onClick={() => setViewingHistory(rec)}
                    icon={<History className="size-3.5" />}
                  >
                    {t3(portalLang, 'History', 'Verlauf', 'السجل')}
                  </Button>
                  {canDownload && (
                    <Button
                      variant="primary"
                      size="sm"
                      className="flex-1 rounded-xl h-9 text-xs bg-emerald-600 text-white hover:bg-emerald-700 justify-center shadow-xs font-bold"
                      onClick={() => handleDownloadCsv(rec)}
                      icon={<Download className="size-3.5" />}
                    >
                      {t3(portalLang, 'Download', 'Herunterladen', 'تنزيل')}
                    </Button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* CSV Records Table - Desktop (>= sm) */}
      <div className="hidden sm:block overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">{t3(portalLang, 'Month & Company', 'Monat & Unternehmen', 'الشهر والشركة')}</th>
                <th className="px-4 py-3">{t3(portalLang, 'CSV Filename', 'CSV-Dateiname', 'اسم ملف CSV')}</th>
                <th className="px-4 py-3">{t3(portalLang, 'Approval Date', 'Freigabedatum', 'تاريخ الاعتماد')}</th>
                <th className="px-4 py-3">{t3(portalLang, 'Approved By', 'Freigegeben von', 'معتمد من')}</th>
                <th className="px-4 py-3">{t3(portalLang, 'Export Status', 'Exportstatus', 'حالة التصدير')}</th>
                <th className="px-4 py-3 text-right">{t3(portalLang, 'Actions', 'Aktionen', 'الإجراءات')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center">
                    <FileSpreadsheet className="mx-auto size-9 text-slate-300 mb-2" />
                    <p className="text-xs font-bold text-slate-600">
                      {records.length ? t3(portalLang, 'No exports match these filters', 'Keine Exporte entsprechen diesen Filtern', 'لا توجد ملفات تطابق هذه الفلاتر') : t3(portalLang, 'No approved CSV exports yet', 'Noch keine freigegebenen CSV-Exporte', 'لا توجد ملفات CSV معتمدة بعد')}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {records.length ? t3(portalLang, 'Try clearing your search or month filter.', 'Löschen Sie Ihre Suche oder den Monatsfilter.', 'جرّب مسح البحث أو تصفية الشهر.') : t3(portalLang, `Approved exports for ${selectedCompany || 'this client'} will appear here when available.`, `Freigegebene Exporte für ${selectedCompany || 'diesen Mandanten'} erscheinen hier, sobald verfügbar.`, `ستظهر هنا ملفات التصدير المعتمدة لـ ${selectedCompany || 'هذا العميل'} فور توفرها.`)}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => {
                  const canDownload = rec.exportStatus === 'Approved' || rec.exportStatus === 'CSV Available';
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-4 py-3.5">
                        <div className="font-bold text-slate-900">{localizeMonthName(rec.month, portalLang)}</div>
                        <div className="text-[11px] text-slate-400">{rec.company} · {rec.financialYear}</div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-slate-800">
                          <FileSpreadsheet className="size-3.5 text-[#0B7F99] shrink-0" />
                          <span className="truncate max-w-[220px]">{rec.csvFilename}</span>
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {rec.documentCount} {t3(portalLang, 'documents', 'Dokumente', 'مستندات')} · {rec.totalGrossAmount} {t3(portalLang, 'total', 'Gesamt', 'الإجمالي')}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="text-slate-600">{rec.approvalDate}</span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1.5">
                          <UserCheck className="size-3.5 text-emerald-600" />
                          <span className="font-medium text-slate-800">{rec.approvedBy}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                          <CheckCircle2 className="size-3" />
                          {rec.exportStatus === 'Approved' ? t3(portalLang, 'Approved', 'Freigegeben', 'معتمد') : t3(portalLang, 'CSV Available', 'CSV verfügbar', 'ملف CSV متاح')}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            className="rounded-lg h-8 px-2.5 text-xs text-slate-600"
                            onClick={() => setViewingCsv(rec)}
                            icon={<Eye className="size-3" />}
                          >
                            {t3(portalLang, 'View CSV', 'CSV ansehen', 'عرض ملف CSV')}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="rounded-lg h-8 px-2.5 text-xs text-slate-600"
                            onClick={() => setViewingHistory(rec)}
                            icon={<History className="size-3" />}
                          >
                            {t3(portalLang, 'History', 'Verlauf', 'السجل')}
                          </Button>
                          {canDownload && (
                            <Button
                              variant="primary"
                              size="sm"
                              className="rounded-lg h-8 px-2.5 text-xs bg-emerald-600 text-white hover:bg-emerald-700 font-bold"
                              onClick={() => handleDownloadCsv(rec)}
                              icon={<Download className="size-3" />}
                            >
                              {t3(portalLang, 'Download', 'Herunterladen', 'تنزيل')}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* View CSV Modal Preview */}
      <AnimatePresence>
        {viewingCsv && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative flex flex-col w-full max-w-3xl max-h-[85vh] rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-8 items-center justify-center rounded-lg bg-sky-100 text-[#0B7F99]">
                    <FileSpreadsheet className="size-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{viewingCsv.csvFilename}</h3>
                    <p className="text-[11px] text-slate-500">Agenda / DATEV SKR03 Standardized Accounting Export</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingCsv(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="flex-1 overflow-auto p-4">
                <table className="w-full text-left font-mono text-[11px]">
                  <thead className="border-b border-slate-200 bg-slate-100/80 text-[10px] uppercase text-slate-600">
                    <tr>
                      <th className="p-2">Datum</th>
                      <th className="p-2">Belegfeld 1</th>
                      <th className="p-2">Konto</th>
                      <th className="p-2">Gegenkonto</th>
                      <th className="p-2">BU</th>
                      <th className="p-2 text-right">Umsatz (€)</th>
                      <th className="p-2">Buchungstext</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {viewingCsv.rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="p-2 text-slate-700">{row.datum}</td>
                        <td className="p-2 font-bold text-slate-900">{row.belegfeld}</td>
                        <td className="p-2 text-indigo-700">{row.konto}</td>
                        <td className="p-2 text-sky-700 font-semibold">{row.gegenkonto}</td>
                        <td className="p-2 text-slate-500">{row.buSchluessel}</td>
                        <td className="p-2 text-right font-bold text-slate-900">{row.umsatz}</td>
                        <td className="p-2 text-slate-600 font-sans">{row.buchungstext}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3">
                <span className="text-[11px] text-slate-500">
                  {t3(portalLang, 'Total Entries:', 'Gesamteinträge:', 'إجمالي المدخلات:')} {viewingCsv.rows.length} · Agenda SKR03
                </span>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setViewingCsv(null)} className="rounded-xl">
                    {t3(portalLang, 'Close', 'Schließen', 'إغلاق')}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    className="bg-emerald-600 text-white hover:bg-emerald-700 rounded-xl"
                    onClick={() => handleDownloadCsv(viewingCsv)}
                    icon={<Download className="size-3.5" />}
                  >
                    {t3(portalLang, 'Download CSV', 'CSV herunterladen', 'تنزيل ملف CSV')}
                  </Button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* View Approval History Modal */}
      <AnimatePresence>
        {viewingHistory && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative flex flex-col w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                    <ShieldCheck className="size-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{t3(portalLang, 'Approval & Workflow Audit Trail', 'Freigabe- und Workflow-Protokoll', 'سجل الاعتماد ومسار العمل')}</h3>
                    <p className="text-[11px] text-slate-500">{localizeMonthName(viewingHistory.month, portalLang)} · {viewingHistory.company}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingHistory(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <div className="relative border-l-2 border-slate-200 pl-4 ml-2 space-y-4">
                  {viewingHistory.history.map((h, i) => (
                    <div key={i} className="relative">
                      <span className="absolute -left-[21px] top-1 size-3 rounded-full bg-emerald-500 ring-4 ring-white" />
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-800">{h.step}</span>
                          <span className="text-[10px] text-slate-400">{h.at}</span>
                        </div>
                        <p className="text-[11px] font-semibold text-slate-600 mt-0.5">{h.actor}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5 bg-slate-50 p-2 rounded-lg border border-slate-100">
                          {h.details}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3">
                <Button variant="outline" size="sm" onClick={() => setViewingHistory(null)} className="rounded-xl">
                  Done
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
