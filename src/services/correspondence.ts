import { fetchWithBackendFallback, getClientAuthToken } from './driveFiles';

export interface AdminCorrespondenceRecord {
  id: string;
  client_folder: string;
  company_name: string;
  record_type: string;
  status: string;
  data: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface AdminCorrespondenceClient {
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

export interface AdminCorrespondenceWorkspace {
  records: AdminCorrespondenceRecord[];
  clients: AdminCorrespondenceClient[];
}

export type AdminCorrespondenceStatus =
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

export async function fetchAdminCorrespondenceWorkspace(): Promise<AdminCorrespondenceWorkspace> {
  const response = await fetchWithBackendFallback(
    '/api/client/areas/staff/post/records?limit=500',
    { headers: headers(), cache: 'no-store' },
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Could not load correspondence.' }));
    throw new Error(error.detail || 'Could not load correspondence.');
  }
  const body = await response.json() as {
    records?: AdminCorrespondenceRecord[];
    clients?: AdminCorrespondenceClient[];
  };
  if (!Array.isArray(body.records) || !Array.isArray(body.clients)) {
    throw new Error('Correspondence response was invalid.');
  }
  return { records: body.records, clients: body.clients };
}

export async function createAdminCorrespondenceMessage(
  clientFolder: string,
  subject: string,
  message: string,
  sender: string,
): Promise<{ id: string }> {
  const sentAt = new Date().toISOString();
  const response = await fetchWithBackendFallback(
    '/api/client/areas/staff/post/records',
    {
      method: 'POST',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        client_folder: clientFolder,
        record_type: 'correspondence',
        status: 'needs_information',
        data: {
          subject,
          sender,
          requested_action: 'reply',
          message_type: 'admin_message',
          query_text: message,
          history: [{ at: sentAt, note: `Message sent to client: ${message}` }],
        },
      }),
    },
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Could not send message to the client.' }));
    throw new Error(error.detail || 'Could not send message to the client.');
  }
  const body = await response.json() as { id?: unknown };
  if (typeof body.id !== 'string' || !body.id) {
    throw new Error('The message was sent, but the server returned an invalid correspondence record.');
  }
  return { id: body.id };
}

export async function updateAdminCorrespondenceRecord(
  recordId: string,
  status: AdminCorrespondenceStatus,
  updates: Record<string, unknown> = {},
): Promise<AdminCorrespondenceRecord> {
  const response = await fetchWithBackendFallback(
    `/api/client/areas/staff/post/records/${encodeURIComponent(recordId)}`,
    {
      method: 'PATCH',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ status, ...updates }),
    },
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Could not update correspondence.' }));
    throw new Error(error.detail || 'Could not update correspondence.');
  }
  return response.json() as Promise<AdminCorrespondenceRecord>;
}
