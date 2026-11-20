'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, Download, Eye, FileText, FolderOpen, Loader2, RefreshCw, UploadCloud } from 'lucide-react';
import { driveFileContentUrl, getAccountingDriveFiles, uploadAccountingDriveFile, type DriveFile } from '@/services/driveFiles';

interface AccountingDriveFilesPanelProps {
  clientFolder: string;
  search?: string;
  onCountChange?: (count: number | null) => void;
  onBackToDashboard?: () => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatFileDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString();
}

function filePeriod(file: DriveFile): string {
  return file.is_csv || file.month === null
    ? `CSVs · ${file.year}`
    : `${String(file.month).padStart(2, '0')} · ${file.year}`;
}

export default function AccountingDriveFilesPanel({ clientFolder, search = '', onCountChange, onBackToDashboard }: AccountingDriveFilesPanelProps) {
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadFiles = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await getAccountingDriveFiles(clientFolder);
      setFiles(result);
      onCountChange?.(result.length);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load Accounting files.');
      onCountChange?.(null);
    } finally {
      setLoading(false);
    }
  }, [clientFolder, onCountChange]);

  useEffect(() => {
    void loadFiles();
  }, [loadFiles]);

  const visibleFiles = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return files;
    return files.filter((file) => file.filename.toLowerCase().includes(query));
  }, [files, search]);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError('');
    setNotice('');
    setUploading(true);
    try {
      await uploadAccountingDriveFile(file, clientFolder);
      setNotice(`${file.name} uploaded successfully.`);
      await loadFiles();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.csv,.xlsx,.xls,.doc,.docx,.png,.jpg,.jpeg,.txt,.zip"
        className="sr-only"
        onChange={(event) => void handleFileChange(event)}
        aria-label="Choose an Accounting file to upload"
      />

      <div className="flex flex-col gap-3 border-b border-slate-100 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {onBackToDashboard && (
              <button
                type="button"
                onClick={onBackToDashboard}
                className="mr-1 grid size-8 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                aria-label="Back to dashboard"
              >
                <ArrowLeft className="size-4" />
              </button>
            )}
            <FileText className="size-4 shrink-0 text-[#2B79D4]" />
            <h4 className="text-sm font-bold text-slate-900">Accounting files</h4>
            <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800">{files.length}</span>
          </div>
          <p className="mt-1 truncate text-xs text-slate-500">Drive folder: {clientFolder}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => void loadFiles()}
            disabled={loading || uploading}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[#0B7F99] px-3 text-xs font-bold text-white hover:bg-[#096A80] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <UploadCloud className="size-3.5" />}
            {uploading ? 'Uploading…' : 'Upload file'}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="m-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 sm:m-4">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div role="status" className="m-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 sm:m-4">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 p-8 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Loading files from Drive…
        </div>
      ) : visibleFiles.length === 0 ? (
        <div className="p-8 text-center">
          <FolderOpen className="mx-auto size-8 text-slate-300" />
          <p className="mt-2 text-sm font-semibold text-slate-700">
            {search.trim() ? 'No files match your search.' : 'No Accounting files uploaded yet.'}
          </p>
          {!search.trim() && <p className="mt-1 text-xs text-slate-500">Upload a PDF, spreadsheet, image, or other supported file.</p>}
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {visibleFiles.map((file) => (
            <div key={file.id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sky-50 text-[#2B79D4]">
                  <FileText className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900" title={file.filename}>{file.filename}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {filePeriod(file)} <span className="px-1">·</span> {formatFileSize(file.size_bytes)} <span className="px-1">·</span> {formatFileDate(file.uploaded_at)}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2 self-end sm:self-auto">
                <a
                  href={driveFileContentUrl(file.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Eye className="size-3.5" /> View
                </a>
                <a
                  href={driveFileContentUrl(file.id, true)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="size-3.5" /> Download
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
