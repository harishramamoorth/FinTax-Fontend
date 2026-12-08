import type { PortalItemType } from '../client/domain/itemTypes';
import type { ItemWorkflowStatus } from '../client/domain/clientStatus';
import type { StaffInvoiceStatus } from '../client/domain/invoiceStatus';

export type SyncArea = 'stamm' | 'inv' | 'vert' | 'post' | 'fibu' | 'lohn' | 'term';

export interface ClientPortalSubmission {
  id: string;
  clientKey: string;
  companyName: string;
  area: SyncArea;
  title: string;
  detail: string;
  files?: PortalItemAttachment[];
  createdAt: string;
  status: 'new' | 'reviewed';
}

export interface AdminToClientQuery {
  id: string;
  clientKey: string;
  area: SyncArea;
  refLabel: string;
  from: string;
  text: string;
  createdAt: string;
  answered?: boolean;
  answer?: string;
}

export interface PortalItemAttachment {
  id: string;
  name: string;
  sizeBytes?: number;
  mimeType?: string;
  driveFileId?: string;
}

export interface PortalThreadEntry {
  id: string;
  authorRole: 'client' | 'staff' | 'admin' | 'system';
  authorName: string;
  text: string;
  createdAt: string;
  files?: PortalItemAttachment[];
}

export interface PortalHistoryEntry {
  at: string;
  actor: string;
  fromStatus?: ItemWorkflowStatus;
  toStatus: ItemWorkflowStatus;
  note?: string;
}

export interface PortalItem {
  id: string;
  type: PortalItemType;
  area: SyncArea;
  kd: number;
  clientKey: string;
  companyName: string;
  received: string;
  due?: string;
  status: ItemWorkflowStatus;
  assignee?: string;
  title: string;
  data: Record<string, string | number | boolean | null | undefined>;
  files: PortalItemAttachment[];
  history: PortalHistoryEntry[];
  thread: PortalThreadEntry[];
  clientMessage?: string;
  staffChecklist?: Record<string, boolean>;
}

export interface SyncedInvoiceRecord {
  id: string;
  kd: number;
  clientKey: string;
  clientName: string;
  period: string;
  date: string;
  due: string;
  amount: number;
  status: StaffInvoiceStatus;
  stage?: string;
  paymentReference?: string;
}

export interface ClientCapabilitiesConfig {
  clientKey: string;
  kd: number;
  companyName: string;
  contactName: string;
  advisorName: string;
  advisorHours: string;
  advisorOffice: string;
  legalForm: string;
  situation: 'new_business' | 'existing_no_adviser' | 'switching_adviser';
  payrollEnabled: boolean;
  cashBookEnabled: boolean;
  sofortEnabled: boolean;
  userRole: 'owner' | 'accounting';
}

const SUBMISSIONS_KEY = 'fintax_portal_submissions_v1';
const ADMIN_QUERIES_KEY = 'fintax_admin_queries_v1';
const ITEMS_KEY = 'fintax_portal_items_v3';
const INVOICES_KEY = 'fintax_portal_invoices_v1';
const CAPS_KEY = 'fintax_portal_capabilities_v1';
export const PORTAL_SYNC_EVENT = 'fintax-portal-sync-changed';

const SENSITIVE_FIELD_RE = /(iban|bic|taxid|steuerid|taxno|steuernr|sv|svn|pin|bgpin|password)/i;

function emitSyncChange(reason: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(PORTAL_SYNC_EVENT, { detail: { reason, at: Date.now() } }));
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('fintax_portal_sync');
      ch.postMessage({ reason, at: Date.now() });
      ch.close();
    }
  } catch {}
}

/**
 * Strips raw sensitive values before caching portal items in browser storage so full IBAN / Tax ID / SV
 * numbers are never leaked in localStorage.
 */
function sanitizeDataForBrowserCache(
  data: Record<string, string | number | boolean | null | undefined>,
): Record<string, string | number | boolean | null | undefined> {
  const out: Record<string, string | number | boolean | null | undefined> = {};
  for (const [k, v] of Object.entries(data || {})) {
    if (typeof v === 'string' && SENSITIVE_FIELD_RE.test(k) && v.length > 4) {
      out[k] = `••••${v.slice(-4)}`;
    } else {
      out[k] = v;
    }
  }
  return out;
}

