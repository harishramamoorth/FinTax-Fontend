import { fetchWithBackendFallback, getClientAuthToken } from './driveFiles';
import type { ClientPortalSubmission, SyncArea } from '@/features/fintax/shared/portalSync';

export type AdminPortalArea = Extract<SyncArea, 'fibu' | 'lohn' | 'stamm' | 'post' | 'vert'>;

interface StaffAreaRecord {
  id: string;
  client_folder: string;
  company_name?: string;
  record_type: string;
  status: string;
  data: Record<string, unknown>;
  created_at: string;
}

interface StaffRecordsResponse {
  records?: StaffAreaRecord[];
}

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const token = getClientAuthToken();
  return {
    ...extra,
    'x-user-role': 'admin',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function fetchAreaRecords(
  area: AdminPortalArea,
  clientFolder?: string,
  signal?: AbortSignal,
): Promise<StaffAreaRecord[]> {
  const query = new URLSearchParams({ limit: '500' });
  if (clientFolder) query.set('client_folder', clientFolder);
  const response = await fetchWithBackendFallback(
    `/api/client/areas/staff/${area}/records?${query.toString()}`,
    { headers: headers(), cache: 'no-store', signal },
  );
  if (!response.ok) {
    let detail = `Could not load ${area} submissions (${response.status}).`;
    try {
      const body = await response.json() as { detail?: unknown };
      if (typeof body.detail === 'string') detail = body.detail;
    } catch {
      // Keep the HTTP status message when the server does not return JSON.
    }
    throw new Error(detail);
  }
  const body = await response.json() as StaffRecordsResponse;
  if (!Array.isArray(body.records)) {
    throw new Error(`The ${area} submissions response was invalid.`);
  }
  return body.records;
}

function periodLabel(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) return '';
  const [year, month] = value.split('-').map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

function humanize(value: string): string {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function toSubmission(area: AdminPortalArea, record: StaffAreaRecord): ClientPortalSubmission | null {
  if (record.status === 'draft') return null;
  const data = record.data || {};
  const group = typeof data.document_group === 'string' ? data.document_group : '';
  const period = periodLabel(data.period);
  const title = group === 'bank_month_submitted'
    ? `Bank month${period ? ` ${period}` : ''}`
    : `${humanize(group || record.record_type)}${period ? ` — ${period}` : ''}`;
  const detail = [
    typeof data.file_name === 'string' ? data.file_name : '',
    typeof data.notes === 'string' ? data.notes : '',
    typeof data.description === 'string' ? data.description : '',
  ].find(Boolean) || `${humanize(record.status)} · ${humanize(area)}`;
  const fileName = typeof data.file_name === 'string' ? data.file_name : '';
  const fileId = typeof data.file_id === 'string' ? data.file_id : record.id;

  return {
    id: record.id,
    clientKey: record.client_folder,
    companyName: record.company_name || record.client_folder,
    area,
    title,
    detail,
    files: fileName ? [{ id: fileId, name: fileName }] : [],
    createdAt: record.created_at,
    status: record.status === 'submitted' ? 'new' : 'reviewed',
  };
}

export async function fetchAdminPortalSubmissions(
  clientFolders: string[],
  signal?: AbortSignal,
): Promise<ClientPortalSubmission[]> {
  const [lohn, stamm, post, vert] = await Promise.all(
    (['lohn', 'stamm', 'post', 'vert'] as const).map((area) => fetchAreaRecords(area, undefined, signal)),
  );
  const uniqueFolders = Array.from(new Set(clientFolders.filter(Boolean)));
  const bookkeeping = (await Promise.all(
    uniqueFolders.map((folder) => fetchAreaRecords('fibu', folder, signal)),
  )).flat();
  const records = [
    ...bookkeeping.map((record) => ({ area: 'fibu' as const, record })),
    ...lohn.map((record) => ({ area: 'lohn' as const, record })),
    ...stamm.map((record) => ({ area: 'stamm' as const, record })),
    ...post.map((record) => ({ area: 'post' as const, record })),
    ...vert.map((record) => ({ area: 'vert' as const, record })),
  ];
  return records
    .map(({ area, record }) => toSubmission(area, record))
    .filter((submission): submission is ClientPortalSubmission => submission !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function updateStaffRecord(
  area: AdminPortalArea,
  recordId: string,
  updates: { status: 'in_review' | 'needs_information'; query_text?: string },
): Promise<void> {
  const response = await fetchWithBackendFallback(
    `/api/client/areas/staff/${area}/records/${encodeURIComponent(recordId)}`,
    {
      method: 'PATCH',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(updates),
    },
  );
  if (!response.ok) {
    let detail = `Could not update the client submission (${response.status}).`;
    try {
      const body = await response.json() as { detail?: unknown };
      if (typeof body.detail === 'string') detail = body.detail;
    } catch {
      // Keep the HTTP status message when the server does not return JSON.
    }
    throw new Error(detail);
  }
}

export function markAdminPortalSubmissionReviewed(
  area: AdminPortalArea,
  recordId: string,
): Promise<void> {
  return updateStaffRecord(area, recordId, { status: 'in_review' });
}

export function askClientAboutSubmission(
  area: AdminPortalArea,
  recordId: string,
  text: string,
): Promise<void> {
  return updateStaffRecord(area, recordId, { status: 'needs_information', query_text: text });
}
