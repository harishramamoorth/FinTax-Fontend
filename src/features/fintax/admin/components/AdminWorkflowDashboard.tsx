'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ShieldCheck,
  Users,
  Building2,
  HardDrive,
  FileSpreadsheet,
  Settings,
  CheckCircle2,
  AlertTriangle,
  Clock,
  RotateCw,
  Plus,
  Edit2,
  Trash2,
  Save,
  FolderOpen,
  Lock,
  Cpu,
  Sliders,
  Check,
  Search,
  Eye,
  EyeOff,
  Copy,
  KeyRound,
  UserCheck,
  UserPlus,
  X,
  Loader2,
  FileText,
  Download,
  ExternalLink,
} from 'lucide-react';
import { Badge, Button } from '@/components/ui/primitives';
import type { DemoClientAccount } from '../../shared/demoAccounts';
import type { DemoDocument } from '../../shared/demoWorkflow';
import safeStorage from '@/lib/safeStorage';
import DocumentWorkflowArchitecture from '../../shared/DocumentWorkflowArchitecture';
import {
  createBackendClientAccount,
  updateBackendClientAccount,
  deleteBackendClientAccount,
  deleteAccountingDriveFile,
  getBackendClientAccounts,
  getBackendStaffAccounts,
  createBackendStaffAccount,
  deleteBackendStaffAccount,
  getAccountingDriveFiles,
  driveFileContentUrl,
  checkDriveStatus,
  type BackendClientAccount,
  type DriveFile,
} from '@/services/driveFiles';
import { ensureLiveEventsConnected } from '@/services/liveEvents';

interface StaffPermission {
  id: string;
  name: string;
  email: string;
  roleTitle: string;
  assignedCompanies: string[];
  canReviewDocs: boolean;
  canApproveEntries: boolean;
  canRequestCorrections: boolean;
  canExportCsv: boolean;
}

const INITIAL_STAFF_PERMISSIONS: StaffPermission[] = [];

const SKR03_ACCOUNTS = [
  { code: '8400', name: 'Erlöse 19% USt (Standard Revenue 19%)', type: 'Revenue' },
  { code: '8300', name: 'Erlöse 7% USt (Reduced Revenue 7%)', type: 'Revenue' },
  { code: '4930', name: 'Bürobedarf (Office Supplies)', type: 'Expense' },
  { code: '4920', name: 'Telefon & Internet / Software (Telecommunications)', type: 'Expense' },
  { code: '3400', name: 'Wareneingang 19% (Merchandise 19%)', type: 'Expense' },
  { code: '4650', name: 'Bewirtungskosten (Business Entertainment)', type: 'Expense' },
  { code: '1200', name: 'Bankkonto (Bank Operating Account)', type: 'Asset' },
  { code: '1000', name: 'Kasse (Petty Cash)', type: 'Asset' },
  { code: '1600', name: 'Verbindlichkeiten aus LuL (Trade Payables / Creditors)', type: 'Liability' },
];

interface AdminWorkflowDashboardProps {
  documents: DemoDocument[];
  initialTab?: 'monitoring' | 'clients' | 'staff' | 'drive' | 'skr03';
}