const SEEDED_ITEMS: PortalItem[] = [
  {
    id: 'item_receipt_k0017',
    type: 'cash',
    area: 'fibu',
    kd: 750,
    clientKey: '07_002_haris',
    companyName: 'Muster Gastro GmbH',
    received: '2026-12-03',
    due: '2026-12-10',
    status: 'Rückfrage',
    assignee: 'M. Niazi',
    title: 'Receipt K-0017 missing from cash book (REWE €48.20)',
    data: { entryNo: 'K-0017', merchant: 'REWE Markt', amountEur: '48.20', period: 'December 2026' },
    files: [],
    history: [
      { at: '2026-12-03T09:10:00Z', actor: 'Client', toStatus: 'Neu', note: 'Cash book exported' },
      { at: '2026-12-04T11:30:00Z', actor: 'M. Niazi', fromStatus: 'Neu', toStatus: 'Rückfrage', note: 'Asked for receipt K-0017 photo' },
    ],
    thread: [
      {
        id: 'msg_1',
        authorRole: 'staff',
        authorName: 'M. Niazi · FinTax',
        text: 'Receipt K-0017 (REWE €48.20) is missing from your cash book. Please upload a photo or PDF here.',
        createdAt: '2026-12-04T11:30:00Z',
      },
    ],
    clientMessage: 'Receipt K-0017 is missing from your cash book (REWE €48.20).',
  },
  {
    id: 'item_stamm_ausweis',
    type: 'stamm',
    area: 'stamm',
    kd: 750,
    clientKey: '07_002_haris',
    companyName: 'Muster Gastro GmbH',
    received: '2026-12-02',
    status: 'Rückfrage',
    assignee: 'M. Niazi',
    title: 'ID back side blurry — please re-upload',
    data: { documentKey: 'd_ausweis', label: 'ID copy' },
    files: [{ id: 'f_ausweis_front', name: 'ID_Front_Muster.jpg', sizeBytes: 412000 }],
    history: [
      { at: '2026-12-02T14:00:00Z', actor: 'Client', toStatus: 'Neu' },
      { at: '2026-12-03T08:45:00Z', actor: 'M. Niazi', fromStatus: 'Neu', toStatus: 'Rückfrage', note: 'Back side blurry' },
    ],
    thread: [
      {
        id: 'msg_2',
        authorRole: 'staff',
        authorName: 'M. Niazi · FinTax',
        text: 'Please retake photo of back of ID — the address line is unreadable.',
        createdAt: '2026-12-03T08:45:00Z',
      },
    ],
    clientMessage: 'Please retake a clear photo of the back of your ID card.',
  },
  {
    id: 'item_contract_lease',
    type: 'contract',
    area: 'vert',
    kd: 750,
    clientKey: '07_002_haris',
    companyName: 'Muster Gastro GmbH',
    received: '2026-12-01',
    status: 'In Bearbeitung',
    assignee: 'M. Niazi',
    title: 'Kitchen equipment leasing — Metro Leasing GmbH',
    data: { kind: 'New contract', contractType: 'Leasing', partner: 'Metro Leasing GmbH', monthlyEur: '390.00', interval: 'Monthly' },
    files: [{ id: 'f_lease_pdf', name: 'Metro_Kitchen_Leasing_2026.pdf', sizeBytes: 980000 }],
    history: [
      { at: '2026-12-01T10:15:00Z', actor: 'Client', toStatus: 'Neu' },
      { at: '2026-12-02T09:20:00Z', actor: 'M. Niazi', fromStatus: 'Neu', toStatus: 'In Bearbeitung' },
    ],
    thread: [],
  },
  {
    id: 'item_letter_fa',
    type: 'letter',
    area: 'post',
    kd: 750,
    clientKey: '07_002_haris',
    companyName: 'Muster Gastro GmbH',
    received: '2026-12-04',
    due: '2026-12-12',
    status: 'Neu',
    assignee: 'M. Niazi',
    title: 'Finanzamt Mitte — VAT Q3 enquiry letter',
    data: { sender: 'Tax office (Finanzamt)', reference: 'USt-2026-Q3', receivedDate: '2026-12-04', wish: 'Check & reply' },
    files: [{ id: 'f_fa_letter', name: 'Finanzamt_Mitte_Q3.pdf', sizeBytes: 540000 }],
    history: [{ at: '2026-12-04T15:00:00Z', actor: 'Client', toStatus: 'Neu' }],
    thread: [],
  },
  {
    id: 'item_payroll_ts',
    type: 'ts',
    area: 'lohn',
    kd: 750,
    clientKey: '07_002_haris',
    companyName: 'Muster Gastro GmbH',
    received: '2026-11-29',
    status: 'Erledigt',
    assignee: 'Lohn Team',
    title: 'October 2026 payslips released (5 employees)',
    data: { period: 'October 2026', employeesCount: 5 },
    files: [{ id: 'f_payslips_oct', name: 'Payslips_Oct_2026_Bundle.pdf', sizeBytes: 1240000 }],
    history: [
      { at: '2026-11-25T11:00:00Z', actor: 'Client', toStatus: 'Neu' },
      { at: '2026-11-29T16:10:00Z', actor: 'Lohn Team', fromStatus: 'In Bearbeitung', toStatus: 'Erledigt' },
    ],
    thread: [],
  },
];

