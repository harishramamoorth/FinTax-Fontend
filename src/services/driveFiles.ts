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
  content_url: string;
  warning?: string | null;
  document_type?: string | null;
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
  const isMutation = Boolean(init?.method && init.method.toUpperCase() !== 'GET');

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
        // Fast 1.5s timeout on fallback probes to prevent UI freezing
        const probeController = new AbortController();
        const probeTimer = setTimeout(() => probeController.abort(), 1500);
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
    throw err;
  }
}

const backendBaseUrl = (process.env.NEXT_PUBLIC_FASTAPI_URL || 'http://localhost:8000').replace(/\/+$/, '');

export function getClientAuthToken(): string | null {
  try {
    const sessionStr = safeStorage.getItem('fintax-authenticated-session-v1') || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('fintax-authenticated-session-v1') : null);
    if (sessionStr) {
      const sess = JSON.parse(sessionStr);
      if (sess?.token) return sess.token;
    }
  } catch {}
  return safeStorage.getItem('fintax_jwt_token') || safeStorage.getItem('fintax_token');
}

export function setClientAuthToken(token: string): void {
  safeStorage.setItem('fintax_jwt_token', token);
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

export async function getAccountingDriveFiles(clientFolder: string, category: string = 'Accounting'): Promise<DriveFile[]> {
  const localKey = `fintax-drive-files-${clientFolder || 'default'}`;
  const reqCacheKey = `${clientFolder || 'all'}:${category || 'all'}`;

  // In-flight deduplication: collapse simultaneous duplicate requests into one single network fetch
  if (inFlightFiles.has(reqCacheKey)) {
    return inFlightFiles.get(reqCacheKey)!;
  }

  const getStoredFiles = (): DriveFile[] => {
    try {
      const raw = safeStorage.getItem(localKey);
      if (raw) {
        const parsed = JSON.parse(raw) as DriveFile[];
        return parsed.filter((f) => !f.is_csv);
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
      const timer = setTimeout(() => controller.abort(), 4000);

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
      const local = getStoredFiles();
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

      // Cache latest authoritative files in safeStorage
      try {
        safeStorage.setItem(localKey, JSON.stringify(cleanFiles));
      } catch {}

      return cleanFiles;
    } catch (err) {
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
  documentType?: string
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

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);

    const response = await fetchWithBackendFallback('/api/files/upload', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: form,
      signal: controller.signal,
    });
    clearTimeout(timer);
    const uploaded = await readJson<DriveFile>(response);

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
    }

    return uploaded;
  } catch (err) {
    console.warn('Backend upload fallback (saving in client isolated vault):', err);

    // Offline / fallback client upload: store securely in local client vault
    const newDriveFile: DriveFile = {
      id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      client_folder: clientFolder,
      category,
      year: new Date().getFullYear(),
      month: new Date().getMonth() + 1,
      is_csv: file.name.toLowerCase().endsWith('.csv'),
      filename: file.name,
      mime_type: file.type || 'application/pdf',
      size_bytes: file.size,
      uploaded_by: 'client',
      uploaded_at: new Date().toISOString(),
      content_url: typeof URL !== 'undefined' ? URL.createObjectURL(file) : '',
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
    }

    return newDriveFile;
  }
}

export async function deleteAccountingDriveFile(fileId: string): Promise<void> {
  try {
    let response = await fetchWithBackendFallback(`/api/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    if (!response.ok && response.status === 404) {
      response = await fetchWithBackendFallback(`/files/${encodeURIComponent(fileId)}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
    }
  } catch (err) {
    console.warn('Backend delete info (offline):', err);
  }

  // Also remove from any local storage keys
  try {
    if (typeof localStorage !== 'undefined') {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('fintax-drive-files-')) {
          const raw = safeStorage.getItem(key) || localStorage.getItem(key);
          if (raw && raw.includes(fileId)) {
            const files: DriveFile[] = JSON.parse(raw);
            const filtered = files.filter((f) => f.id !== fileId && f.uploaded_by !== 'FinTax Seed' && !f.is_csv);
            safeStorage.setItem(key, JSON.stringify(filtered));
            localStorage.setItem(key, JSON.stringify(filtered));
          }
        }
      }
    }
  } catch {}

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('fintax-drive-files-changed', {
      detail: { fileId, action: 'delete' }
    }));
  }
}

export function driveFileContentUrl(fileId: string, download = false): string {
  const currentBase = getBackendBaseUrl();
  const url = new URL(`/api/files/${encodeURIComponent(fileId)}/content`, `${currentBase}/`);
  if (download) url.searchParams.set('download', 'true');
  const token = getClientAuthToken();
  if (token) url.searchParams.set('token', token);
  return url.toString();
}

export interface BackendClientAccount {
  id: string;
  company_name: string;
  username: string;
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
  await fetchWithBackendFallback(`/api/clients/${encodeURIComponent(clientId)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  }).catch(() => null);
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
  const timer = setTimeout(() => controller.abort(), 8000);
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
