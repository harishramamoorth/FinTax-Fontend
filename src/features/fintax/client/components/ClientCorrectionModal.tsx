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
  MessageSquare,
} from 'lucide-react';
import type { DemoDocument } from '../../shared/demoWorkflow';
import { Badge, Button } from '@/components/ui/primitives';

interface ClientCorrectionModalProps {
  document: DemoDocument | null;
  isOpen: boolean;
  onClose: () => void;
  onReplaceDocument: (documentId: string, newFile: File, clientNote?: string) => void;
}

export default function ClientCorrectionModal({
  document: doc,
  isOpen,
  onClose,
  onReplaceDocument,
}: ClientCorrectionModalProps) {
  const [activeTab, setActiveTab] = useState<'details' | 'preview' | 'replace' | 'history'>('details');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [clientNote, setClientNote] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen || !doc) return null;

  const documentDate = doc.fields?.documentDate || doc.createdAt;
  const monthName = new Date(documentDate).toLocaleString('en-US', { month: 'long', year: 'numeric' }).toUpperCase();
  const detectedIssue = doc.clientRequest?.reason || doc.validationWarnings?.[0] || 'The VAT amount does not match the invoice information.';
  const staffExplanation = doc.note || 'Our accounting team detected a discrepancy between the stated net and gross amounts. Please re-upload the correct revised invoice.';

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

  const handleSubmitReplacement = () => {
    if (!selectedFile) return;
    setSubmitting(true);
    setTimeout(() => {
      onReplaceDocument(doc.id, selectedFile, clientNote);
      setSubmitting(false);
      setSelectedFile(null);
      setClientNote('');
      onClose();
    }, 600);
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 10 }}
          className="relative flex flex-col w-full max-w-2xl max-h-[90vh] overflow-hidden rounded-2xl border border-rose-200 bg-white shadow-2xl"
          role="dialog"
          aria-modal="true"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-rose-100 bg-rose-50/70 px-4 py-3 sm:px-5 sm:py-4">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <span className="flex size-8 sm:size-9 items-center justify-center rounded-xl bg-rose-100 text-rose-700 ring-1 ring-rose-300 shrink-0">
                <ShieldAlert className="size-4 sm:size-5" />
              </span>
              <div className="min-w-0">
                <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-rose-700">
                  ACTION REQUIRED – {monthName}
                </span>
                <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate max-w-[200px] sm:max-w-md">
                  Correction Needed: {doc.name}
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700 transition shrink-0"
            >
              <X className="size-5" />
            </button>
          </div>

          {/* Navigation Tabs - Horizontally Scrollable on Mobile */}
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-none border-b border-slate-200 bg-slate-50/60 px-3 sm:px-5 shrink-0">
            {[
              { id: 'details', label: 'View Issue & Instructions', icon: AlertTriangle },
              { id: 'preview', label: 'Original Document', icon: Eye },
              { id: 'replace', label: 'Upload Corrected File', icon: Upload },
              { id: 'history', label: 'Version History', icon: History },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id as any)}
                className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 border-b-2 px-3 py-2.5 sm:py-3 text-xs font-semibold transition-all ${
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
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {activeTab === 'details' && (
              <div className="space-y-4">
                {/* Detected Issue Banner */}
                <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="size-5 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-rose-800">
                        Detected Issue
                      </h4>
                      <p className="mt-1 text-sm font-semibold text-rose-950">
                        {detectedIssue}
                      </p>
                      <p className="mt-1 text-xs text-rose-700 leading-relaxed">
                        {staffExplanation}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Metadata summary */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                    <span className="text-[10px] font-medium uppercase text-slate-400">Document Type</span>
                    <p className="mt-0.5 text-xs font-semibold text-slate-800 capitalize">
                      {doc.category.replace(/_/g, ' ')}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                    <span className="text-[10px] font-medium uppercase text-slate-400">Supplier / Party</span>
                    <p className="mt-0.5 text-xs font-semibold text-slate-800 truncate">
                      {doc.fields.counterparty || 'Not specified'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                    <span className="text-[10px] font-medium uppercase text-slate-400">Stated Gross Total</span>
                    <p className="mt-0.5 text-xs font-semibold text-slate-800">
                      €{doc.fields.grossAmount || '0.00'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-sky-200 bg-sky-50/60 p-4">
                  <div>
                    <h5 className="text-xs font-bold text-sky-900">Ready to replace with corrected file?</h5>
                    <p className="text-[11px] text-sky-700 mt-0.5">
                      Upload the corrected invoice to send it directly back to staff review.
                    </p>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    className="bg-[#0B7F99] text-white hover:bg-[#096B82] rounded-xl font-bold"
                    onClick={() => setActiveTab('replace')}
                    icon={<ArrowRight className="size-3.5" />}
                  >
                    Proceed to Upload
                  </Button>
                </div>
              </div>
            )}

            {activeTab === 'preview' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Original Document Preview: {doc.name}</span>
                  <Badge tone="warn">Original with Discrepancy</Badge>
                </div>
                {/* Visual Document Canvas Simulation */}
                <div className="min-h-[280px] rounded-xl border border-slate-300 bg-slate-100 p-4 shadow-inner flex flex-col justify-between font-mono">
                  <div className="border-b border-dashed border-slate-300 pb-3">
                    <div className="flex justify-between items-start">
                      <div>
                        <div className="text-xs font-bold text-slate-800 uppercase tracking-widest">
                          {doc.fields.counterparty || 'Supplier Invoice'}
                        </div>
                        <div className="text-[10px] text-slate-500">Date: {doc.fields.documentDate || '2026-10-15'}</div>
                        <div className="text-[10px] text-slate-500">Ref: {doc.fields.reference || doc.id}</div>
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
                      <span className="font-semibold">{doc.fields.description || 'Tax Invoice Goods/Services'}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Net Amount:</span>
                      <span className="font-semibold">€{doc.fields.netAmount || '100.00'}</span>
                    </div>
                    <div className="flex justify-between text-rose-700 bg-rose-50 px-1 py-0.5 rounded font-bold">
                      <span>VAT ({doc.fields.vatRate || '19'}%):</span>
                      <span>€{doc.fields.vatAmount || '15.00'} (Mismatch detected)</span>
                    </div>
                    <div className="flex justify-between text-slate-800 font-bold border-t border-slate-200 pt-1">
                      <span>Gross Total:</span>
                      <span>€{doc.fields.grossAmount || '119.00'}</span>
                    </div>
                  </div>

                  <div className="text-[10px] text-slate-400 text-center">
                    Original upload archived securely in Google Drive. Replacing will preserve this as Version 1.
                  </div>
                </div>
              </div>
            )}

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
                  className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center cursor-pointer transition-colors ${
                    dragOver
                      ? 'border-sky-500 bg-sky-50/70'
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
                  <div className="flex size-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-700 mb-2">
                    <Upload className="size-6" />
                  </div>
                  <p className="text-xs font-bold text-slate-800">
                    {selectedFile ? selectedFile.name : 'Drag & drop corrected file or browse'}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {selectedFile
                      ? `${(selectedFile.size / 1024).toFixed(1)} KB · Ready to replace`
                      : 'Supports PDF, JPG, PNG (Max 20MB)'}
                  </p>
                  {selectedFile && (
                    <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                      <CheckCircle2 className="size-3" /> File Selected
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Optional Note for Staff Reviewer
                  </label>
                  <textarea
                    rows={2}
                    value={clientNote}
                    onChange={(e) => setClientNote(e.target.value)}
                    placeholder="e.g., Re-uploaded with corrected VAT calculation from supplier."
                    className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800 placeholder-slate-400 focus:border-sky-500 focus:ring-1 focus:ring-sky-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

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
                        <span className="text-xs font-bold text-slate-800">Version 1 (Original)</span>
                        <Badge tone="bad">Correction Requested</Badge>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Uploaded on {new Date(doc.createdAt).toLocaleDateString()} · {doc.name}
                      </p>
                      <p className="text-[11px] text-rose-700 mt-1 bg-rose-50/80 p-2 rounded-lg border border-rose-100">
                        Issue flagged by staff: {detectedIssue}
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
          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/80 px-5 py-3">
            <Button variant="outline" size="sm" onClick={onClose} className="rounded-xl">
              Cancel
            </Button>
            {activeTab === 'replace' ? (
              <Button
                variant="primary"
                size="sm"
                className="bg-emerald-600 text-white hover:bg-emerald-700 rounded-xl"
                disabled={!selectedFile || submitting}
                onClick={handleSubmitReplacement}
                icon={<CheckCircle2 className="size-4" />}
              >
                {submitting ? 'Updating...' : 'Submit Corrected File'}
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                className="bg-rose-600 text-white hover:bg-rose-700 rounded-xl"
                onClick={() => setActiveTab('replace')}
                icon={<Upload className="size-4" />}
              >
                Replace Document
              </Button>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

