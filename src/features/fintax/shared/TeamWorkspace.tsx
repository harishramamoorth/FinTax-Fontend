import dynamic from 'next/dynamic';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { zipSync, strToU8 } from 'fflate';
import { motion, useReducedMotion } from 'framer-motion';
import { useSearchParams } from '@/lib/navigation';
import { createPortal } from 'react-dom';
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, BadgeCheck, Banknote, Building2, CalendarDays,
  Check, CheckCircle2, ChevronRight, CircleAlert, ClipboardCheck, Clock3, FileClock, MoreHorizontal,
  FileSpreadsheet, FileText, FileUp, Filter, LayoutDashboard, Link2, LockKeyhole, Menu, MessageSquareText,
  Plus, Search, Settings2, ShieldCheck, Trash2, Upload, Users, Wallet, X, LogOut,
  ScanLine, Sparkles, Copy, ExternalLink, RefreshCw, FileCode, CheckCheck,
  Eye, Image as ImageIcon, ZoomIn, ZoomOut, Maximize2, Split, Table as TableIcon, LayoutGrid, Download,
  AlertTriangle, Calendar, AlertCircle, Briefcase, ListChecks, Mail,
} from 'lucide-react';
import { Badge, Button, EmptyState, ErrorState, Field, Input, Panel, Skeleton } from '@/components/ui/primitives';
import {
  accountingCsv, canTransitionDocumentStatus, categoryForFilename, categoryFromDocumentText, DEMO_CATEGORIES,
  detectDocumentLanguage, emptyDemoFields, extractDocumentDetails, extractDocumentFields, MAX_DEMO_FILE_BYTES,
  validateDemoFields, validateDemoFile,
  type DemoCategory, type DemoDocument, type DemoFields,
} from './demoWorkflow';
import { DEMO_CLIENTS, type DemoRole } from './demoAccounts';
import ClientsPage from './ClientsPage';
import { useDemoDocumentsStore, type ClientAssistantQuestion, type DemoFollowUpTask, type DemoPayrollDraft, type DemoRoleAssignment } from '@/stores/demoDocumentsStore';
import StatFlow from './StatFlow';
import { BottomBar, CountUp, NavDrawer, PALETTE, type NavEntry } from './WorkspaceChrome';
import { PulseHero } from './PulseUI';
import MonthSubmissionsPanel from './MonthSubmissionsPanel';
import { clientUploadsVisibleToStaff, demoClientIdentityById, documentsVisibleTo } from './storage/selectors';
import { CLIENT_DOCUMENT_SECTIONS, documentsInClientSection, type ClientDocumentSectionId } from './clientDocumentSections';
import fintaxLogo from './fintax-logo.png';
const AdminClientsPage = dynamic(() => import('../admin/pages/clients/AdminClientsPage'), { ssr: false });
const AdminCalendarPage = dynamic(() => import('../admin/pages/calendar/AdminCalendarPage'), { ssr: false });
const AdminClientUploadsPage = dynamic(() => import('../admin/pages/received-from-app/client-uploads/AdminClientUploadsPage'), { ssr: false });
const AdminCompanyDetailsPage = dynamic(() => import('../admin/pages/received-from-app/company-details/AdminCompanyDetailsPage'), { ssr: false });
const AdminReviewQueuePage = dynamic(() => import('../admin/pages/received-from-app/review-queue/AdminReviewQueuePage'), { ssr: false });
const AdminCorrespondencePage = dynamic(() => import('../admin/pages/received-from-app/correspondence/AdminCorrespondencePage'), { ssr: false });
const AdminContractsPage = dynamic(() => import('../admin/pages/received-from-app/contracts/AdminContractsPage'), { ssr: false });
const AdminBookkeepingPage = dynamic(() => import('../admin/pages/received-from-app/Bookkeeping/AdminBookkeepingPage'), { ssr: false });
const AdminPayrollPage = dynamic(() => import('../admin/pages/received-from-app/payroll/AdminPayrollPage'), { ssr: false });
const AdminAdministrationPage = dynamic(() => import('../admin/pages/administration/AdminAdministrationPage'), { ssr: false });
const AdminMoneyTrackingPage = dynamic(() => import('../admin/pages/money-tracking/AdminMoneyTrackingPage'), { ssr: false });
const AdminOverviewDashboard = dynamic(() => import('../admin/pages/overview/AdminOverviewDashboard'), { ssr: false });
import { AdminAppItemsPanel, AdminScreenDescriptionBanner } from '../admin/components/KanzleiAdminModules';
const AdminTasksPage = dynamic(() => import('../admin/pages/tasks/AdminTasksPage'), { ssr: false });
import { computeOverdueTodoCount, subscribeTodosStore } from './kanzleiTodos';
import safeStorage from '@/lib/safeStorage';
import {
  getBackendClientAccounts,
  getBackendStaffAccounts,
  getAccountingDriveFiles,
  getAccountingCsvExports,
  getReadyBookingsForPeriod,
  triggerDatevBatchExport,
  driveFileContentUrl,
  deleteAccountingDriveFile,
  getClientAuthToken,
  type DriveFile,
} from '@/services/driveFiles';
import { ensureLiveEventsConnected, subscribeLiveEvents } from '@/services/liveEvents';
import { fetchAdminCalendarAppointments } from '@/services/calendar';
import { fetchPaddleOcrRecords, triggerPaddleOcr, deletePaddleOcrRecord, getRecordDocumentUrl, generateClientPdfBlobUrl, parseWarningIssues, type PaddleOcrRecord } from '@/services/paddleOcr';
import { getISOWeekInfo, generateWeeksForYear, isDateInRecentPreset, type RecentPreset } from './dateFilterUtils';
import {
  CALENDAR_VIEWER_KEY,
  countTodaysAppointments,
} from '../admin/pages/calendar/calendarData';
import { fetchAdminCompanyDetailsRecords } from '@/services/companyDetails';

type Screen = 'overview' | 'documents' | 'uploads' | 'review' | 'submissions' | 'banking' | 'bookkeeping' | 'correspondence' | 'contracts' | 'payroll' | 'tasks' | 'exports' | 'clients' | 'calendar' | 'company-details' | 'admin';

type AdminDataState = 'backend' | 'mixed' | 'local';

function adminDataState(screen: Screen): AdminDataState {
  if (['admin', 'banking', 'bookkeeping', 'calendar', 'clients', 'company-details', 'contracts', 'correspondence', 'exports', 'overview', 'payroll', 'review', 'tasks', 'uploads'].includes(screen)) {
    return 'backend';
  }
  return 'local';
}

function adminDataLabel(screen: Screen): string {
  const state = adminDataState(screen);
  return state === 'backend' ? 'Backend-synced data' : state === 'mixed' ? 'Mixed data sources' : 'Browser-only demo';
}

const ADMIN_NAV: NavEntry<Screen>[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, group: 'clients' },
  { id: 'clients', label: 'Clients', icon: Users, group: 'clients' },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays, group: 'clients' },
  { id: 'tasks', label: 'To-dos & Deadlines', icon: ListChecks, group: 'clients' },
  { id: 'uploads', label: 'Client uploads', icon: FileUp, group: 'app' },
  { id: 'company-details', label: 'Company details', icon: Building2, group: 'app' },
  { id: 'review', label: 'Review queue', icon: ClipboardCheck, group: 'app' },
  { id: 'correspondence', label: 'Correspondence', icon: Mail, group: 'app' },
  { id: 'contracts', label: 'Contracts', icon: FileText, group: 'app' },
  { id: 'payroll', label: 'Payroll', icon: Briefcase, group: 'app' },
  { id: 'bookkeeping', label: 'Bookkeeping', icon: Wallet, group: 'app' },
  { id: 'banking', label: 'Money Tracking', icon: Wallet, group: 'accounting' },
  { id: 'exports', label: 'PaddleOCR Records', icon: ScanLine, group: 'accounting' },
  { id: 'admin', label: 'Administration', icon: Settings2, group: 'admin' },
];

const STAFF_NAV: NavEntry<Screen>[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, group: 'workspace' },
  { id: 'tasks', label: 'To-dos & Deadlines', icon: ListChecks, group: 'workspace' },
  { id: 'uploads', label: 'Client uploads', icon: FileUp, group: 'workspace' },
  { id: 'review', label: 'Review queue', icon: ClipboardCheck, group: 'workspace' },
  { id: 'clients', label: 'Clients', icon: Users, group: 'workspace' },
  { id: 'banking', label: 'Money Tracking', icon: Wallet, group: 'workspace' },
  { id: 'exports', label: 'PaddleOCR Records', icon: ScanLine, group: 'workspace' },
];

const NAV: NavEntry<Screen>[] = ADMIN_NAV;

const labelFor = (category: DemoCategory) => DEMO_CATEGORIES.find(([key]) => key === category)?.[1] ?? category;
const formatBytes = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const formatAmount = (value: string) => Number(value || 0).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });

