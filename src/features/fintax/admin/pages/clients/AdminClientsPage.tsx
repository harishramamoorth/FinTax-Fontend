'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Edit2,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  KeyRound,
  Loader2,
  Mail,
  MessageCircle,
  MessageSquare,
  Phone,
  Plus,
  Receipt,
  Save,
  Search,
  ShieldCheck,
  StickyNote,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { Badge, Button } from '@/components/ui/primitives';
import safeStorage from '@/lib/safeStorage';
import { ensureLiveEventsConnected } from '@/services/liveEvents';
import {
  createBackendClientAccount,
  deleteAccountingDriveFile,
  deleteBackendClientAccount,
  driveFileContentUrl,
  getAccountingDriveFiles,
  getBackendStaffAccounts,
  updateBackendClientAccount,
  type DriveFile,
} from '@/services/driveFiles';
import type { DemoDocument } from '../../../shared/demoWorkflow';
import useAdminClientAccounts, { type AdminClientAccount } from './useAdminClientAccounts';

export interface AdminClientsPageProps {
  documents: DemoDocument[];
  initialClientId?: string | null;
}

interface StaffOption {
  id: string;
  name: string;
  roleTitle: string;
  email?: string;
}

type CrmChannel = 'call' | 'mail' | 'wa' | 'note' | 'meet' | 'app' | 'inv';
type CrmActionType = 'call' | 'mail' | 'wa' | 'note' | 'fu';

interface CrmContactPerson {
  id: string;
  name: string;
  role: string;
  phone: string;
  email: string;
  whatsappConsent: boolean;
}

interface CrmFollowUp {
  id: string;
  dueDate: string; // YYYY-MM-DD
  text: string;
  assignee: string;
  done: boolean;
}

interface CrmTimelineEntry {
  id: string;
  channel: CrmChannel;
  direction?: 'incoming' | 'outgoing';
  timestamp: string;
  actor: string;
  contactName?: string;
  subject?: string;
  text: string;
  tag?: string;
  durationMin?: number;
  automatic?: boolean;
}

interface CrmAppointmentEntry {
  id: string;
  title: string;
  whenLabel: string;
  modeLabel: string;
  advisor: string;
  past: boolean;
}

interface ClientCrmBundle {
  contacts: CrmContactPerson[];
  followUps: CrmFollowUp[];
  timeline: CrmTimelineEntry[];
  appointments: CrmAppointmentEntry[];
}

function isStoredStaff(value: unknown): value is {
  id: string;
  name: string;
  roleTitle?: string;
  email?: string;
} {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    'id' in value &&
    typeof value.id === 'string' &&
    'name' in value &&
    typeof value.name === 'string'
  );
}

function readStaffOptions(): StaffOption[] {
  const saved = safeStorage.getItem('fintax-admin-staff');
  if (!saved) return [];
  try {
    const parsed: unknown = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isStoredStaff).map((value) => ({
      id: value.id,
      name: value.name,
      email: value.email,
      roleTitle: value.roleTitle || 'Tax Accountant',
    }));
  } catch {
    return [];
  }
}

function defaultCrmForClient(client: AdminClientAccount): ClientCrmBundle {
  return {
    contacts: [
      {
        id: `cnt-${client.id}-1`,
        name: client.username || client.name || 'Managing Director',
        role: 'Managing director',
        phone: '+49 151 1111111',
        email: client.email || 'client@company.de',
        whatsappConsent: true,
      },
    ],
    followUps: [],
    timeline: [],
    appointments: [],
  };
}