const SEEDED_INVOICES: SyncedInvoiceRecord[] = [
  { id: 'R-2026-118', kd: 750, clientKey: '07_002_haris', clientName: 'Muster Gastro GmbH', period: 'Nov 2026', date: '2026-11-05', due: '2026-11-20', amount: 476.0, status: 'over', paymentReference: 'KD 750 · R-2026-118' },
  { id: 'R-2026-124', kd: 750, clientKey: '07_002_haris', clientName: 'Muster Gastro GmbH', period: 'Dec 2026', date: '2026-12-02', due: '2026-12-18', amount: 357.0, status: 'open', paymentReference: 'KD 750 · R-2026-124' },
  { id: 'R-2026-099', kd: 750, clientKey: '07_002_haris', clientName: 'Muster Gastro GmbH', period: 'Oct 2026', date: '2026-10-04', due: '2026-10-19', amount: 476.0, status: 'paid', paymentReference: 'KD 750 · R-2026-099' },
  { id: 'R-2026-130', kd: 750, clientKey: '07_002_haris', clientName: 'Muster Gastro GmbH', period: 'Dec 2026 (Draft)', date: '2026-12-06', due: '2026-12-22', amount: 220.0, status: 'draft', paymentReference: 'KD 750 · DRAFT' },
];

const SEEDED_ITEM_IDS = new Set(SEEDED_ITEMS.map((item) => item.id));
const SEEDED_INVOICE_IDS = new Set(SEEDED_INVOICES.map((invoice) => invoice.id));

export function readPortalItems(clientKey?: string, includeSeeded = true): PortalItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ITEMS_KEY);
    let items: PortalItem[] = raw ? (JSON.parse(raw) as PortalItem[]) : includeSeeded ? SEEDED_ITEMS : [];
    if (!raw && includeSeeded) {
      window.localStorage.setItem(ITEMS_KEY, JSON.stringify(SEEDED_ITEMS));
    }
    if (!includeSeeded) items = items.filter((item) => !SEEDED_ITEM_IDS.has(item.id));
    if (clientKey === undefined) return items;
    const norm = clientKey.trim().toLowerCase();
    if (!norm) return [];
    return items.filter((item) => (item.clientKey || '').trim().toLowerCase() === norm);
  } catch {
    return includeSeeded && clientKey === undefined ? SEEDED_ITEMS : [];
  }
}

export function savePortalItems(items: PortalItem[], reason = 'items-updated'): PortalItem[] {
  const sanitized = items.map((item) => ({
    ...item,
    data: sanitizeDataForBrowserCache(item.data),
  }));
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(ITEMS_KEY, JSON.stringify(sanitized.slice(0, 150)));
    emitSyncChange(reason);
  }
  return sanitized;
}

