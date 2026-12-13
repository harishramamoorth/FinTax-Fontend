'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { subscribeLiveEvents } from '@/services/liveEvents';
import {
  deleteAdminClientBookkeepingRecord,
  fetchAdminClientBookkeepingFile,
  fetchAdminClientBookkeepingRecords,
  fetchAdminMoneyClients,
  updateAdminClientBookkeepingRecord,
  type AdminClientBookkeepingRecord,
  type AdminMoneyClientSummary,
} from '@/services/moneyTracking';

const RECORD_STATUSES = [
  'submitted',
  'in_review',
  'needs_information',
  'approved',
  'rejected',
  'done',
] as const;

interface ClientUpload {
  fileId: string;
  fileName: string;
  documentGroup: string;
  month: string;
  uploadedAt: string;
  records: AdminClientBookkeepingRecord[];
}

interface UploadAccount {
  id: string;
  name: string;
  last4: string;
  months: Record<string, ClientUpload[]>;
}

function formatUploadDate(value: string): string {
  if (!value) return 'Upload time unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Upload time unavailable'
    : date.toLocaleString();
}

function formatMonth(value: string): string {
  if (!/^\d{4}-\d{2}$/.test(value)) return 'Period not specified';
  const [year, month] = value.split('-').map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

function uploadTypeLabel(group: string): string {
  const labels: Record<string, string> = {
    bank_statement: 'Bank statement',
    receipt: 'Receipt',
    cash_statement: 'Cash statement',
    cash_receipt: 'Cash receipt',
    z_report: 'Z-report',
    cash_book_page: 'Cash book page',
  };
  return labels[group] || group.replace(/_/g, ' ') || 'Client upload';
}

function clientNumber(clientId: string): number | null {
  const value = Number.parseInt(clientId.replace(/\D+/g, ''), 10);
  return Number.isFinite(value) ? value : null;
}

function buildUploadAccounts(records: AdminClientBookkeepingRecord[]): UploadAccount[] {
  const accountRecords = records.filter((record) => record.record_type === 'bank_account');
  const accountByReference = new Map<string, AdminClientBookkeepingRecord>();
  for (const record of accountRecords) {
    accountByReference.set(record.id, record);
    if (record.data.money_account_id) {
      accountByReference.set(record.data.money_account_id, record);
    }
  }

  const uploadsById = new Map<
    string,
    ClientUpload & { accountId: string; accountName: string; accountLast4: string }
  >();

  for (const record of records) {
    if (record.record_type !== 'bookkeeping_submission') continue;
    const fileId = record.data.file_id?.trim();
    const fileName = record.data.file_name?.trim();
    if (!fileId || !fileName) continue;

    const accountReference = record.data.account_id || record.data.money_account_id || '';
    const accountRecord = accountByReference.get(accountReference);
    const docGroup = (record.data.document_group || '').toLowerCase();
    const isCash = ['cash_receipt', 'z_report', 'cash_book_page', 'cash_statement', 'cash_entry', 'cash_month_submitted'].includes(docGroup);
    const accountId = accountRecord?.id || accountReference || (isCash ? 'cash' : 'unlinked');
    const accountName =
      accountRecord?.data.bank_name ||
      record.data.bank_name ||
      accountRecord?.data.cash_method ||
      record.data.cash_method ||
      accountRecord?.data.custodian ||
      record.data.custodian ||
      (isCash ? 'Cash Register / Cash Book' : accountId === 'unlinked' ? 'Bank (Unlinked)' : 'Client account');
    const accountLast4 = accountRecord?.data.last4 || record.data.last4 || '';
    const createdAt = record.created_at || '';
    const recordMonth = record.data.period?.match(/^\d{4}-\d{2}$/)?.[0];
    const createdMonth = createdAt.match(/^\d{4}-\d{2}/)?.[0];
    const month = recordMonth || createdMonth || 'unknown';
    const existing = uploadsById.get(fileId);

    if (existing) {
      existing.records.push(record);
      if (createdAt > existing.uploadedAt) existing.uploadedAt = createdAt;
      continue;
    }

    uploadsById.set(fileId, {
      fileId,
      fileName,
      documentGroup: record.data.document_group || '',
      month,
      uploadedAt: createdAt,
      records: [record],
      accountId,
      accountName,
      accountLast4,
    });
  }

  const accounts = new Map<string, UploadAccount>();
  for (const upload of uploadsById.values()) {
    let account = accounts.get(upload.accountId);
    if (!account) {
      account = {
        id: upload.accountId,
        name: upload.accountName,
        last4: upload.accountLast4,
        months: {},
      };
      accounts.set(upload.accountId, account);
    }
    (account.months[upload.month] ||= []).push(upload);
  }

  return Array.from(accounts.values())
    .map((account) => {
      Object.values(account.months).forEach((uploads) =>
        uploads.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)),
      );
      return account;
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.last4.localeCompare(b.last4));
}

