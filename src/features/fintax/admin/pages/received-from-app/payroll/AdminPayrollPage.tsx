'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ChevronRight,
  Download,
  FileText,
  RefreshCw,
  Search,
} from 'lucide-react';
import type { DemoDocument } from '../../../../shared/demoWorkflow';
import { subscribeLiveEvents } from '@/services/liveEvents';
import { fetchAdminClientBookkeepingFile, fetchAdminMoneyClients } from '@/services/moneyTracking';
import { getAccountingDriveFiles, type DriveFile } from '@/services/driveFiles';
import {
  fetchAdminPayrollRecords,
  updateAdminPayrollRecord,
  type AdminPayrollRecord,
  type AdminPayrollRecordStatus,
} from '@/services/payroll';

const PAYROLL_STATUSES: AdminPayrollRecordStatus[] = [
  'submitted',
  'in_review',
  'needs_information',
  'approved',
  'rejected',
  'done',
];

type PayrollCategory = 'sofortmeldung' | 'new_employee' | 'timesheet' | 'employee_update' | 'other';

function clientNumber(clientId: string): number | null {
  const parsed = Number.parseInt(clientId.replace(/\D+/g, ''), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function recordCategory(record: AdminPayrollRecord): PayrollCategory {
  switch (record.record_type) {
    case 'payroll_sofortmeldung':
      return 'sofortmeldung';
    case 'payroll_employee':
      return 'new_employee';
    case 'payroll_timesheet':
      return 'timesheet';
    case 'payroll_employee_update':
      return 'employee_update';
    default:
      return 'other';
  }
}

function recordTitle(record: AdminPayrollRecord): string {
  if (record.record_type === 'payroll_sofortmeldung') return 'Immediate notification';
  if (record.record_type === 'payroll_employee') return 'New employee submission';
  if (record.record_type === 'payroll_timesheet') return 'Timesheet submitted';
  if (record.record_type === 'payroll_employee_update') {
    const updateType = String(record.data.update_type || '');
    if (updateType === 'sick_leave') return 'Sick leave reported';
    if (updateType === 'pay_change') return 'Pay change reported';
    if (updateType === 'exit') return 'Employee exit reported';
    return 'Employee update';
  }
  return record.record_type.replace(/^payroll_/, '').replace(/[_-]+/g, ' ') || 'Payroll submission';
}

function formatDate(value: string): string {
  if (!value) return 'Time unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Time unavailable' : date.toLocaleString();
}

function formatMonth(year: number, month: number | null): string {
  if (!month || month < 1 || month > 12) return String(year);
  return new Date(year, month - 1, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

function employeeName(record: AdminPayrollRecord): string {
  const value = record.data.employee_name;
  return typeof value === 'string' && value.trim() ? value.trim() : 'Employee not specified';
}

function detailsFor(record: AdminPayrollRecord): Array<[string, string]> {
  const safeKeys: Record<string, string> = {
    first_name: 'First name',
    last_name: 'Last name',
    employee_name: 'Employee',
    start_date: 'Start date',
    last_working_day: 'Last working day',
    from_date: 'From',
    to_date: 'To',
    period: 'Payroll period',
    roleTitle: 'Role',
    employmentType: 'Employment type',
    monthlyGrossEur: 'Monthly gross pay',
    monthly_gross_eur: 'Monthly gross pay',
    hours: 'Hours',
    file_name: 'Uploaded file',
  };
  const details: Array<[string, string]> = [];
  for (const [key, label] of Object.entries(safeKeys)) {
    const value = record.data[key];
    if (typeof value === 'string' && value.trim()) details.push([label, value]);
    else if (typeof value === 'number' && Number.isFinite(value)) details.push([label, String(value)]);
  }
  const hours = record.data.hours;
  if (Array.isArray(hours)) {
    const total = hours.reduce((sum, entry) => {
      if (!entry || typeof entry !== 'object' || !('hours' in entry)) return sum;
      const value = Number(entry.hours);
      return Number.isFinite(value) ? sum + value : sum;
    }, 0);
    if (total > 0) details.push(['Total hours', String(total)]);
  }
  return details;
}

export default function AdminPayrollPage({
  documents,
  contextClientKd = null,
  onOpenClientPage,
}: {
  documents?: DemoDocument[];
  contextClientKd?: number | null;
  onOpenClientPage?: (kd: number) => void;
  onOpenBookkeepingReceipt?: (kd: number, ref: string) => void;
}) {
  void documents;
  const [clients, setClients] = useState<Array<{ client_id: string; company_name: string }>>([]);
  const [records, setRecords] = useState<AdminPayrollRecord[]>([]);
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const initialSelectionApplied = useRef(false);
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

    Promise.all([fetchAdminMoneyClients(), fetchAdminPayrollRecords()])
      .then(([clientSummary, payrollRecords]) => {
        if (!active) return;
        const clientList = clientSummary.map((client) => ({
          client_id: client.client_id,
          company_name: client.company_name || client.client_id,
        }));
        setClients(clientList);
        setRecords(payrollRecords);
        if (!initialSelectionApplied.current && contextClientKd !== null) {
          const scopedClient = clientList.find((client) => clientNumber(client.client_id) === contextClientKd);
          if (scopedClient) setSelectedClientId(scopedClient.client_id);
        }
        initialSelectionApplied.current = true;
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load live payroll data.');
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
  }, [refreshKey, contextClientKd]);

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
    getAccountingDriveFiles(selectedClientId, 'Payroll', { allowLocalFallback: false })
      .then((result) => {
        if (active) setFiles(result.filter((file) => !file.is_deleted && !file.is_csv));
      })
      .catch((cause) => {
        if (active) setFileError(cause instanceof Error ? cause.message : 'Could not load payroll files from storage.');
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
      notify('Original payroll file downloaded.');
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'Could not download the payroll file.', true);
    } finally {
      setDownloadingFileId(null);
    }
  };

  const updateStatus = async (record: AdminPayrollRecord, status: AdminPayrollRecordStatus) => {
    setUpdatingRecordId(record.id);
    try {
      await updateAdminPayrollRecord(record.id, { status });
      notify('Payroll submission status updated.');
      setRefreshKey((current) => current + 1);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'Could not update payroll status.', true);
    } finally {
      setUpdatingRecordId(null);
    }
  };

  if (!selectedClient) {
    return (
      <div className="space-y-4">
        {notice && <div role={notice.error ? 'alert' : 'status'} className={`rounded-xl px-4 py-3 text-xs font-semibold ${notice.error ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800'}`}>{notice.text}</div>}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="m-0 text-[11px] font-bold uppercase tracking-[0.18em] text-sky-700">Live client data</p>
            <h1 className="m-0 mt-1 text-2xl font-bold text-slate-900">Payroll</h1>
            <p className="m-0 mt-1 text-sm text-slate-600">View actual client submissions and payroll files by client.</p>
          </div>
          <button
            type="button"
            onClick={() => setRefreshKey((current) => current + 1)}
            disabled={refreshing}
            className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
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
              placeholder="Search client by name or folder"
              className="min-h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm focus:border-emerald-700 focus:outline-none"
            />
          </label>
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
            {visibleClients.length} clients · {records.length} live submissions
          </span>
        </div>
        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
        {loading ? (
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">Loading live payroll data…</p>
        ) : visibleClients.length ? (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Immediate notifications</th>
                  <th className="px-4 py-3">New employees</th>
                  <th className="px-4 py-3">Timesheets</th>
                  <th className="px-4 py-3">Employee updates</th>
                  <th className="px-4 py-3">Latest submission</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleClients.map((client) => {
                  const clientRecords = records.filter((record) => record.client_folder === client.client_id);
                  const count = (category: PayrollCategory) =>
                    clientRecords.filter((record) => recordCategory(record) === category).length;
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
                      <td className="px-4 py-3.5 tabular-nums">{count('sofortmeldung')}</td>
                      <td className="px-4 py-3.5 tabular-nums">{count('new_employee')}</td>
                      <td className="px-4 py-3.5 tabular-nums">{count('timesheet')}</td>
                      <td className="px-4 py-3.5 tabular-nums">{count('employee_update')}</td>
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
            {error ? 'Client data could not be loaded.' : 'No clients match your search.'}
          </p>
        )}
      </div>
    );
  }

  const fileMonths = new Map<string, DriveFile[]>();
  for (const file of files) {
    const key = `${file.year}-${String(file.month || 0).padStart(2, '0')}`;
    fileMonths.set(key, [...(fileMonths.get(key) || []), file]);
  }
  const sortedFileMonths = Array.from(fileMonths.entries()).sort(([a], [b]) => b.localeCompare(a));
  const categoryCounts = selectedRecords.reduce(
    (counts, record) => {
      const category = recordCategory(record);
      counts[category] += 1;
      return counts;
    },
    { sofortmeldung: 0, new_employee: 0, timesheet: 0, employee_update: 0, other: 0 },
  );

  return (
    <div className="space-y-4">
      {notice && <div role={notice.error ? 'alert' : 'status'} className={`rounded-xl px-4 py-3 text-xs font-semibold ${notice.error ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800'}`}>{notice.text}</div>}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          {!contextClientKd && (
            <button
              type="button"
              onClick={() => setSelectedClientId(null)}
              aria-label="Back to clients"
              className="grid size-9 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              <ArrowLeft className="size-4" />
            </button>
          )}
          <div className="min-w-0">
            <p className="m-0 text-[11px] font-semibold text-slate-500">Payroll · {selectedClient.client_id}</p>
            <h2 className="m-0 truncate text-lg font-bold text-slate-900">{selectedClient.company_name}</h2>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {onOpenClientPage && clientNumber(selectedClient.client_id) !== null && (
            <button
              type="button"
              onClick={() => onOpenClientPage(clientNumber(selectedClient.client_id)!)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Client page
            </button>
          )}
          <button
            type="button"
            onClick={() => setRefreshKey((current) => current + 1)}
            disabled={refreshing || loadingFiles}
            className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`size-3.5 ${refreshing || loadingFiles ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {([
          ['Immediate notifications', categoryCounts.sofortmeldung],
          ['New employees', categoryCounts.new_employee],
          ['Timesheets', categoryCounts.timesheet],
          ['Employee updates', categoryCounts.employee_update],
          ['Payroll files', files.length],
        ] as const).map(([label, count]) => (
          <div key={label} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="m-0 text-xs text-slate-500">{label}</p>
            <p className="m-0 mt-1 text-xl font-bold tabular-nums text-slate-900">{count}</p>
          </div>
        ))}
      </section>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {fileError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{fileError}</p>}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-4 py-3">
          <h3 className="m-0 text-sm font-bold text-slate-900">Client submissions</h3>
          <p className="m-0 mt-1 text-xs text-slate-500">Live requests and updates submitted from this client’s Payroll area.</p>
        </div>
        {selectedRecords.length ? (
          <div className="divide-y divide-slate-100">
            {selectedRecords.map((record) => {
              const details = detailsFor(record);
              const expanded = expandedRecordId === record.id;
              return (
                <article key={record.id} className="px-4 py-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="m-0 text-sm font-bold text-slate-900">{recordTitle(record)}</p>
                      <p className="m-0 mt-1 text-xs text-slate-600">{employeeName(record)} · Submitted {formatDate(record.created_at)}</p>
                      {typeof record.data.period === 'string' && (
                        <p className="m-0 mt-1 text-xs text-slate-500">Period: {record.data.period}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`Update status for ${recordTitle(record)}`}
                        value={record.status}
                        disabled={updatingRecordId === record.id}
                        onChange={(event) => {
                          const status = PAYROLL_STATUSES.find((candidate) => candidate === event.target.value);
                          if (status) void updateStatus(record, status);
                        }}
                        className="min-h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 disabled:opacity-60"
                      >
                        {!PAYROLL_STATUSES.includes(record.status as AdminPayrollRecordStatus) && (
                          <option value={record.status}>{record.status.replace(/_/g, ' ')}</option>
                        )}
                        {PAYROLL_STATUSES.map((status) => <option key={status} value={status}>{status.replace(/_/g, ' ')}</option>)}
                      </select>
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={() => setExpandedRecordId(expanded ? null : record.id)}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {expanded ? 'Hide details' : 'Details'}
                      </button>
                    </div>
                  </div>
                  {expanded && (
                    <dl className="mt-3 grid gap-x-4 gap-y-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
                      {details.length ? details.map(([label, value]) => (
                        <div key={label} className="min-w-0">
                          <dt className="text-[11px] text-slate-500">{label}</dt>
                          <dd className="m-0 break-words text-xs font-semibold text-slate-800">{value}</dd>
                        </div>
                      )) : <p className="m-0 text-xs text-slate-500">No additional non-sensitive details were submitted.</p>}
                    </dl>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <p className="m-0 px-4 py-6 text-center text-sm text-slate-500">
            No payroll submissions have been saved for this client yet.
          </p>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-4 py-3">
          <h3 className="m-0 text-sm font-bold text-slate-900">Payroll files uploaded by client</h3>
          <p className="m-0 mt-1 text-xs text-slate-500">Original files stored under the client’s Payroll folder, grouped by month.</p>
        </div>
        {loadingFiles ? (
          <p className="m-0 px-4 py-6 text-center text-sm text-slate-500">Loading files from storage…</p>
        ) : files.length ? (
          <div className="divide-y divide-slate-100">
            {sortedFileMonths.map(([month, monthFiles]) => {
              const [yearText, monthText] = month.split('-');
              const year = Number(yearText);
              const monthNumber = Number(monthText);
              return (
                <div key={month}>
                  <h4 className="m-0 border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700">
                    {formatMonth(year, monthNumber)}
                  </h4>
                  {monthFiles.map((file) => (
                    <div key={file.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <FileText className="mt-0.5 size-4 shrink-0 text-sky-700" />
                        <div className="min-w-0">
                          <p className="m-0 truncate text-sm font-semibold text-slate-900">{file.filename}</p>
                          <p className="m-0 mt-1 text-xs capitalize text-slate-500">
                            {[file.document_type || file.category, formatDate(file.uploaded_at)].filter(Boolean).join(' · ')}
                          </p>
                          {file.warning && (
                            <p className="m-0 mt-1 flex items-center gap-1 text-xs text-amber-800">
                              <AlertCircle className="size-3.5" />{file.warning}
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void downloadFile(file)}
                        disabled={downloadingFileId === file.id}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-xs font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-60"
                      >
                        <Download className="size-3.5" />
                        {downloadingFileId === file.id ? 'Downloading…' : 'Download original'}
                      </button>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="m-0 px-4 py-6 text-center text-sm text-slate-500">
            No Payroll files are stored for this client.
          </p>
        )}
      </section>
    </div>
  );
}
