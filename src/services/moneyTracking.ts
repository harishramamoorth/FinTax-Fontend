import { fetchWithBackendFallback, getBackendBaseUrl, getClientAuthToken } from './driveFiles';
import { validateIbanCountryAware } from '@/lib/ibanAndCurrency';

export type ClientHealthStatus = 'no_data' | 'waiting' | 'healthy' | 'needs_attention' | 'critical';

export interface SavedBankAccount {
  id: string;
  type: 'bank' | 'cash';
  country: string;
  bank_name: string;
  bic: string;
  iban: string;
  account_no: string;
  currency: string;
  cash_method: string;
  custodian: string;
  needs_admin_check?: boolean;
}

export interface MoneyStatementItem {
  id: string;
  client_id: string;
  account_id: string;
  type: 'bank' | 'cash';
  country: string;
  bank_name: string;
  bic: string;
  iban: string;
  account_no: string;
  cash_method: string;
  custodian: string;
  linked_bank_account_id: string;
  currency: string;
  month: string;
  period_from: string;
  period_to: string;
  opening_balance: string;
  closing_balance: string;
  total_in: string;
  total_out: string;
  balance_status: 'verified' | 'mismatch' | 'pending';
  balance_diff: string;
  iban_mismatch: boolean;
  file_iban: string;
  file_url: string;
  file_hash: string;
  source: 'pdf_text' | 'ocr' | 'csv' | 'manual';
  client_note: string;
  filename: string;
  drive_file_id: string;
  drive_sync_status?: 'synced' | 'failed';
  status: 'Received' | 'Needs attention' | 'Verified';
  transactions_count?: number | null;
  created_at: string;
}

export interface MoneyLinkedDocument {
  match_id: string;
  document_id: string;
  filename: string;
  vendor: string;
  date: string;
  file_url: string;
  matched_amount: string;
  match_type: 'auto' | 'manual';
  status: 'confirmed' | 'suggested' | 'rejected';
  score: number;
}

export interface MoneyTransactionItem {
  id: string;
  statement_id: string;
  statement_file_url: string;
  statement_filename: string;
  iban_mismatch?: boolean;
  date: string;
  description: string;
  counterparty: string;
  amount_in: string;
  amount_out: string;
  currency: string;
  matched_amount: string;
  difference: string;
  status: 'matched' | 'partial' | 'unmatched' | 'pending';
  result_label?: string;
  is_cash_withdrawal: boolean;
  duplicate_flag: boolean;
  note: string;
  linked_documents: MoneyLinkedDocument[];
  suggested_matches: MoneyLinkedDocument[];
}

export interface MoneyAlertItem {
  id: string;
  month: string;
  statement_id?: string | null;
  transaction_id?: string | null;
  type: string;
  severity: 'red' | 'yellow' | 'info';
  message: string;
  resolved: boolean;
  resolved_by?: string;
  note: string;
  created_at: string;
}

export interface MoneyDocumentItem {
  id: string;
  filename: string;
  document_type: string;
  vendor: string;
  date: string;
  amount: string;
  currency: string;
  month: string;
  file_url: string;
  is_linked: boolean;
  receipt_status?: string;
}

export interface MoneyAuditLogItem {
  id: string;
  actor_role: string;
  actor_name: string;
  action: string;
  target_type: string;
  target_id: string;
  note: string;
  before?: Record<string, any> | null;
  after?: Record<string, any> | null;
  created_at: string;
}

export interface AdminMoneyClientSummary {
  client_id: string;
  company_name: string;
  health: ClientHealthStatus;
  accounts_count: number;
  bank_accounts_count: number;
  cash_accounts_count: number;
  expected_statements: number;
  statements_count: number;
  bank_statements_count: number;
  cash_statements_count: number;
  bookkeeping_submissions_count: number;
  transactions_count: number;
  excluded_iban_mismatch_statements_count: number;
  excluded_iban_mismatch_transactions_count: number;
  excluded_iban_mismatch_total_in: string;
  excluded_iban_mismatch_total_out: string;
  open_alerts: number;
  total_in: string;
  total_out: string;
  documented: string;
  documented_pct: number;
  unexplained: string;
  currency: string;
  last_upload_at: string;
  latest_bookkeeping_update_at: string;
}

