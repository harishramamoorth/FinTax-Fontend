'use client';

import React, { useState, useRef, type DragEvent } from 'react';
import { motion } from 'framer-motion';
import {
  UploadCloud,
  Building2,
  Users,
  FolderOpen,
  Receipt,
  CheckCircle2,
  Trash2,
  HardDrive,
  Cpu,
  ArrowRight,
  ArrowLeft,
  Check,
  Camera,
  Calendar,
} from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import type { DemoDocument, DemoCategory } from '../../shared/demoWorkflow';

export type UploadAreaId = 'formation' | 'payroll' | 'accounting' | 'correspondence';

export interface AreaDefinition {
  id: UploadAreaId;
  title: string;
  isStorageOnly: boolean;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  options: string[];
}

export const UPLOAD_AREAS: AreaDefinition[] = [
  {
    id: 'formation',
    title: 'Formation',
    isStorageOnly: true,
    description: 'One-time company setup, registry extracts, articles of association, and ID verification.',
    icon: Building2,
    options: [
      'ID card / Passport',
      'Business registration',
      'Commercial register extract',
      'Articles of association',
      'Tax number',
      'Bank details (IBAN)',
      'Social security documents',
      'Other',
    ],
  },
  {
    id: 'payroll',
    title: 'Payroll',
    isStorageOnly: true,
    description: 'Monthly payroll reports, sickness notes, timesheets, new hires, departures, and leave.',
    icon: Users,
    options: [
      'Payroll documents',
      'Sick notes',
      'Timesheets',
      'New employees',
      'Departures',
      'Leave / time off',
      'Other',
    ],
  },
  {
    id: 'accounting',
    title: 'Accounting',
    isStorageOnly: false,
    description: 'Statements, incoming/outgoing invoices, receipts, and fuel tickets for bookkeeping.',
    icon: Receipt,
    options: [
      'Bank statements',
      'Incoming invoices',
      'Outgoing invoices',
      'Cash receipts',
      'Business meal receipts',
      'Fuel receipts',
      'Other',
    ],
  },
  {
    id: 'correspondence',
    title: 'Correspondence',
    isStorageOnly: true,
    description: 'Letters, official notices from authorities, commercial contracts, and lease agreements.',
    icon: FolderOpen,
    options: [
      'Letters from authorities',
      'Contracts / lease agreements',
      'Other documents',
    ],
  },
];

export function optionToDemoCategory(area: UploadAreaId, option: string): DemoCategory {
  switch (option) {
    // Formation
    case 'ID card / Passport':
      return 'identity_document';
    case 'Business registration':
    case 'Articles of association':
    case 'Tax number':
    case 'Bank details (IBAN)':
      return 'company_formation';
    case 'Commercial register extract':
      return 'commercial_register';
    case 'Social security documents':
      return 'payroll';

    // Payroll
    case 'Payroll documents':
    case 'Leave / time off':
      return 'payroll';
    case 'Sick notes':
      return 'sick_note';
    case 'Timesheets':
      return 'timesheet';
    case 'New employees':
    case 'Departures':
      return 'employee_record';

    // Accounting
    case 'Bank statements':
      return 'bank_statement';
    case 'Incoming invoices':
      return 'purchase_invoice';
    case 'Outgoing invoices':
      return 'sales_invoice';
    case 'Cash receipts':
    case 'Business meal receipts':
    case 'Fuel receipts':
      return 'receipt';

    // Correspondence
    case 'Letters from authorities':
      return 'correspondence';
    case 'Contracts / lease agreements':
      return 'contract';
    case 'Other documents':
      return 'other_correspondence';

    default:
      return 'other';
  }
}

interface QueuedFile {
  id: string;
  file: File;
  name: string;
  sizeBytes: number;
  format: string;
  area: UploadAreaId;
  selectedOption: string;
}

