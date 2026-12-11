import { fetchWithBackendFallback, getClientAuthToken } from './driveFiles';

export interface AdminCompanyDetailsRecord {
  id: string;
  client_folder: string;
  company_name: string;
  record_type: string;
  status: string;
  data: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface AdminCompanyDirectoryClient {
  id: string;
  client_folder: string;
  company_name: string;
  username: string;
  email: string;
  country: string;
  currency: string;
  created_at: string;
  is_active: boolean;
}

export interface AdminCompanyDetailsWorkspace {
  records: AdminCompanyDetailsRecord[];
  clients: AdminCompanyDirectoryClient[];
}

export type AdminCompanyDetailsStatus =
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

export async function fetchAdminCompanyDetailsWorkspace(): Promise<AdminCompanyDetailsWorkspace> {
  const response = await fetchWithBackendFallback(
    '/api/client/areas/staff/stamm/records?limit=500',
    { headers: headers(), cache: 'no-store' },
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Could not load client company details.' }));
    throw new Error(error.detail || 'Could not load client company details.');
  }
  const body = await response.json() as {
    records?: AdminCompanyDetailsRecord[];
    clients?: AdminCompanyDirectoryClient[];
  };
  if (!Array.isArray(body.records) || !Array.isArray(body.clients)) {
    throw new Error('Company details response was invalid.');
  }
  return { records: body.records, clients: body.clients };
}

export async function fetchAdminCompanyDetailsRecords(): Promise<AdminCompanyDetailsRecord[]> {
  const workspace = await fetchAdminCompanyDetailsWorkspace();
  return workspace.records;
}

export async function updateAdminCompanyDetailsRecord(
  recordId: string,
  updates: {
    status: AdminCompanyDetailsStatus;
    query_text?: string;
    data?: Record<string, unknown>;
  },
): Promise<AdminCompanyDetailsRecord> {
  const response = await fetchWithBackendFallback(
    `/api/client/areas/staff/stamm/records/${encodeURIComponent(recordId)}`,
    {
      method: 'PATCH',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(updates),
    },
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Could not update the company details submission.' }));
    throw new Error(error.detail || 'Could not update the company details submission.');
  }
  return response.json() as Promise<AdminCompanyDetailsRecord>;
}