export default function AdminBookkeepingPage({
  initialKd = null,
}: {
  initialKd?: number | null;
}) {
  const [clients, setClients] = useState<AdminMoneyClientSummary[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const initialSelectionApplied = useRef(false);
  const [records, setRecords] = useState<AdminClientBookkeepingRecord[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [expandedMonths, setExpandedMonths] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadingClients, setLoadingClients] = useState(true);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; error: boolean } | null>(null);
  const [downloadingFileId, setDownloadingFileId] = useState<string | null>(null);
  const [updatingFileId, setUpdatingFileId] = useState<string | null>(null);
  const [recordsToDelete, setRecordsToDelete] = useState<AdminClientBookkeepingRecord[]>([]);
  const [deleting, setDeleting] = useState(false);

  const notify = (message: string, isError = false) => {
    setToast({ message, error: isError });
    window.setTimeout(() => setToast(null), 3500);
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
    if (refreshKey === 0) setLoadingClients(true);
    else setRefreshing(true);

    fetchAdminMoneyClients()
      .then((result) => {
        if (!active) return;
        setClients(result);
        if (!initialSelectionApplied.current && !selectedClientId && initialKd !== null) {
          const initialClient = result.find((client) => clientNumber(client.client_id) === initialKd);
          if (initialClient) setSelectedClientId(initialClient.client_id);
        }
        initialSelectionApplied.current = true;
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load client list.');
      })
      .finally(() => {
        if (active) {
          setLoadingClients(false);
          setRefreshing(false);
        }
      });

    return () => {
      active = false;
    };
  }, [refreshKey, initialKd]);

  useEffect(() => {
    if (!selectedClientId) {
      setRecords([]);
      setSelectedAccountId(null);
      return;
    }

    let active = true;
    setLoadingRecords(true);
    setError(null);
    fetchAdminClientBookkeepingRecords(selectedClientId)
      .then((result) => {
        if (active) setRecords(result);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load client uploads.');
      })
      .finally(() => {
        if (active) setLoadingRecords(false);
      });

    return () => {
      active = false;
    };
  }, [selectedClientId, refreshKey]);

  const selectedClient = clients.find((client) => client.client_id === selectedClientId) || null;
  const accounts = useMemo(() => buildUploadAccounts(records), [records]);
  const selectedAccount = accounts.find((account) => account.id === selectedAccountId) || null;
  const filteredClients = clients
    .filter((client) => {
      const query = search.trim().toLowerCase();
      return !query || `${client.company_name} ${client.client_id}`.toLowerCase().includes(query);
    })
    .sort((a, b) => a.company_name.localeCompare(b.company_name));

  const downloadUpload = async (upload: ClientUpload) => {
    setDownloadingFileId(upload.fileId);
    try {
      const blob = await fetchAdminClientBookkeepingFile(upload.fileId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = upload.fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('Original client upload downloaded.');
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'Could not download the original upload.', true);
    } finally {
      setDownloadingFileId(null);
    }
  };

  const updateUploadStatus = async (
    upload: ClientUpload,
    status: (typeof RECORD_STATUSES)[number],
  ) => {
    setUpdatingFileId(upload.fileId);
    try {
      await Promise.all(
        upload.records.map((record) => updateAdminClientBookkeepingRecord(record.id, { status })),
      );
      notify('Client upload status updated.');
      setRefreshKey((current) => current + 1);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'Could not update upload status.', true);
    } finally {
      setUpdatingFileId(null);
    }
  };

  const confirmRemoveUploads = async () => {
    if (!recordsToDelete.length) return;
    setDeleting(true);
    let removed = 0;
    for (const record of recordsToDelete) {
      try {
        await deleteAdminClientBookkeepingRecord(record.id);
        removed += 1;
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : 'Could not remove upload from the client portal.';
        setRecordsToDelete((current) => current.slice(removed));
        setDeleting(false);
        setRefreshKey((current) => current + 1);
        notify(removed ? `Removed ${removed} record(s); the next record failed: ${message}` : message, true);
        return;
      }
    }
    setRecordsToDelete([]);
    setDeleting(false);
    setRefreshKey((current) => current + 1);
    notify('Upload removed from the client portal. Its Google Drive file was kept.');
  };

  const renderToast = toast && (
    <div
      role={toast.error ? 'alert' : 'status'}
      className={`fixed bottom-5 right-5 left-5 z-50 flex items-center gap-2 rounded-xl px-4 py-3 text-xs font-semibold text-white shadow-xl sm:left-auto sm:w-96 ${
        toast.error ? 'bg-rose-800' : 'bg-[#13332B]'
      }`}
    >
      {toast.error && <AlertTriangle className="size-4 shrink-0" />}
      <span>{toast.message}</span>
    </div>
  );

  const renderDeleteDialog = recordsToDelete.length > 0 && (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="remove-upload-title"
        className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="remove-upload-title" className="text-base font-bold text-slate-900">
              Remove upload from client portal?
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              This removes the upload record from the client page. The original Google Drive file is not deleted.
            </p>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={() => setRecordsToDelete([])}
            aria-label="Close confirmation"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={deleting}
            onClick={() => setRecordsToDelete([])}
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => void confirmRemoveUploads()}
            className="rounded-lg bg-rose-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
          >
            {deleting ? 'Removing…' : 'Remove portal record'}
          </button>
        </div>
      </section>
    </div>
  );

  if (!selectedClient) {
    return (
      <div className="space-y-4">
        {renderToast}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-slate-900">Client bookkeeping uploads</h1>
            <p className="mt-1 text-xs text-slate-500">Choose a client to view files they uploaded.</p>
          </div>
          <button
            type="button"
            onClick={() => setRefreshKey((current) => current + 1)}
            disabled={refreshing}
            className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <label className="relative block max-w-lg">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search clients"
            className="min-h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm focus:border-emerald-700 focus:outline-none"
          />
        </label>

        {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}
        {loadingClients ? (
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">Loading clients…</p>
        ) : filteredClients.length ? (
          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
            {filteredClients.map((client) => (
              <button
                key={client.client_id}
                type="button"
                onClick={() => {
                  setSelectedClientId(client.client_id);
                  setSelectedAccountId(null);
                  setError(null);
                }}
                className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left hover:bg-slate-50"
              >
                <span>
                  <span className="block text-sm font-bold text-slate-900">{client.company_name || client.client_id}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">{client.client_id}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-slate-400" />
              </button>
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
            {error ? 'Client list is unavailable.' : 'No clients found.'}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {renderToast}
      {renderDeleteDialog}

      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
        <button
          type="button"
          onClick={() => {
            setSelectedClientId(null);
            setSelectedAccountId(null);
          }}
          className="font-semibold text-emerald-800 hover:underline"
        >
          All clients
        </button>
        <ChevronRight className="size-4 text-slate-400" />
        {selectedAccount ? (
          <>
            <button
              type="button"
              onClick={() => setSelectedAccountId(null)}
              className="font-semibold text-emerald-800 hover:underline"
            >
              {selectedClient.company_name || selectedClient.client_id}
            </button>
            <ChevronRight className="size-4 text-slate-400" />
            <span className="font-semibold text-slate-900">
              {selectedAccount.name}{selectedAccount.last4 ? ` ···· ${selectedAccount.last4}` : ''}
            </span>
          </>
        ) : (
          <span className="font-semibold text-slate-900">{selectedClient.company_name || selectedClient.client_id}</span>
        )}
        <button
          type="button"
          onClick={() => setRefreshKey((current) => current + 1)}
          disabled={refreshing || loadingRecords}
          className="ml-auto inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`size-3 ${refreshing || loadingRecords ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </nav>

      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}

      {loadingRecords ? (
        <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">Loading client uploads…</p>
      ) : selectedAccount ? (
        <div className="space-y-3">
          {Object.keys(selectedAccount.months).sort().reverse().length ? (
            Object.keys(selectedAccount.months).sort().reverse().map((month) => {
              const key = `${selectedAccount.id}|${month}`;
              const isOpen = expandedMonths[key] ?? true;
              const uploads = selectedAccount.months[month];
              return (
                <section key={key} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setExpandedMonths((current) => ({ ...current, [key]: !isOpen }))}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-slate-50"
                  >
                    <span className="text-sm font-bold text-slate-900">{formatMonth(month)}</span>
                    <span className="flex items-center gap-2 text-xs text-slate-500">
                      {uploads.length} uploaded file{uploads.length === 1 ? '' : 's'}
                      <ChevronDown className={`size-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </span>
                  </button>
                  {isOpen && (
                    <div className="divide-y divide-slate-100 border-t border-slate-100">
                      {uploads.map((upload) => (
                        <article key={upload.fileId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                          <div className="flex min-w-0 items-start gap-3">
                            <FileText className="mt-0.5 size-4 shrink-0 text-sky-700" />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">{upload.fileName}</p>
                              <p className="mt-1 text-xs capitalize text-slate-500">{uploadTypeLabel(upload.documentGroup)}</p>
                              <p className="mt-1 text-xs text-slate-500">Uploaded {formatUploadDate(upload.uploadedAt)}</p>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="sr-only" htmlFor={`status-${upload.fileId}`}>Upload status</label>
                            <select
                              id={`status-${upload.fileId}`}
                              value={upload.records[0].status}
                              disabled={updatingFileId === upload.fileId}
                              onChange={(event) => {
                                const nextStatus = RECORD_STATUSES.find((status) => status === event.target.value);
                                if (nextStatus) void updateUploadStatus(upload, nextStatus);
                              }}
                              className="min-h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 disabled:opacity-60"
                            >
                              {!RECORD_STATUSES.includes(upload.records[0].status as (typeof RECORD_STATUSES)[number]) && (
                                <option value={upload.records[0].status}>{upload.records[0].status.replace(/_/g, ' ')}</option>
                              )}
                              {RECORD_STATUSES.map((status) => (
                                <option key={status} value={status}>{status.replace(/_/g, ' ')}</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => void downloadUpload(upload)}
                              disabled={downloadingFileId === upload.fileId}
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-xs font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-60"
                            >
                              <Download className="size-3.5" />
                              {downloadingFileId === upload.fileId ? 'Downloading…' : 'Download'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setRecordsToDelete(upload.records)}
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-rose-200 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                            >
                              <Trash2 className="size-3.5" />
                              Remove
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              );
            })
          ) : (
            <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
              No client-uploaded files are recorded for this account.
            </p>
          )}
        </div>
      ) : accounts.length ? (
        <div className="space-y-6">
          {(['bank', 'cash'] as const).map((section) => {
            const sectionAccounts = accounts.filter((a) =>
              section === 'cash'
                ? a.id === 'cash' || a.name.toLowerCase().includes('cash')
                : a.id !== 'cash' && !a.name.toLowerCase().includes('cash'),
            );
            if (sectionAccounts.length === 0) return null;
            return (
              <div key={section} className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider ${
                      section === 'cash'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-indigo-100 text-indigo-800'
                    }`}
                  >
                    {section === 'cash' ? 'Cash' : 'Bank'}
                  </span>
                  <span className="text-xs text-slate-500">
                    {sectionAccounts.length} {section === 'cash' ? 'cash book' : 'bank account'}{sectionAccounts.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {sectionAccounts.map((account) => {
                    const uploadCount = Object.values(account.months).reduce((total, monthUploads) => total + monthUploads.length, 0);
                    const latestUpload = Object.values(account.months)
                      .flat()
                      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))[0];
                    return (
                      <button
                        key={account.id}
                        type="button"
                        onClick={() => {
                          setSelectedAccountId(account.id);
                          const latestMonth = Object.keys(account.months).sort().reverse()[0];
                          if (latestMonth) setExpandedMonths((current) => ({ ...current, [`${account.id}|${latestMonth}`]: true }));
                        }}
                        className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-sky-400 hover:shadow-md"
                      >
                        <span className="block text-sm font-bold text-slate-900">
                          {account.name}{account.last4 ? ` ···· ${account.last4}` : ''}
                        </span>
                        <span className="mt-2 block text-xs text-slate-600">
                          {uploadCount} uploaded file{uploadCount === 1 ? '' : 's'}
                        </span>
                        <span className="mt-1 block text-xs text-slate-500">
                          Latest upload: {latestUpload ? formatUploadDate(latestUpload.uploadedAt) : '—'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
          No client-uploaded files are recorded for this client.
        </p>
      )}

    </div>
  );
}
