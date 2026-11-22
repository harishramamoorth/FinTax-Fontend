export interface DriveFile {
  id: string;
  client_folder: string;
  category: string;
  year: number;
  month: number | null;
  is_csv: boolean;
  filename: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: string | null;
  uploaded_at: string;
  content_url: string;
  warning?: string | null;
  document_type?: string | null;
}

interface DriveFilePage {
  total: number;
  page: number;
  page_size: number;
  items: DriveFile[];
}

const backendBaseUrl = (process.env.NEXT_PUBLIC_FASTAPI_URL || 'http://localhost:8000').replace(/\/+$/, '');

async function readJson<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = body?.detail ?? body?.message ?? body?.error?.message;
    const message = Array.isArray(detail)
      ? detail.map((item: { msg?: string }) => item?.msg).filter(Boolean).join('; ')
      : typeof detail === 'string'
        ? detail
        : `Backend request failed (${response.status})`;
    throw new Error(message);
  }
  return body as T;
}

export async function getAccountingDriveFiles(clientFolder: string, category: string = 'Accounting'): Promise<DriveFile[]> {
  const files: DriveFile[] = [];
  let page = 1;
  let total = 0;

  do {
    const params = new URLSearchParams({
      client_folder: clientFolder,
      page: String(page),
      page_size: '100',
    });
    if (category && category !== 'all') {
      params.set('category', category);
    }
    const response = await fetch(`${backendBaseUrl}/api/files?${params.toString()}`, { cache: 'no-store' });
    const result = await readJson<DriveFilePage>(response);
    files.push(...result.items);
    total = result.total;
    page += 1;
  } while (files.length < total && page <= 1000);

  return files;
}

export async function uploadAccountingDriveFile(
  file: File,
  clientFolder: string,
  category: string = 'Accounting',
  documentType?: string
): Promise<DriveFile> {
  const form = new FormData();
  form.append('client_folder', clientFolder);
  form.append('category', category);
  form.append('file', file);
  form.append('is_csv', String(file.name.toLowerCase().endsWith('.csv')));
  if (documentType) {
    form.append('document_type', documentType);
  }

  const response = await fetch(`${backendBaseUrl}/api/files/upload`, {
    method: 'POST',
    body: form,
  });
  return readJson<DriveFile>(response);
}

export async function deleteAccountingDriveFile(fileId: string): Promise<void> {
  let response = await fetch(`${backendBaseUrl}/api/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
  });
  if (!response.ok && response.status === 404) {
    response = await fetch(`${backendBaseUrl}/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
    });
  }
  if (!response.ok && response.status !== 204) {
    const body = await response.json().catch(() => null);
    const message = body?.detail ?? `Delete failed (${response.status})`;
    throw new Error(message);
  }
}

export function driveFileContentUrl(fileId: string, download = false): string {
  const url = new URL(`/api/files/${encodeURIComponent(fileId)}/content`, `${backendBaseUrl}/`);
  if (download) url.searchParams.set('download', 'true');
  return url.toString();
}