export function createPortalItem(
  input: Omit<PortalItem, 'id' | 'received' | 'status' | 'history' | 'thread'> & {
    status?: ItemWorkflowStatus;
    initialNote?: string;
  },
): PortalItem {
  const nowIso = new Date().toISOString();
  const status: ItemWorkflowStatus = input.status || 'Neu';
  const entry: PortalItem = {
    id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type: input.type,
    area: input.area,
    kd: input.kd,
    clientKey: input.clientKey,
    companyName: input.companyName,
    received: nowIso.slice(0, 10),
    due: input.due,
    status,
    assignee: input.assignee || 'M. Niazi',
    title: input.title,
    data: sanitizeDataForBrowserCache(input.data || {}),
    files: input.files || [],
    history: [
      {
        at: nowIso,
        actor: input.companyName || 'Client',
        toStatus: status,
        note: input.initialNote,
      },
    ],
    thread: [],
    clientMessage: input.clientMessage,
  };
  const current = readPortalItems();
  savePortalItems([entry, ...current], 'item-created');

  // Mirror into legacy ClientPortalSubmission feed so older admin cards stay in sync
  pushClientSubmission({
    clientKey: input.clientKey,
    companyName: input.companyName,
    area: input.area,
    title: input.title,
    detail: input.initialNote || `${input.type.toUpperCase()} · ${entry.files.length} file(s)`,
  });

  return entry;
}

export function transitionPortalItemStatus(params: {
  itemId: string;
  nextStatus: ItemWorkflowStatus;
  actorName: string;
  actorRole: 'staff' | 'admin';
  messageToClient?: string;
}): PortalItem[] {
  const nowIso = new Date().toISOString();
  const next = readPortalItems().map((item) => {
    if (item.id !== params.itemId) return item;
    const thread = [...(item.thread || [])];
    if (params.messageToClient?.trim()) {
      thread.push({
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        authorRole: params.actorRole,
        authorName: params.actorName,
        text: params.messageToClient.trim(),
        createdAt: nowIso,
      });
    }
    return {
      ...item,
      status: params.nextStatus,
      assignee: item.assignee || params.actorName,
      clientMessage: params.messageToClient?.trim() || item.clientMessage,
      history: [
        ...(item.history || []),
        {
          at: nowIso,
          actor: params.actorName,
          fromStatus: item.status,
          toStatus: params.nextStatus,
          note: params.messageToClient?.trim(),
        },
      ],
      thread,
    };
  });
  return savePortalItems(next, 'item-status-changed');
}

/**
 * Client reply inside a Rückfrage item automatically returns status to 'In Bearbeitung' per Part A/E spec.
 */
export function replyToPortalItemAsClient(params: {
  itemId: string;
  authorName: string;
  text: string;
  files?: PortalItemAttachment[];
}): PortalItem[] {
  const nowIso = new Date().toISOString();
  const next = readPortalItems().map((item) => {
    if (item.id !== params.itemId) return item;
    const newFiles = params.files || [];
    const entry: PortalThreadEntry = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      authorRole: 'client',
      authorName: params.authorName,
      text: params.text.trim(),
      createdAt: nowIso,
      files: newFiles,
    };
    const nextStatus: ItemWorkflowStatus = item.status === 'Rückfrage' ? 'In Bearbeitung' : item.status;
    return {
      ...item,
      status: nextStatus,
      files: [...(item.files || []), ...newFiles],
      thread: [...(item.thread || []), entry],
      history: [
        ...(item.history || []),
        {
          at: nowIso,
          actor: params.authorName,
          fromStatus: item.status,
          toStatus: nextStatus,
          note: `Client replied (${newFiles.length} file(s))`,
        },
      ],
    };
  });
  return savePortalItems(next, 'client-replied');
}

export function readSyncedInvoices(clientKey?: string, includeSeeded = true): SyncedInvoiceRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(INVOICES_KEY);
    let list: SyncedInvoiceRecord[] = raw ? (JSON.parse(raw) as SyncedInvoiceRecord[]) : includeSeeded ? SEEDED_INVOICES : [];
    if (!raw && includeSeeded) window.localStorage.setItem(INVOICES_KEY, JSON.stringify(SEEDED_INVOICES));
    if (!includeSeeded) list = list.filter((invoice) => !SEEDED_INVOICE_IDS.has(invoice.id));
    if (clientKey === undefined) return list;
    const norm = clientKey.trim().toLowerCase();
    if (!norm) return [];
    return list.filter((invoice) => (invoice.clientKey || '').trim().toLowerCase() === norm);
  } catch {
    return includeSeeded && clientKey === undefined ? SEEDED_INVOICES : [];
  }
}

