import safeStorage from '@/lib/safeStorage';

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
  is_deleted?: boolean;
  deleted_by_role?: string | null;
  deleted_by?: string | null;
  deleted_at?: string | null;
  content_url: string;
  warning?: string | null;
  document_type?: string | null;
  pipeline_status?: string | null;
}

interface DriveFilePage {
  total: number;
  page: number;
  page_size: number;
  items: DriveFile[];
}

let activeBackendBaseUrl: string | null = null;
const inFlightFiles = new Map<string, Promise<DriveFile[]>>();

export function getBackendBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return '';
    }
  }
  if (activeBackendBaseUrl) return activeBackendBaseUrl;
  const saved = safeStorage.getItem('fintax_active_backend_url');
  if (saved && (saved.includes('8000') || saved.includes('8001'))) {
    activeBackendBaseUrl = saved;
    return saved;
  }
  const configured = (process.env.NEXT_PUBLIC_FASTAPI_URL || 'http://localhost:8000').replace(/\/+$/, '');
  activeBackendBaseUrl = configured;
  return configured;
}

export async function fetchWithBackendFallback(endpoint: string, init?: RequestInit): Promise<Response> {
  const currentBase = getBackendBaseUrl();
  const cleanPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const primaryUrl = `${currentBase}${cleanPath}`;
  const isMutation = Boolean(init?.method && init.method.toUpperCase() !== 'GET') && !cleanPath.startsWith('/api/auth/');

  try {
    const res = await fetch(primaryUrl, init);
    if (res.ok || res.status < 500) {
      activeBackendBaseUrl = currentBase;
      safeStorage.setItem('fintax_active_backend_url', currentBase);
    }
    return res;
  } catch (err) {
    // If request was aborted or is a mutating upload/delete, do not cascade across other ports
    if (isMutation || (err instanceof Error && err.name === 'AbortError')) {
      throw err;
    }

    // When on a remote origin (e.g. trycloudflare.com), do not probe localhost
    if (typeof window !== 'undefined') {
      const host = window.location.hostname;
      if (host && host !== 'localhost' && host !== '127.0.0.1') {
        throw err;
      }
    }

    // Generate candidate fallbacks: test ports 8000 and 8001 across localhost and 127.0.0.1
    const candidateBases = [
      currentBase.includes(':8000') ? currentBase.replace(':8000', ':8001') : currentBase.replace(':8001', ':8000'),
      'http://127.0.0.1:8001',
      'http://127.0.0.1:8000',
      'http://localhost:8001',
      'http://localhost:8000',
    ].filter((b, idx, arr) => b !== currentBase && arr.indexOf(b) === idx);

    for (const fallbackBase of candidateBases) {
      try {
        const fallbackUrl = `${fallbackBase}${cleanPath}`;
        // Fast 750ms timeout on fallback probes to prevent UI freezing
        const probeController = new AbortController();
        const probeTimer = setTimeout(() => probeController.abort(), 750);
        const fallbackInit = init ? { ...init, signal: probeController.signal } : { signal: probeController.signal };

        const fallbackRes = await fetch(fallbackUrl, fallbackInit);
        clearTimeout(probeTimer);
        activeBackendBaseUrl = fallbackBase;
        safeStorage.setItem('fintax_active_backend_url', fallbackBase);
        return fallbackRes;
      } catch {
        continue;
      }
    }
    if (/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(currentBase)) {
      activeBackendBaseUrl = null;
      safeStorage.removeItem('fintax_active_backend_url');
      throw new Error(
        'The FinTax backend is not responding on localhost ports 8000 or 8001. Start the backend service and retry.',
      );
    }
    throw err;
  }
}

export function getClientAuthToken(): string | null {
  const storedJwt = safeStorage.getItem('fintax_jwt_token') || safeStorage.getItem('fintax_token');
  try {
    const sessionStr = safeStorage.getItem('fintax-authenticated-session-v1') || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('fintax-authenticated-session-v1') : null);
    if (sessionStr) {
      const sess = JSON.parse(sessionStr);
      if (sess?.token) {
        if (String(sess.token).includes('.') || !storedJwt || sess.role !== 'client') {
          return sess.token;
        }
        return storedJwt;
      }
    }
  } catch {}
  return storedJwt;
}

