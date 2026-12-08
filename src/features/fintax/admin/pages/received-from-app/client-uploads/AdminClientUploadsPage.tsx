'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  Building2,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  FolderOpen,
  Loader2,
  Mail,
  MessageSquareWarning,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import {
  deleteAccountingDriveFile,
  driveFileContentUrl,
  getAccountingDriveFiles,
  type DriveFile,
} from '@/services/driveFiles';
import { ensureLiveEventsConnected } from '@/services/liveEvents';
import type { DemoDocument } from '../../../../shared/demoWorkflow';
import {
  PORTAL_SYNC_EVENT,
  readClientSubmissions,
  type ClientPortalSubmission,
  type SyncArea,
} from '../../../../shared/portalSync';
import useAdminClientAccounts from '../../clients/useAdminClientAccounts';

export type ReceivedFromAppRoute =
  | 'uploads'
  | 'company-details'
  | 'contracts'
  | 'correspondence'
  | 'bookkeeping'
  | 'payroll'
  | 'review-queue';

export interface AdminClientUploadsPageProps {
  documents: DemoDocument[];
  onNavigateTab?: (route: ReceivedFromAppRoute, clientFolder?: string) => void;
  onOpenInvoices?: () => void;
}

type CategoryKey = 'stamm' | 'inv' | 'vert' | 'post' | 'fibu' | 'lohn';

interface CategoryTileMeta {
  key: CategoryKey;
  title: string;
  subtitle: string;
  route: ReceivedFromAppRoute;
  icon: React.ComponentType<{ className?: string }>;
  accentBg: string;
  accentText: string;
  borderHover: string;
}

const SIX_CLIENT_CATEGORIES: CategoryTileMeta[] = [
  {
    key: 'stamm',
    title: 'Company details',
    subtitle: 'Master data, IDs & power of attorney',
    route: 'company-details',
    icon: Building2,
    accentBg: 'bg-emerald-50 border-emerald-200',
    accentText: 'text-emerald-700',
    borderHover: 'hover:border-emerald-400',
  },
  {
    key: 'inv',
    title: 'Invoices from FinTax',
    subtitle: 'Outgoing billing & payment status',
    route: 'review-queue',
    icon: Receipt,
    accentBg: 'bg-indigo-50 border-indigo-200',
    accentText: 'text-indigo-700',
    borderHover: 'hover:border-indigo-400',
  },
  {
    key: 'vert',
    title: 'Contracts',
    subtitle: 'Rent, leasing, loans & recurring terms',
    route: 'contracts',
    icon: FileText,
    accentBg: 'bg-amber-50 border-amber-200',
    accentText: 'text-amber-700',
    borderHover: 'hover:border-amber-400',
  },
  {
    key: 'post',
    title: 'Correspondence',
    subtitle: 'Authority letters & tax office notices',
    route: 'correspondence',
    icon: Mail,
    accentBg: 'bg-purple-50 border-purple-200',
    accentText: 'text-purple-700',
    borderHover: 'hover:border-purple-400',
  },
  {
    key: 'fibu',
    title: 'Bookkeeping',
    subtitle: 'Bank statements, receipts & cash book',
    route: 'bookkeeping',
    icon: Banknote,
    accentBg: 'bg-sky-50 border-sky-200',
    accentText: 'text-sky-700',
    borderHover: 'hover:border-sky-400',
  },
  {
    key: 'lohn',
    title: 'Payroll',
    subtitle: 'New hires, Sofortmeldung & timesheets',
    route: 'payroll',
    icon: Users,
    accentBg: 'bg-teal-50 border-teal-200',
    accentText: 'text-teal-700',
    borderHover: 'hover:border-teal-400',
  },
];