export interface MoneyNoticeItem {
  id: string;
  filename: string;
  document_type: string;
  vendor: string;
  due_date: string;
  amount: string;
  currency: string;
  file_url: string;
}

export interface AdminClientMoneyDetail {
  client_id: string;
  client_name?: string;
  currency: string;
  health: ClientHealthStatus;
  is_provisional?: boolean;
  processing_files_count?: number;
  data_version?: string;
  last_updated?: string;
  summary: {
    total_in: string;
    total_out: string;
    receipt_matched?: string;
    explained_only?: string;
    documented: string;
    unexplained: string;
    progress_pct: number;
  };
  bank?: {
    accounts_count: number;
    statements_count: number;
    opening_balance: string;
    closing_balance: string;
    total_in: string;
    total_out: string;
    has_mismatch: boolean;
  };
  cash?: {
    accounts_count: number;
    statements_count: number;
    entries_count: number;
    closing_balance: string;
    total_in: string;
    total_out: string;
  };
  receipts?: {
    total_count: number;
    linked_count: number;
    unlinked_count: number;
    needs_review_count?: number;
    notices_count?: number;
    total_amount: string;
  };
  excluded_iban_mismatch: {
    statements_count: number;
    transactions_count: number;
    total_in: string;
    total_out: string;
  };
  accounts: SavedBankAccount[];
  statements: MoneyStatementItem[];
  all_months: string[];
  monthly_flow: Array<{ month: string; total_in: string; total_out: string }>;
  top_counterparties: Array<{ name: string; total_out: string }>;
  transactions: MoneyTransactionItem[];
  alerts: MoneyAlertItem[];
  documents: MoneyDocumentItem[];
  notices?: MoneyNoticeItem[];
  audit_logs: MoneyAuditLogItem[];
}

export interface AdminClientBookkeepingRecord {
  id: string;
  record_type: 'bank_account' | 'bookkeeping_submission' | 'action_request';
  status: string;
  data: {
    account_id?: string;
    amount?: string | number;
    bank_name?: string;
    cash_method?: string;
    count?: string | number;
    custodian?: string;
    date?: string;
    description?: string;
    direction?: string;
    document_group?: string;
    drive_path?: string;
    file_id?: string;
    file_hash?: string;
    file_name?: string;
    label?: string;
    last4?: string;
    money_account_id?: string;
    notes?: string;
    period?: string;
    source_document_group?: string;
    superseded_by_cash_statement_id?: string;
    admin_note?: string;
    message?: string;
    items?: Array<{
      transaction_id?: string;
      statement_id?: string;
      date?: string;
      clean_counterparty?: string;
      amount?: string;
      currency?: string;
      account_label?: string;
      month?: string;
      reason?: string;
      client_response?: {
        answer: 'receipt_will_follow' | 'no_receipt_available' | 'comment';
        comment?: string;
      };
    }>;
  };
  created_at: string;
  updated_at?: string;
}

export interface ClientMoneySummary {
  client_id: string;
  statements: MoneyStatementItem[];
  documents?: Array<MoneyDocumentItem & { drive_file_id: string }>;
  expected_accounts_count: number;
  received_accounts_count: number;
  missing_accounts: Array<{ account_id: string; label: string; type: string }>;
  alerts: MoneyAlertItem[];
  documents_needed: Array<{
    transaction_id: string;
    statement_id: string;
    account_id: string;
    iban: string;
    date: string;
    description: string;
    amount: string;
    currency: string;
    explained_amount: string;
    unexplained_amount: string;
    status: string;
  }>;
}