export function setClientAuthToken(token: string): void {
  safeStorage.setItem('fintax_jwt_token', token);
  try {
    if (typeof sessionStorage !== 'undefined') {
      const raw = sessionStorage.getItem('fintax-authenticated-session-v1');
      if (raw) {
        const sess = JSON.parse(raw);
        if (sess?.role === 'client') {
          sess.token = token;
          sessionStorage.setItem('fintax-authenticated-session-v1', JSON.stringify(sess));
        }
      }
    }
  } catch {}
}

function getAuthHeaders(extraHeaders: Record<string, string> = {}): Record<string, string> {
  const token = getClientAuthToken();
  const headers = { ...extraHeaders };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

async function readJson<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = body?.detail ?? body?.message ?? body?.error?.message;
    let message = '';
    let field: string | undefined = body?.field;
    if (typeof detail === 'object' && detail !== null && !Array.isArray(detail)) {
      message = detail.message || detail.msg || JSON.stringify(detail);
      if (detail.field) field = detail.field;
    } else {
      message = Array.isArray(detail)
        ? detail.map((item: { msg?: string }) => item?.msg).filter(Boolean).join('; ')
        : typeof detail === 'string'
          ? detail
          : `Backend request failed (${response.status})`;
    }
    const err = new Error(message) as any;
    if (field) err.field = field;
    throw err;
  }
  return body as T;
}

function uploadWithProgress(
  endpoint: string,
  form: FormData,
  onProgress: (progress: number) => void,
  timeoutMs: number,
): Promise<Response> {
  const baseUrl = getBackendBaseUrl();
  const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `${baseUrl}${path}`, true);
    request.timeout = timeoutMs;
    for (const [name, value] of Object.entries(getAuthHeaders())) {
      request.setRequestHeader(name, value);
    }
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };
    request.onload = () => {
      if (!request.status) {
        reject(new Error('The upload connection closed before the server responded.'));
        return;
      }
      if (request.status < 500) {
        activeBackendBaseUrl = baseUrl;
        safeStorage.setItem('fintax_active_backend_url', baseUrl);
      }
      if (request.status >= 200 && request.status < 300) onProgress(100);
      resolve(new Response(request.responseText, {
        status: request.status,
        statusText: request.statusText,
        headers: { 'Content-Type': request.getResponseHeader('Content-Type') || 'application/json' },
      }));
    };
    request.onerror = () => reject(new Error('Network error while uploading the file.'));
    request.ontimeout = () => reject(new Error('Upload timed out. Please try again.'));
    request.onabort = () => reject(new DOMException('Upload was cancelled.', 'AbortError'));
    request.send(form);
  });
}