function classifyFileCategory(file: {
  category?: string;
  filename?: string;
  document_type?: string | null;
}): CategoryKey {
  const cat = (file.category || '').toLowerCase();
  const name = (file.filename || '').toLowerCase();
  const docType = (file.document_type || '').toLowerCase();

  if (
    cat.includes('formation') ||
    cat.includes('company') ||
    cat.includes('stamm') ||
    docType.includes('passport') ||
    docType.includes('register') ||
    name.includes('vollmacht') ||
    name.includes('ausweis')
  ) {
    return 'stamm';
  }
  if (
    cat.includes('payroll') ||
    cat.includes('lohn') ||
    docType.includes('payslip') ||
    docType.includes('timesheet') ||
    name.includes('stundenzettel') ||
    name.includes('lohn')
  ) {
    return 'lohn';
  }
  if (
    cat.includes('contract') ||
    cat.includes('vert') ||
    docType.includes('contract') ||
    docType.includes('lease') ||
    name.includes('vertrag') ||
    name.includes('leasing') ||
    name.includes('miete')
  ) {
    return 'vert';
  }
  if (
    cat.includes('correspondence') ||
    cat.includes('post') ||
    cat.includes('letter') ||
    docType.includes('letter') ||
    name.includes('bescheid') ||
    name.includes('finanzamt')
  ) {
    return 'post';
  }
  if (cat.includes('invoice') && name.startsWith('r-20')) {
    return 'inv';
  }
  return 'fibu';
}

