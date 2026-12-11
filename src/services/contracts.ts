import { fetchWithBackendFallback, getClientAuthToken } from './driveFiles';

export interface AdminContractRecord {
  id: string;
  client_folder: string;
  record_type: string;
  status: string;
  data: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export type AdminContractStatus =
  | 'submitted'
  | 'in_review'
  | 'needs_information'
  | 'approved'
  | 'rejected'
  | 'done';

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const token = getClientAuthToken();
  return {
    ...extra,
    'x-user-role': 'admin',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function fetchAdminContractRecords(clientFolder?: string): Promise<AdminContractRecord[]> {
  const query = new URLSearchParams({ limit: '500' });
  if (clientFolder) query.set('client_folder', clientFolder);
  const response = await fetchWithBackendFallback(
    `/api/client/areas/staff/vert/records?${query.toString()}`,
    { headers: headers(), cache: 'no-store' },
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Could not load contract submissions.' }));
    throw new Error(error.detail || 'Could not load contract submissions.');
  }
  const body = await response.json() as { records?: AdminContractRecord[] };
  return Array.isArray(body.records) ? body.records : [];
}

export async function updateAdminContractRecord(
  recordId: string,
  status: AdminContractStatus,
  updates: Record<string, unknown> = {},
): Promise<AdminContractRecord> {
  const response = await fetchWithBackendFallback(
    `/api/client/areas/staff/vert/records/${encodeURIComponent(recordId)}`,
    {
      method: 'PATCH',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ status, ...updates }),
    },
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Could not update the contract submission.' }));
    throw new Error(error.detail || 'Could not update the contract submission.');
  }
  return response.json() as Promise<AdminContractRecord>;
}