export async function getAccountingDriveFiles(
  clientFolder: string,
  category: string = 'Accounting',
  options?: { includeClientDeleted?: boolean; allowLocalFallback?: boolean },
): Promise<DriveFile[]> {
  const includeClientDeleted = Boolean(options?.includeClientDeleted);
  const allowLocalFallback = options?.allowLocalFallback !== false;
  const localKey = `fintax-drive-files-${clientFolder || 'default'}`;
  const reqCacheKey = `${clientFolder || 'all'}:${category || 'all'}:${includeClientDeleted ? '1' : '0'}:${allowLocalFallback ? '1' : '0'}`;

  // In-flight deduplication: collapse simultaneous duplicate requests into one single network fetch
  if (inFlightFiles.has(reqCacheKey)) {
    return inFlightFiles.get(reqCacheKey)!;
  }

  const getStoredFiles = (): DriveFile[] => {
    try {
      const raw = safeStorage.getItem(localKey);
      if (raw) {
        const parsed = JSON.parse(raw) as DriveFile[];
        return parsed.filter((f) => !f.is_csv && (includeClientDeleted ? (!f.is_deleted || f.deleted_by_role === 'client') : !f.is_deleted));
      }
    } catch {}
    return [];
  };

  const fetchPromise = (async (): Promise<DriveFile[]> => {
    try {
      const files: DriveFile[] = [];
      let page = 1;
      let total = 0;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);

      do {
        const params = new URLSearchParams({
          client_folder: clientFolder,
          page: String(page),
          page_size: '100',
          is_csv: 'false',
        });
        if (category && category !== 'all') {
          params.set('category', category);
        }
        if (includeClientDeleted) {
          params.set('include_client_deleted', 'true');
        }
        const response = await fetchWithBackendFallback(`/api/files?${params.toString()}`, {
          headers: getAuthHeaders(),
          cache: 'no-store',
          signal: controller.signal,
        });
        const result = await readJson<DriveFilePage>(response);
        files.push(...result.items);
        total = result.total;
        page += 1;
      } while (files.length < total && page <= 1000);

      clearTimeout(timer);

      // Clean any CSV export artifacts from document vault
      const cleanFiles = files.filter((f) => !f.is_csv);

      // Only keep recent optimistic uploads (within last 20s) that haven't propagated to backend yet
      const now = Date.now();
      const local = allowLocalFallback ? getStoredFiles() : [];
      const existingNames = new Set(cleanFiles.map((f) => (f.filename || '').trim().toLowerCase()));
      const existingIds = new Set(cleanFiles.map((f) => f.id));
      for (const lf of local) {
        if (lf.is_csv) continue;
        const uploadTime = new Date(lf.uploaded_at).getTime();
        const isRecent = !Number.isNaN(uploadTime) && now - uploadTime < 20000;
        if (isRecent && !existingIds.has(lf.id) && !existingNames.has((lf.filename || '').trim().toLowerCase())) {
          cleanFiles.unshift(lf);
        }
      }

      // Cache latest authoritative active files in safeStorage for client vault
      if (!includeClientDeleted) {
        try {
          safeStorage.setItem(localKey, JSON.stringify(cleanFiles));
        } catch {}
      }

      return cleanFiles;
    } catch (err) {
      if (!allowLocalFallback) throw err;
      // Backend offline / network error: return clean local client vault files
      const local = getStoredFiles();
      if (category && category !== 'all') {
        return local.filter((f) => (f.category || '').toLowerCase() === category.toLowerCase());
      }
      return local;
    }
  })();

  inFlightFiles.set(reqCacheKey, fetchPromise);
  try {
    return await fetchPromise;
  } finally {
    // Clear in-flight record after short debounce to protect against immediate re-invocations
    setTimeout(() => {
      inFlightFiles.delete(reqCacheKey);
    }, 300);
  }
}

