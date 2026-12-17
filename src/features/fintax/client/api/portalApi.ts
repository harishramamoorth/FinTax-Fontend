import {
  answerAdminQuery,
  createPortalItem,
  pushAdminQuery,
  readAdminQueries,
  readClientCapabilities,
  readClientSubmissions,
  readPortalItems,
  readSyncedInvoices,
  replyToPortalItemAsClient,
  saveClientCapabilities,
  saveSyncedInvoices,
  transitionPortalItemStatus,
  type AdminToClientQuery,
  type ClientCapabilitiesConfig,
  type ClientPortalSubmission,
  type PortalItem,
  type PortalItemAttachment,
  type SyncArea,
  type SyncedInvoiceRecord,
} from '../../shared/portalSync';
import type { PortalItemType } from '../domain/itemTypes';
import type { ItemWorkflowStatus } from '../domain/clientStatus';
import { getBackendBaseUrl, getClientAuthToken } from '@/services/driveFiles';
import safeStorage from '@/lib/safeStorage';

export interface PortalSnapshot {
  items: PortalItem[];
  queries: AdminToClientQuery[];
  submissions: ClientPortalSubmission[];
  invoices: SyncedInvoiceRecord[];
  capabilities: ClientCapabilitiesConfig;
}

const PREF_REMIND_KEY = 'fintax_hero_remind_later_v1';

export function getHeroSnoozedUntil(): number {
  const raw = safeStorage.getItem(PREF_REMIND_KEY);
  const ts = raw ? Number(raw) : 0;
  return Number.isFinite(ts) ? ts : 0;
}

export function snoozeHeroReminder(hours = 4): void {
  const until = Date.now() + hours * 3600 * 1000;
  safeStorage.setItem(PREF_REMIND_KEY, String(until));
}

export function clearHeroSnooze(): void {
  safeStorage.removeItem(PREF_REMIND_KEY);
}

/**
 * Fetches access-checked files through Authorization header and opens/downloads
 * via a short-lived ephemeral blob URL (never exposing ?token= or raw Drive links in DOM).
 */
export async function openProtectedFile(params: {
  fileId: string;
  filename?: string;
  download?: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  const token = getClientAuthToken();
  const base = getBackendBaseUrl();
  const url = `${base}/api/files/${encodeURIComponent(params.fileId)}/content${params.download ? '?download=true' : ''}`;
  const popup = params.download ? null : window.open('', '_blank');
  if (!params.download && !popup) {
    return { ok: false, error: 'Your browser blocked the new tab. Allow pop-ups and try again.' };
  }

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    if (!res.ok) {
      popup?.close();
      return { ok: false, error: `File access denied or unavailable (${res.status}).` };
    }
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    if (params.download) {
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = params.filename || `fintax_${params.fileId}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } else if (popup) {
      popup.opener = null;
      popup.location.href = objUrl;
    }
    setTimeout(() => URL.revokeObjectURL(objUrl), 60_000);
    return { ok: true };
  } catch {
    popup?.close();
    return { ok: false, error: 'Could not reach file service. Please try again later.' };
  }
}

export async function fetchProtectedFileBlob(fileId: string): Promise<Blob> {
  const token = getClientAuthToken();
  const base = getBackendBaseUrl();
  const response = await fetch(`${base}/api/files/${encodeURIComponent(fileId)}/content`, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: 'include',
  });
  if (!response.ok) {
    throw new Error(`Could not load document preview (${response.status}).`);
  }
  return response.blob();
}

export function loadPortalSnapshot(
  clientKey: string,
  defaults?: Partial<ClientCapabilitiesConfig>,
): PortalSnapshot {
  // These portal records have no backend endpoints yet. Do not present
  // browser-local demo records as data synchronized with FinTax.
  return {
    items: [],
    queries: [],
    submissions: [],
    invoices: [],
    capabilities: readClientCapabilities(clientKey, defaults),
  };
}

export async function submitPortalItem(params: {
  type: PortalItemType;
  area: SyncArea;
  kd: number;
  clientKey: string;
  companyName: string;
  title: string;
  data: Record<string, string | number | boolean | null | undefined>;
  files?: PortalItemAttachment[];
  due?: string;
  initialNote?: string;
}): Promise<PortalItem> {
  return createPortalItem({ ...params, files: params.files || [] });
}

export async function submitClientReply(params: {
  itemId: string;
  authorName: string;
  text: string;
  files?: PortalItemAttachment[];
}): Promise<PortalItem[]> {
  return replyToPortalItemAsClient(params);
}

export async function updateItemStatusByStaff(params: {
  itemId: string;
  nextStatus: ItemWorkflowStatus;
  actorName: string;
  actorRole: 'staff' | 'admin';
  messageToClient?: string;
}): Promise<PortalItem[]> {
  return transitionPortalItemStatus(params);
}

export {
  answerAdminQuery,
  pushAdminQuery,
  readClientCapabilities,
  saveClientCapabilities,
  saveSyncedInvoices,
  type AdminToClientQuery,
  type ClientCapabilitiesConfig,
  type PortalItem,
  type PortalItemAttachment,
  type SyncedInvoiceRecord,
};