interface ClientUploadInterfaceProps {
  companyName?: string;
  selectedMonth?: string;
  selectedYear?: string;
  initialArea?: UploadAreaId;
  onUploadSuccess?: (newDocs: Partial<DemoDocument>[]) => void;
  onGoToDashboard?: () => void;
  onGoToRegister?: (month?: string) => void;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function currentFinancialYear(): string {
  const now = new Date();
  const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
  return `${startYear}–${startYear + 1}`;
}

function monthsForFinancialYear(financialYear: string): string[] {
  const startYear = Number(financialYear.match(/^(\d{4})/)?.[1]);
  if (!Number.isFinite(startYear)) return [];
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(startYear, 3 + index, 1);
    return `${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`;
  });
}

export default function ClientUploadInterface({
  companyName = 'Your company',
  selectedMonth = `${MONTH_NAMES[new Date().getMonth()]} ${new Date().getFullYear()}`,
  selectedYear = currentFinancialYear(),
  initialArea = 'accounting',
  onUploadSuccess,
  onGoToDashboard,
  onGoToRegister,
}: ClientUploadInterfaceProps) {
  const [targetMonth, setTargetMonth] = useState<string>(selectedMonth);
  const [selectedArea, setSelectedArea] = useState<UploadAreaId>(initialArea);
  const [selectedOption, setSelectedOption] = useState<string>(() => {
    const defaultDef = UPLOAD_AREAS.find((a) => a.id === initialArea) ?? UPLOAD_AREAS[2];
    return defaultDef.options[0] ?? 'Incoming invoices';
  });
  const [queuedFiles, setQueuedFiles] = useState<QueuedFile[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadComplete, setUploadComplete] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const currentAreaDef = UPLOAD_AREAS.find((a) => a.id === selectedArea) ?? UPLOAD_AREAS[2];
  const uploadMonths = monthsForFinancialYear(selectedYear);

  const handleAreaChange = (areaId: UploadAreaId) => {
    setSelectedArea(areaId);
    const areaDef = UPLOAD_AREAS.find((a) => a.id === areaId);
    if (areaDef && areaDef.options.length > 0) {
      setSelectedOption(areaDef.options[0]);
    }
  };

  const handleFilesAdded = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const newItems: QueuedFile[] = Array.from(files).map((file) => {
      const extension = file.name.split('.').pop()?.toUpperCase() ?? 'FILE';
      return {
        id: `upload-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        file,
        name: file.name,
        sizeBytes: file.size,
        format: extension,
        area: selectedArea,
        selectedOption,
      };
    });
    setQueuedFiles((prev) => [...prev, ...newItems]);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    handleFilesAdded(e.dataTransfer.files);
  };

  const removeFile = (id: string) => {
    setQueuedFiles((prev) => prev.filter((f) => f.id !== id));
  };

  const updateFileOption = (id: string, newOption: string) => {
    setQueuedFiles((prev) =>
      prev.map((f) => (f.id === id ? { ...f, selectedOption: newOption } : f))
    );
  };

  const startUpload = () => {
    if (queuedFiles.length === 0) return;
    setUploading(true);
    setUploadProgress(10);

    const interval = setInterval(() => {
      setUploadProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          setUploading(false);
          setUploadComplete(true);

          // Convert to demo document objects for the central store
          const generatedDocs: Partial<DemoDocument>[] = queuedFiles.map((qf, i) => ({
              id: `DOC-NEW-${Date.now()}-${i}`,
              name: qf.name,
              category: optionToDemoCategory(qf.area, qf.selectedOption),
              area: qf.area,
              status: 'processing' as const,
              sample: false,
              confidence: 0,
              createdAt: new Date().toISOString(),
              sizeBytes: qf.sizeBytes,
              file: qf.file,
              note: `${targetMonth} · ${qf.selectedOption}`,
              fields: {
                documentDate: '',
                counterparty: '',
                reference: '',
                description: '',
                netAmount: '',
                vatRate: '',
                vatAmount: '',
                grossAmount: '',
                debitAccount: '',
                creditAccount: '',
              },
            }));

          onUploadSuccess?.(generatedDocs);
          return 100;
        }
        return prev + 25;
      });
    }, 200);
  };

  const resetUpload = () => {
    setQueuedFiles([]);
    setUploadComplete(false);
    setUploadProgress(0);
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Target Period Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-sm">
        <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          {onGoToDashboard && (
            <button
              type="button"
              onClick={onGoToDashboard}
              className="flex size-8 sm:size-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition shrink-0 mt-0.5 sm:mt-0"
              title="Back to Monthly Dashboard"
            >
              <ArrowLeft className="size-4" />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-700">
                Monthly Document Intake
              </span>
              <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-[10px] font-bold text-[#0B7F99]">
                4 Functional Areas
              </span>
            </div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 break-words leading-tight mt-0.5">
              Upload for {companyName} — {targetMonth}
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 leading-relaxed line-clamp-2 sm:line-clamp-none mt-0.5">
              Financial Year: {selectedYear} · Organized by functional area in your document register
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
          <div className="col-span-2 sm:col-span-1 sm:flex-initial min-w-0">
            <label htmlFor="upload-target-month-select" className="sr-only">Target Month</label>
            <select
              id="upload-target-month-select"
              value={targetMonth}
              onChange={(e) => setTargetMonth(e.target.value)}
              className="h-10 sm:h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 focus:border-[#0B7F99] focus:ring-1 focus:ring-[#0B7F99] focus:outline-none cursor-pointer"
            >
              {uploadMonths.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
          {onGoToRegister && (
            <button
              type="button"
              onClick={() => onGoToRegister(targetMonth)}
              className="min-w-0 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2 sm:px-3 h-10 sm:h-9 text-xs font-bold text-slate-700 hover:bg-slate-100 transition shadow-xs"
            >
              <FolderOpen className="size-3.5 text-slate-500" />
              <span className="truncate">Register</span>
            </button>
          )}
          {onGoToDashboard && (
            <button
              type="button"
              onClick={onGoToDashboard}
              className="min-w-0 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2 sm:px-3 h-10 sm:h-9 text-xs font-bold text-slate-700 hover:bg-slate-100 transition shadow-xs"
            >
              <Calendar className="size-3.5 text-slate-500" />
              <span>Monthly</span>
            </button>
          )}
        </div>
      </div>

      {uploadComplete ? (
        /* Customer-Facing 5-Step Confirmation Screen (Requirements 2 & 3) */
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm text-center max-w-2xl mx-auto space-y-6"
        >
          <div className="flex size-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 mx-auto ring-4 ring-emerald-50">
            <CheckCircle2 className="size-8" />
          </div>

          <div>
            <h3 className="text-lg font-bold text-slate-900">Documents uploaded successfully</h3>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">
              Your documents are being processed. You will be notified when the review is complete.
            </p>
          </div>

          {/* 5-Step Progress Roadmap */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 text-left mb-3">
              Processing Status Roadmap
            </h4>
            <div className="grid grid-cols-5 gap-1 sm:gap-2">
              {[
                { step: '1', label: 'Documents Uploaded', status: 'completed' },
                { step: '2', label: 'Processing', status: 'active' },
                { step: '3', label: 'Staff Review', status: 'upcoming' },
                { step: '4', label: 'Approved', status: 'upcoming' },
                { step: '5', label: 'CSV Available', status: 'upcoming' },
              ].map(({ step, label, status }) => (
                <div key={step} className="flex flex-col items-center text-center">
                  <div
                    className={`flex size-7 items-center justify-center rounded-full text-xs font-bold transition-all ${
                      status === 'completed'
                        ? 'bg-emerald-600 text-white'
                        : status === 'active'
                        ? 'bg-sky-600 text-white animate-pulse ring-4 ring-sky-100'
                        : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    {status === 'completed' ? '✓' : step}
                  </div>
                  <span
                    className={`mt-2 text-[10px] leading-tight font-medium ${
                      status === 'completed'
                        ? 'text-emerald-700 font-bold'
                        : status === 'active'
                        ? 'text-sky-800 font-bold'
                        : 'text-slate-400'
                    }`}
                  >
                    {label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={resetUpload}
              className="rounded-xl text-xs"
              icon={<UploadCloud className="size-4" />}
            >
              Upload Additional Files
            </Button>
            {onGoToRegister && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onGoToRegister(targetMonth)}
                className="rounded-xl text-xs text-sky-800 border-sky-200 hover:bg-sky-50 font-bold"
                icon={<FolderOpen className="size-4" />}
              >
                View in Document Register
              </Button>
            )}
            {onGoToDashboard && (
              <Button
                variant="primary"
                size="sm"
                onClick={onGoToDashboard}
                className="bg-[#0B7F99] text-white hover:bg-[#096B82] rounded-xl text-xs font-bold"
                icon={<ArrowRight className="size-4" />}
              >
                Go to Monthly Dashboard
              </Button>
            )}
          </div>
        </motion.div>
      ) : (
        /* Upload Form */
        <div className="space-y-6">
          {/* STEP 1: CHOOSE A DOCUMENT AREA */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-800">
                1. Choose a Document Area
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 pt-0.5">
              {UPLOAD_AREAS.map((area) => {
                const Icon = area.icon;
                const isSelected = selectedArea === area.id;

                return (
                  <button
                    key={area.id}
                    type="button"
                    onClick={() => handleAreaChange(area.id)}
                    className={`flex min-w-0 flex-col text-left rounded-2xl p-3 sm:p-4 transition-all cursor-pointer ${
                      isSelected
                        ? 'border-2 border-[#1E88E5] bg-[#F4F9FF] shadow-sm ring-1 ring-[#1E88E5]/30'
                        : 'border border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60 shadow-xs'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-2.5">
                      <span
                        className={`flex size-8 sm:size-9 items-center justify-center rounded-xl transition ${
                          isSelected ? 'bg-[#0B7F99] text-white shadow-xs' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        <Icon className="size-4 sm:size-4.5" />
                      </span>
                      {isSelected ? (
                        <span className="flex size-5 sm:size-6 items-center justify-center rounded-full bg-[#0B7F99] text-white shrink-0 shadow-xs">
                          <Check className="size-3 sm:size-3.5 stroke-[3]" />
                        </span>
                      ) : (
                        <span className="size-5 sm:size-6" />
                      )}
                    </div>
                    <div>
                      <h4 className="text-xs sm:text-base font-bold text-slate-900 leading-tight">
                        {area.title}
                      </h4>
                      <p className="mt-1 text-[11px] sm:text-xs text-slate-500 leading-relaxed line-clamp-2 sm:line-clamp-none">
                        {area.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* STEP 2: TYPE OF DOCUMENTS / OPTIONS */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-xs space-y-3">
            <div className="border-b border-slate-100 pb-2.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-800">
                2. Type of Documents ({currentAreaDef.title.toUpperCase()})
              </label>
              <p className="text-xs text-slate-500 mt-0.5">
                Select the document type for this upload batch
              </p>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-0.5">
              {currentAreaDef.options.map((option) => {
                const isSelected = selectedOption === option;

                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setSelectedOption(option)}
                    title={option}
                    className={`group flex min-w-0 items-center justify-between gap-1.5 rounded-xl border p-2 sm:p-3 text-left transition-all cursor-pointer min-h-[48px] ${
                      isSelected
                        ? 'border-2 border-[#1E88E5] bg-white text-slate-900 font-bold shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50/70'
                    }`}
                  >
                    <span className={`min-w-0 text-[11px] sm:text-sm leading-tight break-words ${isSelected ? 'font-bold text-slate-900' : 'font-medium text-slate-700'}`}>{option}</span>
                    <span
                      className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-all ${
                        isSelected
                          ? 'border-[#1E88E5] bg-transparent'
                          : 'border-slate-200 bg-transparent group-hover:border-slate-300'
                      }`}
                    >
                      {isSelected && <span className="size-2 rounded-full bg-[#1E88E5]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* STEP 3: DRAG & DROP UPLOAD ZONE */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
              3. Choose Files or Drop Them Here
            </label>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 sm:p-8 text-center cursor-pointer transition-all ${
                dragOver
                  ? 'border-sky-500 bg-sky-50/70 scale-[0.99]'
                  : 'border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50/50 shadow-sm'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.csv"
                onChange={(e) => handleFilesAdded(e.target.files)}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => handleFilesAdded(e.target.files)}
              />
              <div className="flex size-11 sm:size-14 items-center justify-center rounded-2xl bg-sky-50 text-sky-700 mb-2 sm:mb-3 ring-4 ring-sky-100/70">
                <UploadCloud className="size-5 sm:size-7" />
              </div>
              <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                Tap to choose files <span className="font-normal text-slate-500 hidden sm:inline">or drop them here</span>
              </h4>
              <p className="mt-1 text-[11px] sm:text-xs text-slate-500 max-w-md">
                PDF, photos, Word, Excel, CSV · Up to 20 MB · Multiple files enabled
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <span className="rounded-lg bg-sky-50 border border-sky-200 px-2.5 py-1 text-[11px] font-semibold text-sky-800 break-words text-center">
                  Tagging as: <span className="font-bold text-sky-900">{currentAreaDef.title}</span> &rarr; <span className="font-bold text-sky-900">{selectedOption}</span>
                </span>
              </div>
              <div className="mt-3 flex items-center justify-center gap-2 sm:hidden" onClick={(e) => e.stopPropagation()}>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-xl bg-[#0B7F99] text-white text-xs h-9"
                  icon={<UploadCloud className="size-3.5" />}
                >
                  Browse Files
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => cameraInputRef.current?.click()}
                  className="rounded-xl border-slate-300 text-slate-700 text-xs h-9"
                  icon={<Camera className="size-3.5 text-[#0B7F99]" />}
                >
                  Camera Scan
                </Button>
              </div>
            </div>
          </div>

          {/* STEP 4: SELECTED FILES QUEUE */}
          {queuedFiles.length > 0 && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Ready to Upload ({queuedFiles.length} file{queuedFiles.length > 1 ? 's' : ''})
                </span>
                <button
                  type="button"
                  onClick={() => setQueuedFiles([])}
                  className="text-xs text-rose-600 hover:text-rose-700 font-semibold"
                >
                  Clear All
                </button>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                {queuedFiles.map((qf) => {
                  const areaDef = UPLOAD_AREAS.find((a) => a.id === qf.area) ?? UPLOAD_AREAS[0];

                  return (
                    <div
                      key={qf.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3 shadow-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-[10px] font-bold text-slate-700 uppercase">
                          {qf.format}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-900 truncate">{qf.name}</p>
                          <div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-500">
                            <span>{(qf.sizeBytes / 1024).toFixed(1)} KB</span>
                            <span>·</span>
                            <select
                              value={qf.selectedOption}
                              onChange={(e) => updateFileOption(qf.id, e.target.value)}
                              className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700"
                            >
                              {areaDef.options.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeFile(qf.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                        title="Remove file before submission"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Upload Progress UI */}
              {uploading && (
                <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4 space-y-2">
                  <div className="flex justify-between text-xs font-bold text-sky-900">
                    <span>Uploading and queuing files for processing...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-sky-200">
                    <div
                      className="h-full bg-sky-600 transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Submit Button */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-2">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={uploading}
                  onClick={startUpload}
                  className="w-full sm:w-auto bg-[#0B7F99] text-white hover:bg-[#096B82] rounded-xl px-5 h-11 sm:h-10 text-sm font-bold shadow-md"
                  icon={<UploadCloud className="size-4" />}
                >
                  {uploading
                    ? 'Processing Upload...'
                    : `Upload & Submit ${queuedFiles.length} File${queuedFiles.length > 1 ? 's' : ''}`}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