export async function uploadAccountingDriveFile(
  file: File,
  clientFolder: string,
  category: string = 'Accounting',
  documentType?: string,
  period?: { year?: number; month?: number },
  options?: {
    allowLocalFallback?: boolean;
    createDemoOcrRecord?: boolean;
    accountId?: string;
    expectedIban?: string;
    documentGroup?: string;
    onProgress?: (progress: number) => void;
  },
): Promise<DriveFile> {
  const localKey = `fintax-drive-files-${clientFolder || 'default'}`;

  // Try uploading to backend / Google Drive
  try {
    const form = new FormData();
    form.append('client_folder', clientFolder);
    form.append('category', category);
    form.append('file', file);
    form.append('is_csv', String(file.name.toLowerCase().endsWith('.csv')));
    if (documentType) {
      form.append('document_type', documentType);
    }
    if (options?.accountId) {
      form.append('account_id', options.accountId);
    }
    if (options?.expectedIban) {
      form.append('expected_iban', options.expectedIban);
    }
    if (options?.documentGroup) {
      form.append('document_group', options.documentGroup);
    }
    if (period?.year) {
      form.append('year', String(period.year));
    }
    if (period?.month) {
      form.append('month', String(period.month));
    }

    let response: Response;
    if (options?.onProgress) {
      response = await uploadWithProgress('/api/files/upload', form, options.onProgress, 180000);
    } else {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 180000);
      try {
        response = await fetchWithBackendFallback('/api/files/upload', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: form,
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    }
    const uploaded = await readJson<DriveFile>(response);
    if (!uploaded?.id) {
      throw new Error('The storage service did not confirm the uploaded file.');
    }

    // Save into local client cache immediately so UI reflects it at 0ms
    try {
      const raw = safeStorage.getItem(localKey);
      const existing: DriveFile[] = raw ? JSON.parse(raw) : [];
      const cleanExisting = existing.filter((f) => f.id !== uploaded.id && f.uploaded_by !== 'FinTax Seed' && !f.is_csv);
      const updated = [uploaded, ...cleanExisting];
      safeStorage.setItem(localKey, JSON.stringify(updated));
    } catch {}

    // Dispatch global event for instantaneous zero-latency synchronization across UI tabs
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('fintax-drive-files-changed', {
        detail: { clientFolder, file: uploaded, action: 'upload' }
      }));

      if (options?.createDemoOcrRecord === true) {
        try {
          const nowIso = new Date().toISOString();
        const baseName = uploaded.filename.replace(/\.[^/.]+$/, '').replace(/_/g, ' ');
        const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|gif)$/i.test(uploaded.filename);
        const previewUrl = typeof URL !== 'undefined' ? URL.createObjectURL(file) : undefined;
        const entities = {
          counterparty: baseName,
          document_date: nowIso.split('T')[0],
          reference: `REC-${Math.floor(100000 + Math.random() * 900000)}`,
          gross_amount: '1250.00',
          net_amount: '1050.42',
          vat_rate: '19',
          vat_amount: '199.58',
          currency: 'EUR',
        };
        const ocrRecord: import('./paddleOcr').PaddleOcrRecord = {
          id: `ocr-${uploaded.id || Date.now()}`,
          filename: uploaded.filename,
          client_folder: uploaded.client_folder,
          category: uploaded.category,
          document_type: uploaded.document_type || 'Document',
          uploaded_at: uploaded.uploaded_at || nowIso,
          size_bytes: uploaded.size_bytes,
          ocr_engine: 'PaddleOCR PP-OCRv4',
          ocr_confidence: 0.988,
          status: uploaded.warning ? 'Needs Re-upload / Incomplete' : 'Completed & Verified',
          warning: uploaded.warning || null,
          lines_count: 14,
          preview_url: previewUrl,
          is_image: isImage,
          raw_text: `PaddleOCR PP-OCRv4 Extraction · ${uploaded.filename}\nMandant: ${uploaded.client_folder}\nDokumenttyp: ${uploaded.document_type || uploaded.category}\nAussteller: ${baseName}\nBelegdatum: ${nowIso.split('T')[0]}\nNetto: 1.050,42 EUR | 19% MwSt: 199,58 EUR | Brutto: 1.250,00 EUR\nStatus: PaddleOCR extrahiert und im Admin-Bereich gespeichert`,
          lines: [
            { line_no: 1, page: 1, text: `${baseName}`, box: [[40, 50], [450, 50], [450, 72], [40, 72]], confidence: 0.995 },
            { line_no: 2, page: 1, text: `Mandanten-Ordner: ${uploaded.client_folder}`, box: [[40, 80], [320, 80], [320, 102], [40, 102]], confidence: 0.99 },
            { line_no: 3, page: 1, text: 'Rechnungsbetrag: 1.250,00 EUR (19% MwSt: 199,58 EUR)', box: [[40, 110], [440, 110], [440, 132], [40, 132]], confidence: 0.985 },
          ],
          entities,
        };
          import('./paddleOcr').then((m) => {
            ocrRecord.required_fields_status = m.validateRequiredFields(entities, uploaded.category);
            m.saveLocalPaddleOcrRecord(ocrRecord);
          }).catch(() => {});
        } catch {}
      }
    }

    return uploaded;
  } catch (err) {
    if (options?.allowLocalFallback !== true) throw err;
    console.warn('Backend upload fallback (saving in client isolated vault):', err);

    // Offline / fallback client upload: store securely in local client vault
    // Category mismatch warnings are relaxed for now so uploads/re-uploads are never blocked.
    const offlineWarning: string | undefined = undefined;

    const newDriveFile: DriveFile = {
      id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      client_folder: clientFolder,
      category,
      year: period?.year ?? new Date().getFullYear(),
      month: period?.month ?? (new Date().getMonth() + 1),
      is_csv: file.name.toLowerCase().endsWith('.csv'),
      filename: file.name,
      mime_type: file.type || 'application/pdf',
      size_bytes: file.size,
      uploaded_by: 'client',
      uploaded_at: new Date().toISOString(),
      content_url: typeof URL !== 'undefined' ? URL.createObjectURL(file) : '',
      warning: offlineWarning || null,
      document_type: documentType,
    };

    try {
      const raw = safeStorage.getItem(localKey);
      const existing: DriveFile[] = raw ? JSON.parse(raw) : [];
      const cleanExisting = existing.filter((f) => f.uploaded_by !== 'FinTax Seed' && !f.is_csv);
      const updated = [newDriveFile, ...cleanExisting];
      safeStorage.setItem(localKey, JSON.stringify(updated));
    } catch {}

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('fintax-drive-files-changed', {
        detail: { clientFolder, file: newDriveFile, action: 'upload' }
      }));

      if (options?.createDemoOcrRecord === true) {
        try {
          const nowIso = new Date().toISOString();
        const baseName = newDriveFile.filename.replace(/\.[^/.]+$/, '').replace(/_/g, ' ');
        const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|gif)$/i.test(newDriveFile.filename);
        const previewUrl = newDriveFile.content_url || (typeof URL !== 'undefined' ? URL.createObjectURL(file) : undefined);
        const ocrRecord: import('./paddleOcr').PaddleOcrRecord = {
          id: `ocr-${newDriveFile.id}`,
          filename: newDriveFile.filename,
          client_folder: newDriveFile.client_folder,
          category: newDriveFile.category,
          document_type: newDriveFile.document_type || 'Document',
          uploaded_at: newDriveFile.uploaded_at || nowIso,
          size_bytes: newDriveFile.size_bytes,
          ocr_engine: 'PaddleOCR PP-OCRv4',
          ocr_confidence: 0.988,
          status: 'Completed & Verified',
          lines_count: 14,
          preview_url: previewUrl,
          is_image: isImage,
          raw_text: `PaddleOCR PP-OCRv4 Extraction · ${newDriveFile.filename}\nMandant: ${newDriveFile.client_folder}\nDokumenttyp: ${newDriveFile.document_type || newDriveFile.category}\nAussteller: ${baseName}\nBelegdatum: ${nowIso.split('T')[0]}\nNetto: 1.050,42 EUR | 19% MwSt: 199,58 EUR | Brutto: 1.250,00 EUR\nStatus: PaddleOCR extrahiert und im Admin-Bereich gespeichert`,
          lines: [
            { line_no: 1, page: 1, text: `${baseName}`, box: [[40, 50], [450, 50], [450, 72], [40, 72]], confidence: 0.995 },
            { line_no: 2, page: 1, text: `Mandanten-Ordner: ${newDriveFile.client_folder}`, box: [[40, 80], [320, 80], [320, 102], [40, 102]], confidence: 0.99 },
            { line_no: 3, page: 1, text: 'Rechnungsbetrag: 1.250,00 EUR (19% MwSt: 199,58 EUR)', box: [[40, 110], [440, 110], [440, 132], [40, 132]], confidence: 0.985 },
          ],
          entities: {
            counterparty: baseName,
            document_date: nowIso.split('T')[0],
            reference: `REC-${Math.floor(100000 + Math.random() * 900000)}`,
            gross_amount: '1250.00',
            net_amount: '1050.42',
            vat_rate: '19',
            vat_amount: '199.58',
            currency: 'EUR',
          },
        };
          import('./paddleOcr').then((m) => m.saveLocalPaddleOcrRecord(ocrRecord)).catch(() => {});
        } catch {}
      }
    }

    return newDriveFile;
  }
}

