'use client';

import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileText,
  Clock,
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  RotateCw,
  Search,
  Filter,
  Eye,
  Check,
  Building2,
  Calendar,
  X,
  UserCheck,
  ArrowUpDown,
  Download,
  Trash2,
} from 'lucide-react';
import { Badge, Button } from '@/components/ui/primitives';
import type { DemoDocument, DemoFields } from '../../shared/demoWorkflow';
import StaffReviewSplitView from './StaffReviewSplitView';
import StaffCorrectionModal from './StaffCorrectionModal';

interface StaffDocumentManagementTableProps {
  documents: DemoDocument[];
  onApproveDocument: (docId: string) => void;
  onRequestCorrection: (docId: string, issue: string, explanation: string, messageToClient: string) => void;
  onRejectDocument: (docId: string, reason?: string) => void;
  onUpdateFields: (docId: string, fields: Partial<DemoFields>) => void;
  onDeleteDocument?: (doc: DemoDocument) => void;
}

export default function StaffDocumentManagementTable({
  documents,
  onApproveDocument,
  onRequestCorrection,
  onRejectDocument,
  onUpdateFields,
  onDeleteDocument,
}: StaffDocumentManagementTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClientFilter, setSelectedClientFilter] = useState('all');
  const [selectedYearFilter, setSelectedYearFilter] = useState('all');
  const [selectedMonthFilter, setSelectedMonthFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const clientOptions = useMemo(() => [...new Set(documents.map((document) => document.clientId).filter((id): id is string => Boolean(id)))].sort(), [documents]);

  // Currently opened review document
  const [reviewingDoc, setReviewingDoc] = useState<DemoDocument | null>(null);
  const [correctionDoc, setCorrectionDoc] = useState<DemoDocument | null>(null);

  // 1. KPI Statistics Calculations
  const stats = useMemo(() => {
    const total = documents.length;
    const processing = documents.filter((d) => d.status === 'processing').length;
    const pendingReview = documents.filter((d) => d.status === 'review').length;
    const actionRequired = documents.filter((d) => d.status === 'action_required' || d.status === 'needs_information').length;
    const approved = documents.filter((d) => d.status === 'approved').length;
    const csvGenerated = approved; // in demo workflow, approved documents feed the generated CSVs

    return { total, processing, pendingReview, actionRequired, approved, csvGenerated };
  }, [documents]);

  // 2. Filtered Documents
  const filteredDocuments = useMemo(() => {
    return documents.filter((doc) => {
      // Search
      const matchesSearch =
        !searchQuery.trim() ||
        doc.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        doc.fields.counterparty?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        doc.fields.reference?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        doc.clientId?.toLowerCase().includes(searchQuery.toLowerCase());

      // Client filter
      const matchesClient =
        selectedClientFilter === 'all' || doc.clientId === selectedClientFilter;

      // Year filter
      const docDate = doc.fields.documentDate || doc.createdAt;
      const matchesYear =
        selectedYearFilter === 'all' || docDate.includes(selectedYearFilter);

      // Month filter
      const matchesMonth =
        selectedMonthFilter === 'all' || docDate.includes(selectedMonthFilter);

      // Status filter
      let matchesStatus = true;
      if (statusFilter === 'processing') matchesStatus = doc.status === 'processing';
      else if (statusFilter === 'pending_review') matchesStatus = doc.status === 'review';
      else if (statusFilter === 'action_required')
        matchesStatus = doc.status === 'action_required' || doc.status === 'needs_information';
      else if (statusFilter === 'approved') matchesStatus = doc.status === 'approved';

      return matchesSearch && matchesClient && matchesYear && matchesMonth && matchesStatus;
    });
  }, [documents, searchQuery, selectedClientFilter, selectedYearFilter, selectedMonthFilter, statusFilter]);

  return (
    <div className="space-y-5">
      {/* 1. Dashboard Statistics Cards (Requirement 4) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Documents', value: stats.total, icon: FileText, color: 'text-slate-700 bg-slate-100 ring-slate-200' },
          { label: 'Processing', value: stats.processing, icon: RotateCw, color: 'text-sky-700 bg-sky-100 ring-sky-200 animate-spin-slow' },
          { label: 'Pending Review', value: stats.pendingReview, icon: Clock, color: 'text-amber-700 bg-amber-100 ring-amber-200' },
          { label: 'Action Required', value: stats.actionRequired, icon: AlertTriangle, color: 'text-rose-700 bg-rose-100 ring-rose-200' },
          { label: 'Approved', value: stats.approved, icon: CheckCircle2, color: 'text-emerald-700 bg-emerald-100 ring-emerald-200' },
          { label: 'CSV Generated', value: stats.csvGenerated, icon: FileSpreadsheet, color: 'text-violet-700 bg-violet-100 ring-violet-200' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm flex flex-col justify-between"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {item.label}
                </span>
                <span className={`flex size-7 items-center justify-center rounded-lg ring-1 ${item.color}`}>
                  <Icon className="size-3.5" />
                </span>
              </div>
              <div className="mt-2">
                <span className="text-xl font-black text-slate-900">{item.value}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* 2. Filter Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[240px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by document name, client, reference, supplier..."
              className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50/60 pl-9 pr-4 text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:border-cyan-600 focus:outline-none"
            />
          </div>

          {/* Client Filter */}
          <select
            value={selectedClientFilter}
            onChange={(e) => setSelectedClientFilter(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 focus:border-cyan-600 focus:outline-none"
          >
            <option value="all">All Clients & Companies</option>
            {clientOptions.map((clientId) => (
              <option key={clientId} value={clientId}>
                {clientId}
              </option>
            ))}
          </select>

          {/* Year Filter */}
          <select
            value={selectedYearFilter}
            onChange={(e) => setSelectedYearFilter(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 focus:border-cyan-600 focus:outline-none"
          >
            <option value="all">All Financial Years</option>
            <option value="2026">Financial Year 2026–2027</option>
            <option value="2025">Financial Year 2025–2026</option>
          </select>

          {/* Month Filter */}
          <select
            value={selectedMonthFilter}
            onChange={(e) => setSelectedMonthFilter(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 focus:border-cyan-600 focus:outline-none"
          >
            <option value="all">All Months</option>
            <option value="-10-">October</option>
            <option value="-09-">September</option>
            <option value="-08-">August</option>
            <option value="-11-">November</option>
          </select>
        </div>

        {/* Status Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1">Status:</span>
          {[
            { id: 'all', label: `All (${documents.length})` },
            { id: 'pending_review', label: `Pending Review (${stats.pendingReview})` },
            { id: 'processing', label: `Processing (${stats.processing})` },
            { id: 'action_required', label: `Action Required (${stats.actionRequired})` },
            { id: 'approved', label: `Approved (${stats.approved})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                statusFilter === tab.id
                  ? 'bg-cyan-700 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3. Document Management Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Client & Company</th>
                <th className="px-4 py-3">Year / Month</th>
                <th className="px-4 py-3">Document Name</th>
                <th className="px-4 py-3">Upload Date</th>
                <th className="px-4 py-3">Processing Status</th>
                <th className="px-4 py-3">Review Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredDocuments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No documents found matching the selected filters.
                  </td>
                </tr>
              ) : (
                filteredDocuments.map((doc) => {
                  const clientName = doc.clientId || 'Unassigned client';
                  const companyName = doc.clientId || 'Unassigned';
                  const docDate = new Date(doc.fields.documentDate || doc.createdAt);
                  const monthName = docDate.toLocaleString('en-US', { month: 'short', year: 'numeric' });

                  return (
                    <tr key={doc.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3.5">
                        <div className="font-bold text-slate-900">{clientName}</div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-1">
                          <Building2 className="size-3" />
                          <span>{companyName}</span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="font-medium text-slate-800">{monthName}</div>
                        <div className="text-[10px] text-slate-400">FY 2026–2027</div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <FileText className="size-4 text-cyan-600 shrink-0" />
                          <div className="min-w-0 max-w-[200px]">
                            <p className="truncate font-semibold text-slate-900">{doc.name}</p>
                            <p className="text-[10px] text-slate-400">
                              {(doc.sizeBytes / 1024).toFixed(1)} KB · {doc.fields.counterparty || 'Vendor'}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <span className="text-slate-600 text-[11px]">
                          {new Date(doc.createdAt).toLocaleDateString()}
                        </span>
                      </td>

                      <td className="px-4 py-3.5">
                        {doc.status === 'processing' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700 ring-1 ring-sky-200">
                            <RotateCw className="size-2.5 animate-spin" />
                            AI Extracting
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                            <CheckCircle2 className="size-2.5" />
                            Processed
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        {doc.status === 'approved' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                            <CheckCircle2 className="size-3" /> Approved
                          </span>
                        ) : doc.status === 'action_required' || doc.status === 'needs_information' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 ring-1 ring-rose-200 animate-pulse">
                            <AlertTriangle className="size-3" /> Action Required
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 ring-1 ring-amber-200">
                            <Clock className="size-3" /> Pending Review
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="primary"
                            size="sm"
                            className="rounded-lg h-7 px-2.5 text-xs bg-cyan-700 text-white hover:bg-cyan-800"
                            onClick={() => setReviewingDoc(doc)}
                            icon={<Eye className="size-3" />}
                          >
                            Review
                          </Button>
                          {doc.status !== 'approved' && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="rounded-lg h-7 px-2 text-xs text-amber-700 border-amber-200 hover:bg-amber-50"
                              onClick={() => setCorrectionDoc(doc)}
                              title="Request client correction"
                            >
                              Correction
                            </Button>
                          )}
                          {onDeleteDocument && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="rounded-lg h-7 px-2 text-xs text-rose-700 border-rose-200 hover:bg-rose-50"
                              onClick={() => onDeleteDocument(doc)}
                              icon={<Trash2 className="size-3" />}
                              title="Delete document from Review Queue, Bookkeeping, Money Tracking, and Client Portal"
                            >
                              Delete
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

      {/* Split-Screen Review Modal */}
      <StaffReviewSplitView
        document={reviewingDoc}
        isOpen={Boolean(reviewingDoc)}
        onClose={() => setReviewingDoc(null)}
        onApprove={(docId) => onApproveDocument(docId)}
        onRequestCorrection={(docId, issue, exp, msg) => onRequestCorrection(docId, issue, exp, msg)}
        onReject={(docId, reason) => onRejectDocument(docId, reason)}
        onUpdateFields={(docId, updatedFields) => onUpdateFields(docId, updatedFields)}
      />

      {/* Direct Correction Request Modal */}
      <StaffCorrectionModal
        document={correctionDoc}
        isOpen={Boolean(correctionDoc)}
        onClose={() => setCorrectionDoc(null)}
        onSubmitCorrection={(docId, issue, exp, msg) => {
          onRequestCorrection(docId, issue, exp, msg);
          setCorrectionDoc(null);
        }}
      />
    </div>
  );
}