export function saveSyncedInvoices(invoices: SyncedInvoiceRecord[]): SyncedInvoiceRecord[] {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(INVOICES_KEY, JSON.stringify(invoices.slice(0, 120)));
    emitSyncChange('invoices-updated');
  }
  return invoices;
}

export function readClientCapabilities(clientKey: string, defaults?: Partial<ClientCapabilitiesConfig>): ClientCapabilitiesConfig {
  const fallback: ClientCapabilitiesConfig = {
    clientKey,
    kd: defaults?.kd ?? 0,
    companyName: defaults?.companyName || '',
    contactName: defaults?.contactName || '',
    advisorName: defaults?.advisorName || '',
    advisorHours: defaults?.advisorHours || '',
    advisorOffice: defaults?.advisorOffice || '',
    legalForm: defaults?.legalForm || '',
    situation: defaults?.situation || 'existing_no_adviser',
    payrollEnabled: defaults?.payrollEnabled ?? true,
    cashBookEnabled: defaults?.cashBookEnabled ?? true,
    sofortEnabled: defaults?.sofortEnabled ?? true,
    userRole: defaults?.userRole || 'owner',
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(`${CAPS_KEY}_${clientKey}`);
    if (!raw) return fallback;
    return { ...fallback, ...(JSON.parse(raw) as Partial<ClientCapabilitiesConfig>) };
  } catch {
    return fallback;
  }
}

export function saveClientCapabilities(clientKey: string, patch: Partial<ClientCapabilitiesConfig>): ClientCapabilitiesConfig {
  const next = { ...readClientCapabilities(clientKey), ...patch };
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(`${CAPS_KEY}_${clientKey}`, JSON.stringify(next));
    emitSyncChange('capabilities-updated');
  }
  return next;
}

export function readClientSubmissions(): ClientPortalSubmission[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SUBMISSIONS_KEY);
    return raw ? (JSON.parse(raw) as ClientPortalSubmission[]) : [];
  } catch {
    return [];
  }
}

export function pushClientSubmission(item: Omit<ClientPortalSubmission, 'id' | 'createdAt' | 'status'>): ClientPortalSubmission {
  const entry: ClientPortalSubmission = {
    ...item,
    id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    status: 'new',
  };
  if (typeof window !== 'undefined') {
    const next = [entry, ...readClientSubmissions()].slice(0, 100);
    window.localStorage.setItem(SUBMISSIONS_KEY, JSON.stringify(next));
    emitSyncChange('submission-added');
  }
  return entry;
}

export function markSubmissionReviewed(id: string): ClientPortalSubmission[] {
  const next = readClientSubmissions().map((s) => (s.id === id ? { ...s, status: 'reviewed' as const } : s));
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(SUBMISSIONS_KEY, JSON.stringify(next));
    emitSyncChange('submission-reviewed');
  }
  return next;
}

export function readAdminQueries(): AdminToClientQuery[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ADMIN_QUERIES_KEY);
    return raw ? (JSON.parse(raw) as AdminToClientQuery[]) : [];
  } catch {
    return [];
  }
}

export function pushAdminQuery(item: Omit<AdminToClientQuery, 'id' | 'createdAt' | 'answered'>): AdminToClientQuery {
  const entry: AdminToClientQuery = {
    ...item,
    id: `aq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString().slice(0, 10),
    answered: false,
  };
  if (typeof window !== 'undefined') {
    const next = [entry, ...readAdminQueries()].slice(0, 100);
    window.localStorage.setItem(ADMIN_QUERIES_KEY, JSON.stringify(next));
    emitSyncChange('admin-query-added');
  }
  return entry;
}

export function answerAdminQuery(id: string, answer: string): AdminToClientQuery[] {
  const next = readAdminQueries().map((q) => (q.id === id ? { ...q, answered: true, answer } : q));
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(ADMIN_QUERIES_KEY, JSON.stringify(next));
    emitSyncChange('admin-query-answered');
  }
  return next;
}