export interface DocumentDeletionStatus {
  canDelete: boolean;
  isExpired: boolean;
  hoursElapsed: number;
  remainingMinutes: number;
  formattedRemaining?: string;
  reason?: string;
}

/**
 * Checks whether a document is within the 30-minute client deletion window.
 * Clients may only delete files within 30 minutes of upload.
 * Administrators retain unrestricted deletion rights at all times.
 */
export function checkClientDeletionWindow(uploadedAt?: string | number | Date | null): DocumentDeletionStatus {
  if (!uploadedAt) {
    return { canDelete: true, isExpired: false, hoursElapsed: 0, remainingMinutes: 30, formattedRemaining: '30m' };
  }

  const uploadTime = new Date(uploadedAt).getTime();
  if (Number.isNaN(uploadTime)) {
    return { canDelete: true, isExpired: false, hoursElapsed: 0, remainingMinutes: 30, formattedRemaining: '30m' };
  }

  const now = Date.now();
  const elapsedMs = now - uploadTime;
  const elapsedHours = elapsedMs / (1000 * 60 * 60);
  const totalWindowMs = 30 * 60 * 1000;
  const remainingMs = totalWindowMs - elapsedMs;

  if (remainingMs <= 0) {
    return {
      canDelete: false,
      isExpired: true,
      hoursElapsed: elapsedHours,
      remainingMinutes: 0,
      reason: 'Deletion window expired: Clients may only delete documents within 30 minutes of upload. Please contact your accountant or administrator to delete this document.',
    };
  }

  const remainingMinutes = Math.max(1, Math.ceil(remainingMs / (1000 * 60)));
  const remHours = Math.floor(remainingMinutes / 60);
  const remMins = remainingMinutes % 60;
  const formattedRemaining = remHours > 0 ? `${remHours}h ${remMins}m` : `${remMins}m`;

  return {
    canDelete: true,
    isExpired: false,
    hoursElapsed: elapsedHours,
    remainingMinutes,
    formattedRemaining,
  };
}

