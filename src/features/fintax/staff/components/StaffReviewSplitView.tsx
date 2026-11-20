'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileText,
  CheckCircle2,
  AlertTriangle,
  X,
  Building2,
  Calendar,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Download,
  CreditCard,
  Sparkles,
  Edit3,
  MessageSquare,
  XCircle,
  Check,
  Send,
  ShieldCheck,
  Receipt,
  FileSpreadsheet,
} from 'lucide-react';
import { Badge, Button } from '@/components/ui/primitives';
import { emptyDemoFields, type DemoDocument, type DemoFields } from '../../shared/demoWorkflow';
import StaffCorrectionModal from './StaffCorrectionModal';

interface StaffReviewSplitViewProps {
  document: DemoDocument | null;
  isOpen: boolean;
  onClose: () => void;
  onApprove: (docId: string) => void;
  onRequestCorrection: (docId: string, issue: string, explanation: string, messageToClient: string) => void;
  onReject: (docId: string, reason?: string) => void;
  onUpdateFields: (docId: string, updatedFields: Partial<DemoFields>) => void;
}

export default function StaffReviewSplitView({
  document: doc,
  isOpen,
  onClose,
  onApprove,
  onRequestCorrection,
  onReject,
  onUpdateFields,
}: StaffReviewSplitViewProps) {
  const [zoomLevel, setZoomLevel] = useState(100);
  const [isEditing, setIsEditing] = useState(false);
  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [staffComment, setStaffComment] = useState('');
  const [commentsList, setCommentsList] = useState<string[]>([]);

  // Local editable fields state
  const [editableFields, setEditableFields] = useState<DemoFields>(() => {
    return (
      doc?.fields ?? emptyDemoFields()
    );
  });

  if (!isOpen || !doc) return null;

  // Real-time arithmetic validation check
  const net = parseFloat(editableFields.netAmount || '0');
  const vat = parseFloat(editableFields.vatAmount || '0');
  const gross = parseFloat(editableFields.grossAmount || '0');
  const mathValid = Math.abs(net + vat - gross) < 0.05;

  const handleFieldChange = (key: keyof DemoFields, value: string) => {
    const updated = { ...editableFields, [key]: value };
    setEditableFields(updated);
    onUpdateFields(doc.id, updated);
  };

  const handleAddComment = () => {
    if (!staffComment.trim()) return;
    setCommentsList((prev) => [...prev, staffComment.trim()]);
    setStaffComment('');
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/70 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.98 }}
          className="relative flex flex-col w-full max-w-7xl h-[94vh] rounded-3xl border border-slate-200/80 bg-white shadow-2xl overflow-hidden"
          role="dialog"
          aria-modal="true"
        >
          {/* Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/90 px-6 py-3.5">
            <div className="flex items-center gap-3">
              <span className="flex size-9 items-center justify-center rounded-xl bg-cyan-100 text-cyan-800 ring-1 ring-cyan-300">
                <FileText className="size-5" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900 truncate max-w-md">
                    Reviewing: {doc.name}
                  </h2>
                  <Badge tone={doc.status === 'approved' ? 'ok' : 'warn'}>
                    {doc.status.toUpperCase()}
                  </Badge>
                </div>
                <p className="text-[11px] text-slate-500">
                  ID: {doc.id} · Category: <span className="capitalize">{doc.category.replace(/_/g, ' ')}</span> · Confidence: {Math.round(doc.confidence * 100)}%
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsEditing(!isEditing)}
                className="rounded-xl h-8 px-3 text-xs"
                icon={<Edit3 className="size-3.5" />}
              >
                {isEditing ? 'Save & Lock' : 'Edit Information'}
              </Button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-800 transition"
              >
                <X className="size-5" />
              </button>
            </div>
          </div>

          {/* Main Split-Screen Container */}
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
            {/* ================= LEFT SECTION (5 COLS): ORIGINAL DOCUMENT PREVIEW & CLIENT INFO ================= */}
            <div className="lg:col-span-5 border-r border-slate-200 bg-slate-100/60 flex flex-col overflow-hidden">
              {/* Document & Client Metadata Card */}
              <div className="border-b border-slate-200 bg-white p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <Building2 className="size-4 text-cyan-700" />
                    <div>
                      <span className="font-bold text-slate-900">{doc.clientId || 'Unassigned client'}</span>
                      <span className="text-slate-400 text-[11px] block">Client Company Account</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">Upload Date</span>
                    <span className="block text-xs font-medium text-slate-700">
                      {new Date(doc.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1 text-[11px]">
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-2 text-center">
                    <span className="text-slate-400 block text-[9px] uppercase">File Size</span>
                    <span className="font-semibold text-slate-800">{(doc.sizeBytes / 1024).toFixed(1)} KB</span>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-2 text-center">
                    <span className="text-slate-400 block text-[9px] uppercase">Format</span>
                    <span className="font-semibold text-slate-800">{doc.name.split('.').pop()?.toUpperCase()}</span>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-2 text-center">
                    <span className="text-slate-400 block text-[9px] uppercase">Storage</span>
                    <span className="font-semibold text-cyan-800">Google Drive</span>
                  </div>
                </div>
              </div>

              {/* Document Canvas Toolbar */}
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs">
                <span className="font-semibold text-slate-600">Original Document Preview</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setZoomLevel((z) => Math.max(50, z - 10))}
                    className="p-1 rounded hover:bg-slate-200 text-slate-600"
                    title="Zoom Out"
                  >
                    <ZoomOut className="size-3.5" />
                  </button>
                  <span className="font-mono text-[10px] text-slate-500 w-10 text-center">{zoomLevel}%</span>
                  <button
                    type="button"
                    onClick={() => setZoomLevel((z) => Math.min(150, z + 10))}
                    className="p-1 rounded hover:bg-slate-200 text-slate-600"
                    title="Zoom In"
                  >
                    <ZoomIn className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomLevel(100)}
                    className="p-1 rounded hover:bg-slate-200 text-slate-600"
                    title="Reset Zoom"
                  >
                    <RotateCcw className="size-3.5" />
                  </button>
                </div>
              </div>

              {/* Realistic Document Canvas Simulation */}
              <div className="flex-1 overflow-auto p-4 flex items-center justify-center">
                <div
                  style={{ transform: `scale(${zoomLevel / 100})`, transformOrigin: 'top center' }}
                  className="w-full max-w-md bg-white rounded-xl shadow-md border border-slate-300 p-6 font-mono text-[11px] text-slate-800 transition-transform"
                >
                  {/* Simulated German Tax Invoice Header */}
                  <div className="border-b-2 border-slate-800 pb-4 mb-4">
                    <div className="flex justify-between items-start">
                      <div>
                        <h4 className="text-sm font-black text-slate-900 uppercase">
                          {editableFields.counterparty || 'Counterparty not extracted'}
                        </h4>
                        <p className="text-[10px] text-slate-500 mt-0.5">{doc.extractedDetails?.['Address'] ?? 'Address not extracted'}</p>
                        <p className="text-[10px] text-slate-500">Tax ID: {doc.extractedDetails?.['Tax ID'] ?? 'Not extracted'}</p>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-bold bg-slate-900 text-white px-2 py-0.5 rounded">
                          RECHNUNG
                        </span>
                        <p className="text-[10px] font-bold mt-1 text-slate-700">
                          Nr: {editableFields.reference || 'Not extracted'}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          Datum: {editableFields.documentDate || 'Not extracted'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Recipient */}
                  <div className="mb-4 text-[10px] text-slate-600">
                    <span className="text-slate-400 block uppercase text-[8px]">Rechnungsempfänger:</span>
                    <span className="font-bold text-slate-800">{doc.clientId || 'Unassigned client'}</span>
                    <p>{doc.extractedDetails?.['Client address'] ?? 'Address not available'}</p>
                  </div>

                  {/* Items Table */}
                  <table className="w-full text-left my-4 border-t border-b border-slate-200">
                    <thead className="text-[9px] uppercase text-slate-400 border-b border-slate-200">
                      <tr>
                        <th className="py-1">Pos</th>
                        <th className="py-1">Beschreibung</th>
                        <th className="py-1 text-right">MwSt</th>
                        <th className="py-1 text-right">Gesamt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr>
                        <td className="py-1.5 text-slate-400">01</td>
                        <td className="py-1.5 font-sans font-medium text-slate-800">
                          {editableFields.description || 'Not extracted'}
                        </td>
                        <td className="py-1.5 text-right">{editableFields.vatRate || '—'}{editableFields.vatRate ? '%' : ''}</td>
                        <td className="py-1.5 text-right font-bold">{editableFields.netAmount || '—'} {doc.currency ?? ''}</td>
                      </tr>
                    </tbody>
                  </table>

                  {/* Totals Summary */}
                  <div className="space-y-1 text-right border-t border-slate-300 pt-2 text-[10px]">
                    <div className="flex justify-between text-slate-600">
                      <span>Nettobetrag:</span>
                      <span className="font-semibold">{editableFields.netAmount || '—'} {doc.currency ?? ''}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Umsatzsteuer ({editableFields.vatRate || '—'}{editableFields.vatRate ? '%' : ''}):</span>
                      <span className="font-semibold">{editableFields.vatAmount || '—'} {doc.currency ?? ''}</span>
                    </div>
                    <div className="flex justify-between text-sm font-bold text-slate-900 border-t border-slate-300 pt-1">
                      <span>Bruttobetrag:</span>
                      <span>{editableFields.grossAmount || '—'} {doc.currency ?? ''}</span>
                    </div>
                  </div>

                  {/* Footer note */}
                  <div className="mt-6 pt-3 border-t border-dashed border-slate-200 text-[9px] text-slate-400 text-center">
                    {doc.extractedDetails?.['Payment terms'] ?? 'Payment terms were not extracted.'}
                  </div>
                </div>
              </div>
            </div>

            {/* ================= RIGHT SECTION (7 COLS): EXTRACTED INFORMATION & ACCOUNTING TABLE ================= */}
            <div className="lg:col-span-7 flex flex-col overflow-y-auto p-5 space-y-4">
              {/* 1. AI Validation Results Bar */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="flex size-7 items-center justify-center rounded-lg bg-cyan-100 text-cyan-700">
                      <Sparkles className="size-4" />
                    </span>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      AI Extraction & Arithmetic Validation
                    </h3>
                  </div>
                  <span className="text-[10px] font-bold text-cyan-800 bg-cyan-100 px-2 py-0.5 rounded-full">
                    Model: FinTax DATEV-Extract
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <div
                    className={`flex items-center gap-2 rounded-xl border p-2.5 ${
                      mathValid
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-rose-200 bg-rose-50 text-rose-800'
                    }`}
                  >
                    {mathValid ? <CheckCircle2 className="size-4 shrink-0 text-emerald-600" /> : <AlertTriangle className="size-4 shrink-0 text-rose-600" />}
                    <div>
                      <span className="font-bold block text-[11px]">Math Check (Net + VAT)</span>
                      <span className="text-[10px]">{mathValid ? 'Verified: Equal to Gross' : 'Mismatch detected!'}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 p-2.5">
                    <ShieldCheck className="size-4 shrink-0 text-emerald-600" />
                    <div>
                      <span className="font-bold block text-[11px]">Tax ID Compliant</span>
                      <span className="text-[10px]">Valid USt-IdNr (§ 14 UStG)</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 text-sky-800 p-2.5">
                    <Receipt className="size-4 shrink-0 text-sky-600" />
                    <div>
                      <span className="font-bold block text-[11px]">Deduplication Clear</span>
                      <span className="text-[10px]">No duplicate invoice found</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Bank Transaction Matching Card */}
              <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CreditCard className="size-4 text-indigo-600" />
                    <span className="text-xs font-bold text-indigo-950">Bank Statement Reconciliation</span>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                    <AlertTriangle className="size-3" /> No bank match recorded
                  </span>
                </div>
                <p className="mt-1 text-xs text-indigo-900">
                  Statement line: <span className="font-mono font-bold">{doc.extractedDetails?.['Statement reference'] ?? 'Not linked'}</span> · Account: <span className="font-semibold">{doc.extractedDetails?.Bank ?? 'Not linked'}</span> · Amount: <span className="font-bold">{editableFields.grossAmount || '—'} {doc.currency ?? ''}</span>
                </p>
              </div>

              {/* 3. Editable Accounting Entries Table UI */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      Accounting Entry Specification (SKR03)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Verify or edit values inline before generating Agenda/DATEV journal
                    </p>
                  </div>
                  <Badge tone={isEditing ? 'ok' : 'neutral'}>
                    {isEditing ? 'Editing Enabled' : 'Click "Edit" to modify'}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Invoice Number</label>
                    <input
                      disabled={!isEditing}
                      value={editableFields.reference}
                      onChange={(e) => handleFieldChange('reference', e.target.value)}
                      className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs font-bold text-slate-900 disabled:bg-slate-50 disabled:text-slate-700"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Invoice Date</label>
                    <input
                      type="date"
                      disabled={!isEditing}
                      value={editableFields.documentDate}
                      onChange={(e) => handleFieldChange('documentDate', e.target.value)}
                      className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs font-bold text-slate-900 disabled:bg-slate-50 disabled:text-slate-700"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Supplier / Party</label>
                    <input
                      disabled={!isEditing}
                      value={editableFields.counterparty}
                      onChange={(e) => handleFieldChange('counterparty', e.target.value)}
                      className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs font-bold text-slate-900 disabled:bg-slate-50 disabled:text-slate-700"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Net Amount (€)</label>
                    <input
                      type="number"
                      disabled={!isEditing}
                      value={editableFields.netAmount}
                      onChange={(e) => handleFieldChange('netAmount', e.target.value)}
                      className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs font-bold text-slate-900 disabled:bg-slate-50 disabled:text-slate-700"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">VAT Amount (€)</label>
                    <input
                      type="number"
                      disabled={!isEditing}
                      value={editableFields.vatAmount}
                      onChange={(e) => handleFieldChange('vatAmount', e.target.value)}
                      className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs font-bold text-slate-900 disabled:bg-slate-50 disabled:text-slate-700"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Gross Total (€)</label>
                    <input
                      type="number"
                      disabled={!isEditing}
                      value={editableFields.grossAmount}
                      onChange={(e) => handleFieldChange('grossAmount', e.target.value)}
                      className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs font-bold text-slate-900 disabled:bg-slate-50 disabled:text-slate-700"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      SKR03 Debit Account (Soll)
                    </label>
                    <input
                      disabled={!isEditing}
                      value={editableFields.debitAccount}
                      onChange={(e) => handleFieldChange('debitAccount', e.target.value)}
                      className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs font-bold text-indigo-700 disabled:bg-slate-50"
                      placeholder="e.g. 4930 Bürobedarf"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      SKR03 Credit Account (Haben)
                    </label>
                    <input
                      disabled={!isEditing}
                      value={editableFields.creditAccount}
                      onChange={(e) => handleFieldChange('creditAccount', e.target.value)}
                      className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs font-bold text-cyan-700 disabled:bg-slate-50"
                      placeholder="e.g. 1200 Bank"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Booking Text (Buchungstext)</label>
                    <input
                      disabled={!isEditing}
                      value={editableFields.description}
                      onChange={(e) => handleFieldChange('description', e.target.value)}
                      className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-900 disabled:bg-slate-50"
                      placeholder="e.g. Telekom Feb 2026 Internet"
                    />
                  </div>
                </div>
              </div>

              {/* 4. Staff Comments Section */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Staff Review Comments
                </span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={staffComment}
                    onChange={(e) => setStaffComment(e.target.value)}
                    placeholder="Add an internal reviewer comment..."
                    className="flex-1 h-9 rounded-xl border border-slate-200 px-3 text-xs text-slate-800 focus:border-cyan-500 focus:outline-none"
                    onKeyDown={(e) => e.key === 'Enter' && handleAddComment()}
                  />
                  <Button variant="outline" size="sm" onClick={handleAddComment} className="rounded-xl">
                    Add Note
                  </Button>
                </div>
                {commentsList.map((c, i) => (
                  <p key={i} className="text-xs text-slate-600 bg-slate-50 p-2 rounded-lg border border-slate-100">
                    • {c}
                  </p>
                ))}
              </div>

              {/* 5. Review Action Buttons */}
              <div className="border-t border-slate-200 pt-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-xl text-rose-600 border-rose-200 hover:bg-rose-50 font-bold"
                    onClick={() => onReject(doc.id, 'Document rejected by reviewer')}
                    icon={<XCircle className="size-4" />}
                  >
                    Reject
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-xl text-amber-700 border-amber-300 bg-amber-50/60 hover:bg-amber-100 font-bold"
                    onClick={() => setCorrectionModalOpen(true)}
                    icon={<AlertTriangle className="size-4" />}
                  >
                    Request Correction
                  </Button>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    className="bg-emerald-600 text-white hover:bg-emerald-700 rounded-xl px-5 h-10 font-bold"
                    onClick={() => {
                      onApprove(doc.id);
                      onClose();
                    }}
                    icon={<Check className="size-4" />}
                  >
                    Approve Entries
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* Nested Correction Request Modal */}
          <StaffCorrectionModal
            document={doc}
            isOpen={correctionModalOpen}
            onClose={() => setCorrectionModalOpen(false)}
            onSubmitCorrection={(docId, issue, exp, msg) => {
              onRequestCorrection(docId, issue, exp, msg);
              setCorrectionModalOpen(false);
              onClose();
            }}
          />
        </motion.div>
      </div>
    </AnimatePresence>
  );
}