export default function AdminClientsPage({ documents, initialClientId }: AdminClientsPageProps) {
  const { clientAccounts, saveClientAccounts } = useAdminClientAccounts();
  const [staffList, setStaffList] = useState<StaffOption[]>(readStaffOptions);
  const [notice, setNotice] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // File counts & Drive modal
  const [clientFileCounts, setClientFileCounts] = useState<Record<string, number>>({});
  const [viewingDocsClient, setViewingDocsClient] = useState<{
    company: string;
    folder: string;
    email?: string;
    files: DriveFile[];
  } | null>(null);
  const [loadingClientDocs, setLoadingClientDocs] = useState(false);
  const [adminDeletingFileId, setAdminDeletingFileId] = useState<string | null>(null);
  const [deletingClientId, setDeletingClientId] = useState<string | null>(null);
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, boolean>>({});

  // Create Client Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [creatingClientLoading, setCreatingClientLoading] = useState(false);
  const [newCompany, setNewCompany] = useState('');
  const [newClientName, setNewClientName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newClientFolder, setNewClientFolder] = useState('');
  const [newPassword, setNewPassword] = useState('FinTax#2026!');
  const [newAdvisorId, setNewAdvisorId] = useState('7');
  const [newCountry, setNewCountry] = useState('Germany');
  const [newCurrency, setNewCurrency] = useState('EUR');
  const [newStaffAssigned, setNewStaffAssigned] = useState('');

  // Edit Client Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingClientId, setEditingClientId] = useState('');
  const [editCompany, setEditCompany] = useState('');
  const [editClientName, setEditClientName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editClientFolder, setEditClientFolder] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editAdvisorId, setEditAdvisorId] = useState('7');
  const [editCountry, setEditCountry] = useState('Germany');
  const [editCurrency, setEditCurrency] = useState('EUR');
  const [editStaffAssigned, setEditStaffAssigned] = useState('');
  const [updatingClientLoading, setUpdatingClientLoading] = useState(false);
  const [showEditPassword, setShowEditPassword] = useState(false);

  // ==================== CRM WORKSPACE STATE ====================
  const [crmClientId, setCrmClientId] = useState<string | null>(null);
  useEffect(() => {
    if (!initialClientId) return;
    const client = clientAccounts.find((account) => (
      account.id === initialClientId
      || account.clientNumber === initialClientId
      || account.client_number === initialClientId
      || account.client_folder === initialClientId
      || account.clientFolder === initialClientId
    ));
    if (client) setCrmClientId(client.id);
  }, [clientAccounts, initialClientId]);

  const [crmStore, setCrmStore] = useState<Record<string, ClientCrmBundle>>(() => {
    const raw = safeStorage.getItem('fintax-admin-crm-store');
    if (!raw) return {};
    try {
      return JSON.parse(raw) as Record<string, ClientCrmBundle>;
    } catch {
      return {};
    }
  });
  const [activeCrmAction, setActiveCrmAction] = useState<CrmActionType | null>(null);
  const [timelineFilter, setTimelineFilter] = useState<'all' | CrmChannel>('all');
  const [addContactOpen, setAddContactOpen] = useState(false);
  const [newContactForm, setNewContactForm] = useState({
    name: '',
    role: 'Managing director',
    phone: '',
    email: '',
    whatsappConsent: true,
  });

  // CRM Action Composer Form
  const [crmForm, setCrmForm] = useState({
    contactIdx: 0,
    direction: 'outgoing' as 'incoming' | 'outgoing',
    durationMin: '5',
    subject: '',
    text: '',
    followUpDate: '',
    followUpText: '',
    assignee: 'M. Niazi',
  });

  const persistCrmStore = (next: Record<string, ClientCrmBundle>) => {
    setCrmStore(next);
    safeStorage.setItem('fintax-admin-crm-store', JSON.stringify(next));
  };

  const getCrmForClient = (client: AdminClientAccount): ClientCrmBundle => {
    return crmStore[client.id] || defaultCrmForClient(client);
  };

  useEffect(() => {
    let active = true;
    getBackendStaffAccounts()
      .then((accounts) => {
        if (!active || !Array.isArray(accounts)) return;
        const savedByEmail = new Map(
          readStaffOptions().map((staff) => [staff.email?.toLowerCase(), staff]),
        );
        setStaffList(
          accounts
            .filter((account) => account.role === 'staff')
            .map((account) => ({
              id: account.id,
              name: account.display_name || account.username,
              roleTitle: savedByEmail.get(account.email.toLowerCase())?.roleTitle || 'Tax Accountant',
            })),
        );
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const showNotice = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 3200);
  };

  useEffect(() => {
    let active = true;
    if (!clientAccounts.length) return;

    const loadCounts = () => {
      clientAccounts.forEach(async (client) => {
        const advisorId = String(client.advisorId || '7')
          .replace(/^0+/, '')
          .padStart(2, '0');
        const cleanName = (client.username || client.company || client.name || 'client')
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '_');
        const rawFolder =
          client.client_folder ||
          client.clientFolder ||
          (client.email === 'client@fintax.demo' ? '07_002_haris' : `${advisorId}_005_${cleanName}`);
        const folder = rawFolder.replace(/^clientauth\/?/, '');
        if (!folder) return;

        try {
          const files = await getAccountingDriveFiles(folder, 'all', { includeClientDeleted: true, allowLocalFallback: false });
          if (!active || !files) return;
          setClientFileCounts((previous) => ({
            ...previous,
            [client.id]: files.length,
            [folder]: files.length,
            [rawFolder]: files.length,
            [(client.email || '').toLowerCase()]: files.length,
            [(client.username || '').toLowerCase()]: files.length,
          }));
        } catch {
          const raw = safeStorage.getItem(`fintax-drive-files-${folder}`);
          if (!raw) return;
          try {
            const files: unknown = JSON.parse(raw);
            if (Array.isArray(files) && active) {
              setClientFileCounts((previous) => ({
                ...previous,
                [folder]: files.length,
                [client.id]: files.length,
              }));
            }
          } catch {
            return;
          }
        }
      });
    };

    ensureLiveEventsConnected();
    loadCounts();
    const handleFilesChanged = () => {
      if (active) loadCounts();
    };
    window.addEventListener('fintax-drive-files-changed', handleFilesChanged);
    return () => {
      active = false;
      window.removeEventListener('fintax-drive-files-changed', handleFilesChanged);
    };
  }, [clientAccounts]);

  const handleViewClientDocuments = async (client: AdminClientAccount, folder: string) => {
    setLoadingClientDocs(true);
    try {
      const files = await getAccountingDriveFiles(folder, 'all', { includeClientDeleted: true, allowLocalFallback: false });
      const matchedDocuments = documents.filter((document) => {
        const owner = document.clientId || '';
        return (
          owner === client.email ||
          owner === client.id ||
          owner === folder ||
          ((document as any).company || '').toLowerCase() === (client.company || '').toLowerCase()
        );
      });
      const fileNames = new Set(files.map((file) => file.filename.toLowerCase()));
      const extraFiles: DriveFile[] = matchedDocuments
        .filter((document) => !fileNames.has(document.name.toLowerCase()))
        .map((document) => ({
          id: document.id,
          client_folder: folder,
          filename: document.name,
          category:
            (document as any).area === 'formation'
              ? 'Formation'
              : (document as any).area === 'payroll'
                ? 'Payroll'
                : (document as any).area === 'correspondence'
                  ? 'Correspondence'
                  : 'Accounting',
          year: 2026,
          month: 2,
          is_csv: false,
          mime_type: (document as any).mimeType || 'application/pdf',
          size_bytes: (document as any).sizeBytes || 524288,
          uploaded_by: 'Demo Session',
          uploaded_at: (document as any).uploadedAt || document.createdAt || new Date().toISOString(),
          content_url: driveFileContentUrl(document.id, false),
          warning: null,
          document_type: document.category || 'Document',
        }));
      setViewingDocsClient({
        company: client.company || client.name,
        email: client.email,
        folder,
        files: [...files, ...extraFiles],
      });
    } catch {
      setViewingDocsClient({
        company: client.company || client.name,
        email: client.email,
        folder,
        files: [],
      });
    } finally {
      setLoadingClientDocs(false);
    }
  };

  const handleAdminDeleteFile = async (fileId: string, fileName: string) => {
    if (
      !window.confirm(
        `Admin: Permanently delete "${fileName}"? This will remove the file from Google Drive and database without time restriction.`,
      )
    ) {
      return;
    }
    setAdminDeletingFileId(fileId);
    try {
      await deleteAccountingDriveFile(fileId, 'admin');
      showNotice(`File "${fileName}" permanently deleted by Admin.`);
      setViewingDocsClient((current) =>
        current ? { ...current, files: current.files.filter((file) => file.id !== fileId) } : current,
      );
    } catch (error) {
      showNotice(`Delete failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    } finally {
      setAdminDeletingFileId(null);
    }
  };

  const autoSuggestedFolder = useMemo(() => {
    const advisor = (newAdvisorId || '7').padStart(2, '0');
    const sequence = (clientAccounts.length + 3).toString().padStart(3, '0');
    const slug =
      (newClientName || newCompany || 'client')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_|_$/g, '') || 'client';
    return `${advisor}_${sequence}_${slug}`;
  }, [newAdvisorId, clientAccounts.length, newClientName, newCompany]);

  const handleCreateClient = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (creatingClientLoading) return;
    if (!newCompany.trim()) {
      showNotice('Please provide Client Company Name.');
      return;
    }
    setCreatingClientLoading(true);
    const folder = (newClientFolder.trim() || autoSuggestedFolder).toLowerCase();
    const cleanName = (newClientName.trim() || newCompany.trim())
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    const email = newEmail.trim() || `${cleanName || 'client'}@fintax.client`;
    try {
      const result = await createBackendClientAccount({
        company_name: newCompany.trim(),
        username: newClientName.trim() || newCompany.trim(),
        password: newPassword || 'FinTax#2026!',
        email,
        advisor_id: newAdvisorId || '7',
        client_folder: folder,
        country: newCountry,
        currency: newCurrency,
      });
      const account: AdminClientAccount = {
        id: result.id || `client-${Date.now()}`,
        name: result.company_name || newClientName.trim(),
        company: result.company_name,
        email: result.email || email,
        country: result.country,
        currency: result.currency,
        advisorId: result.advisor_id || '7',
        advisorFirm: result.advisor_firm || 'FinTax Consulting',
        client_folder: result.client_folder,
        username: result.username,
        password: newPassword || 'FinTax#2026!',
        assignedStaff: newStaffAssigned,
      };
      saveClientAccounts([account, ...clientAccounts.filter((client) => client.id !== account.id)]);
      setIsCreateModalOpen(false);
      setNewCompany('');
      setNewClientName('');
      setNewEmail('');
      setNewClientFolder('');
      setNewPassword(`FinTax#${Math.floor(1000 + Math.random() * 9000)}!`);
      showNotice(`Client "${account.company}" created. Drive folder: clientauth/${result.client_folder}.`);
    } catch (error) {
      console.warn('Backend client creation fallback:', error);
      const account: AdminClientAccount = {
        id: `client-${Date.now()}`,
        name: newClientName.trim() || newCompany.trim(),
        email: newEmail.trim(),
        company: newCompany.trim(),
        country: newCountry,
        currency: newCurrency,
        advisorId: newAdvisorId || '7',
        advisorFirm: 'FinTax Consulting',
        client_folder: folder,
        username: newClientName.trim() || newCompany.trim(),
        password: newPassword || 'FinTax#2026!',
        assignedStaff: newStaffAssigned,
      };
      saveClientAccounts([account, ...clientAccounts]);
      setIsCreateModalOpen(false);
      setNewCompany('');
      setNewClientName('');
      setNewEmail('');
      setNewClientFolder('');
      showNotice(`Client login for "${account.company}" saved. Target Drive folder: clientauth/${folder}.`);
    } finally {
      setCreatingClientLoading(false);
    }
  };

  const handleDeleteClient = async (clientId: string) => {
    if (deletingClientId) return;
    const client = clientAccounts.find((account) => account.id === clientId);
    const clientName = client?.company || client?.name || 'this client';
    const confirmed = window.confirm(
      `Permanently delete ${clientName} and its app records? Stored files and the client Drive folder will be moved to Google Drive Trash.`,
    );
    if (!confirmed) return;

    setDeletingClientId(clientId);
    try {
      const isBackendClientId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(clientId);
      if (isBackendClientId) {
        await deleteBackendClientAccount(clientId);
      }

      saveClientAccounts(clientAccounts.filter((clientAccount) => clientAccount.id !== clientId));
      const nextCrmStore = { ...crmStore };
      delete nextCrmStore[clientId];
      persistCrmStore(nextCrmStore);
      const folder = client?.client_folder || client?.clientFolder;
      if (folder) safeStorage.removeItem(`fintax-drive-files-${folder.replace(/^clientauth\/?/, '')}`);
      if (crmClientId === clientId) setCrmClientId(null);
      setRevealedPasswords((previous) => {
        const next = { ...previous };
        delete next[clientId];
        return next;
      });
      showNotice(isBackendClientId
        ? 'Client login and related app data deleted. Drive files were moved to Google Drive Trash.'
        : 'Local client and browser-cached data removed.');
    } catch (error) {
      showNotice(error instanceof Error ? `Client deletion failed: ${error.message}` : 'Client deletion failed.');
    } finally {
      setDeletingClientId(null);
    }
  };

  const openEditClientModal = (client: AdminClientAccount) => {
    setEditingClientId(client.id);
    setEditCompany(client.company || client.name || '');
    setEditClientName(client.username || client.name || '');
    setEditEmail(client.email || '');
    setEditClientFolder(client.client_folder || '');
    setEditPassword(client.password || 'FinTax#2026!');
    setEditAdvisorId(client.advisorId || '7');
    setEditCountry(client.country || 'Germany');
    setEditCurrency(client.currency || 'EUR');
    setEditStaffAssigned(client.assignedStaff || '');
    setShowEditPassword(false);
    setIsEditModalOpen(true);
  };

  const handleUpdateClient = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (updatingClientLoading || !editingClientId) return;
    if (!editCompany.trim()) {
      showNotice('Please provide Client Company Name.');
      return;
    }
    setUpdatingClientLoading(true);
    const slug = (editClientName.trim() || editCompany.trim())
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    const folder = (
      editClientFolder.trim() || `${(editAdvisorId || '7').padStart(2, '0')}_${slug}`
    ).toLowerCase();
    const email = editEmail.trim() || `${slug || 'client'}@fintax.client`;
    const updatedAccounts = clientAccounts.map((account) =>
      account.id === editingClientId
        ? {
            ...account,
            id: account.id,
            name: editCompany.trim(),
            company: editCompany.trim(),
            username: editClientName.trim() || editCompany.trim(),
            password: editPassword || 'FinTax#2026!',
            email,
            advisorId: editAdvisorId || '7',
            advisorFirm:
              editAdvisorId === '7' ? 'FinTax Consulting' : `Advisor Firm ${editAdvisorId}`,
            client_folder: folder,
            country: editCountry,
            currency: editCurrency,
            assignedStaff: editStaffAssigned,
          }
        : account,
    );
    try {
      await updateBackendClientAccount(editingClientId, {
        company_name: editCompany.trim(),
        username: editClientName.trim() || editCompany.trim(),
        password: editPassword || 'FinTax#2026!',
        email,
        advisor_id: editAdvisorId || '7',
        client_folder: folder,
        country: editCountry,
        currency: editCurrency,
      });
      saveClientAccounts(updatedAccounts);
      setIsEditModalOpen(false);
      showNotice(`Client "${editCompany}" updated successfully.`);
    } catch (error) {
      console.warn('Backend client update fallback:', error);
      saveClientAccounts(updatedAccounts);
      setIsEditModalOpen(false);
      showNotice(`Client "${editCompany}" updated in local storage.`);
    } finally {
      setUpdatingClientLoading(false);
    }
  };

  const togglePasswordReveal = (id: string) => {
    setRevealedPasswords((current) => ({ ...current, [id]: !current[id] }));
  };

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return clientAccounts;
    return clientAccounts.filter((c) => {
      const hay = `${c.company || ''} ${c.name || ''} ${c.username || ''} ${c.email || ''} ${c.client_folder || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [clientAccounts, searchQuery]);

  // Active CRM Client
  const activeCrmClient = useMemo(
    () => (crmClientId ? clientAccounts.find((c) => c.id === crmClientId) || null : null),
    [crmClientId, clientAccounts],
  );

  // Merge manual timeline entries with automatic document/app entries for the active CRM client
  const mergedCrmTimeline = useMemo(() => {
    if (!activeCrmClient) return [];
    const bundle = getCrmForClient(activeCrmClient);
    const folder = (activeCrmClient.client_folder || activeCrmClient.clientFolder || '').toLowerCase();
    const email = (activeCrmClient.email || '').toLowerCase();

    const autoDocEntries: CrmTimelineEntry[] = documents
      .filter((d) => {
        const owner = (d.clientId || '').toLowerCase();
        return (
          (email && owner === email) ||
          (folder && owner === folder) ||
          owner === activeCrmClient.id.toLowerCase()
        );
      })
      .map((d) => {
        const uploadedAt = 'uploadedAt' in d && typeof d.uploadedAt === 'string'
          ? d.uploadedAt
          : d.createdAt;
        return {
          id: `auto-doc-${d.id}`,
          channel: 'app',
          timestamp: (uploadedAt || new Date().toISOString()).slice(0, 16).replace('T', ' '),
          actor: 'Client App',
          text: d.name,
          tag: d.documentType || d.category.replace(/_/g, ' '),
          automatic: true,
        };
      });

    return [...bundle.timeline, ...autoDocEntries].sort((a, b) =>
      b.timestamp.localeCompare(a.timestamp),
    );
  }, [activeCrmClient, crmStore, documents]);

  const handleSaveCrmAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCrmClient || !activeCrmAction) return;
    const bundle = getCrmForClient(activeCrmClient);
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const contact = bundle.contacts[crmForm.contactIdx];

    let nextTimeline = [...bundle.timeline];
    let nextFollowUps = [...bundle.followUps];

    if (activeCrmAction === 'fu') {
      if (!crmForm.followUpDate || !crmForm.followUpText.trim()) return;
      nextFollowUps = [
        {
          id: `fu-${Date.now()}`,
          dueDate: crmForm.followUpDate,
          text: crmForm.followUpText.trim(),
          assignee: crmForm.assignee || 'M. Niazi',
          done: false,
        },
        ...nextFollowUps,
      ];
    } else {
      if (!crmForm.text.trim()) return;
      nextTimeline = [
        {
          id: `tl-${Date.now()}`,
          channel: activeCrmAction,
          direction: activeCrmAction === 'note' ? undefined : activeCrmAction === 'call' ? crmForm.direction : 'outgoing',
          timestamp: stamp,
          actor: crmForm.assignee || 'M. Niazi',
          contactName: activeCrmAction === 'note' ? undefined : contact?.name,
          subject: activeCrmAction === 'mail' ? crmForm.subject.trim() : undefined,
          text: crmForm.text.trim(),
          durationMin: activeCrmAction === 'call' ? Number(crmForm.durationMin) || undefined : undefined,
        },
        ...nextTimeline,
      ];

      if (crmForm.followUpDate && crmForm.followUpText.trim()) {
        nextFollowUps = [
          {
            id: `fu-${Date.now() + 1}`,
            dueDate: crmForm.followUpDate,
            text: crmForm.followUpText.trim(),
            assignee: crmForm.assignee || 'M. Niazi',
            done: false,
          },
          ...nextFollowUps,
        ];
      }
    }

    persistCrmStore({
      ...crmStore,
      [activeCrmClient.id]: {
        ...bundle,
        timeline: nextTimeline,
        followUps: nextFollowUps,
      },
    });

    setActiveCrmAction(null);
    setCrmForm((prev) => ({ ...prev, subject: '', text: '', followUpDate: '', followUpText: '' }));
    showNotice('CRM entry saved to client timeline.');
  };

  const handleCompleteFollowUp = (fuId: string) => {
    if (!activeCrmClient) return;
    const bundle = getCrmForClient(activeCrmClient);
    const target = bundle.followUps.find((f) => f.id === fuId);
    if (!target) return;

    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    persistCrmStore({
      ...crmStore,
      [activeCrmClient.id]: {
        ...bundle,
        followUps: bundle.followUps.map((f) => (f.id === fuId ? { ...f, done: true } : f)),
        timeline: [
          {
            id: `tl-${Date.now()}`,
            channel: 'note',
            timestamp: stamp,
            actor: target.assignee,
            text: `Follow-up completed: ${target.text}`,
          },
          ...bundle.timeline,
        ],
      },
    });
    showNotice('Follow-up marked done.');
  };

  const handleAddCrmContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCrmClient || !newContactForm.name.trim()) return;
    const bundle = getCrmForClient(activeCrmClient);
    persistCrmStore({
      ...crmStore,
      [activeCrmClient.id]: {
        ...bundle,
        contacts: [
          ...bundle.contacts,
          {
            id: `cnt-${Date.now()}`,
            ...newContactForm,
          },
        ],
      },
    });
    setNewContactForm({
      name: '',
      role: 'Managing director',
      phone: '',
      email: '',
      whatsappConsent: true,
    });
    setAddContactOpen(false);
    showNotice('Contact added to client CRM.');
  };

  // ==================== VIEW A: CLIENT CRM & TIMELINE WORKSPACE (LIGHT THEME) ====================
  if (activeCrmClient) {
    const bundle = getCrmForClient(activeCrmClient);
    const openFollowUps = bundle.followUps.filter((f) => !f.done);
    const selectedContact = bundle.contacts[crmForm.contactIdx];
    const visibleTimeline = mergedCrmTimeline.filter(
      (entry) => timelineFilter === 'all' || entry.channel === timelineFilter,
    );

    const channelMeta: Record<
      CrmChannel,
      { label: string; icon: React.ComponentType<{ className?: string }>; pillCls: string }
    > = {
      call: { label: 'Call', icon: Phone, pillCls: 'bg-rose-50 text-rose-700 border-rose-200' },
      mail: { label: 'Email', icon: Mail, pillCls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
      wa: { label: 'WhatsApp', icon: MessageCircle, pillCls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
      note: { label: 'Note', icon: StickyNote, pillCls: 'bg-amber-50 text-amber-800 border-amber-200' },
      meet: { label: 'Appointment', icon: Calendar, pillCls: 'bg-sky-50 text-sky-700 border-sky-200' },
      app: { label: 'App item', icon: FileText, pillCls: 'bg-violet-50 text-violet-700 border-violet-200' },
      inv: { label: 'Invoice', icon: Receipt, pillCls: 'bg-slate-100 text-slate-700 border-slate-200' },
    };

    return (
      <div className="space-y-4">
        {/* Top Back Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setCrmClientId(null);
              setActiveCrmAction(null);
            }}
            icon={<ArrowLeft className="size-3.5" />}
            className="rounded-xl text-xs font-bold"
          >
            Back to Client Accounts
          </Button>
          {notice && (
            <span className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
              {notice}
            </span>
          )}
        </div>

        {/* Client CRM Header & 5 Quick Action Buttons */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 font-extrabold text-sm border border-emerald-200">
                {(activeCrmClient.company || activeCrmClient.name || 'CL').slice(0, 2).toUpperCase()}
              </span>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  {activeCrmClient.company || activeCrmClient.name}
                </h2>
                <p className="text-xs text-slate-500">
                  Advisor ID: {activeCrmClient.advisorId || '7'} · {activeCrmClient.country} ({activeCrmClient.currency}) ·{' '}
                  <span className="font-mono text-[#0B7F99]">
                    clientauth/{activeCrmClient.client_folder || activeCrmClient.clientFolder}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="rounded-xl text-xs font-semibold"
                onClick={() => openEditClientModal(activeCrmClient)}
                icon={<Edit2 className="size-3.5 text-indigo-600" />}
              >
                Edit Credentials
              </Button>
            </div>
          </div>

          {/* 5 CRM Action Triggers (Call, Write email, Send WhatsApp, Note, Follow-up) */}
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
            {(
              [
                { id: 'call', label: 'Call', icon: Phone },
                { id: 'mail', label: 'Write email', icon: Mail },
                { id: 'wa', label: 'Send WhatsApp', icon: MessageCircle },
                { id: 'note', label: 'Note', icon: StickyNote },
                { id: 'fu', label: 'Follow-up', icon: BellRing },
              ] as const
            ).map((btn) => {
              const Icon = btn.icon;
              const active = activeCrmAction === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setActiveCrmAction(active ? null : btn.id)}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition cursor-pointer ${
                    active
                      ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                      : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="size-3.5" />
                  <span>{btn.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Inline CRM Action Composer */}
        {activeCrmAction && (
          <form
            onSubmit={handleSaveCrmAction}
            className="rounded-2xl border border-indigo-200 bg-white p-4 sm:p-5 shadow-sm space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {activeCrmAction === 'call' && 'Log Phone Call'}
                {activeCrmAction === 'mail' && 'Write Email to Client'}
                {activeCrmAction === 'wa' && 'Send WhatsApp Message'}
                {activeCrmAction === 'note' && 'Add Internal Note'}
                {activeCrmAction === 'fu' && 'Schedule Follow-up'}
              </h3>
              <button
                type="button"
                onClick={() => setActiveCrmAction(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="size-4" />
              </button>
            </div>

            {activeCrmAction === 'wa' && selectedContact && !selectedContact.whatsappConsent && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900 font-medium">
                <AlertTriangle className="size-4 shrink-0 text-amber-600" />
                <span>No WhatsApp consent is recorded for this contact.</span>
              </div>
            )}

            {activeCrmAction !== 'note' && activeCrmAction !== 'fu' && bundle.contacts.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Contact Person</label>
                  <select
                    value={crmForm.contactIdx}
                    onChange={(e) =>
                      setCrmForm((f) => ({ ...f, contactIdx: Number(e.target.value) }))
                    }
                    className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3"
                  >
                    {bundle.contacts.map((c, idx) => (
                      <option key={c.id} value={idx}>
                        {c.name} ({activeCrmAction === 'mail' ? c.email : c.phone})
                      </option>
                    ))}
                  </select>
                </div>

                {activeCrmAction === 'call' && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Direction</label>
                      <select
                        value={crmForm.direction}
                        onChange={(e) =>
                          setCrmForm((f) => ({
                            ...f,
                            direction: e.target.value as 'incoming' | 'outgoing',
                          }))
                        }
                        className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5"
                      >
                        <option value="outgoing">Outgoing</option>
                        <option value="incoming">Incoming</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Duration (min)</label>
                      <input
                        type="number"
                        min="1"
                        value={crmForm.durationMin}
                        onChange={(e) =>
                          setCrmForm((f) => ({ ...f, durationMin: e.target.value }))
                        }
                        className="h-9 w-full rounded-xl border border-slate-200 px-2.5"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeCrmAction === 'mail' && (
              <div>
                <label className="block font-bold text-slate-700 mb-1">Subject *</label>
                <input
                  type="text"
                  required
                  value={crmForm.subject}
                  onChange={(e) => setCrmForm((f) => ({ ...f, subject: e.target.value }))}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
            )}

            {activeCrmAction === 'fu' ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Due Date *</label>
                  <input
                    type="date"
                    required
                    value={crmForm.followUpDate}
                    onChange={(e) => setCrmForm((f) => ({ ...f, followUpDate: e.target.value }))}
                    className="h-9 w-full rounded-xl border border-slate-200 px-3"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">What needs doing? *</label>
                  <input
                    type="text"
                    required
                    value={crmForm.followUpText}
                    onChange={(e) => setCrmForm((f) => ({ ...f, followUpText: e.target.value }))}
                    placeholder="e.g. Call back regarding October VAT return"
                    className="h-9 w-full rounded-xl border border-slate-200 px-3"
                  />
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {activeCrmAction === 'call' ? 'Call summary / note *' : 'Message / Note *'}
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={crmForm.text}
                    onChange={(e) => setCrmForm((f) => ({ ...f, text: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 p-3"
                  />
                </div>

                {/* Optional simultaneous follow-up */}
                <details className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                  <summary className="cursor-pointer font-bold text-indigo-700">
                    + Also create a follow-up (optional)
                  </summary>
                  <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="date"
                      value={crmForm.followUpDate}
                      onChange={(e) => setCrmForm((f) => ({ ...f, followUpDate: e.target.value }))}
                      className="h-9 rounded-xl border border-slate-200 bg-white px-2.5"
                    />
                    <input
                      type="text"
                      value={crmForm.followUpText}
                      onChange={(e) => setCrmForm((f) => ({ ...f, followUpText: e.target.value }))}
                      placeholder="Follow-up note..."
                      className="h-9 sm:col-span-2 rounded-xl border border-slate-200 bg-white px-2.5"
                    />
                  </div>
                </details>
              </>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-xl text-xs"
                onClick={() => setActiveCrmAction(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                className="rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 text-xs font-bold"
              >
                {activeCrmAction === 'mail' || activeCrmAction === 'wa' ? 'Send & Log' : 'Save'}
              </Button>
            </div>
          </form>
        )}

        {/* 12-COLUMN CRM SPLIT: Contacts & Follow-ups (Left 5 Cols) | Channel Timeline (Right 7 Cols) */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          {/* LEFT 5 COLUMNS */}
          <div className="lg:col-span-5 space-y-4">
            {/* Contacts Card */}
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <h3 className="text-sm font-bold text-slate-900">Contacts</h3>
                <button
                  type="button"
                  onClick={() => setAddContactOpen((v) => !v)}
                  className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-800"
                >
                  + Contact
                </button>
              </div>

              {addContactOpen && (
                <form
                  onSubmit={handleAddCrmContact}
                  className="border-b border-slate-100 bg-slate-50 p-3.5 space-y-2.5 text-xs"
                >
                  <input
                    type="text"
                    required
                    placeholder="Full name *"
                    value={newContactForm.name}
                    onChange={(e) => setNewContactForm((f) => ({ ...f, name: e.target.value }))}
                    className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="tel"
                      placeholder="Phone"
                      value={newContactForm.phone}
                      onChange={(e) => setNewContactForm((f) => ({ ...f, phone: e.target.value }))}
                      className="h-9 rounded-xl border border-slate-200 bg-white px-3"
                    />
                    <input
                      type="email"
                      placeholder="Email"
                      value={newContactForm.email}
                      onChange={(e) => setNewContactForm((f) => ({ ...f, email: e.target.value }))}
                      className="h-9 rounded-xl border border-slate-200 bg-white px-3"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-slate-700">
                    <input
                      type="checkbox"
                      checked={newContactForm.whatsappConsent}
                      onChange={(e) =>
                        setNewContactForm((f) => ({ ...f, whatsappConsent: e.target.checked }))
                      }
                    />
                    <span>WhatsApp consent granted</span>
                  </label>
                  <Button type="submit" size="sm" variant="primary" className="w-full rounded-xl text-xs bg-indigo-600 text-white">
                    Save Contact
                  </Button>
                </form>
              )}

              <div className="divide-y divide-slate-100">
                {bundle.contacts.map((c) => (
                  <div key={c.id} className="p-4 flex items-start justify-between gap-3 text-xs">
                    <div>
                      <div className="font-bold text-slate-900">{c.name}</div>
                      <div className="text-slate-500 mt-0.5">{c.role}</div>
                    </div>
                    <div className="text-right space-y-0.5">
                      {c.phone && (
                        <a href={`tel:${c.phone.replace(/\s+/g, '')}`} className="block font-semibold text-indigo-600 hover:underline">
                          {c.phone}
                        </a>
                      )}
                      {c.email && (
                        <a href={`mailto:${c.email}`} className="block text-indigo-600 hover:underline">
                          {c.email}
                        </a>
                      )}
                      <div className="text-[11px] text-slate-500">
                        WhatsApp consent:{' '}
                        <strong className={c.whatsappConsent ? 'text-emerald-700' : 'text-slate-600'}>
                          {c.whatsappConsent ? 'yes' : 'no'}
                        </strong>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Follow-Ups Card */}
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <h3 className="text-sm font-bold text-slate-900">Follow-ups</h3>
                <span className="rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-xs font-bold text-rose-700">
                  {openFollowUps.length}
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {openFollowUps.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500">No open follow-ups.</p>
                ) : (
                  openFollowUps.map((f) => {
                    const isOverdue = f.dueDate < new Date().toISOString().slice(0, 10);
                    return (
                      <div key={f.id} className="p-3.5 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="font-semibold text-slate-900">{f.text}</div>
                          <div className="text-slate-500 mt-0.5">
                            {f.assignee} · {f.dueDate}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isOverdue && (
                            <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                              overdue
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleCompleteFollowUp(f.id)}
                            className="rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-300 px-2.5 py-1 text-xs font-bold text-slate-700"
                          >
                            Done
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* RIGHT 7 COLUMNS: UNIFIED TIMELINE */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="border-b border-slate-100 p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Timeline</h3>

              {/* Channel Filter Pills */}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setTimelineFilter('all')}
                  className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                    timelineFilter === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  All ({mergedCrmTimeline.length})
                </button>
                {(Object.keys(channelMeta) as CrmChannel[]).map((ch) => {
                  const meta = channelMeta[ch];
                  const Icon = meta.icon;
                  const active = timelineFilter === ch;
                  return (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setTimelineFilter(ch)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold border transition ${
                        active
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className="size-3" />
                      <span>{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {visibleTimeline.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-500">
                  No timeline entries yet. Log a call, email, note, or upload documents to populate this feed.
                </p>
              ) : (
                visibleTimeline.map((entry) => {
                  const meta = channelMeta[entry.channel];
                  const Icon = meta.icon;
                  return (
                    <div key={entry.id} className="p-4 flex items-start justify-between gap-3 text-xs">
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl border ${meta.pillCls}`}
                        >
                          <Icon className="size-4" />
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="text-[11px] text-slate-500">
                            {entry.timestamp} · {meta.label}
                            {entry.direction ? ` · ${entry.direction}` : ''}
                            {entry.contactName ? ` · ${entry.contactName}` : ''}
                            {entry.actor ? ` · ${entry.actor}` : ''}
                            {entry.automatic ? ' · automatic' : ''}
                            {entry.durationMin ? ` · ${entry.durationMin} min` : ''}
                          </div>
                          {entry.subject && (
                            <div className="font-bold text-slate-900">{entry.subject}</div>
                          )}
                          <p className="text-sm text-slate-800 leading-snug">{entry.text}</p>
                          {entry.tag && (
                            <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                              {entry.tag}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== VIEW B: CLIENT ACCOUNTS & CREDENTIALS (ORIGINAL LIGHT THEME) ====================
  return (
    <>
      <div className="space-y-4">
        {notice && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 shadow-xs"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
              <span>{notice}</span>
            </div>
            <button type="button" onClick={() => setNotice('')}>
              <X className="size-3.5 text-emerald-700" />
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Client Accounts &amp; Credentials</h3>
            <p className="text-xs text-slate-500">
              Create new client company logins, assign Advisor ID 7, manage usernames, passwords, and client CRM
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <label className="relative flex-1 sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search company or folder..."
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none"
              />
            </label>
            <Button
              variant="primary"
              size="sm"
              className="bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl font-bold shrink-0"
              icon={<Plus className="size-3.5" />}
              onClick={() => setIsCreateModalOpen(true)}
            >
              Create Client Login
            </Button>
          </div>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredClients.map((client) => {
            const anyClient = client as any;
            const pw = anyClient.password || anyClient.password_hash || 'FinTax@2026';
            const username = anyClient.username || client.name;
            const isPwRevealed = Boolean(revealedPasswords[client.id]);
            const advId = String(anyClient.advisorId || anyClient.advisor_id || '7')
              .replace(/^0+/, '')
              .padStart(2, '0');
            const cleanName = (anyClient.username || anyClient.company || client.name || 'client')
              .toLowerCase()
              .replace(/[^a-z0-9]/g, '_');
            const rawFolder =
              anyClient.client_folder ||
              anyClient.clientFolder ||
              (client.email === 'client@fintax.demo' ? '07_002_haris' : `${advId}_005_${cleanName}`);
            const displayFolder = rawFolder.replace(/^clientauth\/?/, '');

            const localCachedCount = (() => {
              try {
                const raw = safeStorage.getItem(`fintax-drive-files-${displayFolder}`);
                if (raw) {
                  const arr = JSON.parse(raw);
                  if (Array.isArray(arr)) return arr.length;
                }
              } catch {}
              return 0;
            })();

            const clientEmailLower = (client.email || '').toLowerCase().trim();
            const clientDocMatches = documents.filter((d) => {
              const anyD = d as any;
              if (!d.clientId && !anyD.company) return false;
              const owner = (d.clientId || '').toLowerCase().trim();
              const comp = (anyD.company || '').toLowerCase().trim();
              return (
                owner === clientEmailLower ||
                owner === client.id.toLowerCase() ||
                owner === displayFolder.toLowerCase() ||
                (comp && comp === (client.company || '').toLowerCase().trim())
              );
            });

            const liveCount =
              clientFileCounts[displayFolder] ??
              clientFileCounts[rawFolder] ??
              clientFileCounts[client.id] ??
              clientFileCounts[clientEmailLower] ??
              0;
            const docCount = Math.max(liveCount, localCachedCount, clientDocMatches.length);
            const openFollowUpsCount = getCrmForClient(client).followUps.filter((f) => !f.done).length;

            return (
              <div
                key={client.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between hover:border-slate-300 transition-all"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200">
                        <Building2 className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <h4 className="text-sm font-bold text-slate-900 leading-tight truncate">
                          {client.company}
                        </h4>
                        <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 bg-amber-50 px-1.5 py-0.2 rounded font-semibold border border-amber-200 mt-0.5">
                          Advisor ID: {client.advisorId || '7'}
                        </span>
                      </div>
                    </div>
                    <Badge tone="ok">Active</Badge>
                  </div>

                  <div className="mt-3 space-y-2 text-xs text-slate-600 border-t border-slate-100 pt-3">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Username:</span>
                      <span className="font-bold text-slate-900">{username}</span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Email:</span>
                      <span className="font-mono text-[11px] text-slate-700 truncate max-w-[160px]">
                        {client.email}
                      </span>
                    </div>

                    <div className="flex items-center justify-between bg-slate-50 p-2 rounded-xl border border-slate-200">
                      <span className="text-slate-500 font-semibold text-[11px]">Password:</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-slate-800">
                          {isPwRevealed ? pw : '••••••••'}
                        </span>
                        <button
                          type="button"
                          onClick={() => togglePasswordReveal(client.id)}
                          className="p-1 text-slate-400 hover:text-slate-700 rounded"
                          title={isPwRevealed ? 'Hide password' : 'Show password'}
                        >
                          {isPwRevealed ? (
                            <EyeOff className="size-3.5" />
                          ) : (
                            <Eye className="size-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex justify-between pt-1">
                      <span className="text-slate-400">Country / Currency:</span>
                      <span className="font-semibold text-slate-800">
                        {client.country} ({client.currency})
                      </span>
                    </div>

                    <div className="flex justify-between">
                      <span className="text-slate-400">Advisor Firm:</span>
                      <span className="font-semibold text-slate-800">
                        {client.advisorFirm || 'FinTax Consulting'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between bg-sky-50/70 p-2 rounded-xl border border-sky-100">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <FolderOpen className="size-3.5 text-[#0B7F99] shrink-0" />
                        <span className="text-slate-600 font-semibold text-[11px]">Drive Folder:</span>
                      </div>
                      <span
                        className="font-mono text-[11px] font-bold text-[#0B7F99] truncate max-w-[170px]"
                        title={`clientauth/${displayFolder}`}
                      >
                        clientauth/{displayFolder}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Stored Documents:</span>
                      <button
                        type="button"
                        onClick={() => handleViewClientDocuments(client, displayFolder)}
                        className="font-bold text-indigo-700 hover:text-indigo-900 flex items-center gap-1.5 cursor-pointer text-xs group transition-colors"
                      >
                        <span className="group-hover:underline">
                          {docCount} {docCount === 1 ? 'file' : 'files'}
                        </span>
                        <span className="text-[10px] bg-indigo-50 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded font-semibold group-hover:bg-indigo-100 flex items-center gap-1">
                          <FolderOpen className="size-3" />
                          View
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Actions: CRM & Timeline + Edit Client + Delete */}
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1 rounded-xl text-xs font-bold text-emerald-800 border-emerald-200 bg-emerald-50/50 hover:bg-emerald-100/70"
                    icon={<MessageSquare className="size-3 text-emerald-700" />}
                    onClick={() => setCrmClientId(client.id)}
                  >
                    CRM{openFollowUpsCount > 0 ? ` (${openFollowUpsCount})` : ''}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1 rounded-xl text-xs font-semibold text-slate-700 hover:text-indigo-600 hover:border-indigo-300"
                    icon={<Edit2 className="size-3 text-indigo-600" />}
                    onClick={() => openEditClientModal(anyClient)}
                  >
                    Edit
                  </Button>
                  <button
                    type="button"
                    onClick={() => handleDeleteClient(client.id)}
                    disabled={deletingClientId === client.id}
                    className="p-2 text-rose-500 hover:bg-rose-50 rounded-xl transition-colors disabled:opacity-50"
                    aria-label={`Permanently delete ${client.company || client.name}`}
                    title="Permanently delete client and related app data"
                  >
                    {deletingClientId === client.id
                      ? <Loader2 className="size-3.5 animate-spin" />
                      : <Trash2 className="size-3.5" />}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Modals (Create, Edit, View Stored Documents) */}
      <AnimatePresence>
        {isCreateModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-950/40 backdrop-blur-xs"
              onClick={() => setIsCreateModalOpen(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="relative w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl z-10 space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200">
                    <KeyRound className="size-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Create Client Login Account</h3>
                    <p className="text-xs text-slate-500">
                      Configure company, username, password and Advisor ID 7 access
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="size-4" />
                </button>
              </div>

              <form onSubmit={handleCreateClient} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Client Company Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newCompany}
                    onChange={(e) => setNewCompany(e.target.value)}
                    placeholder="e.g. Nordstern Logistik GmbH"
                    className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Username / Client Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={newClientName}
                      onChange={(e) => setNewClientName(e.target.value)}
                      placeholder="e.g. Hans Nordstern"
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Advisor ID</label>
                    <div className="relative">
                      <input
                        type="text"
                        value={newAdvisorId}
                        onChange={(e) => setNewAdvisorId(e.target.value)}
                        className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-900 focus:border-indigo-600 focus:outline-none"
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-amber-700 font-semibold bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                        FinTax ID: 7
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Login Email <span className="text-[10px] font-normal text-slate-400">(Optional)</span>
                    </label>
                    <input
                      type="email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="e.g. client@nordstern.de"
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-slate-700">
                        Password <span className="text-rose-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setNewPassword('FinTax#' + Math.floor(1000 + Math.random() * 9000) + '!')
                        }
                        className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800"
                      >
                        Generate
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-mono text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Country &amp; Currency
                    </label>
                    <select
                      value={`${newCountry}|${newCurrency}`}
                      onChange={(e) => {
                        const [c, cur] = e.target.value.split('|');
                        setNewCountry(c);
                        setNewCurrency(cur);
                      }}
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none cursor-pointer"
                    >
                      <option value="Germany|EUR">Germany (EUR)</option>
                      <option value="Austria|EUR">Austria (EUR)</option>
                      <option value="Switzerland|CHF">Switzerland (CHF)</option>
                      <option value="United Arab Emirates|AED">UAE (AED)</option>
                      <option value="United Kingdom|GBP">United Kingdom (GBP)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Assigned Staff Member
                    </label>
                    <select
                      value={newStaffAssigned}
                      onChange={(e) => setNewStaffAssigned(e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none cursor-pointer"
                    >
                      <option value="">Unassigned</option>
                      {staffList.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name} ({s.roleTitle})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700">
                      Drive Folder Name (under clientauth) <span className="text-rose-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setNewClientFolder(autoSuggestedFolder)}
                      className="text-[10px] font-bold text-[#0B7F99] hover:underline cursor-pointer"
                    >
                      Reset to default
                    </button>
                  </div>
                  <input
                    type="text"
                    value={newClientFolder || autoSuggestedFolder}
                    onChange={(e) => setNewClientFolder(e.target.value)}
                    placeholder={autoSuggestedFolder}
                    className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-emerald-700 flex items-center gap-1 font-medium">
                    <FolderOpen className="size-3 text-emerald-600 shrink-0" />
                    Creates folder on Drive:{' '}
                    <span className="font-mono font-bold">
                      My Drive &gt; Fintax &gt; clientauth &gt; {newClientFolder || autoSuggestedFolder}
                    </span>
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-xl text-xs"
                    onClick={() => setIsCreateModalOpen(false)}
                    disabled={creatingClientLoading}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    loading={creatingClientLoading}
                    disabled={creatingClientLoading}
                    className="rounded-xl text-xs bg-indigo-600 text-white hover:bg-indigo-700 font-bold"
                    icon={!creatingClientLoading && <UserCheck className="size-3.5" />}
                  >
                    {creatingClientLoading ? 'Creating Drive Folder…' : 'Create Client Login'}
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}

        {isEditModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-slate-100 max-h-[92vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200">
                    <Edit2 className="size-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Edit Client Login &amp; Settings</h3>
                    <p className="text-[11px] text-slate-500">
                      Update company, username, password and Google Drive directory
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X className="size-4" />
                </button>
              </div>

              <form onSubmit={handleUpdateClient} className="mt-4 space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Client Company Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={editCompany}
                    onChange={(e) => setEditCompany(e.target.value)}
                    className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Username / Client Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={editClientName}
                      onChange={(e) => setEditClientName(e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Advisor ID</label>
                    <input
                      type="text"
                      value={editAdvisorId}
                      onChange={(e) => setEditAdvisorId(e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Login Email</label>
                    <input
                      type="email"
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-slate-700">
                        Password <span className="text-rose-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setEditPassword('FinTax#' + Math.floor(1000 + Math.random() * 9000) + '!')
                        }
                        className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
                      >
                        Generate
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showEditPassword ? 'text' : 'password'}
                        required
                        value={editPassword}
                        onChange={(e) => setEditPassword(e.target.value)}
                        className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 pr-9 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowEditPassword(!showEditPassword)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        {showEditPassword ? (
                          <EyeOff className="size-3.5" />
                        ) : (
                          <Eye className="size-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Country &amp; Currency
                    </label>
                    <select
                      value={`${editCountry}|${editCurrency}`}
                      onChange={(e) => {
                        const [c, cur] = e.target.value.split('|');
                        setEditCountry(c);
                        setEditCurrency(cur);
                      }}
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none cursor-pointer"
                    >
                      <option value="Germany|EUR">Germany (EUR)</option>
                      <option value="Austria|EUR">Austria (EUR)</option>
                      <option value="Switzerland|CHF">Switzerland (CHF)</option>
                      <option value="United States|USD">United States (USD)</option>
                      <option value="United Kingdom|GBP">United Kingdom (GBP)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Assigned Staff Member
                    </label>
                    <select
                      value={editStaffAssigned}
                      onChange={(e) => setEditStaffAssigned(e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none cursor-pointer"
                    >
                      <option value="">Unassigned</option>
                      {staffList.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name} ({s.roleTitle})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Drive Folder Name (under clientauth) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={editClientFolder}
                    onChange={(e) => setEditClientFolder(e.target.value)}
                    className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-xl text-xs"
                    onClick={() => setIsEditModalOpen(false)}
                    disabled={updatingClientLoading}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    loading={updatingClientLoading}
                    disabled={updatingClientLoading}
                    className="rounded-xl text-xs bg-indigo-600 text-white hover:bg-indigo-700 font-bold"
                    icon={!updatingClientLoading && <Save className="size-3.5" />}
                  >
                    {updatingClientLoading ? 'Saving Changes…' : 'Save Changes'}
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}

        {viewingDocsClient && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl border border-slate-100 max-h-[85vh] flex flex-col space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200">
                    <FolderOpen className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold text-slate-900 truncate">
                        {viewingDocsClient.company}
                      </h3>
                      <span className="text-[10px] bg-sky-50 text-sky-700 border border-sky-200 px-2 py-0.5 rounded-full font-mono font-semibold">
                        clientauth/{viewingDocsClient.folder}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {viewingDocsClient.files.length} stored{' '}
                      {viewingDocsClient.files.length === 1 ? 'document' : 'documents'} in Google Drive &amp; Database vault
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingDocsClient(null)}
                  className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[160px] max-h-[50vh]">
                {loadingClientDocs ? (
                  <div className="flex flex-col items-center justify-center py-12 text-slate-400 gap-2">
                    <Loader2 className="size-6 animate-spin text-indigo-600" />
                    <p className="text-xs font-semibold">Loading documents from Google Drive &amp; Database…</p>
                  </div>
                ) : viewingDocsClient.files.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-slate-400 text-center px-4">
                    <FileText className="size-10 text-slate-300 mb-2 stroke-[1.5]" />
                    <p className="text-sm font-bold text-slate-700">No stored documents found</p>
                    <p className="text-xs text-slate-400 max-w-sm mt-1">
                      Documents uploaded by this client or synced to Google Drive folder{' '}
                      <code className="font-mono text-indigo-600">
                        clientauth/{viewingDocsClient.folder}
                      </code>{' '}
                      will appear here.
                    </p>
                  </div>
                ) : (
                  viewingDocsClient.files.map((file) => {
                    const sizeFormatted = file.size_bytes
                      ? file.size_bytes > 1024 * 1024
                        ? `${(file.size_bytes / (1024 * 1024)).toFixed(1)} MB`
                        : `${Math.round(file.size_bytes / 1024)} KB`
                      : 'PDF';
                    const dateFormatted = file.uploaded_at
                      ? new Date(file.uploaded_at).toLocaleDateString()
                      : 'Active';

                    return (
                      <div
                        key={file.id}
                        className="flex items-center justify-between p-3 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-white hover:border-indigo-200 transition-all gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-indigo-600 shadow-xs">
                            <FileText className="size-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-800 truncate" title={file.filename}>
                              {file.filename}
                            </p>
                            <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500">
                              <span className="font-semibold text-indigo-600 bg-indigo-50 px-1.5 py-0.2 rounded text-[10px]">
                                {file.category || 'Accounting'}
                              </span>
                              <span>•</span>
                              <span>{sizeFormatted}</span>
                              <span>•</span>
                              <span>{dateFormatted}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <a
                            href={driveFileContentUrl(file.id, false)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800 bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 rounded-lg flex items-center gap-1 transition-colors"
                          >
                            <Eye className="size-3" />
                            View
                          </a>
                          <a
                            href={driveFileContentUrl(file.id, true)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg flex items-center gap-1 transition-colors"
                            title="Download file"
                          >
                            <Download className="size-3" />
                          </a>
                          <button
                            type="button"
                            onClick={() => void handleAdminDeleteFile(file.id, file.filename)}
                            disabled={adminDeletingFileId === file.id}
                            className="px-2.5 py-1 text-xs font-semibold text-rose-700 hover:text-rose-900 bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-300 rounded-lg flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {adminDeletingFileId === file.id ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              <Trash2 className="size-3 text-rose-600" />
                            )}
                            Delete
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="border-t border-slate-100 pt-3 flex items-center justify-between text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                  <ShieldCheck className="size-3.5 text-emerald-600" />
                  Synced with Google Drive &amp; Database
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setViewingDocsClient(null)}
                  className="rounded-xl font-bold text-xs"
                >
                  Close
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}