export default function AdminClientUploadsPage({
  documents,
  onNavigateTab,
  onOpenInvoices,
}: AdminClientUploadsPageProps) {
  const { clientAccounts } = useAdminClientAccounts();

  const [selectedClientFolder, setSelectedClientFolder] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<'all' | CategoryKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [liveFiles, setLiveFiles] = useState<DriveFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submissions, setSubmissions] = useState<ClientPortalSubmission[]>(() =>
    readClientSubmissions(),
  );

  const showToast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3200);
  };

  // Sync portal submissions listener
  useEffect(() => {
    const refreshSubs = () => setSubmissions(readClientSubmissions());
    window.addEventListener(PORTAL_SYNC_EVENT, refreshSubs);
    window.addEventListener('storage', refreshSubs);
    return () => {
      window.removeEventListener(PORTAL_SYNC_EVENT, refreshSubs);
      window.removeEventListener('storage', refreshSubs);
    };
  }, []);

  // Resolve list of client folders to load
  const clientFolderOptions = useMemo(() => {
    return clientAccounts.map((c) => {
      const advId = String(c.advisorId || '7')
        .replace(/^0+/, '')
        .padStart(2, '0');
      const slug = (c.username || c.company || c.name || 'client')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '_');
      const raw =
        c.client_folder ||
        c.clientFolder ||
        (c.email === 'client@fintax.demo' ? '07_002_haris' : `${advId}_005_${slug}`);
      return {
        id: c.id,
        company: c.company || c.name,
        email: c.email,
        folder: raw.replace(/^clientauth\/?/, ''),
      };
    });
  }, [clientAccounts]);

  // Fetch live Google Drive / Vault files across selected client or all clients
  const loadVaultFiles = async () => {
    setLoadingFiles(true);
    try {
      const targets =
        selectedClientFolder === 'all'
          ? clientFolderOptions.map((c) => c.folder)
          : [selectedClientFolder];

      const uniqueTargets = Array.from(new Set(targets.filter(Boolean)));
      const batches = await Promise.all(
        uniqueTargets.map((folder) =>
          getAccountingDriveFiles(folder, 'all', { includeClientDeleted: true }).catch(
            () => [] as DriveFile[],
          ),
        ),
      );
      const merged = batches.flat();

      // Merge any in-memory session DemoDocuments not yet listed
      const seenIds = new Set(merged.map((f) => f.id));
      const extraFromStore: DriveFile[] = documents
        .filter((d) => {
          if (seenIds.has(d.id)) return false;
          if (selectedClientFolder === 'all') return true;
          const owner = (d.clientId || '').toLowerCase();
          return owner === selectedClientFolder.toLowerCase();
        })
        .map((d) => ({
          id: d.id,
          client_folder: d.clientId || selectedClientFolder,
          filename: d.name,
          category:
            d.area === 'formation'
              ? 'Formation'
              : d.area === 'payroll'
                ? 'Payroll'
                : d.area === 'correspondence'
                  ? 'Correspondence'
                  : 'Accounting',
          year: 2026,
          month: 12,
          is_csv: d.name.toLowerCase().endsWith('.csv'),
          mime_type: d.mime || 'application/pdf',
          size_bytes: d.sizeBytes || 256000,
          uploaded_by: 'Client App',
          uploaded_at: d.createdAt || new Date().toISOString(),
          content_url: driveFileContentUrl(d.id, false),
          warning: d.validationWarnings?.[0] || null,
          document_type: d.documentType || d.category,
        }));

      const combined = [...merged, ...extraFromStore].sort((a, b) =>
        (b.uploaded_at || '').localeCompare(a.uploaded_at || ''),
      );
      setLiveFiles(combined);
    } finally {
      setLoadingFiles(false);
    }
  };

  useEffect(() => {
    ensureLiveEventsConnected();
    void loadVaultFiles();
    const onFilesChanged = () => void loadVaultFiles();
    window.addEventListener('fintax-drive-files-changed', onFilesChanged);
    return () => window.removeEventListener('fintax-drive-files-changed', onFilesChanged);
  }, [selectedClientFolder, clientFolderOptions.length, documents.length]);

  // Compute live counts and query flags for all 6 client categories
  const categoryStats = useMemo(() => {
    const counts: Record<CategoryKey, { total: number; openQueries: number }> = {
      stamm: { total: 0, openQueries: 0 },
      inv: { total: 0, openQueries: 0 },
      vert: { total: 0, openQueries: 0 },
      post: { total: 0, openQueries: 0 },
      fibu: { total: 0, openQueries: 0 },
      lohn: { total: 0, openQueries: 0 },
    };

    for (const file of liveFiles) {
      const key = classifyFileCategory(file);
      counts[key].total += 1;
      if (file.warning) counts[key].openQueries += 1;
    }

    for (const sub of submissions) {
      if (sub.status !== 'new') continue;
      if (
        selectedClientFolder !== 'all' &&
        sub.clientKey.toLowerCase() !== selectedClientFolder.toLowerCase()
      ) {
        continue;
      }
      const area = sub.area as CategoryKey;
      if (counts[area]) {
        counts[area].openQueries += 1;
      }
    }

    return counts;
  }, [liveFiles, submissions, selectedClientFolder]);

  // Filtered files for the live explorer table/cards
  const visibleFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return liveFiles.filter((file) => {
      const catKey = classifyFileCategory(file);
      if (selectedCategory !== 'all' && catKey !== selectedCategory) return false;
      if (!q) return true;
      return (
        file.filename.toLowerCase().includes(q) ||
        (file.client_folder || '').toLowerCase().includes(q) ||
        (file.document_type || '').toLowerCase().includes(q)
      );
    });
  }, [liveFiles, selectedCategory, searchQuery]);

  const handleDeleteFile = async (file: DriveFile) => {
    if (
      !window.confirm(
        `Permanently delete "${file.filename}" from Google Drive and database?`,
      )
    ) {
      return;
    }
    setDeletingFileId(file.id);
    try {
      await deleteAccountingDriveFile(file.id, 'admin');
      setLiveFiles((prev) => prev.filter((f) => f.id !== file.id));
      showToast(`Deleted "${file.filename}".`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeletingFileId(null);
    }
  };

  const clientNameForFolder = (folder: string) => {
    const clean = folder.replace(/^clientauth\/?/, '').toLowerCase();
    const match = clientFolderOptions.find((c) => c.folder.toLowerCase() === clean);
    return match ? match.company : folder;
  };

  const handleTileClick = (tile: CategoryTileMeta) => {
    // Toggle local category filter AND trigger parent navigation if wired
    setSelectedCategory((prev) => (prev === tile.key ? 'all' : tile.key));
    if (tile.key === 'inv' && onOpenInvoices) {
      onOpenInvoices();
      return;
    }
    if (onNavigateTab) {
      onNavigateTab(
        tile.route,
        selectedClientFolder !== 'all' ? selectedClientFolder : undefined,
      );
    }
  };

  return (
    <div className="space-y-5">
      {notice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-900 shadow-2xs"
        >
          <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* TOP HEADER & CLIENT SELECTOR */}
      <header className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#13332B] text-white">
              <FolderOpen className="size-5" />
            </span>
            <div>
              <h2 className="m-0 text-base sm:text-lg font-bold text-slate-900">
                Received from Client App — All 6 Portal Categories
              </h2>
              <p className="m-0 text-xs text-slate-500">
                Select any category tile to jump directly to its processing queue, or filter live Drive uploads below.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Client Selector */}
            <select
              value={selectedClientFolder}
              onChange={(e) => setSelectedClientFolder(e.target.value)}
              aria-label="Select client"
              className="min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-900 focus:border-[#13332B] focus:outline-none"
            >
              <option value="all">All Clients ({clientFolderOptions.length})</option>
              {clientFolderOptions.map((c) => (
                <option key={c.id} value={c.folder}>
                  {c.company} ({c.folder})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void loadVaultFiles()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 text-xs font-bold text-slate-700 cursor-pointer"
            >
              <RefreshCw className={`size-3.5 ${loadingFiles ? 'animate-spin text-emerald-600' : ''}`} />
              <span>Sync</span>
            </button>
          </div>
        </div>

        {/* 6 CLIENT PORTAL CATEGORY TILES (Matches Client App 6 Categories + Direct Navigation) */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 pt-1">
          {SIX_CLIENT_CATEGORIES.map((tile) => {
            const Icon = tile.icon;
            const stats = categoryStats[tile.key];
            const isSelected = selectedCategory === tile.key;

            return (
              <div
                key={tile.key}
                onClick={() => handleTileClick(tile)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleTileClick(tile);
                  }
                }}
                className={`group rounded-2xl border p-4 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                  isSelected
                    ? 'border-[#13332B] bg-emerald-50/40 ring-2 ring-[#13332B]/15'
                    : `border-slate-200 bg-white hover:shadow-md ${tile.borderHover}`
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className={`flex size-10 shrink-0 items-center justify-center rounded-xl border ${tile.accentBg} ${tile.accentText}`}
                    >
                      <Icon className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="m-0 text-sm font-bold text-slate-900 truncate">
                        {tile.title}
                      </h3>
                      <p className="m-0 mt-0.5 text-xs text-slate-500 leading-snug">
                        {tile.subtitle}
                      </p>
                    </div>
                  </div>

                  {/* Open / Query Count Badge */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {stats.openQueries > 0 ? (
                      <span className="flex h-6 min-w-[24px] items-center justify-center rounded-full bg-rose-600 px-2 text-xs font-extrabold text-white">
                        {stats.openQueries}
                      </span>
                    ) : (
                      <span className="flex h-6 min-w-[24px] items-center justify-center rounded-full bg-slate-100 px-2 text-xs font-bold text-slate-700">
                        {stats.total}
                      </span>
                    )}
                  </div>
                </div>

                {/* Bottom Status & Navigation Strip */}
                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100 text-xs">
                  {stats.openQueries > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                      <MessageSquareWarning className="size-3" />
                      Query from FinTax
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold text-slate-500">
                      {stats.total} {stats.total === 1 ? 'file' : 'files'} synced
                    </span>
                  )}

                  <span className="inline-flex items-center gap-1 font-bold text-[#1E7A4F] group-hover:translate-x-0.5 transition-transform">
                    <span>Open queue</span>
                    <ChevronRight className="size-3.5" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Quick Sub-Page Shortcut Strip (Direct links to all received-from-app folders) */}
        {onNavigateTab && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs">
            <span className="font-bold text-slate-400 uppercase tracking-wider text-[10px]">
              Direct queues:
            </span>
            {(
              [
                ['review-queue', 'Review Queue'],
                ['company-details', 'Company Details'],
                ['contracts', 'Contracts'],
                ['correspondence', 'Correspondence'],
                ['bookkeeping', 'Bookkeeping'],
                ['payroll', 'Payroll'],
              ] as const
            ).map(([route, label]) => (
              <button
                key={route}
                type="button"
                onClick={() =>
                  onNavigateTab(
                    route,
                    selectedClientFolder !== 'all' ? selectedClientFolder : undefined,
                  )
                }
                className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 transition cursor-pointer"
              >
                {label} ↗
              </button>
            ))}
          </div>
        )}
      </header>

      {/* LIVE UPLOADED FILES EXPLORER */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
          <div className="flex items-center gap-2">
            <h3 className="m-0 text-sm font-bold text-slate-900">
              Client Uploaded Files ({visibleFiles.length})
            </h3>
            {selectedCategory !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className="rounded-full bg-[#13332B] px-2.5 py-0.5 text-[11px] font-bold text-white"
              >
                {SIX_CLIENT_CATEGORIES.find((c) => c.key === selectedCategory)?.title} ✕
              </button>
            )}
          </div>

          <label className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search filename, client, or type..."
              className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 focus:border-[#13332B] focus:bg-white focus:outline-none"
            />
          </label>
        </div>

        {loadingFiles ? (
          <div className="flex flex-col items-center justify-center py-12 text-slate-400 gap-2">
            <Loader2 className="size-6 animate-spin text-[#1E7A4F]" />
            <span className="text-xs font-semibold">Loading client uploads from Google Drive…</span>
          </div>
        ) : visibleFiles.length === 0 ? (
          <div className="p-10 text-center space-y-1.5">
            <FileText className="mx-auto size-8 text-slate-300" />
            <p className="m-0 text-sm font-bold text-slate-700">No uploaded files found</p>
            <p className="m-0 text-xs text-slate-400">
              Files uploaded from the client mobile app or web portal appear here in real time.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">File Name</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Portal Area</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Uploaded</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleFiles.map((file) => {
                  const catKey = classifyFileCategory(file);
                  const catMeta = SIX_CLIENT_CATEGORIES.find((c) => c.key === catKey)!;
                  const sizeLabel = file.size_bytes
                    ? `${Math.max(1, Math.round(file.size_bytes / 1024))} KB`
                    : 'PDF';

                  return (
                    <tr key={file.id} className="hover:bg-slate-50/80 transition">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900 truncate max-w-[240px]">
                          {file.filename}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {file.document_type || file.category} · {sizeLabel}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">
                          {clientNameForFolder(file.client_folder)}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400">
                          {file.client_folder}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => handleTileClick(catMeta)}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold cursor-pointer ${catMeta.accentBg} ${catMeta.accentText}`}
                        >
                          <span>{catMeta.title}</span>
                          <ArrowUpRight className="size-3" />
                        </button>
                      </td>

                      <td className="px-4 py-3">
                        {file.warning ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                            <AlertTriangle className="size-3" />
                            Action needed
                          </span>
                        ) : file.pipeline_status === 'ready_for_export' ||
                          file.pipeline_status === 'exported' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                            <CheckCircle2 className="size-3" />
                            Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                            <Clock className="size-3" />
                            In review
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                        {file.uploaded_at
                          ? new Date(file.uploaded_at).toLocaleDateString('en-GB')
                          : '—'}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={driveFileContentUrl(file.id, false)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 text-xs font-semibold text-slate-700"
                          >
                            <Eye className="size-3.5 text-indigo-600" />
                            <span>View</span>
                          </a>
                          <a
                            href={driveFileContentUrl(file.id, true)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[32px] items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2 text-slate-700"
                            title="Download"
                          >
                            <Download className="size-3.5" />
                          </a>
                          <button
                            type="button"
                            disabled={deletingFileId === file.id}
                            onClick={() => void handleDeleteFile(file)}
                            className="inline-flex min-h-[32px] items-center justify-center rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 px-2 text-rose-700 disabled:opacity-40 cursor-pointer"
                            title="Delete file"
                          >
                            {deletingFileId === file.id ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="size-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}