export interface StatementPreviewResult {
  filename: string;
  file_hash: string;
  source: 'pdf_text' | 'ocr' | 'csv' | 'manual';
  file_iban: string;
  duplicate: {
    id: string;
    filename: string;
    month: string;
    iban: string;
    created_at: string;
  } | null;
  transactions: Array<{
    date: string;
    description: string;
    amount_in: string;
    amount_out: string;
  }>;
}

export function validateIbanMod97(raw: string, expectedCountry?: string): { valid: boolean; normalized: string; error: string } {
  const res = validateIbanCountryAware(raw, expectedCountry);
  return { valid: res.valid, normalized: res.normalized, error: res.error };
}

function moneyAuthHeaders(headers: Record<string, string> = {}): Record<string, string> {
  const token = getClientAuthToken();
  return {
    ...headers,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function fetchAdminMoneyRead(endpoint: string): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetchWithBackendFallback(endpoint, {
        headers: moneyAuthHeaders({ 'x-user-role': 'admin' }),
        cache: 'no-store',
      });
      if (attempt === 0 && [502, 503, 504].includes(response.status)) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        continue;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt > 0 || !(error instanceof TypeError)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
  }
  throw lastError;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStatementPreviewResult(value: unknown): value is StatementPreviewResult {
  if (
    !isRecord(value) ||
    typeof value.filename !== 'string' ||
    typeof value.file_hash !== 'string' ||
    (value.source !== 'pdf_text' && value.source !== 'ocr' && value.source !== 'csv' && value.source !== 'manual') ||
    typeof value.file_iban !== 'string' ||
    !Array.isArray(value.transactions) ||
    !value.transactions.every(
      (transaction) =>
        isRecord(transaction) &&
        typeof transaction.date === 'string' &&
        typeof transaction.description === 'string' &&
        typeof transaction.amount_in === 'string' &&
        typeof transaction.amount_out === 'string',
    )
  ) {
    return false;
  }
  return value.duplicate === null || (
    isRecord(value.duplicate) &&
    typeof value.duplicate.id === 'string' &&
    typeof value.duplicate.filename === 'string' &&
    typeof value.duplicate.month === 'string' &&
    typeof value.duplicate.iban === 'string' &&
    typeof value.duplicate.created_at === 'string'
  );
}

function isClientMoneySummary(value: unknown): value is ClientMoneySummary {
  return (
    isRecord(value) &&
    typeof value.client_id === 'string' &&
    Array.isArray(value.statements) &&
    typeof value.expected_accounts_count === 'number' &&
    typeof value.received_accounts_count === 'number' &&
    Array.isArray(value.missing_accounts) &&
    Array.isArray(value.alerts) &&
    Array.isArray(value.documents_needed) &&
    (value.documents === undefined || Array.isArray(value.documents))
  );
}

function isAdminClientMoneyDetail(value: unknown): value is AdminClientMoneyDetail {
  return (
    isRecord(value) &&
    typeof value.client_id === 'string' &&
    typeof value.currency === 'string' &&
    isRecord(value.summary) &&
    isRecord(value.excluded_iban_mismatch) &&
    Array.isArray(value.accounts) &&
    Array.isArray(value.statements) &&
    Array.isArray(value.all_months) &&
    Array.isArray(value.monthly_flow) &&
    Array.isArray(value.top_counterparties) &&
    Array.isArray(value.transactions) &&
    Array.isArray(value.alerts) &&
    Array.isArray(value.documents) &&
    Array.isArray(value.audit_logs)
  );
}

export async function fetchSavedBankAccounts(clientId: string): Promise<SavedBankAccount[]> {
  const res = await fetchWithBackendFallback(`/api/money/saved-accounts?client_id=${encodeURIComponent(clientId)}`, {
    headers: moneyAuthHeaders(),
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Failed to load saved accounts.' }));
    throw new Error(error.detail || 'Failed to load saved accounts.');
  }
  const data = await res.json();
  if (!Array.isArray(data.accounts)) throw new Error('Saved accounts response was invalid.');
  return data.accounts;
}

export async function previewStatementExtraction(form: FormData): Promise<StatementPreviewResult> {
  const res = await fetchWithBackendFallback('/api/money/statements/extract-preview', {
    method: 'POST',
    headers: moneyAuthHeaders(),
    body: form,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Extraction preview failed.' }));
    throw new Error(err.detail || 'Extraction preview failed.');
  }
  const data: unknown = await res.json();
  if (!isStatementPreviewResult(data)) {
    throw new Error('Statement extraction preview response was invalid.');
  }
  return data;
}

export async function uploadMoneyStatement(form: FormData): Promise<MoneyStatementItem> {
  const res = await fetchWithBackendFallback('/api/money/statements/upload', {
    method: 'POST',
    headers: moneyAuthHeaders(),
    body: form,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Statement upload failed.' }));
    throw new Error(err.detail || 'Statement upload failed.');
  }
  const data = await res.json();
  const statement = data.statement as MoneyStatementItem | undefined;
  if (!statement?.drive_file_id || statement.drive_sync_status !== 'synced') {
    throw new Error('The statement was not confirmed in Google Drive. Please retry the upload.');
  }
  return statement;
}

export async function fetchClientMoneySummary(clientId: string, month?: string): Promise<ClientMoneySummary> {
  const qs = new URLSearchParams({ client_id: clientId });
  if (month) qs.set('month', month);
  const res = await fetchWithBackendFallback(`/api/money/client/summary?${qs.toString()}`, {
    headers: moneyAuthHeaders(),
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Failed to load bookkeeping summary.' }));
    throw new Error(error.detail || 'Failed to load bookkeeping summary.');
  }
  const data: unknown = await res.json();
  if (!isClientMoneySummary(data)) {
    throw new Error('Bookkeeping summary response was invalid.');
  }
  return data;
}

export async function fetchAdminMoneyClients(month?: string): Promise<AdminMoneyClientSummary[]> {
  const qs = month && month !== 'all' ? `?month=${encodeURIComponent(month)}` : '';
  const res = await fetchAdminMoneyRead(`/api/money/admin/clients${qs}`);
  if (!res.ok) throw new Error('Failed to load client money-tracking list.');
  const data: unknown = await res.json();
  if (!isRecord(data) || !Array.isArray(data.clients)) {
    throw new Error('Client money-tracking list response was invalid.');
  }
  return data.clients as AdminMoneyClientSummary[];
}

export async function fetchAdminClientMoneyDetail(
  clientId: string,
  filters?: { month?: string; iban?: string; type?: string; status?: string }
): Promise<AdminClientMoneyDetail> {
  const qs = new URLSearchParams();
  if (filters?.month && filters.month !== 'all') qs.set('month', filters.month);
  if (filters?.iban && filters.iban !== 'all') qs.set('iban', filters.iban);
  if (filters?.type && filters.type !== 'all') qs.set('type', filters.type);
  if (filters?.status && filters.status !== 'all') qs.set('status', filters.status);
  const query = qs.toString() ? `?${qs.toString()}` : '';
  const res = await fetchAdminMoneyRead(
    `/api/money/admin/client/${encodeURIComponent(clientId)}${query}`,
  );
  if (!res.ok) throw new Error('Failed to load client money-tracking detail.');
  const data: unknown = await res.json();
  if (!isAdminClientMoneyDetail(data)) {
    throw new Error('Client money-tracking detail response was invalid.');
  }
  return data;
}

export async function fetchAdminClientBookkeepingRecords(
  clientId: string,
): Promise<AdminClientBookkeepingRecord[]> {
  const query = new URLSearchParams({ client_folder: clientId, limit: '500' });
  const res = await fetchWithBackendFallback(
    `/api/client/areas/staff/fibu/records?${query.toString()}`,
    {
      headers: moneyAuthHeaders({ 'x-user-role': 'admin' }),
      cache: 'no-store',
    },
  );
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Failed to load client bookkeeping submissions.' }));
    throw new Error(error.detail || 'Failed to load client bookkeeping submissions.');
  }
  const data = await res.json() as { records?: AdminClientBookkeepingRecord[] };
  return Array.isArray(data.records) ? data.records : [];
}

export async function updateAdminClientBookkeepingRecord(
  recordId: string,
  updates: {
    status: 'submitted' | 'in_review' | 'needs_information' | 'approved' | 'rejected' | 'done';
    query_text?: string;
  },
): Promise<AdminClientBookkeepingRecord> {
  const res = await fetchWithBackendFallback(
    `/api/client/areas/staff/fibu/records/${encodeURIComponent(recordId)}`,
    {
      method: 'PATCH',
      headers: moneyAuthHeaders({ 'Content-Type': 'application/json', 'x-user-role': 'admin' }),
      body: JSON.stringify(updates),
    },
  );
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Could not update the client bookkeeping record.' }));
    throw new Error(error.detail || 'Could not update the client bookkeeping record.');
  }
  return (await res.json()) as AdminClientBookkeepingRecord;
}

export async function deleteAdminClientBookkeepingRecord(recordId: string): Promise<void> {
  const res = await fetchWithBackendFallback(
    `/api/client/areas/staff/fibu/records/${encodeURIComponent(recordId)}`,
    {
      method: 'DELETE',
      headers: moneyAuthHeaders({ 'x-user-role': 'admin' }),
    },
  );
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Could not remove the client bookkeeping record.' }));
    throw new Error(error.detail || 'Could not remove the client bookkeeping record.');
  }
}

export async function deleteMoneyTransactionCascade(txId: string): Promise<{ ok: boolean; deleted_transaction_id: string }> {
  const res = await fetchWithBackendFallback(
    `/api/money/admin/transactions/${encodeURIComponent(txId)}`,
    {
      method: 'DELETE',
      headers: moneyAuthHeaders({ 'x-user-role': 'admin' }),
    },
  );
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Could not delete transaction.' }));
    throw new Error(error.detail || 'Could not delete transaction.');
  }
  return res.json();
}

export async function fetchAdminClientBookkeepingFile(fileId: string): Promise<Blob> {
  const res = await fetchWithBackendFallback(
    `/api/files/${encodeURIComponent(fileId)}/staff-content`,
    { headers: moneyAuthHeaders() },
  );
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Failed to download client file.' }));
    throw new Error(error.detail || 'Failed to download client file.');
  }
  return res.blob();
}