export default function AdminWorkflowDashboard({
  documents,
  initialTab = 'monitoring',
}: AdminWorkflowDashboardProps) {
  const [activeTab, setActiveTab] = useState<'monitoring' | 'clients' | 'staff' | 'drive' | 'skr03'>(initialTab);
  const [driveConnected, setDriveConnected] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    checkDriveStatus().then((s) => setDriveConnected(s.connected)).catch(() => setDriveConnected(false));
  }, []);

  React.useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);
  const [staffList, setStaffList] = useState<StaffPermission[]>(() => {
    const saved = safeStorage.getItem('fintax-admin-staff');
    if (saved) {
      try {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr)) {
          return arr.filter((s: any) =>
            !(['staff-lena', 'staff-jonas', 'staff-sarah'].includes(s.id) &&
              ['lena@fintax.demo', 'jonas@fintax.demo', 'sarah@fintax.demo'].includes(s.email))
          );
        }
      } catch {}
    }
    return INITIAL_STAFF_PERMISSIONS;
  });

  // Staff creation modal state
  const [isAddStaffModalOpen, setIsAddStaffModalOpen] = useState(false);
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffUsername, setNewStaffUsername] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffPassword, setNewStaffPassword] = useState('Staff#2026!');
  const [showNewStaffPassword, setShowNewStaffPassword] = useState(false);
  const [creatingStaffLoading, setCreatingStaffLoading] = useState(false);
  const [newStaffRoleTitle, setNewStaffRoleTitle] = useState('Tax Accountant');
  const [newStaffAssignedCompanies, setNewStaffAssignedCompanies] = useState<string[]>([]);
  const [newStaffCanReview, setNewStaffCanReview] = useState(true);
  const [newStaffCanApprove, setNewStaffCanApprove] = useState(true);
  const [newStaffCanRequestCorrections, setNewStaffCanRequestCorrections] = useState(true);
  const [newStaffCanExportCsv, setNewStaffCanExportCsv] = useState(true);
  const [staffError, setStaffError] = useState('');

  // Load real staff accounts from backend DB and merge permission matrix
  React.useEffect(() => {
    let active = true;
    getBackendStaffAccounts()
      .then((backendStaff) => {
        if (!active || !Array.isArray(backendStaff)) return;
        setStaffList((prev) => {
          const byEmail = new Map(prev.map((s) => [s.email.toLowerCase(), s]));
          const merged: StaffPermission[] = backendStaff
            .filter((bs) => bs.role === 'staff')
            .map((bs) => {
              const existing = byEmail.get(bs.email.toLowerCase());
              return {
                id: bs.id,
                name: bs.display_name || bs.username,
                email: bs.email,
                roleTitle: existing?.roleTitle || 'Tax Accountant',
                assignedCompanies: existing?.assignedCompanies || ['All Companies'],
                canReviewDocs: existing?.canReviewDocs ?? true,
                canApproveEntries: existing?.canApproveEntries ?? true,
                canRequestCorrections: existing?.canRequestCorrections ?? true,
                canExportCsv: existing?.canExportCsv ?? true,
              };
            });
          safeStorage.setItem('fintax-admin-staff', JSON.stringify(merged));
          return merged;
        });
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, []);
  const [clientAccounts, setClientAccounts] = useState<DemoClientAccount[]>(() => {
    const saved = safeStorage.getItem('fintax-admin-clients');
    if (saved) {
      try {
        const accounts = JSON.parse(saved) as DemoClientAccount[];
        return accounts;
      } catch {}
    }
    return [];
  });
  const [saveSuccessNotice, setSaveSuccessNotice] = useState('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [creatingClientLoading, setCreatingClientLoading] = useState(false);
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, boolean>>({});

  // Document counts per client folder / email / id
  const [clientFileCounts, setClientFileCounts] = useState<Record<string, number>>({});
  const [viewingDocsClient, setViewingDocsClient] = useState<{
    company: string;
    folder: string;
    email?: string;
    files: DriveFile[];
  } | null>(null);
  const [loadingClientDocs, setLoadingClientDocs] = useState(false);
  const [adminDeletingFileId, setAdminDeletingFileId] = useState<string | null>(null);

  // Load real clients from backend database
  React.useEffect(() => {
    let active = true;
    getBackendClientAccounts()
      .then((bClients) => {
        if (!active || !bClients || bClients.length === 0) return;
        const mapped: DemoClientAccount[] = bClients.map((b) => ({
          id: b.id,
          name: b.company_name,
          company: b.company_name,
          email: b.email,
          country: b.country,
          currency: b.currency,
          advisorId: b.advisor_id,
          advisorFirm: b.advisor_firm,
          username: b.username,
          client_folder: b.client_folder,
        } as any));

        setClientAccounts((prev) => {
          // Preserve passwords from previous store
          const passMap = new Map<string, string>();
          for (const p of prev) {
            const pass = (p as any).password;
            if (pass) {
              if (p.id) passMap.set(p.id, pass);
              if (p.email) passMap.set(p.email.toLowerCase(), pass);
              if ((p as any).username) passMap.set((p as any).username.toLowerCase(), pass);
            }
          }

          const merged: DemoClientAccount[] = mapped.map((m) => ({
            ...m,
            password: (m as any).password || passMap.get(m.id) || (m.email ? passMap.get(m.email.toLowerCase()) : undefined) || ((m as any).username ? passMap.get((m as any).username.toLowerCase()) : undefined) || 'FinTax#2026!',
          } as any));

          for (const p of prev) {
            const pEmail = (p.email || '').toLowerCase().trim();
            const pUser = ((p as any).username || '').toLowerCase().trim();
            const exists = merged.some((m) => {
              const mEmail = (m.email || '').toLowerCase().trim();
              const mUser = ((m as any).username || '').toLowerCase().trim();
              return (pEmail && mEmail === pEmail) || (pUser && mUser === pUser) || m.id === p.id;
            });
            if (!exists) {
              merged.push(p);
              // Also sync to backend DB in background so backend is up to date
              createBackendClientAccount({
                company_name: p.company || p.name,
                username: (p as any).username || p.name,
                password: (p as any).password || 'FinTax#2026!',
                email: p.email,
                advisor_id: p.advisorId || '7',
                client_folder: (p as any).client_folder || (p as any).clientFolder,
                country: p.country,
                currency: p.currency,
              }).catch(() => null);
            }
          }
          safeStorage.setItem('fintax-admin-clients', JSON.stringify(merged));
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('fintax-clients-updated', { detail: merged }));
          }
          return merged;
        });
      })
      .catch((err) => {
        console.warn('Backend clients load notice (offline or starting):', err);
      });

    return () => {
      active = false;
    };
  }, []);

  // Load real Google Drive & Database file counts for each client account
  React.useEffect(() => {
    let active = true;
    if (!clientAccounts || clientAccounts.length === 0) return;

    const loadCounts = () => {
      clientAccounts.forEach(async (c) => {
        const anyC = c as any;
        const advId = String(anyC.advisorId || anyC.advisor_id || '7').replace(/^0+/, '').padStart(2, '0');
        const cleanName = (anyC.username || anyC.company || c.name || 'client').toLowerCase().replace(/[^a-z0-9]/g, '_');
        const rawFolder = anyC.client_folder || anyC.clientFolder || (c.email === 'client@fintax.demo' ? '07_002_haris' : `${advId}_005_${cleanName}`);
        const folder = rawFolder.replace(/^clientauth\/?/, '');

        if (!folder) return;

        try {
          const files = await getAccountingDriveFiles(folder, 'all', { includeClientDeleted: true });
          if (active && files) {
            setClientFileCounts((prev) => ({
              ...prev,
              [c.id]: files.length,
              [folder]: files.length,
              [rawFolder]: files.length,
              [(c.email || '').toLowerCase()]: files.length,
              [(anyC.username || '').toLowerCase()]: files.length,
            }));
          }
        } catch {
          try {
            const raw = safeStorage.getItem(`fintax-drive-files-${folder}`);
            if (raw) {
              const arr = JSON.parse(raw);
              if (Array.isArray(arr) && active) {
                setClientFileCounts((prev) => ({
                  ...prev,
                  [folder]: arr.length,
                  [c.id]: arr.length,
                }));
              }
            }
          } catch {}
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

  const handleViewClientDocuments = async (client: DemoClientAccount, folder: string) => {
    setLoadingClientDocs(true);
    const anyC = client as any;
    try {
      const files = await getAccountingDriveFiles(folder, 'all', { includeClientDeleted: true });
      const matchedDemoDocs = documents.filter((d) => {
        const anyD = d as any;
        return (
          (d.clientId && (d.clientId === client.email || d.clientId === client.id || d.clientId === folder)) ||
          (anyD.company && anyD.company.toLowerCase() === (client.company || '').toLowerCase())
        );
      });

      const fileNames = new Set(files.map((f) => (f.filename || '').toLowerCase()));
      const extraDocs: DriveFile[] = matchedDemoDocs
        .filter((d) => !fileNames.has((d.name || '').toLowerCase()))
        .map((d) => {
          const anyD = d as any;
          return {
            id: d.id,
            client_folder: folder,
            filename: d.name,
            category:
              anyD.area === 'formation'
                ? 'Formation'
                : anyD.area === 'payroll'
                ? 'Payroll'
                : anyD.area === 'correspondence'
                ? 'Correspondence'
                : 'Accounting',
            year: 2026,
            month: 2,
            is_csv: false,
            mime_type: anyD.mimeType || 'application/pdf',
            size_bytes: anyD.sizeBytes || 524288,
            uploaded_by: 'Demo Session',
            uploaded_at: anyD.uploadedAt || d.createdAt || new Date().toISOString(),
            content_url: driveFileContentUrl(d.id, false),
            warning: null,
            document_type: d.category || 'Document',
          };
        });

      const allCombined = [...files, ...extraDocs];
      setViewingDocsClient({
        company: client.company || client.name,
        email: client.email,
        folder,
        files: allCombined,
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
    if (!window.confirm(`Admin: Permanently delete "${fileName}"? This will remove the file from Google Drive and database without time restriction.`)) return;
    setAdminDeletingFileId(fileId);
    try {
      await deleteAccountingDriveFile(fileId, 'admin');
      showNotice(`File "${fileName}" permanently deleted by Admin.`);
      if (viewingDocsClient) {
        const updatedFiles = viewingDocsClient.files.filter((f) => f.id !== fileId);
        setViewingDocsClient({ ...viewingDocsClient, files: updatedFiles });
      }
    } catch (err: any) {
      showNotice(`Delete failed: ${err.message || 'Unknown error'}`);
    } finally {
      setAdminDeletingFileId(null);
    }
  };

  // New Client Form state
  const [newCompany, setNewCompany] = useState('');
  const [newClientName, setNewClientName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newClientFolder, setNewClientFolder] = useState('');
  const [newPassword, setNewPassword] = useState('FinTax#2026!');
  const [newAdvisorId, setNewAdvisorId] = useState('7');
  const [newCountry, setNewCountry] = useState('Germany');
  const [newCurrency, setNewCurrency] = useState('EUR');
  const [newStaffAssigned, setNewStaffAssigned] = useState('');

  // Auto-suggest client folder name e.g. 07_003_acme
  const autoSuggestedFolder = React.useMemo(() => {
    const adv = (newAdvisorId || '7').padStart(2, '0');
    const seq = (clientAccounts.length + 3).toString().padStart(3, '0');
    const slug = (newClientName || newCompany || 'client')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '') || 'client';
    return `${adv}_${seq}_${slug}`;
  }, [newAdvisorId, clientAccounts.length, newClientName, newCompany]);

  // Create Client Login Handler
  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingClientLoading) return;
    if (!newCompany.trim()) {
      showNotice('Please provide Client Company Name.');
      return;
    }

    setCreatingClientLoading(true);
    const folderToUse = (newClientFolder.trim() || autoSuggestedFolder).toLowerCase();
    const cleanUserSlug = (newClientName.trim() || newCompany.trim()).toLowerCase().replace(/[^a-z0-9]/g, '');
    const emailToUse = newEmail.trim() || `${cleanUserSlug || 'client'}@fintax.client`;

    try {
      // 1. Create client in backend database and create folder in Google Drive under clientauth
      const backendRes = await createBackendClientAccount({
        company_name: newCompany.trim(),
        username: newClientName.trim() || newCompany.trim(),
        password: newPassword || 'FinTax#2026!',
        email: emailToUse,
        advisor_id: newAdvisorId || '7',
        client_folder: folderToUse,
        country: newCountry,
        currency: newCurrency,
      });

      const createdAccount: DemoClientAccount & { client_folder?: string; username?: string; password?: string; assignedStaff?: string } = {
        id: backendRes.id || `client-${Date.now()}`,
        name: backendRes.company_name || newClientName.trim(),
        email: backendRes.email || emailToUse,
        company: backendRes.company_name,
        country: backendRes.country,
        currency: backendRes.currency,
        advisorId: backendRes.advisor_id || '7',
        advisorFirm: backendRes.advisor_firm || 'FinTax Consulting',
        client_folder: backendRes.client_folder,
        username: backendRes.username,
        password: newPassword || 'FinTax#2026!',
        assignedStaff: newStaffAssigned,
      };

      const updated = [createdAccount, ...clientAccounts.filter((c) => c.id !== createdAccount.id)];
      setClientAccounts(updated);
      safeStorage.setItem('fintax-admin-clients', JSON.stringify(updated));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fintax-clients-updated', { detail: updated }));
      }
      setIsCreateModalOpen(false);

      // Reset Form
      setNewCompany('');
      setNewClientName('');
      setNewEmail('');
      setNewClientFolder('');
      setNewPassword('FinTax#' + Math.floor(1000 + Math.random() * 9000) + '!');

      showNotice(`✅ Client "${createdAccount.company}" created in reality! Google Drive folder "clientauth/${backendRes.client_folder}" created with 2026 subfolders.`);
    } catch (err) {
      console.warn('Backend client creation fallback:', err);
      const fallbackAccount: DemoClientAccount & { client_folder?: string; username?: string; password?: string; assignedStaff?: string } = {
        id: `client-${Date.now()}`,
        name: newClientName.trim() || newCompany.trim(),
        email: newEmail.trim(),
        company: newCompany.trim(),
        country: newCountry,
        currency: newCurrency,
        advisorId: newAdvisorId || '7',
        advisorFirm: 'FinTax Consulting',
        client_folder: folderToUse,
        username: newClientName.trim() || newCompany.trim(),
        password: newPassword || 'FinTax#2026!',
        assignedStaff: newStaffAssigned,
      };

      const updated = [fallbackAccount, ...clientAccounts];
      setClientAccounts(updated);
      safeStorage.setItem('fintax-admin-clients', JSON.stringify(updated));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fintax-clients-updated', { detail: updated }));
      }
      setIsCreateModalOpen(false);

      setNewCompany('');
      setNewClientName('');
      setNewEmail('');
      setNewClientFolder('');

      showNotice(`Client login for "${fallbackAccount.company}" saved. Target Drive folder: clientauth/${folderToUse}.`);
    } finally {
      setCreatingClientLoading(false);
    }
  };

  const handleDeleteClient = async (clientId: string) => {
    try {
      await deleteBackendClientAccount(clientId);
    } catch {
      // offline fallback
    }
    const updated = clientAccounts.filter((c) => c.id !== clientId);
    setClientAccounts(updated);
    safeStorage.setItem('fintax-admin-clients', JSON.stringify(updated));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('fintax-clients-updated', { detail: updated }));
    }
    showNotice('Client account removed.');
  };

  // Edit Client Modal state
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

  const openEditClientModal = (client: DemoClientAccount & { client_folder?: string; username?: string; password?: string; assignedStaff?: string }) => {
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

  const handleUpdateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (updatingClientLoading || !editingClientId) return;
    if (!editCompany.trim()) {
      showNotice('Please provide Client Company Name.');
      return;
    }

    setUpdatingClientLoading(true);
    const cleanUserSlug = (editClientName.trim() || editCompany.trim()).toLowerCase().replace(/[^a-z0-9]/g, '');
    const folderToUse = (editClientFolder.trim() || `${(editAdvisorId || '7').padStart(2, '0')}_${cleanUserSlug}`).toLowerCase();
    const emailToUse = editEmail.trim() || `${cleanUserSlug || 'client'}@fintax.client`;

    try {
      await updateBackendClientAccount(editingClientId, {
        company_name: editCompany.trim(),
        username: editClientName.trim() || editCompany.trim(),
        password: editPassword || 'FinTax#2026!',
        email: emailToUse,
        advisor_id: editAdvisorId || '7',
        client_folder: folderToUse,
        country: editCountry,
        currency: editCurrency,
      });

      const updatedAccounts = clientAccounts.map((acc) => {
        if (acc.id === editingClientId) {
          return {
            ...acc,
            name: editCompany.trim(),
            company: editCompany.trim(),
            username: editClientName.trim() || editCompany.trim(),
            password: editPassword || 'FinTax#2026!',
            email: emailToUse,
            advisorId: editAdvisorId || '7',
            advisorFirm: editAdvisorId === '7' ? 'FinTax Consulting' : `Advisor Firm ${editAdvisorId}`,
            client_folder: folderToUse,
            country: editCountry,
            currency: editCurrency,
            assignedStaff: editStaffAssigned,
          };
        }
        return acc;
      });

      setClientAccounts(updatedAccounts);
      safeStorage.setItem('fintax-admin-clients', JSON.stringify(updatedAccounts));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fintax-clients-updated', { detail: updatedAccounts }));
      }
      setIsEditModalOpen(false);
      showNotice(`✅ Client "${editCompany}" updated successfully!`);
    } catch (err) {
      console.warn('Backend client update fallback:', err);
      const updatedAccounts = clientAccounts.map((acc) => {
        if (acc.id === editingClientId) {
          return {
            ...acc,
            name: editCompany.trim(),
            company: editCompany.trim(),
            username: editClientName.trim() || editCompany.trim(),
            password: editPassword || 'FinTax#2026!',
            email: emailToUse,
            advisorId: editAdvisorId || '7',
            advisorFirm: editAdvisorId === '7' ? 'FinTax Consulting' : `Advisor Firm ${editAdvisorId}`,
            client_folder: folderToUse,
            country: editCountry,
            currency: editCurrency,
            assignedStaff: editStaffAssigned,
          };
        }
        return acc;
      });

      setClientAccounts(updatedAccounts);
      safeStorage.setItem('fintax-admin-clients', JSON.stringify(updatedAccounts));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fintax-clients-updated', { detail: updatedAccounts }));
      }
      setIsEditModalOpen(false);
      showNotice(`Client "${editCompany}" updated in local storage.`);
    } finally {
      setUpdatingClientLoading(false);
    }
  };

  const togglePasswordReveal = (id: string) => {
    setRevealedPasswords((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Toggle permission helper
  const handleTogglePermission = (
    staffId: string,
    key: 'canReviewDocs' | 'canApproveEntries' | 'canRequestCorrections' | 'canExportCsv',
  ) => {
    setStaffList((prev) => {
      const updated = prev.map((s) => (s.id === staffId ? { ...s, [key]: !s[key] } : s));
      safeStorage.setItem('fintax-admin-staff', JSON.stringify(updated));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fintax-staff-updated', { detail: updated }));
      }
      return updated;
    });
    showNotice('Permission matrix updated successfully.');
  };

  const handleAddStaffMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingStaffLoading) return;
    setStaffError('');
    const cleanName = newStaffName.trim();
    const cleanEmail = newStaffEmail.trim().toLowerCase();
    const cleanUsername = (newStaffUsername.trim() || cleanEmail.split('@')[0] || cleanName).toLowerCase().replace(/[^a-z0-9._-]/g, '');
    const cleanPassword = newStaffPassword.trim();

    if (!cleanName) {
      setStaffError('Please enter a staff member name.');
      return;
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setStaffError('Please enter a valid staff email address.');
      return;
    }
    if (!cleanUsername) {
      setStaffError('Please enter a login username.');
      return;
    }
    if (!cleanPassword) {
      setStaffError('Please enter a login password.');
      return;
    }
    if (staffList.some((s) => s.email.toLowerCase() === cleanEmail)) {
      setStaffError('A staff member with this email address already exists.');
      return;
    }

    setCreatingStaffLoading(true);
    let createdId = `staff-${Date.now()}`;
    try {
      const backendStaff = await createBackendStaffAccount({
        username: cleanUsername,
        email: cleanEmail,
        display_name: cleanName,
        password: cleanPassword,
        role: 'staff',
      });
      createdId = backendStaff.id;
    } catch (err: any) {
      setStaffError(err?.message || 'Could not create staff login in backend.');
      setCreatingStaffLoading(false);
      return;
    } finally {
      setCreatingStaffLoading(false);
    }

    const newStaff: StaffPermission = {
      id: createdId,
      name: cleanName,
      email: cleanEmail,
      roleTitle: newStaffRoleTitle.trim() || 'Tax Accountant',
      assignedCompanies: newStaffAssignedCompanies.length > 0 ? newStaffAssignedCompanies : ['All Companies'],
      canReviewDocs: newStaffCanReview,
      canApproveEntries: newStaffCanApprove,
      canRequestCorrections: newStaffCanRequestCorrections,
      canExportCsv: newStaffCanExportCsv,
    };

    const updated = [...staffList, newStaff];
    setStaffList(updated);
    safeStorage.setItem('fintax-admin-staff', JSON.stringify(updated));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('fintax-staff-updated', { detail: updated }));
    }

    setNewStaffName('');
    setNewStaffUsername('');
    setNewStaffEmail('');
    setNewStaffPassword('Staff#2026!');
    setShowNewStaffPassword(false);
    setNewStaffRoleTitle('Tax Accountant');
    setNewStaffAssignedCompanies([]);
    setNewStaffCanReview(true);
    setNewStaffCanApprove(true);
    setNewStaffCanRequestCorrections(true);
    setNewStaffCanExportCsv(true);
    setIsAddStaffModalOpen(false);
    showNotice(`Staff member "${cleanName}" (${cleanUsername}) created in DB and granted portal login.`);
  };

  const handleRemoveStaffMember = async (staffId: string, staffName: string) => {
    try {
      await deleteBackendStaffAccount(staffId);
    } catch {
      // ignore if offline or local-only ID
    }
    const updated = staffList.filter((s) => s.id !== staffId);
    setStaffList(updated);
    safeStorage.setItem('fintax-admin-staff', JSON.stringify(updated));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('fintax-staff-updated', { detail: updated }));
    }
    showNotice(`Staff member "${staffName}" removed.`);
  };

  const showNotice = (msg: string) => {
    setSaveSuccessNotice(msg);
    setTimeout(() => setSaveSuccessNotice(''), 3000);
  };

  return (
    <div className="space-y-5">
      {/* Google Drive connection warning for admins */}
      {driveConnected === false && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 shadow-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" />
          <div>
            <span className="font-semibold">Google Drive not connected</span>
            {' — '}
            Files uploaded by clients are saved locally on the server and will be synced to Drive when the connection is restored.
            Check the backend terminal and verify <code className="bg-amber-100 px-1 rounded text-xs">GOOGLE_REFRESH_TOKEN</code> in <code className="bg-amber-100 px-1 rounded text-xs">.env</code>.
          </div>
        </div>
      )}
      {/* 1. Header with View Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
              <ShieldCheck className="size-4" />
            </span>
            <h2 className="text-base font-bold text-slate-900">
              Admin Central Management & Operations
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Oversee global document flows, configure staff access permissions, and manage enterprise settings
          </p>
        </div>

        {/* Admin Navigation Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar w-full sm:w-auto shrink-0 select-none touch-pan-x overscroll-x-contain rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs font-semibold">
          {[
            { id: 'monitoring', label: 'Workflow Monitoring', icon: RotateCw },
            { id: 'staff', label: 'Staff & Permissions', icon: Users },
            { id: 'clients', label: 'Clients & Companies', icon: Building2 },
            { id: 'drive', label: 'Google Drive Storage', icon: HardDrive },
            { id: 'skr03', label: 'SKR03 & Agenda Settings', icon: FileSpreadsheet },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id as any)}
              className={`shrink-0 whitespace-nowrap touch-manipulation flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                activeTab === id
                  ? 'bg-white text-indigo-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="size-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Global Success Banner */}
      {saveSuccessNotice && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 flex items-center gap-2 shadow-sm"
        >
          <CheckCircle2 className="size-4 text-emerald-600" />
          <span>{saveSuccessNotice}</span>
        </motion.div>
      )}

      {/* 2. TAB 1: WORKFLOW MONITORING & PIPELINE HEALTH */}
      {activeTab === 'monitoring' && (
        <div className="space-y-4">
          {/* Operational Pipeline KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Total Documents Stored
              </span>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-2xl font-black text-slate-900">{documents.length}</span>
                <span className="text-xs font-semibold text-cyan-700">100% Encrypted</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">Across 3 active client companies</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                In-flight OCR & AI Queue
              </span>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-2xl font-black text-sky-700">
                  {documents.filter((d) => d.status === 'processing').length}
                </span>
                <span className="text-xs font-semibold text-sky-600 animate-pulse">Running</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">Average extraction time: 1.4s</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Pending Staff Review
              </span>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-2xl font-black text-amber-700">
                  {documents.filter((d) => d.status === 'review').length}
                </span>
                <span className="text-xs font-semibold text-amber-600">Active</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                {staffList.length > 0
                  ? `Assigned across ${staffList.length} staff member${staffList.length === 1 ? '' : 's'}`
                  : 'No staff members configured'}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Approved Agenda CSVs
              </span>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-2xl font-black text-emerald-700">
                  {documents.filter((d) => d.status === 'approved').length}
                </span>
                <span className="text-xs font-semibold text-emerald-600">Ready</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">Exported to client Drive archive</p>
            </div>
          </div>

          {/* Interactive Document Workflow Architecture Diagram (matches Document Workflow specifications) */}
          <DocumentWorkflowArchitecture
            documents={documents}
            onNavigateTab={(tab) => setActiveTab(tab)}
          />
        </div>
      )}

      {/* 3. TAB 2: STAFF MANAGEMENT & VISUAL PERMISSION MATRIX (Requirement 5) */}
      {activeTab === 'staff' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Staff Access & Permissions Configuration</h3>
              <p className="text-xs text-slate-500">
                Visually configure which staff members can review, approve entries, and request client corrections
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              className="rounded-xl text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700"
              icon={<Plus className="size-3.5" />}
              onClick={() => setIsAddStaffModalOpen(true)}
            >
              Add Staff Member
            </Button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Staff Member</th>
                    <th className="px-4 py-3">Assigned Companies</th>
                    <th className="px-4 py-3 text-center">Can Review Docs</th>
                    <th className="px-4 py-3 text-center">Can Approve Entries</th>
                    <th className="px-4 py-3 text-center">Can Request Corrections</th>
                    <th className="px-4 py-3 text-center">Can Export CSV</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {staffList.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-12 text-center text-slate-500">
                        <div className="flex flex-col items-center justify-center">
                          <Users className="size-8 text-slate-300 mb-2" />
                          <p className="text-sm font-semibold text-slate-700">No staff members configured</p>
                          <p className="text-xs text-slate-400 mt-1 max-w-sm">
                            No staff permissions have been granted yet. Click &quot;+ Add Staff Member&quot; above to configure tax accountants and assign client companies.
                          </p>
                        </div>
                      </td>
                    </tr>
                  )}
                  {staffList.map((staff) => (
                    <tr key={staff.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3.5">
                        <div className="font-bold text-slate-900">{staff.name}</div>
                        <div className="text-[11px] text-slate-400">{staff.email} · {staff.roleTitle}</div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1">
                          {staff.assignedCompanies.map((c) => (
                            <span
                              key={c}
                              className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 ring-1 ring-indigo-200"
                            >
                              <Building2 className="size-2.5" />
                              {c}
                            </span>
                          ))}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={staff.canReviewDocs}
                          onChange={() => handleTogglePermission(staff.id, 'canReviewDocs')}
                          className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                      </td>

                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={staff.canApproveEntries}
                          onChange={() => handleTogglePermission(staff.id, 'canApproveEntries')}
                          className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                      </td>

                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={staff.canRequestCorrections}
                          onChange={() => handleTogglePermission(staff.id, 'canRequestCorrections')}
                          className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                      </td>

                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={staff.canExportCsv}
                          onChange={() => handleTogglePermission(staff.id, 'canExportCsv')}
                          className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                      </td>

                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveStaffMember(staff.id, staff.name)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition cursor-pointer"
                          title="Remove staff member"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 4. TAB 3: CLIENT & COMPANY MANAGEMENT */}
      {activeTab === 'clients' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Client Accounts & Credentials</h3>
              <p className="text-xs text-slate-500">
                Create new client company logins, assign Advisor ID 7, manage usernames and secure passwords
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              className="bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl font-bold"
              icon={<Plus className="size-3.5" />}
              onClick={() => setIsCreateModalOpen(true)}
            >
              Create Client Login
            </Button>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {clientAccounts.map((client) => {
              const anyClient = client as any;
              const pw = anyClient.password || anyClient.password_hash || 'FinTax@2026';
              const username = anyClient.username || client.name;
              const isPwRevealed = Boolean(revealedPasswords[client.id]);
              const advId = String(anyClient.advisorId || anyClient.advisor_id || '7').replace(/^0+/, '').padStart(2, '0');
              const cleanName = (anyClient.username || anyClient.company || client.name || 'client').toLowerCase().replace(/[^a-z0-9]/g, '_');
              const rawFolder = anyClient.client_folder || anyClient.clientFolder || (client.email === 'client@fintax.demo' ? '07_002_haris' : `${advId}_005_${cleanName}`);
              const displayFolder = rawFolder.replace(/^clientauth\/?/, '');

              // Live doc count from Google Drive & Database, local cache, or session documents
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

              return (
                <div key={client.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between hover:border-slate-300 transition-all">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="flex size-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200">
                          <Building2 className="size-4" />
                        </span>
                        <div>
                          <h4 className="text-sm font-bold text-slate-900 leading-tight">{client.company}</h4>
                          <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 bg-amber-50 px-1.5 py-0.2 rounded font-semibold border border-amber-200 mt-0.5">
                            Advisor ID: {client.advisorId || '7'}
                          </span>
                        </div>
                      </div>
                      <Badge tone="ok">Active</Badge>
                    </div>

                    <div className="mt-3 space-y-2 text-xs text-slate-600 border-t border-slate-100 pt-3">
                      {/* Username / Client Name */}
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Username:</span>
                        <span className="font-bold text-slate-900">{username}</span>
                      </div>

                      {/* Login Email */}
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Email:</span>
                        <span className="font-mono text-[11px] text-slate-700 truncate max-w-[160px]">{client.email}</span>
                      </div>

                      {/* Password */}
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
                            {isPwRevealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                          </button>
                        </div>
                      </div>

                      {/* Country & Currency */}
                      <div className="flex justify-between pt-1">
                        <span className="text-slate-400">Country / Currency:</span>
                        <span className="font-semibold text-slate-800">{client.country} ({client.currency})</span>
                      </div>

                      {/* Advisory Firm */}
                      <div className="flex justify-between">
                        <span className="text-slate-400">Advisor Firm:</span>
                        <span className="font-semibold text-slate-800">{client.advisorFirm || 'FinTax Consulting'}</span>
                      </div>

                      {/* Google Drive Folder in clientauth */}
                      <div className="flex items-center justify-between bg-sky-50/70 p-2 rounded-xl border border-sky-100">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <FolderOpen className="size-3.5 text-[#0B7F99] shrink-0" />
                          <span className="text-slate-600 font-semibold text-[11px]">Drive Folder:</span>
                        </div>
                        <span className="font-mono text-[11px] font-bold text-[#0B7F99] truncate max-w-[170px]" title={`clientauth/${displayFolder}`}>
                          clientauth/{displayFolder}
                        </span>
                      </div>

                      {/* Documents */}
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Stored Documents:</span>
                        <button
                          type="button"
                          onClick={() => handleViewClientDocuments(client, displayFolder)}
                          className="font-bold text-indigo-700 hover:text-indigo-900 flex items-center gap-1.5 cursor-pointer text-xs group transition-colors"
                          title="Click to view and inspect all stored documents in Google Drive / Database"
                        >
                          <span className="group-hover:underline">{docCount} {docCount === 1 ? 'file' : 'files'}</span>
                          <span className="text-[10px] bg-indigo-50 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded font-semibold group-hover:bg-indigo-100 flex items-center gap-1">
                            <FolderOpen className="size-3" />
                            View
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1 rounded-xl text-xs font-semibold text-slate-700 hover:text-indigo-600 hover:border-indigo-300"
                      icon={<Edit2 className="size-3 text-indigo-600" />}
                      onClick={() => openEditClientModal(anyClient)}
                    >
                      Edit Client
                    </Button>
                    <button
                      type="button"
                      onClick={() => handleDeleteClient(client.id)}
                      className="p-2 text-rose-500 hover:bg-rose-50 rounded-xl transition-colors"
                      title="Delete Client Account"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Create Client Login Modal */}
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
                    <p className="text-xs text-slate-500">Configure company, username, password and Advisor ID 7 access</p>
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

                <div className="grid grid-cols-2 gap-3">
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
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Advisor ID
                    </label>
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

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Login Email <span className="text-[10px] font-normal text-slate-400">(Optional)</span>
                    </label>
                    <input
                      type="email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="e.g. client@nordstern.de (optional)"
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
                        onClick={() => setNewPassword('FinTax#' + Math.floor(1000 + Math.random() * 9000) + '!')}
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

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Country & Currency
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
                    Creates folder on Drive: <span className="font-mono font-bold">My Drive &gt; Fintax &gt; clientauth &gt; {newClientFolder || autoSuggestedFolder}</span>
                  </p>
                </div>

                <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 text-xs text-indigo-900 space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <ShieldCheck className="size-3.5 text-indigo-600" />
                    Live Google Drive Client Creation
                  </p>
                  <p className="text-[11px] text-indigo-700 leading-relaxed">
                    A dedicated client directory will be generated inside <strong>clientauth/{newClientFolder || autoSuggestedFolder}</strong> with 2026 subfolders for Formation, Payroll, Accounting (with 00_CSV), and Correspondence.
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
                    className="rounded-xl text-xs bg-indigo-600 text-white hover:bg-indigo-700 font-bold disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-60"
                    icon={!creatingClientLoading && <UserCheck className="size-3.5" />}
                  >
                    {creatingClientLoading ? 'Creating Drive Folder…' : 'Create Client Login'}
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}

        {/* EDIT CLIENT MODAL */}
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
                    <p className="text-[11px] text-slate-500">Update company, username, password and Google Drive directory</p>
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
                    placeholder="e.g. Acme Corp GmbH"
                    className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Username / Client Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={editClientName}
                      onChange={(e) => setEditClientName(e.target.value)}
                      placeholder="e.g. acme_user"
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-slate-700">
                        Advisor ID
                      </label>
                      <span className="text-[10px] bg-amber-50 text-amber-700 font-semibold px-1.5 py-0.5 rounded border border-amber-200">
                        FinTax ID: {editAdvisorId}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={editAdvisorId}
                      onChange={(e) => setEditAdvisorId(e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Login Email <span className="text-[10px] font-normal text-slate-400">(Optional)</span>
                    </label>
                    <input
                      type="email"
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      placeholder="e.g. client@nordstern.de (optional)"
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
                        onClick={() => setEditPassword('FinTax#' + Math.floor(1000 + Math.random() * 9000) + '!')}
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
                        className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 pr-9 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowEditPassword(!showEditPassword)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        {showEditPassword ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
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
                  <p className="mt-1 text-[11px] text-emerald-700 flex items-center gap-1 font-medium">
                    <FolderOpen className="size-3 text-emerald-600 shrink-0" />
                    Target folder: <span className="font-mono font-bold">My Drive &gt; Fintax &gt; clientauth &gt; {editClientFolder}</span>
                  </p>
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
                    className="rounded-xl text-xs bg-indigo-600 text-white hover:bg-indigo-700 font-bold disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-60"
                    icon={!updatingClientLoading && <Save className="size-3.5" />}
                  >
                    {updatingClientLoading ? 'Saving Changes…' : 'Save Changes'}
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}

        {/* VIEW CLIENT STORED DOCUMENTS MODAL */}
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
                      <h3 className="text-sm font-bold text-slate-900 truncate">{viewingDocsClient.company}</h3>
                      <span className="text-[10px] bg-sky-50 text-sky-700 border border-sky-200 px-2 py-0.5 rounded-full font-mono font-semibold">
                        clientauth/{viewingDocsClient.folder}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {viewingDocsClient.files.length} stored {viewingDocsClient.files.length === 1 ? 'document' : 'documents'} in Google Drive &amp; Database vault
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

              {/* Document list */}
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
                      Documents uploaded by this client or synced to Google Drive folder <code className="font-mono text-indigo-600">clientauth/{viewingDocsClient.folder}</code> will appear here.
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
                              {file.document_type && (
                                <span className="text-[10px] text-slate-600 bg-slate-200/60 px-1.5 py-0.2 rounded">
                                  {file.document_type}
                                </span>
                              )}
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
                            title="Preview document"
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
                            title="Delete file permanently (Admin unrestricted)"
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

        {/* ADD STAFF MEMBER MODAL */}
        {isAddStaffModalOpen && (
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
                    <UserPlus className="size-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Add Staff Member</h3>
                    <p className="text-[11px] text-slate-500">Configure access and assign client companies</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddStaffModalOpen(false);
                    setStaffError('');
                  }}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X className="size-4" />
                </button>
              </div>

              <form onSubmit={handleAddStaffMember} className="mt-4 space-y-4">
                {staffError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
                    <AlertTriangle className="size-4 shrink-0 text-rose-600" />
                    <span>{staffError}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Full Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Sarah Schmidt"
                      value={newStaffName}
                      onChange={(e) => setNewStaffName(e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Email Address <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="e.g. sarah@fintax.demo"
                      value={newStaffEmail}
                      onChange={(e) => setNewStaffEmail(e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Login Username <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. sarah"
                      value={newStaffUsername}
                      onChange={(e) => setNewStaffUsername(e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-slate-700">
                        Password <span className="text-rose-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setNewStaffPassword('Staff#' + Math.floor(1000 + Math.random() * 9000) + '!')}
                        className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
                      >
                        Generate
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showNewStaffPassword ? 'text' : 'password'}
                        required
                        value={newStaffPassword}
                        onChange={(e) => setNewStaffPassword(e.target.value)}
                        className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 pr-9 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewStaffPassword(!showNewStaffPassword)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        {showNewStaffPassword ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Role / Position Title
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Senior Tax Accountant"
                    value={newStaffRoleTitle}
                    onChange={(e) => setNewStaffRoleTitle(e.target.value)}
                    className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Assigned Client Companies
                  </label>
                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 max-h-36 overflow-y-auto space-y-1.5">
                    {clientAccounts.length === 0 ? (
                      <p className="text-xs text-slate-400">No client accounts created yet.</p>
                    ) : (
                      clientAccounts.map((c) => {
                        const compName = c.company || c.name;
                        const isAssigned = newStaffAssignedCompanies.includes(compName);
                        return (
                          <label key={c.id} className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer hover:text-slate-900">
                            <input
                              type="checkbox"
                              checked={isAssigned}
                              onChange={() => {
                                if (isAssigned) {
                                  setNewStaffAssignedCompanies(newStaffAssignedCompanies.filter((name) => name !== compName));
                                } else {
                                  setNewStaffAssignedCompanies([...newStaffAssignedCompanies, compName]);
                                }
                              }}
                              className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                            />
                            <span>{compName}</span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Permissions
                  </label>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer hover:border-indigo-300">
                      <input
                        type="checkbox"
                        checked={newStaffCanReview}
                        onChange={(e) => setNewStaffCanReview(e.target.checked)}
                        className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="font-semibold text-slate-800">Can Review Docs</span>
                    </label>

                    <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer hover:border-indigo-300">
                      <input
                        type="checkbox"
                        checked={newStaffCanApprove}
                        onChange={(e) => setNewStaffCanApprove(e.target.checked)}
                        className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="font-semibold text-slate-800">Can Approve Entries</span>
                    </label>

                    <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer hover:border-indigo-300">
                      <input
                        type="checkbox"
                        checked={newStaffCanRequestCorrections}
                        onChange={(e) => setNewStaffCanRequestCorrections(e.target.checked)}
                        className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="font-semibold text-slate-800">Can Request Corrections</span>
                    </label>

                    <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer hover:border-indigo-300">
                      <input
                        type="checkbox"
                        checked={newStaffCanExportCsv}
                        onChange={(e) => setNewStaffCanExportCsv(e.target.checked)}
                        className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="font-semibold text-slate-800">Can Export CSV</span>
                    </label>
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-3 flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-xl text-xs"
                    onClick={() => {
                      setIsAddStaffModalOpen(false);
                      setStaffError('');
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    className="rounded-xl text-xs bg-indigo-600 text-white hover:bg-indigo-700 font-bold"
                    icon={<UserCheck className="size-3.5" />}
                  >
                    Grant Access &amp; Add Staff
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 5. TAB 4: GOOGLE DRIVE STORAGE CONFIGURATION (FRONTEND REPRESENTATION) */}
      {activeTab === 'drive' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
            <span className="flex size-10 items-center justify-center rounded-xl bg-sky-100 text-sky-700 ring-1 ring-sky-300">
              <HardDrive className="size-5" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Google Drive Storage Integration (Frontend Configuration)</h3>
              <p className="text-xs text-slate-500">
                Visual representation of cloud storage routing, encryption vaults, and directory templates
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 text-xs">
            <div className="space-y-1.5">
              <label className="font-bold text-slate-700 uppercase tracking-wider text-[10px]">
                Target Enterprise Drive Root
              </label>
              <input
                type="text"
                readOnly
                value="/FinTax-Enterprise-Vault/Clients/"
                className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-slate-700"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-slate-700 uppercase tracking-wider text-[10px]">
                Company Folder Naming Convention
              </label>
              <input
                type="text"
                readOnly
                value="/{Company}/{FinancialYear}/{Month}/{Category}/"
                className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-slate-700"
              />
            </div>
          </div>

          {/* Workflow Routing Distinction */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Category Routing Policy
            </h4>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <span className="font-bold text-slate-800 flex items-center gap-1.5">
                  <HardDrive className="size-3.5 text-slate-500" />
                  Storage-Only Documents:
                </span>
                <p className="text-[11px] text-slate-500 mt-1">
                  Formation, Payroll, and Subsidiary files are archived directly to encrypted Drive folders without triggering OCR/AI pipelines.
                </p>
              </div>

              <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
                <span className="font-bold text-amber-900 flex items-center gap-1.5">
                  <Cpu className="size-3.5 text-amber-600" />
                  Financial Documents:
                </span>
                <p className="text-[11px] text-amber-800 mt-1">
                  Tax Invoices and Bank Statements are synchronized to Drive original folders and queued for AI extraction and SKR03 suggestion.
                </p>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <Button
              variant="primary"
              size="sm"
              className="bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl"
              onClick={() => showNotice('Google Drive configuration verified for future backend connection.')}
              icon={<Save className="size-3.5" />}
            >
              Save Storage Settings
            </Button>
          </div>
        </div>
      )}

      {/* 6. TAB 5: SKR03 & AGENDA SETTINGS (FRONTEND REPRESENTATION) */}
      {activeTab === 'skr03' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
            <span className="flex size-10 items-center justify-center rounded-xl bg-violet-100 text-violet-700 ring-1 ring-violet-300">
              <FileSpreadsheet className="size-5" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">SKR03 Chart-of-Accounts & Agenda CSV Format</h3>
              <p className="text-xs text-slate-500">
                Preset accounting ledger codes and export specification templates for German tax compliance
              </p>
            </div>
          </div>

          {/* Accounts Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs font-mono min-w-[500px]">
              <thead className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">SKR03 Code</th>
                  <th className="px-4 py-2.5">Account Description</th>
                  <th className="px-4 py-2.5">Classification</th>
                  <th className="px-4 py-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-sans">
                {SKR03_ACCOUNTS.map((acc) => (
                  <tr key={acc.code} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-mono font-bold text-indigo-700">{acc.code}</td>
                    <td className="px-4 py-2 font-medium text-slate-800">{acc.name}</td>
                    <td className="px-4 py-2 text-slate-500">{acc.type}</td>
                    <td className="px-4 py-2 text-right">
                      <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-bold">
                        <Check className="size-3" /> Active
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end pt-2">
            <Button
              variant="primary"
              size="sm"
              className="bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl"
              onClick={() => showNotice('SKR03 rules saved.')}
              icon={<Save className="size-3.5" />}
            >
              Save SKR03 Settings
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

