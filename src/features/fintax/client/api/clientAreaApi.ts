import { fetchWithBackendFallback, getClientAuthToken } from '@/services/driveFiles';
import type { ClientPortalAreaKey } from '../components/portal/types';

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = Record<string, JsonValue>;
export type ClientAreaRecordStatus = 'draft' | 'submitted' | 'in_review' | 'needs_information' | 'approved' | 'rejected' | 'done';

export interface ClientAreaRecord {
  id: string;
  area: ClientPortalAreaKey;
  record_type: string;
  status: ClientAreaRecordStatus;
  data: JsonObject;
  created_at: string;
  updated_at: string;
}

export interface ClientAreaRecordInput {
  record_type: string;
  status: 'draft' | 'submitted';
  data: JsonObject;
}

export interface ClientAreaDraftUpdate {
  data: JsonObject;
  status?: 'draft' | 'submitted';
}

export interface ClientAreaReplyInput {
  text: string;
  file_ids?: string[];
}

export interface ClientAreaActionReplyInput {
  transaction_id?: string;
  statement_id?: string;
  answer: 'receipt_will_follow' | 'no_receipt_available' | 'comment';
  comment?: string;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getClientAuthToken();
  const headers = new Headers(init?.headers);
  headers.set('Accept', 'application/json');
  if (init?.body) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetchWithBackendFallback(`/api/client/areas/${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });
  if (!response.ok) {
    let detail = `Request failed (${response.status}).`;
    try {
      const body = await response.json() as { detail?: unknown };
      if (typeof body.detail === 'string') {
        detail = body.detail;
      } else if (body.detail && typeof body.detail === 'object' && 'message' in body.detail && typeof (body.detail as { message?: unknown }).message === 'string') {
        detail = (body.detail as { message: string }).message;
      }
    } catch {
      // Keep the HTTP status message when the server does not return JSON.
    }
    throw new Error(detail);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function getClientAreaRecords(
  area: ClientPortalAreaKey,
  signal?: AbortSignal,
): Promise<ClientAreaRecord[]> {
  return request<ClientAreaRecord[]>(`${area}/records`, { method: 'GET', signal, cache: 'no-store' });
}

export function createClientAreaRecord(
  area: ClientPortalAreaKey,
  input: ClientAreaRecordInput,
): Promise<ClientAreaRecord> {
  return request<ClientAreaRecord>(`${area}/records`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateClientAreaDraft(
  area: ClientPortalAreaKey,
  recordId: string,
  update: ClientAreaDraftUpdate,
): Promise<ClientAreaRecord> {
  return request<ClientAreaRecord>(`${area}/records/${encodeURIComponent(recordId)}`, {
    method: 'PATCH',
    body: JSON.stringify(update),
  });
}

export function deleteClientAreaDraft(
  area: ClientPortalAreaKey,
  recordId: string,
): Promise<void> {
  return request<void>(`${area}/records/${encodeURIComponent(recordId)}`, { method: 'DELETE' });
}

export function replyToClientAreaRecord(
  area: ClientPortalAreaKey,
  recordId: string,
  input: ClientAreaReplyInput,
): Promise<ClientAreaRecord> {
  return request<ClientAreaRecord>(`${area}/records/${encodeURIComponent(recordId)}/reply`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function replyToClientAreaActionRequest(
  area: ClientPortalAreaKey,
  recordId: string,
  input: ClientAreaActionReplyInput,
): Promise<ClientAreaRecord> {
  return request<ClientAreaRecord>(`${area}/records/${encodeURIComponent(recordId)}/action-reply`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function markClientAreaRecordPaid(
  area: ClientPortalAreaKey,
  recordId: string,
): Promise<ClientAreaRecord> {
  return request<ClientAreaRecord>(`${area}/records/${encodeURIComponent(recordId)}/paid`, { method: 'POST' });
}