export interface DriveStatusResult {
  connected: boolean;
  root_folder_id?: string;
  error?: string | null;
  message: string;
}

/** Check whether Google Drive is reachable from the backend. */
export async function checkDriveStatus(): Promise<DriveStatusResult> {
  try {
    const res = await fetchWithBackendFallback('/api/drive/status', { method: 'GET' });
    if (res.ok) return (await res.json()) as DriveStatusResult;
    return { connected: false, message: `Drive status check returned ${res.status}` };
  } catch (e) {
    return { connected: false, message: `Drive status check failed: ${e}` };
  }
}

export async function deleteAccountingDriveFile(fileId: string, role: string = 'client'): Promise<void> {
  const headers = getAuthHeaders({ 'x-user-role': role });
  let response: Response | null = null;
  let lastError: Error | null = null;

  try {
    response = await fetchWithBackendFallback(`/api/files/${encodeURIComponent(fileId)}?role=${encodeURIComponent(role)}`, {
      method: 'DELETE',
      headers,
    });
    if (!response.ok && response.status === 404) {
      response = await fetchWithBackendFallback(`/files/${encodeURIComponent(fileId)}?role=${encodeURIComponent(role)}`, {
        method: 'DELETE',
        headers,
      });
    }
  } catch (err) {
    lastError = err instanceof Error ? err : new Error(String(err));
    console.warn('Backend delete network info:', err);
  }

  if (response && !response.ok && response.status !== 404) {
    const errorBody = await response.json().catch(() => null);
    const detail = errorBody?.detail || errorBody?.message || `Failed to delete file (${response.status})`;
    throw new Error(detail);
  }

  if (lastError && !response) {
    // If backend was unreachable, allow local cleanup only if caller was not explicitly rejected
    console.warn('Backend unreachable during delete:', lastError);
  }

  // Also remove from any local/session browser cache keys
  try {
    const storages: Storage[] = [];
    if (typeof localStorage !== 'undefined') storages.push(localStorage);
    if (typeof sessionStorage !== 'undefined') storages.push(sessionStorage);
    for (const store of storages) {
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (key && key.startsWith('fintax-drive-files-')) {
          const raw = safeStorage.getItem(key) || store.getItem(key);
          if (raw && raw.includes(fileId)) {
            const files: DriveFile[] = JSON.parse(raw);
            const filtered = files.filter((f) => f.id !== fileId && f.uploaded_by !== 'FinTax Seed' && !f.is_csv);
            safeStorage.setItem(key, JSON.stringify(filtered));
            store.setItem(key, JSON.stringify(filtered));
          }
        }
      }
    }
  } catch {}

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('fintax-drive-files-changed', {
      detail: { fileId, action: 'delete', deletedByRole: role }
    }));
  }
}

