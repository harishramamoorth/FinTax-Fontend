'use client';

import React, { useState, useRef, type DragEvent, type ChangeEvent } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertTriangle,
  Upload,
  FileText,
  FileCheck2,
  X,
  History,
  Eye,
  CheckCircle2,
  ArrowRight,
  ShieldAlert,
  Calendar,
  Building2,
  Receipt,
  MapPin,
  HelpCircle,
  Sparkles,
  Layers,
  FileSearch,
  Check,
  XCircle,
} from 'lucide-react';
import type { DemoDocument } from '../../shared/demoWorkflow';
import { Badge, Button } from '@/components/ui/primitives';
import { parseWarningIssues } from '@/services/paddleOcr';

interface ClientCorrectionModalProps {
  document: DemoDocument | null;
  isOpen: boolean;
  onClose: () => void;
  onReplaceDocument: (documentId: string, newFile: File, clientNote?: string) => void | Promise<void>;
}

export default function ClientCorrectionModal({
  document: doc,
  isOpen,
  onClose,
  onReplaceDocument,
}: ClientCorrectionModalProps) {
  const [activeTab, setActiveTab] = useState<'details' | 'where' | 'preview' | 'replace' | 'history'>('details');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [clientNote, setClientNote] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [activeHotspot, setActiveHotspot] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen || !doc) return null;

  const documentDate = doc.fields?.documentDate || doc.createdAt;
  const monthName = new Date(documentDate).toLocaleString('en-US', { month: 'long', year: 'numeric' }).toUpperCase();
  const rawIssue = doc.clientRequest?.reason || doc.validationWarnings?.[0] || doc.note || 'Missing required accounting fields or scan quality issue.';
  const parsedIssue = parseWarningIssues(rawIssue);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setSelectedFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
    }
  };

  const handleSubmitReplacement = async () => {
    if (!selectedFile) return;
    setSubmitting(true);
    try {
      await onReplaceDocument(doc.id, selectedFile, clientNote);
      setSelectedFile(null);
      setClientNote('');
      onClose();
    } catch (err) {
      console.error('Submit replacement error:', err);
    } finally {
      setSubmitting(false);
    }
  };

  // Standard mandatory German invoice fields required for DATEV & tax compliance
  const standardAccountingRequirements = [
    {
      id: 'document_date',
      label: 'Document Date (Belegdatum)',
      where: 'Top-right header near "Datum", "Rechnungsdatum", or "Date"',
      requirement: 'Full day, month, and year (e.g. 15.02.2026 or 2026-02-15). Ensure it is not cropped.',
      hotspotId: 2,
      isMissing: parsedIssue.missingFields.some((f) => f.toLowerCase().includes('date') || f.toLowerCase().includes('datum')),
    },
    {
      id: 'gross_amount',
      label: 'Total Gross Amount (Gesamtbetrag / Brutto)',
      where: 'Bottom summary table under "Gesamtbetrag (Brutto)", "Endbetrag EUR", or "Total Amount"',
      requirement: 'Final payable amount including currency. Must match invoice line items.',
      hotspotId: 4,
      isMissing: parsedIssue.missingFields.some((f) => f.toLowerCase().includes('amount') || f.toLowerCase().includes('brutto') || f.toLowerCase().includes('gross')),
    },
    {
      id: 'counterparty',
      label: 'Vendor / Issuer (Aussteller / Kreditor)',
      where: 'Top-left letterhead, company logo, or vendor company details block',
      requirement: 'Official registered corporate name (e.g. GmbH, AG, UG) and physical address.',
      hotspotId: 1,
      isMissing: parsedIssue.missingFields.some((f) => f.toLowerCase().includes('vendor') || f.toLowerCase().includes('aussteller') || f.toLowerCase().includes('supplier')),
    },
    {
      id: 'reference',
      label: 'Invoice / Ref Number (Rechnungs-Nr.)',
      where: 'Document header under "Rechnungs-Nr.", "Invoice #", or "Beleg-Nr."',
      requirement: 'Unique alphanumeric identifier issued by the supplier for auditing.',
      hotspotId: 2,
      isMissing: parsedIssue.missingFields.some((f) => f.toLowerCase().includes('invoice') || f.toLowerCase().includes('rechnung')),
    },
    {
      id: 'vat',
      label: 'VAT Rate & Breakdown (Umsatzsteuer 19% / 7%)',
      where: 'Tax summary table directly above the gross total',
      requirement: 'Separately stated tax percentage (e.g., 19% or 7% USt) and net amount.',
      hotspotId: 4,
      isMissing: parsedIssue.isVatMismatch || parsedIssue.missingFields.some((f) => f.toLowerCase().includes('vat') || f.toLowerCase().includes('mwst')),
    },
    {
      id: 'quality',
      label: 'Image & Scan Quality (Min. 300 DPI)',
      where: 'Entire document canvas',
      requirement: 'Flat, well-lit, sharp scan with all four corners visible. No heavy shadows or blurry text.',
      hotspotId: 3,
      isMissing: parsedIssue.isLowQuality,
    },
  ];

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 10 }}
          className="relative flex flex-col w-full max-w-3xl max-h-[92vh] overflow-hidden rounded-2xl border border-rose-200 bg-white shadow-2xl"
          role="dialog"
          aria-modal="true"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-rose-100 bg-rose-50/80 px-4 py-3 sm:px-5 sm:py-3.5">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <span className="flex size-8 sm:size-9 items-center justify-center rounded-xl bg-rose-100 text-rose-700 ring-1 ring-rose-300 shrink-0">
                <ShieldAlert className="size-4 sm:size-5" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-rose-700 bg-rose-100/80 px-2 py-0.5 rounded">
                    ACTION REQUIRED · {monthName}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">ID: {doc.id.slice(0, 12)}</span>
                </div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate max-w-[240px] sm:max-w-md">
                  Correction Needed: {doc.name}
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700 transition shrink-0"
              title="Close modal"
            >
              <X className="size-5" />
            </button>
          </div>

          {/* Navigation Tabs - Horizontally Scrollable on Mobile */}
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-none border-b border-slate-200 bg-slate-50/80 px-3 sm:px-5 shrink-0">
            {[
              { id: 'details', label: '1. What Is Required', icon: AlertTriangle },
              { id: 'where', label: '2. Where to Locate On Invoice', icon: MapPin },
              { id: 'replace', label: '3. Upload Corrected File', icon: Upload },
              { id: 'preview', label: 'Original Preview', icon: Eye },
              { id: 'history', label: 'Version History', icon: History },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id as any)}
                className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 border-b-2 px-3 py-2.5 sm:py-3 text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === id
                    ? 'border-rose-600 text-rose-700 bg-white font-bold'
                    : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
                }`}
              >
                <Icon className="size-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* Content Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {/* TAB 1: DETAILED ACTION REQUIRED & CHECKLIST */}
            {activeTab === 'details' && (
              <div className="space-y-4">
                {/* Detected Issue Banner */}
                <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4">
                  <div className="flex items-start gap-3">
                    <span className="flex size-7 items-center justify-center rounded-lg bg-rose-100 text-rose-700 shrink-0 mt-0.5">
                      <AlertTriangle className="size-4" />
                    </span>
                    <div className="space-y-1 min-w-0 flex-1">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-rose-800">
                        Issue Detected by FinTax Document Intelligence
                      </h4>
                      <p className="text-sm font-bold text-rose-950 leading-snug">
                        {parsedIssue.cleanMessage || rawIssue}
                      </p>
                      <p className="text-xs text-rose-700 leading-relaxed pt-0.5">
                        Please review the mandatory fields below. Once you locate the correct invoice or uncropped scan, click <strong>Upload Corrected File</strong> to submit your replacement.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Mandatory Fields Requirements Checklist */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h5 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                      <FileCheck2 className="size-3.5 text-slate-500" />
                      Mandatory Accounting Details Breakdown
                    </h5>
                    <span className="text-[11px] text-slate-500">§ 14 German VAT Act (UStG) Compliance</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {standardAccountingRequirements.map((req) => (
                      <div
                        key={req.id}
                        className={`rounded-xl border p-3 transition-all ${
                          req.isMissing
                            ? 'border-rose-300 bg-rose-50/60 ring-1 ring-rose-200'
                            : 'border-slate-200 bg-slate-50/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {req.isMissing ? (
                              <XCircle className="size-4 text-rose-600 shrink-0" />
                            ) : (
                              <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
                            )}
                            <span className={`text-xs font-bold truncate ${req.isMissing ? 'text-rose-950' : 'text-slate-800'}`}>
                              {req.label}
                            </span>
                          </div>
                          {req.isMissing ? (
                            <span className="shrink-0 rounded-full bg-rose-200 text-rose-800 text-[10px] font-bold px-2 py-0.5">
                              Missing ⚠️
                            </span>
                          ) : (
                            <span className="shrink-0 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-semibold px-2 py-0.5">
                              Detected ✓
                            </span>
                          )}
                        </div>

                        <div className="mt-2 space-y-1 text-[11px]">
                          <p className="text-slate-600 flex items-start gap-1">
                            <MapPin className="size-3 text-indigo-500 shrink-0 mt-0.5" />
                            <span><strong>Where on document:</strong> {req.where}</span>
                          </p>
                          <p className="text-slate-500 pl-4 leading-relaxed">
                            {req.requirement}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Direct Action Link */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50/80 to-sky-50/80 p-4 shadow-2xs">
                  <div>
                    <h5 className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                      <Sparkles className="size-3.5 text-indigo-600" />
                      Ready to submit your revised document?
                    </h5>
                    <p className="text-[11px] text-indigo-700 mt-0.5">
                      Switch to the upload tab or view the annotated invoice diagram to verify exact field placements.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-xl font-semibold text-xs border-indigo-200 text-indigo-800 hover:bg-white"
                      onClick={() => setActiveTab('where')}
                      icon={<MapPin className="size-3.5" />}
                    >
                      View Blueprint
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      className="bg-[#0B7F99] text-white hover:bg-[#096B82] rounded-xl font-bold text-xs"
                      onClick={() => setActiveTab('replace')}
                      icon={<ArrowRight className="size-3.5" />}
                    >
                      Proceed to Upload
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: VISUAL INVOICE BLUEPRINT / WHERE TO LOCATE */}
            {activeTab === 'where' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 text-xs text-indigo-900 leading-relaxed">
                  <p className="font-semibold">
                    📍 Where to locate mandatory fields on standard German business invoices:
                  </p>
                  <p className="text-[11px] text-indigo-700 mt-0.5">
                    Click any numbered zone below to highlight what the FinTax AI OCR engine extracts from that position.
                  </p>
                </div>

                {/* Simulated Interactive Invoice Blueprint */}
                <div className="rounded-2xl border border-slate-300 bg-white p-4 sm:p-5 shadow-xs font-sans space-y-4">
                  {/* Top Row: Vendor & Date */}
                  <div className="flex flex-col sm:flex-row justify-between items-start gap-4 pb-4 border-b border-dashed border-slate-200">
                    {/* Zone 1: Vendor Letterhead */}
                    <div
                      onClick={() => setActiveHotspot(1)}
                      className={`p-3 rounded-xl border-2 transition-all cursor-pointer flex-1 ${
                        activeHotspot === 1
                          ? 'border-indigo-500 bg-indigo-50/80 ring-2 ring-indigo-200'
                          : 'border-dashed border-slate-300 hover:border-slate-400 bg-slate-50/60'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="inline-flex size-5 items-center justify-center rounded-full bg-indigo-600 text-white text-[10px] font-bold">1</span>
                        <span className="text-[10px] font-bold uppercase text-indigo-700">Vendor Letterhead</span>
                      </div>
                      <p className="text-xs font-bold text-slate-900">Amazon Web Services EMEA SARL</p>
                      <p className="text-[10px] text-slate-500">38 Avenue John F. Kennedy, L-1855 Luxembourg</p>
                      <p className="text-[9px] text-slate-400 mt-1">USt-IdNr.: LU20260019</p>
                    </div>

                    {/* Zone 2: Date & Invoice Number */}
                    <div
                      onClick={() => setActiveHotspot(2)}
                      className={`p-3 rounded-xl border-2 transition-all cursor-pointer w-full sm:w-56 text-right ${
                        activeHotspot === 2
                          ? 'border-indigo-500 bg-indigo-50/80 ring-2 ring-indigo-200'
                          : 'border-dashed border-slate-300 hover:border-slate-400 bg-slate-50/60'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[10px] font-bold uppercase text-indigo-700">Date &amp; Ref</span>
                        <span className="inline-flex size-5 items-center justify-center rounded-full bg-indigo-600 text-white text-[10px] font-bold">2</span>
                      </div>
                      <p className="text-xs font-bold text-slate-900">Rechnung: INV-2026-9988</p>
                      <p className="text-[11px] font-semibold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded inline-block mt-0.5">
                        Belegdatum: 2026-02-20
                      </p>
                    </div>
                  </div>

                  {/* Zone 3: Line Items Table */}
                  <div
                    onClick={() => setActiveHotspot(3)}
                    className={`p-3 rounded-xl border-2 transition-all cursor-pointer ${
                      activeHotspot === 3
                        ? 'border-indigo-500 bg-indigo-50/80 ring-2 ring-indigo-200'
                        : 'border-dashed border-slate-300 hover:border-slate-400 bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex size-5 items-center justify-center rounded-full bg-indigo-600 text-white text-[10px] font-bold">3</span>
                        <span className="text-xs font-bold text-slate-800">Services &amp; Line Items</span>
                      </div>
                      <span className="text-[10px] text-slate-500">Service Period: February 2026</span>
                    </div>
                    <div className="text-[11px] divide-y divide-slate-100 bg-white rounded-lg p-2 border border-slate-100">
                      <div className="flex justify-between py-1 text-slate-700">
                        <span>Dedicated Cloud Infrastructure &amp; Kubernetes Cluster</span>
                        <span className="font-mono">1.000,00 €</span>
                      </div>
                    </div>
                  </div>

                  {/* Zone 4: VAT Breakdown & Gross Total */}
                  <div className="flex justify-end">
                    <div
                      onClick={() => setActiveHotspot(4)}
                      className={`p-3 rounded-xl border-2 transition-all cursor-pointer w-full sm:w-72 ${
                        activeHotspot === 4
                          ? 'border-indigo-500 bg-indigo-50/80 ring-2 ring-indigo-200'
                          : 'border-dashed border-slate-300 hover:border-slate-400 bg-slate-50/60'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="inline-flex size-5 items-center justify-center rounded-full bg-indigo-600 text-white text-[10px] font-bold">4</span>
                        <span className="text-[10px] font-bold uppercase text-indigo-700">Tax &amp; Gross Total</span>
                      </div>
                      <div className="space-y-1 text-xs">
                        <div className="flex justify-between text-slate-600">
                          <span>Nettobetrag:</span>
                          <span className="font-mono">1.000,00 €</span>
                        </div>
                        <div className="flex justify-between text-slate-700">
                          <span>19% Umsatzsteuer:</span>
                          <span className="font-mono font-semibold">190,00 €</span>
                        </div>
                        <div className="flex justify-between text-sm font-bold text-slate-900 border-t border-slate-200 pt-1">
                          <span>Gesamtbetrag (Brutto):</span>
                          <span className="font-mono text-emerald-700">1.190,00 €</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Zone 5: Bank Details & Tax Number */}
                  <div
                    onClick={() => setActiveHotspot(5)}
                    className={`p-2.5 rounded-xl border transition-all cursor-pointer text-center text-[10px] text-slate-500 ${
                      activeHotspot === 5
                        ? 'border-indigo-500 bg-indigo-50/80 ring-1 ring-indigo-200'
                        : 'border-dashed border-slate-200 bg-slate-50/40'
                    }`}
                  >
                    <span className="inline-flex size-4 items-center justify-center rounded-full bg-indigo-600 text-white text-[9px] font-bold mr-1">5</span>
                    Bankverbindung: Deutsche Bank AG · IBAN: DE33 5001 0517 9988 7766 55 · BIC: DEUTDEDDXXX · Steuernummer: 045/228/11902
                  </div>
                </div>

                {/* Hotspot details explanation */}
                {activeHotspot && (
                  <div className="rounded-xl border border-indigo-300 bg-indigo-50 p-3 text-xs text-indigo-950 flex items-start gap-2 animate-fadeIn">
                    <Sparkles className="size-4 text-indigo-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">
                        Zone {activeHotspot} Explanation:
                      </p>
                      <p className="text-[11px] text-indigo-800 mt-0.5">
                        {activeHotspot === 1 && 'Ensure the vendor name and company suffix (GmbH, AG, UG) are fully visible and not clipped by scanners.'}
                        {activeHotspot === 2 && 'The invoice date must clearly state day, month, and year. OCR needs a recognizable date format (e.g. DD.MM.YYYY).'}
                        {activeHotspot === 3 && 'Line items describe the goods or tax deductible services provided during the billing cycle.'}
                        {activeHotspot === 4 && 'The total gross amount must equal the net plus VAT. OCR cross-validates 1.000 + 190 = 1.190 € automatically.'}
                        {activeHotspot === 5 && 'Payment IBAN and tax registration numbers guarantee legal validity under German fiscal law.'}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: UPLOAD CORRECTED FILE */}
            {activeTab === 'replace' && (
              <div className="space-y-4">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center cursor-pointer transition-colors ${
                    dragOver
                      ? 'border-[#0B7F99] bg-sky-50'
                      : selectedFile
                      ? 'border-emerald-500 bg-emerald-50/40'
                      : 'border-slate-300 bg-slate-50/50 hover:border-slate-400 hover:bg-slate-50'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="hidden"
                    accept=".pdf,.png,.jpg,.jpeg,.webp"
                    onChange={handleFileChange}
                  />
                  <div
                    className={`flex size-14 items-center justify-center rounded-2xl mb-3 shadow-xs ${
                      selectedFile ? 'bg-emerald-100 text-emerald-700' : 'bg-sky-100 text-[#0B7F99]'
                    }`}
                  >
                    {selectedFile ? <FileCheck2 className="size-7" /> : <Upload className="size-7" />}
                  </div>
                  <p className="text-sm font-bold text-slate-800">
                    {selectedFile ? selectedFile.name : 'Drag & drop your corrected invoice here, or browse files'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {selectedFile
                      ? `${(selectedFile.size / 1024).toFixed(1)} KB · Ready to replace "${doc.name}"`
                      : 'Supports PDF, PNG, JPG, WEBP (Max 20MB) · Recommended resolution: 300 DPI'}
                  </p>
                  {selectedFile && (
                    <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                      <CheckCircle2 className="size-3.5" /> Corrected Replacement File Selected
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Optional Note for Accounting Reviewer
                  </label>
                  <textarea
                    rows={2}
                    value={clientNote}
                    onChange={(e) => setClientNote(e.target.value)}
                    placeholder="e.g., Re-uploaded with uncropped Belegdatum and revised VAT calculation from vendor."
                    className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800 placeholder-slate-400 focus:border-[#0B7F99] focus:ring-1 focus:ring-[#0B7F99] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* TAB 4: ORIGINAL PREVIEW */}
            {activeTab === 'preview' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Original Document Preview: {doc.name}</span>
                  <Badge tone="warn">Original with Flagged Issue</Badge>
                </div>

                {doc.contentUrl ? (
                  <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-900 min-h-[360px] flex items-center justify-center">
                    {doc.name.toLowerCase().endsWith('.pdf') ? (
                      <iframe
                        src={doc.contentUrl}
                        title={doc.name}
                        className="w-full h-[400px] border-0"
                      />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={doc.contentUrl}
                        alt={doc.name}
                        className="max-h-[400px] object-contain"
                      />
                    )}
                  </div>
                ) : (
                  <div className="min-h-[280px] rounded-xl border border-slate-300 bg-slate-100 p-4 shadow-inner flex flex-col justify-between font-mono">
                    <div className="border-b border-dashed border-slate-300 pb-3">
                      <div className="flex justify-between items-start">
                        <div>
                          <div className="text-xs font-bold text-slate-800 uppercase tracking-widest">
                            {doc.fields?.counterparty || 'Supplier Invoice'}
                          </div>
                          <div className="text-[10px] text-slate-500">Date: {doc.fields?.documentDate || '2026-10-15'}</div>
                          <div className="text-[10px] text-slate-500">Ref: {doc.fields?.reference || doc.id}</div>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                            Discrepancy Flagged
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="my-4 py-3 bg-white/70 rounded-lg p-3 text-[11px] space-y-1">
                      <div className="flex justify-between text-slate-600">
                        <span>Description:</span>
                        <span className="font-semibold">{doc.fields?.description || 'Tax Invoice Goods/Services'}</span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Net Amount:</span>
                        <span className="font-semibold">€{doc.fields?.netAmount || '100.00'}</span>
                      </div>
                      <div className="flex justify-between text-rose-700 bg-rose-50 px-1 py-0.5 rounded font-bold">
                        <span>VAT ({doc.fields?.vatRate || '19'}%):</span>
                        <span>€{doc.fields?.vatAmount || '15.00'} (Mismatch detected)</span>
                      </div>
                      <div className="flex justify-between text-slate-800 font-bold border-t border-slate-200 pt-1">
                        <span>Gross Total:</span>
                        <span>€{doc.fields?.grossAmount || '119.00'}</span>
                      </div>
                    </div>

                    <div className="text-[10px] text-slate-400 text-center">
                      Original upload archived securely. Replacing will preserve this as Version 1.
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 5: VERSION HISTORY */}
            {activeTab === 'history' && (
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Document Version History
                </h4>
                <div className="relative border-l-2 border-slate-200 pl-4 ml-2 space-y-4">
                  {/* Version 1 */}
                  <div className="relative">
                    <span className="absolute -left-[21px] top-1 size-3 rounded-full bg-rose-500 ring-4 ring-white" />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-800">Version 1 (Current Flagged Record)</span>
                        <Badge tone="bad">Correction Required</Badge>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Uploaded on {new Date(doc.createdAt).toLocaleDateString()} · {doc.name}
                      </p>
                      <p className="text-[11px] text-rose-700 mt-1 bg-rose-50/80 p-2 rounded-lg border border-rose-100">
                        Issue flagged: {parsedIssue.cleanMessage || rawIssue}
                      </p>
                    </div>
                  </div>

                  {/* Previous versions if any */}
                  {doc.previousVersions?.map((v, i) => (
                    <div key={v.id || i} className="relative">
                      <span className="absolute -left-[21px] top-1 size-3 rounded-full bg-slate-400 ring-4 ring-white" />
                      <div>
                        <span className="text-xs font-bold text-slate-700">Archived Version {i + 2}</span>
                        <p className="text-[11px] text-slate-500">
                          {v.name} · {(v.sizeBytes / 1024).toFixed(1)} KB
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/80 px-4 py-3 sm:px-5">
            <Button variant="outline" size="sm" onClick={onClose} className="rounded-xl">
              Cancel
            </Button>
            {activeTab === 'replace' ? (
              <Button
                variant="primary"
                size="sm"
                className="bg-emerald-600 text-white hover:bg-emerald-700 rounded-xl font-bold"
                disabled={!selectedFile || submitting}
                onClick={handleSubmitReplacement}
                icon={<CheckCircle2 className="size-4" />}
              >
                {submitting ? 'Uploading Replacement...' : 'Submit Corrected File'}
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                className="bg-rose-600 text-white hover:bg-rose-700 rounded-xl font-bold"
                onClick={() => setActiveTab('replace')}
                icon={<Upload className="size-4" />}
              >
                Upload Corrected File
              </Button>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
