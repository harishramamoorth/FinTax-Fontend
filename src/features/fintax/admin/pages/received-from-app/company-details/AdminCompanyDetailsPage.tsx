'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  Check,
  Clock3,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Trash2,
  UploadCloud,
  UserRound,
  X,
} from 'lucide-react';
import { Button, Panel } from '@/components/ui/primitives';
import { driveFileContentUrl, fetchWithBackendFallback, getClientAuthToken, uploadAccountingDriveFile } from '@/services/driveFiles';
import { getClientStatusMessage } from '../../../../client/domain/clientMessages';
import type { ItemWorkflowStatus } from '../../../../client/domain/clientStatus';
import { PORTAL_ITEM_TYPES } from '../../../../client/domain/itemTypes';
import { type PortalItem } from '../../../../shared/portalSync';
import { subscribeLiveEvents } from '@/services/liveEvents';
import {
  fetchAdminCompanyDetailsWorkspace,
  type AdminCompanyDirectoryClient,
  type AdminCompanyDetailsRecord,
  type AdminCompanyDetailsWorkspace,
  updateAdminCompanyDetailsRecord,
  type AdminCompanyDetailsStatus,
} from '@/services/companyDetails';

interface AdminCompanyDetailsPageProps {
  actorName: string;
  onOpenClient: (clientKey: string) => void;
}

type StatusFilter = 'open' | 'all' | ItemWorkflowStatus;

const STATUS_OPTIONS: ItemWorkflowStatus[] = ['Neu', 'In Bearbeitung', 'Rückfrage', 'Erledigt'];

function workflowStatus(status: string): ItemWorkflowStatus {
  if (status === 'in_review') return 'In Bearbeitung';
  if (status === 'needs_information' || status === 'rejected') return 'Rückfrage';
  if (status === 'approved' || status === 'done') return 'Erledigt';
  return 'Neu';
}

function backendStatus(status: ItemWorkflowStatus): AdminCompanyDetailsStatus {
  if (status === 'In Bearbeitung') return 'in_review';
  if (status === 'Rückfrage') return 'needs_information';
  if (status === 'Erledigt') return 'done';
  return 'submitted';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function normalizeCompanyAnswers(value: unknown): Record<string, unknown> {
  const answers = isRecord(value) ? { ...value } : {};
  const ids = isRecord(answers.ids) ? answers.ids : null;
  const legacyIds = isRecord(answers.directors_id) ? answers.directors_id : null;
  const bankAccount = isRecord(answers.bank_account) ? answers.bank_account : null;
  const legacyBankAccount = isRecord(answers.business_bank) ? answers.business_bank : null;
  if ((!ids || ids.done !== true) && legacyIds?.done === true) {
    answers.ids = legacyIds;
  }
  if ((!bankAccount || bankAccount.done !== true) && legacyBankAccount?.done === true) {
    answers.bank_account = legacyBankAccount;
  }
  return answers;
}

function asWorkflowStatus(value: unknown): ItemWorkflowStatus | undefined {
  return value === 'Neu' || value === 'In Bearbeitung' || value === 'Rückfrage' || value === 'Erledigt'
    ? value
    : undefined;
}

function sanitizeIbanInput(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const limited = cleaned.startsWith('DE')
    ? `DE${cleaned.slice(2).replace(/\D/g, '')}`.slice(0, 22)
    : cleaned.slice(0, 34);
  return limited.replace(/(.{4})/g, '$1 ').trim();
}

function sanitizeSteuernummerInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9/\s]/g, '');
  let digits = 0;
  let out = '';
  for (const ch of cleaned) {
    if (/\d/.test(ch)) {
      if (digits >= 13) break;
      digits += 1;
    }
    out += ch;
  }
  return out;
}

function sanitizeVatIdInput(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.startsWith('DE')) {
    return `DE${cleaned.slice(2).replace(/\D/g, '').slice(0, 9)}`;
  }
  return cleaned.slice(0, 14);
}

function sanitizeShareholdersTaxIdsInput(raw: string): string {
  return raw.replace(/[^0-9,\s]/g, '').slice(0, 80);
}

function sanitizeBetriebsnummerInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 8);
}

function sanitizePhoneInput(raw: string): string {
  return raw.replace(/[^0-9+\-\s()]/g, '').slice(0, 20);
}

function validateStrictCompanyFields(form: {
  iban: string;
  taxNumber: string;
  vatId: string;
  shareholdersTaxIds: string;
  companyNumber: string;
}): string | null {
  const ibanCompact = form.iban.replace(/\s+/g, '');
  if (ibanCompact) {
    if (ibanCompact.startsWith('DE') && !/^DE\d{20}$/.test(ibanCompact)) {
      return 'German IBAN must be "DE" followed by 20 digits (22 characters total).';
    }
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(ibanCompact)) {
      return 'IBAN format is invalid (e.g. DE44 5001 0517 5407 3249 31).';
    }
  }
  const taxDigits = form.taxNumber.replace(/\D/g, '');
  if (taxDigits && (taxDigits.length < 10 || taxDigits.length > 13)) {
    return `Tax Number (Steuernummer) must have 10 to 13 digits (currently ${taxDigits.length}).`;
  }
  const vatCompact = form.vatId.replace(/\s+/g, '');
  if (vatCompact) {
    if (vatCompact.startsWith('DE') && !/^DE\d{9}$/.test(vatCompact)) {
      return 'German VAT ID (USt-IdNr.) must be "DE" followed by 9 digits (11 characters total).';
    }
    if (!/^[A-Z]{2}[A-Z0-9]{8,12}$/.test(vatCompact)) {
      return 'VAT ID format is invalid (e.g. DE123456789).';
    }
  }
  if (form.shareholdersTaxIds.trim()) {
    const parts = form.shareholdersTaxIds.split(',').map((p) => p.replace(/\D/g, '')).filter(Boolean);
    const bad = parts.find((p) => p.length !== 11);
    if (bad) {
      return `Each Shareholder Tax ID (Steuer-ID) must be 11 digits (found ${bad.length} digits).`;
    }
  }
  if (form.companyNumber.trim() && !/^\d{8}$/.test(form.companyNumber.trim())) {
    return `Company Number (Betriebsnummer) must be exactly 8 digits (currently ${form.companyNumber.trim().length}).`;
  }
  return null;
}