export default function TeamWorkspace({ role, userName, onSignOut }: { role: DemoRole; userName: string; onSignOut: () => void }) {
  const roleLabel = role === 'admin' ? 'Admin' : 'Staff';
  const [screen, setScreen] = useState<Screen>('overview');
  const [adminInitialTab, setAdminInitialTab] = useState<'monitoring' | 'staff' | 'drive' | 'skr03'>('monitoring');
  const [todayAppointmentCount, setTodayAppointmentCount] = useState(0);
  const [openCompanyDetailsCount, setOpenCompanyDetailsCount] = useState(0);
  const [bookkeepingClientKd, setBookkeepingClientKd] = useState<number | null>(null);
  const [adminClientPageTarget, setAdminClientPageTarget] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [adminSidebarCollapsed, setAdminSidebarCollapsed] = useState(false);
  const reduce = useReducedMotion();
  const workspaceRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const refreshCompanyDetailsCount = async () => {
      if (role !== 'admin') return;
      try {
        const records = await fetchAdminCompanyDetailsRecords();
        setOpenCompanyDetailsCount(records.filter((record) => !['approved', 'done'].includes(record.status)).length);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (msg.includes('Staff account is inactive or invalid') || msg.includes('Staff authentication is required')) {
          onSignOut();
          return;
        }
        console.warn('Company details count could not be refreshed:', error);
        setOpenCompanyDetailsCount(0);
      }
    };
    const refreshCalendarCount = async () => {
      let viewer = userName;
      try {
        viewer = window.localStorage.getItem(CALENDAR_VIEWER_KEY) || userName;
      } catch {
        viewer = userName;
      }
      try {
        const appointments = await fetchAdminCalendarAppointments();
        setTodayAppointmentCount(countTodaysAppointments(appointments, viewer));
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (msg.includes('Staff account is inactive or invalid') || msg.includes('Staff authentication is required')) {
          onSignOut();
          return;
        }
        console.warn('Shared calendar count could not be refreshed:', error);
        setTodayAppointmentCount(0);
      }
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === CALENDAR_VIEWER_KEY) void refreshCalendarCount();
    };
    void refreshCalendarCount();
    const unsubscribeCalendar = subscribeLiveEvents((event) => {
      if (event.type === 'calendar_updated') void refreshCalendarCount();
    });
    const unsubscribeCompanyDetails = subscribeLiveEvents((event) => {
      if (event.type === 'client_area_updated' && (!event.area || event.area === 'stamm')) {
        void refreshCompanyDetailsCount();
      }
    });
    void refreshCompanyDetailsCount();
    window.addEventListener('storage', handleStorage);
    const interval = window.setInterval(() => {
      void refreshCalendarCount();
      void refreshCompanyDetailsCount();
    }, 60_000);
    return () => {
      unsubscribeCalendar();
      unsubscribeCompanyDetails();
      window.removeEventListener('storage', handleStorage);
      window.clearInterval(interval);
    };
  }, [role, userName]);
  const allDocuments = useDemoDocumentsStore((state) => state.documents);

  // Load real clients from safeStorage and backend database
  const [realClients, setRealClients] = useState<DemoRoleAssignment[]>([]);

  const [realStaff, setRealStaff] = useState<DemoRoleAssignment[]>([]);

  // Use account records from the backend as the canonical client and staff directory.
  useEffect(() => {
    let active = true;
    const refreshAccounts = async () => {
      const clientResult = await getBackendClientAccounts().then(
        (clients) => ({ clients }),
        (error: unknown) => ({ error }),
      );
      if (!active) return;
      if ('clients' in clientResult) {
        setRealClients(clientResult.clients.map((client) => ({
          id: client.id,
          name: client.company_name,
          email: client.email || '',
          role: 'client' as const,
          loginName: client.username,
          active: client.is_active,
          company: client.company_name,
          client_folder: client.client_folder,
        })));
      } else {
        console.warn('Backend client directory could not be refreshed:', clientResult.error);
      }

      if (role !== 'admin') return;
      const staffResult = await getBackendStaffAccounts().then(
        (staff) => ({ staff }),
        (error: unknown) => ({ error }),
      );
      if (!active) return;
      if ('staff' in staffResult) {
        setRealStaff(staffResult.staff
          .filter((member) => member.role === 'staff')
          .map((member) => ({
            id: member.id,
            name: member.display_name || member.username,
            email: member.email,
            role: 'staff' as const,
            active: member.is_active,
            roleTitle: 'Staff',
            assignedCompanies: [],
          })));
      } else {
        console.warn('Backend staff directory could not be refreshed:', staffResult.error);
      }
    };

    const refreshOnLocalAccountChange = () => void refreshAccounts();
    void refreshAccounts();
    const interval = window.setInterval(() => void refreshAccounts(), 30_000);
    window.addEventListener('fintax-staff-updated', refreshOnLocalAccountChange);
    window.addEventListener('fintax-clients-updated', refreshOnLocalAccountChange);
    window.addEventListener('storage', refreshOnLocalAccountChange);
    const unsubscribe = subscribeLiveEvents((event) => {
      if (['client_accounts_updated', 'staff_accounts_updated'].includes(event.type)) {
        void refreshAccounts();
      }
    });
    return () => {
      active = false;
      window.clearInterval(interval);
      unsubscribe();
      window.removeEventListener('fintax-staff-updated', refreshOnLocalAccountChange);
      window.removeEventListener('fintax-clients-updated', refreshOnLocalAccountChange);
      window.removeEventListener('storage', refreshOnLocalAccountChange);
    };
  }, [role]);

  const [liveVaultDocs, setLiveVaultDocs] = useState<DemoDocument[]>([]);
  const [driveFilesError, setDriveFilesError] = useState('');

  // Query backend for real clients and Google Drive documents
  useEffect(() => {
    let active = true;
    const clientFolders = realClients
      .map((c: any) => c.client_folder || c.clientFolder)
      .filter(Boolean);
    const foldersToFetch = Array.from(new Set(clientFolders));
    const clientIdByFolder = new Map(realClients.map((client: any) => [
      client.client_folder || client.clientFolder,
      client.company_name || client.client_name || client.name || client.client_folder || client.clientFolder || client.id,
    ]));
    const includeDeleted = role === 'admin' || role === 'staff';
    ensureLiveEventsConnected();
    const fetchAllTeamVaultFiles = () => {
      if (foldersToFetch.length === 0) {
        setLiveVaultDocs([]);
        setDriveFilesError('');
        return;
      }
      Promise.all(
        foldersToFetch.map(async (folder) => {
          try {
            return {
              folder,
              files: await getAccountingDriveFiles(folder, 'all', { includeClientDeleted: includeDeleted, allowLocalFallback: false }),
              error: false,
            };
          } catch (error) {
            console.warn(`Drive files for client folder ${folder} could not be refreshed:`, error);
            return { folder, files: [] as DriveFile[], error: true };
          }
        })
      ).then((results) => {
        if (!active) return;
        const failedFolders = results.filter((result) => result.error).length;
        setDriveFilesError(failedFolders
          ? `Drive files could not be refreshed for ${failedFolders} client ${failedFolders === 1 ? 'folder' : 'folders'}.`
          : '');
        const combined: DemoDocument[] = [];
        results.forEach(({ folder, files }) => {
          files.forEach((file) => {
            const catLower = (file.category || '').toLowerCase();
            const area = catLower.includes('formation') || catLower.includes('company')
              ? 'formation'
              : catLower.includes('payroll')
                ? 'payroll'
                : catLower.includes('correspondence') || catLower.includes('letter') || catLower.includes('post')
                  ? 'correspondence'
                  : 'accounting';
            const inferredCat = DEMO_CATEGORIES.find(([key]) => key === file.category)?.[0] ?? 'other';
            combined.push({
              id: file.id,
              name: file.filename,
              clientId: clientIdByFolder.get(folder) || folder,
              periodId: file.month ? `${folder}:${file.year}-${String(file.month).padStart(2, '0')}` : undefined,
              category: inferredCat,
              area,
              documentType: file.document_type || 'Document',
              sizeBytes: file.size_bytes,
              mime: file.mime_type,
              contentUrl: file.content_url,
              folder,
              createdAt: file.uploaded_at,
              status: file.warning ? 'action_required' : file.pipeline_status === 'ready_for_export' || file.pipeline_status === 'exported' ? 'approved' : file.pipeline_status === 'needs_review' ? 'review' : 'processing',
              confidence: 0,
              clientSaved: true,
              sample: false,
              isDeleted: Boolean(file.is_deleted),
              deletedByRole: file.deleted_by_role ?? null,
              deletedBy: file.deleted_by ?? null,
              deletedAt: file.deleted_at ?? null,
              fields: emptyDemoFields(),
            });
          });
        });
        setLiveVaultDocs(combined);
      });
    };

    fetchAllTeamVaultFiles();

    const handleDriveSyncChange = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (detail?.action === 'delete' && (detail?.fileId || detail?.fileName)) {
        if (detail?.deletedByRole === 'client') {
          setLiveVaultDocs((prev) =>
            prev.map((item) =>
              item.id === detail.fileId || (detail.fileName && item.name.toLowerCase() === String(detail.fileName).toLowerCase())
                ? { ...item, isDeleted: true, deletedByRole: 'client', deletedAt: new Date().toISOString() }
                : item
            )
          );
        } else {
          setLiveVaultDocs((prev) =>
            prev.filter(
              (item) =>
                item.id !== detail.fileId &&
                (!detail.fileName || item.name.toLowerCase() !== String(detail.fileName).toLowerCase())
            )
          );
        }
      } else if (active) {
        fetchAllTeamVaultFiles();
      }
    };
    window.addEventListener('fintax-drive-files-changed', handleDriveSyncChange);
    const unsubLive = subscribeLiveEvents((evt) => {
      if (!active) return;
      if (['files_updated', 'client_area_updated', 'money_tracking_updated'].includes(evt.type)) {
        fetchAllTeamVaultFiles();
      }
    });

    return () => {
      active = false;
      window.removeEventListener('fintax-drive-files-changed', handleDriveSyncChange);
      unsubLive();
    };
  }, [role, realClients]);

  const roleAssignments = useDemoDocumentsStore((state) => state.roleAssignments);

  const effectiveRoleAssignments = useMemo(() => {
    const map = new Map<string, DemoRoleAssignment>();
    if (role !== 'admin' && role !== 'staff') {
      for (const r of roleAssignments) {
        if (['staff-lena', 'staff-jonas', 'staff-sarah'].includes(r.id) &&
          ['lena@fintax.demo', 'jonas@fintax.demo', 'sarah@fintax.demo'].includes(r.email)) {
          continue;
        }
        if (r.id) map.set(r.id.toLowerCase(), r);
        if (r.email) map.set(r.email.toLowerCase(), r);
      }
    }
    for (const s of realStaff) {
      if (!map.has(s.id.toLowerCase()) && !map.has(s.email.toLowerCase())) {
        map.set(s.id.toLowerCase(), s);
      }
    }
    for (const c of realClients) {
      if (!map.has(c.id.toLowerCase()) && (!c.email || !map.has(c.email.toLowerCase()))) {
        map.set(c.id.toLowerCase(), c);
      }
    }
    return Array.from(map.values());
  }, [role, roleAssignments, realStaff, realClients]);

  const effectiveAllDocuments = useMemo(() => {
    const seen = new Set<string>();
    const list: DemoDocument[] = [];
    // Admin and staff views must use real backend documents only (never browser-stored demo records)
    if (role === 'admin' || role === 'staff') {
      for (const d of liveVaultDocs) {
        if (d.isDeleted) continue;
        const key = (d.name || d.id).toLowerCase().trim();
        if (!seen.has(key)) {
          seen.add(key);
          list.push(d);
        }
      }
      return list;
    }
    for (const d of allDocuments) {
      const key = (d.name || d.id).toLowerCase().trim();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(d);
      }
    }
    for (const d of liveVaultDocs) {
      const key = (d.name || d.id).toLowerCase().trim();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(d);
      }
    }
    return list;
  }, [allDocuments, liveVaultDocs, role]);

  const staffProfile = useMemo(() => {
    return effectiveRoleAssignments.find(
      (assignment) => assignment.role === 'staff' && (assignment.name === userName || assignment.loginName === userName)
    );
  }, [effectiveRoleAssignments, userName]);

  const sharedDocuments = useMemo(() => documentsVisibleTo(
    effectiveAllDocuments,
    role,
    role === 'staff' ? staffProfile?.id ?? userName : userName,
    role === 'staff' ? staffProfile?.name ?? userName : userName,
    role === 'staff' && staffProfile?.loginName ? [userName, staffProfile.loginName] : [userName],
  ), [effectiveAllDocuments, role, staffProfile?.id, staffProfile?.loginName, staffProfile?.name, userName]);

  const clientUploadDocuments = useMemo(() => role === 'staff'
    ? clientUploadsVisibleToStaff(effectiveAllDocuments, staffProfile?.id ?? userName, staffProfile?.name ?? userName, [userName, staffProfile?.loginName ?? ''])
    : sharedDocuments, [effectiveAllDocuments, role, sharedDocuments, staffProfile?.id, staffProfile?.loginName, staffProfile?.name, userName]);
  const assistantQuestions = useDemoDocumentsStore((state) => state.assistantQuestions);
  const followUpTasks = useDemoDocumentsStore((state) => state.followUpTasks);
  const bankLinks = useDemoDocumentsStore((state) => state.bankLinks);
  const payrollDrafts = useDemoDocumentsStore((state) => state.payrollDrafts);
  const auditEvents = useDemoDocumentsStore((state) => state.auditEvents);
  const settings = useDemoDocumentsStore((state) => state.settings);
  const exportHistory = useDemoDocumentsStore((state) => state.exports);
  const hydrateSharedStorage = useDemoDocumentsStore((state) => state.hydrateStorage);
  const startSharedStorageSync = useDemoDocumentsStore((state) => state.startStorageSync);
  const replyToAssistantQuestion = useDemoDocumentsStore((state) => state.replyToAssistantQuestion);
  const updateSharedDocument = useDemoDocumentsStore((state) => state.updateDocument);
  const updateSharedFields = useDemoDocumentsStore((state) => state.updateFields);
  const recordSharedReview = useDemoDocumentsStore((state) => state.recordReview);
  const addFollowUpTask = useDemoDocumentsStore((state) => state.addFollowUpTask);
  const toggleFollowUpTask = useDemoDocumentsStore((state) => state.toggleFollowUpTask);
  const linkBankRecord = useDemoDocumentsStore((state) => state.linkBankRecord);
  const unlinkBankRecord = useDemoDocumentsStore((state) => state.unlinkBankRecord);
  const savePayrollDraft = useDemoDocumentsStore((state) => state.savePayrollDraft);
  const transitionPayrollDraft = useDemoDocumentsStore((state) => state.transitionPayrollDraft);
  const setWorkspaceSetting = useDemoDocumentsStore((state) => state.setWorkspaceSetting);
  const createDemoProfile = useDemoDocumentsStore((state) => state.createDemoProfile);
  const updateDemoProfile = useDemoDocumentsStore((state) => state.updateDemoProfile);
  const toggleDemoProfile = useDemoDocumentsStore((state) => state.toggleDemoProfile);
  const deleteDemoProfile = useDemoDocumentsStore((state) => state.deleteDemoProfile);
  const recordExport = useDemoDocumentsStore((state) => state.recordExport);
  const storageHydrated = useDemoDocumentsStore((state) => state.storageHydrated);
  const storageError = useDemoDocumentsStore((state) => state.storageError);
  const documents = sharedDocuments;
  const addSharedDocument = useDemoDocumentsStore((state) => state.addDocument);
  const [selectedId, setSelectedId] = useState('');
  const [search, setSearch] = useState('');
  const [uploadCategory, setUploadCategory] = useState<DemoCategory>('other');
  const [uploadError, setUploadError] = useState('');
  const [notice, setNotice] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [busyIds, setBusyIds] = useState<string[]>([]);
  const [passwordDialog, setPasswordDialog] = useState<{ fileName: string; resolve: (value: string | null) => void } | null>(null);
  const [passwordDraft, setPasswordDraft] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let disposed = false;
    let stopSync: (() => void) | undefined;
    void hydrateSharedStorage().then(() => {
      if (disposed) return;
      const current = useDemoDocumentsStore.getState();
      if (current.storageError) setNotice(`Shared browser storage could not be loaded: ${current.storageError}`);
      stopSync = startSharedStorageSync((document) => {
        const actorId = role === 'staff' ? staffProfile?.id ?? userName : userName;
        if (role === 'staff' && !clientUploadsVisibleToStaff([document], actorId, staffProfile?.name ?? userName, [userName, staffProfile?.loginName ?? '']).length) return;
        const client = demoClientIdentityById(document.clientId);
        setSelectedId(document.id);
        setNotice(role === 'admin'
          ? `Client workflow updated: ${client?.name ?? 'Unknown client'} · ${document.name}`
          : `Client workflow update: ${client?.name ?? 'your assigned client'} · ${document.name} · ${document.status.replace(/_/g, ' ')}.`);
      });
    });
    return () => {
      disposed = true;
      stopSync?.();
    };
  }, [hydrateSharedStorage, role, staffProfile?.id, staffProfile?.loginName, staffProfile?.name, startSharedStorageSync, userName]);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(''), 6000);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const selected = documents.find((item) => item.id === selectedId) ?? null;
  const reviewDocuments = documents
    .filter((item) => !item.sample && ['processing', 'review', 'action_required', 'password_required', 'needs_information', 'rejected'].includes(item.status))
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
  const openClientQuestions = assistantQuestions.filter((question) => question.replies.length === 0).length;
  const [todoRevision, setTodoRevision] = useState(0);
  useEffect(() => subscribeTodosStore(() => setTodoRevision((v) => v + 1)), []);
  const overdueTodoCount = useMemo(() => {
    void todoRevision;
    return computeOverdueTodoCount(realClients);
  }, [realClients, todoRevision]);
  const approvedCount = documents.filter((item) => item.status === 'approved').length;
  const filteredDocuments = useMemo(() => documents.filter((item) => {
    const query = search.trim().toLowerCase();
    const client = demoClientIdentityById(item.clientId);
    const assignee = effectiveRoleAssignments.find((assignment) => assignment.id === item.assignedStaffId || assignment.name === item.assignedStaffId)?.name;
    return !query || `${item.name} ${labelFor(item.category)} ${item.fields.counterparty} ${client?.name ?? ''} ${client?.email ?? ''} ${assignee ?? ''}`.toLowerCase().includes(query);
  }), [documents, effectiveRoleAssignments, search]);
  const [screenHistory, setScreenHistory] = useState<Screen[]>([]);
  const navigateTo = (nextScreen: Screen, tab?: 'monitoring' | 'clients' | 'staff' | 'drive' | 'skr03') => {
    if (nextScreen !== screen) {
      setScreenHistory((prev) => [...prev.slice(-19), screen]);
    }
    if (nextScreen === 'review') setSelectedId(reviewDocuments[0]?.id ?? '');
    if (nextScreen === 'clients') setAdminClientPageTarget(null);
    if (nextScreen === 'admin' && tab && tab !== 'clients') setAdminInitialTab(tab);
    setScreen(nextScreen);
  };
  const openAdminClientPage = (clientId?: string | number) => {
    if (screen !== 'clients') {
      setScreenHistory((prev) => [...prev.slice(-19), screen]);
    }
    setAdminClientPageTarget(clientId == null ? null : String(clientId));
    setScreen('clients');
  };
  const handleGoBack = () => {
    if (screenHistory.length > 0) {
      const prev = screenHistory[screenHistory.length - 1];
      setScreenHistory((hist) => hist.slice(0, -1));
      setScreen(prev);
      return;
    }
    if (screen !== 'overview') {
      setScreen('overview');
    }
  };

  useLayoutEffect(() => {
    const scrollToTop = () => {
      workspaceRef.current?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    };
    scrollToTop();
    const frame = window.requestAnimationFrame(scrollToTop);
    return () => window.cancelAnimationFrame(frame);
  }, [screen]);

  const openDocumentReview = (document: DemoDocument) => {
    if (role === 'staff' && document.clientSaved === false) {
      setNotice(`${document.name} is waiting for the client to save it before staff review.`);
      return;
    }
    setSelectedId(document.id);
    setScreen('review');
  };

  useEffect(() => {
    const handleHelpNavigation = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      const item = NAV.find((entry) => entry.id === event.detail);
      if (item) setScreen(item.id);
    };
    window.addEventListener('fintax-navigate-workspace', handleHelpNavigation);
    return () => window.removeEventListener('fintax-navigate-workspace', handleHelpNavigation);
  }, []);

  const processFiles = async (files: FileList | File[]) => {
    setUploadError('');
    setNotice('');
    const next: DemoDocument[] = [];
    const problems: string[] = [];
    for (const file of Array.from(files)) {
      const issue = validateDemoFile(file);
      if (issue) {
        problems.push(`${file.name}: ${issue}`);
        continue;
      }
      const id = `DEMO-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const detectedCategory = categoryForFilename(file.name);
      const category = uploadCategory !== 'other' ? uploadCategory : detectedCategory;
      next.push({
        id, name: file.name, category, sizeBytes: file.size, createdAt: new Date().toISOString(),
        status: 'processing', confidence: 0, fields: emptyDemoFields(), sample: false,
        file, processingProgress: 0, note: 'Reading the document locally in this browser.',
      });
    }
    if (next.length) {
      next.forEach((document) => addSharedDocument(document, userName));
      setSelectedId(next[0].id);
      setScreen('documents');
      setBusyIds((current) => [...current, ...next.map((item) => item.id)]);
      for (const item of next) {
        try {
          const { processLocalDocument } = await import('../client/processDocument');
          const process = (password?: string) => processLocalDocument(item.file!, (progress) => {
            updateSharedDocument(item.id, { processingProgress: progress }, userName);
          }, password);
          let extraction: Awaited<ReturnType<typeof processLocalDocument>>;
          let password: string | undefined;
          while (true) {
            try {
              extraction = await process(password);
              break;
            } catch (error) {
              const passwordRequired = error instanceof Error && 'code' in error && error.code === 'password_required';
              if (!passwordRequired) throw error;
              password = await new Promise<string | null>((resolve) => {
                setPasswordDraft('');
                setPasswordDialog({ fileName: item.name, resolve });
              }) ?? undefined;
              if (!password) throw error;
            }
          }
          const textCategory = categoryFromDocumentText(extraction.text);
          const category = textCategory ?? (item.category === 'other'
            ? categoryForFilename(item.name, extraction.text)
            : item.category);
          const extractedFields = extractDocumentFields(category, extraction.text, item.name);
          const warnings = textCategory && item.category !== 'other' && textCategory !== item.category
            ? [`The extracted text indicates ${labelFor(textCategory)}, not the selected type. The document was reclassified automatically; verify the type and extracted fields before approval.`]
            : [];
          const mismatchNote = warnings.length ? `${warnings[0]} ${extraction.note ?? ''}`.trim() : extraction.note;
          updateSharedDocument(item.id, {
            status: 'review',
            category,
            confidence: Math.min(1, extractedFields.confidence * extraction.ocrConfidence),
            fields: extractedFields.fields,
            extractedDetails: extractDocumentDetails(category, extraction.text),
            extractedText: extraction.text,
            detectedLanguage: detectDocumentLanguage(extraction.text),
            ocrPages: extraction.pages,
            ocrEngine: extraction.ocrEngine,
            pageCount: extraction.pageCount ?? undefined,
            processingProgress: 100,
            validationWarnings: warnings,
            note: mismatchNote,
          }, userName);
        } catch (error) {
          const passwordRequired = error instanceof Error && 'code' in error && error.code === 'password_required';
          updateSharedDocument(item.id, {
            status: passwordRequired ? 'password_required' : 'action_required',
            note: error instanceof Error ? error.message : 'Document processing failed.',
          }, userName);
        } finally {
          setBusyIds((current) => current.filter((id) => id !== item.id));
        }
      }
      setNotice(`${next.length} file${next.length === 1 ? '' : 's'} processed locally in this browser. Review every field before approval.`);
    }
    if (problems.length) setUploadError(problems.join(' '));
  };

  const updateSelected = (id: string, key: keyof DemoFields, value: string) => {
    const document = documents.find((item) => item.id === id);
    if (!document) return;
    if (document.clientId) {
      updateSharedFields(document.id, key, value, userName);
      return;
    }
    updateSharedFields(document.id, key, value);
  };

  const approveSelected = (id: string) => {
    const document = documents.find((item) => item.id === id);
    if (!document) return;
    if (!canTransitionDocumentStatus(document.status, 'approved')) {
      setNotice(`A ${document.status.replace(/_/g, ' ')} document cannot be approved from its current status.`);
      return;
    }
    const issues = validateDemoFields(document.fields);
    if (issues.length) {
      setNotice(`Please fix the ${issues.length} validation issue${issues.length === 1 ? '' : 's'} before approving.`);
      return;
    }
    recordSharedReview(document.id, 'Approved', 'Staff approved the validated demo fields.', {
      status: 'approved',
      workflowStage: 'completed',
      note: 'Validated and approved by demo reviewer.',
    }, userName);
    setNotice(document.clientId ? `${document.name} approved. The client can see the update in their demo workspace.` : `${document.name} approved. It is now eligible for the accounting CSV preview.`);
  };

  const requestCorrection = (id: string, requestReason = '') => {
    const document = documents.find((item) => item.id === id);
    if (!document) return;
    const reason = requestReason.trim() || 'Please provide a clearer copy or additional information so the advisor can complete the review.';
    const status = document.clientId ? 'needs_information' : 'action_required';
    if (!canTransitionDocumentStatus(document.status, status)) {
      setNotice(`A clarification cannot be requested from the ${document.status.replace(/_/g, ' ')} state.`);
      return;
    }
    recordSharedReview(document.id, 'Information requested', reason, {
      status,
      note: reason,
      clientRequest: { reason, createdAt: new Date().toISOString() },
    }, userName);
    addFollowUpTask({
      title: `Follow up: ${document.name}`,
      clientId: document.clientId,
      documentId: document.id,
      dueDate: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
      owner: userName,
    }, userName);
    setNotice(document.clientId ? 'Clarification request and linked follow-up task are visible in the client demo workspace.' : 'Clarification recorded and a linked follow-up task was created.');
  };

  const rejectSelected = (id: string) => {
    const document = documents.find((item) => item.id === id);
    if (!document?.clientId) return;
    const reason = 'This document could not be accepted. Please upload a clearer or corrected copy.';
    recordSharedReview(document.id, 'Replacement requested', reason, {
      status: 'rejected',
      note: reason,
      clientRequest: { reason, createdAt: new Date().toISOString() },
    }, userName);
    setNotice('A replacement request is now visible in the client demo dashboard.');
  };

  const downloadCsv = (exportDocuments: DemoDocument[]) => {
    if (!settings.exportsEnabled) {
      setNotice('CSV exports are disabled in Administration settings.');
      return;
    }
    const exportable = exportDocuments.filter((item) => item.status === 'approved' && ['bank_statement', 'purchase_invoice', 'sales_invoice', 'receipt', 'cash_book'].includes(item.category));
    if (!exportable.length) {
      setNotice('There are no approved accounting records in the selected export.');
      return;
    }
    const blob = new Blob([`\uFEFF${accountingCsv(exportable)}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'fintax-demo-accounting-export.csv';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    recordExport(exportable.map((document) => document.id), userName);
    setNotice(`${exportable.length} approved accounting record${exportable.length === 1 ? '' : 's'} exported. Review account mapping with your Agenda setup before live use.`);
  };

  const createPayrollDraft = (document: DemoDocument) => {
    const existing = payrollDrafts.find((draft) => draft.documentId === document.id);
    if (existing) return;
    savePayrollDraft({
      documentId: document.id,
      employee: document.fields.counterparty,
      payPeriod: document.fields.documentDate,
      grossAmount: document.fields.grossAmount,
      netAmount: document.fields.netAmount,
      status: 'draft',
      validationIssues: [],
      updatedAt: new Date().toISOString(),
    }, userName);
    setNotice(`Payroll draft created from ${document.name}; values remain subject to staff verification.`);
  };

  const validatePayrollDraft = (draft: DemoPayrollDraft) => {
    const document = documents.find((item) => item.id === draft.documentId);
    if (!document) {
      setNotice('The source payroll document is no longer available.');
      return;
    }
    if (draft.status === 'approved') {
      setNotice('An approved payroll draft cannot be validated again.');
      return;
    }
    const issues = validateDemoFields(document.fields);
    savePayrollDraft({
      ...draft,
      employee: document.fields.counterparty,
      payPeriod: document.fields.documentDate,
      grossAmount: document.fields.grossAmount,
      netAmount: document.fields.netAmount,
      status: 'draft',
      validationIssues: issues,
      updatedAt: new Date().toISOString(),
    }, userName);
    if (issues.length) {
      setNotice(`Payroll draft has ${issues.length} validation issue${issues.length === 1 ? '' : 's'}; correct the source document before validation.`);
      return;
    }
    if (transitionPayrollDraft(document.id, 'validated', userName)) {
      setNotice('Payroll draft passed required-field, amount, and account checks. It is ready for approval.');
    }
  };

  const approvePayrollDraft = (draft: DemoPayrollDraft) => {
    if (!settings.payrollApprovalsEnabled) {
      setNotice('Payroll approvals are disabled in Administration settings.');
      return;
    }
    if (transitionPayrollDraft(draft.documentId, 'approved', userName)) {
      recordSharedReview(draft.documentId, 'Payroll draft approved', 'Validated payroll draft approved in the browser-only demo.', {}, userName);
      setNotice('Payroll draft approved for demo bookkeeping review. No payment was initiated.');
    } else {
      setNotice('Validate the payroll draft before approving it.');
    }
  };

  const returnDocumentToReview = (id: string) => {
    const document = documents.find((item) => item.id === id);
    if (!document || !canTransitionDocumentStatus(document.status, 'review')) {
      setNotice('This document cannot return to review from its current status.');
      return;
    }
    recordSharedReview(id, 'Returned to staff review', 'Document moved back to the active review queue.', {
      status: 'review',
      workflowStage: 'staff_review',
      note: 'Returned to staff review.',
    }, userName);
    setNotice('Document returned to the active review queue.');
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) processFiles(event.target.files);
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    processFiles(event.dataTransfer.files);
  };

  return (
    <div
      ref={workspaceRef}
      data-theme={role === 'admin' ? 'light' : undefined}
      data-workspace-role={role}
      className={`workspace-shell h-screen h-dvh overflow-x-hidden overflow-y-auto bg-bg text-ink ${role === 'admin' && screen === 'overview' ? 'admin-mobile-overview-shell' : ''}`}
      style={role === 'admin' ? { background: 'radial-gradient(1100px 520px at 50% -8%, #ffffff 0%, rgba(255,255,255,0) 70%), linear-gradient(#e8eef8, #eef2f9)' } : undefined}
    >
      <header className={`workspace-topbar sticky top-0 z-20 ${role === 'admin' ? 'border-0 bg-transparent px-2 pt-2 sm:px-4' : 'border-b hairline bg-bg2/95'}`}>
        <div className={`workspace-topbar-card mx-auto flex max-w-[1500px] items-center gap-2 px-3 py-2 sm:gap-3 sm:px-5 sm:py-2.5 ${role === 'admin' ? 'flex-nowrap rounded-[1.4rem] border border-white/90 bg-white/90 shadow-[0_18px_45px_-34px_rgba(30,41,59,.45)] backdrop-blur-xl' : ''}`}>
          <button type="button" className="grid size-10 shrink-0 place-items-center rounded-xl border hairline lg:hidden" aria-label="Open navigation" aria-controls="demo-mobile-navigation" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(true)}><Menu className="size-4" /></button>
          {(screenHistory.length > 0 || screen !== 'overview') && (
            <button
              type="button"
              onClick={handleGoBack}
              aria-label="Go back"
              title="Go back"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border hairline bg-white/80 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
            >
              <ArrowLeft className="size-3.5" />
              <span className="hidden sm:inline">Back</span>
            </button>
          )}
          <img src={(fintaxLogo as any)?.src || fintaxLogo} alt="FinTax Consulting" className="brand-logo h-auto w-32 shrink-0 object-contain sm:w-36" />
          <div className="workspace-topbar-brand min-w-0 flex-1"><p className="truncate text-sm font-semibold leading-tight">Client operations workspace</p></div>
          {role === 'admin' && <nav aria-label="Quick workspace navigation" className="hidden shrink-0 items-center gap-0.5 rounded-full bg-slate-100/80 p-1 whitespace-nowrap xl:flex">
            {(['overview', 'clients', 'uploads', 'review', 'banking', 'exports', 'admin'] as Screen[]).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => navigateTo(item)}
                aria-current={screen === item ? 'page' : undefined}
                className={`rounded-full px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors ${screen === item ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                  }`}
              >
                {item === 'review'
                  ? 'Review queue'
                  : item === 'clients'
                    ? 'Clients'
                    : item === 'uploads'
                      ? 'Client uploads'
                      : item === 'banking'
                        ? 'Money Tracking'
                        : item === 'exports'
                          ? 'PaddleOCR Records'
                          : item === 'admin'
                            ? 'Administration'
                            : 'Overview'}
              </button>
            ))}
          </nav>}
          {role === 'admin' ? (
            <Badge tone={adminDataState(screen) === 'backend' ? 'ok' : 'warn'} className="hidden shrink-0 2xl:inline-flex">
              {adminDataLabel(screen)}
            </Badge>
          ) : (
            <Badge tone="warn" className="hidden shrink-0 2xl:inline-flex">INTERACTIVE DEMO</Badge>
          )}
          {role === 'admin' && (
            <div className="ml-auto hidden shrink-0 items-center gap-2 text-xs text-muted whitespace-nowrap 2xl:flex">
              <span className={`size-2 rounded-full ${adminDataState(screen) === 'backend' ? 'bg-green' : 'bg-amber'}`} />
              {adminDataLabel(screen)}
            </div>
          )}
          <div className="workspace-topbar-user hidden shrink-0 items-center gap-2.5 border-l hairline pl-3 sm:flex"><div className="grid size-8 place-items-center rounded-full bg-violet/10 text-violet"><Users className="size-4" /></div><div><p className="text-xs font-medium whitespace-nowrap">{userName}</p><p className="text-[11px] text-muted whitespace-nowrap">{roleLabel} account</p></div></div>
          <Button size="sm" aria-label="Log out" title="Log out" className="size-9 shrink-0 p-0 sm:size-auto sm:px-3" onClick={onSignOut} icon={<LogOut className="size-3.5" />}><span className="sr-only sm:not-sr-only">Logout</span></Button>
        </div>
      </header>

      <div className={`workspace-layout mx-auto grid max-w-[1500px] gap-5 px-3 py-4 sm:px-6 sm:py-5 lg:gap-8 lg:py-7 ${role === 'admin' ? (adminSidebarCollapsed ? 'lg:grid-cols-[76px_minmax(0,1fr)]' : 'lg:grid-cols-[248px_minmax(0,1fr)]') : 'lg:grid-cols-[220px_minmax(0,1fr)]'} ${role === 'admin' && screen === 'overview' ? 'admin-mobile-overview-layout' : ''}`}>
        {role === 'admin' ? (
          <AdminSidebar
            screen={screen}
            userName={userName}
            reviewCount={reviewDocuments.length}
            questionCount={openClientQuestions}
            overdueTodoCount={overdueTodoCount}
            todayAppointmentCount={todayAppointmentCount}
            openCompanyDetailsCount={openCompanyDetailsCount}
            collapsed={adminSidebarCollapsed}
            onToggleCollapsed={() => setAdminSidebarCollapsed((value) => !value)}
            onNavigate={navigateTo}
            onSignOut={onSignOut}
          />
        ) : (
          <StaffSidebar
            screen={screen}
            userName={userName}
            reviewCount={reviewDocuments.length}
            uploadCount={clientUploadDocuments.filter((document) => !document.sample).length}
            questionCount={openClientQuestions}
            overdueTodoCount={overdueTodoCount}
            onNavigate={navigateTo}
          />
        )}

        <main className={`min-w-0 space-y-5 ${screen === 'exports' ? 'pb-[calc(10rem+env(safe-area-inset-bottom))]' : 'pb-[calc(6rem+env(safe-area-inset-bottom))]'} sm:space-y-6 lg:pb-12 ${role === 'admin' && screen === 'overview' ? 'admin-mobile-overview-main' : ''}`}>
          <div className={`flex flex-wrap items-start justify-between gap-4 ${role === 'admin' && screen === 'overview' ? 'sr-only' : ''}`}>
            <div><p className="text-xs font-medium uppercase tracking-[.14em] text-cyan">FinTax · {roleLabel} {role === 'admin' ? adminDataLabel(screen) : 'workspace'}</p><h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{screen === 'overview' ? `${roleLabel} Dashboard` : screenTitle(screen)}</h1><p className="mt-1.5 max-w-2xl text-sm text-muted">{screenDescription(screen, role)}</p></div>
            {role === 'admin' && (
              <Badge tone={adminDataState(screen) === 'backend' ? 'ok' : 'warn'} className="sm:hidden">
                {adminDataLabel(screen)}
              </Badge>
            )}
          </div>

          {notice && <div role="status" className="demo-enter flex items-start gap-2 rounded-lg border border-cyan/20 bg-cyan/5 px-3 py-2.5 text-sm"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-cyan" /><span className="min-w-0 flex-1">{notice}</span><button type="button" aria-label="Dismiss notice" onClick={() => setNotice('')}><X className="size-4 text-muted" /></button></div>}
          {role === 'admin' && driveFilesError && (
            <div role="status" className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
              <CircleAlert className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0">{driveFilesError} Some client upload data may be missing until the connection recovers.</span>
            </div>
          )}

          <motion.div key={screen} className="space-y-5 sm:space-y-6" initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
            {role === 'admin' && screen !== 'overview' && screen !== 'clients' && screen !== 'admin' && (
              <AdminScreenDescriptionBanner screenKey={screen} />
            )}
            {screen === 'overview' && (
              <div className="space-y-5">
                {role === 'admin' ? (
                  <AdminOverviewDashboard
                    documents={documents}
                    roleAssignments={effectiveRoleAssignments}
                    reviewCount={reviewDocuments.length}
                    openQuestions={openClientQuestions}
                    onNavigate={navigateTo}
                  />
                ) : (
                  <div className="space-y-5">
                    <Overview role="staff" userName={userName} documents={documents} tasks={followUpTasks} questions={assistantQuestions} roleAssignments={effectiveRoleAssignments} reviewCount={reviewDocuments.length} reviewDocuments={reviewDocuments} approvedCount={approvedCount} openQuestions={openClientQuestions} onNavigate={navigateTo} onOpenDocument={openDocumentReview} />
                    <AdminAppItemsPanel actorName={userName} actorRole="staff" />
                  </div>
                )}
              </div>
            )}
            {screen === 'documents' && <DocumentsPanel
              adminStyle={role === 'admin'}
              documents={filteredDocuments} search={search} onSearch={setSearch} onDrop={handleDrop}
              onDragOver={(event) => { event.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)} dragOver={dragOver}
              category={uploadCategory} onCategoryChange={setUploadCategory}
              onBrowse={() => fileInput.current?.click()}
              uploadError={uploadError} selectedId={selectedId}
              onSelect={openDocumentReview}
              staffUsers={effectiveRoleAssignments.filter((assignment) => assignment.role === 'staff' && assignment.active !== false)}
              clientProfiles={effectiveRoleAssignments.filter((assignment) => assignment.role === 'client')}
              onAssign={(documentId, staffId) => {
                updateSharedDocument(documentId, { assignedStaffId: staffId || undefined }, userName);
                const document = documents.find((item) => item.id === documentId);
                setNotice(staffId
                  ? `${document?.name ?? 'Document'} assigned to ${staffId}.`
                  : `${document?.name ?? 'Document'} is unassigned.`);
              }}
              onDownload={(document) => {
                if (!document.file) {
                  setNotice('The original file is not available in this browser session.');
                  return;
                }
                const url = URL.createObjectURL(document.file);
                const link = window.document.createElement('a');
                link.href = url;
                link.download = document.name;
                link.click();
                window.setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}
              busyIds={busyIds}
            />}
            {screen === 'review' && (
              <div className="space-y-4">
                <AdminReviewQueuePage
                  documents={documents}
                  onApproveDocument={(docId) => {
                    approveSelected(docId);
                    setNotice('Document approved and Agenda SKR03 entry queued.');
                  }}
                  onRequestCorrection={(docId, issue, _explanation, msg) => {
                    requestCorrection(docId, `${issue} · ${msg}`);
                    setNotice('Correction request sent to client (Status updated to Action Required).');
                  }}
                  onRejectDocument={(docId) => {
                    rejectSelected(docId);
                    setNotice('Document rejected.');
                  }}
                  onUpdateFields={(docId, fields) => {
                    Object.entries(fields).forEach(([k, v]) => {
                      if (v !== undefined) updateSelected(docId, k as keyof DemoFields, v);
                    });
                  }}
                  onDeleteDocument={async (doc) => {
                    if (!window.confirm(`Delete "${doc.name}" from Review Queue, Bookkeeping, Money Tracking, and Client Portal?`)) return;
                    try {
                      await deleteAccountingDriveFile(doc.id, 'admin');
                      setLiveVaultDocs((prev) => prev.filter((item) => item.id !== doc.id));
                      useDemoDocumentsStore.getState().deleteDocument(doc.id);
                      if (typeof window !== 'undefined') {
                        window.dispatchEvent(new CustomEvent('fintax-drive-files-changed', {
                          detail: { fileId: doc.id, action: 'delete', deletedByRole: 'admin' },
                        }));
                      }
                      setNotice(`Deleted "${doc.name}" across Review Queue, Bookkeeping, and Money Tracking.`);
                    } catch (err: any) {
                      setNotice(err?.message || 'Delete failed.');
                    }
                  }}
                />
              </div>
            )}
            {screen === 'uploads' && role === 'admin' && (
              <AdminClientUploadsPage
                onNavigateTab={(route) => {
                  const targetScreen: Screen = route === 'review-queue' ? 'review' : route;
                  navigateTo(targetScreen);
                }}
              />
            )}
            {screen === 'uploads' && role !== 'admin' && (
              <div className="space-y-5">
                <AdminAppItemsPanel actorName={userName} actorRole="staff" />
                <ClientUploadsPanel
                  documents={clientUploadDocuments.filter((document) => !document.sample && Boolean(document.clientId))}
                  adminStyle={false}
                  staffUsers={effectiveRoleAssignments.filter((assignment) => assignment.role === 'staff' && assignment.active !== false)}
                  clientProfiles={effectiveRoleAssignments.filter((assignment) => assignment.role === 'client')}
                  followUpTasks={followUpTasks}
                  loading={!storageHydrated}
                  error={storageError}
                  onOpenReview={openDocumentReview}
                  onAssign={(documentId, staffId) => {
                    updateSharedDocument(documentId, { assignedStaffId: staffId || undefined }, userName);
                    const document = documents.find((item) => item.id === documentId);
                    const staffName = effectiveRoleAssignments.find((assignment) => assignment.id === staffId || assignment.name === staffId)?.name;
                    setNotice(staffId ? `${document?.name ?? 'Document'} assigned to ${staffName ?? staffId}.` : `${document?.name ?? 'Document'} is unassigned.`);
                  }}
                />
              </div>
            )}
            {screen === 'submissions' && <MonthSubmissionsPanel
              role={role === 'admin' ? 'admin' : 'staff'}
              userName={userName}
              onOpenDocument={openDocumentReview}
            />}
            {screen === 'correspondence' && role === 'admin' && <AdminCorrespondencePage actorName={userName} onOpenClientPage={openAdminClientPage} />}
            {screen === 'correspondence' && role !== 'admin' && <CorrespondenceWorkspace adminStyle={false} documents={documents} questions={assistantQuestions} userName={userName} onOpen={(id) => { setSelectedId(id); setScreen('review'); }} onCreateFollowUp={(document) => { addFollowUpTask({ title: `Follow up: ${document.name}`, clientId: document.clientId, documentId: document.id, dueDate: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10), owner: userName }, userName); setNotice(`Follow-up task linked to ${document.name} was created.`); }} onReply={replyToAssistantQuestion} />}
            {screen === 'contracts' && role === 'admin' && <AdminContractsPage onOpenClientPage={openAdminClientPage} />}
            {screen === 'payroll' && role === 'admin' && <AdminPayrollPage onOpenBookkeepingReceipt={(kd) => { setBookkeepingClientKd(kd); navigateTo('bookkeeping'); }} />}
            {screen === 'payroll' && role !== 'admin' && <PayrollPanel adminStyle={false} documents={documents} drafts={payrollDrafts} approvalsEnabled={settings.payrollApprovalsEnabled} onCreateDraft={createPayrollDraft} onValidate={validatePayrollDraft} onApprove={approvePayrollDraft} />}
            {screen === 'tasks' && <AdminTasksPage realClients={realClients} />}
            {screen === 'banking' && <AdminMoneyTrackingPage adminName={userName} />}
            {screen === 'bookkeeping' && role === 'admin' && <AdminBookkeepingPage initialKd={bookkeepingClientKd} />}
            {screen === 'exports' && <PaddleOcrPanel adminStyle={role === 'admin'} realClients={realClients} />}
            {screen === 'clients' && role === 'admin' && <AdminClientsPage documents={documents} initialClientId={adminClientPageTarget} />}
            {screen === 'calendar' && role === 'admin' && <AdminCalendarPage userName={userName} onOpenClients={() => navigateTo('clients')} />}
            {screen === 'company-details' && role === 'admin' && <AdminCompanyDetailsPage actorName={userName} onOpenClient={openAdminClientPage} />}
            {screen === 'clients' && role === 'staff' && (
              <ClientsPage onOpenDocument={openDocumentReview} />
            )}
            {screen === 'admin' && (
              <AdminAdministrationPage
                documents={documents}
                initialTab={adminInitialTab}
                onNavigateToClients={() => navigateTo('clients')}
              />
            )}
          </motion.div>

          <footer className="flex flex-wrap items-center justify-between gap-2 border-t hairline pt-4 text-[11px] text-muted">
            {screen === 'bookkeeping' ? (
              <>
                <span>Client bookkeeping records and activity are loaded from the backend API.</span>
                <span>Uploaded files are accessed through the authenticated backend and Google Drive.</span>
              </>
            ) : screen === 'company-details' ? (
              <>
                <span>Company details submissions and the registered-client directory are loaded from the staff backend.</span>
                <span>Clients without a submission are clearly listed as accounts, not submissions.</span>
              </>
            ) : role === 'admin' && screen === 'correspondence' ? (
              <>
                <span>Correspondence submissions, status changes, and replies are saved through the FinTax backend.</span>
                <span>Client-uploaded letters are linked to their stored file records.</span>
              </>
            ) : role === 'admin' && screen === 'contracts' ? (
              <>
                <span>Contract submissions and review statuses are loaded from the FinTax backend.</span>
                <span>Original client uploads are read from each client’s Contracts folder.</span>
              </>
            ) : role === 'admin' && screen === 'calendar' ? (
              <>
                <span>Appointments are saved in the shared FinTax backend and sync between client and staff pages.</span>
                <span>Google Calendar synchronization is not connected.</span>
              </>
            ) : role === 'admin' && screen === 'payroll' ? (
              <>
                <span>Payroll submissions are loaded from the FinTax backend.</span>
                <span>Uploaded payroll files remain linked to the client submission.</span>
              </>
            ) : role === 'admin' && adminDataState(screen) === 'backend' ? (
              <>
                <span>Records on this page are loaded from the FinTax backend.</span>
                <span>Updates are shared after they are saved by the connected service.</span>
              </>
            ) : role === 'admin' && adminDataState(screen) === 'mixed' ? (
              <>
                <span>This page combines backend records with browser-stored workflow data.</span>
                <span>Only records confirmed by the connected service are shared across users.</span>
              </>
            ) : (
              <>
                <span>FinTax prototype · documents and monthly periods use browser IndexedDB; other demo actions are session-only</span>
                <span>Sample workflow only · do not upload real personal, payroll, or identity documents</span>
              </>
            )}
          </footer>
        </main>
      </div>
      <NavDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        items={role === 'admin' ? ADMIN_NAV : STAFF_NAV}
        screen={screen}
        onSelect={(id) => { navigateTo(id); setDrawerOpen(false); }}
        counts={{
          review: reviewDocuments.length,
          uploads: documents.filter((document) => !document.sample && Boolean(document.clientId)).length,
          tasks: followUpTasks.filter((task) => task.owner === userName && task.status === 'open').length,
          calendar: todayAppointmentCount,
          'company-details': openCompanyDetailsCount,
        }}
        userName={userName}
        roleLabel={roleLabel}
        onSignOut={onSignOut}
      />
      <BottomBar
        role={role === 'admin' ? 'admin' : 'staff'}
        screen={screen}
        onSelect={navigateTo}
        reviewCount={reviewDocuments.length}
        uploadCount={documents.filter((document) => !document.sample && Boolean(document.clientId)).length}
        taskCount={followUpTasks.filter((task) => task.owner === userName && task.status === 'open').length}
        onMore={() => setDrawerOpen(true)}
        moreActive={!['overview', 'uploads', 'review', role === 'admin' ? 'clients' : 'tasks'].includes(screen)}
        moreExpanded={drawerOpen}
      />
      {passwordDialog && <div className="fixed inset-0 z-[90] grid place-items-center bg-ink/45 p-4">
        <form role="dialog" aria-modal="true" aria-labelledby="team-pdf-password-heading" className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl sm:p-6"
          onSubmit={(event) => {
            event.preventDefault();
            const { resolve } = passwordDialog;
            setPasswordDialog(null);
            resolve(passwordDraft);
            setPasswordDraft('');
          }}>
          <h2 id="team-pdf-password-heading" className="text-lg font-semibold text-ink">Unlock this PDF</h2>
          <p className="mt-1 text-sm text-muted">{passwordDialog.fileName} is password-protected. The password is used only for this local processing attempt and is not saved.</p>
          <label htmlFor="team-pdf-password-input" className="mt-4 block text-xs font-medium text-ink">PDF password</label>
          <input id="team-pdf-password-input" type="password" autoComplete="off" autoFocus value={passwordDraft}
            onChange={(event) => setPasswordDraft(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-ink/10 bg-white px-3 text-sm text-ink" />
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={() => {
              const { resolve } = passwordDialog;
              setPasswordDialog(null);
              resolve(null);
              setPasswordDraft('');
            }}>Cancel</Button>
            <Button type="submit" variant="primary" className="min-h-11 rounded-full" disabled={!passwordDraft}>Try password</Button>
          </div>
        </form>
      </div>}
      <input ref={fileInput} type="file" multiple className="sr-only" aria-label="Choose documents to upload" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.tif,.tiff,.bmp,.xlsx,.csv,.txt,.docx,application/pdf,image/*,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={handleFileChange} />
    </div>
  );
}

function StaffSidebar({ screen, userName, reviewCount, uploadCount, questionCount, overdueTodoCount, onNavigate }: {
  screen: Screen;
  userName: string;
  reviewCount: number;
  uploadCount: number;
  questionCount: number;
  overdueTodoCount: number;
  onNavigate: (screen: Screen) => void;
}) {
  const [query, setQuery] = useState('');
  const [manageExpanded, setManageExpanded] = useState(false);
  const normalizedQuery = query.trim().toLowerCase();
  const matches = (item: typeof NAV[number]) => !normalizedQuery || item.label.toLowerCase().includes(normalizedQuery);
  const primaryItems = NAV.filter((item) => ['overview', 'uploads', 'review', 'tasks'].includes(item.id) && matches(item));
  const manageItems = NAV.filter((item) => item.group === 'manage' && item.id !== 'admin' && matches(item));
  const inboxItem = NAV.find((item) => item.id === 'correspondence');
  const showInbox = Boolean(inboxItem && matches(inboxItem));

  const renderItem = (item: typeof NAV[number]) => {
    const Icon = item.icon;
    const active = screen === item.id;
    const count = item.id === 'review' ? reviewCount
      : item.id === 'uploads' ? uploadCount
        : item.id === 'tasks' ? overdueTodoCount
          : item.id === 'correspondence' ? questionCount : 0;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onNavigate(item.id)}
        aria-current={active ? 'page' : undefined}
        className={`group flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan ${active ? 'bg-cyan/10 font-semibold text-ink' : 'text-muted hover:bg-ink/5 hover:text-ink'}`}
      >
        <Icon className={`size-[17px] shrink-0 ${active ? 'text-cyan' : 'text-muted group-hover:text-ink'}`} />
        <span className="min-w-0 flex-1 truncate">{item.id === 'overview' ? 'Dashboard' : item.id === 'uploads' ? 'Client inbox' : item.id === 'review' ? 'Review queue' : item.label}</span>
        {count > 0 && <span className={`grid min-w-5 place-items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${active ? 'bg-cyan/15 text-cyan' : 'bg-slate-100 text-slate-600'}`}>{count}</span>}
        {active && <span className="size-1.5 shrink-0 rounded-full bg-cyan" />}
      </button>
    );
  };

  return (
    <aside id="demo-navigation" className="sticky top-[88px] hidden h-[calc(100dvh-112px)] min-h-[480px] flex-col rounded-2xl border border-slate-200/80 bg-white p-3 shadow-[0_16px_40px_-32px_rgba(15,23,42,.35)] lg:flex">
      <div className="flex items-center gap-2 border-b border-slate-100 px-1 pb-3">
        <img src={(fintaxLogo as any)?.src || fintaxLogo} alt="FinTax Consulting" className="h-auto w-[104px] shrink-0 object-contain" />
        <span className="ml-auto rounded-full bg-cyan/8 px-2 py-1 text-[9px] font-semibold uppercase tracking-wide text-cyan">Staff</span>
      </div>

      <label className="mt-3 flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-slate-400 transition focus-within:border-cyan/40 focus-within:bg-white focus-within:ring-2 focus-within:ring-cyan/10">
        <Search className="size-4 shrink-0" />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search pages" aria-label="Search staff pages" className="min-w-0 flex-1 bg-transparent text-xs text-ink outline-none placeholder:text-muted" />
        {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="rounded px-1 text-[10px] text-muted hover:bg-ink/5 hover:text-ink">Clear</button>}
      </label>

      <div className="mt-4 min-h-0 flex-1 space-y-4 overflow-y-auto pe-0.5">
        <section>
          <h2 className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[.14em] text-slate-400">Workspace</h2>
          <nav aria-label="Staff workspace" className="grid gap-1">{primaryItems.map(renderItem)}</nav>
          {normalizedQuery && primaryItems.length === 0 && manageItems.length === 0 && !showInbox && <p className="px-3 py-3 text-xs text-muted">No pages match “{query}”.</p>}
        </section>

        {(manageItems.length > 0 || !normalizedQuery) && (
          <details
            className="group border-t border-slate-100 pt-3"
            open={manageExpanded || Boolean(normalizedQuery) || manageItems.some((item) => item.id === screen)}
            onToggle={(event) => setManageExpanded(event.currentTarget.open)}
          >
            <summary className="flex min-h-10 cursor-pointer list-none items-center gap-3 rounded-xl px-3 text-[13px] font-medium text-slate-600 transition hover:bg-slate-50 hover:text-ink [&::-webkit-details-marker]:hidden">
              <Settings2 className="size-[17px] shrink-0" />
              <span className="flex-1">More tools</span>
              <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" />
            </summary>
            <nav aria-label="More staff tools" className="mt-1 grid gap-1">{manageItems.map(renderItem)}</nav>
          </details>
        )}
      </div>

      {showInbox && (
        <div className="border-t border-slate-100 pt-3">
          {inboxItem && renderItem(inboxItem)}
        </div>
      )}
      <div className="mt-2 flex items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50/80 p-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-cyan/10 text-xs font-bold text-cyan">{userName.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-semibold text-ink">{userName}</span>
          <span className="block text-[10px] text-muted">Staff workspace</span>
        </span>
        <LockKeyhole className="size-3.5 shrink-0 text-slate-400" aria-label="Private demo workspace" />
      </div>
    </aside>
  );
}

function AdminSidebar({ screen, userName, reviewCount, questionCount, overdueTodoCount, todayAppointmentCount, openCompanyDetailsCount, collapsed, onToggleCollapsed, onNavigate, onSignOut }: {
  screen: Screen;
  userName: string;
  reviewCount: number;
  questionCount: number;
  overdueTodoCount: number;
  todayAppointmentCount: number;
  openCompanyDetailsCount: number;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onNavigate: (screen: Screen) => void;
  onSignOut: () => void;
}) {
  const [query, setQuery] = useState('');
  const normalizedQuery = query.trim().toLowerCase();
  const matches = (item: typeof ADMIN_NAV[number]) => collapsed || item.label.toLowerCase().includes(normalizedQuery);
  const navItems = ADMIN_NAV.filter(matches);
  const renderItems = (items: typeof ADMIN_NAV, label: string) => (
    <nav aria-label={label} className="grid gap-1">
      {items.map((item) => {
        const Icon = item.icon;
        const active = screen === item.id;
        const count = item.id === 'review' ? reviewCount
          : item.id === 'tasks' ? overdueTodoCount
            : item.id === 'correspondence' ? questionCount
              : item.id === 'calendar' ? todayAppointmentCount
                : item.id === 'company-details' ? openCompanyDetailsCount : 0;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigate(item.id)}
            aria-label={collapsed ? item.label : undefined}
            aria-current={active ? 'page' : undefined}
            title={collapsed ? item.label : undefined}
            className={`group relative flex min-h-10 w-full items-center gap-3 rounded-xl text-left text-[13px] transition-colors ${collapsed ? 'justify-center px-0' : 'px-3'} ${active ? 'bg-[#eeebf7] font-medium text-slate-900' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}
          >
            {active && <span aria-hidden className="absolute inset-y-2 start-0 w-0.5 rounded-full bg-violet-600" />}
            <Icon className={`size-4 shrink-0 ${active ? 'text-violet-700' : 'text-slate-500 group-hover:text-slate-700'}`} />
            {!collapsed && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
            {count > 0 && (
              <span className={`${collapsed ? 'absolute -end-1 -top-1' : 'ml-auto'} grid min-w-5 place-items-center rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-medium text-violet-700`}>
                {count}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <aside id="demo-navigation" className={`sticky top-[84px] hidden h-[calc(100dvh-104px)] min-h-[460px] flex-col rounded-[1.35rem] border border-white/90 bg-white/85 p-2.5 shadow-[0_20px_55px_-38px_rgba(30,41,59,.4)] backdrop-blur-xl lg:flex ${collapsed ? 'items-center' : ''}`}>
      <div className={`flex items-center ${collapsed ? 'min-h-[72px] flex-col justify-center gap-1' : 'min-h-11 gap-2 px-1'}`}>
        <img src={(fintaxLogo as any)?.src || fintaxLogo} alt="FinTax Consulting" className={`brand-logo h-auto max-w-full object-contain ${collapsed ? 'w-10' : 'w-36 flex-1'}`} />
        <button type="button" onClick={onToggleCollapsed} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed} className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900">
          <ChevronRight className={`size-4 transition-transform ${collapsed ? '' : 'rotate-180'}`} />
        </button>
      </div>

      {!collapsed && (
        <label className="mt-3 flex h-9 items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-2.5 text-slate-400 focus-within:border-violet-300 focus-within:ring-2 focus-within:ring-violet-100">
          <Search className="size-3.5 shrink-0" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search pages" aria-label="Search workspace pages" className="min-w-0 flex-1 bg-transparent text-xs text-slate-700 outline-none placeholder:text-slate-400" />
          {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="text-[10px] text-slate-500 hover:text-slate-900">Clear</button>}
        </label>
      )}

      <div className="mt-4 min-h-0 flex-1 space-y-4 overflow-y-auto px-0.5">
        {([
          { group: 'clients', label: 'Clients' },
          { group: 'app', label: 'Received from App' },
          { group: 'accounting', label: 'Accounting & OCR' },
          { group: 'admin', label: 'Administration' },
        ] as const).map((sec) => {
          const items = navItems.filter((item) => item.group === sec.group);
          if (!items.length) return null;
          return (
            <section key={sec.group}>
              {!collapsed && <h2 className="mb-1.5 px-2 text-[10px] font-medium uppercase tracking-[.12em] text-slate-400">{sec.label}</h2>}
              {renderItems(items, sec.label)}
            </section>
          );
        })}
        {!collapsed && query && navItems.length === 0 && <p className="px-2 py-4 text-xs text-slate-500">No pages match “{query}”.</p>}
      </div>

      {!collapsed && <div className="my-2 border-t border-slate-200/80" />}
      <details className={`group relative ${collapsed ? 'w-full' : ''}`}>
        <summary className={`flex min-h-12 cursor-pointer list-none items-center rounded-xl transition hover:bg-slate-100 [&::-webkit-details-marker]:hidden ${collapsed ? 'justify-center' : 'gap-2 px-1.5'}`}>
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-violet-100 text-violet-700"><Users className="size-4" /></span>
          {!collapsed && <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-medium text-slate-800">{userName}</span>
              <span className="block text-[10px] text-slate-500">{adminDataLabel(screen)}</span>
            </span>
            <ChevronRight className="size-3.5 rotate-90 text-slate-400 transition group-open:-rotate-90" />
          </>}
          {collapsed && <span className="sr-only">{userName} account menu</span>}
        </summary>
        <div className={`absolute bottom-full z-20 mb-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl ${collapsed ? 'start-full ms-2 w-52' : 'inset-x-0'}`}>
          <div className="border-b border-slate-100 px-2 pb-2 pt-1">
            <p className="truncate text-xs font-medium text-slate-800">{userName}</p>
            <p className="text-[10px] text-slate-500">{adminDataLabel(screen)}</p>
          </div>
          <button type="button" onClick={() => onNavigate('clients')} className="mt-1 flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-xs text-slate-600 hover:bg-slate-50 hover:text-slate-900"><Users className="size-3.5" />Client workspaces</button>
          <button type="button" onClick={() => onNavigate('admin')} className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-xs text-slate-600 hover:bg-slate-50 hover:text-slate-900"><Settings2 className="size-3.5" />Administration</button>
          <button type="button" onClick={onSignOut} className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-xs text-slate-600 hover:bg-rose-50 hover:text-rose-700"><LogOut className="size-3.5" />Sign out</button>
        </div>
      </details>
    </aside>
  );
}

function Overview({ role, userName, documents, tasks, questions, roleAssignments, reviewCount, reviewDocuments, approvedCount, openQuestions, onNavigate, onOpenDocument, onDeleteDocument }: { role: Exclude<DemoRole, 'client'>; userName: string; documents: DemoDocument[]; tasks: DemoFollowUpTask[]; questions: ClientAssistantQuestion[]; roleAssignments: DemoRoleAssignment[]; reviewCount: number; reviewDocuments: DemoDocument[]; approvedCount: number; openQuestions: number; onNavigate: (screen: Screen, tab?: 'monitoring' | 'clients' | 'staff' | 'drive' | 'skr03') => void; onOpenDocument: (document: DemoDocument) => void; onDeleteDocument?: (document: DemoDocument) => void }) {
  const [adminPanel, setAdminPanel] = useState<'summary' | 'workflow' | 'clients' | 'recent'>('summary');
  const recent = documents.slice(0, 4);
  const staffDocuments = documents.filter((document) => !document.sample);
  const staffTasks = tasks
    .filter((task) => task.owner === userName && task.status === 'open')
    .sort((left, right) => left.dueDate.localeCompare(right.dueDate));
  const staffClientIds = new Set(documents.map((document) => document.clientId).filter((clientId): clientId is string => Boolean(clientId)));
  const staffQuestions = questions.filter((question) =>
    question.replies.length === 0 && (role === 'admin' || staffClientIds.has(question.clientId)),
  );
  const visibleQuestionCount = role === 'admin' ? openQuestions : staffQuestions.length;
  const prioritizedReviews = [...reviewDocuments]
    .sort((left, right) => {
      const priority = (document: DemoDocument) => ['action_required', 'password_required', 'needs_information', 'rejected'].includes(document.status) ? 0
        : document.status === 'review' ? 1 : 2;
      return priority(left) - priority(right) || Date.parse(right.createdAt) - Date.parse(left.createdAt);
    })
    .slice(0, 3);
  const workflowDocuments = role === 'admin' ? documents : staffDocuments;
  const clientCounts = useMemo(() => {
    return roleAssignments.filter((assignment) => assignment.role === 'client').map((client) => {
      const clientEmail = (client.email || '').toLowerCase().trim();
      const clientName = (client.name || '').toLowerCase().trim();
      const anyC = client as any;
      const clientFolder = (anyC.client_folder || anyC.clientFolder || '').toLowerCase().trim();
      const matches = documents.filter((document) => {
        const docOwner = (document.clientId || '').toLowerCase().trim();
        const anyD = document as any;
        const docComp = (anyD.company || '').toLowerCase().trim();
        return (
          docOwner === clientEmail ||
          docOwner === client.id.toLowerCase() ||
          (clientFolder && docOwner === clientFolder) ||
          (clientName && docComp === clientName)
        );
      });
      return {
        ...client,
        count: matches.length,
        open: matches.filter((document) => ['review', 'action_required', 'needs_information', 'password_required', 'rejected'].includes(document.status)).length,
      };
    });
  }, [roleAssignments, documents]);
  const processingCount = (role === 'admin' ? documents : staffDocuments).filter((document) => document.status === 'processing').length;
  const exportReadyCount = (role === 'admin' ? documents : staffDocuments).filter((document) => document.status === 'approved'
    && ['bank_statement', 'purchase_invoice', 'sales_invoice', 'receipt', 'cash_book'].includes(document.category)).length;
  const stats = role === 'admin' ? [
    { label: 'Client accounts', value: clientCounts.length, note: 'Registered client companies', icon: Users, color: 'text-cyan', action: 'clients' as Screen, actionLabel: 'Manage clients' },
    { label: 'Staff members', value: roleAssignments.filter((assignment) => assignment.role === 'staff' && assignment.active !== false).length, note: 'Tax accountants & associates', icon: ClipboardCheck, color: 'text-cyan', action: 'admin' as Screen, actionLabel: 'Manage staff' },
    { label: 'Client uploads', value: documents.filter((document) => Boolean(document.clientId) && !document.sample).length, note: 'Encrypted document store', icon: FileText, color: 'text-cyan', action: 'uploads' as Screen, actionLabel: 'Open uploads' },
    { label: 'Pending reviews', value: documents.filter((document) => document.status === 'review').length, note: 'Awaiting staff review', icon: FileClock, color: 'text-warn', action: 'review' as Screen, actionLabel: 'Review documents' },
    { label: 'In processing', value: processingCount, note: 'OCR and intake work', icon: Clock3, color: 'text-violet', action: 'uploads' as Screen, actionLabel: 'Track intake' },
    { label: 'Completed', value: approvedCount, note: 'Approved accounting records', icon: BadgeCheck, color: 'text-green', action: 'exports' as Screen, actionLabel: 'Open OCR records' },
  ] : [
    { label: 'Assigned documents', compactLabel: 'Assigned', value: staffDocuments.length, note: 'Live client uploads', icon: FileText, color: 'text-cyan', action: 'uploads' as Screen, actionLabel: 'Open assignments' },
    { label: 'Pending reviews', compactLabel: 'Reviews', value: reviewDocuments.filter((document) => document.status === 'review').length, note: 'Waiting for review', icon: FileClock, color: 'text-warn', action: 'review' as Screen, actionLabel: 'Review documents' },
    { label: 'In progress', compactLabel: 'Processing', value: processingCount, note: 'Being processed', icon: Clock3, color: 'text-violet', action: 'documents' as Screen, actionLabel: 'Open documents' },
    { label: 'Completed', compactLabel: 'Completed', value: staffDocuments.filter((document) => document.status === 'approved').length, note: 'Approved client records', icon: BadgeCheck, color: 'text-green', action: 'exports' as Screen, actionLabel: 'Open OCR records' },
    { label: 'Open follow-ups', compactLabel: 'Follow-ups', value: staffTasks.length, note: 'Includes overdue tasks', icon: CircleAlert, color: 'text-cyan', action: 'tasks' as Screen, actionLabel: 'See follow-ups' },
    {
      label: 'Recently updated', value: staffDocuments.filter((document) => {
        const age = Date.now() - Date.parse(document.updatedAt ?? document.createdAt);
        return age >= 0 && age <= 7 * 86_400_000;
      }).length, compactLabel: 'Updated', note: 'Updated in the last 7 days', icon: CircleAlert, color: 'text-cyan', action: 'documents' as Screen, actionLabel: 'See recent updates'
    },
  ];
  return <>
    {role === 'admin' && (
      <nav className="admin-mobile-overview-tabs" aria-label="Admin overview sections">
        {([
          ['summary', 'Summary'],
          ['recent', 'Recent'],
        ] as const).map(([panel, label]) => (
          <button
            key={panel}
            type="button"
            onClick={() => setAdminPanel(panel)}
            aria-pressed={adminPanel === panel}
            className={adminPanel === panel ? 'is-active' : ''}
          >
            {label}
          </button>
        ))}
      </nav>
    )}
    {role === 'admin' && (
      <div className={`admin-mobile-overview-panel admin-mobile-summary ${adminPanel === 'summary' ? 'is-selected' : ''}`}>
        <PulseHero
          badge="FinTax · Admin demo workspace"
          description={screenDescription('overview', role)}
          reviewCount={reviewCount}
          onIntake={() => onNavigate('uploads')}
          onReview={() => onNavigate('review')}
        />
      </div>
    )}
    <section aria-label="Key figures" className={`px-1 pt-1 ${role === 'admin' ? `admin-mobile-overview-panel admin-mobile-summary ${adminPanel === 'summary' ? 'is-selected' : ''}` : 'staff-metrics'}`}>
      <StatFlow
        surface="panel"
        activeKey=""
        onSelect={(key) => {
          const s = stats[Number(key)];
          onNavigate(s.action, s.label === 'Staff members' ? 'staff' : s.label === 'Client accounts' ? 'clients' : undefined);
        }}
        items={stats.map((stat, index) => ({
          key: String(index),
          label: stat.label,
          compactLabel: 'compactLabel' in stat ? stat.compactLabel : stat.label,
          hint: stat.note,
          value: <CountUp value={stat.value} />,
          icon: stat.icon,
          from: PALETTE[index][0],
          to: PALETTE[index][1],
          actionLabel: stat.actionLabel,
        }))}
        variant={role === 'admin' ? 'sidebar' : 'staffTiles'}
      />
    </section>

    <div className={`grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5 ${role === 'admin' ? 'lg:grid-cols-2' : ''}`}>
      {role === 'admin' ? (
        <Panel className="overflow-hidden !rounded-3xl !border-slate-200 !bg-white shadow-sm">
          <div className="border-b hairline px-5 py-4">
            <p className="text-[11px] font-medium uppercase tracking-wide text-cyan">System overview</p>
            <h2 className="mt-1 font-semibold">Client portfolio & activity</h2>
            <p className="mt-1 text-xs text-muted">Current document status across registered client accounts.</p>
          </div>
          <ul className="divide-y divide-line/10">
            {clientCounts.map((client) => (
              <li key={client.id} className="flex items-center gap-3 px-5 py-3">
                <span className="grid size-8 place-items-center rounded-lg bg-cyan/8 text-cyan">
                  <Building2 className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold">{('company' in client ? (client as any).company : client.name) || client.name}</span>
                  <span className="block text-[11px] text-muted">{client.count} documents · {client.open} open items</span>
                </span>
                <Badge tone={client.open ? 'warn' : 'ok'}>{client.open ? 'In review' : 'Ready'}</Badge>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => onNavigate('clients')}
            className="w-full border-t hairline px-5 py-3 text-left text-xs font-medium text-cyan hover:bg-cyan/5 flex items-center justify-between"
          >
            <span>Open client management & credentials</span>
            <ArrowRight className="size-3.5" />
          </button>
        </Panel>
      ) : null}

      <Panel className="p-5 !rounded-3xl !border-slate-200 !bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="size-4 text-cyan" />
            <h2 className="font-semibold">{role === 'admin' ? 'System operations queue' : 'My next actions'}</h2>
          </div>
          <Badge tone={prioritizedReviews.length + staffTasks.length + staffQuestions.length ? 'warn' : 'ok'}>
            {prioritizedReviews.length + staffTasks.length + staffQuestions.length} pending
          </Badge>
        </div>
        <p className="mt-1 text-xs text-muted">
          {role === 'admin' ? 'Active review queue, client correction requests, and system tasks.' : 'Your review queue, client replies, and follow-ups in one place.'}
        </p>
        <div className="mt-4 space-y-2">
          {prioritizedReviews.map((item) => {
            const client = demoClientIdentityById(item.clientId);
            return <button key={item.id} type="button" onClick={() => onOpenDocument(item)} className="flex min-h-14 w-full items-center gap-3 rounded-xl border hairline px-3 py-2 text-left hover:border-cyan/35 hover:bg-cyan/5">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-warn/10 text-warn"><FileClock className="size-4" /></span>
              <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium">{item.name}</span><span className="mt-0.5 block truncate text-[11px] text-muted">{client?.name ?? 'Client document'} · {screenTitle('review')}</span></span>
              <ChevronRight className="size-4 shrink-0 text-muted" />
            </button>;
          })}
          {staffQuestions.slice(0, 2).map((question) => <button key={question.id} type="button" onClick={() => onNavigate('correspondence')} className="flex min-h-14 w-full items-center gap-3 rounded-xl border hairline px-3 py-2 text-left hover:border-cyan/35 hover:bg-cyan/5">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-violet/10 text-violet"><MessageSquareText className="size-4" /></span>
            <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium">{question.question}</span><span className="mt-0.5 block text-[11px] text-muted">Client question · reply needed</span></span>
            <ChevronRight className="size-4 shrink-0 text-muted" />
          </button>)}
          {staffTasks.slice(0, 2).map((task) => {
            const overdue = task.dueDate < new Date().toISOString().slice(0, 10);
            return <button key={task.id} type="button" onClick={() => onNavigate('tasks')} className="flex min-h-14 w-full items-center gap-3 rounded-xl border hairline px-3 py-2 text-left hover:border-cyan/35 hover:bg-cyan/5">
              <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${overdue ? 'bg-bad/10 text-bad' : 'bg-cyan/10 text-cyan'}`}><CalendarDays className="size-4" /></span>
              <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium">{task.title}</span><span className={`mt-0.5 block text-[11px] ${overdue ? 'text-bad' : 'text-muted'}`}>{overdue ? 'Overdue' : 'Due'} · {new Date(`${task.dueDate}T00:00:00`).toLocaleDateString()}</span></span>
              <ChevronRight className="size-4 shrink-0 text-muted" />
            </button>;
          })}
          {prioritizedReviews.length + staffQuestions.length + staffTasks.length === 0 && <div className="rounded-xl border border-dashed hairline px-4 py-5 text-center"><p className="text-sm font-medium">You’re all caught up</p><p className="mt-1 text-xs text-muted">New uploads, client replies, and follow-ups will appear here.</p><Button size="sm" className="mt-3" onClick={() => onNavigate('uploads')}>Open client uploads</Button></div>}
        </div>
        <div className="mt-4 flex flex-wrap gap-2 border-t hairline pt-3">
          <Button size="sm" variant="outline" onClick={() => onNavigate('review')}>Review queue ({reviewCount})</Button>
          <Button size="sm" variant="outline" onClick={() => onNavigate('tasks')}>All follow-ups ({staffTasks.length})</Button>
          <Button size="sm" variant="outline" onClick={() => onNavigate('correspondence')}>Client questions ({visibleQuestionCount})</Button>
        </div>
      </Panel>
    </div>

    <div className={role === 'admin' ? `admin-mobile-overview-panel admin-mobile-recent ${adminPanel === 'recent' ? 'is-selected' : ''}` : ''}><Panel className={role === 'admin' ? 'overflow-hidden !rounded-3xl !border-white/80 !bg-white/80 shadow-[0_24px_60px_-34px_rgba(60,80,140,.35)] backdrop-blur' : 'overflow-hidden'}>
      <div className="flex items-center justify-between border-b hairline px-5 py-4"><div><h2 className="font-semibold">Recent documents</h2><p className="mt-1 text-xs text-muted">Latest records in this browser demo; open a file to inspect its details.</p></div><button type="button" className="text-xs font-medium text-cyan" onClick={() => onNavigate('documents')}>View all <ArrowRight className="ml-1 inline size-3.5" /></button></div>
      {role === 'admin' && <ul className="admin-mobile-recent-list divide-y divide-line/10">
        {recent.map((item) => <li key={item.id}>
          <button type="button" onClick={() => onOpenDocument(item)} className="flex w-full min-w-0 items-center gap-2.5 px-3 py-2 text-left">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-cyan/8 text-cyan"><FileText className="size-4" /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-medium">{item.name}</span>
              <span className="mt-0.5 block truncate text-[10px] text-muted">{labelFor(item.category)} · {new Date(item.createdAt).toLocaleDateString()}</span>
              {item.deletedByRole === 'client' && (
                <span className="mt-0.5 inline-flex items-center rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                  Client deleted this
                </span>
              )}
            </span>
            {item.deletedByRole === 'client' ? (
              <span className="inline-flex shrink-0 items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">Client deleted</span>
            ) : (
              <DocStatus status={item.status} />
            )}
            <ChevronRight className="size-4 shrink-0 text-muted" />
          </button>
        </li>)}
      </ul>}
      <div className={role === 'admin' ? 'admin-mobile-recent-table' : ''}><DocumentTable documents={recent} onSelect={onOpenDocument} onDelete={onDeleteDocument} /></div>
    </Panel></div>
  </>;
}

function DocumentsPanel({ adminStyle, documents, search, onSearch, onDrop, onDragOver, onDragLeave, dragOver, category, onCategoryChange, onBrowse, uploadError, selectedId, onSelect, staffUsers, clientProfiles, onAssign, onDownload, busyIds }: {
  adminStyle: boolean;
  documents: DemoDocument[]; search: string; onSearch: (value: string) => void;
  onDrop: (event: DragEvent<HTMLDivElement>) => void; onDragOver: (event: DragEvent<HTMLDivElement>) => void;
  onDragLeave: () => void; dragOver: boolean; category: DemoCategory;
  onCategoryChange: (category: DemoCategory) => void; onBrowse: () => void;
  uploadError: string;
  selectedId: string; onSelect: (document: DemoDocument) => void; busyIds: string[];
  staffUsers: DemoRoleAssignment[];
  clientProfiles: DemoRoleAssignment[];
  onAssign: (documentId: string, staffId: string) => void;
  onDownload: (document: DemoDocument) => void;
}) {
  const uploadPanel = <Panel className={`overflow-hidden p-3 sm:p-6 ${adminStyle ? '!rounded-3xl !border-white/80 !bg-white/80 shadow-[0_24px_60px_-34px_rgba(60,80,140,.35)] backdrop-blur' : ''}`}>
    <div className="mx-auto max-w-4xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 sm:mb-5 sm:gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-cyan/10 text-cyan"><FileUp className="size-5" /></span>
          <div className="min-w-0">
            <h2 className="font-semibold">Add documents</h2>
            <p className="mt-0.5 text-xs text-muted">Choose files or drag them into the upload area.</p>
          </div>
        </div>
        <Badge className="hidden sm:inline-flex" tone="neutral">Up to {MAX_DEMO_FILE_BYTES / 1024 / 1024} MB per file</Badge>
      </div>

      <div
        className={`rounded-2xl border-2 border-dashed px-3 py-4 text-center transition-colors sm:px-6 sm:py-8 ${dragOver ? 'border-cyan bg-cyan/10 ring-4 ring-cyan/10' : 'border-line/25 bg-bg/35 hover:border-cyan/50 hover:bg-cyan/[.025]'}`}
        onDrop={onDrop}
        onDragOver={onDragOver}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onDragLeave();
        }}
      >
        <span className={`mx-auto grid size-10 place-items-center rounded-2xl transition-colors sm:size-12 ${dragOver ? 'bg-cyan text-white' : 'bg-cyan/10 text-cyan'}`}>
          <FileUp className="size-5" />
        </span>
        <h3 className="mt-2 text-sm font-semibold">{dragOver ? 'Drop files to add them' : 'Choose files from your device'}</h3>
        <p className="mx-auto mt-1 max-w-xl text-xs leading-5 text-muted">
          PDFs, invoices, statements, receipts, payslips, photos, scans, and screenshots.
        </p>
        <div className="mt-3 hidden flex-wrap justify-center gap-1.5 sm:flex" aria-label="Supported file formats">
          {['PDF · up to 200 pages', 'JPG', 'PNG', 'WebP', 'HEIC', 'TIFF', 'BMP'].map((format) => (
            <span key={format} className="rounded-full border hairline bg-bg2/70 px-2.5 py-1 text-[10px] font-medium text-muted">{format}</span>
          ))}
        </div>
        <Button className="mt-3 min-h-11 w-full px-5 sm:mt-4 sm:w-auto" icon={<Upload className="size-4" />} onClick={onBrowse}>Browse files</Button>
        <p className="mt-2 text-[10px] text-muted">Select multiple files · up to {MAX_DEMO_FILE_BYTES / 1024 / 1024} MB each</p>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(220px,.8fr)] sm:items-end">
        <label className="block text-xs font-medium">
          Document section
          <select value={category} onChange={(event) => onCategoryChange(event.target.value as DemoCategory)} className="mt-1.5 block h-11 w-full rounded-xl border hairline bg-bg/60 px-3 text-base sm:text-sm">
            {DEMO_CATEGORIES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <p className="hidden text-[10px] leading-4 text-muted sm:block sm:pb-1">
          Files remain in this browser demo. PDF text and supported image/scanned-PDF OCR are processed locally; review every extracted value. No cloud AI or server upload is used.
        </p>
      </div>
      <details className="mt-3 rounded-xl bg-bg/40 p-3 text-[10px] text-muted sm:hidden">
        <summary className="cursor-pointer font-medium">Supported formats and privacy</summary>
        <p className="mt-2 leading-4">PDF · JPG · PNG · WebP · HEIC · TIFF · BMP. Files stay in this browser demo. PDF text and supported image/scanned-PDF OCR are processed locally; review every extracted value. Nothing is sent to a server.</p>
      </details>
      {uploadError && <p role="alert" className="mt-3 rounded-xl border border-bad/20 bg-bad/5 px-3 py-2 text-xs text-bad">{uploadError}</p>}
    </div>
  </Panel>;
  const registerPanel = <Panel className="overflow-hidden">
    <div className="flex flex-wrap items-center gap-2 border-b hairline px-3 py-3 sm:gap-3 sm:px-5 sm:py-4"><div className="min-w-0 flex-1"><h2 className="font-semibold">Document register</h2><p className="mt-1 text-[11px] text-muted sm:text-xs">{documents.length} document{documents.length === 1 ? '' : 's'} in this session</p></div>
      <label className="relative min-w-0 basis-full sm:flex-1 sm:basis-48 sm:max-w-64"><span className="sr-only">Search files or category</span><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><input value={search} onChange={(event) => onSearch(event.target.value)} placeholder="Search files or category" className="h-11 w-full rounded-lg border hairline bg-bg/60 pl-9 pr-3 text-base sm:h-9 sm:text-xs" /></label>
      <Badge className="hidden sm:inline-flex"><Filter className="size-3" /> All clients</Badge>
    </div>
    <DocumentTable documents={documents} selectedId={selectedId} busyIds={busyIds} onSelect={onSelect} />
    {documents.length === 0 && <p className="p-8 text-center text-sm text-muted">No matching documents. Add files above or clear your search.</p>}
  </Panel>;
  return <div className="flex flex-col gap-5">
    <div className="order-2 md:order-1">
      <div className="md:hidden">
        <details className="overflow-hidden rounded-2xl border hairline bg-white/80">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 [&::-webkit-details-marker]:hidden">
            <span className="flex min-w-0 items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-cyan/10 text-cyan"><FileUp className="size-4" /></span><span className="min-w-0"><span className="block text-sm font-semibold">Add documents</span><span className="block truncate text-[10px] text-muted">Upload files to this browser register</span></span></span>
            <span className="shrink-0 rounded-lg bg-cyan/10 px-3 py-2 text-[11px] font-semibold text-cyan">Add files</span>
          </summary>
          <div className="border-t hairline p-3">{uploadPanel}</div>
        </details>
      </div>
      <div className="hidden md:block">{uploadPanel}</div>
    </div>
    <div className="order-1 md:order-2">{registerPanel}</div>
    {adminStyle && <>
      <div className="md:hidden order-3">
        <details className="overflow-hidden rounded-2xl border hairline bg-white/80">
          <summary className="flex min-h-12 cursor-pointer items-center justify-between px-4 text-xs font-semibold [&::-webkit-details-marker]:hidden"><span>Client document activity</span><span className="text-[10px] font-normal text-muted">{documents.filter((document) => Boolean(document.clientId)).length} uploads</span></summary>
          <div className="border-t hairline"><AdminDocumentQueue documents={documents} staffUsers={staffUsers} clientProfiles={clientProfiles} onAssign={onAssign} onDownload={onDownload} onReview={onSelect} /></div>
        </details>
      </div>
      <div className="hidden md:block order-3"><AdminDocumentQueue documents={documents} staffUsers={staffUsers} clientProfiles={clientProfiles} onAssign={onAssign} onDownload={onDownload} onReview={onSelect} /></div>
    </>}
  </div>;
}

function AdminDocumentQueue({ documents, staffUsers, clientProfiles, onAssign, onDownload, onReview }: {
  documents: DemoDocument[];
  staffUsers: DemoRoleAssignment[];
  clientProfiles: DemoRoleAssignment[];
  onAssign: (documentId: string, staffId: string) => void;
  onDownload: (document: DemoDocument) => void;
  onReview: (document: DemoDocument) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<'all' | DemoDocument['status']>('all');
  const [page, setPage] = useState(0);
  const pageSize = 8;
  const clientDocuments = documents.filter((document) => Boolean(document.clientId));
  const filtered = clientDocuments.filter((document) => statusFilter === 'all' || document.status === statusFilter);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageRows = filtered.slice(page * pageSize, (page + 1) * pageSize);
  useEffect(() => setPage(0), [statusFilter, clientDocuments.length]);
  return <Panel className="overflow-hidden">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b hairline px-4 py-4 sm:px-5">
      <div><h2 className="font-semibold">Client document activity</h2><p className="mt-1 text-xs text-muted">New client uploads sync from this browser’s shared IndexedDB.</p></div>
      <label className="text-xs font-medium">Status
        <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)} className="ml-2 h-10 rounded-xl border hairline bg-bg/50 px-3 text-sm">
          <option value="all">All statuses</option>
          <option value="processing">Processing</option>
          <option value="review">Pending review</option>
          <option value="approved">Completed</option>
          <option value="action_required">Action required</option>
          <option value="needs_information">Needs information</option>
          <option value="password_required">Password needed</option>
          <option value="rejected">Rejected</option>
        </select>
      </label>
    </div>
    {pageRows.length ? <div className="divide-y divide-line/10">
      {pageRows.map((document) => {
        const clientProfile = clientProfiles.find((profile) => profile.email === document.clientId);
        const client = clientProfile
          ? { name: clientProfile.name, email: clientProfile.email }
          : demoClientIdentityById(document.clientId);
        const staffName = staffUsers.find((staff) => staff.email === document.assignedStaffId || staff.id === document.assignedStaffId || staff.name === document.assignedStaffId)?.name
          ?? document.assignedStaffId;
        return <article key={document.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b hairline p-3 last:border-0 sm:p-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(180px,.8fr)_auto] xl:items-center">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold" title={document.name}>{document.name}</p>
            <p className="mt-1 truncate text-[11px] text-muted">{client?.name ?? 'Unassigned client'} · {client?.email ?? document.clientId ?? 'No client account'}</p>
            <p className="mt-1 truncate text-[10px] text-muted sm:text-[11px]">{new Date(document.createdAt).toLocaleString()} · {document.mime || document.file?.type || 'File type unknown'} · {formatBytes(document.sizeBytes)}</p>
          </div>
          <div className="flex flex-col items-end gap-1 xl:flex-row xl:items-center">
            <Badge className="hidden sm:inline-flex" tone="neutral">{labelFor(document.category)}</Badge>
            <DocStatus status={document.status} />
          </div>
          <label className="col-span-2 min-w-0 text-[11px] font-medium xl:col-span-1 xl:text-xs">Assigned staff
            <select value={document.assignedStaffId ?? ''} onChange={(event) => onAssign(document.id, event.target.value)} className="mt-1 h-10 w-full rounded-xl border hairline bg-bg/50 px-2 text-xs sm:px-3 sm:text-sm">
              <option value="">Unassigned</option>
              {staffUsers.map((staff) => <option key={staff.id} value={staff.id}>{staff.name}</option>)}
            </select>
            <span className="sr-only">Current assignee: {staffName ?? 'Unassigned'}</span>
          </label>
          <div className="col-span-2 flex gap-2 xl:col-span-1 xl:justify-end">
            <Button size="sm" className="min-w-0 flex-1 xl:flex-none" onClick={() => onReview(document)}>Preview / review</Button>
            <Button size="sm" className="min-w-0 flex-1 xl:flex-none" variant="outline" disabled={!document.file} onClick={() => onDownload(document)}>Download</Button>
          </div>
        </article>;
      })}
    </div> : <EmptyPanel text={clientDocuments.length ? 'No client uploads match this status.' : 'Client uploads will appear here when the client and admin workspaces share browser storage.'} />}
    <div className="flex items-center justify-between gap-3 border-t hairline px-4 py-3 text-xs text-muted sm:px-5">
      <span>{filtered.length} document{filtered.length === 1 ? '' : 's'} · Page {page + 1} of {pageCount}</span>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage((current) => Math.max(0, current - 1))}>Previous</Button>
        <Button size="sm" variant="outline" disabled={page + 1 >= pageCount} onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))}>Next</Button>
      </div>
    </div>
  </Panel>;
}

function DocumentTable({ documents, selectedId, busyIds = [], onSelect, onDelete }: { documents: DemoDocument[]; selectedId?: string; busyIds?: string[]; onSelect?: (document: DemoDocument) => void; onDelete?: (document: DemoDocument) => void }) {
  return <>
    <div className="md:hidden">
      {documents.length > 0 && <ul className="divide-y divide-line/10">{documents.map((item) => <li key={item.id}>
        <button type="button" onClick={() => onSelect?.(item)} className={`grid min-h-[72px] w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-3 py-2.5 text-left transition-colors active:bg-ink/5 ${selectedId === item.id ? 'bg-cyan/[.04]' : ''}`}>
          <span className="min-w-0"><span className="block truncate text-xs font-semibold">{item.name}</span><span className="mt-1 block truncate text-[10px] text-muted">{labelFor(item.category)} · {formatBytes(item.sizeBytes)} · {new Date(item.createdAt).toLocaleDateString()}</span></span>
          <span className="row-span-2 flex max-w-[108px] flex-col items-end gap-1"><DocStatus status={busyIds.includes(item.id) ? 'processing' : item.status} /><span className="text-[10px] text-muted">{item.confidence > 0 ? `${Math.round(item.confidence * 100)}% confidence` : 'Review details'}</span></span>
          <span className="min-w-0 truncate text-[9px] text-muted">{item.id}{item.pageCount ? ` · ${item.pageCount} pages` : ''}</span>
        </button>
      </li>)}</ul>}
    </div>
    <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[720px] text-left text-xs"><thead className="bg-bg/40 text-muted"><tr><th className="px-5 py-3 font-medium">Document</th><th className="px-4 py-3 font-medium">Category</th><th className="px-4 py-3 font-medium">Received</th><th className="px-4 py-3 font-medium">Confidence</th><th className="px-4 py-3 font-medium">Status</th><th className="px-5 py-3 text-right">Actions</th></tr></thead>
      <tbody className="divide-y divide-line/10">{documents.map((item) => <tr key={item.id} className={`hover:bg-ink/[.025] ${selectedId === item.id ? 'bg-cyan/[.04]' : ''}`}>
        <td className="px-5 py-3.5"><button type="button" className="flex items-center gap-2.5 text-left" onClick={() => onSelect?.(item)}><span className="grid size-8 place-items-center rounded-lg bg-violet/10 text-violet"><FileText className="size-4" /></span><span><span className="block max-w-52 truncate font-medium">{item.name}</span><span className="mt-0.5 block text-[10px] text-muted">{formatBytes(item.sizeBytes)} · {item.id}</span>{item.deletedByRole === 'client' && <span className="mt-1 inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">Client deleted this</span>}</span></button></td>
        <td className="px-4 py-3.5 text-muted">{labelFor(item.category)}</td><td className="px-4 py-3.5 text-muted">{new Date(item.createdAt).toLocaleDateString()}{item.pageCount ? ` · ${item.pageCount} pg` : ''}</td>
        <td className="px-4 py-3.5">{item.confidence ? `${Math.round(item.confidence * 100)}%` : '—'}</td>
        <td className="px-4 py-3.5"><span className="flex flex-col items-start gap-1">{item.deletedByRole === 'client' ? <span className="inline-flex items-center rounded-full border border-blue-300 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">Client deleted</span> : <DocStatus status={busyIds.includes(item.id) ? 'processing' : item.status} />}{busyIds.includes(item.id) && item.processingProgress ? <span className="text-[10px] text-muted">{item.processingProgress}%</span> : null}</span></td>
        <td className="px-5 py-3.5 text-right whitespace-nowrap">
          <div className="inline-flex items-center gap-2">
            <button type="button" onClick={() => onSelect?.(item)} className="inline-flex items-center gap-1 font-medium text-cyan hover:underline">Review <ChevronRight className="size-3.5" /></button>
            {onDelete && (
              <button type="button" onClick={() => onDelete(item)} className="grid size-7 place-items-center rounded-lg border hairline text-muted hover:text-rose-600 hover:border-rose-300 hover:bg-rose-50 transition" title="Delete document permanently">
                <Trash2 className="size-3.5" />
              </button>
            )}
          </div>
        </td>
      </tr>)}</tbody>
    </table></div>
  </>;
}

function ClientUploadsPanel({
  documents, adminStyle, staffUsers, clientProfiles, followUpTasks, loading, error, onOpenReview, onAssign,
}: {
  documents: DemoDocument[];
  adminStyle: boolean;
  staffUsers: DemoRoleAssignment[];
  clientProfiles: DemoRoleAssignment[];
  followUpTasks: DemoFollowUpTask[];
  loading: boolean;
  error: string;
  onOpenReview: (document: DemoDocument) => void;
  onAssign: (documentId: string, staffId: string) => void;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [page, setPage] = useState(0);
  const filterTriggerRef = useRef<HTMLButtonElement>(null);
  const filterCloseRef = useRef<HTMLButtonElement>(null);
  const filterDialogRef = useRef<HTMLElement>(null);
  const filterWasOpen = useRef(false);
  const pageSize = 10;
  const query = searchParams.get('uploadsQ') ?? '';
  const requestedClientId = searchParams.get('uploadsClient') ?? 'all';
  const requestedSection = searchParams.get('uploadsCategory') ?? 'all';
  const requestedStatus = searchParams.get('uploadsStatus') ?? 'all';
  const requestedYear = searchParams.get('uploadsYear') ?? 'all';
  const requestedMonth = searchParams.get('uploadsMonth') ?? 'all';
  const requestedWeek = searchParams.get('uploadsWeek') ?? 'all';
  const requestedRecent = (searchParams.get('uploadsRecent') ?? 'all') as RecentPreset;
  const [timelineMode, setTimelineMode] = useState<'month' | 'week'>('month');
  const [weeklyOnlyWithDocs, setWeeklyOnlyWithDocs] = useState(false);
  const [exportMonth, setExportMonth] = useState<number>(new Date().getMonth() + 1);
  const [datevCsvFiles, setDatevCsvFiles] = useState<DriveFile[]>([]);
  const [readyBookingCount, setReadyBookingCount] = useState<number | null>(null);
  const [datevExportBusy, setDatevExportBusy] = useState(false);
  const [datevExportFeedback, setDatevExportFeedback] = useState<{ type: 'success' | 'error'; message: string; filenames?: string[] } | null>(null);
  const sectionId: ClientDocumentSectionId | 'all' = CLIENT_DOCUMENT_SECTIONS.some((section) => section.id === requestedSection)
    ? requestedSection as ClientDocumentSectionId
    : 'all';
  const statusFilter: UploadStatusFilter = ['all', 'pending', 'processing', 'review', 'attention', 'completed', 'client_deleted'].includes(requestedStatus)
    ? requestedStatus as UploadStatusFilter
    : 'all';
  const updateUploadParam = (key: string, value: string, replace = false) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (!value || value === 'all') next.delete(key);
      else next.set(key, value);
      return next;
    }, { replace });
  };
  const clearFilters = () => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      ['uploadsQ', 'uploadsClient', 'uploadsCategory', 'uploadsStatus', 'uploadsYear', 'uploadsMonth', 'uploadsWeek', 'uploadsRecent'].forEach((key) => next.delete(key));
      return next;
    });
    setPage(0);
    setFilterSheetOpen(false);
  };
  const hasActiveFilters = Boolean(
    query
    || requestedClientId !== 'all'
    || sectionId !== 'all'
    || statusFilter !== 'all'
    || requestedYear !== 'all'
    || requestedMonth !== 'all'
    || requestedWeek !== 'all'
    || requestedRecent !== 'all'
  );
  const clients = new Map<string, { name: string; email: string }>();
  documents.forEach((document) => {
    if (!document.clientId) return;
    const identity = demoClientIdentityById(document.clientId)
      ?? clientProfiles.find((profile) => profile.email === document.clientId);
    clients.set(document.clientId, identity
      ? { name: identity.name, email: identity.email }
      : { name: document.clientId, email: document.clientId });
  });
  if (adminStyle) {
    clientProfiles.map((profile) => ({ name: profile.name, email: profile.email }))
      .forEach((client) => clients.set(client.email, client));
  }
  const clientRows = [...clients.entries()]
    .map(([clientId, client]) => {
      const clientDocuments = documents.filter((document) => document.clientId === clientId);
      const openTasks = followUpTasks.filter((task) =>
        task.clientId === clientId
        && task.status === 'open'
        && (!task.documentId || clientDocuments.some((document) => document.id === task.documentId)),
      );
      return {
        clientId,
        ...client,
        documents: clientDocuments,
        openTasks,
        waiting: clientDocuments.filter((item) => item.status !== 'approved').length,
        completed: clientDocuments.filter((item) => item.status === 'approved').length,
        latestUpload: clientDocuments.reduce<DemoDocument | undefined>((latest, item) =>
          !latest || Date.parse(item.createdAt) > Date.parse(latest.createdAt) ? item : latest, undefined),
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));
  const selectedClientId = clientRows.some((client) => client.clientId === requestedClientId) ? requestedClientId : 'all';
  const selectedClient = clientRows.find((client) => client.clientId === selectedClientId);
  const trackedDocuments = selectedClientId === 'all' ? documents : selectedClient?.documents ?? [];
  const reviewableDocuments = adminStyle
    ? trackedDocuments
    : trackedDocuments.filter((item) => item.clientSaved !== false);
  const processingCount = reviewableDocuments.filter((item) => item.status === 'processing').length;
  const reviewCount = reviewableDocuments.filter((item) => ['review', 'needs_information', 'action_required', 'password_required', 'rejected'].includes(item.status)).length;
  const completedCount = trackedDocuments.filter((item) => item.status === 'approved').length;

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    documents.forEach((doc) => {
      const raw = doc.fields?.documentDate || doc.createdAt;
      const d = new Date(raw);
      if (!isNaN(d.getTime())) years.add(String(d.getFullYear()));
    });
    years.add('2026');
    years.add('2025');
    return Array.from(years).sort().reverse();
  }, [documents]);

  const activeCalendarYear = requestedYear !== 'all' && !isNaN(Number(requestedYear))
    ? Number(requestedYear)
    : 2026;

  const bySection = (section: ClientDocumentSectionId | 'all') => section === 'all'
    ? trackedDocuments
    : documentsInClientSection(trackedDocuments, section);
  const visibleDocuments = bySection(sectionId).filter((item) => {
    const client = item.clientId
      ? demoClientIdentityById(item.clientId) ?? clientProfiles.find((profile) => profile.email === item.clientId)
      : undefined;
    const matchesQuery = `${item.name} ${item.clientId ?? ''} ${client?.name ?? ''} ${client?.email ?? ''} ${labelFor(item.category)} ${item.fields.counterparty} ${item.fields.reference}`
      .toLowerCase().includes(query.trim().toLowerCase());
    const isClientDeleted = item.deletedByRole === 'client';
    const matchesStatus = statusFilter === 'all'
      || (statusFilter === 'client_deleted' && isClientDeleted)
      || (statusFilter === 'pending' && !isClientDeleted && (item.clientSaved === false || ['processing', 'review', 'needs_information', 'action_required', 'password_required', 'rejected'].includes(item.status)))
      || (statusFilter === 'processing' && !isClientDeleted && item.status === 'processing')
      || (statusFilter === 'review' && !isClientDeleted && item.status === 'review')
      || (statusFilter === 'attention' && !isClientDeleted && ['needs_information', 'action_required', 'password_required', 'rejected'].includes(item.status))
      || (statusFilter === 'completed' && !isClientDeleted && item.status === 'approved');

    const dt = new Date(item.fields?.documentDate || item.createdAt);
    const mNum = !isNaN(dt.getTime()) ? dt.getMonth() + 1 : 11;
    const yNum = !isNaN(dt.getTime()) ? dt.getFullYear() : 2026;
    const itemMonthKey = `${yNum}-${String(mNum).padStart(2, '0')}`;

    const matchesYear = requestedYear === 'all' || String(yNum) === requestedYear;
    const matchesMonth = requestedMonth === 'all' || requestedMonth === itemMonthKey;

    const weekInfo = getISOWeekInfo(item.fields?.documentDate || item.createdAt);
    const matchesWeek = requestedWeek === 'all' || (weekInfo && weekInfo.weekKey === requestedWeek);
    const matchesRecent = isDateInRecentPreset(item.createdAt, requestedRecent);

    return matchesQuery && matchesStatus && matchesYear && matchesMonth && matchesWeek && matchesRecent;
  });
  const priority = (status: DemoDocument['status']) => status === 'rejected'
    ? 0
    : ['needs_information', 'action_required', 'password_required'].includes(status)
      ? 1
      : status === 'processing'
        ? 2
        : status === 'review'
          ? 3
          : 4;
  const sortedDocuments = [...visibleDocuments].sort((left, right) =>
    priority(left.status) - priority(right.status) || Date.parse(right.createdAt) - Date.parse(left.createdAt),
  );
  const pageCount = Math.max(1, Math.ceil(sortedDocuments.length / pageSize));
  const pageRows = sortedDocuments.slice(page * pageSize, (page + 1) * pageSize);
  const sectionCounts = [{ id: 'all' as const, label: 'All uploads', count: trackedDocuments.length },
  ...CLIENT_DOCUMENT_SECTIONS.map((section) => ({
    id: section.id,
    label: section.label,
    description: section.description,
    count: documentsInClientSection(trackedDocuments, section.id).length,
  }))];
  const panelClass = adminStyle ? '!rounded-3xl !border-white/80 !bg-white/90 shadow-[0_24px_60px_-34px_rgba(60,80,140,.35)]' : '';

  // Helpers for exact Given Date, Accounting Month Period, and Missing Requirements
  const formatExactDate = (iso?: string) => {
    if (!iso) return 'Date unavailable';
    try {
      const d = new Date(iso);
      if (isNaN(d.getTime())) return iso;
      return d.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  const getDocPeriodLabel = (doc: DemoDocument) => {
    const raw = doc.fields?.documentDate || doc.createdAt;
    const d = new Date(raw);
    if (isNaN(d.getTime())) return { label: '11·2026', full: 'November 2026', key: '2026-11' };
    const m = d.getMonth() + 1;
    const y = d.getFullYear();
    const shortNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return {
      label: `${String(m).padStart(2, '0')}·${y}`,
      full: `${shortNames[m - 1]} ${y}`,
      key: `${y}-${String(m).padStart(2, '0')}`,
    };
  };

  const getDocWeekLabel = (doc: DemoDocument) => {
    const info = getISOWeekInfo(doc.fields?.documentDate || doc.createdAt);
    if (!info) return { label: 'CW 48', range: 'Nov 23 – Nov 29', key: '2026-W48', full: 'CW 48 (Nov 23 – Nov 29)' };
    return {
      label: info.weekLabel,
      range: info.dateRangeLabel,
      key: info.weekKey,
      full: info.fullLabel,
    };
  };

  const handleDeleteClientDoc = async (doc: DemoDocument) => {
    const promptText = doc.deletedByRole === 'client'
      ? `Dismiss the "Client deleted this" notice for "${doc.name}" from Admin view?`
      : `Delete document "${doc.name}"? This removes it permanently from both the portal and Google Drive storage.`;
    if (!window.confirm(promptText)) {
      return;
    }
    try {
      await deleteAccountingDriveFile(doc.id, 'admin');
      useDemoDocumentsStore.getState().deleteDocument(doc.id);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fintax-drive-files-changed', {
          detail: { fileId: doc.id, action: 'delete', deletedByRole: 'admin' }
        }));
      }
    } catch (err: any) {
      alert(err?.message || 'Delete failed');
    }
  };

  const handleQuickApproveDoc = (docId: string) => {
    useDemoDocumentsStore.getState().updateDocument(docId, {
      status: 'approved',
      workflowStage: 'completed',
      validationWarnings: [],
      clientRequest: undefined,
    });
  };

  // Detailed metrics for currently selected client
  const clientDocs = selectedClient?.documents ?? [];
  const isClientActionDoc = (d: DemoDocument) => d.deletedByRole !== 'client' && ['action_required', 'needs_information', 'rejected', 'password_required'].includes(d.status);
  const clientDeletedDocs = trackedDocuments.filter((d) => d.deletedByRole === 'client');
  const actionItems = clientDocs.filter(isClientActionDoc);
  const approvedItems = clientDocs.filter((d) => d.status === 'approved');
  const totalFinancialVolume = clientDocs.reduce((acc, d) => acc + (parseFloat(d.fields?.grossAmount || '0') || 0), 0);

  const matchedAccount = DEMO_CLIENTS.find((c) => c.email === selectedClient?.email || c.name === selectedClient?.name);
  const clientAdvisorId = matchedAccount?.advisorId || '5';
  const clientAdvisorFirm = matchedAccount?.advisorFirm || 'FinTax Consulting';
  const matchedBackendClient = clientProfiles.find((c: any) =>
    c.id === selectedClient?.clientId
    || (selectedClient?.email && c.email?.toLowerCase() === selectedClient.email.toLowerCase())
    || (selectedClient?.name && c.name?.toLowerCase() === selectedClient.name.toLowerCase())
  ) as any;
  const clientFolderCode = matchedBackendClient?.client_folder
    || (selectedClient?.clientId.startsWith('07_') || selectedClient?.clientId.includes('_')
      ? selectedClient.clientId
      : (selectedClient?.email === 'fin@fintax.client' ? '07_005_fintax' : '07_002_haris'));

  const resolvedExportMonth = (() => {
    const m = requestedMonth.match(/^\d{4}-(\d{2})$/);
    return m ? Number(m[1]) : exportMonth;
  })();

  const resolvedBackendClientId = useMemo(() => {
    const matched = clientProfiles.find((c: any) =>
      (c.client_folder && c.client_folder === clientFolderCode)
      || (selectedClient?.email && c.email === selectedClient.email)
      || (selectedClient?.name && c.name === selectedClient.name)
    );
    const candidate = matched?.id || '';
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(candidate) ? candidate : '';
  }, [clientProfiles, clientFolderCode, selectedClient?.email, selectedClient?.name]);

  const loadDatevPeriodState = async (folder: string, clientId: string, yr: number, mo: number) => {
    try {
      const [csvs, bookings] = await Promise.all([
        getAccountingCsvExports(folder, yr, mo).catch(() => [] as DriveFile[]),
        clientId ? getReadyBookingsForPeriod(clientId, yr, mo).catch(() => null) : Promise.resolve(null),
      ]);
      setDatevCsvFiles(csvs);
      setReadyBookingCount(bookings ? bookings.length : null);
    } catch {
      setDatevCsvFiles([]);
    }
  };

  useEffect(() => {
    if (!selectedClient) return;
    setDatevExportFeedback(null);
    if (resolvedBackendClientId) {
      void loadDatevPeriodState(clientFolderCode, resolvedBackendClientId, activeCalendarYear, resolvedExportMonth);
      return;
    }
    getBackendClientAccounts()
      .then((accounts) => {
        const found = accounts.find((a) =>
          a.client_folder === clientFolderCode
          || (selectedClient.email && a.email === selectedClient.email)
        );
        void loadDatevPeriodState(clientFolderCode, found?.id || '', activeCalendarYear, resolvedExportMonth);
      })
      .catch(() => {
        void loadDatevPeriodState(clientFolderCode, '', activeCalendarYear, resolvedExportMonth);
      });
  }, [selectedClient?.clientId, clientFolderCode, resolvedBackendClientId, activeCalendarYear, resolvedExportMonth]);

  const handleRunDatevBatchExport = async () => {
    if (!selectedClient) return;
    setDatevExportBusy(true);
    setDatevExportFeedback(null);
    try {
      let targetClientId = resolvedBackendClientId;
      if (!targetClientId) {
        const accounts = await getBackendClientAccounts();
        const found = accounts.find((a) =>
          a.client_folder === clientFolderCode
          || (selectedClient.email && a.email === selectedClient.email)
        );
        targetClientId = found?.id || '';
      }
      if (!targetClientId) {
        throw new Error(`No backend client account UUID found for folder ${clientFolderCode}.`);
      }
      const res = await triggerDatevBatchExport({
        clientId: targetClientId,
        year: activeCalendarYear,
        month: resolvedExportMonth,
      });
      const filenames = Object.values(res.files || {}).map((p) => p.split(/[\\/]/).pop() || p);
      const count = res.row_counts?.buchungen ?? 0;
      setDatevExportFeedback({
        type: 'success',
        message: `Generated 3 DATEV EXTF CSVs (${count} booking${count === 1 ? '' : 's'}) in clientauth/${clientFolderCode}/${activeCalendarYear}/Accounting/${String(resolvedExportMonth).padStart(2, '0')}/00_CSV/`,
        filenames,
      });
      await loadDatevPeriodState(clientFolderCode, targetClientId, activeCalendarYear, resolvedExportMonth);
    } catch (err: any) {
      setDatevExportFeedback({
        type: 'error',
        message: err?.message || 'DATEV batch export failed.',
      });
    } finally {
      setDatevExportBusy(false);
    }
  };

  const CALENDAR_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const CALENDAR_MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  const monthlyTimeline = CALENDAR_MONTH_NAMES.map((mShort, idx) => {
    const mNum = idx + 1;
    const mKey = `${activeCalendarYear}-${String(mNum).padStart(2, '0')}`;
    const mLabel = `${mShort} ${activeCalendarYear}`;
    const mDocs = clientDocs.filter((d) => {
      const raw = d.fields?.documentDate || d.createdAt;
      const dt = new Date(raw);
      return !isNaN(dt.getTime()) && dt.getFullYear() === activeCalendarYear && (dt.getMonth() + 1) === mNum;
    });
    const mActions = mDocs.filter(isClientActionDoc).length;
    const mApproved = mDocs.filter((d) => d.status === 'approved').length;
    return {
      monthNum: mNum,
      monthKey: mKey,
      monthShort: mShort,
      monthFull: CALENDAR_MONTH_FULL[idx],
      monthLabel: mLabel,
      docs: mDocs,
      count: mDocs.length,
      actionsCount: mActions,
      approvedCount: mApproved,
      latestUpload: mDocs.reduce<DemoDocument | undefined>((latest, d) => (!latest || d.createdAt > latest.createdAt ? d : latest), undefined),
    };
  });

  const allWeeksInYear = useMemo(() => generateWeeksForYear(activeCalendarYear), [activeCalendarYear]);
  const weeklyTimeline = useMemo(() => {
    return allWeeksInYear.map((w) => {
      const wDocs = clientDocs.filter((d) => {
        const info = getISOWeekInfo(d.fields?.documentDate || d.createdAt);
        return info && info.weekKey === w.weekKey;
      });
      const wActions = wDocs.filter(isClientActionDoc).length;
      const wApproved = wDocs.filter((d) => d.status === 'approved').length;
      return {
        ...w,
        docs: wDocs,
        count: wDocs.length,
        actionsCount: wActions,
        approvedCount: wApproved,
        latestUpload: wDocs.reduce<DemoDocument | undefined>((latest, d) => (!latest || d.createdAt > latest.createdAt ? d : latest), undefined),
      };
    });
  }, [allWeeksInYear, clientDocs]);

  const displayedWeeklyTimeline = useMemo(() => {
    if (!weeklyOnlyWithDocs) return weeklyTimeline;
    const withDocs = weeklyTimeline.filter((w) => w.count > 0);
    return withDocs.length > 0 ? withDocs : weeklyTimeline;
  }, [weeklyTimeline, weeklyOnlyWithDocs]);

  const availableWeeksList = useMemo(() => {
    const weekMap = new Map<string, string>();
    trackedDocuments.forEach((doc) => {
      const info = getISOWeekInfo(doc.fields?.documentDate || doc.createdAt);
      if (info && !weekMap.has(info.weekKey)) {
        weekMap.set(info.weekKey, info.fullLabel);
      }
    });
    weeklyTimeline.filter((w) => w.count > 0).forEach((w) => {
      if (!weekMap.has(w.weekKey)) {
        weekMap.set(w.weekKey, `${w.weekLabel} (${w.dateRangeLabel})`);
      }
    });
    return Array.from(weekMap.entries()).map(([key, label]) => ({ key, label }));
  }, [trackedDocuments, weeklyTimeline]);

  useEffect(() => {
    setPage(0);
  }, [query, selectedClientId, sectionId, statusFilter, requestedYear, requestedMonth, requestedWeek, requestedRecent]);

  useEffect(() => {
    if (!filterSheetOpen) return;
    const scrollContainer = document.querySelector<HTMLElement>('.workspace-shell');
    const previousOverflow = scrollContainer?.style.overflowY;
    if (scrollContainer) scrollContainer.style.overflowY = 'hidden';
    const dialog = filterDialogRef.current;
    const focusFrame = window.requestAnimationFrame(() => filterCloseRef.current?.focus());
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFilterSheetOpen(false);
      if (event.key !== 'Tab' || !dialog) return;
      const focusable = [...dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      window.removeEventListener('keydown', closeOnEscape);
      if (scrollContainer && previousOverflow !== undefined) scrollContainer.style.overflowY = previousOverflow;
    };
  }, [filterSheetOpen]);

  useEffect(() => {
    if (filterSheetOpen) {
      filterWasOpen.current = true;
    } else if (filterWasOpen.current) {
      filterWasOpen.current = false;
      filterTriggerRef.current?.focus();
    }
  }, [filterSheetOpen]);

  useEffect(() => {
    if (page >= pageCount) setPage(Math.max(0, pageCount - 1));
  }, [page, pageCount]);

  if (error) {
    return <Panel className={panelClass}><ErrorState message={`Shared browser storage could not be loaded: ${error}`} /></Panel>;
  }

  if (loading) {
    return <div className="mx-auto w-full max-w-[1280px] space-y-4" aria-label="Loading client uploads">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">{[0, 1, 2].map((item) => <Skeleton key={item} className="h-24 rounded-xl" />)}</div>
      <Skeleton className="h-36 rounded-xl" />
      <Skeleton className="h-80 rounded-xl" />
    </div>;
  }

  return <div className="mx-auto w-full max-w-[1280px] space-y-4 sm:space-y-5">
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      <UploadMetric adminStyle={adminStyle} title="Documents received" mobileTitle="Received" value={trackedDocuments.length} caption="All client files" icon={FileText} active={statusFilter === 'all'} onClick={() => updateUploadParam('uploadsStatus', 'all')} />
      <UploadMetric adminStyle={adminStyle} title="Awaiting review" mobileTitle="Review" value={reviewCount + processingCount} caption="Needs a next step" icon={ClipboardCheck} active={statusFilter === 'pending'} onClick={() => updateUploadParam('uploadsStatus', 'pending')} />
      <UploadMetric adminStyle={adminStyle} title="Completed" mobileTitle="Done" value={completedCount} caption="Approved documents" icon={CheckCircle2} active={statusFilter === 'completed'} onClick={() => updateUploadParam('uploadsStatus', 'completed')} />
    </div>
    <Panel className={`overflow-hidden ${panelClass}`}>
      <div className="flex flex-col items-stretch justify-between gap-3 border-b hairline px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
        <div><h2 className="text-base font-semibold">Track individual clients</h2><p className="mt-1 text-sm text-muted">Select a client to see their uploads, progress, and open follow-ups.</p></div>
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-ink/80">Client
          <select aria-label="Select client to track" value={selectedClientId} onChange={(event) => updateUploadParam('uploadsClient', event.target.value)} className="h-11 min-w-0 flex-1 rounded-xl border hairline bg-bg2 px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan sm:max-w-[min(60vw,280px)]">
            <option value="all">All clients</option>
            {clientRows.map((client) => <option key={client.clientId} value={client.clientId}>{client.name} · {client.email}</option>)}
          </select>
        </label>
      </div>
      <div className="hidden gap-2 p-3 md:grid md:grid-cols-2 md:p-4 xl:grid-cols-3" aria-label="Client accounts">
        {clientRows.map((client) => <button key={client.clientId} type="button" aria-pressed={selectedClientId === client.clientId} onClick={() => updateUploadParam('uploadsClient', selectedClientId === client.clientId ? 'all' : client.clientId)} className={`min-h-[88px] min-w-[230px] snap-start rounded-xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan sm:min-w-0 ${selectedClientId === client.clientId ? 'border-cyan bg-cyan/5 ring-1 ring-cyan/25' : 'border-line/20 bg-bg2 hover:bg-ink/5'}`}>
          <span className="flex items-start gap-2"><Building2 className="mt-0.5 size-4 shrink-0 text-cyan" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-ink">{client.name}</span><span className="mt-0.5 block truncate text-xs text-muted">{client.email}</span></span>{selectedClientId === client.clientId ? <CheckCircle2 aria-label="Selected client" className="size-4 shrink-0 text-cyan" /> : <ChevronRight className="size-4 shrink-0 text-muted" />}</span>
          <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted"><span>{client.documents.length} files</span><span>{client.waiting} open</span><span>{client.openTasks.length} follow-ups</span></span>
        </button>)}
        {!clientRows.length && <p className="col-span-full px-3 py-5 text-center text-sm text-muted">Client records will appear here when uploads or client profiles are available to this account.</p>}
      </div>
    </Panel>
    {selectedClient && <Panel className={`overflow-hidden ${panelClass} space-y-5 p-4 sm:p-6`}>
      {/* 1. COMPREHENSIVE CLIENT INTELLIGENCE & COMPLIANCE HEADER */}
      <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-50 via-white to-sky-50/40 p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#0B7F99] text-white font-black text-lg shadow-sm">
              {selectedClient.name.slice(0, 2).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#0B7F99] bg-[#0B7F99]/10 px-2 py-0.5 rounded-md">
                  Active Client Mandate
                </span>
                <span className="inline-flex items-center gap-1 rounded-md bg-white border border-slate-300 px-2 py-0.5 text-[10px] font-bold text-slate-800 shadow-2xs">
                  📁 Folder: {clientFolderCode}
                </span>
                <span className="inline-flex items-center gap-1 rounded-md bg-white border border-slate-300 px-2 py-0.5 text-[10px] font-bold text-slate-800 shadow-2xs">
                  👤 Advisor ID: {clientAdvisorId} ({clientAdvisorFirm})
                </span>
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-300 text-amber-900 px-2 py-0.5 text-[10px] font-bold">
                  🇩🇪 DATEV SKR03 · § 14 UStG
                </span>
              </div>

              <h2 className="mt-1.5 truncate text-xl font-black text-slate-900 tracking-tight" title={selectedClient.name}>
                {selectedClient.name}
              </h2>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                Primary Contact: <strong className="text-slate-800">{selectedClient.email}</strong> · Cloud: <span className="text-slate-700 font-mono text-[11px]">/clientauth/{clientFolderCode}/2026/</span>
              </p>
            </div>
          </div>

          {/* Real-time Status Badge */}
          <div className="flex items-center gap-3 shrink-0 self-start lg:self-center">
            {actionItems.length > 0 ? (
              <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-rose-900 shadow-2xs">
                <span className="size-2.5 rounded-full bg-rose-600 animate-pulse" />
                <div className="text-left">
                  <p className="text-xs font-black">{actionItems.length} Actions Required</p>
                  <p className="text-[10px] text-rose-700 font-medium">Re-upload or staff review needed</p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-emerald-900 shadow-2xs">
                <CheckCircle2 className="size-4 text-emerald-600" />
                <div className="text-left">
                  <p className="text-xs font-black">All Up to Date</p>
                  <p className="text-[10px] text-emerald-700 font-medium">All {clientDocs.length} files approved & ready</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Client KPI Row */}
        <div className="mt-4 pt-3.5 border-t border-slate-200/80 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-xl bg-white border border-slate-200/90 p-2.5">
            <span className="block text-[10px] font-semibold text-slate-500 uppercase">Documents Given</span>
            <span className="block text-lg font-black text-slate-900 mt-0.5">{clientDocs.length} files</span>
          </div>
          <div className="rounded-xl bg-white border border-slate-200/90 p-2.5">
            <span className="block text-[10px] font-semibold text-rose-600 uppercase">Needs Attention</span>
            <span className="block text-lg font-black text-rose-700 mt-0.5">{actionItems.length} open</span>
          </div>
          <div className="rounded-xl bg-white border border-slate-200/90 p-2.5">
            <span className="block text-[10px] font-semibold text-emerald-600 uppercase">Approved CSV</span>
            <span className="block text-lg font-black text-emerald-700 mt-0.5">{approvedItems.length} done</span>
          </div>
          <div className="rounded-xl bg-white border border-slate-200/90 p-2.5">
            <span className="block text-[10px] font-semibold text-slate-500 uppercase">Total Volume</span>
            <span className="block text-lg font-black text-slate-900 mt-0.5">
              {totalFinancialVolume.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })}
            </span>
          </div>
        </div>

        {/* DATEV Batch Export to Google Drive 00_CSV */}
        <div className="mt-4 rounded-xl border border-indigo-200/80 bg-white/95 p-3.5 shadow-2xs space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                  <FileSpreadsheet className="size-4 text-emerald-600" />
                  DATEV EXTF Batch Export (00_CSV)
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                  clientauth/{clientFolderCode}/{activeCalendarYear}/Accounting/{String(resolvedExportMonth).padStart(2, '0')}/00_CSV
                </span>
                {readyBookingCount !== null && (
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${readyBookingCount > 0 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600'
                    }`}>
                    {readyBookingCount} ready_for_export
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                PDF uploads stage receipts in DB with 0 CSVs. Export creates 3 synchronized EXTF CSVs (Buchungen, Personenkonten, Sachkonten) for unexported period items.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <select
                aria-label="DATEV Export Month"
                value={resolvedExportMonth}
                onChange={(e) => {
                  const mo = Number(e.target.value);
                  setExportMonth(mo);
                  if (requestedMonth !== 'all') {
                    updateUploadParam('uploadsMonth', `${activeCalendarYear}-${String(mo).padStart(2, '0')}`);
                  }
                }}
                className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-[#0B7F99]"
              >
                {CALENDAR_MONTH_NAMES.map((mName, idx) => (
                  <option key={mName} value={idx + 1}>
                    {String(idx + 1).padStart(2, '0')} · {mName} {activeCalendarYear}
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                variant="primary"
                loading={datevExportBusy}
                disabled={datevExportBusy}
                icon={!datevExportBusy ? <FileSpreadsheet className="size-3.5" /> : undefined}
                onClick={handleRunDatevBatchExport}
                className="rounded-xl text-xs font-bold bg-[#0B7F99] text-white hover:bg-[#096980]"
              >
                {datevExportBusy ? 'Exporting 3 CSVs…' : 'Export 3 DATEV CSVs → 00_CSV'}
              </Button>
            </div>
          </div>

          {datevExportFeedback && (
            <div className={`rounded-lg border px-3 py-2 text-xs ${datevExportFeedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
              }`}>
              <p className="font-semibold">{datevExportFeedback.message}</p>
              {datevExportFeedback.filenames && datevExportFeedback.filenames.length > 0 && (
                <p className="mt-1 font-mono text-[10px]">{datevExportFeedback.filenames.join(' · ')}</p>
              )}
            </div>
          )}

          {datevCsvFiles.length > 0 && (
            <div className="border-t border-slate-100 pt-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Generated 00_CSV Triplets ({datevCsvFiles.length} file{datevCsvFiles.length === 1 ? '' : 's'})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {datevCsvFiles.map((csvFile) => (
                  <a
                    key={csvFile.id}
                    href={driveFileContentUrl(csvFile.id, true)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-mono text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 transition"
                    title="Download DATEV EXTF CSV"
                  >
                    <Download className="size-3 text-emerald-600 shrink-0" />
                    <span>{csvFile.filename}</span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 2. TIMELINE MATRIX: Monthly Accounting Periods OR Weekly Batches (CW / KW) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <CalendarDays className="size-4 text-[#0B7F99]" />
              <span>
                {timelineMode === 'month'
                  ? `Documents Given by Monthly Accounting Period (${activeCalendarYear})`
                  : `Documents Given by Weekly Intake Batches (${activeCalendarYear})`}
              </span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {timelineMode === 'month'
                ? 'Timeline across the 12 calendar months. Click any month card to filter document register.'
                : 'Timeline grouped week-wise (CW / KW). Click any weekly batch card to isolate document submissions.'}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* View Mode Toggle: Monthly vs Weekly */}
            <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200/80">
              <button
                type="button"
                onClick={() => {
                  setTimelineMode('month');
                  updateUploadParam('uploadsWeek', 'all');
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-lg transition-all ${timelineMode === 'month'
                  ? 'bg-white text-[#0B7F99] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                <Calendar className="size-3.5" />
                <span>Monthly (12 Mo)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTimelineMode('week');
                  updateUploadParam('uploadsMonth', 'all');
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-lg transition-all ${timelineMode === 'week'
                  ? 'bg-white text-[#0B7F99] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                <Clock3 className="size-3.5" />
                <span>Weekly (CW / KW)</span>
              </button>
            </div>

            {/* Year Selector */}
            <select
              aria-label="Filter timeline year"
              value={requestedYear}
              onChange={(e) => updateUploadParam('uploadsYear', e.target.value)}
              className="h-8 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-[#0B7F99]"
            >
              <option value="all">All Years</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>{yr}</option>
              ))}
            </select>

            {timelineMode === 'week' && (
              <button
                type="button"
                onClick={() => setWeeklyOnlyWithDocs((prev) => !prev)}
                className={`h-8 px-2.5 rounded-xl border text-xs font-bold transition ${weeklyOnlyWithDocs
                  ? 'border-[#0B7F99] bg-sky-50 text-[#0B7F99]'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
              >
                {weeklyOnlyWithDocs ? 'Active Weeks Only' : 'All 52 Weeks'}
              </button>
            )}

            {(requestedMonth !== 'all' || requestedWeek !== 'all' || requestedYear !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  updateUploadParam('uploadsMonth', 'all');
                  updateUploadParam('uploadsWeek', 'all');
                  updateUploadParam('uploadsYear', 'all');
                }}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#0B7F99] hover:underline"
              >
                <X className="size-3" /> Reset Timeline
              </button>
            )}
          </div>
        </div>

        {/* Recently Uploaded Quick Filter Chips */}
        <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-100">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-1">
            Recently Uploaded:
          </span>
          {[
            { id: 'all', label: 'All Time' },
            { id: '24h', label: '⚡ Last 24 Hours' },
            { id: '7d', label: '🔥 Last 7 Days' },
            { id: '30d', label: '🗓️ Last 30 Days' },
          ].map((chip) => {
            const isSelected = requestedRecent === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => updateUploadParam('uploadsRecent', isSelected && chip.id !== 'all' ? 'all' : chip.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${isSelected
                  ? 'bg-[#0B7F99] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80 border border-slate-200/60'
                  }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {/* Horizontal Scroll Timeline Cards */}
        {timelineMode === 'month' ? (
          <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-thin snap-x touch-pan-x">
            <button
              type="button"
              onClick={() => updateUploadParam('uploadsMonth', 'all')}
              className={`shrink-0 rounded-xl border p-2.5 text-left min-w-[110px] snap-start transition-all cursor-pointer ${requestedMonth === 'all'
                ? 'border-[#0B7F99] bg-[#0B7F99]/10 ring-2 ring-[#0B7F99]/20'
                : 'border-slate-200 hover:bg-slate-50'
                }`}
            >
              <span className="block text-[11px] font-bold text-slate-800">All Months</span>
              <span className="block text-sm font-black text-slate-900 mt-0.5">{clientDocs.length} files</span>
              <span className="block text-[10px] text-slate-500 mt-0.5">
                {actionItems.length > 0 ? `${actionItems.length} need action` : 'All approved'}
              </span>
            </button>

            {monthlyTimeline.map((m) => {
              const isSelected = requestedMonth === m.monthKey;
              return (
                <button
                  key={m.monthKey}
                  type="button"
                  onClick={() => updateUploadParam('uploadsMonth', isSelected ? 'all' : m.monthKey)}
                  className={`shrink-0 rounded-xl border p-2.5 text-left min-w-[125px] snap-start transition-all cursor-pointer ${isSelected
                    ? 'border-[#0B7F99] bg-[#0B7F99]/10 ring-2 ring-[#0B7F99]/20'
                    : m.actionsCount > 0
                      ? 'border-rose-300 bg-rose-50/40 hover:bg-rose-50'
                      : m.count > 0
                        ? 'border-emerald-200 bg-emerald-50/30 hover:bg-emerald-50'
                        : 'border-slate-200/80 bg-slate-50/50 hover:bg-slate-100/70'
                    }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold text-slate-900">{m.monthLabel}</span>
                    {m.actionsCount > 0 ? (
                      <span className="size-2 rounded-full bg-rose-500 animate-pulse" />
                    ) : m.count > 0 ? (
                      <span className="size-2 rounded-full bg-emerald-500" />
                    ) : null}
                  </div>
                  <span className="block text-sm font-black text-slate-900 mt-0.5">
                    {m.count} {m.count === 1 ? 'file' : 'files'}
                  </span>
                  <span className="block text-[10px] mt-0.5 font-medium truncate">
                    {m.actionsCount > 0 ? (
                      <span className="text-rose-700 font-bold">{m.actionsCount} need action</span>
                    ) : m.count > 0 ? (
                      <span className="text-emerald-700">✓ All approved</span>
                    ) : (
                      <span className="text-slate-400">No uploads</span>
                    )}
                  </span>
                  {m.latestUpload && (
                    <span className="block text-[9px] text-slate-500 mt-1 truncate border-t border-slate-200/50 pt-1">
                      Given: {formatExactDate(m.latestUpload.createdAt).split(',')[0]}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-thin snap-x touch-pan-x">
            <button
              type="button"
              onClick={() => updateUploadParam('uploadsWeek', 'all')}
              className={`shrink-0 rounded-xl border p-2.5 text-left min-w-[120px] snap-start transition-all cursor-pointer ${requestedWeek === 'all'
                ? 'border-[#0B7F99] bg-[#0B7F99]/10 ring-2 ring-[#0B7F99]/20'
                : 'border-slate-200 hover:bg-slate-50'
                }`}
            >
              <span className="block text-[11px] font-bold text-slate-800">All Weeks</span>
              <span className="block text-sm font-black text-slate-900 mt-0.5">{clientDocs.length} files</span>
              <span className="block text-[10px] text-slate-500 mt-0.5">
                {actionItems.length > 0 ? `${actionItems.length} need action` : 'All approved'}
              </span>
            </button>

            {displayedWeeklyTimeline.map((w) => {
              const isSelected = requestedWeek === w.weekKey;
              return (
                <button
                  key={w.weekKey}
                  type="button"
                  onClick={() => updateUploadParam('uploadsWeek', isSelected ? 'all' : w.weekKey)}
                  className={`shrink-0 rounded-xl border p-2.5 text-left min-w-[145px] snap-start transition-all cursor-pointer ${isSelected
                    ? 'border-[#0B7F99] bg-[#0B7F99]/10 ring-2 ring-[#0B7F99]/20'
                    : w.actionsCount > 0
                      ? 'border-rose-300 bg-rose-50/40 hover:bg-rose-50'
                      : w.count > 0
                        ? 'border-indigo-200 bg-indigo-50/30 hover:bg-indigo-50'
                        : 'border-slate-200/80 bg-slate-50/50 hover:bg-slate-100/70'
                    }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold text-slate-900">{w.weekLabel}</span>
                    {w.actionsCount > 0 ? (
                      <span className="size-2 rounded-full bg-rose-500 animate-pulse" />
                    ) : w.count > 0 ? (
                      <span className="size-2 rounded-full bg-indigo-500" />
                    ) : null}
                  </div>
                  <span className="block text-[10px] text-slate-500 font-medium">{w.dateRangeLabel}</span>
                  <span className="block text-sm font-black text-slate-900 mt-1">
                    {w.count} {w.count === 1 ? 'file' : 'files'}
                  </span>
                  <span className="block text-[10px] mt-0.5 font-medium truncate">
                    {w.actionsCount > 0 ? (
                      <span className="text-rose-700 font-bold">{w.actionsCount} need action</span>
                    ) : w.count > 0 ? (
                      <span className="text-indigo-700">✓ All approved</span>
                    ) : (
                      <span className="text-slate-400">No uploads</span>
                    )}
                  </span>
                  {w.latestUpload && (
                    <span className="block text-[9px] text-slate-500 mt-1 truncate border-t border-slate-200/50 pt-1">
                      Given: {formatExactDate(w.latestUpload.createdAt).split(',')[0]}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. HIGH PRIORITY ACTION CENTER (Only shown when wrong-category or action-required documents exist) */}
      {actionItems.length > 0 && (
        <div className="rounded-2xl border-2 border-rose-300 bg-rose-50/40 p-4 sm:p-5 shadow-xs space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-rose-200 pb-2.5">
            <div>
              <h3 className="text-sm font-black text-rose-950 uppercase tracking-wide flex items-center gap-2">
                <AlertCircle className="size-4 text-rose-600" />
                <span>Action Items & Requirements Follow-up ({actionItems.length} items needing attention)</span>
              </h3>
              <p className="text-xs text-rose-800 mt-0.5">
                These documents require immediate attention, missing field re-upload, or accountant review before Agenda CSV export.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 text-white px-2.5 py-0.5 text-xs font-bold shrink-0 self-start sm:self-center">
              Requires Staff / Client Action
            </span>
          </div>

          <div className="grid gap-3">
            {actionItems.map((item) => {
              const period = getDocPeriodLabel(item);
              const rawWarn = item.clientRequest?.reason || item.validationWarnings?.[0] || item.note;
              const parsed = parseWarningIssues(rawWarn);

              return (
                <div key={item.id} className="rounded-xl border border-rose-200 bg-white p-3.5 shadow-2xs space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-rose-100 text-rose-700 font-bold">
                        <AlertTriangle className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-bold text-sm text-slate-900 truncate" title={item.name}>
                            {item.name}
                          </p>
                          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 text-slate-800 px-2 py-0.5 text-[10px] font-bold">
                            🏷️ {labelFor(item.category)}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-md bg-sky-100 text-sky-800 px-2 py-0.5 text-[10px] font-bold">
                            📅 Period: {period.full} ({period.label})
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Given on: <strong>{formatExactDate(item.createdAt)}</strong> · Size: {formatBytes(item.sizeBytes)}
                          {item.fields.reference && <> · Ref: <strong>{item.fields.reference}</strong></>}
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-800 border border-rose-300 px-2.5 py-0.5 text-[11px] font-bold shrink-0 self-start sm:self-center">
                      {item.status === 'review' ? 'Staff Review Needed' : 'Client Action Required'}
                    </span>
                  </div>

                  {/* Specific Action Needed Breakdown */}
                  <div className="rounded-lg bg-rose-50/70 border border-rose-200 p-2.5 text-xs space-y-1.5">
                    <div className="flex items-start gap-1.5">
                      <span className="text-[10px] font-black uppercase tracking-wider text-rose-800 bg-rose-200/60 px-1.5 py-0.5 rounded">
                        Required Action:
                      </span>
                      <p className="font-semibold text-rose-950 flex-1">
                        {parsed.cleanMessage || 'Document review and tax verification needed.'}
                      </p>
                    </div>

                    {parsed.missingFields.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-[10px] font-bold text-rose-900">Missing Mandatory Accounting Fields (§ 14 UStG):</span>
                        {parsed.missingFields.map((f, fIdx) => (
                          <span key={fIdx} className="inline-flex items-center gap-1 rounded-md bg-white border border-rose-300 text-rose-700 px-2 py-0.5 text-[10px] font-bold shadow-2xs">
                            <span className="size-1.5 rounded-full bg-rose-600 animate-pulse" />
                            Missing: {f}
                          </span>
                        ))}
                      </div>
                    )}

                    {parsed.isLowQuality && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 text-amber-900 px-2 py-0.5 text-[10px] font-bold">
                        ⚠️ Low Resolution: Please request a sharp scan (≥ 300 DPI)
                      </span>
                    )}

                    {(item.fields.grossAmount || item.fields.counterparty) && (
                      <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-rose-200/50 text-[11px] text-slate-700 font-medium">
                        {item.fields.counterparty && <span>Vendor: <strong>{item.fields.counterparty}</strong></span>}
                        {item.fields.grossAmount && <span>Gross: <strong className="text-slate-900">{item.fields.grossAmount} {item.currency || 'EUR'}</strong></span>}
                        {item.fields.netAmount && <span>Net: <strong>{item.fields.netAmount} {item.currency || 'EUR'}</strong></span>}
                        {item.fields.vatAmount && <span>VAT ({item.fields.vatRate || '19'}%): <strong>{item.fields.vatAmount} {item.currency || 'EUR'}</strong></span>}
                      </div>
                    )}
                  </div>

                  {/* Direct Action Buttons */}
                  <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => onOpenReview(item)}
                        className="bg-[#0B7F99] hover:bg-[#096B82] text-white font-bold text-xs rounded-xl shadow-xs"
                      >
                        ⚡ Process & Review Document
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleQuickApproveDoc(item.id)}
                        className="text-emerald-700 border-emerald-300 hover:bg-emerald-50 font-bold text-xs rounded-xl"
                      >
                        ✓ Quick Approve
                      </Button>
                    </div>

                    {adminStyle && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleDeleteClientDoc(item)}
                        className="text-rose-600 border-rose-200 hover:bg-rose-50 hover:border-rose-300 font-bold text-xs rounded-xl"
                      >
                        <Trash2 className="size-3.5 mr-1" /> Delete
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. FUNCTIONAL DOCUMENT CATEGORIES (Quick Filter) */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Functional Document Areas</h3>
          <span className="text-[11px] text-slate-500">Filter documents below by area</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CLIENT_DOCUMENT_SECTIONS.map((section) => {
            const count = documentsInClientSection(selectedClient.documents, section.id).length;
            const isSelected = sectionId === section.id;
            return (
              <button
                key={section.id}
                type="button"
                onClick={() => updateUploadParam('uploadsCategory', isSelected ? 'all' : section.id)}
                className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${isSelected ? 'border-[#0B7F99] bg-[#0B7F99]/10 ring-2 ring-[#0B7F99]/20' : 'border-slate-200 bg-white hover:bg-slate-50 shadow-2xs'
                  }`}
              >
                <span className="block truncate text-[11px] font-bold text-slate-700">{section.label}</span>
                <span className="mt-1 block text-lg font-black text-slate-900">{count} files</span>
                <span className="mt-0.5 block line-clamp-1 text-[10px] text-slate-500">{section.description}</span>
              </button>
            );
          })}
        </div>
      </div>
    </Panel>}
    <Panel className={`overflow-hidden ${panelClass}`}>
      <div className="border-b hairline px-4 py-3.5 sm:px-5">
        <h2 className="text-base font-semibold">Client uploads</h2><p className="mt-1 text-sm text-muted">New uploads appear as soon as received. Staff review starts after the client reviews and saves the document details.</p>
      </div>
      <div className="border-b hairline bg-bg2/95 px-3 py-3 backdrop-blur sm:px-4 lg:px-5 space-y-2.5">
        {/* Tier 1: Search bar, Status dropdown, Mobile Filter button & Clear filters */}
        <div className="flex items-center gap-2 lg:gap-3 flex-wrap">
          <label className="relative block flex-1 min-w-[160px] max-w-sm">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input
              aria-label="Search client uploads"
              value={query}
              onChange={(event) => updateUploadParam('uploadsQ', event.target.value, true)}
              placeholder="Search client, file, reference..."
              className="h-10 ps-9 text-xs placeholder:text-muted focus-visible:ring-2 focus-visible:ring-cyan/30"
            />
          </label>

          <label className="sr-only" htmlFor="client-upload-status-filter">Filter uploads by status</label>
          <select
            id="client-upload-status-filter"
            value={statusFilter}
            onChange={(event) => updateUploadParam('uploadsStatus', event.target.value)}
            className="hidden h-10 min-w-36 rounded-xl border hairline bg-bg2 px-3 text-xs font-semibold text-ink focus-visible:outline-2 focus-visible:outline-cyan sm:block"
          >
            <option value="all">All statuses</option>
            <option value="pending">Awaiting next step</option>
            <option value="processing">Processing</option>
            <option value="review">Ready for review</option>
            <option value="attention">Needs attention</option>
            <option value="completed">Completed</option>
            <option value="client_deleted">Client deleted</option>
          </select>

          <button
            ref={filterTriggerRef}
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            aria-label={`Open upload filters${hasActiveFilters ? ', filters active' : ''}`}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border hairline bg-bg2 px-3 text-xs font-bold text-ink focus-visible:outline-2 focus-visible:outline-cyan lg:hidden"
          >
            <Filter className="size-4" />
            <span>Filters</span>
            {hasActiveFilters && <span className="size-2 rounded-full bg-cyan" />}
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="h-10 shrink-0 rounded-xl px-2.5 text-xs font-bold text-rose-600 hover:bg-rose-50 transition inline-flex items-center ml-auto"
            >
              Clear filters
            </button>
          )}
        </div>

        {/* Tier 2: Responsive Category Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto justify-start no-scrollbar py-0.5 select-none touch-pan-x" role="tablist" aria-label="Filter uploads by client section">
          <UploadCategoryChips sections={sectionCounts} selected={sectionId} onSelect={(value) => updateUploadParam('uploadsCategory', value)} />
        </div>

        {sectionId !== 'all' && <p className="text-xs leading-4 text-muted">{CLIENT_DOCUMENT_SECTIONS.find((section) => section.id === sectionId)?.description}</p>}

        {/* Tier 3 (Desktop): Year, Month, Week, Recency Dropdowns Ribbon */}
        <div className="hidden lg:flex items-center gap-2 pt-1 border-t hairline/60 flex-wrap">
          <span className="text-[11px] font-bold text-muted uppercase tracking-wider mr-1 shrink-0">Intake period:</span>

          {/* Year Filter */}
          <select
            id="client-upload-year-filter"
            value={requestedYear}
            onChange={(event) => updateUploadParam('uploadsYear', event.target.value)}
            className="h-8 rounded-lg border hairline bg-bg2 px-2.5 text-xs font-semibold text-ink focus-visible:outline-2 focus-visible:outline-cyan"
          >
            <option value="all">All years</option>
            {availableYears.map((yr) => (
              <option key={yr} value={yr}>{yr}</option>
            ))}
          </select>

          {/* Month Filter */}
          <select
            id="client-upload-month-filter"
            value={requestedMonth}
            onChange={(event) => updateUploadParam('uploadsMonth', event.target.value)}
            className="h-8 rounded-lg border hairline bg-bg2 px-2.5 text-xs font-semibold text-ink focus-visible:outline-2 focus-visible:outline-cyan"
          >
            <option value="all">All months</option>
            {CALENDAR_MONTH_NAMES.map((mShort, idx) => {
              const mKey = `${activeCalendarYear}-${String(idx + 1).padStart(2, '0')}`;
              return <option key={mKey} value={mKey}>{mShort} {activeCalendarYear}</option>;
            })}
          </select>

          {/* Week Filter */}
          <select
            id="client-upload-week-filter"
            value={requestedWeek}
            onChange={(event) => updateUploadParam('uploadsWeek', event.target.value)}
            className="h-8 rounded-lg border hairline bg-bg2 px-2.5 text-xs font-semibold text-ink focus-visible:outline-2 focus-visible:outline-cyan max-w-[200px]"
          >
            <option value="all">All weeks</option>
            {availableWeeksList.map((w) => (
              <option key={w.key} value={w.key}>{w.label}</option>
            ))}
          </select>

          {/* Recently Uploaded Preset */}
          <select
            id="client-upload-recent-filter"
            value={requestedRecent}
            onChange={(event) => updateUploadParam('uploadsRecent', event.target.value)}
            className="h-8 rounded-lg border hairline bg-bg2 px-2.5 text-xs font-semibold text-ink focus-visible:outline-2 focus-visible:outline-cyan"
          >
            <option value="all">Any upload time</option>
            <option value="24h">⚡ Last 24 Hours</option>
            <option value="7d">🔥 Last 7 Days</option>
            <option value="30d">🗓️ Last 30 Days</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-bold text-rose-600 hover:underline ml-auto"
            >
              Reset all
            </button>
          )}
        </div>
        {sectionId !== 'all' && <p className="mt-2 text-xs leading-5 text-muted">{CLIENT_DOCUMENT_SECTIONS.find((section) => section.id === sectionId)?.description}</p>}
        {filterSheetOpen && typeof document !== 'undefined' && createPortal(<div className="fixed inset-0 z-[80] flex items-end bg-slate-950/40 lg:hidden" role="presentation" onClick={() => setFilterSheetOpen(false)}>
          <section ref={filterDialogRef} role="dialog" aria-modal="true" aria-labelledby="upload-filter-heading" className="w-full max-h-[85vh] flex flex-col rounded-t-3xl bg-bg2 p-4 pb-[calc(env(safe-area-inset-bottom)+16px)] text-ink shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between border-b hairline pb-3">
              <div className="flex items-center gap-2">
                <Filter className="size-4 text-[#0B7F99]" />
                <h3 id="upload-filter-heading" className="text-base font-bold">Filter Client Uploads</h3>
                {hasActiveFilters && (
                  <span className="rounded-full bg-cyan/15 text-cyan text-[10px] font-black px-2 py-0.5">
                    Active
                  </span>
                )}
              </div>
              <button ref={filterCloseRef} type="button" aria-label="Close filters" onClick={() => setFilterSheetOpen(false)} className="grid size-10 place-items-center rounded-xl text-muted hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-cyan">
                <X className="size-5" />
              </button>
            </div>

            <div className="space-y-3.5 mt-3 overflow-y-auto pr-1 flex-1">
              {/* Recently Uploaded Presets */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted">Recently Uploaded</label>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  {[
                    { id: 'all', label: 'All Time' },
                    { id: '24h', label: '⚡ Last 24 Hours' },
                    { id: '7d', label: '🔥 Last 7 Days' },
                    { id: '30d', label: '🗓️ Last 30 Days' },
                  ].map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => updateUploadParam('uploadsRecent', chip.id)}
                      className={`h-9 px-2.5 rounded-xl border text-xs font-bold transition ${requestedRecent === chip.id
                        ? 'border-[#0B7F99] bg-[#0B7F99] text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Status */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted" htmlFor="mobile-upload-status-filter">Workflow Status</label>
                <select id="mobile-upload-status-filter" value={statusFilter} onChange={(event) => updateUploadParam('uploadsStatus', event.target.value)} className="mt-1 h-11 w-full rounded-xl border hairline bg-bg2 px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-cyan">
                  <option value="all">All statuses</option>
                  <option value="pending">Awaiting next step</option>
                  <option value="processing">Processing</option>
                  <option value="review">Ready for review</option>
                  <option value="attention">Needs attention</option>
                  <option value="completed">Completed</option>
                  <option value="client_deleted">Client deleted</option>
                </select>
              </div>

              {/* Year */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted" htmlFor="mobile-upload-year-filter">Accounting Year</label>
                <select id="mobile-upload-year-filter" value={requestedYear} onChange={(event) => updateUploadParam('uploadsYear', event.target.value)} className="mt-1 h-11 w-full rounded-xl border hairline bg-bg2 px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-cyan">
                  <option value="all">All years</option>
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>{yr}</option>
                  ))}
                </select>
              </div>

              {/* Month */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted" htmlFor="mobile-upload-month-filter">Accounting Month</label>
                <select id="mobile-upload-month-filter" value={requestedMonth} onChange={(event) => updateUploadParam('uploadsMonth', event.target.value)} className="mt-1 h-11 w-full rounded-xl border hairline bg-bg2 px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-cyan">
                  <option value="all">All months</option>
                  {CALENDAR_MONTH_NAMES.map((mShort, idx) => {
                    const mKey = `${activeCalendarYear}-${String(idx + 1).padStart(2, '0')}`;
                    return <option key={mKey} value={mKey}>{mShort} {activeCalendarYear}</option>;
                  })}
                </select>
              </div>

              {/* Week */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted" htmlFor="mobile-upload-week-filter">Calendar Week (CW / KW)</label>
                <select id="mobile-upload-week-filter" value={requestedWeek} onChange={(event) => updateUploadParam('uploadsWeek', event.target.value)} className="mt-1 h-11 w-full rounded-xl border hairline bg-bg2 px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-cyan">
                  <option value="all">All calendar weeks</option>
                  {availableWeeksList.map((w) => (
                    <option key={w.key} value={w.key}>{w.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-4 flex gap-2 pt-2 border-t hairline">
              <Button className="min-h-11 flex-1 font-bold text-sm bg-[#0B7F99] text-white" variant="primary" onClick={() => setFilterSheetOpen(false)}>
                Show {visibleDocuments.length} uploads
              </Button>
              {hasActiveFilters && (
                <Button className="min-h-11 px-4 font-bold text-sm" onClick={clearFilters}>
                  Clear all
                </Button>
              )}
            </div>
          </section>
        </div>, document.body)}
      </div>
      {pageRows.length ? <>
        <ul className="grid gap-2.5 p-3 md:hidden">
          {pageRows.map((item) => {
            const client = item.clientId
              ? demoClientIdentityById(item.clientId) ?? clientProfiles.find((profile) => profile.email === item.clientId)
              : undefined;
            const assignedStaff = staffUsers.find((staff) =>
              staff.id === item.assignedStaffId || staff.name === item.assignedStaffId || staff.loginName === item.assignedStaffId,
            );
            const assignmentValue = assignedStaff?.id ?? '';
            const period = getDocPeriodLabel(item);
            const rawWarn = item.clientRequest?.reason || item.validationWarnings?.[0] || item.note;
            const parsed = parseWarningIssues(rawWarn);
            const isClientDeleted = item.deletedByRole === 'client';
            const isActionRequired = !isClientDeleted && item.status !== 'approved';

            return <li key={item.id} className={`min-w-0 rounded-2xl border p-3.5 shadow-sm space-y-2.5 ${isClientDeleted ? 'border-blue-200 bg-blue-50/40' : 'hairline bg-bg2'}`}>
              <div className="flex min-w-0 items-start gap-2">
                <FileText className={`mt-0.5 size-4 shrink-0 ${isClientDeleted ? 'text-blue-600' : 'text-cyan'}`} />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 break-words text-sm font-bold leading-5 text-ink" title={item.name}>{item.name}</p>
                  <p className="mt-0.5 truncate text-xs text-ink/80">{client?.name ?? 'Client not identified'} · {client?.email ?? item.clientId ?? 'No client account'}</p>
                  {isClientDeleted && (
                    <p className="mt-1 inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-100/80 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                      Client deleted this{item.deletedAt ? ` · ${formatExactDate(item.deletedAt)}` : ''}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex min-w-0 items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="inline-flex items-center gap-1 rounded bg-sky-100 text-sky-800 font-bold px-2 py-0.5 text-[10px]">
                    📅 {period.full} ({period.label})
                  </span>
                  <span className="inline-flex items-center gap-1 rounded bg-indigo-100 text-indigo-800 font-bold px-2 py-0.5 text-[10px]">
                    📆 {getDocWeekLabel(item).label}
                  </span>
                  {isDateInRecentPreset(item.createdAt, '24h') && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 text-amber-900 font-black px-1.5 py-0.5 text-[9px]">
                      ⚡ 24h
                    </span>
                  )}
                  <span className="text-[10px] text-muted">Given: {formatExactDate(item.createdAt)}</span>
                </div>
                <UploadMoreActions item={item} reviewDisabled={!adminStyle && item.clientSaved === false} onOpenReview={onOpenReview} onTrackClient={(clientId) => updateUploadParam('uploadsClient', clientId)} />
              </div>

              {/* What is needed / status */}
              {isClientDeleted ? (
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-2.5 text-xs space-y-0.5">
                  <p className="font-bold text-blue-800">Client deleted this</p>
                  <p className="text-[11px] text-blue-700">
                    Removed on client portal{item.deletedBy ? ` by ${item.deletedBy}` : ''}{item.deletedAt ? ` (${formatExactDate(item.deletedAt)})` : ''}.
                  </p>
                </div>
              ) : isActionRequired ? (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-rose-800 text-[11px]">
                    <AlertTriangle className="size-3.5 text-rose-600" />
                    <span>{item.status === 'review' ? 'Staff Review Needed' : 'Action Required'}</span>
                  </div>
                  {parsed.missingFields.length > 0 && (
                    <p className="text-[10px] font-bold text-rose-900">
                      Missing: {parsed.missingFields.join(', ')}
                    </p>
                  )}
                  {parsed.cleanMessage && (
                    <p className="text-[10px] text-rose-800">
                      {parsed.cleanMessage}
                    </p>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-xs text-emerald-800 font-bold bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1">
                  <CheckCircle2 className="size-3.5 text-emerald-600" />
                  <span>Approved & Export Ready</span>
                </div>
              )}

              <p className="text-xs leading-5 text-muted">{labelFor(item.category)} · {(item.name.split('.').pop() ?? 'file').toUpperCase()} · {formatBytes(item.sizeBytes)}{item.fields.reference ? ` · Ref ${item.fields.reference}` : ''}</p>
              {(item.fields.counterparty || item.fields.grossAmount) && <p className="truncate text-xs text-muted">{[item.fields.counterparty, item.fields.grossAmount && `${item.fields.grossAmount} ${item.currency ?? 'EUR'}`].filter(Boolean).join(' · ')}</p>}
              {item.clientNote && <p className="line-clamp-2 text-xs text-muted"><span className="font-medium">Client note:</span> {item.clientNote}</p>}

              <div className="grid min-w-0 gap-2 border-t hairline pt-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-cyan/10 text-xs font-semibold text-cyan">{(assignedStaff?.name ?? 'T').split(/\s+/).map((part: string) => part[0]).join('').slice(0, 2).toUpperCase()}</span>
                  {adminStyle ? <select id={`upload-assignee-${item.id}`} aria-label={`Assign ${item.name} to staff`} value={assignmentValue} onChange={(event) => onAssign(item.id, event.target.value)} className="h-10 min-w-0 flex-1 rounded-lg border hairline bg-bg2 px-2 text-xs text-ink focus-visible:outline-2 focus-visible:outline-cyan">
                    <option value="">Unassigned</option>{staffUsers.map((staff) => <option key={staff.id} value={staff.id}>{staff.name}</option>)}
                  </select> : <span className="min-w-0 flex-1 truncate text-xs text-ink/80">{assignedStaff?.name ?? 'Team queue'}</span>}
                </div>
                <div className="flex items-center gap-2">
                  <Button className="min-h-10 flex-1 px-3 text-xs font-bold" variant={adminStyle && isActionRequired ? 'primary' : 'outline'} disabled={!adminStyle && item.clientSaved === false} title={!adminStyle && item.clientSaved === false ? 'Available after the client saves the document details' : undefined} onClick={() => onOpenReview(item)}>
                    {!adminStyle && item.clientSaved === false ? 'Awaiting client submission' : item.status === 'approved' ? 'View details' : item.status === 'processing' ? 'View progress' : 'Process document'}
                  </Button>
                  {adminStyle && (
                    <button type="button" onClick={() => handleDeleteClientDoc(item)} className="grid size-10 place-items-center rounded-xl border hairline text-muted hover:text-rose-600 hover:border-rose-300 hover:bg-rose-50 transition" title="Delete file permanently (Admin)">
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
              </div>
            </li>;
          })}
        </ul>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[1040px] table-fixed text-left text-sm">
            <colgroup>
              <col className="w-[22%]" />
              <col className="w-[16%]" />
              <col className="w-[10%]" />
              <col className="w-[19%]" />
              <col className="w-[13%]" />
              <col className="w-[20%]" />
            </colgroup>
            <thead className="border-b hairline bg-bg2/90 text-xs font-semibold uppercase tracking-wider text-muted">
              <tr>
                <th scope="col" className="px-3.5 py-2.5">File & Client</th>
                <th scope="col" className="px-3.5 py-2.5">Given Date & Period</th>
                <th scope="col" className="px-3.5 py-2.5">Category</th>
                <th scope="col" className="px-3.5 py-2.5">What is Needed / Status</th>
                <th scope="col" className="px-3.5 py-2.5">Assigned to</th>
                <th scope="col" className="px-3.5 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/20">
              {pageRows.map((item) => {
                const client = item.clientId ? demoClientIdentityById(item.clientId) ?? clientProfiles.find((profile) => profile.email === item.clientId) : undefined;
                const assignedStaff = staffUsers.find((staff) => staff.id === item.assignedStaffId || staff.name === item.assignedStaffId || staff.loginName === item.assignedStaffId);
                const period = getDocPeriodLabel(item);
                const rawWarn = item.clientRequest?.reason || item.validationWarnings?.[0] || item.note;
                const parsed = parseWarningIssues(rawWarn);
                const isClientDeleted = item.deletedByRole === 'client';
                const isActionRequired = !isClientDeleted && item.status !== 'approved';

                return <tr key={item.id} className={`transition-colors align-middle ${isClientDeleted ? 'bg-blue-50/35 hover:bg-blue-50/60' : 'hover:bg-ink/[.035] focus-within:bg-cyan/[.035]'}`}>
                  <td className="px-3.5 py-3">
                    <p className="truncate text-sm font-bold text-ink" title={item.name}>{item.name}</p>
                    <p className="mt-0.5 truncate text-xs text-ink/80">{client?.name ?? 'Client not identified'} · {client?.email ?? item.clientId ?? 'No client account'}</p>
                    <p className="mt-0.5 truncate text-[11px] text-muted">{(item.name.split('.').pop() ?? 'file').toUpperCase()} · {formatBytes(item.sizeBytes)}{item.fields.reference ? ` · Ref ${item.fields.reference}` : ''}</p>
                    {isClientDeleted && (
                      <span className="mt-1 inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                        Client deleted this{item.deletedAt ? ` · ${formatExactDate(item.deletedAt)}` : ''}
                      </span>
                    )}
                  </td>
                  <td className="px-3.5 py-3 text-xs">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5">
                        <p className="font-semibold text-ink">{formatExactDate(item.createdAt)}</p>
                        {isDateInRecentPreset(item.createdAt, '24h') && (
                          <span className="rounded bg-amber-100 text-amber-900 px-1.5 py-0.2 text-[9px] font-black">
                            ⚡ 24h
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center gap-1 rounded bg-sky-100 text-sky-800 font-bold px-1.5 py-0.5 text-[10px]">
                          🏷️ {period.full} ({period.label})
                        </span>
                        <span className="inline-flex items-center gap-1 rounded bg-indigo-100 text-indigo-800 font-bold px-1.5 py-0.5 text-[10px]">
                          📆 {getDocWeekLabel(item).label}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="px-3.5 py-3 text-xs text-ink/80 font-medium">{labelFor(item.category)}</td>
                  <td className="px-3.5 py-3">
                    {isClientDeleted ? (
                      <div className="space-y-1">
                        <span className="inline-flex items-center gap-1 rounded-full border border-blue-300 bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-blue-700">
                          Client deleted
                        </span>
                        <p className="text-[11px] font-medium text-blue-700">
                          Client deleted this{item.deletedBy ? ` (${item.deletedBy})` : ''}
                        </p>
                      </div>
                    ) : isActionRequired ? (
                      <div className="space-y-1">
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-800 border border-rose-300 px-2 py-0.5 text-[10px] font-bold">
                          <AlertTriangle className="size-3 text-rose-600" />
                          <span>{item.status === 'review' ? 'Staff Review Needed' : 'Action Required'}</span>
                        </span>
                        {parsed.missingFields.length > 0 ? (
                          <p className="text-[10px] font-bold text-rose-900 line-clamp-2">
                            Missing: {parsed.missingFields.join(', ')}
                          </p>
                        ) : (
                          <p className="text-[10px] text-muted line-clamp-1">
                            {parsed.cleanMessage || 'Awaiting review sign-off'}
                          </p>
                        )}
                        {item.fields.grossAmount && (
                          <p className="text-[10px] font-bold text-ink">
                            Gross: {item.fields.grossAmount} {item.currency || 'EUR'}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-0.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 text-[10px] font-bold">
                          <CheckCircle2 className="size-3 text-emerald-600" />
                          <span>Approved CSV</span>
                        </span>
                        {item.fields.grossAmount && (
                          <p className="text-[10px] font-bold text-ink">
                            Gross: {item.fields.grossAmount} {item.currency || 'EUR'}
                          </p>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-3.5 py-3">
                    {adminStyle ? (
                      <select aria-label={`Assign ${item.name} to staff`} value={assignedStaff?.id ?? ''} onChange={(event) => onAssign(item.id, event.target.value)} className="h-8 w-full min-w-0 rounded-lg border hairline bg-bg2 px-2 text-xs text-ink focus-visible:outline-2 focus-visible:outline-cyan">
                        <option value="">Unassigned</option>
                        {staffUsers.map((staff) => <option key={staff.id} value={staff.id}>{staff.name}</option>)}
                      </select>
                    ) : (
                      <span className="block truncate text-xs text-ink/80">{assignedStaff?.name ?? 'Team queue'}</span>
                    )}
                  </td>
                  <td className="px-3.5 py-3 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                      <Button className="min-h-8 h-8 px-2.5 text-xs font-bold shrink-0" size="sm" variant={adminStyle && isActionRequired ? 'primary' : 'outline'} disabled={!adminStyle && item.clientSaved === false} title={!adminStyle && item.clientSaved === false ? 'Available after the client saves the document details' : undefined} onClick={() => onOpenReview(item)}>{!adminStyle && item.clientSaved === false ? 'Awaiting submission' : item.status === 'approved' ? 'View details' : item.status === 'processing' ? 'View progress' : 'Process'}</Button>
                      {adminStyle && (
                        <button type="button" onClick={() => handleDeleteClientDoc(item)} className="grid size-8 shrink-0 place-items-center rounded-lg border hairline text-muted hover:text-rose-600 hover:border-rose-300 hover:bg-rose-50 transition" title="Delete file permanently (Admin)">
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                      <UploadMoreActions item={item} reviewDisabled={!adminStyle && item.clientSaved === false} onOpenReview={onOpenReview} onTrackClient={(clientId) => updateUploadParam('uploadsClient', clientId)} />
                    </div>
                  </td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
      </> : <div className="px-4 py-8 sm:px-6">
        <EmptyState
          icon={<FileText className="size-6" />}
          title={trackedDocuments.length === 0 ? selectedClient ? 'No uploads for this client yet' : 'No client uploads yet' : 'No matching uploads'}
          body={trackedDocuments.length === 0 ? 'When this client uploads a file, it will appear here with status, assignment, and processing actions.' : 'Change the client, section, status, or search text to find the upload.'}
          action={hasActiveFilters ? <Button className="min-h-11" onClick={clearFilters}>Clear filters</Button> : undefined}
        />
      </div>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t hairline px-4 py-3 text-xs text-muted sm:px-5">
        <span>Showing {sortedDocuments.length ? page * pageSize + 1 : 0}–{Math.min((page + 1) * pageSize, sortedDocuments.length)} of {sortedDocuments.length}{selectedClient ? ` · Tracking ${selectedClient.name}` : ''}</span>
        {pageCount > 1 && <div className="flex gap-2">
          <Button className="min-h-11" size="sm" disabled={page === 0} onClick={() => setPage((current) => Math.max(0, current - 1))}>Previous</Button>
          <Button className="min-h-11" size="sm" disabled={page + 1 >= pageCount} onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))}>Next</Button>
        </div>}
        {pageCount === 1 && <span className="sr-only">Client uploads are stored in this browser demo; this is not a shared server inbox.</span>}
      </div>
    </Panel>
    {clientDeletedDocs.length > 0 && (
      <div className="rounded-2xl border border-blue-200 bg-blue-50/80 p-4 shadow-xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-bold text-blue-900">
              Client deleted documents ({clientDeletedDocs.length})
            </p>
            <p className="text-xs text-blue-700">
              Files removed by the client from the Client page remain visible below for Admin audit tracking.
            </p>
          </div>
          <button
            type="button"
            onClick={() => updateUploadParam('uploadsStatus', statusFilter === 'client_deleted' ? 'all' : 'client_deleted')}
            className="rounded-lg border border-blue-300 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100/70 transition"
          >
            {statusFilter === 'client_deleted' ? 'Show all uploads' : 'Filter deleted in table'}
          </button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {clientDeletedDocs.map((delDoc) => {
            const clientInfo = delDoc.clientId
              ? demoClientIdentityById(delDoc.clientId) ?? clientProfiles.find((profile) => profile.email === delDoc.clientId)
              : undefined;
            return (
              <div key={`del-note-${delDoc.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-white/95 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-bold text-slate-900" title={delDoc.name}>{delDoc.name}</p>
                  <p className="mt-0.5 truncate font-semibold text-blue-700">
                    Client deleted this · {clientInfo?.name ?? delDoc.clientId ?? 'Client'}{delDoc.deletedAt ? ` · ${formatExactDate(delDoc.deletedAt)}` : ''}
                  </p>
                </div>
                {adminStyle && (
                  <button
                    type="button"
                    onClick={() => handleDeleteClientDoc(delDoc)}
                    className="shrink-0 rounded-lg border border-blue-200 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 transition"
                    title="Dismiss notice from Admin view"
                  >
                    Dismiss
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    )}
  </div>;
}

type UploadStatusFilter = 'all' | 'pending' | 'processing' | 'review' | 'attention' | 'completed' | 'client_deleted';

function UploadCategoryChips({
  sections, selected, onSelect,
}: {
  sections: { id: ClientDocumentSectionId | 'all'; label: string; description?: string; count: number }[];
  selected: ClientDocumentSectionId | 'all';
  onSelect: (id: ClientDocumentSectionId | 'all') => void;
}) {
  return (
    <>
      {sections.map((section) => {
        const isSelected = selected === section.id;
        return (
          <button
            key={section.id}
            type="button"
            role="tab"
            aria-selected={isSelected}
            aria-label={`${section.label}${section.description ? `: ${section.description}` : ''}. ${section.count} uploads`}
            onClick={() => onSelect(section.id)}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition cursor-pointer select-none ${isSelected
              ? 'border-[#0B7F99] bg-[#0B7F99] text-white shadow-xs font-bold'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 shadow-2xs'
              }`}
          >
            <span>{section.label}</span>
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] font-black ${isSelected ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-700'
                }`}
            >
              {section.count}
            </span>
          </button>
        );
      })}
    </>
  );
}

function UploadMetric({
  adminStyle, title, mobileTitle, value, caption, icon: Icon, active, onClick,
}: {
  adminStyle: boolean;
  title: string;
  mobileTitle: string;
  value: number;
  caption: string;
  icon: typeof FileText;
  active: boolean;
  onClick: () => void;
}) {
  return <button type="button" aria-label={`${title}: ${value}. ${caption}`} aria-pressed={active} onClick={onClick} className={`min-w-0 rounded-xl border p-2.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan sm:p-4 ${active ? 'border-cyan/40 bg-cyan/[.045]' : 'border-line/20 bg-bg2'} ${adminStyle ? 'shadow-[0_12px_30px_-24px_rgba(60,80,140,.5)]' : ''}`}>
    <span className="flex items-center justify-between gap-1"><span className="line-clamp-2 text-xs font-medium leading-4 text-ink/80 sm:text-sm"><span className="sm:hidden">{mobileTitle}</span><span className="hidden sm:inline">{title}</span></span><span className="hidden size-8 shrink-0 place-items-center rounded-lg bg-cyan/10 text-cyan sm:grid"><Icon className="size-4" /></span></span>
    <span className="mt-1 block text-xl font-semibold leading-6 tabular-nums text-ink sm:text-2xl sm:leading-7">{value}</span>
    <span className="mt-0.5 hidden text-xs text-muted sm:block">{caption}</span>
  </button>;
}

function UploadStatus({ document }: { document: DemoDocument }) {
  type StatusDisplay = { label: string; tone: 'ok' | 'warn' | 'bad' | 'cyan'; Icon: typeof CheckCircle2 };
  const status: Record<DemoDocument['status'], StatusDisplay> = {
    processing: { label: 'Processing locally', tone: 'cyan', Icon: Clock3 },
    review: { label: 'Awaiting review', tone: 'warn', Icon: FileClock },
    approved: { label: 'Completed', tone: 'ok', Icon: CheckCircle2 },
    password_required: { label: 'Password needed', tone: 'bad', Icon: CircleAlert },
    action_required: { label: 'Action required', tone: 'warn', Icon: CircleAlert },
    needs_information: { label: 'Needs information', tone: 'warn', Icon: CircleAlert },
    rejected: { label: 'Rejected', tone: 'bad', Icon: CircleAlert },
  };
  const value: StatusDisplay = document.clientSaved === false
    ? document.status === 'processing'
      ? { label: 'Client processing', tone: 'cyan', Icon: Clock3 }
      : { label: 'Awaiting client submission', tone: 'warn', Icon: FileClock }
    : status[document.status];
  const progress = Math.max(0, Math.min(100, document.processingProgress ?? 0));
  return <span className="inline-flex max-w-full flex-col items-start gap-1">
    <Badge tone={value.tone} className="max-w-full text-xs"><value.Icon className="size-3.5 shrink-0" />{value.label}</Badge>
    {document.status === 'processing' && document.processingProgress != null && <span className="flex w-full min-w-20 items-center gap-1.5">
      <span className="h-1.5 min-w-8 flex-1 overflow-hidden rounded-full bg-cyan/15" role="progressbar" aria-label={`Processing ${document.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><span className="block h-full rounded-full bg-cyan" style={{ width: `${progress}%` }} /></span>
      <span className="text-xs font-medium tabular-nums text-muted">{progress}%</span>
    </span>}
  </span>;
}

function UploadMoreActions({
  item, reviewDisabled = false, onOpenReview, onTrackClient,
}: {
  item: DemoDocument;
  reviewDisabled?: boolean;
  onOpenReview: (document: DemoDocument) => void;
  onTrackClient: (clientId: string) => void;
}) {
  return <details className="group relative">
    <summary aria-label={`More actions for ${item.name}`} className="grid size-11 cursor-pointer list-none place-items-center rounded-lg text-muted hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan [&::-webkit-details-marker]:hidden">
      <MoreHorizontal className="size-5" />
    </summary>
    <div className="absolute end-0 top-full z-30 min-w-44 rounded-xl border hairline bg-bg2 p-1.5 shadow-xl">
      <button type="button" disabled={reviewDisabled} title={reviewDisabled ? 'Available after the client saves the document details' : undefined} onClick={() => onOpenReview(item)} className="min-h-11 w-full rounded-lg px-3 text-left text-sm text-ink/80 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-cyan disabled:cursor-not-allowed disabled:opacity-50">{reviewDisabled ? 'Awaiting client submission' : 'Open document review'}</button>
      {item.clientId && <button type="button" onClick={() => onTrackClient(item.clientId!)} className="min-h-11 w-full rounded-lg px-3 text-left text-sm text-ink/80 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-cyan">Track this client</button>}
    </div>
  </details>;
}

function ReviewPanel({ adminStyle, documents, selected, onSelect, onUpdate, onApprove, onRequestCorrection, onReject, onNavigate, onReturnToReview }: {
  adminStyle: boolean;
  documents: DemoDocument[]; selected: DemoDocument | null;
  onSelect: (id: string) => void; onUpdate: (id: string, key: keyof DemoFields, value: string) => void;
  onApprove: (id: string) => void; onRequestCorrection: (id: string, reason?: string) => void; onReject: (id: string) => void; onNavigate: (screen: Screen) => void;
  onReturnToReview: (id: string) => void;
}) {
  const [requestReason, setRequestReason] = useState('');
  const [queueSearch, setQueueSearch] = useState('');
  const current = selected ?? documents[0] ?? null;
  const issues = current ? validateDemoFields(current.fields) : [];
  const originalUrl = useMemo(() => current?.file ? URL.createObjectURL(current.file) : null, [current?.file]);
  const lowConfidenceCount = documents.filter((item) => item.confidence > 0 && item.confidence < 0.8).length;
  const clientResponseCount = documents.filter((item) => item.clientRequest?.status === 'pending_review').length;
  const queueDocuments = documents.filter((item) => {
    const query = queueSearch.trim().toLowerCase();
    if (!query) return true;
    const client = demoClientIdentityById(item.clientId);
    return `${item.name} ${item.clientId ?? ''} ${client?.name ?? ''} ${client?.email ?? ''} ${item.clientRequest?.response ?? ''} ${item.note ?? ''}`
      .toLowerCase().includes(query);
  });
  useEffect(() => () => { if (originalUrl) URL.revokeObjectURL(originalUrl); }, [originalUrl]);
  return <div className="space-y-4">
    {adminStyle && <div className="grid grid-cols-3 gap-2 sm:gap-3">
      {[
        { label: 'Waiting for review', value: documents.length, icon: ClipboardCheck, color: 'text-blue-600', bg: 'bg-blue-50' },
        { label: 'Client replies', value: clientResponseCount, icon: MessageSquareText, color: 'text-violet-600', bg: 'bg-violet-50' },
        { label: 'Low confidence', value: lowConfidenceCount, icon: CircleAlert, color: 'text-amber-600', bg: 'bg-amber-50' },
      ].map(({ label, value, icon: Icon, color, bg }) => <Panel key={label} className="!rounded-2xl !border-white/80 !bg-white/85 p-2.5 shadow-[0_16px_40px_-30px_rgba(60,80,140,.4)] sm:p-4">
        <div className="flex min-w-0 items-center gap-2.5"><span className={`hidden size-9 shrink-0 place-items-center rounded-xl sm:grid ${bg} ${color}`}><Icon className="size-4" /></span><span className="min-w-0"><span className="block text-[10px] leading-4 text-muted sm:text-xs">{label}</span><span className="mt-0.5 block truncate text-base font-semibold text-ink sm:text-lg">{value}</span></span></div>
      </Panel>)}
    </div>}
    <div className="grid min-w-0 gap-4 xl:grid-cols-[300px_minmax(0,1fr)] xl:gap-5">
      <Panel className={`min-w-0 h-fit overflow-hidden ${adminStyle ? '!rounded-3xl !border-white/80 !bg-white/85 shadow-[0_24px_60px_-34px_rgba(60,80,140,.35)]' : ''}`}>
        <div className="border-b hairline px-4 py-4"><div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Review queue</h2><Badge tone={documents.length ? 'warn' : 'ok'}>{documents.length} open</Badge></div><p className="mt-1 text-xs text-muted">Select a document to verify its details.</p><div className="relative mt-3"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={queueSearch} onChange={(event) => setQueueSearch(event.target.value)} placeholder="Search documents or clients" aria-label="Search review queue" className="min-h-11 ps-9" /></div></div>
        {queueDocuments.length ? <ul className="divide-y divide-line/10 xl:max-h-[440px] xl:overflow-y-auto">{queueDocuments.map((item) => {
          const client = demoClientIdentityById(item.clientId);
          return <li key={item.id}>
            <button type="button" onClick={() => onSelect(item.id)} aria-current={current?.id === item.id ? 'true' : undefined} className={`relative grid min-h-[68px] w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-2.5 text-left transition-colors hover:bg-ink/5 sm:px-4 ${current?.id === item.id ? (adminStyle ? 'bg-blue-50/80' : 'bg-cyan/5') : ''}`}>
              {current?.id === item.id && adminStyle && <span className="absolute inset-y-2 start-0 w-0.5 rounded-full bg-blue-600" />}
              <span className="flex min-w-0 items-center gap-2">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-cyan/10 text-cyan"><FileText className="size-4" /></span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold">{item.name}</span>
                  <span className="mt-0.5 block truncate text-[10px] text-muted">{client?.name ?? item.clientId ?? 'Client not identified'} · {labelFor(item.category)}</span>
                </span>
              </span>
              <span className="flex min-w-0 flex-col items-end gap-1">
                <DocStatus status={item.status} />
                <span className={`text-[10px] font-semibold tabular-nums ${item.confidence === 0 ? 'text-slate-500' : item.confidence < 0.8 ? 'text-amber-700' : 'text-emerald-700'}`}>{item.confidence > 0 ? `${Math.round(item.confidence * 100)}% confidence` : 'Not analyzed yet'}</span>
              </span>
            </button>
          </li>;
        })}</ul>
          : <div className="p-5 text-center"><CheckCircle2 className="mx-auto size-6 text-green" /><p className="mt-2 text-xs text-muted">No client uploads are waiting for review.</p><Button size="sm" className="mt-3" onClick={() => onNavigate('uploads')}>View client uploads</Button></div>}
        <details className="border-t hairline p-3 sm:p-4"><summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-xs font-medium [&::-webkit-details-marker]:hidden"><ShieldCheck className="size-4 text-cyan" />Review checklist</summary><p className="mt-2 pl-6 text-[11px] leading-4 text-muted">Verify the original, check extracted values and resolve every validation warning before approval.</p></details>
      </Panel>
      {current ? <Panel className={`min-w-0 overflow-hidden ${adminStyle ? '!rounded-3xl !border-white/80 !bg-white/90 shadow-[0_24px_60px_-34px_rgba(60,80,140,.35)] backdrop-blur' : ''}`}>
        <div className={`flex flex-wrap items-start justify-between gap-3 border-b hairline px-4 py-4 sm:px-5 ${adminStyle ? 'bg-white/70' : ''}`}><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="max-w-full truncate font-semibold">{current.name}</h2><Badge tone={current.sample ? 'violet' : 'warn'}>{current.sample ? 'SAMPLE' : 'UPLOADED'}</Badge></div><p className="mt-1 text-xs text-muted">{labelFor(current.category)} · {formatBytes(current.sizeBytes)}{current.confidence > 0 ? ` · Confidence ${Math.round(current.confidence * 100)}%` : ' · Not analyzed yet'}</p>{current.clientId && <p className="mt-1 text-[11px] text-muted">Uploaded by {demoClientIdentityById(current.clientId)?.name ?? current.clientId} · {demoClientIdentityById(current.clientId)?.email ?? current.clientId} · {new Date(current.createdAt).toLocaleString()}</p>}{current.detectedLanguage && <p className="mt-1 text-[11px] text-muted">Language: {current.detectedLanguage} · {current.pageCount ? `${current.pageCount} pages` : 'Page count not available'}</p>}</div><DocStatus status={current.status} /></div>
        {adminStyle && <div className="grid grid-cols-3 border-b hairline bg-slate-50/70 px-3 py-3 text-center sm:px-5">{[['01', 'Verify document'], ['02', 'Check extracted fields'], ['03', 'Choose an action']].map(([step, label], index) => <div key={step} className={`flex items-center justify-center gap-1.5 text-[9px] sm:gap-2 sm:text-[11px] ${index === 0 ? 'font-semibold text-blue-700' : 'text-slate-500'}`}><span className={`grid size-5 shrink-0 place-items-center rounded-full text-[9px] ${index === 0 ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-600'}`}>{step}</span><span className="hidden sm:inline">{label}</span></div>)}</div>}
        <div className="grid gap-4 p-3 sm:gap-5 sm:p-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div>
            <div className="mb-4 lg:hidden"><OriginalPreview document={current} url={originalUrl} /></div>
            <div className={`mb-4 rounded-xl border p-3 text-xs leading-5 ${adminStyle ? 'border-amber-200 bg-amber-50/80 text-amber-900' : 'border-warn/20 bg-warn/5 text-muted'}`}><CircleAlert className={`mr-1.5 inline size-4 align-[-3px] ${adminStyle ? 'text-amber-600' : 'text-warn'}`} />{current.sample ? 'Illustrative sample values for this walkthrough.' : current.extractedText ? current.note : current.note ?? 'No extracted text is available.'} Verify every value against the original before approval.</div>
            {current.clientNote && <div className="mb-4 rounded-xl border border-[#e8e2d2] bg-[#faf9f6] p-3 text-xs leading-5 text-[#0f1f3d]"><p className="font-semibold">Client note</p><p className="mt-1">{current.clientNote}</p></div>}
            {current.clientRequest?.response && <div className="mb-4 rounded-xl border border-violet-200 bg-violet-50/80 p-3 text-xs leading-5 text-violet-950"><p className="font-semibold">Client response · pending staff review</p><p className="mt-1">{current.clientRequest.response}</p></div>}
            <section className={`rounded-2xl border p-3 sm:p-4 ${adminStyle ? 'border-slate-200/80 bg-white' : 'hairline bg-bg/20'}`}>
              <div className="mb-3 flex items-center gap-2"><span className={`grid size-7 place-items-center rounded-lg ${adminStyle ? 'bg-blue-50 text-blue-700' : 'bg-cyan/10 text-cyan'}`}><FileText className="size-3.5" /></span><div><h3 className="text-xs font-semibold">Extracted document details</h3><p className="text-[10px] text-muted">Edit any value that does not match the original.</p></div></div>
              <div className="grid gap-3 sm:grid-cols-2">
                <ReviewField label="Document date" value={current.fields.documentDate} onChange={(value) => onUpdate(current.id, 'documentDate', value)} type="date" />
                <ReviewField label="Supplier / customer / bank" value={current.fields.counterparty} onChange={(value) => onUpdate(current.id, 'counterparty', value)} />
                <ReviewField label="Document / transaction reference" value={current.fields.reference} onChange={(value) => onUpdate(current.id, 'reference', value)} />
                <ReviewField label="Description" value={current.fields.description} onChange={(value) => onUpdate(current.id, 'description', value)} />
                <ReviewField label="Net amount (€)" value={current.fields.netAmount} onChange={(value) => onUpdate(current.id, 'netAmount', value)} type="number" />
                <ReviewField label="VAT rate (%)" value={current.fields.vatRate} onChange={(value) => onUpdate(current.id, 'vatRate', value)} type="number" />
                <ReviewField label="VAT amount (€)" value={current.fields.vatAmount} onChange={(value) => onUpdate(current.id, 'vatAmount', value)} type="number" />
                <ReviewField label="Gross amount (€)" value={current.fields.grossAmount} onChange={(value) => onUpdate(current.id, 'grossAmount', value)} type="number" />
                <ReviewField label="SKR03 debit account" value={current.fields.debitAccount} onChange={(value) => onUpdate(current.id, 'debitAccount', value)} />
                <ReviewField label="SKR03 credit account" value={current.fields.creditAccount} onChange={(value) => onUpdate(current.id, 'creditAccount', value)} />
              </div>
              {(issues.length > 0 || current.validationWarnings?.length) && <div role="alert" className="mt-4 rounded-lg border border-warn/20 bg-warn/5 p-3"><p className="text-xs font-semibold text-warn">Validation checks · manual review</p><ul className="mt-1 list-inside list-disc text-[11px] text-muted">{[...issues, ...(current.validationWarnings ?? [])].map((issue, index) => <li key={`${issue}-${index}`}>{issue}</li>)}</ul></div>}
            </section>
          </div>
          <aside className="min-w-0 space-y-3">
            <div className="hidden lg:block"><OriginalPreview document={current} url={originalUrl} /></div>
            <div className={`rounded-xl border p-4 ${adminStyle ? 'border-slate-200/80 bg-white' : 'hairline bg-bg/40'}`}><h3 className="text-xs font-semibold">Automatic checks</h3><CheckLine ok={issues.length === 0} label="Required fields present" /><CheckLine ok={!issues.some((issue) => issue.includes('gross amount'))} label="Net + VAT = gross" /><CheckLine ok={current.status !== 'action_required'} label="No open correction request" /><p className="mt-3 text-[10px] leading-4 text-muted">Real duplicate, balance, date and tax checks require the processing service.</p></div>
            <div className={`space-y-2 rounded-xl border p-3 ${adminStyle ? 'border-slate-200/80 bg-slate-50/80' : 'hairline bg-bg/30'}`}>
              <p className="px-1 text-[10px] font-semibold uppercase tracking-[.12em] text-muted">Review decision</p>
              <Button variant="primary" className={`min-h-11 w-full ${adminStyle ? 'bg-blue-600 text-white hover:bg-blue-700' : ''}`} icon={<Check className="size-4" />} onClick={() => onApprove(current.id)} disabled={current.status !== 'review'}>Approve reviewed data</Button>
              {current.status !== 'review' && canTransitionDocumentStatus(current.status, 'review') && <Button className="min-h-11 w-full" onClick={() => onReturnToReview(current.id)}>Return to staff review</Button>}
              {current.clientId && <Button className="min-h-11 w-full" variant="danger" onClick={() => onReject(current.id)}>Reject & request replacement</Button>}
              {current.clientId && <label className="block space-y-1.5 text-xs font-medium">Request reason for client<textarea value={requestReason} onChange={(event) => setRequestReason(event.target.value)} placeholder="Explain which details or a clearer copy are needed" className="min-h-24 w-full rounded-lg border hairline bg-bg/60 px-3 py-2 text-base sm:text-xs" /></label>}
              <Button className="min-h-11 w-full whitespace-normal py-2" icon={<MessageSquareText className="size-4 shrink-0" />} onClick={() => onRequestCorrection(current.id, requestReason)} disabled={!canTransitionDocumentStatus(current.status, current.clientId ? 'needs_information' : 'action_required')}>Request information / clearer file</Button>
            </div>
            {current.reviewHistory && current.reviewHistory.length > 0 && <details className="rounded-lg border hairline p-3"><summary className="cursor-pointer text-xs font-medium">Review history ({current.reviewHistory.length})</summary><ul className="mt-2 space-y-2 text-[10px] text-muted">{current.reviewHistory.map((event, index) => <li key={`${event.at}-${index}`}>{new Date(event.at).toLocaleString()} · {event.action}: {event.details}</li>)}</ul></details>}
            <p className="text-center text-[10px] leading-4 text-muted">Approval is saved in this browser’s shared demo storage; clients see the update here, not in a server-wide inbox.</p>
          </aside>
        </div>
      </Panel> : queueDocuments.length > 0 ? <Panel className="grid min-h-32 place-items-center p-4 text-center sm:min-h-64 sm:p-6"><div><ClipboardCheck className="mx-auto size-7 text-muted" /><p className="mt-2 text-sm font-medium">Select a document to review</p><p className="mt-1 text-xs text-muted">Choose a document from the queue.</p></div></Panel> : null}
    </div>
  </div>;
}

function OriginalPreview({ document, url }: { document: DemoDocument; url: string | null }) {
  const fileType = document.file?.type || document.mime || '';
  const extension = document.name.split('.').pop()?.toLowerCase() ?? '';
  const formatLabel = fileType ? fileType.split('/').pop()?.toUpperCase() : extension.toUpperCase();
  const isPdf = fileType === 'application/pdf' || extension === 'pdf';
  const isImage = (fileType.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'bmp'].includes(extension))
    && !['heic', 'heif', 'tif', 'tiff'].includes(extension);
  const isText = ['text/plain', 'text/csv', 'application/csv'].includes(fileType)
    || ['txt', 'csv'].includes(extension);
  return <div className="overflow-hidden rounded-lg border hairline bg-bg/40">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b hairline px-3 py-2"><h3 className="text-xs font-semibold">Original document{formatLabel ? <span className="ml-1.5 font-normal text-muted">· {formatLabel}</span> : null}</h3>{url && <span className="flex items-center gap-3"><a href={url} target="_blank" rel="noreferrer" className="text-[10px] text-cyan">Open in new tab</a><a href={url} download={document.name} className="text-[10px] text-cyan">Download</a></span>}</div>
    {url && isPdf ? <iframe title={`Original PDF: ${document.name}`} src={`${url}#toolbar=1&navpanes=0`} className="h-[28rem] w-full bg-white sm:h-[36rem]" />
      : url && isImage ? <img src={url} alt={`Original document ${document.name}`} className="max-h-72 w-full object-contain" />
        : url && isText && document.extractedText
          ? <pre className="max-h-[28rem] overflow-auto whitespace-pre-wrap break-words bg-white p-3 text-[11px] leading-5 text-ink">{document.extractedText}</pre>
          : <p className="p-4 text-[11px] leading-4 text-muted">{document.sample
            ? 'The sample original is not attached; all sample values are fictional.'
            : !url
              ? 'The original file is not available in this browser storage. Ask the client to upload the file again.'
              : document.extractedText
                ? 'This file format cannot be rendered as an image here. Review the locally extracted text below or open/download the original.'
                : 'This file format cannot be previewed in the browser. Open or download the original to inspect it.'}</p>}
    {document.extractedText && (!url || !isText) && <details className="border-t hairline"><summary className="cursor-pointer px-3 py-2 text-[11px] text-cyan">Show locally extracted document text</summary><pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words border-t hairline p-3 text-[10px] text-muted">{document.extractedText}</pre></details>}
  </div>;
}

function ReviewField({ label, value, onChange, type = 'text' }: { label: string; value: string; onChange: (value: string) => void; type?: string }) {
  const id = useId();
  return <Field label={label} htmlFor={id}><Input id={id} type={type} step={type === 'number' ? '0.01' : undefined} value={value} onChange={(event) => onChange(event.target.value)} className="h-11 text-base sm:h-10 sm:text-sm" /></Field>;
}

function CheckLine({ ok, label }: { ok: boolean; label: string }) {
  return <p className="mt-2 flex items-center gap-2 text-[11px]"><span className={ok ? 'text-green' : 'text-warn'}>{ok ? <Check className="size-3.5" /> : <CircleAlert className="size-3.5" />}</span><span className="text-muted">{label}</span></p>;
}

function BankingPanel({ adminStyle, documents, bankLinks, onLink, onUnlink }: {
  adminStyle: boolean;
  documents: DemoDocument[];
  bankLinks: { statementId: string; transactionReference: string; accountingDocumentId: string; createdAt: string }[];
  onLink: (statementId: string, transactionReference: string, accountingDocumentId: string) => void;
  onUnlink: (statementId: string, transactionReference: string, accountingDocumentId: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [matchFilter, setMatchFilter] = useState<'all' | 'linked' | 'unlinked'>('all');
  const [selectedRecords, setSelectedRecords] = useState<Record<string, string>>({});
  const bankDocuments = documents.filter((item) => item.category === 'bank_statement');
  const accountingDocuments = documents.filter((item) => ['purchase_invoice', 'sales_invoice', 'receipt', 'cash_book'].includes(item.category));
  const linkedStatementIds = new Set(bankLinks.map((link) => link.statementId));
  const matchedCount = bankDocuments.filter((item) => linkedStatementIds.has(item.id)).length;
  const visibleDocuments = bankDocuments.filter((item) => {
    const matchesText = `${item.name} ${item.fields.counterparty} ${item.fields.reference}`.toLowerCase().includes(search.trim().toLowerCase());
    const matchesStatus = matchFilter === 'all' || (matchFilter === 'linked' ? linkedStatementIds.has(item.id) : !linkedStatementIds.has(item.id));
    return matchesText && matchesStatus;
  });
  const panelClass = adminStyle ? '!rounded-3xl !border-white/80 !bg-white/90 shadow-[0_24px_60px_-34px_rgba(60,80,140,.35)]' : '';
  return <div className="space-y-5">
    <div className="grid grid-cols-3 gap-2 sm:hidden">
      {[
        ['Statements', bankDocuments.length],
        ['Linked', matchedCount],
        ['To link', Math.max(0, bankDocuments.length - matchedCount)],
      ].map(([label, value]) => <div key={label} className="min-w-0 rounded-xl border hairline bg-white/80 px-2.5 py-2"><p className="truncate text-[10px] text-muted">{label}</p><p className="mt-0.5 text-lg font-semibold tabular-nums">{value}</p></div>)}
    </div>
    <div className="hidden grid-cols-3 gap-3 sm:grid"><Metric adminStyle={adminStyle} title="Statements received" value={bankDocuments.length} icon={FileText} /><Metric adminStyle={adminStyle} title="Linked statements" value={matchedCount} icon={CheckCircle2} /><Metric adminStyle={adminStyle} title="Needs linking" value={Math.max(0, bankDocuments.length - matchedCount)} icon={CircleAlert} /></div>
    <Panel className={`overflow-hidden ${panelClass}`}>
      <div className="grid gap-3 border-b hairline px-3 py-3 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:px-5 sm:py-4">
        <div><h2 className="text-sm font-semibold sm:text-base">Statement-to-record links</h2><p className="mt-1 text-[10px] text-muted sm:text-xs">Associate a statement with invoice or receipt records for staff follow-up.</p></div>
        <div className="grid grid-cols-[minmax(0,1fr)_112px] gap-2 sm:flex sm:w-auto">
          <label className="relative min-w-0 sm:w-56"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search bank statements" placeholder="Search statements" className="h-11 w-full rounded-xl border hairline bg-bg/50 pl-9 pr-3 text-sm sm:h-10 sm:text-xs" /></label>
          <select value={matchFilter} onChange={(event) => setMatchFilter(event.target.value as typeof matchFilter)} aria-label="Filter by record-link status" className="h-11 w-full rounded-xl border hairline bg-bg/50 px-2 text-xs sm:h-10 sm:w-auto"><option value="all">All</option><option value="linked">Linked</option><option value="unlinked">Unlinked</option></select>
        </div>
      </div>
      {bankDocuments.length ? visibleDocuments.length ? <div className="divide-y divide-line/10">{visibleDocuments.map((item) => {
        const links = bankLinks.filter((link) => link.statementId === item.id);
        const transactions = Object.entries(item.extractedDetails ?? {}).filter(([key]) => /^Transaction \d+/i.test(key));
        const renderTransaction = ([transactionReference, description]: [string, string], compact: boolean) => {
          const transactionLinks = links.filter((link) => link.transactionReference === transactionReference);
          const selectionKey = `${item.id}::${transactionReference}`;
          return <div key={`${compact ? 'mobile-' : 'desktop-'}${transactionReference}`} className={`space-y-2 rounded-xl border hairline bg-bg/30 p-3 ${compact ? '' : 'sm:ml-12'}`}><div><p className="text-[11px] font-semibold">{transactionReference}</p><p className="mt-1 break-words text-[11px] text-muted">{description}</p></div>
            {transactionLinks.map((link) => {
              const linkedDocument = documents.find((document) => document.id === link.accountingDocumentId);
              return <div key={link.accountingDocumentId} className="flex flex-wrap items-center justify-between gap-2 text-[11px]"><span className="min-w-0 truncate text-muted"><Link2 className="mr-1 inline size-3.5 text-blue-600" />{linkedDocument?.name ?? link.accountingDocumentId} · {linkedDocument ? formatAmount(linkedDocument.fields.grossAmount) : 'Record unavailable'}</span><button type="button" onClick={() => onUnlink(item.id, transactionReference, link.accountingDocumentId)} className="min-h-10 shrink-0 px-2 text-rose-700 hover:underline">Remove link</button></div>;
            })}
            <div className="flex flex-col gap-2 sm:flex-row"><select value={selectedRecords[selectionKey] ?? ''} onChange={(event) => setSelectedRecords((current) => ({ ...current, [selectionKey]: event.target.value }))} aria-label={`Choose accounting record for ${transactionReference}`} className="h-11 min-w-0 flex-1 rounded-xl border hairline bg-bg/50 px-3 text-sm sm:h-10 sm:text-xs"><option value="">Choose invoice, receipt, or cash record</option>{accountingDocuments.filter((record) => !transactionLinks.some((link) => link.accountingDocumentId === record.id)).map((record) => <option key={record.id} value={record.id}>{record.name} · {record.fields.counterparty} · {formatAmount(record.fields.grossAmount)}</option>)}</select><Button size="sm" className="min-h-11 w-full sm:min-h-9 sm:w-auto" disabled={!selectedRecords[selectionKey]} icon={<Link2 className="size-3.5" />} onClick={() => { const id = selectedRecords[selectionKey]; if (!id) return; onLink(item.id, transactionReference, id); setSelectedRecords((current) => ({ ...current, [selectionKey]: '' })); }}>Link record</Button></div>
          </div>;
        };
        return <div key={item.id} className={`space-y-3 border-b hairline px-3 py-3 transition-colors last:border-0 sm:px-5 sm:py-4 ${adminStyle ? 'hover:bg-slate-50/80' : 'hover:bg-ink/[.025]'}`}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><div className="flex min-w-0 items-center gap-2 sm:gap-3"><span className={`grid size-8 shrink-0 place-items-center rounded-xl sm:size-9 ${adminStyle ? 'bg-blue-50 text-blue-700' : 'bg-cyan/10 text-cyan'}`}><Banknote className="size-4" /></span><div className="min-w-0"><p className="truncate text-xs font-semibold">{item.fields.counterparty} · {item.fields.reference}</p><p className="mt-1 truncate text-[10px] text-muted sm:text-[11px]">{item.name} · {item.fields.documentDate} · {formatAmount(item.fields.grossAmount)}</p></div></div><Badge className="w-fit whitespace-nowrap text-[10px]" tone={links.length ? 'ok' : 'warn'}>{links.length ? `${links.length} linked` : 'Not linked'}</Badge></div>
          {transactions.length > 0 && <div className="md:hidden">
            <details className="rounded-xl border hairline bg-bg/25">
              <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3 text-[11px] font-medium"><span>{transactions.length} transaction{transactions.length === 1 ? '' : 's'}</span><span className="text-[10px] text-muted">Tap to link records</span></summary>
              <div className="space-y-2 border-t hairline p-2">{transactions.map((transaction) => renderTransaction(transaction, true))}</div>
            </details>
          </div>}
          {transactions.length > 0 && <div className="hidden space-y-2 md:block">{transactions.map((transaction) => renderTransaction(transaction, false))}</div>}
          {transactions.length === 0 && <p className="rounded-xl bg-amber-50 p-3 text-[11px] text-amber-800 sm:ml-12">No transaction rows were reliably extracted. Review the original statement; transaction-level linking is unavailable for this file.</p>}
        </div>;
      })}</div> : <EmptyPanel text="No statements match those filters. Clear the search or choose All." /> : <EmptyPanel text="Upload a bank statement to link it to invoice or receipt records." />}
      <p className="border-t hairline px-3 py-3 text-[10px] leading-4 text-muted sm:px-5">A document link is not a bank reconciliation or payment confirmation. No bank feed or credentials are connected.</p>
    </Panel>
  </div>;
}

function CorrespondenceWorkspace({ adminStyle, documents, questions, userName, onOpen, onCreateFollowUp, onReply }: {
  adminStyle: boolean;
  documents: DemoDocument[];
  questions: ClientAssistantQuestion[];
  userName: string;
  onOpen: (id: string) => void;
  onCreateFollowUp: (document: DemoDocument) => void;
  onReply: (id: string, text: string, from: string) => void;
}) {
  const [section, setSection] = useState<'letters' | 'inbox'>('letters');
  const awaitingCount = questions.filter((item) => item.replies.length === 0).length;
  return <div className="space-y-5">
    <div className="grid grid-cols-2 gap-1 rounded-xl border hairline bg-bg/60 p-1 md:hidden" role="tablist" aria-label="Correspondence sections">
      {([
        ['letters', 'Letters'],
        ['inbox', `Client inbox · ${awaitingCount}`],
      ] as const).map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={section === id} onClick={() => setSection(id)} className={`min-h-11 rounded-lg px-2 text-[11px] font-medium transition-colors ${section === id ? 'bg-white text-blue-700 shadow-sm' : 'text-muted hover:text-ink'}`}>{label}</button>)}
    </div>
    <div className={section === 'letters' ? '' : 'hidden md:block'}>
      <CorrespondencePanel adminStyle={adminStyle} documents={documents} onOpen={onOpen} onCreateFollowUp={onCreateFollowUp} />
    </div>
    <div className={section === 'inbox' ? '' : 'hidden md:block'}>
      <ClientAssistantInbox adminStyle={adminStyle} questions={questions} userName={userName} onReply={onReply} />
    </div>
  </div>;
}

function CorrespondencePanel({ adminStyle, documents, onOpen, onCreateFollowUp }: { adminStyle: boolean; documents: DemoDocument[]; onOpen: (id: string) => void; onCreateFollowUp: (document: DemoDocument) => void }) {
  const [search, setSearch] = useState('');
  const letters = documents.filter((item) => item.category === 'correspondence');
  const visibleLetters = letters.filter((item) => `${item.name} ${item.fields.counterparty} ${item.note ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()));
  const pendingCount = letters.filter((item) => item.status !== 'approved').length;
  return <Panel className={`overflow-hidden ${adminStyle ? '!rounded-3xl !border-white/80 !bg-white/90 shadow-[0_24px_60px_-34px_rgba(60,80,140,.35)]' : ''}`}><div className="grid gap-3 border-b hairline px-3 py-3 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:px-5 sm:py-4"><div className="flex items-center justify-between gap-2"><div><h2 className="text-sm font-semibold sm:text-base">Tax-office & client correspondence</h2><p className="mt-1 text-[10px] text-muted sm:text-xs">Deadlines and action owners from the demo register</p></div><Badge className="shrink-0 text-[10px]" tone={pendingCount ? 'warn' : 'ok'}>{pendingCount} open</Badge></div><div className="flex w-full items-center gap-2 sm:w-auto"><label className="relative min-w-0 flex-1 sm:w-56"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search correspondence" placeholder="Search letters" className="h-11 w-full rounded-xl border hairline bg-bg/50 pl-9 pr-3 text-sm sm:h-10 sm:text-xs" /></label><span className="shrink-0 text-[10px] text-muted">{visibleLetters.length} shown</span></div></div>
    {visibleLetters.map((item) => <div key={item.id} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 border-b hairline px-3 py-3 last:border-0 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] sm:gap-3 sm:px-5 sm:py-4 ${adminStyle ? 'hover:bg-slate-50/80' : ''}`}><div className="flex min-w-0 items-center gap-2 sm:gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-xl bg-violet/10 text-violet sm:size-9"><MessageSquareText className="size-4" /></span><div className="min-w-0"><p className="truncate text-xs font-semibold">{item.fields.counterparty || item.name}</p><p className="mt-1 truncate text-[10px] text-muted sm:text-[11px]">{item.name} · {item.fields.reference || item.note || 'No reference recorded'}</p><p className="mt-0.5 truncate text-[9px] text-muted">{item.note ?? 'No extracted follow-up details'}</p></div></div><Badge className="w-fit whitespace-nowrap text-[10px]" tone={item.status === 'approved' ? 'ok' : 'warn'}>{item.status === 'approved' ? 'Resolved' : item.status === 'needs_information' ? 'Awaiting client' : 'Follow-up'}</Badge><div className="col-span-2 flex gap-2 sm:col-span-1"><Button size="sm" className="min-h-10 min-w-0 flex-1 px-2 sm:min-h-9 sm:flex-none" onClick={() => onCreateFollowUp(item)} icon={<Plus className="size-3.5" />}>Create task</Button><Button size="sm" className="min-h-10 min-w-0 flex-1 px-2 sm:min-h-9 sm:flex-none" onClick={() => onOpen(item.id)}>Open review</Button></div></div>)}
    {letters.length > 0 && visibleLetters.length === 0 && <EmptyPanel text="No letters match this search." />}
    {!letters.length && <EmptyPanel text="No correspondence has been added." />}
  </Panel>;
}

function ClientAssistantInbox({ adminStyle, questions, userName, onReply }: {
  adminStyle: boolean;
  questions: ClientAssistantQuestion[];
  userName: string;
  onReply: (id: string, text: string, from: string) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<'all' | 'awaiting' | 'replied'>('all');
  const [search, setSearch] = useState('');
  const visibleQuestions = questions.filter((question) => {
    const hasReply = question.replies.length > 0;
    const matchesFilter = filter === 'all' || (filter === 'awaiting' ? !hasReply : hasReply);
    const matchesSearch = `${question.question} ${question.clientId}`.toLowerCase().includes(search.trim().toLowerCase());
    return matchesFilter && matchesSearch;
  });
  return <Panel className={`overflow-hidden ${adminStyle ? '!rounded-3xl !border-white/80 !bg-white/90 shadow-[0_24px_60px_-34px_rgba(60,80,140,.35)]' : ''}`}>
    <div className="space-y-3 border-b hairline px-3 py-3 sm:px-5 sm:py-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><div className="flex items-center gap-2"><MessageSquareText className="size-4 text-cyan" /><h2 className="text-sm font-semibold sm:text-base">Client assistant questions</h2></div><p className="mt-1 text-[10px] text-muted sm:text-xs">Replies appear in their client chat · demo messages stay in this browser.</p></div><Badge className="text-[10px]" tone={questions.some((item) => item.replies.length === 0) ? 'warn' : 'ok'}>{questions.filter((item) => item.replies.length === 0).length} awaiting</Badge></div>
      <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-center"><div className="flex rounded-full bg-bg/70 p-1">{(['all', 'awaiting', 'replied'] as const).map((value) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)} className={`min-h-9 rounded-full px-3 text-[10px] font-medium capitalize ${filter === value ? 'bg-white text-blue-700 shadow-sm' : 'text-muted'}`}>{value}</button>)}</div><label className="relative min-w-0 flex-1 sm:max-w-56"><Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted" /><input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search client questions" placeholder="Search questions" className="h-11 w-full rounded-xl border hairline bg-bg/50 pl-9 pr-3 text-sm sm:h-9 sm:text-xs" /></label></div></div>
    {questions.length ? visibleQuestions.length ? <ul className="divide-y divide-line/10">{visibleQuestions.map((item) => {
      return <li key={item.id} className={`space-y-3 p-3 sm:p-5 ${adminStyle ? 'transition-colors hover:bg-slate-50/60' : ''}`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0"><p className="truncate text-xs font-semibold">Client <span className="font-normal text-muted">· {item.clientId}</span></p><p className="mt-2 text-sm">{item.question}</p><p className="mt-1 text-[10px] text-muted sm:text-[11px]">{new Date(item.createdAt).toLocaleString()}</p></div>
          <Badge className="shrink-0 text-[10px]" tone={item.replies.length ? 'ok' : 'warn'}>{item.replies.length ? 'Replied' : 'Awaiting reply'}</Badge>
        </div>
        {item.references.length > 0 && <p className="text-[11px] text-muted">Context references: {item.references.join('; ')}</p>}
        {item.replies.map((reply, index) => <p key={`${reply.createdAt}-${index}`} className="rounded-lg border border-green/15 bg-green/5 p-3 text-xs"><span className="font-medium text-green">{reply.from}:</span> {reply.text} <span className="text-muted">· {new Date(reply.createdAt).toLocaleString()}</span></p>)}
        <form className="flex flex-wrap gap-2" onSubmit={(event) => {
          event.preventDefault();
          const reply = drafts[item.id]?.trim();
          if (!reply) return;
          onReply(item.id, reply, userName);
          setDrafts((current) => ({ ...current, [item.id]: '' }));
        }}>
          <input value={drafts[item.id] ?? ''} onChange={(event) => setDrafts((current) => ({ ...current, [item.id]: event.target.value }))} aria-label={`Reply to ${item.clientId}`} placeholder="Write a reply visible in the client's chat" className="h-11 min-w-0 flex-1 basis-full rounded-lg border hairline bg-bg/60 px-3 text-base sm:h-10 sm:basis-48 sm:text-xs" />
          <Button type="submit" size="sm" className="min-h-11 w-full sm:min-h-9 sm:w-auto" disabled={!drafts[item.id]?.trim()}>Send demo reply</Button>
        </form>
      </li>;
    })}</ul> : <EmptyPanel text="No questions match this inbox view." /> : <EmptyPanel text="No client questions have been sent to the team in this browser session." />}
  </Panel>;
}

function PayrollPanel({ adminStyle, documents, drafts, approvalsEnabled, onCreateDraft, onValidate, onApprove }: {
  adminStyle: boolean;
  documents: DemoDocument[];
  drafts: DemoPayrollDraft[];
  approvalsEnabled: boolean;
  onCreateDraft: (document: DemoDocument) => void;
  onValidate: (draft: DemoPayrollDraft) => void;
  onApprove: (draft: DemoPayrollDraft) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ready' | 'review'>('all');
  const payroll = documents.filter((item) => item.category === 'payroll' || item.category === 'employee_record');
  const visiblePayroll = payroll.filter((item) => {
    const matchesSearch = `${item.name} ${item.fields.counterparty} ${labelFor(item.category)}`.toLowerCase().includes(search.trim().toLowerCase());
    const matchesStatus = statusFilter === 'all' || (statusFilter === 'ready' ? item.status === 'approved' : item.status !== 'approved');
    return matchesSearch && matchesStatus;
  });
  const approvedCount = drafts.filter((draft) => draft.status === 'approved').length;
  const validatedCount = drafts.filter((draft) => draft.status === 'validated').length;
  return <div className="space-y-5"><div className={`rounded-2xl border p-4 text-xs leading-5 ${adminStyle ? 'border-amber-200 bg-amber-50/80 text-amber-900' : 'border-warn/20 bg-warn/5 text-muted'}`}><LockKeyhole className={`mr-1.5 inline size-4 align-[-3px] ${adminStyle ? 'text-amber-600' : 'text-warn'}`} />Payroll and employee records are highly sensitive. Use dummy records only in this demo; no access controls are enforced here.</div>
    <div className="grid grid-cols-3 gap-2 sm:gap-3"><Metric adminStyle={adminStyle} title="Payroll records" value={payroll.length} icon={FileText} /><Metric adminStyle={adminStyle} title="Validated drafts" value={validatedCount} icon={ClipboardCheck} /><Metric adminStyle={adminStyle} title="Approved drafts" value={approvedCount} icon={CheckCircle2} /></div>
    <Panel className={`overflow-hidden ${adminStyle ? '!rounded-3xl !border-white/80 !bg-white/90 shadow-[0_24px_60px_-34px_rgba(60,80,140,.35)]' : ''}`}><div className="flex flex-wrap items-center justify-between gap-3 border-b hairline px-4 py-4 sm:px-5"><div><h2 className="font-semibold">Payroll documents</h2><p className="mt-1 text-xs text-muted">Payslips, timesheets, sick notes and employee records · fictional documents only</p></div><div className="flex w-full gap-2 sm:w-auto"><label className="relative min-w-0 flex-1 sm:w-52"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search payroll records" placeholder="Search records" className="h-10 w-full rounded-xl border hairline bg-bg/50 pl-9 pr-3 text-xs" /></label><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)} aria-label="Filter payroll status" className="h-10 rounded-xl border hairline bg-bg/50 px-2 text-xs"><option value="all">All status</option><option value="ready">Ready</option><option value="review">Needs review</option></select></div></div>
      {visiblePayroll.map((item) => {
        const draft = drafts.find((candidate) => candidate.documentId === item.id);
        return <div key={item.id} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 border-b hairline px-3 py-3 last:border-0 sm:px-5 sm:py-4 ${adminStyle ? 'hover:bg-slate-50/80' : ''}`}><div className="flex min-w-0 items-center gap-2 sm:gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-xl bg-green/10 text-green sm:size-9"><Wallet className="size-4" /></span><span className="min-w-0"><span className="block truncate text-xs font-semibold">{item.name}</span><span className="mt-1 block truncate text-[10px] text-muted sm:text-[11px]">{labelFor(item.category)} · {item.fields.counterparty} · {item.fields.documentDate}</span></span></div><Badge className="w-fit whitespace-nowrap text-[10px]" tone={draft?.status === 'approved' ? 'ok' : draft?.status === 'validated' ? 'cyan' : 'warn'}>{draft ? `Draft ${draft.status}` : 'No draft'}</Badge><div className="col-span-2 flex gap-2 sm:col-span-1">{!draft ? <Button size="sm" className="flex-1 sm:flex-none" onClick={() => onCreateDraft(item)}>Create draft</Button> : <><Button size="sm" className="min-w-0 flex-1 px-2 sm:flex-none" disabled={draft.status === 'approved'} onClick={() => onValidate(draft)}>Validate draft</Button><Button size="sm" className="min-w-0 flex-1 px-2 sm:flex-none" variant="primary" disabled={!approvalsEnabled || draft.status !== 'validated'} onClick={() => onApprove(draft)}>Approve draft</Button></>}</div>
          {draft && <div className="grid gap-2 rounded-xl bg-bg/50 p-3 text-[11px] sm:grid-cols-4"><p><span className="text-muted">Employee:</span> {draft.employee || 'Not detected'}</p><p><span className="text-muted">Pay period:</span> {draft.payPeriod || 'Not detected'}</p><p><span className="text-muted">Gross:</span> {formatAmount(draft.grossAmount)}</p><p><span className="text-muted">Net:</span> {formatAmount(draft.netAmount)}</p>{draft.validationIssues.length > 0 && <ul role="alert" className="list-inside list-disc text-rose-700 sm:col-span-4">{draft.validationIssues.map((issue) => <li key={issue}>{issue}</li>)}</ul>}</div>}
          <p className="text-[10px] text-muted">Source: {new Date(item.createdAt).toLocaleDateString()} · approval is a bookkeeping review only; no salary payment is made.</p>
        </div>;
      })}
      {!payroll.length && <EmptyPanel text="Upload payroll or employee records to start a demo register." />}
      {payroll.length > 0 && visiblePayroll.length === 0 && <EmptyPanel text="No payroll records match those filters." />}
    </Panel>
  </div>;
}

function TasksPanel({ adminStyle, tasks, documents, userName, onCreate, onToggle, onOpenDocument }: {
  adminStyle: boolean;
  tasks: DemoFollowUpTask[];
  documents: DemoDocument[];
  userName: string;
  onCreate: (task: Omit<DemoFollowUpTask, 'id' | 'status' | 'createdAt'>) => void;
  onToggle: (id: string) => void;
  onOpenDocument: (id: string) => void;
}) {
  const [view, setView] = useState<'all' | 'open' | 'completed'>('all');
  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10));
  const [error, setError] = useState('');
  const visibleTasks = tasks.filter((task) => {
    const matchesView = view === 'all' || (view === 'completed' ? task.status === 'completed' : task.status === 'open');
    const linkedDocument = documents.find((document) => document.id === task.documentId);
    const matchesSearch = `${task.title} ${task.owner} ${task.clientId ?? ''} ${linkedDocument?.name ?? ''}`.toLowerCase().includes(search.trim().toLowerCase());
    return matchesView && matchesSearch;
  });
  const submit = (event: ChangeEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim() || !dueDate) {
      setError('Add a task title and due date.');
      return;
    }
    onCreate({
      title: title.trim(),
      clientId: documents.find((document) => document.id === documentId)?.clientId,
      documentId: documentId || undefined,
      dueDate,
      owner: userName,
    });
    setTitle('');
    setDocumentId('');
    setError('');
  };
  return <div className="space-y-5">
    <Panel className={`p-4 sm:p-5 ${adminStyle ? '!rounded-3xl !border-white/80 !bg-white/90 shadow-[0_24px_60px_-34px_rgba(60,80,140,.35)]' : ''}`}>
      <h2 className="font-semibold">Create a follow-up</h2><p className="mt-1 text-xs text-muted">Tasks can be linked to an existing document or clarification.</p>
      <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(180px,.8fr)_150px_auto] sm:items-end">
        <Field label="Task title"><Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Confirm invoice reference" /></Field>
        <Field label="Link document"><select value={documentId} onChange={(event) => setDocumentId(event.target.value)} className="h-11 w-full rounded-lg border hairline bg-bg2 px-3 text-sm"><option value="">No linked document</option>{documents.map((document) => <option key={document.id} value={document.id}>{document.name}</option>)}</select></Field>
        <Field label="Due date"><Input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></Field>
        <Button type="submit" variant="primary" icon={<Plus className="size-4" />}>Add task</Button>
      </form>
      {error && <p role="alert" className="mt-2 text-xs text-rose-700">{error}</p>}
    </Panel>
    <Panel className={`overflow-hidden ${adminStyle ? '!rounded-3xl !border-white/80 !bg-white/90 shadow-[0_24px_60px_-34px_rgba(60,80,140,.35)]' : ''}`}><div className="space-y-3 border-b hairline px-4 py-4 sm:px-5"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">Tasks & reminders</h2><p className="mt-1 text-xs text-muted">Shared session tasks; clarification responses complete linked follow-ups.</p></div><Badge tone={tasks.some((task) => task.status === 'open') ? 'warn' : 'ok'}>{tasks.filter((task) => task.status === 'open').length} open</Badge></div><div className="flex flex-wrap items-center gap-2"><div className="flex rounded-full bg-bg/70 p-1">{(['all', 'open', 'completed'] as const).map((item) => <button key={item} type="button" aria-pressed={view === item} onClick={() => setView(item)} className={`rounded-full px-3 py-1.5 text-[10px] font-medium capitalize ${view === item ? 'bg-white text-blue-700 shadow-sm' : 'text-muted'}`}>{item}</button>)}</div><label className="relative min-w-0 flex-1 sm:max-w-56"><Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted" /><input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search tasks" placeholder="Search tasks" className="h-9 w-full rounded-xl border hairline bg-bg/50 pl-9 pr-3 text-xs" /></label></div></div>
      {visibleTasks.length ? <ul className="divide-y divide-line/10">{visibleTasks.map((task) => {
        const linkedDocument = documents.find((document) => document.id === task.documentId);
        const isComplete = task.status === 'completed';
        return <li key={task.id} className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-3 py-3 sm:grid-cols-[auto_minmax(0,1fr)_120px_auto] sm:gap-3 sm:px-5 sm:py-4 ${adminStyle ? 'transition-colors hover:bg-slate-50/80' : ''}`}><button type="button" aria-label={`${isComplete ? 'Reopen' : 'Complete'} ${task.title}`} onClick={() => onToggle(task.id)} className={`grid size-10 shrink-0 place-items-center rounded-xl border ${isComplete ? 'border-green bg-green text-bg' : 'hairline hover:border-cyan/50'}`}>{isComplete && <Check className="size-3.5" />}</button><div className="min-w-0"><p className={`truncate text-xs font-semibold ${isComplete ? 'text-muted line-through' : ''}`}>{task.title}</p><p className="mt-1 truncate text-[10px] text-muted sm:text-[11px]">{task.clientId ?? 'Workspace'} · Due {task.dueDate} · {task.owner}{linkedDocument ? ` · ${linkedDocument.name}` : ''}</p></div><Badge className="w-fit whitespace-nowrap text-[10px]" tone={isComplete ? 'ok' : 'warn'}>{isComplete ? 'Done' : 'Open'}</Badge>{linkedDocument && <Button size="sm" className="col-span-3 w-full sm:col-span-1 sm:w-auto" onClick={() => onOpenDocument(linkedDocument.id)}>Open document</Button>}</li>;
      })}</ul> : <EmptyPanel text="No tasks match this view. Create a task or change the filters." />}
    </Panel>
  </div>;
}

function DocumentVisualViewer({
  record,
  showBoundingBoxes = true,
  zoom = 100,
  onDownloadFile,
  clientCompanyName,
}: {
  record: PaddleOcrRecord;
  showBoundingBoxes?: boolean;
  zoom?: number;
  onDownloadFile?: () => void;
  clientCompanyName?: string;
}) {
  const [imageError, setImageError] = useState(false);
  const [iframeError, setIframeError] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  const isPdf = /\.pdf$/i.test(record.filename);
  const isImageFile = !imageError && (record.is_image || /\.(png|jpe?g|webp|gif|bmp)$/i.test(record.filename));

  const backendUrl = getRecordDocumentUrl(record);

  useEffect(() => {
    setImageError(false);
    setIframeError(false);
    let cancelled = false;
    let objectUrl: string | null = null;

    const loadPreview = async () => {
      if (backendUrl) {
        try {
          const token = getClientAuthToken();
          const res = await fetch(backendUrl, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });
          if (res.ok) {
            const blob = await res.blob();
            if (!cancelled && blob.size > 0) {
              objectUrl = URL.createObjectURL(blob);
              setBlobUrl(objectUrl);
              return;
            }
          }
        } catch {
          // Fall back to generated preview below
        }
      }
      if (!cancelled) {
        if (isPdf) {
          objectUrl = generateClientPdfBlobUrl(record, clientCompanyName);
          setBlobUrl(objectUrl);
        } else {
          setBlobUrl(null);
        }
      }
    };

    void loadPreview();

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [record.id, record.filename, backendUrl, clientCompanyName, isPdf]);

  const effectiveDocumentUrl = blobUrl || backendUrl;

  const handleOpenInNewTab = () => {
    const targetUrl = effectiveDocumentUrl || blobUrl;
    if (targetUrl) {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div className="flex flex-col space-y-2 w-full">
      {/* Top Bar of Document Viewer */}
      <div className="flex items-center justify-between rounded-xl bg-slate-100/90 px-3 py-2 text-xs border hairline">
        <div className="flex items-center gap-2 min-w-0">
          <span className="grid size-6 place-items-center rounded-md bg-white text-blue-600 shadow-2xs border hairline shrink-0">
            {isPdf ? <FileText className="size-3.5" /> : <ImageIcon className="size-3.5" />}
          </span>
          <span className="font-semibold text-slate-800 text-[11px] truncate">
            {isPdf ? 'Original Client PDF' : 'Original Client Document Scan'}
          </span>
          <span className="text-[10px] text-muted hidden sm:inline">
            ({formatBytes(record.size_bytes)})
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            title="Open original document in new browser tab"
            onClick={handleOpenInNewTab}
            className="flex items-center gap-1 rounded-lg border hairline bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300 transition-colors shadow-2xs"
          >
            <ExternalLink className="size-3 text-blue-600" />
            <span>Open in Tab</span>
          </button>
          {onDownloadFile && (
            <button
              type="button"
              title="Download original uploaded file"
              onClick={onDownloadFile}
              className="flex items-center gap-1 rounded-lg border hairline bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 transition-colors shadow-2xs"
            >
              <Download className="size-3 text-emerald-600" />
              <span>Download</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Document Viewport */}
      <div className="relative flex min-h-[480px] max-h-[620px] w-full items-center justify-center overflow-auto rounded-2xl border hairline bg-slate-50 p-2 sm:p-3">
        {isPdf ? (
          <div className="relative w-full h-[520px] rounded-xl overflow-hidden shadow-sm bg-white border hairline">
            <iframe
              key={effectiveDocumentUrl || 'pdf-viewer'}
              src={`${effectiveDocumentUrl || blobUrl}#toolbar=1&navpanes=0`}
              title={record.filename}
              onError={() => setIframeError(true)}
              className="w-full h-full border-0 bg-white"
            />
          </div>
        ) : isImageFile && effectiveDocumentUrl ? (
          <div
            className="relative transition-transform duration-150 origin-center max-w-full"
            style={{ transform: `scale(${zoom / 100})` }}
          >
            <div className="relative rounded-xl overflow-hidden shadow-md bg-white border hairline">
              <img
                src={effectiveDocumentUrl}
                alt={record.filename}
                onError={() => setImageError(true)}
                className="max-h-[500px] max-w-full object-contain"
              />
              {showBoundingBoxes && (
                <div className="absolute inset-0 pointer-events-none">
                  {record.lines.map((line, idx) => (
                    <div
                      key={idx}
                      style={{
                        left: `${Math.min(line.box[0][0], line.box[3][0]) / 6}%`,
                        top: `${Math.min(line.box[0][1], line.box[1][1]) / 4}%`,
                        width: `${Math.max(40, (line.box[1][0] - line.box[0][0]) / 6)}%`,
                        height: '6%',
                      }}
                      className="absolute border border-emerald-500 bg-emerald-400/20 text-[9px] font-mono text-emerald-950 font-bold px-1 flex items-center"
                    >
                      <span className="bg-emerald-600 text-white text-[8px] px-1 rounded-sm mr-1">
                        {(line.confidence * 100).toFixed(0)}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center p-8 text-center space-y-3 bg-white rounded-xl border hairline w-full">
            <FileText className="size-12 text-blue-500" />
            <div>
              <h4 className="font-bold text-slate-800 text-sm">{record.filename}</h4>
              <p className="text-xs text-muted mt-1">{formatBytes(record.size_bytes)} · Client: {record.client_folder}</p>
            </div>
            <div className="flex items-center gap-2 pt-2">
              <Button size="sm" variant="primary" icon={<ExternalLink className="size-3.5" />} onClick={handleOpenInNewTab}>
                Open Document in New Tab
              </Button>
              {onDownloadFile && (
                <Button size="sm" variant="outline" icon={<Download className="size-3.5" />} onClick={onDownloadFile}>
                  Download File
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface ParsedOcrTransaction {
  date: string;
  bookingType: string;
  description: string;
  amount: string;
  amountNum: number;
  isCredit: boolean;
}

const OCR_NOISE_LINE_PATTERNS = [
  /^S\s*Sparkasse/i,
  /^Schwarzwald-Baar$/i,
  /^Sparkasse\s+Schwarzwald-Baar\b/i,
  /^Gerberstra(?:ß|ss)e\s+45\b/i,
  /^\d{5}\s+Villingen-Schwenningen\b/i,
  /^Anstalt\s+des\s+öffentlichen\s+Rechts\b/i,
  /^HRA\s+\d+\b/i,
  /^Sparkassen-Finanzgruppe\b/i,
  /^Vorstand\b/i,
  /\b(?:Arendt\s+Gruben|Florian\s+Klausmann)\b/i,
  /\b(?:Telefon|Fax)\s+0\d+/i,
  /\b(?:www\.|info@)spk-swb\.de\b/i,
  /\bSWIFT-Adresse\s*\(BIC\)/i,
  /\bBLZ\s+\d{3}\s*\d{3}\s*\d{2}\b/i,
  /\bUmsatzsteuer-ID\s+DE\d+\b/i,
  /^Kontoauszug\s+\d+\/\d{4}\b/i,
  /^Firmenkonto\s+PLUS\b/i,
  /^Datum\s+Erläuterung\s+Betrag\s+EUR\b/i,
  /^Seite\s+\d+\s+von\s+\d+$/i,
  /^---\s*PAGE\s+\d+(?:\s+OF\s+\d+)?\s*---$/i,
];

function cleanDisplayIban(raw?: string): string {
  if (!raw) return '';
  const compact = raw.replace(/\s+/g, '').toUpperCase();
  const deMatch = compact.match(/^(DE\d{20})/);
  return deMatch ? deMatch[1] : compact;
}

function normalizeBookingType(rawType: string): { bookingType: string; extraDesc: string } {
  const trimmed = rawType.trim();
  const wertMatch = trimmed.match(/^(Echtzeitüberweisung|Überweisung|Lastschriften?|Abrechnung(?:\s+\d{2}\.\d{2}\.\d{4})?)\s*\/\s*(Wert:\s*\d{2}\.\d{2}\.\d{4})$/i);
  if (wertMatch) {
    const baseType = wertMatch[1].replace(/\s+\d{2}\.\d{2}\.\d{4}$/, '').trim();
    return { bookingType: baseType, extraDesc: wertMatch[2].trim() };
  }
  if (/^Abrechnung\s+\d{2}\.\d{2}\.\d{4}$/i.test(trimmed)) {
    return { bookingType: 'Abrechnung', extraDesc: trimmed.replace(/^Abrechnung\s+/i, '').trim() };
  }
  if (/\/\/|Debitk\.|VISA\s+Debit/i.test(trimmed)) {
    return { bookingType: 'Kartenzahlung', extraDesc: trimmed };
  }
  return { bookingType: trimmed, extraDesc: '' };
}

function parseGermanAmountToNumber(raw: string): number {
  let s = raw.trim().replace(/(?:EUR|€)/gi, '').replace(/\s+/g, '');
  let sign = 1;
  if (s.endsWith('-')) {
    sign = -1;
    s = s.slice(0, -1);
  } else if (s.endsWith('+')) {
    s = s.slice(0, -1);
  }
  if (s.startsWith('-')) {
    sign = -1;
    s = s.slice(1);
  } else if (s.startsWith('+')) {
    s = s.slice(1);
  }
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    // Whichever separator appears last is the decimal separator
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    s = s.replace(',', '.');
  } else if (hasDot && /\.\d{3}$/.test(s)) {
    // e.g. 1.234 without decimals
    s = s.replace(/\./g, '');
  }
  const num = Number.parseFloat(s);
  return Number.isFinite(num) ? sign * num : 0;
}

function parseBankTransactionsFromOcr(rawText: string): ParsedOcrTransaction[] {
  if (!rawText) return [];
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const txList: ParsedOcrTransaction[] = [];
  const dateHeaderRe = /^(\d{2}\.\d{2}\.\d{4}|\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})(?:\s+\d{2}\.\d{2}\.\d{4})?\s+(.+)$/;
  const amtPattern = '(?:[+-]?\\d{1,3}(?:[.,]\\d{3})*[.,]\\d{2}[+-]?|[+-]?\\d+[.,]\\d{2}[+-]?)(?:\\s*(?:EUR|€))?';
  const standaloneAmountRe = new RegExp(`^(${amtPattern})$`, 'i');
  const trailingAmountRe = new RegExp(`^(.+?)\\s+(${amtPattern})$`, 'i');
  const endSectionRe = /^(?:Kontostand\s+am|Rechnungsabschluss:|Hinweise\s+zum\s+Kontoauszug|Übertrag\s+auf\s+Blatt|Übertrag\s+von\s+Blatt)/i;

  let current: { date: string; bookingType: string; descParts: string[]; amount: string | null } | null = null;
  let inFooterNotes = false;

  const flushCurrent = () => {
    if (!current || !current.amount) {
      current = null;
      return;
    }
    const desc = current.descParts.join(' ').replace(/\s+/g, ' ').trim();
    const num = parseGermanAmountToNumber(current.amount);
    txList.push({
      date: current.date,
      bookingType: current.bookingType,
      description: desc || current.bookingType,
      amount: num.toFixed(2),
      amountNum: num,
      isCredit: num >= 0,
    });
    current = null;
  };

  for (const line of lines) {
    if (OCR_NOISE_LINE_PATTERNS.some((re) => re.test(line))) {
      flushCurrent();
      inFooterNotes = false;
      continue;
    }
    if (endSectionRe.test(line)) {
      flushCurrent();
      if (/^(?:Rechnungsabschluss:|Hinweise\s+zum\s+Kontoauszug)/i.test(line)) {
        inFooterNotes = true;
      }
      continue;
    }

    const headerMatch = line.match(dateHeaderRe);
    if (headerMatch) {
      inFooterNotes = false;
      flushCurrent();
      const date = headerMatch[1];
      let rest = headerMatch[2].trim();
      let inlineAmount: string | null = null;
      const trailMatch = rest.match(trailingAmountRe);
      if (trailMatch && !/\d{2}\.\d{2}\.\d{4}/.test(trailMatch[2])) {
        rest = trailMatch[1].trim();
        inlineAmount = trailMatch[2];
      }
      const normalized = normalizeBookingType(rest);
      current = {
        date,
        bookingType: normalized.bookingType,
        descParts: normalized.extraDesc ? [normalized.extraDesc] : [],
        amount: inlineAmount,
      };
      continue;
    }

    if (inFooterNotes || !current) continue;

    const amtMatch = line.match(standaloneAmountRe);
    if (amtMatch && !current.amount) {
      current.amount = amtMatch[1];
      flushCurrent();
      continue;
    }

    const trailMatch = line.match(trailingAmountRe);
    if (trailMatch && !current.amount && !/\d{2}\.\d{2}\.\d{4}/.test(trailMatch[2])) {
      current.descParts.push(trailMatch[1].trim());
      current.amount = trailMatch[2];
      flushCurrent();
      continue;
    }

    current.descParts.push(line);
  }

  flushCurrent();
  return txList;
}

function OcrReadableViewer({
  record,
  compact = false,
  onCopyRaw,
  copied,
}: {
  record: PaddleOcrRecord;
  compact?: boolean;
  onCopyRaw: () => void;
  copied: boolean;
}) {
  const transactions = useMemo(() => parseBankTransactionsFromOcr(record.raw_text), [record.raw_text]);
  const [tab, setTab] = useState<'transactions' | 'lines' | 'raw'>(
    transactions.length >= 2 ? 'transactions' : 'lines'
  );

  useEffect(() => {
    setTab(transactions.length >= 2 ? 'transactions' : 'lines');
  }, [record.id, transactions.length]);

  const formattedLines = useMemo(() => {
    const rawLines = (record.raw_text || '').split(/\r?\n/);
    const confByLine = new Map<number, number>();
    for (const l of record.lines || []) {
      confByLine.set(l.line_no, l.confidence);
    }
    let lineCounter = 0;
    return rawLines.map((text, idx) => {
      const trimmed = text.trim();
      const isPageMarker = /^---\s*PAGE\s+\d+(?:\s+OF\s+\d+)?\s*---$/i.test(trimmed) || /^Seite\s+\d+\s+von\s+\d+$/i.test(trimmed);
      if (trimmed && !isPageMarker) {
        lineCounter += 1;
      }
      return {
        key: idx,
        lineNo: trimmed && !isPageMarker ? lineCounter : null,
        text: text.replace(/\s{6,}/g, '   '),
        isEmpty: !trimmed,
        isPageMarker,
        confidence: trimmed && !isPageMarker ? confByLine.get(lineCounter) : undefined,
      };
    });
  }, [record.raw_text, record.lines]);

  const maxHeightClass = compact ? 'max-h-72' : 'max-h-[380px]';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border hairline bg-slate-100 p-0.5 text-[11px]">
          {transactions.length >= 2 && (
            <button
              type="button"
              onClick={() => setTab('transactions')}
              className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${tab === 'transactions' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              Transactions ({transactions.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('lines')}
            className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${tab === 'lines' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            Readable Lines ({record.lines_count})
          </button>
          <button
            type="button"
            onClick={() => setTab('raw')}
            className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${tab === 'raw' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            Raw Stream
          </button>
        </div>

        <button
          type="button"
          onClick={onCopyRaw}
          className="text-blue-600 font-semibold hover:underline flex items-center gap-1 text-[11px]"
        >
          {copied ? <CheckCheck className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
          {copied ? 'Copied!' : 'Copy Full Stream'}
        </button>
      </div>

      {tab === 'transactions' && transactions.length >= 2 && (
        <div className={`rounded-xl border hairline bg-white overflow-auto ${maxHeightClass}`}>
          <table className="w-full text-left text-[11px] border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-100/95 backdrop-blur-xs text-[10px] font-bold uppercase tracking-wide text-slate-600 border-b hairline">
              <tr>
                <th className="px-3 py-2 whitespace-nowrap">Date</th>
                <th className="px-3 py-2 whitespace-nowrap">Type</th>
                <th className="px-3 py-2">Description / Counterparty</th>
                <th className="px-3 py-2 text-right whitespace-nowrap">Amount (EUR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.map((tx, idx) => (
                <tr key={idx} className="hover:bg-slate-50/90 align-top">
                  <td className="px-3 py-2 font-mono text-[10.5px] text-slate-700 whitespace-nowrap tabular-nums">
                    {tx.date}
                  </td>
                  <td className="px-3 py-2 font-medium text-slate-800 whitespace-nowrap">
                    {tx.bookingType}
                  </td>
                  <td className="px-3 py-2 text-slate-600 break-words leading-relaxed">
                    {tx.description}
                  </td>
                  <td
                    className={`px-3 py-2 text-right font-mono font-bold whitespace-nowrap tabular-nums ${tx.isCredit ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                  >
                    {tx.isCredit ? '+' : ''}
                    {tx.amountNum.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'lines' && (
        <div className={`rounded-xl border border-slate-800 bg-slate-950 text-slate-100 overflow-auto font-mono text-[11px] ${maxHeightClass}`}>
          <div className="divide-y divide-slate-800/60">
            {formattedLines.map((item) => {
              if (item.isEmpty) return null;
              if (item.isPageMarker) {
                return (
                  <div
                    key={item.key}
                    className="bg-slate-900/95 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-cyan-300 border-y border-slate-800"
                  >
                    {item.text.replace(/^-+\s*|\s*-+$/g, '')}
                  </div>
                );
              }
              return (
                <div key={item.key} className="flex items-start gap-2.5 px-3 py-1 hover:bg-slate-900/70">
                  <span className="w-8 shrink-0 select-none text-right text-[10px] text-slate-500 tabular-nums pt-0.5">
                    {item.lineNo !== null ? String(item.lineNo).padStart(3, '0') : ''}
                  </span>
                  <span className="flex-1 whitespace-pre-wrap break-words leading-relaxed text-slate-100">
                    {item.text}
                  </span>
                  {item.confidence !== undefined && (
                    <span className="shrink-0 select-none text-[10px] text-emerald-400/90 tabular-nums pt-0.5">
                      {(item.confidence * 100).toFixed(0)}%
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'raw' && (
        <pre className={`rounded-xl border border-slate-800 bg-slate-950 p-3.5 text-[11px] font-mono text-slate-100 overflow-auto whitespace-pre leading-relaxed ${maxHeightClass}`}>
          {record.raw_text}
        </pre>
      )}
    </div>
  );
}

interface XlsxSheetInput {
  name: string;
  headers: string[];
  rows: (string | number)[][];
}

function escapeXml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(idx: number): string {
  let n = idx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function buildXlsxBlob(sheets: XlsxSheetInput[]): Blob {
  const safeSheets = sheets.map((s, idx) => ({
    ...s,
    name: (s.name.replace(/[\\/?*[\]:]/g, ' ').trim() || `Sheet${idx + 1}`).slice(0, 31),
  }));

  const files: Record<string, Uint8Array> = {};

  const contentTypeOverrides = safeSheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');

  files['[Content_Types].xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    contentTypeOverrides +
    `</Types>`
  );

  files['_rels/.rels'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`
  );

  const sheetNodes = safeSheets
    .map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join('');

  files['xl/workbook.xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets>${sheetNodes}</sheets>` +
    `</workbook>`
  );

  const wbRels = safeSheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join('');

  files['xl/_rels/workbook.xml.rels'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    wbRels +
    `<Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`
  );

  files['xl/styles.xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<fonts count="2">` +
    `<font><sz val="10"/><name val="Calibri"/><color rgb="FF0F172A"/></font>` +
    `<font><b/><sz val="10"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>` +
    `</fonts>` +
    `<fills count="3">` +
    `<fill><patternFill patternType="none"/></fill>` +
    `<fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill>` +
    `</fills>` +
    `<borders count="2">` +
    `<border><left/><right/><top/><bottom/><diagonal/></border>` +
    `<border><left style="thin"><color rgb="FFE2E8F0"/></left><right style="thin"><color rgb="FFE2E8F0"/></right><top style="thin"><color rgb="FFE2E8F0"/></top><bottom style="thin"><color rgb="FFE2E8F0"/></bottom><diagonal/></border>` +
    `</borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="4">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>` +
    `<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>` +
    `<xf numFmtId="2" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>` +
    `<xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>` +
    `</cellXfs>` +
    `</styleSheet>`
  );

  safeSheets.forEach((sheet, idx) => {
    const allRows = [sheet.headers, ...sheet.rows];
    const colCount = Math.max(sheet.headers.length, ...sheet.rows.map((r) => r.length), 1);
    const widths = Array.from({ length: colCount }, (_, c) => {
      let maxLen = 10;
      for (const row of allRows.slice(0, 200)) {
        const val = row[c] === undefined || row[c] === null ? '' : String(row[c]);
        maxLen = Math.max(maxLen, Math.min(54, val.length + 3));
      }
      return maxLen;
    });

    const colsXml = `<cols>${widths
      .map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`)
      .join('')}</cols>`;

    const rowsXml = allRows
      .map((row, rIdx) => {
        const isHeader = rIdx === 0;
        const cellsXml = Array.from({ length: colCount }, (_, cIdx) => {
          const ref = `${colLetter(cIdx)}${rIdx + 1}`;
          const rawVal = row[cIdx];
          if (!isHeader && typeof rawVal === 'number' && Number.isFinite(rawVal)) {
            const numStyle = Number.isInteger(rawVal) ? '3' : '2';
            return `<c r="${ref}" s="${numStyle}"><v>${rawVal}</v></c>`;
          }
          const str = rawVal === undefined || rawVal === null ? '' : String(rawVal);
          const styleId = isHeader ? '1' : '0';
          return `<c r="${ref}" t="inlineStr" s="${styleId}"><is><t xml:space="preserve">${escapeXml(str)}</t></is></c>`;
        }).join('');
        return `<row r="${rIdx + 1}"${isHeader ? ' ht="22" customHeight="1"' : ''}>${cellsXml}</row>`;
      })
      .join('');

    files[`xl/worksheets/sheet${idx + 1}.xml`] = strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
      colsXml +
      `<sheetData>${rowsXml}</sheetData>` +
      `</worksheet>`
    );
  });

  const zipped = zipSync(files, { level: 6 });
  return new Blob([Uint8Array.from(zipped)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function PaddleOcrPanel({
  adminStyle,
  realClients,
}: {
  adminStyle: boolean;
  realClients: DemoRoleAssignment[];
}) {
  const [records, setRecords] = useState<PaddleOcrRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedClient, setSelectedClient] = useState<string>('all');
  const [category, setCategory] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'verified' | 'reupload'>('all');
  const [viewMode, setViewMode] = useState<'table' | 'split' | 'grid'>('split');
  const [selectedRecord, setSelectedRecord] = useState<PaddleOcrRecord | null>(null);
  const [inspectModalRecord, setInspectModalRecord] = useState<PaddleOcrRecord | null>(null);
  const [inspectTab, setInspectTab] = useState<'entities' | 'text' | 'blocks'>('entities');
  const [showBoundingBoxes, setShowBoundingBoxes] = useState(true);
  const [zoom, setZoom] = useState(100);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadRecords = async () => {
    setLoading(true);
    try {
      const data = await fetchPaddleOcrRecords(
        selectedClient !== 'all' ? selectedClient : undefined,
        category !== 'all' ? category : undefined
      );
      setRecords(data);
      if (data.length > 0 && !selectedRecord) {
        setSelectedRecord(data[0]);
      }
    } catch (err) {
      console.error('Error fetching OCR records:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRecords();

    const handleOcrChange = () => {
      loadRecords();
    };
    const handleDriveChange = () => {
      loadRecords();
    };

    window.addEventListener('fintax-paddle-ocr-records-changed', handleOcrChange);
    window.addEventListener('fintax-drive-files-changed', handleDriveChange);

    return () => {
      window.removeEventListener('fintax-paddle-ocr-records-changed', handleOcrChange);
      window.removeEventListener('fintax-drive-files-changed', handleDriveChange);
    };
  }, [selectedClient, category]);

  const clientNameFor = (clientFolder: string) => {
    const found = realClients.find(
      (c) => (c as any).client_folder?.toLowerCase() === clientFolder?.toLowerCase()
    );
    if (found) return (found as any).company || found.name;
    if (clientFolder.includes('fintax')) return 'Fintax';
    if (clientFolder.includes('haris') || clientFolder.includes('muster')) return 'Muster GmbH';
    return clientFolder;
  };

  const visibleRows = useMemo(() => {
    return records.filter((rec) => {
      const matchesClient =
        selectedClient === 'all' ||
        rec.client_folder.toLowerCase() === selectedClient.toLowerCase();
      const matchesCategory =
        category === 'all' || rec.category.toLowerCase() === category.toLowerCase();
      const isReupload = !!(rec.warning || rec.status.includes('Needs Re-upload'));
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'verified' && !isReupload) ||
        (statusFilter === 'reupload' && isReupload);
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        rec.filename.toLowerCase().includes(q) ||
        rec.client_folder.toLowerCase().includes(q) ||
        (rec.entities.counterparty || '').toLowerCase().includes(q) ||
        (rec.entities.reference || '').toLowerCase().includes(q) ||
        (rec.raw_text || '').toLowerCase().includes(q);
      return matchesClient && matchesCategory && matchesStatus && matchesSearch;
    });
  }, [records, selectedClient, category, statusFilter, search]);

  const verifiedCount = useMemo(
    () => records.filter((r) => !r.warning && !r.status.includes('Needs Re-upload')).length,
    [records]
  );
  const reuploadCount = useMemo(
    () => records.filter((r) => r.warning || r.status.includes('Needs Re-upload')).length,
    [records]
  );
  const avgConfidence = useMemo(() => {
    if (records.length === 0) return '98.5%';
    const avg = records.reduce((acc, r) => acc + r.ocr_confidence, 0) / records.length;
    return `${(avg * 100).toFixed(1)}%`;
  }, [records]);

  const handleTestUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    setNotice(null);
    try {
      const targetFolder = selectedClient !== 'all' ? selectedClient : '07_002_haris';
      const newRec = await triggerPaddleOcr(file, targetFolder, category !== 'all' ? category : 'Accounting');
      setNotice(`PaddleOCR extraction completed for ${file.name} (Confidence: ${(newRec.ocr_confidence * 100).toFixed(1)}%)`);
      await loadRecords();
      setSelectedRecord(newRec);
      setInspectModalRecord(newRec);
    } catch (err) {
      setNotice('PaddleOCR extraction failed. Please try again.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeleteOcrRecord = async (record: PaddleOcrRecord) => {
    if (!window.confirm(`Delete "${record.filename}" from PaddleOCR Records, the website vault, and Google Drive?`)) {
      return;
    }
    await deletePaddleOcrRecord(record.id, record.filename);
    setRecords((prev) => {
      const next = prev.filter((r) => r.id !== record.id);
      if (selectedRecord?.id === record.id) {
        setSelectedRecord(next[0] ?? null);
      }
      return next;
    });
    if (inspectModalRecord?.id === record.id) {
      setInspectModalRecord(null);
    }
    setNotice(`Deleted "${record.filename}" from PaddleOCR Records, portal, and Google Drive.`);
  };

  const handleCopyText = (text: string, key = 'all') => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  // DIRECT DOWNLOAD 1: CLIENT UPLOADED FILE
  const handleDownloadClientFile = (record: PaddleOcrRecord) => {
    if (record.preview_url) {
      const a = document.createElement('a');
      a.href = record.preview_url;
      a.download = record.filename;
      a.target = '_blank';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }

    const docUrl = getRecordDocumentUrl(record);
    if (docUrl && !record.id.startsWith('ocr-seed-')) {
      const a = document.createElement('a');
      a.href = `${docUrl}${docUrl.includes('?') ? '&' : '?'}download=true`;
      a.download = record.filename;
      a.target = '_blank';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }

    // High-fidelity binary PDF generator for instant download
    const isPdf = record.filename.toLowerCase().endsWith('.pdf');
    if (isPdf) {
      const blobUrl = generateClientPdfBlobUrl(record, clientNameFor(record.client_folder));
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = record.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      return;
    }

    const blob = new Blob([record.raw_text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = record.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // DIRECT DOWNLOAD 2: PADDLEOCR EXTRACTED TXT (.txt)
  const handleDownloadOcrText = (record: PaddleOcrRecord) => {
    const base = record.filename.replace(/\.[^/.]+$/, '');
    const curr = record.entities.currency || 'EUR';
    const transactions = parseBankTransactionsFromOcr(record.raw_text);
    const totalCredits = transactions.filter((t) => t.isCredit).reduce((s, t) => s + t.amountNum, 0);
    const totalDebits = transactions.filter((t) => !t.isCredit).reduce((s, t) => s + t.amountNum, 0);
    const netMovement = totalCredits + totalDebits;
    const linesFormatted = record.lines
      .map((l) => `[Line ${String(l.line_no).padStart(3, '0')} | Page ${l.page} | Conf: ${(l.confidence * 100).toFixed(1).padStart(5, ' ')}%]: ${l.text}`)
      .join('\n');

    const txSection =
      transactions.length > 0
        ? [
          ``,
          `[EXTRACTED TRANSACTIONS TABLE (${transactions.length} ROWS)]`,
          `#   | Date       | Type                       | Amount (${curr})   | Description`,
          `----+------------+----------------------------+----------------+----------------------------------------`,
          ...transactions.map((tx, idx) => {
            const numStr = String(idx + 1).padStart(3, ' ');
            const dt = tx.date.padEnd(10, ' ');
            const tp = tx.bookingType.slice(0, 26).padEnd(26, ' ');
            const amt = `${tx.isCredit ? '+' : ''}${tx.amount}`.padStart(14, ' ');
            return `${numStr} | ${dt} | ${tp} | ${amt} | ${tx.description}`;
          }),
          `----+------------+----------------------------+----------------+----------------------------------------`,
          `TOTAL CREDITS (+) : +${totalCredits.toFixed(2)} ${curr} | TOTAL DEBITS (-) : ${totalDebits.toFixed(2)} ${curr} | NET MOVEMENT : ${netMovement >= 0 ? '+' : ''}${netMovement.toFixed(2)} ${curr}`,
        ]
        : [];

    const textContent =
      [
        `# ====================================================================`,
        `# FinTax PaddleOCR PP-OCRv4 Extracted Document Intelligence`,
        `# Document Filename : ${record.filename}`,
        `# Client Company    : ${clientNameFor(record.client_folder)} (${record.client_folder})`,
        `# Category          : ${record.category} (${record.document_type || 'Standard'})`,
        `# OCR Engine        : ${record.ocr_engine}`,
        `# Avg Line Conf.    : ${(record.ocr_confidence * 100).toFixed(2)}%`,
        `# Extracted At      : ${record.uploaded_at}`,
        `# ====================================================================`,
        ``,
        `[PARSED ACCOUNTING ENTITIES]`,
        `Counterparty / Aussteller : ${record.entities.counterparty || 'N/A'}`,
        `Document Date / Belegdatum: ${record.entities.document_date || 'N/A'}`,
        `Reference / Rechnungs-Nr. : ${record.entities.reference || 'N/A'}`,
        `Net Amount (Netto)        : ${record.entities.net_amount || '0.00'} ${record.entities.currency || 'EUR'}`,
        `VAT Rate (MwSt %)         : ${record.entities.vat_rate || '0'}%`,
        `VAT Amount (MwSt EUR)     : ${record.entities.vat_amount || '0.00'} ${record.entities.currency || 'EUR'}`,
        `Gross Amount (Brutto)     : ${record.entities.gross_amount || '0.00'} ${record.entities.currency || 'EUR'}`,
        `IBAN / Bankverbindung     : ${cleanDisplayIban(record.entities.iban) || 'N/A'}`,
        ...(transactions.length >= 2
          ? [
              `Transactions Detected     : ${transactions.length}`,
              `Total Credits (+)         : +${transactions.filter((t) => t.isCredit).reduce((s, t) => s + t.amountNum, 0).toFixed(2)} ${record.entities.currency || 'EUR'}`,
              `Total Debits (-)          : ${transactions.filter((t) => !t.isCredit).reduce((s, t) => s + t.amountNum, 0).toFixed(2)} ${record.entities.currency || 'EUR'}`,
              `Net Statement Movement    : ${transactions.reduce((s, t) => s + t.amountNum, 0).toFixed(2)} ${record.entities.currency || 'EUR'}`,
            ]
          : []),
        ...txSection,
        ``,
        `[RAW OCR EXTRACTED TEXT STREAM]`,
        record.raw_text,
        ``,
        `[LINE-BY-LINE RECOGNITION WITH CONFIDENCE SCORES]`,
        linesFormatted,
        ``,
      ].join('\n');

    const blob = new Blob([textContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}_PaddleOCR_Extracted.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // DIRECT DOWNLOAD 3: PADDLEOCR ACCOUNTING WORKBOOK (.xlsx)
  const handleDownloadOcrXlsx = (record: PaddleOcrRecord) => {
    const base = record.filename.replace(/\.[^/.]+$/, '');
    const curr = record.entities.currency || 'EUR';
    const skr03Acc = record.category === 'Accounting' ? 'Konto 8400 (Erlöse 19% USt)' : 'Konto 4100 (Löhne und Gehälter)';
    const skr03Contra = record.entities.iban ? 'Gegenkonto 1200 (Bank)' : 'Gegenkonto 1000 (Kasse)';
    const transactions = parseBankTransactionsFromOcr(record.raw_text);
    const totalCredits = transactions.filter((t) => t.isCredit).reduce((s, t) => s + t.amountNum, 0);
    const totalDebits = transactions.filter((t) => !t.isCredit).reduce((s, t) => s + Math.abs(t.amountNum), 0);
    const netMovement = totalCredits - totalDebits;

    const summaryHeaders = [
      'Document',
      'Client Folder',
      'Company',
      'Category',
      'Counterparty',
      'Date',
      'Reference',
      `Net ${curr}`,
      'VAT Rate',
      `VAT ${curr}`,
      `Gross ${curr}`,
      'Currency',
      'IBAN',
      'Transactions Detected',
      `Total Credits ${curr}`,
      `Total Debits ${curr}`,
      `Net Movement ${curr}`,
      'SKR03 Account',
      'SKR03 Contra',
      'Status',
      'OCR Confidence',
      'Engine',
    ];
    const summaryRow: (string | number)[] = [
      record.filename,
      record.client_folder,
      clientNameFor(record.client_folder),
      record.category,
      record.entities.counterparty || '',
      record.entities.document_date || '',
      record.entities.reference || '',
      Number.parseFloat(record.entities.net_amount || '0') || 0,
      `${record.entities.vat_rate || '0'}%`,
      Number.parseFloat(record.entities.vat_amount || '0') || 0,
      Number.parseFloat(record.entities.gross_amount || '0') || 0,
      curr,
      cleanDisplayIban(record.entities.iban),
      transactions.length,
      Number(totalCredits.toFixed(2)),
      Number(totalDebits.toFixed(2)),
      Number(netMovement.toFixed(2)),
      skr03Acc,
      skr03Contra,
      record.status,
      `${(record.ocr_confidence * 100).toFixed(1)}%`,
      record.ocr_engine,
    ];

    const sheets: XlsxSheetInput[] = [
      {
        name: 'Summary & Entities',
        headers: summaryHeaders,
        rows: [summaryRow],
      },
    ];

    if (transactions.length >= 2) {
      const txRows: (string | number)[][] = transactions.map((tx, idx) => [
        idx + 1,
        tx.date,
        tx.bookingType,
        tx.description,
        tx.isCredit ? Number(tx.amountNum.toFixed(2)) : 0,
        !tx.isCredit ? Number(Math.abs(tx.amountNum).toFixed(2)) : 0,
        Number(tx.amountNum.toFixed(2)),
        tx.isCredit ? 'Credit (+)' : 'Debit (-)',
      ]);
      txRows.push([
        '',
        '',
        'TOTALS',
        `${transactions.length} transactions`,
        Number(totalCredits.toFixed(2)),
        Number(totalDebits.toFixed(2)),
        Number(netMovement.toFixed(2)),
        netMovement >= 0 ? 'Net Inflow' : 'Net Outflow',
      ]);
      sheets.push({
        name: 'Transactions',
        headers: ['#', 'Date', 'Booking Type', 'Description / Counterparty', `Credit (+) ${curr}`, `Debit (-) ${curr}`, `Net ${curr}`, 'Direction'],
        rows: txRows,
      });
    }

    const lineRows = (record.lines && record.lines.length > 0
      ? record.lines.map((l) => [l.line_no, l.page, `${(l.confidence * 100).toFixed(1)}%`, l.text])
      : (record.raw_text || '')
        .split(/\r?\n/)
        .filter((l) => l.trim())
        .map((text, idx) => [idx + 1, 1, `${(record.ocr_confidence * 100).toFixed(1)}%`, text]));

    sheets.push({
      name: 'OCR Lines',
      headers: ['Line #', 'Page', 'Confidence', 'Extracted Text'],
      rows: lineRows,
    });

    const blob = buildXlsxBlob(sheets);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}_PaddleOCR_SKR03.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // BATCH DOWNLOAD: ALL CURRENTLY FILTERED RECORDS AS XLSX
  const handleDownloadBatchXlsx = () => {
    const headers = [
      'Document',
      'Client Folder',
      'Company',
      'Category',
      'Counterparty',
      'Date',
      'Reference',
      'Net EUR',
      'VAT Rate',
      'VAT EUR',
      'Gross EUR',
      'Currency',
      'IBAN',
      'Status',
      'OCR Confidence',
      'Engine',
    ];
    const rows: (string | number)[][] = visibleRows.map((r) => [
      r.filename,
      r.client_folder,
      clientNameFor(r.client_folder),
      r.category,
      r.entities.counterparty || '',
      r.entities.document_date || '',
      r.entities.reference || '',
      Number.parseFloat(r.entities.net_amount || '0') || 0,
      `${r.entities.vat_rate || '0'}%`,
      Number.parseFloat(r.entities.vat_amount || '0') || 0,
      Number.parseFloat(r.entities.gross_amount || '0') || 0,
      r.entities.currency || 'EUR',
      r.entities.iban || '',
      r.status,
      `${(r.ocr_confidence * 100).toFixed(1)}%`,
      r.ocr_engine,
    ]);
    const blob = buildXlsxBlob([{ name: 'OCR Records', headers, rows }]);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PaddleOCR_All_Records_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const activeRecord = selectedRecord || visibleRows[0] || null;

  const panelClass = adminStyle
    ? '!rounded-3xl !border-white/80 !bg-white/90 shadow-[0_24px_60px_-34px_rgba(60,80,140,.35)]'
    : '';

  return (
    <div className="space-y-6">
      {/* Top Banner / Operational Accounting Metrics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <Panel className={`p-4 ${panelClass}`}>
          <div className="flex items-center justify-between text-muted">
            <span className="text-xs font-medium">Total OCR Documents</span>
            <FileText className="size-4 text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{records.length}</p>
          <p className="mt-1 text-[11px] text-muted">Processed with PaddleOCR</p>
        </Panel>

        <Panel className={`p-4 ${panelClass}`}>
          <div className="flex items-center justify-between text-muted">
            <span className="text-xs font-medium">4/4 Fields Verified</span>
            <CheckCircle2 className="size-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-emerald-700">{verifiedCount}</p>
          <p className="mt-1 text-[11px] text-emerald-800 font-medium">DATEV & SKR03 Ready</p>
        </Panel>

        <Panel className={`p-4 ${panelClass}`}>
          <div className="flex items-center justify-between text-muted">
            <span className="text-xs font-medium">Action Required</span>
            <AlertTriangle className="size-4 text-rose-500" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-rose-700">{reuploadCount}</p>
          <p className="mt-1 text-[11px] text-rose-800 font-medium">Needs Re-upload / Incomplete</p>
        </Panel>

        <Panel className={`p-4 ${panelClass}`}>
          <div className="flex items-center justify-between text-muted">
            <span className="text-xs font-medium">Avg Confidence</span>
            <Sparkles className="size-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-800">{avgConfidence}</p>
          <p className="mt-1 text-[11px] text-muted">PP-OCRv4 Line Precision</p>
        </Panel>
      </div>

      {notice && (
        <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-xs text-emerald-800 shadow-sm backdrop-blur">
          <div className="flex items-center gap-2">
            <CheckCheck className="size-4 text-emerald-600 shrink-0" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="text-emerald-700 hover:text-emerald-900">
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Main Full-Width Records Panel */}
      <Panel className={`overflow-hidden ${panelClass}`}>
        {/* Header with Title and Unified Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b hairline px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-blue-50 text-blue-600 border border-blue-100 shadow-sm">
              <ScanLine className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold sm:text-lg text-slate-900">PaddleOCR Document Intelligence</h2>
                <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700 hidden sm:inline-flex items-center gap-1">
                  <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" /> PP-OCRv4 Active
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted truncate">
                Inspect client uploaded files alongside extracted accounting entities, text stream & DATEV readiness
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Quick Upload Button */}
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleTestUpload}
              className="hidden"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.bmp,.gif,.tiff,.tif,.docx,.doc,.xlsx,.xlsm,.xls,.csv,.txt,.json,.xml"
            />
            <Button
              size="sm"
              variant="primary"
              icon={isUploading ? <RefreshCw className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              title="Upload an invoice or receipt to test PaddleOCR extraction"
            >
              {isUploading ? 'Extracting...' : 'Upload Document'}
            </Button>

            {/* View Mode Switcher */}
            <div className="flex items-center rounded-xl border hairline bg-slate-100/90 p-0.5 text-xs">
              <button
                type="button"
                title="Side-by-Side Split Workspace"
                onClick={() => setViewMode('split')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${viewMode === 'split' ? 'bg-white font-semibold text-blue-700 shadow-xs' : 'text-muted hover:text-slate-800'
                  }`}
              >
                <Split className="size-3.5" /> Split Workspace
              </button>
              <button
                type="button"
                title="Table View"
                onClick={() => setViewMode('table')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${viewMode === 'table' ? 'bg-white font-semibold text-blue-700 shadow-xs' : 'text-muted hover:text-slate-800'
                  }`}
              >
                <TableIcon className="size-3.5" /> Table
              </button>
              <button
                type="button"
                title="Card Grid"
                onClick={() => setViewMode('grid')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${viewMode === 'grid' ? 'bg-white font-semibold text-blue-700 shadow-xs' : 'text-muted hover:text-slate-800'
                  }`}
              >
                <LayoutGrid className="size-3.5" /> Cards
              </button>
            </div>

            {/* Batch Export (.xlsx) */}
            <Button
              size="sm"
              variant="outline"
              icon={<FileSpreadsheet className="size-3.5 text-emerald-600" />}
              onClick={handleDownloadBatchXlsx}
              title="Download all visible records as Excel (.xlsx)"
            >
              Batch .xlsx
            </Button>

            <Button
              size="sm"
              variant="outline"
              icon={<RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />}
              onClick={loadRecords}
            >
              Refresh
            </Button>
          </div>
        </div>

        {/* Filters Bar */}
        <div className="grid gap-2 border-b hairline bg-slate-50/70 p-3 sm:flex sm:items-center sm:px-6">
          <label className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by file, counterparty, reference, IBAN or text..."
              className="h-10 w-full rounded-xl border hairline bg-white pl-9 pr-3 text-xs shadow-sm focus:border-blue-500 focus:outline-none"
            />
          </label>

          {/* Client Filter */}
          <select
            value={selectedClient}
            onChange={(e) => setSelectedClient(e.target.value)}
            className="h-10 rounded-xl border hairline bg-white px-3 text-xs shadow-sm focus:border-blue-500 focus:outline-none"
          >
            <option value="all">All client companies</option>
            {realClients.map((c) => {
              const folder = (c as any).client_folder || c.id;
              const comp = (c as any).company || c.name;
              return (
                <option key={folder} value={folder}>
                  {comp} ({folder})
                </option>
              );
            })}
          </select>

          {/* Category Filter */}
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-10 rounded-xl border hairline bg-white px-3 text-xs shadow-sm focus:border-blue-500 focus:outline-none"
          >
            <option value="all">All categories</option>
            <option value="Accounting">Accounting</option>
            <option value="Bookkeeping">Bookkeeping</option>
            <option value="Bank">Bank</option>
            <option value="Cash">Cash</option>
            <option value="Payroll">Payroll</option>
            <option value="Company details">Company details</option>
            <option value="Contracts">Contracts</option>
            <option value="Correspondence">Correspondence</option>
            <option value="Invoices from FinTax">Invoices from FinTax</option>
            <option value="Formation">Formation</option>
            <option value="Appointments">Appointments</option>
            <option value="General">General</option>
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="h-10 rounded-xl border hairline bg-white px-3 text-xs shadow-sm focus:border-blue-500 focus:outline-none font-medium"
          >
            <option value="all">All Statuses ({records.length})</option>
            <option value="verified">✓ 4/4 Verified ({verifiedCount})</option>
            <option value="reupload">⚠️ Needs Re-upload ({reuploadCount})</option>
          </select>
        </div>

        {/* Quick Category-wise & Client-wise Pills */}
        <div className="flex flex-wrap items-center gap-1.5 px-5 py-2.5 border-b hairline bg-slate-50/50">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mr-1">Category:</span>
          {['all', ...Array.from(new Set(records.map((r) => r.category).filter(Boolean)))].map((cat) => {
            const count = cat === 'all' ? records.length : records.filter((r) => r.category === cat).length;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                  category === cat
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {cat === 'all' ? 'All' : cat} ({count})
              </button>
            );
          })}
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 ml-2 mr-1">Client:</span>
          <button
            type="button"
            onClick={() => setSelectedClient('all')}
            className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
              selectedClient === 'all'
                ? 'bg-emerald-700 text-white'
                : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
            }`}
          >
            All ({records.length})
          </button>
          {realClients.map((c) => {
            const folder = (c as any).client_folder || c.id;
            const comp = (c as any).company || c.name;
            const count = records.filter((r) => r.client_folder?.toLowerCase() === folder?.toLowerCase()).length;
            if (count === 0) return null;
            return (
              <button
                key={folder}
                type="button"
                onClick={() => setSelectedClient(folder)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                  selectedClient === folder
                    ? 'bg-emerald-700 text-white'
                    : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                {comp} ({count})
              </button>
            );
          })}
        </div>

        {/* VIEW MODE 1: DIRECT SIDE-BY-SIDE SPLIT WORKSPACE */}
        {viewMode === 'split' && (
          <div className="grid gap-0 md:grid-cols-[300px_minmax(0,1fr)] lg:grid-cols-[330px_minmax(0,1fr)] divide-y md:divide-y-0 md:divide-x divide-line/10 min-h-[640px]">
            {/* Document List on Left */}
            <div className="max-h-[820px] overflow-y-auto divide-y divide-line/10 p-2.5 bg-slate-50/40">
              <div className="flex items-center justify-between px-2 py-1.5 mb-1">
                <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                  Documents ({visibleRows.length})
                </span>
                <span className="text-[10px] text-muted">Click to inspect</span>
              </div>
              {visibleRows.map((item) => {
                const isItemReupload = !!(item.warning || item.status.includes('Needs Re-upload'));
                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      setSelectedRecord(item);
                      if (typeof window !== 'undefined' && window.innerWidth < 768) {
                        const detailEl = document.getElementById('paddle-ocr-active-detail');
                        if (detailEl) {
                          detailEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }
                      }
                    }}
                    className={`group relative rounded-xl p-3 transition-all cursor-pointer touch-manipulation active:scale-[0.99] ${activeRecord?.id === item.id
                      ? 'bg-blue-50 border border-blue-300 shadow-sm ring-1 ring-blue-200'
                      : 'hover:bg-white hover:shadow-xs border border-transparent'
                      }`}
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900" title={item.filename}>
                          {item.filename}
                        </p>
                        <p className="text-[10px] text-muted truncate">
                          {clientNameFor(item.client_folder)} · {item.category}
                        </p>
                      </div>
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded shrink-0">
                        {(item.ocr_confidence * 100).toFixed(1)}%
                      </span>
                    </div>

                    <div className="mt-2 flex items-center justify-between text-[11px]">
                      <span className="text-slate-700 truncate max-w-[130px] font-medium">
                        {item.entities.counterparty || '—'}
                      </span>
                      <span className="font-bold text-blue-700">
                        {formatAmount(item.entities.gross_amount)}
                      </span>
                    </div>

                    <div className="mt-2 flex items-center justify-between pt-1.5 border-t hairline text-[10px]">
                      {isItemReupload ? (
                        <span className="inline-flex items-center gap-1 rounded bg-rose-50 border border-rose-200 px-1.5 py-0.5 font-bold text-rose-700">
                          <AlertTriangle className="size-2.5" /> Re-upload Needed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 font-bold text-emerald-700">
                          <Check className="size-2.5" /> 4/4 Verified
                        </span>
                      )}
                      <span className="text-muted">{formatBytes(item.size_bytes)}</span>
                    </div>
                  </div>
                );
              })}
              {visibleRows.length === 0 && (
                <div className="p-6 text-center text-xs text-muted">
                  No documents found matching current filter.
                </div>
              )}
            </div>

            {/* Side-by-Side: Document Visual Preview & PaddleOCR Extracted Intelligence */}
            {activeRecord ? (
              <div id="paddle-ocr-active-detail" className="p-4 sm:p-6 space-y-4 max-h-[820px] overflow-y-auto overscroll-contain">
                {/* Active Document Top Header & Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b hairline pb-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate font-bold text-base text-slate-900" title={activeRecord.filename}>
                        {activeRecord.filename}
                      </h3>
                      {activeRecord.warning || activeRecord.status.includes('Needs Re-upload') ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-300 px-2.5 py-0.5 text-xs font-bold text-rose-700">
                          <AlertTriangle className="size-3 text-rose-600" /> Re-upload Needed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-300 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                          <CheckCircle2 className="size-3 text-emerald-600" /> 4/4 Fields Verified
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      Client: <strong className="text-slate-800">{clientNameFor(activeRecord.client_folder)}</strong> ({activeRecord.client_folder}) · Category: {activeRecord.category} · Size: {formatBytes(activeRecord.size_bytes)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      icon={<Download className="size-3.5" />}
                      onClick={() => handleDownloadClientFile(activeRecord)}
                    >
                      Download Client File
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<FileText className="size-3.5 text-blue-600" />}
                      onClick={() => handleDownloadOcrText(activeRecord)}
                    >
                      OCR (.txt)
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<FileSpreadsheet className="size-3.5 text-emerald-600" />}
                      onClick={() => handleDownloadOcrXlsx(activeRecord)}
                    >
                      XLSX (.xlsx)
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<Maximize2 className="size-3.5 text-slate-600" />}
                      onClick={() => setInspectModalRecord(activeRecord)}
                    >
                      Fullscreen
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-rose-600 border-rose-200 hover:bg-rose-50 hover:border-rose-300"
                      icon={<Trash2 className="size-3.5" />}
                      onClick={() => void handleDeleteOcrRecord(activeRecord)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>

                {/* Warning Box if Missing Fields or Quality Issue */}
                {(activeRecord.warning || activeRecord.status.includes('Needs Re-upload')) && (
                  <div className="rounded-2xl border border-rose-300 bg-rose-50/95 p-3.5 text-xs text-rose-950 flex items-start gap-3 shadow-xs">
                    <AlertTriangle className="size-5 text-rose-600 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-bold text-rose-900">Client Action Required: Missing Required Fields or Quality Issue</p>
                      <p className="text-[11px] text-rose-800 font-mono leading-relaxed">
                        {activeRecord.warning || 'The document does not clearly show all mandatory accounting details. Please request a clear re-upload.'}
                      </p>
                    </div>
                  </div>
                )}

                {/* Split Screen 50/50: Client Uploaded Document & PaddleOCR Output */}
                <div className="grid gap-5 lg:grid-cols-2">
                  {/* LEFT PANEL: WHAT CLIENT UPLOADED */}
                  <div className="space-y-2 flex flex-col">
                    <div className="flex items-center justify-between text-xs pb-1">
                      <span className="font-bold text-slate-800 flex items-center gap-1.5">
                        <ImageIcon className="size-4 text-blue-600" /> Client Uploaded Document
                      </span>
                      <div className="flex items-center gap-1.5 text-[10px]">
                        <button
                          type="button"
                          onClick={() => setShowBoundingBoxes(!showBoundingBoxes)}
                          className={`rounded px-2 py-0.5 border text-[10px] font-semibold transition-colors ${showBoundingBoxes ? 'bg-emerald-50 border-emerald-300 text-emerald-700' : 'bg-white border-slate-200 text-slate-600'
                            }`}
                        >
                          {showBoundingBoxes ? 'Boxes: ON' : 'Boxes: OFF'}
                        </button>
                        <button type="button" onClick={() => setZoom(Math.max(60, zoom - 15))} className="p-1 hover:bg-slate-200 rounded">
                          <ZoomOut className="size-3" />
                        </button>
                        <span className="text-muted font-mono">{zoom}%</span>
                        <button type="button" onClick={() => setZoom(Math.min(160, zoom + 15))} className="p-1 hover:bg-slate-200 rounded">
                          <ZoomIn className="size-3" />
                        </button>
                      </div>
                    </div>

                    <DocumentVisualViewer
                      record={activeRecord}
                      showBoundingBoxes={showBoundingBoxes}
                      zoom={zoom}
                      onDownloadFile={() => handleDownloadClientFile(activeRecord)}
                      clientCompanyName={clientNameFor(activeRecord.client_folder)}
                    />
                  </div>

                  {/* RIGHT PANEL: WHAT PADDLEOCR EXTRACTED */}
                  <div className="space-y-2 flex flex-col">
                    <div className="flex items-center justify-between text-xs pb-1">
                      <span className="font-bold text-slate-800 flex items-center gap-1.5">
                        <ScanLine className="size-4 text-emerald-600" /> PaddleOCR Extracted Intelligence
                      </span>
                      <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        PP-OCRv4 Active
                      </span>
                    </div>

                    <div className="rounded-2xl border hairline bg-white p-4 space-y-3 flex-1 shadow-xs">
                      {/* Accounting Entity Cards */}
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-xl border hairline bg-slate-50/80 p-2.5">
                          <div className="flex items-center justify-between text-[10px] text-muted">
                            <span>Counterparty / Vendor</span>
                            <button type="button" onClick={() => handleCopyText(activeRecord.entities.counterparty, 'split-vendor')} className="hover:text-blue-600">
                              {copiedKey === 'split-vendor' ? <CheckCheck className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <span className="font-bold text-slate-900 block truncate mt-0.5" title={activeRecord.entities.counterparty}>
                            {activeRecord.entities.counterparty || '—'}
                          </span>
                        </div>

                        <div className="rounded-xl border hairline bg-slate-50/80 p-2.5">
                          <div className="flex items-center justify-between text-[10px] text-muted">
                            <span>Document Date</span>
                            <button type="button" onClick={() => handleCopyText(activeRecord.entities.document_date, 'split-date')} className="hover:text-blue-600">
                              {copiedKey === 'split-date' ? <CheckCheck className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <span className="font-bold text-slate-900 block mt-0.5">
                            {activeRecord.entities.document_date || '—'}
                          </span>
                        </div>

                        <div className="rounded-xl border hairline bg-slate-50/80 p-2.5">
                          <div className="flex items-center justify-between text-[10px] text-muted">
                            <span>Reference / Invoice #</span>
                            <button type="button" onClick={() => handleCopyText(activeRecord.entities.reference, 'split-ref')} className="hover:text-blue-600">
                              {copiedKey === 'split-ref' ? <CheckCheck className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <span className="font-mono font-bold text-slate-900 block truncate mt-0.5">
                            {activeRecord.entities.reference || '—'}
                          </span>
                        </div>

                        <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-2.5">
                          <div className="flex items-center justify-between text-[10px] text-blue-700">
                            <span className="font-semibold">Gross (Brutto)</span>
                            <button type="button" onClick={() => handleCopyText(activeRecord.entities.gross_amount, 'split-gross')} className="hover:text-blue-800">
                              {copiedKey === 'split-gross' ? <CheckCheck className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <span className="font-extrabold text-blue-700 block text-sm mt-0.5">
                            {formatAmount(activeRecord.entities.gross_amount)}
                          </span>
                        </div>

                        <div className="rounded-xl border hairline bg-slate-50/80 p-2.5">
                          <div className="flex items-center justify-between text-[10px] text-muted">
                            <span>Net (Netto)</span>
                            <button type="button" onClick={() => handleCopyText(activeRecord.entities.net_amount, 'split-net')} className="hover:text-blue-600">
                              {copiedKey === 'split-net' ? <CheckCheck className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <span className="font-semibold text-slate-900 block mt-0.5">
                            {formatAmount(activeRecord.entities.net_amount)}
                          </span>
                        </div>

                        <div className="rounded-xl border hairline bg-slate-50/80 p-2.5">
                          <div className="flex items-center justify-between text-[10px] text-muted">
                            <span>VAT ({activeRecord.entities.vat_rate}%)</span>
                            <button type="button" onClick={() => handleCopyText(activeRecord.entities.vat_amount, 'split-vat')} className="hover:text-blue-600">
                              {copiedKey === 'split-vat' ? <CheckCheck className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <span className="font-semibold text-slate-900 block mt-0.5">
                            {formatAmount(activeRecord.entities.vat_amount)}
                          </span>
                        </div>
                      </div>

                      {/* IBAN */}
                      {activeRecord.entities.iban && (
                        <div className="rounded-xl border hairline bg-slate-50/80 p-2.5 text-xs flex items-center justify-between">
                          <div className="min-w-0 pr-2">
                            <span className="text-[10px] text-muted block">IBAN / Bankverbindung:</span>
                            <span className="font-mono text-slate-800 font-semibold break-all text-[11px]">{activeRecord.entities.iban}</span>
                          </div>
                          <button type="button" onClick={() => handleCopyText(activeRecord.entities.iban || '', 'split-iban')} className="text-slate-500 hover:text-blue-600 shrink-0">
                            {copiedKey === 'split-iban' ? <CheckCheck className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                          </button>
                        </div>
                      )}

                      {/* Standardized SKR03 Account */}
                      <div className="rounded-xl border hairline bg-slate-50/80 p-2.5 text-xs">
                        <span className="text-[10px] text-muted block">SKR03 Standardized Account:</span>
                        <span className="font-medium text-slate-800 text-[11px]">
                          {activeRecord.category === 'Accounting' ? 'Konto 8400 (Erlöse 19% USt) · Gegenkonto 1200' : 'Konto 4100 (Löhne und Gehälter)'}
                        </span>
                      </div>

                      {/* Formatted & Aligned OCR Output Viewer */}
                      <div className="border-t hairline pt-2.5">
                        <div className="flex items-center justify-between text-xs text-muted mb-1.5">
                          <span className="font-medium text-[11px]">Extracted OCR Content ({activeRecord.lines_count} lines):</span>
                        </div>
                        <OcrReadableViewer
                          record={activeRecord}
                          compact
                          onCopyRaw={() => handleCopyText(activeRecord.raw_text, 'split-raw')}
                          copied={copiedKey === 'split-raw'}
                        />
                      </div>

                      {/* Direct Download Action Row (.txt & .xlsx only) */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t hairline pt-2.5">
                        <span className="text-[11px] font-semibold text-slate-700">Export OCR Extractions:</span>
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            icon={<FileText className="size-3 text-blue-600" />}
                            onClick={() => handleDownloadOcrText(activeRecord)}
                          >
                            .txt
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            icon={<FileSpreadsheet className="size-3 text-emerald-600" />}
                            onClick={() => handleDownloadOcrXlsx(activeRecord)}
                          >
                            .xlsx
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <EmptyPanel text="Select a document on the left to preview it and see its PaddleOCR extractions." />
            )}
          </div>
        )}

        {/* VIEW MODE 2: COMPACT FULL-WIDTH RESPONSIVE TABLE */}
        {viewMode === 'table' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px] table-auto">
              <thead className="bg-slate-50 text-muted font-medium border-b hairline">
                <tr>
                  <th className="px-5 py-3.5">Document & Upload</th>
                  <th className="px-4 py-3.5">Client Company</th>
                  <th className="px-4 py-3.5">Category</th>
                  <th className="px-4 py-3.5">Counterparty / Date</th>
                  <th className="px-4 py-3.5">Extracted Amounts</th>
                  <th className="px-4 py-3.5">Confidence</th>
                  <th className="px-5 py-3.5 text-right">Actions & Downloads</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/10">
                {visibleRows.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => {
                      setSelectedRecord(item);
                      setInspectModalRecord(item);
                    }}
                    className="cursor-pointer transition-colors hover:bg-blue-50/50"
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600 border border-blue-100">
                          {item.is_image || /\.(png|jpe?g|webp)$/i.test(item.filename) ? (
                            <ImageIcon className="size-4" />
                          ) : (
                            <FileText className="size-4" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-bold text-slate-900 max-w-[200px]" title={item.filename}>
                            {item.filename}
                          </p>
                          <p className="text-[10px] text-muted">
                            {formatBytes(item.size_bytes)} · {item.lines_count} lines
                          </p>
                          {item.warning || item.status.includes('Needs Re-upload') ? (
                            <span className="mt-1 inline-flex items-center gap-1 rounded bg-rose-50 border border-rose-200 px-1.5 py-0.5 text-[9px] font-bold text-rose-700">
                              <AlertTriangle className="size-2.5" /> Re-upload Needed
                            </span>
                          ) : (
                            <span className="mt-1 inline-flex items-center gap-1 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">
                              <Check className="size-2.5" /> 4/4 Fields Valid
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span className="inline-flex items-center rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-800">
                        {clientNameFor(item.client_folder)}
                      </span>
                      <p className="mt-0.5 text-[9px] text-muted">{item.client_folder}</p>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <Badge className="text-[10px]" tone="cyan">
                        {item.category}
                      </Badge>
                      {item.document_type && (
                        <p className="mt-0.5 text-[9px] text-muted">{item.document_type}</p>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-slate-800 truncate max-w-[150px]">
                        {item.entities.counterparty || '—'}
                      </p>
                      <p className="text-[10px] text-muted">
                        {item.entities.document_date || 'No date'}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <p className="font-bold text-blue-700">
                        {formatAmount(item.entities.gross_amount)}
                      </p>
                      <p className="text-[10px] text-muted">
                        Net: {formatAmount(item.entities.net_amount)} ({item.entities.vat_rate}% MwSt)
                      </p>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-12 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${Math.round(item.ocr_confidence * 100)}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-bold text-emerald-700">
                          {(item.ocr_confidence * 100).toFixed(1)}%
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          title="Download original client file"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownloadClientFile(item);
                          }}
                          className="grid size-8 place-items-center rounded-lg border hairline bg-white text-slate-600 hover:border-blue-400 hover:text-blue-600 transition-colors shadow-2xs"
                        >
                          <Download className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Download PaddleOCR extracted text (.txt)"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownloadOcrText(item);
                          }}
                          className="grid size-8 place-items-center rounded-lg border hairline bg-white text-slate-600 hover:border-emerald-400 hover:text-emerald-700 transition-colors shadow-2xs"
                        >
                          <FileText className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Download Excel Workbook (.xlsx)"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownloadOcrXlsx(item);
                          }}
                          className="grid size-8 place-items-center rounded-lg border hairline bg-white text-slate-600 hover:border-amber-400 hover:text-amber-700 transition-colors shadow-2xs"
                        >
                          <FileSpreadsheet className="size-3.5" />
                        </button>
                        <Button
                          size="sm"
                          variant="outline"
                          icon={<Eye className="size-3.5 text-blue-600" />}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedRecord(item);
                            setInspectModalRecord(item);
                          }}
                        >
                          Inspect
                        </Button>
                        <button
                          type="button"
                          title="Delete permanently from PaddleOCR, website, and Drive"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteOcrRecord(item);
                          }}
                          className="grid size-8 place-items-center rounded-lg border hairline bg-white text-rose-600 hover:border-rose-300 hover:bg-rose-50 transition-colors shadow-2xs"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visibleRows.length === 0 && !loading && (
              <EmptyPanel text="No documents match your PaddleOCR filters. Client uploads will automatically appear here." />
            )}
          </div>
        )}

        {/* VIEW MODE 3: VISUAL CARDS GRID */}
        {viewMode === 'grid' && (
          <div className="p-5 grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {visibleRows.map((item) => (
              <div
                key={item.id}
                onClick={() => {
                  setSelectedRecord(item);
                  setInspectModalRecord(item);
                }}
                className="group cursor-pointer rounded-2xl border hairline bg-white p-4 shadow-xs hover:shadow-md hover:border-blue-300 transition-all space-y-2.5"
              >
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md truncate max-w-[130px]">
                    {clientNameFor(item.client_folder)}
                  </span>
                  <span className="font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                    {(item.ocr_confidence * 100).toFixed(1)}% OCR
                  </span>
                </div>

                {/* Thumbnail Preview Box */}
                <div className="relative h-28 w-full rounded-xl bg-slate-100 border hairline flex items-center justify-center overflow-hidden">
                  {item.is_image && item.preview_url ? (
                    <img src={item.preview_url} alt={item.filename} className="h-full w-full object-cover" />
                  ) : (
                    <div className="p-2 text-center text-slate-500">
                      <FileText className="size-7 mx-auto text-blue-500 mb-1" />
                      <span className="text-[10px] font-bold text-slate-700 block truncate max-w-[180px]">{item.filename}</span>
                      <span className="text-[9px] text-muted">{item.category}</span>
                    </div>
                  )}
                </div>

                <div>
                  <p className="font-bold text-xs text-slate-900 truncate" title={item.filename}>
                    {item.filename}
                  </p>
                  <p className="text-[10px] text-muted truncate">
                    {item.entities.counterparty || 'No vendor'} · {item.entities.document_date || 'No date'}
                  </p>
                </div>

                <div className="flex items-center justify-between border-t hairline pt-2 text-[11px]">
                  <span className="font-bold text-blue-700">{formatAmount(item.entities.gross_amount)}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title="Download client file"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDownloadClientFile(item);
                      }}
                      className="p-1 rounded text-slate-500 hover:text-blue-600 hover:bg-slate-100"
                    >
                      <Download className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Download OCR text (.txt)"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDownloadOcrText(item);
                      }}
                      className="p-1 rounded text-slate-500 hover:text-emerald-700 hover:bg-slate-100"
                    >
                      <FileText className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Download OCR Excel (.xlsx)"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDownloadOcrXlsx(item);
                      }}
                      className="p-1 rounded text-slate-500 hover:text-blue-700 hover:bg-slate-100"
                    >
                      <FileSpreadsheet className="size-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      {/* COMPREHENSIVE SIDE-BY-SIDE MODAL: UPLOADED DOCUMENT VS. PADDLEOCR EXTRACTION */}
      {inspectModalRecord && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-6 bg-slate-900/65 backdrop-blur-sm"
        >
          <div className="flex max-h-[94vh] w-full max-w-5xl flex-col rounded-3xl border border-white/80 bg-white shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b hairline bg-slate-50 px-5 py-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-blue-100 text-blue-700">
                  <Split className="size-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="truncate text-base font-bold text-slate-900" title={inspectModalRecord.filename}>
                    {inspectModalRecord.filename}
                  </h3>
                  <p className="text-xs text-muted">
                    {clientNameFor(inspectModalRecord.client_folder)} ({inspectModalRecord.client_folder}) · {inspectModalRecord.category} ·{' '}
                    <span className="font-semibold text-emerald-700">
                      {(inspectModalRecord.ocr_confidence * 100).toFixed(1)}% Confidence
                    </span>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  icon={<Download className="size-3.5" />}
                  onClick={() => handleDownloadClientFile(inspectModalRecord)}
                >
                  Download File
                </Button>
                <button
                  type="button"
                  aria-label="Close OCR inspection"
                  onClick={() => setInspectModalRecord(null)}
                  className="grid size-8 place-items-center rounded-xl text-slate-400 hover:bg-slate-200 hover:text-slate-700 transition-colors"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>

            {/* Modal Body: Direct 50/50 Side-by-Side Comparison */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <div className="grid gap-6 lg:grid-cols-2">
                {/* LEFT HALF: WHAT CLIENT UPLOADED (IMAGE / DOCUMENT CANVAS) */}
                <div className="flex flex-col rounded-2xl border hairline bg-slate-50/50 p-4 space-y-3">
                  <div className="flex items-center justify-between border-b hairline pb-2.5">
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <ImageIcon className="size-4 text-blue-600" /> Client Uploaded Document
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowBoundingBoxes(!showBoundingBoxes)}
                        className={`rounded px-2 py-0.5 border text-[10px] font-semibold transition-colors ${showBoundingBoxes ? 'bg-emerald-50 border-emerald-300 text-emerald-700' : 'bg-white border-slate-200 text-slate-600'
                          }`}
                      >
                        {showBoundingBoxes ? 'OCR Boxes: ON' : 'OCR Boxes: OFF'}
                      </button>
                      <button type="button" onClick={() => setZoom(Math.max(60, zoom - 15))} className="p-1 hover:bg-slate-200 rounded">
                        <ZoomOut className="size-3.5" />
                      </button>
                      <span className="text-xs font-mono text-muted">{zoom}%</span>
                      <button type="button" onClick={() => setZoom(Math.min(160, zoom + 15))} className="p-1 hover:bg-slate-200 rounded">
                        <ZoomIn className="size-3.5" />
                      </button>
                    </div>
                  </div>

                  <DocumentVisualViewer
                    record={inspectModalRecord}
                    showBoundingBoxes={showBoundingBoxes}
                    zoom={zoom}
                    onDownloadFile={() => handleDownloadClientFile(inspectModalRecord)}
                    clientCompanyName={clientNameFor(inspectModalRecord.client_folder)}
                  />

                  <div className="flex items-center justify-between text-[11px] text-muted pt-1">
                    <span>Size: {formatBytes(inspectModalRecord.size_bytes)}</span>
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<Download className="size-3.5 text-blue-600" />}
                      onClick={() => handleDownloadClientFile(inspectModalRecord)}
                    >
                      Download Original Client File
                    </Button>
                  </div>
                </div>

                {/* RIGHT HALF: WHAT PADDLEOCR EXTRACTED */}
                <div className="flex flex-col rounded-2xl border hairline bg-slate-50/50 p-4 space-y-3">
                  <div className="flex items-center justify-between border-b hairline pb-2.5">
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <ScanLine className="size-4 text-emerald-600" /> PaddleOCR Extracted Intelligence
                    </span>
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      PP-OCRv4 Active
                    </span>
                  </div>

                  {/* Inspector Tabs */}
                  <div className="flex border-b hairline gap-2 text-xs font-medium">
                    <button
                      type="button"
                      onClick={() => setInspectTab('entities')}
                      className={`flex items-center gap-1.5 pb-2 px-2.5 border-b-2 transition-colors ${inspectTab === 'entities'
                        ? 'border-blue-600 text-blue-700 font-semibold'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                        }`}
                    >
                      <FileText className="size-3.5" /> Form Entities
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectTab('text')}
                      className={`flex items-center gap-1.5 pb-2 px-2.5 border-b-2 transition-colors ${inspectTab === 'text'
                        ? 'border-blue-600 text-blue-700 font-semibold'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                        }`}
                    >
                      <FileCode className="size-3.5" /> Raw OCR Text ({inspectModalRecord.lines_count})
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectTab('blocks')}
                      className={`flex items-center gap-1.5 pb-2 px-2.5 border-b-2 transition-colors ${inspectTab === 'blocks'
                        ? 'border-blue-600 text-blue-700 font-semibold'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                        }`}
                    >
                      <ScanLine className="size-3.5" /> Line Coordinates
                    </button>
                  </div>

                  {/* Tab 1: Structured Entities */}
                  {inspectTab === 'entities' && (
                    <div className="space-y-3 flex-1 overflow-y-auto">
                      {(inspectModalRecord.warning || inspectModalRecord.status.includes('Needs Re-upload')) ? (
                        <div className="rounded-xl border border-rose-300 bg-rose-50/90 p-3 text-xs space-y-1">
                          <div className="flex items-center gap-1.5 font-bold text-rose-950">
                            <AlertTriangle className="size-4 text-rose-600 shrink-0" />
                            <span>Client Re-upload Requested</span>
                          </div>
                          <p className="text-[11px] text-rose-800 leading-relaxed font-mono">
                            {inspectModalRecord.warning || 'Required accounting fields (Vendor, Amount, or Date) could not be detected.'}
                          </p>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 text-xs flex items-center justify-between">
                          <span className="font-semibold text-emerald-950 flex items-center gap-1.5">
                            <CheckCircle2 className="size-4 text-emerald-600" /> All 4/4 Mandatory Fields Validated
                          </span>
                          <span className="text-[10px] text-emerald-800 font-bold bg-emerald-200/80 px-2 py-0.5 rounded">
                            DATEV Ready
                          </span>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="rounded-xl border hairline bg-white p-2.5">
                          <div className="flex items-center justify-between text-[10px] text-muted">
                            <span>Counterparty / Vendor</span>
                            <button type="button" onClick={() => handleCopyText(inspectModalRecord.entities.counterparty, 'vendor')} className="hover:text-blue-600">
                              {copiedKey === 'vendor' ? <CheckCheck className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <p className="mt-1 text-xs font-bold text-slate-900 truncate" title={inspectModalRecord.entities.counterparty}>
                            {inspectModalRecord.entities.counterparty || '—'}
                          </p>
                        </div>

                        <div className="rounded-xl border hairline bg-white p-2.5">
                          <div className="flex items-center justify-between text-[10px] text-muted">
                            <span>Document Date</span>
                            <button type="button" onClick={() => handleCopyText(inspectModalRecord.entities.document_date, 'date')} className="hover:text-blue-600">
                              {copiedKey === 'date' ? <CheckCheck className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <p className="mt-1 text-xs font-bold text-slate-900">
                            {inspectModalRecord.entities.document_date || '—'}
                          </p>
                        </div>

                        <div className="rounded-xl border hairline bg-white p-2.5">
                          <div className="flex items-center justify-between text-[10px] text-muted">
                            <span>Invoice / Reference #</span>
                            <button type="button" onClick={() => handleCopyText(inspectModalRecord.entities.reference, 'ref')} className="hover:text-blue-600">
                              {copiedKey === 'ref' ? <CheckCheck className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <p className="mt-1 text-xs font-bold text-slate-900 font-mono">
                            {inspectModalRecord.entities.reference || '—'}
                          </p>
                        </div>

                        <div className="rounded-xl border hairline bg-white p-2.5">
                          <div className="flex items-center justify-between text-[10px] text-muted">
                            <span>Gross Amount</span>
                            <button type="button" onClick={() => handleCopyText(inspectModalRecord.entities.gross_amount, 'gross')} className="hover:text-blue-600">
                              {copiedKey === 'gross' ? <CheckCheck className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <p className="mt-1 text-xs font-bold text-blue-700">
                            {formatAmount(inspectModalRecord.entities.gross_amount)}
                          </p>
                        </div>

                        <div className="rounded-xl border hairline bg-white p-2.5">
                          <div className="flex items-center justify-between text-[10px] text-muted">
                            <span>Net Amount</span>
                            <button type="button" onClick={() => handleCopyText(inspectModalRecord.entities.net_amount, 'net')} className="hover:text-blue-600">
                              {copiedKey === 'net' ? <CheckCheck className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <p className="mt-1 text-xs font-bold text-slate-900">
                            {formatAmount(inspectModalRecord.entities.net_amount)}
                          </p>
                        </div>

                        <div className="rounded-xl border hairline bg-white p-2.5">
                          <div className="flex items-center justify-between text-[10px] text-muted">
                            <span>VAT ({inspectModalRecord.entities.vat_rate}%)</span>
                            <button type="button" onClick={() => handleCopyText(inspectModalRecord.entities.vat_amount, 'vat')} className="hover:text-blue-600">
                              {copiedKey === 'vat' ? <CheckCheck className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <p className="mt-1 text-xs font-bold text-slate-900">
                            {formatAmount(inspectModalRecord.entities.vat_amount)}
                          </p>
                        </div>
                      </div>

                      {inspectModalRecord.entities.iban && (
                        <div className="rounded-xl border hairline bg-white p-2.5">
                          <div className="flex items-center justify-between text-[10px] text-muted">
                            <span>IBAN / Bank Account</span>
                            <button type="button" onClick={() => handleCopyText(inspectModalRecord.entities.iban || '', 'iban')} className="hover:text-blue-600">
                              {copiedKey === 'iban' ? <CheckCheck className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                            </button>
                          </div>
                          <p className="mt-1 text-xs font-mono font-bold text-slate-900 break-all">
                            {inspectModalRecord.entities.iban}
                          </p>
                        </div>
                      )}

                      <div className="rounded-xl border hairline bg-blue-50/60 p-3 text-xs">
                        <span className="font-semibold text-blue-900 block text-[11px]">SKR03 Standardized Account:</span>
                        <p className="text-[11px] text-blue-800 mt-0.5">
                          {inspectModalRecord.category === 'Accounting' ? 'Konto 8400 (Erlöse 19% USt) · Gegenkonto 1200' : 'Konto 4100 (Löhne und Gehälter)'}
                        </p>
                      </div>

                      <div className="flex justify-end gap-2 pt-2">
                        <Button
                          size="sm"
                          variant="outline"
                          icon={<FileSpreadsheet className="size-3.5 text-emerald-600" />}
                          onClick={() => handleDownloadOcrXlsx(inspectModalRecord)}
                        >
                          Download Excel (.xlsx)
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Tab 2: Formatted & Raw Text Stream */}
                  {inspectTab === 'text' && (
                    <div className="space-y-2 flex-1 overflow-y-auto">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted text-[11px]">Full Stream ({inspectModalRecord.lines_count} lines)</span>
                        <Button
                          size="sm"
                          variant="outline"
                          icon={<Download className="size-3 text-blue-600" />}
                          onClick={() => handleDownloadOcrText(inspectModalRecord)}
                        >
                          Download .txt
                        </Button>
                      </div>
                      <OcrReadableViewer
                        record={inspectModalRecord}
                        onCopyRaw={() => handleCopyText(inspectModalRecord.raw_text, 'modal-raw')}
                        copied={copiedKey === 'modal-raw'}
                      />
                    </div>
                  )}

                  {/* Tab 3: Bounding Blocks */}
                  {inspectTab === 'blocks' && (
                    <div className="space-y-2 flex-1 overflow-y-auto max-h-[340px]">
                      <div className="flex justify-between items-center text-xs pb-1">
                        <span className="text-muted text-[11px]">{inspectModalRecord.lines.length} Detected Polygons</span>
                        <Button
                          size="sm"
                          variant="outline"
                          icon={<FileSpreadsheet className="size-3 text-emerald-600" />}
                          onClick={() => handleDownloadOcrXlsx(inspectModalRecord)}
                        >
                          Download .xlsx
                        </Button>
                      </div>
                      {inspectModalRecord.lines.map((line) => (
                        <div key={line.line_no} className="rounded-xl border hairline bg-white p-2.5 text-xs">
                          <div className="flex items-center justify-between text-muted text-[10px]">
                            <span>Line #{line.line_no} · Page {line.page}</span>
                            <span className="font-semibold text-emerald-700">{(line.confidence * 100).toFixed(1)}%</span>
                          </div>
                          <p className="mt-1 font-mono text-slate-900">{line.text}</p>
                          <p className="mt-1 text-[9px] text-muted font-mono">
                            Box: {JSON.stringify(line.box)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex flex-wrap items-center justify-between border-t hairline bg-slate-50 px-5 py-3 gap-2">
              <span className="text-xs text-muted">
                Engine: <strong className="text-slate-800">{inspectModalRecord.ocr_engine}</strong>
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" icon={<Download className="size-3.5" />} onClick={() => handleDownloadClientFile(inspectModalRecord)}>
                  Download Client File
                </Button>
                <Button size="sm" variant="outline" icon={<FileText className="size-3.5" />} onClick={() => handleDownloadOcrText(inspectModalRecord)}>
                  Download OCR .txt
                </Button>
                <Button size="sm" variant="outline" icon={<FileSpreadsheet className="size-3.5" />} onClick={() => handleDownloadOcrXlsx(inspectModalRecord)}>
                  Download .xlsx
                </Button>
                <Button size="sm" variant="primary" onClick={() => setInspectModalRecord(null)}>
                  Close
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Metric({ adminStyle = false, title, value, icon: Icon }: { adminStyle?: boolean; title: string; value: number; icon: typeof FileText }) {
  return <Panel className={`p-4 ${adminStyle ? '!rounded-2xl !border-white/80 !bg-white/85 shadow-[0_16px_40px_-30px_rgba(60,80,140,.4)]' : ''}`}><div className="flex items-center justify-between"><span className="text-xs text-muted">{title}</span><Icon className={`size-4 ${adminStyle ? 'text-blue-600' : 'text-cyan'}`} /></div><p className="mt-3 text-2xl font-semibold">{value}</p></Panel>;
}

function EmptyPanel({ text }: { text: string }) {
  return <div className="p-8 text-center"><FileText className="mx-auto size-6 text-muted" /><p className="mt-2 text-xs text-muted">{text}</p></div>;
}

function DocStatus({ status }: { status: DemoDocument['status'] | 'processing' }) {
  const values: Record<typeof status, { label: string; tone: 'ok' | 'warn' | 'bad' | 'cyan' }> = {
    processing: { label: 'Processing locally', tone: 'cyan' },
    review: { label: 'Needs review', tone: 'warn' },
    approved: { label: 'Approved', tone: 'ok' },
    password_required: { label: 'Password needed', tone: 'bad' },
    action_required: { label: 'Action required', tone: 'warn' },
    needs_information: { label: 'Needs information', tone: 'warn' },
    rejected: { label: 'Rejected', tone: 'bad' },
  };
  return <Badge tone={values[status].tone}>{values[status].label}</Badge>;
}

function screenTitle(screen: Screen) {
  return NAV.find((item) => item.id === screen)?.label ?? 'Overview';
}

function screenDescription(screen: Screen, role: DemoRole) {
  if (screen === 'overview' && role === 'staff') return 'Start with your next actions, then follow client documents from inbox to review and export.';
  if (screen === 'overview' && role === 'admin') return 'Main list of all active clients, master-data completeness, app items waiting, and overdue to-dos or invoices.';
  const descriptions: Record<Screen, string> = {
    overview: 'A role-specific view of the FinTax workspace.',
    uploads: 'Live feed of all documents uploaded from the Client App or Office Portal, synced with Google Drive and queued for OCR.',
    documents: 'Add documents to the shared queue and inspect processing status.',
    review: 'Inspect extracted fields, resolve validation checks, and approve or request a corrected file from the client.',
    submissions: role === 'admin'
      ? 'Read submitted monthly periods, deterministic findings, and review timelines.'
      : 'Review submitted monthly periods, findings, and client follow-up requests.',
    banking: 'Track every client’s money in and out, match receipts, and resolve missing documents.',
    bookkeeping: 'Review client bookkeeping submissions, bank statements, receipts, and cash records.',
    correspondence: 'Letters from authorities submitted by clients, with client request (info only / check / reply / objection).',
    contracts: 'Review and process contracts submitted by clients, including deadlines and follow-up.',
    payroll: 'Same structure as the client app payroll area: Sofortmeldung, new hires, timesheets, sick/change/exit, and monthly payslips.',
    tasks: 'All open recurring to-dos of all active clients with their deadlines, so staff see deadlines without opening each client.',
    exports: 'High-speed PaddleOCR document intelligence: inspect extracted text, bounding blocks, and accounting entities (.txt / .xlsx).',
    clients: 'Main list of all active clients: master-data completeness, documents with Google Drive links, internal tasks, CRM, invoices, and app items.',
    calendar: 'Shared FinTax appointments with week, month, and list views. Changes sync between staff and client pages; external Google Calendar sync is not connected.',
    'company-details': 'Review and process company master-data submissions and documents received from the client app.',
    admin: 'Values and modules that control the office web app and client app: Global settings, Invoices (admin), CRM quick entry, and App items.',
  };
  return descriptions[screen];
}