export async function markTransactionExplained(txId: string, note: string, actorName = 'Admin'): Promise<void> {
  const res = await fetchWithBackendFallback(`/api/money/admin/transactions/${encodeURIComponent(txId)}/explain`, {
    method: 'POST',
    headers: moneyAuthHeaders({ 'Content-Type': 'application/json', 'x-user-role': 'admin' }),
    body: JSON.stringify({ note, actor_name: actorName }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Failed to mark explained.' }));
    throw new Error(err.detail || 'Failed to mark explained.');
  }
}

export async function editTransactionRow(
  txId: string,
  updates: { date?: string; description?: string; amount_in?: string; amount_out?: string; actor_name?: string }
): Promise<void> {
  const res = await fetchWithBackendFallback(`/api/money/admin/transactions/${encodeURIComponent(txId)}`, {
    method: 'PATCH',
    headers: moneyAuthHeaders({ 'Content-Type': 'application/json', 'x-user-role': 'admin' }),
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Failed to update transaction.' }));
    throw new Error(err.detail || 'Failed to update transaction.');
  }
}

export async function manualMatchTransaction(
  txId: string,
  documentId: string,
  matchedAmount?: string,
  actorName = 'Admin'
): Promise<void> {
  const res = await fetchWithBackendFallback(`/api/money/admin/transactions/${encodeURIComponent(txId)}/match`, {
    method: 'POST',
    headers: moneyAuthHeaders({ 'Content-Type': 'application/json', 'x-user-role': 'admin' }),
    body: JSON.stringify({ document_id: documentId, matched_amount: matchedAmount || null, actor_name: actorName }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Manual match failed.' }));
    throw new Error(err.detail || 'Manual match failed.');
  }
}

export async function decideSuggestedMatch(matchId: string, decision: 'confirm' | 'reject', actorName = 'Admin'): Promise<void> {
  const res = await fetchWithBackendFallback(`/api/money/admin/matches/${encodeURIComponent(matchId)}/decide`, {
    method: 'POST',
    headers: moneyAuthHeaders({ 'Content-Type': 'application/json', 'x-user-role': 'admin' }),
    body: JSON.stringify({ decision, actor_name: actorName }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Failed to decide suggested match.' }));
    throw new Error(err.detail || 'Failed to decide suggested match.');
  }
}

export async function requestMissingDocumentForAlert(alertId: string, note = '', actorName = 'Admin'): Promise<{ message_sent: string }> {
  const res = await fetchWithBackendFallback(`/api/money/admin/alerts/${encodeURIComponent(alertId)}/request-document`, {
    method: 'POST',
    headers: moneyAuthHeaders({ 'Content-Type': 'application/json', 'x-user-role': 'admin' }),
    body: JSON.stringify({ note, actor_name: actorName }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Request failed.' }));
    throw new Error(err.detail || 'Request failed.');
  }
  return await res.json();
}

export async function requestMissingStatement(
  clientId: string,
  payload: {
    month: string;
    account_id?: string;
    bank_name?: string;
    iban?: string;
    note?: string;
  },
): Promise<{ ok: boolean }> {
  const res = await fetchWithBackendFallback(
    `/api/money/admin/client/${encodeURIComponent(clientId)}/request-statement`,
    {
      method: 'POST',
      headers: moneyAuthHeaders({ 'Content-Type': 'application/json', 'x-user-role': 'admin' }),
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Could not send statement request.' }));
    throw new Error(error.detail || 'Could not send statement request.');
  }
  return res.json();
}

export async function bulkRequestMissingDocuments(
  clientId: string,
  transactionIds: string[],
  note = '',
  actorName = 'Admin'
): Promise<{ message_sent: string; count: number }> {
  const res = await fetchWithBackendFallback('/api/money/admin/transactions/bulk-request', {
    method: 'POST',
    headers: moneyAuthHeaders({ 'Content-Type': 'application/json', 'x-user-role': 'admin' }),
    body: JSON.stringify({ client_id: clientId, transaction_ids: transactionIds, note, actor_name: actorName }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Bulk request failed.' }));
    throw new Error(err.detail || 'Bulk request failed.');
  }
  return await res.json();
}

export function getAdminMoneyExportUrl(clientId: string, month?: string): string {
  const base = getBackendBaseUrl();
  const qs = month && month !== 'all' ? `?month=${encodeURIComponent(month)}` : '';
  return `${base}/api/money/admin/client/${encodeURIComponent(clientId)}/export.xlsx${qs}`;
}

export function getAdminMoneyPdfExportUrl(clientId: string, month?: string): string {
  const base = getBackendBaseUrl();
  const qs = month && month !== 'all' ? `?month=${encodeURIComponent(month)}` : '';
  return `${base}/api/money/admin/client/${encodeURIComponent(clientId)}/export.pdf${qs}`;
}

export async function deleteMoneyAccountCascade(accountId: string): Promise<void> {
  const res = await fetchWithBackendFallback(
    `/api/money/admin/accounts/${encodeURIComponent(accountId)}`,
    {
      method: 'DELETE',
      headers: moneyAuthHeaders({ 'x-user-role': 'admin' }),
    },
  );
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Could not delete bank account.' }));
    throw new Error(error.detail || 'Could not delete bank account.');
  }
}

export async function deleteMoneyDocumentCascade(docId: string): Promise<void> {
  const res = await fetchWithBackendFallback(
    `/api/money/admin/documents/${encodeURIComponent(docId)}?entire_file=true`,
    {
      method: 'DELETE',
      headers: moneyAuthHeaders({ 'x-user-role': 'admin' }),
    },
  );
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Could not delete receipt.' }));
    throw new Error(error.detail || 'Could not delete receipt.');
  }
}

export async function deleteMoneyStatementCascade(statementId: string): Promise<void> {
  const res = await fetchWithBackendFallback(
    `/api/money/admin/statements/${encodeURIComponent(statementId)}`,
    {
      method: 'DELETE',
      headers: moneyAuthHeaders({ 'x-user-role': 'admin' }),
    },
  );
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Could not delete statement.' }));
    throw new Error(error.detail || 'Could not delete statement.');
  }
}

export async function generateAgendaCsv(
  clientId: string,
  month: string,
  scope: 'bank' | 'cash',
  accountId?: string,
): Promise<{ ok: boolean; filename: string; rows: number; csv: string }> {
  const res = await fetchWithBackendFallback(
    `/api/money/admin/client/${encodeURIComponent(clientId)}/generate-csv`,
    {
      method: 'POST',
      headers: moneyAuthHeaders({ 'Content-Type': 'application/json', 'x-user-role': 'admin' }),
      body: JSON.stringify({ month, scope, account_id: accountId || null }),
    },
  );
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Could not generate CSV.' }));
    throw new Error(error.detail || 'Could not generate CSV.');
  }
  return res.json();
}

export async function cleanupClientMoneyData(
  clientId: string,
  resetAll = false,
): Promise<{ ok: boolean; orphans_deleted?: number; unresolved_alerts_cleared?: number }> {
  const qs = resetAll ? '?reset_all=true' : '';
  const res = await fetchWithBackendFallback(
    `/api/money/admin/client/${encodeURIComponent(clientId)}/cleanup${qs}`,
    {
      method: 'POST',
      headers: moneyAuthHeaders({ 'x-user-role': 'admin' }),
    },
  );
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Cleanup failed.' }));
    throw new Error(error.detail || 'Cleanup failed.');
  }
  return res.json();
}

export async function downloadAdminMoneyExport(
  clientId: string,
  filtersOrMonth: string | { month?: string; iban?: string; type?: string; tz?: string } | undefined,
  format: 'xlsx' | 'pdf',
): Promise<{ dataVersion: string; isProvisional: boolean }> {
  const params = new URLSearchParams();
  const opts = typeof filtersOrMonth === 'string' ? { month: filtersOrMonth } : (filtersOrMonth || {});
  if (opts.month && opts.month !== 'all') params.set('month', opts.month);
  if (opts.iban && opts.iban !== 'all') params.set('iban', opts.iban);
  if (opts.type && opts.type !== 'all') params.set('type', opts.type);
  if (opts.tz) params.set('tz', opts.tz);
  const qs = params.toString();
  const query = qs ? `?${qs}` : '';
  const res = await fetchWithBackendFallback(
    `/api/money/admin/client/${encodeURIComponent(clientId)}/export.${format}${query}`,
    {
      headers: moneyAuthHeaders({ 'x-user-role': 'admin' }),
    },
  );
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Money report download failed.' }));
    throw new Error(error.detail || 'Money report download failed.');
  }
  const dataVersion = res.headers.get('X-Money-Data-Version') || '';
  const isProvisional = res.headers.get('X-Money-Provisional') === '1';
  const blobUrl = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = format === 'xlsx' ? 'fintax-money-tracking.xlsx' : 'fintax-money-tracking.pdf';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  return { dataVersion, isProvisional };
}

export async function approveMoneyAccount(accountId: string): Promise<{ ok: boolean }> {
  const res = await fetchWithBackendFallback(
    `/api/money/admin/accounts/${encodeURIComponent(accountId)}/approve`,
    {
      method: 'POST',
      headers: moneyAuthHeaders({ 'x-user-role': 'admin' }),
    },
  );
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: 'Failed to approve account.' }));
    throw new Error(error.detail || 'Failed to approve account.');
  }
  return res.json();
}