function mapCompanyRecord(record: AdminCompanyDetailsRecord): PortalItem {
  const rawData = record.data;
  const companyName = record.company_name || record.client_folder;
  const status = workflowStatus(record.status);
  const answers = normalizeCompanyAnswers(rawData.answers);
  const displayData: PortalItem['data'] = {
    company_name: asString(rawData.company_name) || companyName,
    address: asString(rawData.address),
    industry: asString(rawData.industry),
    legal_form: asString(rawData.legal_form),
    tax_number: asString(rawData.tax_number),
    tax_office: asString(rawData.tax_office),
    vat_id: asString(rawData.vat_id),
    iban: asString(rawData.iban),
    situation: rawData.situation === 'switching_adviser'
      ? 'Switching adviser'
      : rawData.situation === 'existing_no_adviser'
        ? 'Existing company without adviser'
        : rawData.situation === 'new'
          ? 'New business'
          : '',
    has_employees: rawData.has_employees === true ? 'Yes' : rawData.has_employees === false ? 'No' : '',
    poa_signed: rawData.poa_signed === true ? 'Signed' : 'Not signed',
    poa_signer_name: asString(rawData.poa_signer_name),
  };

  if (Array.isArray(rawData.contacts)) {
    displayData.contacts = rawData.contacts
      .filter(isRecord)
      .map((contact) => [
        asString(contact.name),
        asString(contact.role),
        [asString(contact.phone), asString(contact.email)].filter(Boolean).join(' · '),
      ].filter(Boolean).join(' — '))
      .filter(Boolean)
      .join('; ');
  }
  if (isRecord(rawData.adviser_handover)) {
    displayData.previous_adviser = [
      asString(rawData.adviser_handover.firmName),
      asString(rawData.adviser_handover.contact),
      rawData.adviser_handover.consent === true ? 'Consent given' : '',
    ].filter(Boolean).join(' · ');
  }
  if (Array.isArray(rawData.client_replies)) {
    displayData.client_replies = rawData.client_replies
      .filter(isRecord)
      .map((reply) => asString(reply.text))
      .filter(Boolean)
      .join(' · ');
  }
  for (const [key, value] of Object.entries(answers)) {
    if (isRecord(value) && typeof value.summary === 'string' && value.summary.trim()) {
      displayData[key] = value.summary;
    }
  }
  for (const [key, value] of Object.entries(displayData)) {
    if (value === '') delete displayData[key];
  }

  const files: PortalItem['files'] = [];
  const seenFileIds = new Set<string>();
  const slotLabels: Record<string, string> = {
    ids: 'ID Document',
    directors_id: 'ID Document',
    trade_registration: 'Trade Registration',
    notary_documents: 'Notary / Commercial Register',
    bank_account: 'Business Bank Account',
    business_bank: 'Business Bank Account',
    tax_number: 'Tax Number',
    shareholders_tax_ids: "Shareholders' Tax IDs",
    company_number: 'Company Number',
    bg_data: 'BG Data',
    bg_pin: 'BG PIN',
  };
  const addFile = (fileId: string, name: string, slotKey?: string) => {
    if (!fileId || seenFileIds.has(fileId)) return;
    seenFileIds.add(fileId);
    const slotPrefix = slotKey && slotLabels[slotKey] ? `${slotLabels[slotKey]} · ` : '';
    const baseName = name || 'Uploaded document';
    files.push({ id: fileId, name: `${slotPrefix}${baseName}`, driveFileId: fileId });
  };
  for (const [key, value] of Object.entries(answers)) {
    if (isRecord(value)) addFile(asString(value.fileId), asString(value.fileName), key);
  }
  if (Array.isArray(rawData.files)) {
    for (const entry of rawData.files) {
      if (isRecord(entry)) {
        addFile(asString(entry.file_id), asString(entry.file_name), asString(entry.item_id));
      }
    }
  }
  if (Array.isArray(rawData.file_ids)) {
    for (const value of rawData.file_ids) {
      if (typeof value === 'string') addFile(value, '');
    }
  }
  if (Array.isArray(rawData.client_replies)) {
    for (const reply of rawData.client_replies.filter(isRecord)) {
      if (Array.isArray(reply.file_ids)) {
        for (const fileId of reply.file_ids) {
          if (typeof fileId === 'string') addFile(fileId, 'Client reply attachment');
        }
      }
    }
  }

  const storedHistory = Array.isArray(rawData.history) ? rawData.history : [];
  const history: PortalItem['history'] = storedHistory.filter(isRecord).map((entry) => ({
    at: asString(entry.at),
    actor: asString(entry.actor) || 'FinTax',
    fromStatus: asWorkflowStatus(entry.fromStatus),
    toStatus: asWorkflowStatus(entry.toStatus) || status,
    note: asString(entry.note) || undefined,
  }));
  if (!history.length) {
    history.push({
      at: record.created_at,
      actor: companyName,
      toStatus: status,
      note: record.status === 'draft' ? 'Draft saved' : 'Company details recorded',
    });
  }

  const clientNumber = /^\d+$/.test(record.client_folder) ? Number.parseInt(record.client_folder, 10) : 0;
  const queryText = asString(rawData.query_text);
  const hasClientReply = Array.isArray(rawData.client_replies) && rawData.client_replies.length > 0;
  return {
    id: record.id,
    type: 'stamm',
    area: 'stamm',
    kd: Number.isFinite(clientNumber) ? clientNumber : 0,
    clientKey: record.client_folder,
    companyName,
    received: record.created_at,
    status,
    assignee: asString(rawData.assignee),
    title: queryText && record.status === 'needs_information'
      ? queryText
      : hasClientReply
        ? 'Client replied — company details'
        : asString(rawData.created_by_admin)
          ? 'Company details (maintained by FinTax)'
          : record.status === 'draft'
            ? 'Company details draft'
            : 'Company details submitted',
    data: displayData,
    files,
    history,
    thread: [],
    clientMessage: record.status === 'needs_information' ? queryText || undefined : undefined,
    staffChecklist: isRecord(rawData.staff_checklist)
      ? Object.fromEntries(Object.entries(rawData.staff_checklist).filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean'))
      : {},
  };
}

function formatReceived(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function labelForDataKey(key: string) {
  return key.replace(/([A-Z])/g, ' $1').replace(/[_-]+/g, ' ').replace(/^./, (letter) => letter.toUpperCase());
}

function isSwitchingAdviser(item: PortalItem) {
  return Object.entries(item.data).some(([key, value]) =>
    /situation|adviser|advisor/i.test(key) && /switch|wechsel/i.test(String(value ?? '')),
  );
}

function processChecks(item: PortalItem) {
  const checks = [
    { id: 'submitted-data', label: 'Company details reviewed and verified' },
    { id: 'master-data', label: 'Required master-data fields completed' },
  ];
  if (item.files.length) checks.push({ id: 'documents', label: 'Documents opened and reviewed' });
  if (isSwitchingAdviser(item)) checks.push({ id: 'previous-adviser', label: 'Previous adviser details and consent checked' });
  return checks;
}

function statusStyle(status: ItemWorkflowStatus) {
  switch (status) {
    case 'Neu': return 'bg-blue-50 text-blue-700';
    case 'In Bearbeitung': return 'bg-violet-50 text-violet-700';
    case 'Rückfrage': return 'bg-amber-50 text-amber-800';
    case 'Erledigt': return 'bg-emerald-50 text-emerald-700';
  }
}

interface ContactPersonForm {
  id: string;
  name: string;
  role: string;
  phone: string;
  email: string;
  whatsappConsent: boolean;
  whatsappConsentDate?: string;
}

interface CompanyFormState {
  companyName: string;
  legalForm: string;
  industry: string;
  address: string;
  taxNumber: string;
  taxOffice: string;
  vatId: string;
  iban: string;
  situation: 'new' | 'existing_no_adviser' | 'switching_adviser';
  hasEmployees: boolean;
  contactName: string;
  contactRole: string;
  contactPhone: string;
  contactEmail: string;
  contactsList: ContactPersonForm[];
  poaSigned: boolean;
  poaSignerName: string;
  shareholdersTaxIds: string;
  companyNumber: string;
  bgData: string;
  previousAdviserFirm: string;
  previousAdviserContact: string;
  previousAdviserConsent: boolean;
  contactWhatsappConsent: boolean;
}

function buildCompanyForm(
  client?: AdminCompanyDirectoryClient | null,
  existing?: AdminCompanyDetailsRecord | null,
): CompanyFormState {
  const d = existing?.data || {};
  const rawContacts = Array.isArray(d.contacts) ? d.contacts.filter(isRecord) : [];
  const contacts = rawContacts[0] || {};
  const contactsList: ContactPersonForm[] = rawContacts.map((c, idx) => ({
    id: asString(c.id) || `contact-${idx + 1}`,
    name: asString(c.name),
    role: asString(c.role) || 'Managing Director',
    phone: asString(c.phone),
    email: asString(c.email),
    whatsappConsent: Boolean(c.whatsappConsent),
    whatsappConsentDate: asString(c.whatsappConsentDate) || undefined,
  }));
  if (contactsList.length === 0 && client?.email) {
    contactsList.push({
      id: 'contact-1',
      name: '',
      role: 'Managing Director',
      phone: '',
      email: client.email,
      whatsappConsent: false,
    });
  }
  const handover = isRecord(d.adviser_handover) ? d.adviser_handover : {};
  const rawLegal = asString(d.legal_form).toLowerCase();
  const normalizedLegal =
    rawLegal === 'sole_proprietorship' || rawLegal.includes('einzel') || rawLegal.includes('freiberuf')
      ? 'sole_proprietorship'
      : 'gmbh_ug';
  return {
    companyName: asString(d.company_name) || client?.company_name || existing?.company_name || '',
    legalForm: asString(d.legal_form) ? normalizedLegal : 'gmbh_ug',
    industry: asString(d.industry) || '',
    address: asString(d.address) || '',
    taxNumber: asString(d.tax_number) || '',
    taxOffice: asString(d.tax_office) || '',
    vatId: asString(d.vat_id) || '',
    iban: asString(d.iban) || '',
    situation: (['new', 'existing_no_adviser', 'switching_adviser'].includes(asString(d.situation))
      ? asString(d.situation)
      : 'new') as CompanyFormState['situation'],
    hasEmployees: Boolean(d.has_employees),
    contactName: asString(contacts.name) || '',
    contactRole: asString(contacts.role) || 'Managing Director',
    contactPhone: asString(contacts.phone) || '',
    contactEmail: asString(contacts.email) || client?.email || '',
    contactsList,
    poaSigned: Boolean(d.poa_signed),
    poaSignerName: asString(d.poa_signer_name) || '',
    shareholdersTaxIds: asString(d.shareholders_tax_ids) || '',
    companyNumber: asString(d.company_number) || '',
    bgData: asString(d.bg_data) || '',
    previousAdviserFirm: asString(handover.firmName) || '',
    previousAdviserContact: asString(handover.contact) || '',
    previousAdviserConsent: Boolean(handover.consent),
    contactWhatsappConsent: Boolean(contacts.whatsappConsent),
  };
}

export default function AdminCompanyDetailsPage({ actorName, onOpenClient }: AdminCompanyDetailsPageProps) {
  const [records, setRecords] = useState<AdminCompanyDetailsWorkspace['records']>([]);
  const [clients, setClients] = useState<AdminCompanyDirectoryClient[]>([]);
  const [selectedClientFolder, setSelectedClientFolder] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [queryText, setQueryText] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const [uploadingItemId, setUploadingItemId] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [adminStep, setAdminStep] = useState<'company' | 'contacts' | 'documents' | 'sign'>('company');
  const [formState, setFormState] = useState<CompanyFormState>(() => buildCompanyForm());
  const [previewState, setPreviewState] = useState<{
    fileId: string;
    name: string;
    blobUrl: string;
    mimeType: string;
    loading: boolean;
    error?: string;
  } | null>(null);

  const closePreview = useCallback(() => {
    setPreviewState((prev) => {
      if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return null;
    });
  }, []);

  const handleOpenFile = useCallback(async (fileId?: string, fileName = 'Document', downloadOnly = false) => {
    if (!fileId) {
      setError('This document has no file ID attached.');
      return;
    }
    if (downloadOnly) {
      try {
        const token = getClientAuthToken();
        const res = await fetchWithBackendFallback(`/api/files/${encodeURIComponent(fileId)}/content?download=true`, {
          headers: {
            'x-user-role': 'admin',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        });
        if (!res.ok) throw new Error(`Could not download file (${res.status}).`);
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = fileName;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Could not download file.');
      }
      return;
    }

    setPreviewState((prev) => {
      if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return { fileId, name: fileName, blobUrl: '', mimeType: '', loading: true };
    });
    try {
      const token = getClientAuthToken();
      const res = await fetchWithBackendFallback(`/api/files/${encodeURIComponent(fileId)}/content`, {
        headers: {
          'x-user-role': 'admin',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.detail || `Could not open file (${res.status}).`);
      }
      const blob = await res.blob();
      const mimeType = blob.type || res.headers.get('content-type') || 'application/pdf';
      const blobUrl = URL.createObjectURL(blob);
      setPreviewState({ fileId, name: fileName, blobUrl, mimeType, loading: false });
    } catch (reason) {
      setPreviewState({
        fileId,
        name: fileName,
        blobUrl: '',
        mimeType: '',
        loading: false,
        error: reason instanceof Error ? reason.message : 'Could not open file.',
      });
    }
  }, []);

  const items = useMemo(() => records.map(mapCompanyRecord), [records]);

  const assigneeOptions = useMemo(
    () => [...new Set([actorName, ...items.map((item) => item.assignee).filter((value): value is string => Boolean(value))])],
    [actorName, items],
  );

  const selectedClient = useMemo(
    () => clients.find((c) => c.client_folder === selectedClientFolder) ?? null,
    [clients, selectedClientFolder],
  );

  const clientRecords = useMemo(
    () =>
      records
        .filter((record) => record.client_folder === selectedClientFolder)
        .sort((left, right) => right.updated_at.localeCompare(left.updated_at)),
    [records, selectedClientFolder],
  );

  const activeRecord = clientRecords[0] ?? null;
  const activeItem = useMemo(
    () => (activeRecord ? items.find((i) => i.id === activeRecord.id) ?? null : null),
    [activeRecord, items],
  );

  useEffect(() => {
    setFormState(buildCompanyForm(selectedClient, activeRecord));
    setQueryText('');
    setIsEditing(false);
  }, [selectedClientFolder]);

  useEffect(() => {
    if (!isEditing) {
      setFormState(buildCompanyForm(selectedClient, activeRecord));
    }
  }, [selectedClient, activeRecord, isEditing]);

  const refreshItems = useCallback(async (background = false) => {
    if (background) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const workspace = await fetchAdminCompanyDetailsWorkspace();
      const companyRecords = workspace.records.filter((record) => record.record_type === 'company_details');
      setRecords(companyRecords);
      setClients(workspace.clients);
      setSelectedClientFolder((current) => {
        if (current && (workspace.clients.some((c) => c.client_folder === current) || companyRecords.some((r) => r.client_folder === current))) {
          return current;
        }
        return companyRecords[0]?.client_folder || workspace.clients[0]?.client_folder || '';
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load company details.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refreshItems();
    const unsubscribe = subscribeLiveEvents((event) => {
      if (
        event.type === 'live_events_connected' ||
        (event.type === 'client_area_updated' && (!event.area || event.area === 'stamm'))
      ) {
        void refreshItems(true);
      }
    });
    return () => {
      unsubscribe();
    };
  }, [refreshItems]);

  const filteredClients = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return clients.filter((client) => {
      const rec = records.find((r) => r.client_folder === client.client_folder);
      const item = rec ? items.find((i) => i.id === rec.id) : null;
      if (statusFilter === 'open' && item?.status === 'Erledigt') return false;
      if (statusFilter !== 'open' && statusFilter !== 'all' && item?.status !== statusFilter) return false;
      if (!normalized) return true;
      return [
        client.company_name,
        client.client_folder,
        client.email,
        client.country,
      ].some((value) => value.toLowerCase().includes(normalized));
    });
  }, [clients, records, items, query, statusFilter]);

  const checks = activeItem ? processChecks(activeItem) : [];
  const allChecksComplete = Boolean(activeItem && checks.every((check) => activeItem.staffChecklist?.[check.id]));

  const saveCompanyForm = async (afterSave: 'stay' | 'next' | 'close' = 'close') => {
    if (!selectedClientFolder || !formState.companyName.trim()) {
      setError('Company name is required.');
      return;
    }
    const validationError = validateStrictCompanyFields(formState);
    if (validationError) {
      setError(validationError);
      return;
    }
    setSavingForm(true);
    setError('');
    try {
      const token = getClientAuthToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-user-role': 'admin',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };
      const now = new Date().toISOString();
      const prevData = (activeRecord?.data || {}) as Record<string, unknown>;
      const mergedContacts = formState.contactsList
        .filter((c) => c.name.trim() || c.email.trim() || c.phone.trim())
        .map((c) => ({
          id: c.id,
          name: c.name.trim(),
          role: c.role.trim(),
          phone: c.phone.trim(),
          email: c.email.trim(),
          whatsappConsent: c.whatsappConsent,
          whatsappConsentDate: c.whatsappConsent
            ? (c.whatsappConsentDate || new Date().toISOString().slice(0, 10))
            : undefined,
        }));
      const prevSources = (
        prevData.field_sources && typeof prevData.field_sources === 'object'
          ? prevData.field_sources
          : {}
      ) as Record<string, string>;
      const nextSources: Record<string, string> = { ...prevSources };
      const adminTaggedFields: Array<[string, unknown]> = [
        ['company_name', formState.companyName.trim()],
        ['legal_form', formState.legalForm.trim()],
        ['industry', formState.industry.trim()],
        ['address', formState.address.trim()],
        ['tax_number', formState.taxNumber.trim()],
        ['tax_office', formState.taxOffice.trim()],
        ['vat_id', formState.vatId.trim()],
        ['iban', formState.iban.trim()],
        ['situation', formState.situation],
        ['has_employees', formState.hasEmployees],
        ['shareholders_tax_ids', formState.shareholdersTaxIds.trim()],
        ['company_number', formState.companyNumber.trim()],
        ['bg_data', formState.bgData.trim()],
      ];
      for (const [k, v] of adminTaggedFields) {
        const prevVal = prevData[k];
        const changed = String(v ?? '') !== String(prevVal ?? '');
        if (v !== '' && v !== false && (!nextSources[k] || changed)) {
          nextSources[k] = 'by_fintax';
        }
      }

      const prevAnswers = isRecord(prevData.answers) ? prevData.answers : {};
      const nextAnswers = { ...prevAnswers };
      const syncTypedAnswer = (slotKey: string, val: string, summaryPrefix = '') => {
        const trimmed = val.trim();
        if (!trimmed) return;
        const prevSlot = isRecord(prevAnswers[slotKey]) ? prevAnswers[slotKey] : {};
        nextAnswers[slotKey] = {
          ...prevSlot,
          done: true,
          typedValue: trimmed,
          summary: prevSlot.fileId ? asString(prevSlot.summary) || `${summaryPrefix}${trimmed}` : `${summaryPrefix}${trimmed}`,
          source: prevSlot.fileId ? (asString(prevSlot.source) || 'by_fintax') : 'by_fintax',
        };
      };
      syncTypedAnswer('bank_account', formState.iban, 'IBAN ');
      syncTypedAnswer('tax_number', formState.taxNumber);
      syncTypedAnswer('shareholders_tax_ids', formState.shareholdersTaxIds);
      syncTypedAnswer('company_number', formState.companyNumber);
      syncTypedAnswer('bg_data', formState.bgData);

      const payloadData: Record<string, unknown> = {
        ...prevData,
        company_name: formState.companyName.trim(),
        legal_form: formState.legalForm.trim(),
        industry: formState.industry.trim(),
        address: formState.address.trim(),
        tax_number: formState.taxNumber.trim(),
        tax_office: formState.taxOffice.trim(),
        vat_id: formState.vatId.trim(),
        iban: formState.iban.trim(),
        situation: formState.situation,
        has_employees: formState.hasEmployees,
        // Authorized signatory & digital POA signature remain strictly client-controlled (read-only in Admin)
        poa_signed: Boolean(prevData.poa_signed),
        poa_signer_name: asString(prevData.poa_signer_name),
        shareholders_tax_ids: formState.shareholdersTaxIds.trim(),
        company_number: formState.companyNumber.trim(),
        bg_data: formState.bgData.trim(),
        created_by_admin: actorName,
        assignee: activeItem?.assignee || actorName,
        field_sources: nextSources,
        answers: nextAnswers,
        contacts: mergedContacts,
        ...(formState.situation === 'switching_adviser'
          ? {
            adviser_handover: {
              firmName: formState.previousAdviserFirm.trim(),
              contact: formState.previousAdviserContact.trim(),
              consent: formState.previousAdviserConsent,
            },
          }
          : {}),
      };

      let savedRecord: AdminCompanyDetailsRecord;
      if (activeRecord) {
        const prevHistory = Array.isArray(activeRecord.data?.history) ? activeRecord.data.history : [];
        savedRecord = await updateAdminCompanyDetailsRecord(activeRecord.id, {
          status: activeRecord.status === 'draft' ? 'submitted' : (activeRecord.status as AdminCompanyDetailsStatus),
          data: {
            ...payloadData,
            history: [
              ...prevHistory,
              { at: now, actor: actorName, toStatus: activeItem?.status || 'Neu', note: 'Company details updated by FinTax' },
            ],
          },
        });
      } else {
        const res = await fetchWithBackendFallback('/api/client/areas/staff/stamm/records', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            client_folder: selectedClientFolder,
            record_type: 'company_details',
            status: 'submitted',
            data: {
              ...payloadData,
              history: [
                { at: now, actor: actorName, toStatus: 'Neu', note: 'Company details entered by FinTax' },
              ],
            },
          }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({ detail: 'Could not save company details.' }));
          throw new Error(err.detail || 'Could not save company details.');
        }
        savedRecord = (await res.json()) as AdminCompanyDetailsRecord;
      }

      setRecords((prev) => {
        const exists = prev.some((r) => r.id === savedRecord.id);
        return exists ? prev.map((r) => (r.id === savedRecord.id ? savedRecord : r)) : [savedRecord, ...prev];
      });
      setNotice(`Company details saved for ${formState.companyName.trim()} and synced to the client portal.`);
      if (afterSave === 'close') {
        setIsEditing(false);
      } else if (afterSave === 'next') {
        const order: Array<'company' | 'contacts' | 'documents' | 'sign'> = ['company', 'contacts', 'documents', 'sign'];
        const idx = order.indexOf(adminStep);
        if (idx >= 0 && idx < order.length - 1) {
          setAdminStep(order[idx + 1]);
        } else {
          setIsEditing(false);
        }
      }
      void refreshItems(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Failed to save company details.');
    } finally {
      setSavingForm(false);
    }
  };

  const handleSaveCompanyForm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await saveCompanyForm('close');
  };

  const handleAdminDocumentUpload = async (itemId: string, file?: File) => {
    if (!file || !selectedClientFolder) return;
    setUploadingItemId(itemId);
    setUploadProgress(null);
    setError('');
    try {
      const nowDate = new Date();
      const uploaded = await uploadAccountingDriveFile(
        file,
        selectedClientFolder,
        'Formation',
        itemId,
        { year: nowDate.getFullYear(), month: nowDate.getMonth() + 1 },
        {
          allowLocalFallback: false,
          createDemoOcrRecord: false,
          onProgress: setUploadProgress,
        },
      );
      const prevData = (activeRecord?.data || {}) as Record<string, unknown>;
      const prevAnswers = isRecord(prevData.answers) ? prevData.answers : {};
      const prevFiles = Array.isArray(prevData.files) ? prevData.files : [];
      const nextAnswers = {
        ...prevAnswers,
        [itemId]: {
          done: true,
          summary: file.name,
          source: 'by_fintax',
          fileName: file.name,
          fileId: uploaded.id,
        },
      };
      const nextFiles = [
        ...prevFiles.filter((entry) => !isRecord(entry) || asString(entry.item_id) !== itemId),
        { file_id: uploaded.id, file_name: file.name, item_id: itemId, source: 'by_fintax' },
      ];
      const token = getClientAuthToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-user-role': 'admin',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };
      let savedRecord: AdminCompanyDetailsRecord;
      if (activeRecord) {
        savedRecord = await updateAdminCompanyDetailsRecord(activeRecord.id, {
          status: activeRecord.status === 'draft' ? 'submitted' : (activeRecord.status as AdminCompanyDetailsStatus),
          data: {
            ...prevData,
            answers: nextAnswers,
            files: nextFiles,
          },
        });
      } else {
        const res = await fetchWithBackendFallback('/api/client/areas/staff/stamm/records', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            client_folder: selectedClientFolder,
            record_type: 'company_details',
            status: 'submitted',
            data: {
              ...prevData,
              company_name: formState.companyName.trim() || selectedClient?.company_name || selectedClientFolder,
              legal_form: formState.legalForm,
              situation: formState.situation,
              has_employees: formState.hasEmployees,
              created_by_admin: actorName,
              answers: nextAnswers,
              files: nextFiles,
            },
          }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({ detail: 'Could not attach uploaded file.' }));
          throw new Error(err.detail || 'Could not attach uploaded file.');
        }
        savedRecord = (await res.json()) as AdminCompanyDetailsRecord;
      }
      setRecords((prev) => {
        const exists = prev.some((r) => r.id === savedRecord.id);
        return exists ? prev.map((r) => (r.id === savedRecord.id ? savedRecord : r)) : [savedRecord, ...prev];
      });
      setNotice(`Uploaded "${file.name}" for ${formState.companyName || selectedClientFolder} and synced to client portal.`);
      void refreshItems(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Failed to upload document.');
    } finally {
      setUploadingItemId(null);
      setUploadProgress(null);
    }
  };

  const persistWorkflowUpdate = async (
    nextStatus: ItemWorkflowStatus,
    messageToClient?: string,
    patch?: { assignee?: string; checklist?: Record<string, boolean> },
  ) => {
    if (!activeItem || !activeRecord) return;
    setUpdating(true);
    setError('');
    const now = new Date().toISOString();
    const history = [
      ...activeItem.history,
      {
        at: now,
        actor: actorName,
        fromStatus: activeItem.status,
        toStatus: nextStatus,
        note: messageToClient || (patch?.assignee !== undefined ? `Assignee changed to ${patch.assignee || 'unassigned'}.` : 'Review checklist updated.'),
      },
    ];
    const data: Record<string, unknown> = {
      ...activeRecord.data,
      history,
      ...(patch?.assignee !== undefined ? { assignee: patch.assignee } : {}),
      ...(patch?.checklist ? { staff_checklist: patch.checklist } : {}),
      ...(messageToClient ? { query_author: actorName } : {}),
    };
    if (nextStatus === 'Erledigt' && !allChecksComplete) {
      setError('Complete the required process checks before marking this item as done.');
      setUpdating(false);
      return;
    }
    try {
      const savedRecord = await updateAdminCompanyDetailsRecord(activeItem.id, {
        status: backendStatus(nextStatus),
        ...(messageToClient ? { query_text: messageToClient } : {}),
        data,
      });
      setRecords((prev) => prev.map((r) => (r.id === savedRecord.id ? savedRecord : r)));
      setNotice(nextStatus === 'Rückfrage' ? 'Question sent to the client app.' : `Company details updated to ${nextStatus}.`);
      setQueryText('');
      void refreshItems(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The item status could not be updated.');
    } finally {
      setUpdating(false);
    }
  };

  const handleStatusChange = (nextStatus: ItemWorkflowStatus, messageToClient?: string) => {
    void persistWorkflowUpdate(nextStatus, messageToClient);
  };

  const handleAssigneeChange = (assignee: string) => {
    if (!activeItem) return;
    void persistWorkflowUpdate(activeItem.status, undefined, { assignee });
  };

  const handleChecklistChange = (checkId: string, checked: boolean) => {
    if (!activeItem) return;
    const checklist = { ...activeItem.staffChecklist, [checkId]: checked };
    void persistWorkflowUpdate(activeItem.status, undefined, { checklist });
  };

  const sendQuestion = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const message = queryText.trim();
    if (!message) return;
    handleStatusChange('Rückfrage', message);
  };

  const downloadMasterDataCsv = () => {
    const rawData = (activeRecord?.data || {}) as Record<string, unknown>;
    const fieldSources = isRecord(rawData.field_sources) ? rawData.field_sources : {};
    const savedAnswers = normalizeCompanyAnswers(rawData.answers);
    const srcText = (k: string) => {
      const s = asString(fieldSources[k]);
      if (s === 'by_fintax') return 'by FinTax';
      if (s === 'from_document') return 'from document';
      if (s === 'by_you') return 'by client';
      return '';
    };
    const sitLabel = formState.situation === 'switching_adviser'
      ? 'Switching tax adviser'
      : formState.situation === 'existing_no_adviser'
        ? 'Existing without adviser'
        : 'New business';
    const regKey = formState.legalForm === 'sole_proprietorship' ? 'trade_registration' : 'notary_documents';
    const regLabel = formState.legalForm === 'sole_proprietorship'
      ? 'Trade registration (Gewerbeanmeldung)'
      : 'Notary & Commercial Register';

    const rows: Array<[string, string, string, string]> = [
      ['Section', 'Field', 'Value', 'Source / Status'],
      ['Export', 'Exported At', new Date().toLocaleString('en-GB'), activeItem?.status || 'Not filled'],
      ['Company', 'Client Folder', selectedClientFolder, ''],
      ['Company', 'Company Name', formState.companyName, srcText('company_name')],
      ['Company', 'Legal Form', formState.legalForm === 'sole_proprietorship' ? 'Sole proprietorship' : 'GmbH / UG', srcText('legal_form')],
      ['Company', 'Onboarding Mode', sitLabel, srcText('situation')],
      ['Company', 'Employees', formState.hasEmployees ? 'Yes' : 'No', srcText('has_employees')],
      ['Company', 'Business Address', formState.address, srcText('address')],
      ['Company', 'Industry Sector', formState.industry, srcText('industry')],
      ['Tax & Bank', 'Primary Business IBAN', formState.iban, srcText('iban')],
      ['Tax & Bank', 'Tax Number (Steuernummer)', formState.taxNumber, srcText('tax_number')],
      ['Tax & Bank', 'Tax Office (Finanzamt)', formState.taxOffice, srcText('tax_office')],
      ['Tax & Bank', 'VAT ID (USt-IdNr.)', formState.vatId, srcText('vat_id')],
      ['Tax & Bank', "Shareholders' Tax IDs", formState.shareholdersTaxIds, srcText('shareholders_tax_ids')],
      ['Payroll', 'Company Number (Betriebsnummer)', formState.companyNumber, srcText('company_number')],
      ['Payroll', 'BG Data (Berufsgenossenschaft)', formState.bgData, srcText('bg_data')],
      ['POA', 'Power of Attorney Signed', formState.poaSigned ? 'Yes' : 'No', formState.poaSigned ? 'by client' : 'Waiting'],
      ['POA', 'Authorized Signatory Name', formState.poaSignerName, 'by client'],
    ];

    if (formState.situation === 'switching_adviser') {
      rows.push(
        ['Handover', 'Previous Adviser Firm', formState.previousAdviserFirm, ''],
        ['Handover', 'Previous Adviser Contact', formState.previousAdviserContact, ''],
        ['Handover', 'Handover Consent', formState.previousAdviserConsent ? 'Yes' : 'No', ''],
      );
    }

    formState.contactsList.forEach((c, idx) => {
      rows.push([
        `Contact #${idx + 1}`,
        c.name || 'Unnamed',
        [c.role, c.phone, c.email].filter(Boolean).join(' | '),
        c.whatsappConsent ? `WhatsApp consent${c.whatsappConsentDate ? ` (${c.whatsappConsentDate})` : ''}` : 'No WhatsApp consent',
      ]);
    });

    const docSlots: Array<[string, string]> = [
      ['ids', 'IDs of directors & shareholders'],
      [regKey, regLabel],
      ['bank_account', 'Business bank account'],
      ['tax_number', 'Tax registration (Steuernummer)'],
      ['shareholders_tax_ids', "Shareholders' Tax IDs"],
      ['company_number', 'Company number (Betriebsnummer)'],
      ['bg_data', 'BG data (Berufsgenossenschaft)'],
    ];
    for (const [k, label] of docSlots) {
      const ans = isRecord(savedAnswers[k]) ? savedAnswers[k] : null;
      const done = Boolean(ans && ans.done);
      const val = ans ? (asString(ans.fileName) || asString(ans.typedValue) || asString(ans.summary) || (done ? 'Completed' : '')) : '';
      rows.push(['Documents', label, val || 'Missing', done ? (asString(ans?.source).replace('_', ' ') || 'Uploaded') : 'Missing']);
    }

    rows.push(
      ['Review', 'Workflow Status', activeItem?.status || 'Not filled', ''],
      ['Review', 'Assignee', activeItem?.assignee || 'Unassigned', ''],
    );

    const csv = '\uFEFF' + rows.map((r) => r.map((cell) => `"${String(cell || '').replace(/"/g, '""')}"`).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedClientFolder || 'company'}_Stammdaten.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice('Complete Company Master Data CSV downloaded.');
  };

  const downloadMasterDataSheet = async () => {
    if (!selectedClientFolder) return;
    setError('');
    try {
      const token = getClientAuthToken();
      const res = await fetchWithBackendFallback(
        `/api/client/areas/staff/stamm/${encodeURIComponent(selectedClientFolder)}/stammdatenblatt.pdf`,
        {
          headers: {
            'x-user-role': 'admin',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        },
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: 'Could not generate Stammdatenblatt PDF.' }));
        throw new Error(err.detail || 'Could not generate Stammdatenblatt PDF.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${selectedClientFolder || 'company'}_Stammdatenblatt.pdf`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setNotice('Stammdatenblatt PDF downloaded.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Failed to export Stammdatenblatt PDF.');
    }
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-10 place-items-center rounded-xl bg-violet-100 text-violet-700">
            <Building2 className="size-5" />
          </span>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Company details</h1>
            <p className="text-xs text-slate-500">
              View, fill in, or update company master data for any client — synced live with the client app
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-800">
            <span className="size-2 rounded-full bg-emerald-500" />
            Live synced
          </div>
          <button
            type="button"
            onClick={() => void refreshItems(true)}
            disabled={refreshing}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </header>

      {notice && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="font-bold">Dismiss</button>
        </div>
      )}
      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(280px,0.72fr)_minmax(0,1.65fr)]">
        {/* Left Sidebar: Client Selector */}
        <Panel className="overflow-hidden p-0 h-fit">
          <div className="space-y-2.5 border-b border-slate-100 p-3">
            <label className="flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 text-slate-400 focus-within:border-violet-400 focus-within:ring-2 focus-within:ring-violet-100">
              <Search className="size-4" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search client name or number"
                className="min-w-0 flex-1 bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400"
              />
            </label>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
              aria-label="Filter clients"
              className="min-h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
            >
              <option value="all">All clients ({clients.length})</option>
              <option value="open">Open / Needs review</option>
              {STATUS_OPTIONS.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </div>

          <div className="max-h-[72vh] overflow-y-auto divide-y divide-slate-100">
            {loading ? (
              <p className="p-4 text-xs text-slate-500">Loading clients…</p>
            ) : filteredClients.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">No clients match your search.</p>
            ) : (
              filteredClients.map((client) => {
                const rec = records.find((r) => r.client_folder === client.client_folder);
                const item = rec ? items.find((i) => i.id === rec.id) : null;
                const isSelected = selectedClientFolder === client.client_folder;
                return (
                  <button
                    key={client.id}
                    type="button"
                    onClick={() => {
                      setSelectedClientFolder(client.client_folder);
                      setIsEditing(false);
                    }}
                    className={`w-full px-3.5 py-3 text-left transition ${isSelected ? 'bg-violet-50/90 border-s-4 border-violet-600' : 'hover:bg-slate-50'
                      }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-bold text-slate-900">
                        {rec?.data?.company_name ? String(rec.data.company_name) : client.company_name}
                      </span>
                      {item ? (
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusStyle(item.status)}`}>
                          {item.status}
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          Not filled
                        </span>
                      )}
                    </div>
                    <span className="mt-1 block font-mono text-[10px] text-slate-500">
                      {client.client_folder}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </Panel>

        {/* Right Main Area: Always-Visible Editable Company Details Form + Documents & Workflow */}
        <div className="min-w-0 space-y-4">
          {!selectedClientFolder ? (
            <Panel className="flex min-h-72 flex-col items-center justify-center p-8 text-center">
              <Building2 className="size-8 text-slate-300" />
              <p className="mt-3 text-sm font-semibold text-slate-700">Select a client on the left</p>
              <p className="mt-1 max-w-md text-xs text-slate-500">
                Choose any client to fill in or edit their company master data directly, review uploaded documents, or download their Stammdatenblatt.
              </p>
            </Panel>
          ) : (
            <>
              {/* Top Action Header */}
              <Panel className="p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold text-slate-900">
                        {formState.companyName || selectedClient?.company_name || selectedClientFolder}
                      </h2>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                        {selectedClientFolder}
                      </span>
                      {activeItem && (
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusStyle(activeItem.status)}`}>
                          {activeItem.status}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {activeRecord
                        ? `Last updated ${formatReceived(activeRecord.updated_at)} · Shared with client portal`
                        : 'No submission from client yet — fill in the company details below on behalf of the client'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant={isEditing ? 'outline' : 'primary'}
                      onClick={() => {
                        if (isEditing) {
                          const clientObj = clients.find((c) => c.client_folder === selectedClientFolder) || null;
                          setFormState(buildCompanyForm(clientObj, activeRecord));
                          setIsEditing(false);
                        } else {
                          setAdminStep('company');
                          setIsEditing(true);
                        }
                      }}
                    >
                      <Edit3 className="me-1.5 size-3.5" />
                      {isEditing ? 'Cancel Edit' : activeRecord ? 'Edit' : 'Fill Details'}
                    </Button>
                    <Button size="sm" variant="outline" onClick={downloadMasterDataSheet}>
                      <Download className="me-1.5 size-3.5" /> Stammdatenblatt
                    </Button>
                    <Button size="sm" variant="outline" onClick={downloadMasterDataCsv}>
                      <FileSpreadsheet className="me-1.5 size-3.5" /> CSV
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => onOpenClient(selectedClientFolder)}>
                      <ArrowUpRight className="me-1.5 size-3.5" /> Client Workspace
                    </Button>
                  </div>
                </div>
              </Panel>

              {/* Single Output Summary (Default) vs 4-Step Edit Form (Only when Edit clicked) */}
              {!isEditing ? (() => {
                const rawData = (activeRecord?.data || {}) as Record<string, unknown>;
                const fieldSources = isRecord(rawData.field_sources) ? rawData.field_sources : {};
                const savedAnswers = normalizeCompanyAnswers(rawData.answers);
                const sourceLabel = (fieldKey: string) => {
                  const s = asString(fieldSources[fieldKey]);
                  if (s === 'by_fintax') return { text: 'by FinTax', cls: 'bg-violet-50 text-violet-700 border-violet-200' };
                  if (s === 'from_document') return { text: 'from document', cls: 'bg-sky-50 text-sky-700 border-sky-200' };
                  if (s === 'by_you') return { text: 'by client', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
                  return null;
                };
                const regKey = formState.legalForm === 'sole_proprietorship' ? 'trade_registration' : 'notary_documents';
                const regTitle = formState.legalForm === 'sole_proprietorship'
                  ? 'Trade registration (Gewerbeanmeldung)'
                  : 'Notary & Commercial Register';
                const docSlots = [
                  { key: 'ids', title: 'IDs of directors & shareholders', required: true },
                  { key: regKey, title: regTitle, required: true },
                  { key: 'bank_account', title: 'Business bank account', required: true, extra: formState.iban ? `IBAN: ${formState.iban}` : undefined },
                  ...(formState.situation !== 'new'
                    ? [
                      { key: 'tax_number', title: 'Tax registration (Steuernummer)', required: true },
                      { key: 'shareholders_tax_ids', title: "Shareholders' Tax IDs", required: formState.legalForm === 'gmbh_ug' },
                    ]
                    : []),
                  ...(formState.hasEmployees
                    ? [
                      { key: 'company_number', title: 'Company number (Betriebsnummer)', required: false },
                      { key: 'bg_data', title: 'BG data (Berufsgenossenschaft)', required: false },
                    ]
                    : []),
                ];
                const requiredChecks = [
                  Boolean(formState.companyName.trim()),
                  Boolean(formState.address.trim()),
                  Boolean(formState.industry.trim()),
                  formState.contactsList.some((c) => c.name.trim() && (c.phone.trim() || c.email.trim())),
                  Boolean(isRecord(savedAnswers.ids) && savedAnswers.ids.done),
                  Boolean(isRecord(savedAnswers[regKey]) && savedAnswers[regKey].done),
                  Boolean(formState.iban.trim() || (isRecord(savedAnswers.bank_account) && savedAnswers.bank_account.done)),
                  Boolean(formState.poaSigned),
                ];
                const doneCount = requiredChecks.filter(Boolean).length;
                const progressPct = Math.round((doneCount / requiredChecks.length) * 100);

                return (
                  <Panel className="p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">Company Master Data Overview</h3>
                        <p className="text-[11px] text-slate-500">
                          {activeRecord
                            ? 'Live master data & uploaded documents synced with the client portal.'
                            : 'No company details submitted by client yet. Click Fill Details to enter on their behalf.'}
                        </p>
                      </div>
                      {activeRecord && (
                        <div className="flex items-center gap-2.5">
                          <div className="text-right">
                            <div className="text-[11px] font-bold text-slate-800">{doneCount} / {requiredChecks.length} required ({progressPct}%)</div>
                            <div className="mt-1 h-1.5 w-32 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={`h-full rounded-full transition-all ${progressPct === 100 ? 'bg-emerald-500' : 'bg-violet-600'}`}
                                style={{ width: `${progressPct}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {!activeRecord ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center text-xs text-slate-500">
                        No submission from client yet. Click <strong>Fill Details</strong> above to enter company master data for this client.
                      </div>
                    ) : (
                      <div className="space-y-4 text-xs">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {([
                            ['Company Name', formState.companyName || '—', 'company_name'],
                            ['Legal Form', formState.legalForm === 'sole_proprietorship' ? 'Sole proprietorship' : 'GmbH / UG', 'legal_form'],
                            [
                              'Onboarding Mode',
                              formState.situation === 'switching_adviser'
                                ? 'Switching tax adviser'
                                : formState.situation === 'existing_no_adviser'
                                  ? 'Existing without adviser'
                                  : 'New business',
                              'situation',
                            ],
                            ['Employees', formState.hasEmployees ? 'Yes' : 'No', 'has_employees'],
                            ['Business Address', formState.address || '—', 'address'],
                            ['Industry Sector', formState.industry || '—', 'industry'],
                            ['Primary Business IBAN', formState.iban || '—', 'iban'],
                            ['Tax Number (Steuernummer)', formState.taxNumber || (formState.situation === 'new' ? 'FinTax handles registration' : '—'), 'tax_number'],
                            ['Tax Office (Finanzamt)', formState.taxOffice || '—', 'tax_office'],
                            ['VAT ID (USt-IdNr.)', formState.vatId || '—', 'vat_id'],
                            ["Shareholders' Tax IDs", formState.shareholdersTaxIds || '—', 'shareholders_tax_ids'],
                            ['Company Number', formState.companyNumber || '—', 'company_number'],
                            ['BG Data', formState.bgData || '—', 'bg_data'],
                            [
                              'Power of Attorney',
                              formState.poaSigned
                                ? `✓ Signed by ${formState.poaSignerName || 'client'}`
                                : 'Waiting for client signature',
                              'poa_signed',
                            ],
                          ] as Array<[string, string, string]>).map(([label, val, fieldKey]) => {
                            const badge = val && val !== '—' && val !== 'FinTax handles registration' ? sourceLabel(fieldKey) : null;
                            return (
                              <div key={label} className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>
                                  {badge && (
                                    <span className={`rounded-full border px-1.5 py-0 text-[9px] font-bold ${badge.cls}`}>
                                      {badge.text}
                                    </span>
                                  )}
                                </div>
                                <div className={`mt-0.5 font-medium break-words ${val === '—' ? 'text-slate-400' : 'text-slate-900'}`}>
                                  {val}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Document Checklist & Uploaded Files */}
                        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-[11px] font-bold text-slate-800">Document Checklist &amp; Uploaded Files</div>
                            <button
                              type="button"
                              onClick={() => {
                                setAdminStep('documents');
                                setIsEditing(true);
                              }}
                              className="text-[11px] font-semibold text-violet-700 hover:underline"
                            >
                              Manage / Upload Files →
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {docSlots.map((slot) => {
                              const rawAns = savedAnswers[slot.key];
                              const ans = isRecord(rawAns) ? rawAns : null;
                              const fileId = ans ? asString(ans.fileId) : '';
                              const fileName = ans ? asString(ans.fileName) : '';
                              const isDone = Boolean((ans && ans.done) || (slot.key === 'bank_account' && formState.iban.trim()));
                              return (
                                <div
                                  key={slot.key}
                                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 ${isDone ? 'border-emerald-200 bg-emerald-50/40' : 'border-slate-200 bg-slate-50/60'}`}
                                >
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-800 truncate">
                                      {slot.title}{' '}
                                      {slot.required && !isDone && (
                                        <span className="text-[9px] font-bold text-rose-600">· Required</span>
                                      )}
                                    </div>
                                    <div className="text-[10px] text-slate-500 truncate">
                                      {fileName || slot.extra || (isDone ? (ans ? asString(ans.summary) : '') || 'Completed' : 'Waiting for upload')}
                                    </div>
                                  </div>
                                  {fileId ? (
                                    <button
                                      type="button"
                                      onClick={() => void handleOpenFile(fileId, fileName || slot.title)}
                                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2 py-1 text-[10px] font-bold text-emerald-700 hover:bg-emerald-50"
                                    >
                                      <Eye className="size-3" /> Open
                                    </button>
                                  ) : (
                                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${isDone ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                                      {isDone ? '✓ Done' : 'Missing'}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {formState.situation === 'switching_adviser' && (
                          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1">
                              Previous Tax Adviser Handover
                            </div>
                            <div className="text-slate-800">
                              {formState.previousAdviserFirm || '—'} · {formState.previousAdviserContact || '—'} ·{' '}
                              {formState.previousAdviserConsent ? 'Consent given ✓' : 'No consent yet'}
                            </div>
                          </div>
                        )}

                        <div>
                          <div className="text-[11px] font-bold text-slate-700 mb-2">
                            Authorized Contact Persons ({formState.contactsList.length})
                          </div>
                          {formState.contactsList.length === 0 ? (
                            <p className="text-slate-500">No contact persons added yet.</p>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              {formState.contactsList.map((c) => (
                                <div key={c.id} className="rounded-xl border border-slate-200 bg-white p-3">
                                  <div className="font-bold text-slate-900">
                                    {c.name || 'Unnamed'}{' '}
                                    {c.role && <span className="font-normal text-slate-500">· {c.role}</span>}
                                  </div>
                                  <div className="text-[11px] text-slate-600 mt-1">
                                    {[c.phone, c.email].filter(Boolean).join(' · ') || 'No phone/email'}
                                  </div>
                                  <div className="mt-1 text-[10px] font-semibold">
                                    {c.whatsappConsent ? (
                                      <span className="text-emerald-700">
                                        ✓ WhatsApp consent{c.whatsappConsentDate ? ` (${c.whatsappConsentDate})` : ''}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400">No WhatsApp consent</span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </Panel>
                );
              })() : (
                <Panel className="p-4 sm:p-5">
                  <form onSubmit={(e) => void handleSaveCompanyForm(e)} className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">Company Master Data Form (Stammdaten)</h3>
                        <p className="text-[11px] text-slate-500">
                          Changes saved here update the client&apos;s company profile immediately.
                        </p>
                      </div>
                    </div>

                    {/* 4-Step Tab Bar matching Client Company Details */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { id: 'company' as const, num: 1, label: 'Company & Profile' },
                        { id: 'contacts' as const, num: 2, label: `Contacts (${formState.contactsList.length})` },
                        { id: 'documents' as const, num: 3, label: 'Documents' },
                        { id: 'sign' as const, num: 4, label: 'Signatory & POA' },
                      ].map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setAdminStep(st.id)}
                          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${adminStep === st.id
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                            }`}
                        >
                          <span
                            className={`grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold ${adminStep === st.id ? 'bg-white/20 text-white' : 'bg-white text-slate-700 border border-slate-200'
                              }`}
                          >
                            {st.num}
                          </span>
                          <span className="truncate">{st.label}</span>
                        </button>
                      ))}
                    </div>

                    {adminStep === 'company' && (
                      <div className="space-y-4 text-xs">
                        {/* Step 1A: Legal Structure */}
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 mb-1">
                            Step 1A · Legal Structure
                          </p>
                          <p className="font-bold text-slate-900 mb-2">What is your company&apos;s legal form?</p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {[
                              { id: 'sole_proprietorship', title: 'Sole proprietorship', sub: 'Incl. freelancers (Freiberufler)' },
                              { id: 'gmbh_ug', title: 'GmbH / UG', sub: 'Limited liability company' },
                            ].map((lf) => (
                              <button
                                key={lf.id}
                                type="button"
                                onClick={() => setFormState((p) => ({ ...p, legalForm: lf.id }))}
                                className={`rounded-xl border p-3 text-left transition ${formState.legalForm === lf.id
                                  ? 'border-slate-900 bg-slate-900/5 ring-1 ring-slate-900'
                                  : 'border-slate-200 bg-white hover:bg-slate-50'
                                  }`}
                              >
                                <div className="font-bold text-slate-900">{lf.title}</div>
                                <div className="text-[11px] text-slate-500 mt-0.5">{lf.sub}</div>
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Step 1B: Onboarding Mode */}
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 mb-1">
                            Step 1B · Onboarding Mode
                          </p>
                          <p className="font-bold text-slate-900 mb-2">What is your current business situation?</p>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            {[
                              { id: 'new' as const, title: 'New business', sub: 'No tax number yet — FinTax handles registrations for you.' },
                              { id: 'existing_no_adviser' as const, title: 'Existing business without tax adviser', sub: 'You handled taxes yourself until now.' },
                              { id: 'switching_adviser' as const, title: 'Existing business, switching tax adviser', sub: 'We request historical data directly from your previous adviser.' },
                            ].map((sit) => (
                              <button
                                key={sit.id}
                                type="button"
                                onClick={() => setFormState((p) => ({ ...p, situation: sit.id }))}
                                className={`rounded-xl border p-3 text-left transition ${formState.situation === sit.id
                                  ? 'border-slate-900 bg-slate-900/5 ring-1 ring-slate-900'
                                  : 'border-slate-200 bg-white hover:bg-slate-50'
                                  }`}
                              >
                                <div className="font-bold text-slate-900">{sit.title}</div>
                                <div className="text-[11px] text-slate-500 mt-0.5">{sit.sub}</div>
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Employees Yes / No */}
                        <div>
                          <label className="block font-bold text-slate-900 mb-1.5">
                            {formState.situation === 'new'
                              ? 'Do you plan to hire employees?'
                              : formState.situation
                                ? 'Do you employ staff?'
                                : 'Do you have or plan to hire employees?'}
                          </label>
                          <div className="inline-flex gap-2">
                            <button
                              type="button"
                              onClick={() => setFormState((p) => ({ ...p, hasEmployees: true }))}
                              className={`rounded-xl border px-4 py-1.5 font-semibold ${formState.hasEmployees ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700'
                                }`}
                            >
                              Yes
                            </button>
                            <button
                              type="button"
                              onClick={() => setFormState((p) => ({ ...p, hasEmployees: false }))}
                              className={`rounded-xl border px-4 py-1.5 font-semibold ${!formState.hasEmployees ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700'
                                }`}
                            >
                              No
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="sm:col-span-2">
                            <label className="block font-semibold text-slate-700 mb-1">Company name *</label>
                            <input
                              required
                              value={formState.companyName}
                              onChange={(e) => setFormState((p) => ({ ...p, companyName: e.target.value }))}
                              placeholder="e.g. Muster Gastro GmbH"
                              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 focus:border-violet-400 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">Business address</label>
                            <input
                              value={formState.address}
                              onChange={(e) => setFormState((p) => ({ ...p, address: e.target.value }))}
                              placeholder="Hauptstraße 1, 63450 Hanau"
                              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 focus:border-violet-400 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">Industry sector *</label>
                            <select
                              value={formState.industry || 'Restaurant / hotel'}
                              onChange={(e) => setFormState((p) => ({ ...p, industry: e.target.value }))}
                              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 focus:border-violet-400 focus:outline-none"
                            >
                              <option value="Restaurant / hotel">Restaurant / hotel</option>
                              <option value="Construction">Construction</option>
                              <option value="Logistics & transport">Logistics &amp; transport</option>
                              <option value="Security & cleaning">Security &amp; cleaning</option>
                              <option value="IT & Software">IT &amp; Software</option>
                              <option value="Retail & E-Commerce">Retail &amp; E-Commerce</option>
                              <option value="Consulting">Consulting</option>
                              {formState.industry &&
                                ![
                                  'Restaurant / hotel',
                                  'Construction',
                                  'Logistics & transport',
                                  'Security & cleaning',
                                  'IT & Software',
                                  'Retail & E-Commerce',
                                  'Consulting',
                                ].includes(formState.industry) && (
                                  <option value={formState.industry}>{formState.industry}</option>
                                )}
                            </select>
                            {formState.hasEmployees &&
                              ['Restaurant / hotel', 'Construction', 'Logistics & transport', 'Security & cleaning'].includes(
                                formState.industry,
                              ) && (
                                <p className="mt-1.5 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] text-amber-900">
                                  Note: This industry activates Immediate Notification (Sofortmeldung) in Payroll.
                                </p>
                              )}
                          </div>
                        </div>

                        {formState.situation === 'switching_adviser' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                            <div>
                              <label className="block font-semibold text-slate-700 mb-1">Previous Tax Adviser Firm</label>
                              <input
                                value={formState.previousAdviserFirm}
                                onChange={(e) => setFormState((p) => ({ ...p, previousAdviserFirm: e.target.value }))}
                                placeholder="Previous firm name"
                                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3"
                              />
                            </div>
                            <div>
                              <label className="block font-semibold text-slate-700 mb-1">Previous Adviser Contact</label>
                              <input
                                value={formState.previousAdviserContact}
                                onChange={(e) => setFormState((p) => ({ ...p, previousAdviserContact: e.target.value }))}
                                placeholder="Email / phone of previous adviser"
                                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3"
                              />
                            </div>
                            <label className="sm:col-span-2 inline-flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={formState.previousAdviserConsent}
                                onChange={(e) => setFormState((p) => ({ ...p, previousAdviserConsent: e.target.checked }))}
                                className="size-4 accent-emerald-600"
                              />
                              <span>Consent to request records from previous adviser</span>
                            </label>
                          </div>
                        )}
                      </div>
                    )}

                    {adminStep === 'contacts' && (
                      <div className="space-y-3 text-xs">
                        <div className="flex items-center justify-between">
                          <div>
                            <h4 className="font-bold text-slate-900">Authorized contact persons *</h4>
                            <p className="text-[11px] text-slate-500">
                              At least one contact with name and phone or email. WhatsApp is only used with explicit consent.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setFormState((p) => ({
                                ...p,
                                contactsList: [
                                  ...p.contactsList,
                                  {
                                    id: `contact-${Date.now()}`,
                                    name: '',
                                    role: '',
                                    phone: '',
                                    email: '',
                                    whatsappConsent: false,
                                  },
                                ],
                              }))
                            }
                            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
                          >
                            <Plus className="size-3.5" /> Add person
                          </button>
                        </div>

                        {formState.contactsList.map((c, idx) => (
                          <div key={c.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2.5">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-800">Contact #{idx + 1}</span>
                              {formState.contactsList.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFormState((p) => ({
                                      ...p,
                                      contactsList: p.contactsList.filter((item) => item.id !== c.id),
                                    }))
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 hover:underline"
                                >
                                  <Trash2 className="size-3" /> Remove
                                </button>
                              )}
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <input
                                value={c.name}
                                onChange={(e) =>
                                  setFormState((p) => ({
                                    ...p,
                                    contactsList: p.contactsList.map((item) =>
                                      item.id === c.id ? { ...item, name: e.target.value } : item,
                                    ),
                                  }))
                                }
                                placeholder="Full name *"
                                className="h-9 rounded-xl border border-slate-200 bg-white px-3"
                              />
                              <input
                                value={c.role}
                                onChange={(e) =>
                                  setFormState((p) => ({
                                    ...p,
                                    contactsList: p.contactsList.map((item) =>
                                      item.id === c.id ? { ...item, role: e.target.value } : item,
                                    ),
                                  }))
                                }
                                placeholder="Role (e.g. Managing Director)"
                                className="h-9 rounded-xl border border-slate-200 bg-white px-3"
                              />
                              <input
                                type="tel"
                                inputMode="tel"
                                maxLength={20}
                                value={c.phone}
                                onChange={(e) =>
                                  setFormState((p) => ({
                                    ...p,
                                    contactsList: p.contactsList.map((item) =>
                                      item.id === c.id ? { ...item, phone: sanitizePhoneInput(e.target.value) } : item,
                                    ),
                                  }))
                                }
                                placeholder="Phone (+49 ...)"
                                className="h-9 rounded-xl border border-slate-200 bg-white px-3"
                              />
                              <input
                                type="email"
                                value={c.email}
                                onChange={(e) =>
                                  setFormState((p) => ({
                                    ...p,
                                    contactsList: p.contactsList.map((item) =>
                                      item.id === c.id ? { ...item, email: e.target.value } : item,
                                    ),
                                  }))
                                }
                                placeholder="Email (info@company.de)"
                                className="h-9 rounded-xl border border-slate-200 bg-white px-3"
                              />
                            </div>
                            <label className="inline-flex items-center gap-2 cursor-pointer pt-1">
                              <input
                                type="checkbox"
                                checked={c.whatsappConsent}
                                onChange={(e) =>
                                  setFormState((p) => ({
                                    ...p,
                                    contactsList: p.contactsList.map((item) =>
                                      item.id === c.id
                                        ? {
                                          ...item,
                                          whatsappConsent: e.target.checked,
                                          whatsappConsentDate: e.target.checked
                                            ? (item.whatsappConsentDate || new Date().toISOString().slice(0, 10))
                                            : undefined,
                                        }
                                        : item,
                                    ),
                                  }))
                                }
                                className="size-4 accent-emerald-600"
                              />
                              <span>
                                WhatsApp contact consent given
                                {c.whatsappConsent && c.whatsappConsentDate ? ` (${c.whatsappConsentDate})` : ''}
                              </span>
                            </label>
                          </div>
                        ))}
                      </div>
                    )}

                    {adminStep === 'documents' && (() => {
                      const savedAnswers = normalizeCompanyAnswers(activeRecord?.data?.answers);
                      const renderUploadBtn = (itemId: string, customLabel?: string) => {
                        const ans = isRecord(savedAnswers[itemId]) ? savedAnswers[itemId] : null;
                        const isUploading = uploadingItemId === itemId;
                        const fileId = ans ? asString(ans.fileId) : '';
                        const fileText = ans ? (asString(ans.fileName) || asString(ans.summary) || 'Uploaded') : '';
                        return (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {ans?.done && (
                              fileId ? (
                                <button
                                  type="button"
                                  onClick={() => void handleOpenFile(fileId, fileText)}
                                  className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 hover:bg-emerald-100"
                                >
                                  ✓ {fileText} <Eye className="size-3" />
                                </button>
                              ) : (
                                <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                                  ✓ {fileText}
                                </span>
                              )
                            )}
                            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-50">
                              <UploadCloud className="size-3.5 text-violet-700" />
                              <span>
                                {isUploading
                                  ? uploadProgress === null
                                    ? 'Uploading…'
                                    : uploadProgress >= 100
                                      ? 'Saving…'
                                      : `Uploading ${uploadProgress}%`
                                  : ans?.done
                                    ? (customLabel ? `Replace ${customLabel}` : 'Replace')
                                    : (customLabel ? `Upload ${customLabel}` : 'Upload')}
                              </span>
                              <input
                                type="file"
                                className="hidden"
                                disabled={Boolean(uploadingItemId)}
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  e.target.value = '';
                                  if (f) void handleAdminDocumentUpload(itemId, f);
                                }}
                              />
                            </label>
                          </div>
                        );
                      };
                      const regItemId = formState.legalForm === 'sole_proprietorship' ? 'trade_registration' : 'notary_documents';
                      return (
                        <div className="space-y-3 text-xs">
                          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="font-bold text-slate-900">
                                ID of all managing directors and shareholders{' '}
                                <span className="ml-1 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] text-rose-700">Required</span>
                              </div>
                              <p className="text-[11px] text-slate-500 mt-0.5">Valid ID card or passport (front &amp; back)</p>
                            </div>
                            {renderUploadBtn('ids')}
                          </div>

                          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="font-bold text-slate-900">
                                {formState.legalForm === 'sole_proprietorship'
                                  ? 'Trade registration (Gewerbeanmeldung)'
                                  : 'Notary & Commercial Register documents'}{' '}
                                <span className="ml-1 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] text-rose-700">Required</span>
                              </div>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {formState.legalForm === 'sole_proprietorship'
                                  ? 'Official trade registration certificate (Gewerbeanmeldung)'
                                  : 'Articles of association, shareholders list & HRB extract (GmbH / UG)'}
                              </p>
                            </div>
                            {renderUploadBtn(regItemId)}
                          </div>

                          <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="font-bold text-slate-900">
                                Business bank account{' '}
                                <span className="ml-1 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] text-rose-700">Required</span>
                              </div>
                              {renderUploadBtn('bank_account')}
                            </div>
                            <input
                              value={formState.iban}
                              maxLength={42}
                              onChange={(e) => setFormState((p) => ({ ...p, iban: sanitizeIbanInput(e.target.value) }))}
                              placeholder="DE44 5001 0517 5407 3249 31"
                              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono uppercase focus:border-violet-400 focus:outline-none"
                            />
                            <div className="flex items-center justify-between text-[10px] text-slate-500">
                              <span>Format: DE + 20 digits (alphanumeric IBAN only)</span>
                              <span className="font-mono font-semibold">
                                {formState.iban.replace(/\s+/g, '').length} / {formState.iban.toUpperCase().startsWith('DE') || !formState.iban ? 22 : 34} chars
                              </span>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-3">
                            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="font-bold text-slate-900">Tax registration &amp; Shareholders</span>
                                {formState.situation === 'new' && (
                                  <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                    Optional / FinTax Managed
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {renderUploadBtn('tax_number', 'Tax Notice')}
                                {renderUploadBtn('shareholders_tax_ids', "Shareholders' IDs")}
                              </div>
                            </div>
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="font-semibold text-slate-700">Tax Number (Steuernummer)</label>
                                <span className="text-[10px] font-mono text-slate-500">
                                  {formState.taxNumber.replace(/\D/g, '').length} / 13 digits
                                </span>
                              </div>
                              <input
                                inputMode="numeric"
                                maxLength={16}
                                value={formState.taxNumber}
                                onChange={(e) => setFormState((p) => ({ ...p, taxNumber: sanitizeSteuernummerInput(e.target.value) }))}
                                placeholder="035 228 61234"
                                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono"
                              />
                              <p className="mt-1 text-[10px] text-slate-500">Digits only (10–13 digits, e.g. 035 228 61234)</p>
                            </div>
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="font-semibold text-slate-700">Tax Office (Finanzamt)</label>
                                <span className="text-[10px] font-mono text-slate-500">{formState.taxOffice.length} / 80</span>
                              </div>
                              <input
                                maxLength={80}
                                value={formState.taxOffice}
                                onChange={(e) => setFormState((p) => ({ ...p, taxOffice: e.target.value.slice(0, 80) }))}
                                placeholder="Finanzamt Hanau"
                                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3"
                              />
                            </div>
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="font-semibold text-slate-700">VAT ID (USt-IdNr.)</label>
                                <span className="text-[10px] font-mono text-slate-500">
                                  {formState.vatId.length} / {formState.vatId.toUpperCase().startsWith('DE') || !formState.vatId ? 11 : 14}
                                </span>
                              </div>
                              <input
                                maxLength={14}
                                value={formState.vatId}
                                onChange={(e) => setFormState((p) => ({ ...p, vatId: sanitizeVatIdInput(e.target.value) }))}
                                placeholder="DE123456789"
                                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono uppercase"
                              />
                              <p className="mt-1 text-[10px] text-slate-500">Format: DE + 9 digits (11 characters)</p>
                            </div>
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="font-semibold text-slate-700">Shareholders&apos; Tax IDs</label>
                                <span className="text-[10px] font-mono text-slate-500">
                                  {formState.shareholdersTaxIds.replace(/\D/g, '').length} digits
                                </span>
                              </div>
                              <input
                                inputMode="numeric"
                                maxLength={80}
                                value={formState.shareholdersTaxIds}
                                onChange={(e) => setFormState((p) => ({ ...p, shareholdersTaxIds: sanitizeShareholdersTaxIdsInput(e.target.value) }))}
                                placeholder="e.g. 12 345 678 901"
                                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono"
                              />
                              <p className="mt-1 text-[10px] text-slate-500">Digits only (11 digits each, comma-separated)</p>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-3">
                            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="font-bold text-slate-900">Employer / Payroll Registration</span>
                                {!formState.hasEmployees && (
                                  <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                    Optional
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {renderUploadBtn('company_number', 'Company No.')}
                                {renderUploadBtn('bg_data', 'BG Data')}
                                {renderUploadBtn('bg_pin', 'BG PIN')}
                              </div>
                            </div>
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="font-semibold text-slate-700">Company Number (Betriebsnummer)</label>
                                <span className="text-[10px] font-mono text-slate-500">{formState.companyNumber.length} / 8 digits</span>
                              </div>
                              <input
                                inputMode="numeric"
                                maxLength={8}
                                value={formState.companyNumber}
                                onChange={(e) => setFormState((p) => ({ ...p, companyNumber: sanitizeBetriebsnummerInput(e.target.value) }))}
                                placeholder="12345678 (8 digits)"
                                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono"
                              />
                              <p className="mt-1 text-[10px] text-slate-500">Digits only · exactly 8 digits</p>
                            </div>
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="font-semibold text-slate-700">BG Data (Berufsgenossenschaft)</label>
                                <span className="text-[10px] font-mono text-slate-500">{formState.bgData.length} / 60</span>
                              </div>
                              <input
                                maxLength={60}
                                value={formState.bgData}
                                onChange={(e) => setFormState((p) => ({ ...p, bgData: e.target.value.slice(0, 60) }))}
                                placeholder="Optional BG membership"
                                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {adminStep === 'sign' && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">
                              <Lock className="size-3" /> Client Signature Only (Read-Only in Admin)
                            </span>
                            <h4 className="font-bold text-slate-900 mt-1.5">Engagement and Power of Attorney</h4>
                            <p className="text-[11px] text-slate-500">
                              Authorized signatory full name and digital signature can only be entered and signed by the client in their portal.
                            </p>
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${formState.poaSigned
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                          >
                            {formState.poaSigned ? '✓ Signed by client' : 'Waiting for client signature'}
                          </span>
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Authorized signatory full name</label>
                          <input
                            readOnly
                            disabled
                            value={formState.poaSignerName || 'Not signed by client yet'}
                            className="h-9 w-full rounded-xl border border-slate-200 bg-slate-100 px-3 text-slate-600 cursor-not-allowed"
                          />
                        </div>
                      </div>
                    )}
                    {(error || notice) && (
                      <div
                        className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                          error
                            ? 'border-rose-200 bg-rose-50 text-rose-700'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {error || notice}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const clientObj = clients.find((c) => c.client_folder === selectedClientFolder) || null;
                            setFormState(buildCompanyForm(clientObj, activeRecord));
                            setIsEditing(false);
                          }}
                        >
                          Cancel
                        </Button>
                        {adminStep !== 'company' && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              const order: Array<'company' | 'contacts' | 'documents' | 'sign'> = ['company', 'contacts', 'documents', 'sign'];
                              const idx = order.indexOf(adminStep);
                              if (idx > 0) setAdminStep(order[idx - 1]);
                            }}
                          >
                            ← Back
                          </Button>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={savingForm}
                          onClick={() => void saveCompanyForm('stay')}
                        >
                          <Save className="me-1.5 size-3.5" />
                          {savingForm ? 'Saving…' : 'Save'}
                        </Button>
                        {adminStep !== 'sign' ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            disabled={savingForm}
                            onClick={() => void saveCompanyForm('next')}
                          >
                            {savingForm ? 'Saving…' : 'Save & Next →'}
                          </Button>
                        ) : (
                          <Button type="submit" size="sm" variant="primary" disabled={savingForm}>
                            <Save className="me-1.5 size-3.5" />
                            {savingForm ? 'Saving…' : 'Save & Finish'}
                          </Button>
                        )}
                      </div>
                    </div>
                  </form>
                </Panel>
              )}

              {/* Documents, Review Checklist & Client Query (hidden while editing) */}
              {!isEditing && activeItem && (() => {
                const checkedCount = checks.filter((c) => Boolean(activeItem.staffChecklist?.[c.id])).length;
                const rawClientReplies = Array.isArray(activeRecord?.data?.client_replies)
                  ? activeRecord.data.client_replies.filter(isRecord)
                  : [];
                const activeQueryText = asString(activeRecord?.data?.query_text);
                return (
                  <Panel className="space-y-4 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900">
                          Documents &amp; Verification · {PORTAL_ITEM_TYPES[activeItem.type]?.en ?? 'Company details'}
                        </h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${activeItem.status === 'Erledigt'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : activeItem.status === 'Rückfrage'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : activeItem.status === 'In Bearbeitung'
                                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                        >
                          {activeItem.status}
                        </span>
                      </div>
                      <label className="flex items-center gap-2 text-xs text-slate-600">
                        <UserRound className="size-3.5" />
                        <span>Assignee:</span>
                        <select
                          disabled={updating}
                          value={activeItem.assignee || ''}
                          onChange={(event) => handleAssigneeChange(event.target.value)}
                          className="min-h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800"
                        >
                          <option value="">Unassigned</option>
                          {[...new Set([...assigneeOptions, activeItem.assignee].filter((v): v is string => Boolean(v)))].map((assignee) => (
                            <option key={assignee} value={assignee}>{assignee}</option>
                          ))}
                        </select>
                      </label>
                    </div>

                    {/* 4-Stage Review Workflow Stepper */}
                    <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-slate-100 bg-slate-50/70 p-1.5 text-[11px]">
                      {[
                        { st: 'Neu' as const, label: '1. Received' },
                        { st: 'In Bearbeitung' as const, label: '2. In Review' },
                        { st: 'Rückfrage' as const, label: '3. Client Query' },
                        { st: 'Erledigt' as const, label: '4. Verified' },
                      ].map((stage) => {
                        const active = activeItem.status === stage.st;
                        return (
                          <div
                            key={stage.st}
                            className={`rounded-lg px-2 py-1.5 text-center font-semibold transition ${
                              active
                                ? stage.st === 'Erledigt'
                                  ? 'bg-emerald-600 text-white shadow-sm'
                                  : stage.st === 'Rückfrage'
                                    ? 'bg-rose-600 text-white shadow-sm'
                                    : 'bg-slate-900 text-white shadow-sm'
                                : 'text-slate-500'
                            }`}
                          >
                            {stage.label}
                          </div>
                        );
                      })}
                    </div>

                    {/* Attached Files */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                          Attached Documents ({activeItem.files.length})
                        </h4>
                        <button
                          type="button"
                          onClick={() => {
                            setAdminStep('documents');
                            setIsEditing(true);
                          }}
                          className="text-[11px] font-semibold text-violet-700 hover:underline"
                        >
                          + Upload / Replace Documents
                        </button>
                      </div>
                      {activeItem.files.length === 0 ? (
                        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">No files attached yet.</p>
                      ) : (
                        <ul className="space-y-1.5">
                          {activeItem.files.map((file) => (
                            <li
                              key={file.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <FileText className="size-4 shrink-0 text-violet-700" />
                                <span className="truncate text-xs font-semibold text-slate-800">{file.name}</span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => void handleOpenFile(file.driveFileId || file.id, file.name, false)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-100"
                                >
                                  <Eye className="size-3.5 text-violet-700" /> Preview
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleOpenFile(file.driveFileId || file.id, file.name, true)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                                >
                                  <Download className="size-3.5 text-blue-600" /> Download
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* Open Query / Client Replies */}
                    {(activeQueryText || rawClientReplies.length > 0) && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 space-y-2 text-xs">
                        {activeQueryText && (
                          <div>
                            <span className="font-bold text-amber-900">FinTax Query:</span>{' '}
                            <span className="text-amber-900">{activeQueryText}</span>
                          </div>
                        )}
                        {rawClientReplies.map((reply, idx) => (
                          <div key={idx} className="rounded-lg border border-amber-200/80 bg-white px-2.5 py-1.5 text-slate-800">
                            <span className="font-bold text-emerald-700">Client reply:</span>{' '}
                            {asString(reply.text) || 'Attachment uploaded'}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Checklist */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                          Staff Checklist ({checkedCount}/{checks.length})
                        </h4>
                        {activeItem.status !== 'Erledigt' && checkedCount < checks.length && (
                          <button
                            type="button"
                            disabled={updating}
                            onClick={() => {
                              const nextChecklist = Object.fromEntries(checks.map((c) => [c.id, true]));
                              void persistWorkflowUpdate(activeItem.status, undefined, { checklist: nextChecklist });
                            }}
                            className="text-[11px] font-semibold text-violet-700 hover:underline disabled:opacity-50"
                          >
                            Check all
                          </button>
                        )}
                      </div>
                      <div className="space-y-1 rounded-xl border border-slate-200 p-3">
                        {checks.map((check) => (
                          <label key={check.id} className="flex min-h-8 items-center gap-2 text-xs text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(activeItem.staffChecklist?.[check.id])}
                              disabled={activeItem.status === 'Erledigt' || updating}
                              onChange={(event) => handleChecklistChange(check.id, event.target.checked)}
                              className="size-4 rounded border-slate-300 text-violet-700"
                            />
                            <span className={activeItem.staffChecklist?.[check.id] ? 'line-through text-slate-400' : ''}>
                              {check.label}
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-xs text-violet-900">
                      <strong>Client sees:</strong> {getClientStatusMessage(activeItem.type, activeItem.status, 'en', activeItem.clientMessage)}
                    </div>

                    {/* Workflow Actions */}
                    <div className="space-y-2.5 border-t border-slate-100 pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {activeItem.status === 'Neu' && (
                          <Button onClick={() => handleStatusChange('In Bearbeitung')} disabled={updating} variant="outline" size="sm">
                            <Clock3 className="me-1 size-3.5" /> Start working
                          </Button>
                        )}
                        {activeItem.status === 'Erledigt' ? (
                          <Button onClick={() => handleStatusChange('In Bearbeitung')} disabled={updating} variant="outline" size="sm">
                            <RefreshCw className="me-1 size-3.5" /> Reopen review
                          </Button>
                        ) : (
                          <Button onClick={() => handleStatusChange('Erledigt')} disabled={!allChecksComplete || updating} variant="primary" size="sm">
                            <Check className="me-1 size-3.5" /> Mark Done
                          </Button>
                        )}
                        {!allChecksComplete && activeItem.status !== 'Erledigt' && (
                          <span className="text-[11px] text-slate-500">
                            Check all {checks.length} items above to enable Mark Done
                          </span>
                        )}
                      </div>
                      {activeItem.status !== 'Erledigt' && (
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap gap-1.5">
                            {[
                              'Please upload front & back of your ID document.',
                              'Please upload Notary / Commercial Register extract.',
                              'Please sign the Power of Attorney in your portal.',
                            ].map((tpl) => (
                              <button
                                key={tpl}
                                type="button"
                                onClick={() => setQueryText(tpl)}
                                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-100"
                              >
                                + {tpl}
                              </button>
                            ))}
                          </div>
                          <form onSubmit={sendQuestion} className="flex min-w-[min(100%,340px)] flex-1 gap-2">
                            <input
                              value={queryText}
                              onChange={(event) => setQueryText(event.target.value)}
                              placeholder="Ask the client for missing info or documents…"
                              className="min-h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-xs"
                            />
                            <Button type="submit" variant="danger" size="sm" disabled={!queryText.trim() || updating}>
                              <Send className="me-1 size-3.5" /> Ask client
                            </Button>
                          </form>
                        </div>
                      )}
                    </div>
                  </Panel>
                );
              })()}
            </>
          )}
        </div>
      </div>

      {/* Authenticated Document Preview Modal */}
      {previewState && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          onClick={closePreview}
        >
          <div
            className="flex h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="size-4 shrink-0 text-violet-700" />
                <span className="truncate text-sm font-bold text-slate-900">{previewState.name}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {previewState.blobUrl && (
                  <>
                    <a
                      href={previewState.blobUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Open Tab <ArrowUpRight className="size-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleOpenFile(previewState.fileId, previewState.name, true)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      <Download className="size-3.5" /> Download
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={closePreview}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  aria-label="Close preview"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100 p-2 overflow-auto flex items-center justify-center">
              {previewState.loading ? (
                <div className="text-xs font-semibold text-slate-600">Loading document…</div>
              ) : previewState.error ? (
                previewState.error.toLowerCase().includes('file not found') ? (
                  <div className="max-w-md space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-center">
                    <p className="text-xs text-rose-700">
                      This file is no longer available in storage. Re-upload it to reconnect it to this company record.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        closePreview();
                        setAdminStep('documents');
                        setIsEditing(true);
                      }}
                      className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      Manage / Upload Files
                    </button>
                  </div>
                ) : (
                  <div className="max-w-md rounded-xl border border-rose-200 bg-rose-50 p-4 text-center text-xs text-rose-700">
                    {previewState.error}
                  </div>
                )
              ) : previewState.mimeType.startsWith('image/') ? (
                <img src={previewState.blobUrl} alt={previewState.name} className="max-h-full max-w-full rounded-lg object-contain" />
              ) : (
                <iframe
                  src={previewState.blobUrl}
                  title={previewState.name}
                  className="h-full w-full rounded-lg border border-slate-200 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}