'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  RefreshCw,
  Search,
} from 'lucide-react';
import { subscribeLiveEvents } from '@/services/liveEvents';
import { fetchAdminMoneyClients, fetchAdminClientBookkeepingFile } from '@/services/moneyTracking';
import { getAccountingDriveFiles, type DriveFile } from '@/services/driveFiles';
import {
  fetchAdminContractRecords,
  updateAdminContractRecord,
  type AdminContractRecord,
  type AdminContractStatus,
} from '@/services/contracts';

const STATUSES: AdminContractStatus[] = [
  'submitted',
  'in_review',
  'needs_information',
  'approved',
  'rejected',
  'done',
];

function formatDate(value: string): string {
  if (!value) return 'Time unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Time unavailable' : date.toLocaleString();
}

function recordTitle(record: AdminContractRecord): string {
  const updateType = String(record.data.update_type || '');
  if (updateType === 'contract_change') return 'Contract change reported';
  if (updateType === 'contract_end') return 'Contract ending reported';
  return typeof record.data.partner === 'string' && record.data.partner.trim()
    ? record.data.partner.trim()
    : 'New contract submitted';
}

function detailsFor(record: AdminContractRecord): Array<[string, string]> {
  const labels: Record<string, string> = {
    partner: 'Counterparty',
    category: 'Type',
    amount_eur: 'Amount',
    billing_cycle: 'Billing cycle',
    start_date: 'Start date',
    end_date: 'End date',
    cancel_by_date: 'Cancellation date',
    last_working_day: 'Last working day',
  };
  const result: Array<[string, string]> = [];
  for (const [key, label] of Object.entries(labels)) {
    const value = record.data[key];
    if (typeof value === 'string' && value.trim()) result.push([label, value]);
    else if (typeof value === 'number' && Number.isFinite(value)) {
      result.push([label, key === 'amount_eur' ? `${value.toLocaleString('de-DE')} €` : String(value)]);
    }
  }
  return result;
}