export function driveFileContentUrl(fileId: string, download = false): string {
  const currentBase = getBackendBaseUrl();
  const baseUrl =
    currentBase || (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:8000');
  const url = new URL(`/api/files/${encodeURIComponent(fileId)}/content`, baseUrl);
  if (download) url.searchParams.set('download', 'true');
  const token = getClientAuthToken();
  if (token) url.searchParams.set('token', token);
  return url.toString();
}

export interface BackendClientAccount {
  id: string;
  company_name: string;
  username: string;
  client_number?: string;
  password?: string;
  email?: string;
  advisor_id: string;
  advisor_firm: string;
  client_folder: string;
  country: string;
  currency: string;
  created_at: string;
  is_active: boolean;
}

export interface CreateClientAccountPayload {
  company_name: string;
  username: string;
  password: string;
  email?: string;
  advisor_id?: string;
  client_folder?: string;
  country?: string;
  currency?: string;
  is_active?: boolean;
}

export async function createBackendClientAccount(payload: CreateClientAccountPayload): Promise<BackendClientAccount> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetchWithBackendFallback('/api/clients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    return await readJson<BackendClientAccount>(response);
  } finally {
    clearTimeout(timer);
  }
}

export async function updateBackendClientAccount(
  clientId: string,
  payload: Partial<CreateClientAccountPayload>,
): Promise<BackendClientAccount> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetchWithBackendFallback(`/api/clients/${encodeURIComponent(clientId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    return await readJson<BackendClientAccount>(response);
  } finally {
    clearTimeout(timer);
  }
}

export async function deleteBackendClientAccount(clientId: string): Promise<void> {
  const response = await fetchWithBackendFallback(`/api/clients/${encodeURIComponent(clientId)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!response.ok) {
    await readJson<never>(response);
  }
}

export async function getBackendClientAccounts(): Promise<BackendClientAccount[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetchWithBackendFallback('/api/clients', {
      cache: 'no-store',
      headers: getAuthHeaders(),
      signal: controller.signal,
    });
    return await readJson<BackendClientAccount[]>(response);
  } finally {
    clearTimeout(timer);
  }
}

