import { fetchWithBackendFallback, getClientAuthToken } from './driveFiles';

export interface AdminPayrollRecord {
  id: string;
  client_folder: string;
  record_type: string;
  status: string;
  data: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export type AdminPayrollRecordStatus =
  | 'submitted'
  | 'in_review'
  | 'needs_information'
  | 'approved'
  | 'rejected'
  | 'done';

function payrollHeaders(headers: Record<string, string> = {}): Record<string, string> {
  const token = getClientAuthToken();
  return {
    ...headers,
    'x-user-role': 'admin',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function fetchAdminPayrollRecords(clientFolder?: string): Promise<AdminPayrollRecord[]> {
  const query = new URLSearchParams({ limit: '500' });
  if (clientFolder) query.set('client_folder', clientFolder);
  const response = await fetchWithBackendFallback(
    `/api/client/areas/staff/lohn/records?${query.toString()}`,
    { headers: payrollHeaders(), cache: 'no-store' },
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Could not load client payroll submissions.' }));
    throw new Error(error.detail || 'Could not load client payroll submissions.');
  }
  const body = await response.json() as { records?: AdminPayrollRecord[] };
  if (!Array.isArray(body.records)) throw new Error('Payroll records response was invalid.');
  return body.records;
}

export async function updateAdminPayrollRecord(
  recordId: string,
  updates: { status: AdminPayrollRecordStatus; fintax_reply?: string; query_text?: string },
): Promise<AdminPayrollRecord> {
  const response = await fetchWithBackendFallback(
    `/api/client/areas/staff/lohn/records/${encodeURIComponent(recordId)}`,
    {
      method: 'PATCH',
      headers: payrollHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(updates),
    },
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Could not update the payroll submission.' }));
    throw new Error(error.detail || 'Could not update the payroll submission.');
  }
  return response.json() as Promise<AdminPayrollRecord>;
}