export default function AdminContractsPage({
  onOpenClientPage,
}: {
  onOpenClientPage?: (clientFolder: string) => void;
}) {
  const [clients, setClients] = useState<Array<{ client_id: string; company_name: string }>>([]);
  const [records, setRecords] = useState<AdminContractRecord[]>([]);
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [expandedRecordId, setExpandedRecordId] = useState<string | null>(null);
  const [updatingRecordId, setUpdatingRecordId] = useState<string | null>(null);
  const [downloadingFileId, setDownloadingFileId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);

  const notify = (text: string, isError = false) => {
    setNotice({ text, error: isError });
    window.setTimeout(() => setNotice(null), 3500);
  };

  useEffect(() => {
    const refresh = () => setRefreshKey((current) => current + 1);
    const unsubscribe = subscribeLiveEvents((event) => {
      if (['client_area_updated', 'files_updated', 'clients_updated'].includes(event.type)) refresh();
    });
    window.addEventListener('focus', refresh);
    const intervalId = window.setInterval(refresh, 30_000);
    return () => {
      unsubscribe();
      window.removeEventListener('focus', refresh);
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    let active = true;
    setError(null);
    if (refreshKey === 0) setLoading(true);
    else setRefreshing(true);

    Promise.all([fetchAdminMoneyClients(), fetchAdminContractRecords()])
      .then(([summaries, contractRecords]) => {
        if (!active) return;
        setClients(summaries.map((client) => ({
          client_id: client.client_id,
          company_name: client.company_name || client.client_id,
        })));
        setRecords(contractRecords);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load live contract data.');
      })
      .finally(() => {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      });

    return () => {
      active = false;
    };
  }, [refreshKey]);

  const selectedClient = clients.find((client) => client.client_id === selectedClientId) || null;

  useEffect(() => {
    if (!selectedClientId) {
      setFiles([]);
      setFileError(null);
      return;
    }
    let active = true;
    setLoadingFiles(true);
    setFileError(null);
    getAccountingDriveFiles(selectedClientId, 'Contracts', { allowLocalFallback: false })
      .then((result) => {
        if (active) setFiles(result.filter((file) => !file.is_deleted && !file.is_csv));
      })
      .catch((cause) => {
        if (active) setFileError(cause instanceof Error ? cause.message : 'Could not load contract files.');
      })
      .finally(() => {
        if (active) setLoadingFiles(false);
      });
    return () => {
      active = false;
    };
  }, [selectedClientId, refreshKey]);

  const visibleClients = useMemo(() => {
    const query = search.trim().toLowerCase();
    return clients
      .filter((client) => !query || `${client.company_name} ${client.client_id}`.toLowerCase().includes(query))
      .sort((a, b) => a.company_name.localeCompare(b.company_name));
  }, [clients, search]);

  const selectedRecords = records
    .filter((record) => record.client_folder === selectedClientId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const downloadFile = async (file: DriveFile) => {
    setDownloadingFileId(file.id);
    try {
      const blob = await fetchAdminClientBookkeepingFile(file.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('Original contract file downloaded.');
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'Could not download the contract file.', true);
    } finally {
      setDownloadingFileId(null);
    }
  };

  const updateStatus = async (record: AdminContractRecord, status: AdminContractStatus) => {
    setUpdatingRecordId(record.id);
    try {
      await updateAdminContractRecord(record.id, status);
      notify('Contract submission status updated.');
      setRefreshKey((current) => current + 1);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'Could not update contract status.', true);
    } finally {
      setUpdatingRecordId(null);
    }
  };

  if (!selectedClient) {
    return (
      <div className="space-y-4">
        {notice && (
          <div role={notice.error ? 'alert' : 'status'} className={`rounded-xl px-4 py-3 text-xs font-semibold ${notice.error ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800'}`}>
            {notice.text}
          </div>
        )}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="m-0 text-[11px] font-bold uppercase tracking-[0.18em] text-sky-700">Live client data</p>
            <h1 className="m-0 mt-1 text-2xl font-bold text-slate-900">Contracts</h1>
            <p className="m-0 mt-1 text-sm text-slate-600">View real contract submissions and files for each client.</p>
          </div>
          <button
            type="button"
            onClick={() => setRefreshKey((current) => current + 1)}
            disabled={refreshing}
            className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 disabled:opacity-60"
          >
            <RefreshCw className={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
          <label className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search client"
              className="min-h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm focus:border-emerald-700 focus:outline-none"
            />
          </label>
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
            {visibleClients.length} clients · {records.length} live submissions
          </span>
        </div>
        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
        {loading ? (
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">Loading contract submissions…</p>
        ) : visibleClients.length ? (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full min-w-[650px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">New contracts</th>
                  <th className="px-4 py-3">Changes / endings</th>
                  <th className="px-4 py-3">Latest submission</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleClients.map((client) => {
                  const clientRecords = records.filter((record) => record.client_folder === client.client_id);
                  const changes = clientRecords.filter((record) =>
                    ['contract_change', 'contract_end'].includes(String(record.data.update_type || '')),
                  ).length;
                  const latest = clientRecords.reduce(
                    (value, record) => record.created_at > value ? record.created_at : value,
                    '',
                  );
                  return (
                    <tr
                      key={client.client_id}
                      onClick={() => setSelectedClientId(client.client_id)}
                      className="cursor-pointer hover:bg-slate-50"
                    >
                      <td className="px-4 py-3.5">
                        <span className="block font-bold text-slate-900">{client.company_name}</span>
                        <span className="mt-0.5 block text-xs text-slate-500">{client.client_id}</span>
                      </td>
                      <td className="px-4 py-3.5 tabular-nums">{clientRecords.length - changes}</td>
                      <td className="px-4 py-3.5 tabular-nums">{changes}</td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">{latest ? formatDate(latest) : 'No submissions yet'}</td>
                      <td className="px-4 py-3.5 text-right"><ChevronRight className="ml-auto size-4 text-slate-400" /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
            {clients.length ? 'No clients match your search.' : 'No registered client accounts were returned by the backend.'}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {notice && (
        <div role={notice.error ? 'alert' : 'status'} className={`rounded-xl px-4 py-3 text-xs font-semibold ${notice.error ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800'}`}>
          {notice.text}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setSelectedClientId(null)}
            aria-label="Back to clients"
            className="grid size-9 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-600"
          >
            <ArrowLeft className="size-4" />
          </button>
          <div className="min-w-0">
            <p className="m-0 text-[11px] text-slate-500">Contracts · {selectedClient.client_id}</p>
            <h2 className="m-0 truncate text-lg font-bold text-slate-900">{selectedClient.company_name}</h2>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {onOpenClientPage && (
            <button
              type="button"
              onClick={() => onOpenClientPage(selectedClient.client_id)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-xs font-semibold text-sky-800"
            >
              <ExternalLink className="size-3.5" />Client workspace
            </button>
          )}
          <button
            type="button"
            onClick={() => setRefreshKey((current) => current + 1)}
            disabled={refreshing || loadingFiles}
            className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 disabled:opacity-60"
          >
            <RefreshCw className={`size-3.5 ${refreshing || loadingFiles ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {fileError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{fileError}</p>}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-4 py-3">
          <h3 className="m-0 text-sm font-bold text-slate-900">Contract submissions</h3>
          <p className="m-0 mt-1 text-xs text-slate-500">Live submissions entered in this client’s Contracts area.</p>
        </div>
        {selectedRecords.length ? (
          <div className="divide-y divide-slate-100">
            {selectedRecords.map((record) => {
              const details = detailsFor(record);
              const expanded = expandedRecordId === record.id;
              const embeddedFiles = Array.isArray(record.data.files) ? record.data.files : [];
              return (
                <article key={record.id} className="px-4 py-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="m-0 text-sm font-bold text-slate-900">{recordTitle(record)}</p>
                      <p className="m-0 mt-1 text-xs text-slate-600">Submitted {formatDate(record.created_at)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`Update status for ${recordTitle(record)}`}
                        value={record.status}
                        disabled={updatingRecordId === record.id}
                        onChange={(event) => {
                          const status = STATUSES.find((candidate) => candidate === event.target.value);
                          if (status) void updateStatus(record, status);
                        }}
                        className="min-h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700"
                      >
                        {!STATUSES.includes(record.status as AdminContractStatus) && (
                          <option value={record.status}>{record.status.replace(/_/g, ' ')}</option>
                        )}
                        {STATUSES.map((status) => <option key={status} value={status}>{status.replace(/_/g, ' ')}</option>)}
                      </select>
                      <button
                        type="button"
                        onClick={() => setExpandedRecordId(expanded ? null : record.id)}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700"
                      >
                        {expanded ? 'Hide details' : 'Details'}
                      </button>
                    </div>
                  </div>
                  {expanded && (
                    <dl className="mt-3 grid gap-x-4 gap-y-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
                      {details.map(([label, value]) => (
                        <div key={label}>
                          <dt className="text-[11px] text-slate-500">{label}</dt>
                          <dd className="m-0 text-xs font-semibold text-slate-800">{value}</dd>
                        </div>
                      ))}
                      {embeddedFiles.length > 0 && (
                        <div className="sm:col-span-2">
                          <dt className="text-[11px] text-slate-500">Attached files</dt>
                          <dd className="m-0 text-xs font-semibold text-slate-800">
                            {embeddedFiles.map((file) => typeof file === 'object' && file && 'name' in file ? String(file.name) : '').filter(Boolean).join(', ')}
                          </dd>
                        </div>
                      )}
                    </dl>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <p className="m-0 px-4 py-6 text-center text-sm text-slate-500">No contract submissions have been saved for this client yet.</p>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-4 py-3">
          <h3 className="m-0 text-sm font-bold text-slate-900">Contract files uploaded by client</h3>
          <p className="m-0 mt-1 text-xs text-slate-500">Original files stored in the client’s Contracts folder.</p>
        </div>
        {loadingFiles ? (
          <p className="m-0 px-4 py-6 text-center text-sm text-slate-500">Loading files…</p>
        ) : files.length ? (
          <div className="divide-y divide-slate-100">
            {[...files].sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at)).map((file) => (
              <div key={file.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-start gap-3">
                  <FileText className="mt-0.5 size-4 shrink-0 text-sky-700" />
                  <div className="min-w-0">
                    <p className="m-0 truncate text-sm font-semibold text-slate-900">{file.filename}</p>
                    <p className="m-0 mt-1 text-xs text-slate-500">Uploaded {formatDate(file.uploaded_at)}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void downloadFile(file)}
                  disabled={downloadingFileId === file.id}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-xs font-semibold text-sky-800 disabled:opacity-60"
                >
                  <Download className="size-3.5" />
                  {downloadingFileId === file.id ? 'Downloading…' : 'Download original'}
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="m-0 px-4 py-6 text-center text-sm text-slate-500">No contract files are stored for this client.</p>
        )}
      </section>
    </div>
  );
}