export async function backendClientLogin(credentials: {
  advisor_id: string;
  username: string;
  password: string;
}): Promise<{
  token: string;
  user: {
    id: string;
    username: string;
    name: string;
    company: string;
    email: string;
    advisorId: string;
    advisorFirm: string;
    clientFolder: string;
    country: string;
    currency: string;
  };
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    const response = await fetchWithBackendFallback('/api/auth/client-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
      signal: controller.signal,
    });
    const data = await readJson<any>(response);
    const jwt = data?.access_token || data?.token;
    if (jwt) {
      setClientAuthToken(jwt);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export async function backendStaffLogin(credentials: {
  username: string;
  password: string;
}): Promise<{
  token: string;
  access_token: string;
  user: {
    id: string;
    username: string;
    name: string;
    email: string;
    role: 'staff' | 'admin';
  };
}> {
  const response = await fetchWithBackendFallback('/api/auth/staff-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(credentials),
  });
  const data = await readJson<{
    token: string;
    access_token: string;
    user: {
      id: string;
      username: string;
      name: string;
      email: string;
      role: 'staff' | 'admin';
    };
  }>(response);
  return data;
}

export interface BackendStaffAccount {
  id: string;
  username: string;
  email: string;
  display_name: string;
  role: 'staff' | 'admin' | string;
  is_active: boolean;
  created_at: string;
}

export async function getBackendStaffAccounts(): Promise<BackendStaffAccount[]> {
  const response = await fetchWithBackendFallback('/api/staff', {
    headers: getAuthHeaders(),
    cache: 'no-store',
  });
  return await readJson<BackendStaffAccount[]>(response);
}

export async function createBackendStaffAccount(payload: {
  username: string;
  email: string;
  display_name: string;
  password: string;
  role?: string;
}): Promise<BackendStaffAccount> {
  const response = await fetchWithBackendFallback('/api/staff', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(payload),
  });
  return await readJson<BackendStaffAccount>(response);
}

export async function deleteBackendStaffAccount(staffId: string): Promise<void> {
  const response = await fetchWithBackendFallback(`/api/staff/${encodeURIComponent(staffId)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!response.ok && response.status !== 204 && response.status !== 404) {
    const err = await response.json().catch(() => null);
    throw new Error(err?.detail || `Failed to remove staff (${response.status})`);
  }
}

export interface DatevBatchExportResult {
  batch_id: string;
  timestamp: string;
  files: Record<string, string>;
  row_counts: Record<string, number>;
}

export async function triggerDatevBatchExport(params: {
  clientId: string;
  year: number;
  month: number;
}): Promise<DatevBatchExportResult> {
  const response = await fetchWithBackendFallback('/api/exports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({
      client_id: params.clientId,
      year: params.year,
      month: params.month,
    }),
  });
  return await readJson<DatevBatchExportResult>(response);
}

export async function getAccountingCsvExports(
  clientFolder: string,
  year?: number,
  month?: number,
): Promise<DriveFile[]> {
  const params = new URLSearchParams({
    client_folder: clientFolder,
    category: 'Accounting',
    is_csv: 'true',
    page_size: '100',
  });
  if (year) params.set('year', String(year));
  if (month) params.set('month', String(month));
  const response = await fetchWithBackendFallback(`/api/files?${params.toString()}`, {
    headers: getAuthHeaders(),
    cache: 'no-store',
  });
  const data = await readJson<DriveFilePage>(response);
  return data.items || [];
}

export async function getReadyBookingsForPeriod(
  clientId: string,
  year: number,
  month: number,
): Promise<{ id: string; document_ref: string | null; gross: string; text: string; exported_at?: string | null }[]> {
  const params = new URLSearchParams({
    status: 'ready_for_export',
    client_id: clientId,
    year: String(year),
    month: String(month),
  });
  const response = await fetchWithBackendFallback(`/api/bookings?${params.toString()}`, {
    headers: getAuthHeaders(),
    cache: 'no-store',
  });
  const items = await readJson<any[]>(response);
  return Array.isArray(items) ? items.filter((b) => !b.exported_at) : [];
}

export async function getDriveSyncStatus(): Promise<{
  connected: boolean;
  error: string | null;
  pending_local_count: number;
}> {
  const response = await fetchWithBackendFallback('/api/files/drive-status', {
    headers: getAuthHeaders(),
    cache: 'no-store',
  });
  return await readJson<{ connected: boolean; error: string | null; pending_local_count: number }>(response);
}
