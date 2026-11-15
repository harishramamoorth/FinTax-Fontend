'use client';

import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ShieldCheck,
  Building2,
  Users,
  HardDrive,
  Cpu,
  Receipt,
  FolderOpen,
  ClipboardCheck,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  Download,
  ArrowDown,
  ArrowRight,
  RotateCw,
  Sparkles,
  Layers,
  Database,
  FileCheck,
  Check,
} from 'lucide-react';
import { Badge } from '@/components/ui/primitives';
import type { DemoDocument } from './demoWorkflow';

interface DocumentWorkflowArchitectureProps {
  documents?: DemoDocument[];
  onNavigateTab?: (tab: 'monitoring' | 'clients' | 'staff' | 'drive' | 'skr03') => void;
  onNavigateScreen?: (screen: string) => void;
}

export default function DocumentWorkflowArchitecture({
  documents = [],
  onNavigateTab,
  onNavigateScreen,
}: DocumentWorkflowArchitectureProps) {
  const reduceMotion = useReducedMotion();

  const processingCount = documents.filter((d) => d.status === 'processing').length;
  const reviewCount = documents.filter((d) => d.status === 'review').length;
  const actionRequiredCount = documents.filter((d) =>
    ['action_required', 'needs_information', 'rejected'].includes(d.status),
  ).length;
  const approvedCount = documents.filter((d) => d.status === 'approved').length;

  return (
    <div className="space-y-6 rounded-3xl border border-slate-200/90 bg-gradient-to-b from-white via-slate-50/50 to-white p-5 shadow-sm sm:p-7">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200">
              <Layers className="size-4" />
            </span>
            <span className="text-[11px] font-black uppercase tracking-wider text-indigo-700">
              System Architecture
            </span>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
              Live Pipeline
            </span>
          </div>
          <h2 className="mt-1 text-lg font-bold text-slate-900 sm:text-xl">
            FinTax Portal | Document Workflow Architecture
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            End-to-end processing pipeline from client intake and encrypted Google Drive vault to AI SKR03 extraction and Agenda-compatible CSV export.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Badge tone="ok">All Nodes Active</Badge>
        </div>
      </div>

      {/* STAGE 1: ADMIN PANEL */}
      <section aria-labelledby="wf-admin-lane" className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="grid size-6 place-items-center rounded-lg bg-indigo-100 text-indigo-700 font-bold text-xs">
              1
            </span>
            <h3 id="wf-admin-lane" className="text-xs font-black uppercase tracking-wider text-indigo-900">
              Admin Panel — Setup & Access Control
            </h3>
          </div>
          <span className="text-[10px] font-semibold text-slate-400">Security & Organization</span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onNavigateTab?.('clients')}
            className="group rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4 text-left transition hover:border-indigo-300 hover:bg-indigo-50 hover:shadow-xs"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                <Building2 className="size-3.5 text-indigo-600" />
                Create Clients and Staff
              </span>
              <ArrowRight className="size-3 text-indigo-400 opacity-0 group-hover:opacity-100 transition" />
            </div>
            <p className="mt-1 text-[11px] text-slate-600">
              Assign client login credentials, company workspace, and Advisor ID: 7 permissions.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab?.('skr03')}
            className="group rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4 text-left transition hover:border-indigo-300 hover:bg-indigo-50 hover:shadow-xs"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                <FileSpreadsheet className="size-3.5 text-indigo-600" />
                Configure Google Drive + AI & SKR03
              </span>
              <ArrowRight className="size-3 text-indigo-400 opacity-0 group-hover:opacity-100 transition" />
            </div>
            <p className="mt-1 text-[11px] text-slate-600">
              Map SKR03 accounts, revenue rules, tax keys, and Agenda CSV export formatting.
            </p>
          </button>
        </div>
      </section>

      {/* Down Connector */}
      <div className="flex justify-center items-center gap-2 py-1 text-slate-400 text-xs font-bold">
        <ArrowDown className="size-4 animate-bounce text-indigo-500" />
        <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Provisioned to Client</span>
      </div>

      {/* STAGE 2: CLIENT PANEL */}
      <section aria-labelledby="wf-client-lane" className="space-y-3 rounded-2xl border border-cyan-200/90 bg-cyan-50/20 p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="grid size-6 place-items-center rounded-lg bg-cyan-600 text-white font-bold text-xs">
              2
            </span>
            <h3 id="wf-client-lane" className="text-xs font-black uppercase tracking-wider text-cyan-950">
              Client Panel — Intake & Reporting Period
            </h3>
          </div>
          <span className="rounded-full bg-cyan-100 px-2 py-0.5 text-[10px] font-bold text-cyan-800">
            Client Self-Service
          </span>
        </div>

        <div className="rounded-xl border border-cyan-200/60 bg-white p-3 text-center shadow-xs">
          <p className="text-xs font-bold text-slate-900">
            Sign In &rarr; Select Company, Financial Year (e.g. 2026–2027) & Month (e.g. October 2026)
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Monthly accounting periods allow granular document tracking and submission sign-off.
          </p>
        </div>

        {/* 4 Document Categories */}
        <div className="pt-1">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Choose Document Section & Upload
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {/* Category 1 */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Building2 className="size-3.5 text-slate-600" />
                  Formation
                </span>
                <span className="text-[9px] font-bold uppercase bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                  Store Only
                </span>
              </div>
              <p className="text-[10px] text-slate-500 leading-tight">
                ID / Passport, Commercial register extract, Articles of association, Tax number, Bank details.
              </p>
            </div>

            {/* Category 2 */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Users className="size-3.5 text-slate-600" />
                  Payrolls
                </span>
                <span className="text-[9px] font-bold uppercase bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                  Store Only
                </span>
              </div>
              <p className="text-[10px] text-slate-500 leading-tight">
                Payroll documents, Sick notes, Timesheets, New employees, Departures, Leave / time off.
              </p>
            </div>

            {/* Category 3 */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <FolderOpen className="size-3.5 text-slate-600" />
                  Other Documents
                </span>
                <span className="text-[9px] font-bold uppercase bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                  Store Only
                </span>
              </div>
              <p className="text-[10px] text-slate-500 leading-tight">
                Letters from authorities, Contracts, Lease agreements, Official correspondence.
              </p>
            </div>

            {/* Category 4 */}
            <div className="rounded-xl border-2 border-cyan-500 bg-cyan-50/50 p-3 shadow-xs ring-2 ring-cyan-200/50">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-black text-cyan-950 flex items-center gap-1.5">
                  <Receipt className="size-3.5 text-cyan-700" />
                  Financial Documents
                </span>
                <span className="text-[9px] font-black uppercase bg-cyan-700 text-white px-1.5 py-0.5 rounded">
                  OCR & AI Pipeline
                </span>
              </div>
              <p className="text-[10px] text-cyan-900 font-medium leading-tight">
                Tax Invoices (Incoming / Outgoing), Bank Statements, Cash receipts, Fuel & meal vouchers.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* STAGE 3: STORAGE ROUTING & GOOGLE DRIVE */}
      <section aria-labelledby="wf-storage-lane" className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="grid size-6 place-items-center rounded-lg bg-sky-600 text-white font-bold text-xs">
              3
            </span>
            <h3 id="wf-storage-lane" className="text-xs font-black uppercase tracking-wider text-sky-950">
              Google Drive Storage Routing — Storage-Only vs AI Processing
            </h3>
          </div>
          <span className="text-[10px] font-semibold text-slate-400">Encrypted Cloud Vault</span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {/* Path A: Store only */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <HardDrive className="size-3.5 text-slate-500" />
                Google Drive · Storage Only
              </span>
              <span className="text-[10px] font-semibold text-slate-400">No conversion</span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Formation, Payroll, and Other Documents are encrypted and stored in client repository folders.
              No OCR extraction or accounting ledger entry required.
            </p>
            <div className="mt-2.5 rounded-lg bg-slate-50 px-2.5 py-1.5 font-mono text-[10px] text-slate-600 border border-slate-100">
              Drive/Clients/[Company]/[Category]/
            </div>
          </div>

          {/* Path B: Synchronize to AI */}
          <div className="rounded-2xl border-2 border-sky-300 bg-sky-50/30 p-4 shadow-xs">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-black text-sky-950 flex items-center gap-1.5">
                <Database className="size-3.5 text-sky-700" />
                Google Drive · Financial Originals
              </span>
              <span className="text-[10px] font-bold text-sky-700 bg-sky-100 px-1.5 py-0.5 rounded">
                Auto-Synced
              </span>
            </div>
            <p className="text-[11px] text-sky-950 leading-relaxed">
              Stores raw financial invoices and bank statements by <code>Client / Company / Year / Month</code>.
              Originals are immediately queued for OCR extraction and SKR03 proposals.
            </p>
            <div className="mt-2.5 rounded-lg bg-sky-100/60 px-2.5 py-1.5 font-mono text-[10px] text-sky-800 border border-sky-200">
              Drive/Clients/[Company]/2026/10/Financial/
            </div>
          </div>
        </div>
      </section>

      {/* Down Connector */}
      <div className="flex justify-center items-center gap-2 py-1 text-slate-400 text-xs font-bold">
        <ArrowDown className="size-4 animate-bounce text-sky-600" />
        <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Synchronize Original to Server</span>
      </div>

      {/* STAGE 4: SERVER + AI PROCESSING */}
      <section aria-labelledby="wf-ai-lane" className="space-y-3 rounded-2xl border border-violet-200/90 bg-violet-50/20 p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="grid size-6 place-items-center rounded-lg bg-violet-600 text-white font-bold text-xs">
              4
            </span>
            <h3 id="wf-ai-lane" className="text-xs font-black uppercase tracking-wider text-violet-950">
              Server + AI Processing Engine
            </h3>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800">
            <Sparkles className="size-3 text-violet-600" />
            OCR & SKR03 Model
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-violet-100 bg-white p-3.5 shadow-xs">
            <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Cpu className="size-3.5 text-violet-600" />
              Data Extraction & SKR03 Proposal
            </p>
            <p className="mt-1 text-[11px] text-slate-600 leading-relaxed">
              Extracts invoice number, invoice date, supplier, net amount, VAT percentage/amount, and gross amount.
              Proposes target SKR03 accounts (8400, 3400, 4930, etc.) based on supplier rules.
            </p>
          </div>

          <div className="rounded-xl border border-violet-100 bg-white p-3.5 shadow-xs">
            <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldCheck className="size-3.5 text-violet-600" />
              Validation & Double-Counting Checks
            </p>
            <p className="mt-1 text-[11px] text-slate-600 leading-relaxed">
              Validates amounts, dates, and duplicate invoices. Matches bank statement line items to uploaded invoices to prevent double-booking.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl bg-violet-100/60 px-3 py-2 text-xs text-violet-900">
          <span className="font-semibold">Queue Status: {processingCount} items processing</span>
          <span className="text-[11px] text-violet-700">Client sees: “Documents uploaded successfully. Review pending.”</span>
        </div>
      </section>

      {/* Down Connector */}
      <div className="flex justify-center items-center gap-2 py-1 text-slate-400 text-xs font-bold">
        <ArrowDown className="size-4 animate-bounce text-violet-600" />
        <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Deliver Draft Results to Staff</span>
      </div>

      {/* STAGE 5: STAFF PANEL & REVIEW DECISION */}
      <section aria-labelledby="wf-staff-lane" className="space-y-3 rounded-2xl border border-amber-200/90 bg-amber-50/20 p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="grid size-6 place-items-center rounded-lg bg-amber-600 text-white font-bold text-xs">
              5
            </span>
            <h3 id="wf-staff-lane" className="text-xs font-black uppercase tracking-wider text-amber-950">
              Staff Panel — Review & Approval Decision
            </h3>
          </div>
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
            {reviewCount} Documents Pending Review
          </span>
        </div>

        <div className="rounded-xl border border-amber-200/70 bg-white p-3 shadow-xs">
          <p className="text-xs font-bold text-slate-900">
            Side-by-Side Review: Original Document (Left) & Extracted SKR03 Entries (Right)
          </p>
          <p className="mt-0.5 text-[11px] text-slate-600">
            Staff verify invoice metadata, adjust accounts if necessary, and evaluate AI validation warnings.
          </p>
        </div>

        {/* Ready to Approve? Decision Branch */}
        <div className="rounded-xl border-2 border-dashed border-amber-300 bg-amber-50/80 p-3.5">
          <p className="text-center text-xs font-black uppercase tracking-wider text-amber-900 mb-2">
            Decision Point: Ready for Approval?
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {/* Branch: Correction Needed */}
            <div className="rounded-xl border border-rose-200 bg-white p-3 shadow-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-rose-800 flex items-center gap-1.5">
                  <AlertTriangle className="size-3.5 text-rose-600" />
                  Correction Needed
                </span>
                <span className="text-[9px] font-bold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded">
                  Action Required
                </span>
              </div>
              <p className="text-[10px] text-slate-600 leading-tight">
                Staff requests client correction or replacement. Client receives alert and replaces document.
                Status updates to &ldquo;Re-uploaded &ndash; Processing&rdquo; and loops back to review.
              </p>
            </div>

            {/* Branch: Approved */}
            <div className="rounded-xl border border-emerald-200 bg-white p-3 shadow-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                  <CheckCircle2 className="size-3.5 text-emerald-600" />
                  Entries Approved
                </span>
                <span className="text-[9px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                  Sign-Off
                </span>
              </div>
              <p className="text-[10px] text-slate-600 leading-tight">
                Staff confirms accounting entries and clicks &ldquo;Approve Entries&rdquo;. The monthly batch is locked and marked ready for Agenda export.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Down Connector */}
      <div className="flex justify-center items-center gap-2 py-1 text-slate-400 text-xs font-bold">
        <ArrowDown className="size-4 animate-bounce text-emerald-600" />
        <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Generate Agenda CSV & Archive</span>
      </div>

      {/* STAGE 6: AGENDA CSV EXPORT & DRIVE ARCHIVE & CLIENT DOWNLOAD */}
      <section aria-labelledby="wf-export-lane" className="space-y-3 rounded-2xl border border-emerald-200/90 bg-emerald-50/20 p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="grid size-6 place-items-center rounded-lg bg-emerald-600 text-white font-bold text-xs">
              6
            </span>
            <h3 id="wf-export-lane" className="text-xs font-black uppercase tracking-wider text-emerald-950">
              Agenda-Compatible CSV Export & Client Distribution
            </h3>
          </div>
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
            {approvedCount} Batches Exported
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-emerald-200 bg-white p-3 shadow-xs">
            <span className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
              <FileSpreadsheet className="size-3.5 text-emerald-600" />
              Agenda CSV Engine
            </span>
            <p className="mt-1 text-[10px] text-slate-600 leading-relaxed">
              Generates compliant Agenda CSV files formatted with standard SKR03 contra-accounts, tax codes, and booking text.
            </p>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-white p-3 shadow-xs">
            <span className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
              <HardDrive className="size-3.5 text-emerald-600" />
              Save to Google Drive
            </span>
            <p className="mt-1 text-[10px] text-slate-600 leading-relaxed">
              Saved automatically to <code>Drive/Clients/[Company]/[Year]/[Month]/SKR03/</code> as a versioned, approved export.
            </p>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-white p-3 shadow-xs">
            <span className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
              <Download className="size-3.5 text-emerald-600" />
              Client & Staff Download
            </span>
            <p className="mt-1 text-[10px] text-slate-600 leading-relaxed">
              Staff imports directly into Agenda. Clients view approval history and download finalized CSVs from the Client Panel.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

