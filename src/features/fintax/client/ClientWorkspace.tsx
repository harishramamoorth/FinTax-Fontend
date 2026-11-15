'use client';

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { createPortal } from 'react-dom';
import {
  AlertTriangle, ArrowRight, BarChart3, Building2, Calendar, CalendarClock, CheckCircle2, ChevronDown, CircleAlert, FileSearch, FileSpreadsheet, FileText,
  FileUp, Folder, FolderOpen, Languages, ListChecks, LockKeyhole, LogOut, Menu, MoreHorizontal, Paperclip, Receipt,
  ShieldCheck, Moon, Sun, Upload, UploadCloud, UserRound, Wallet, X,
} from 'lucide-react';
import { Badge, Button } from '@/components/ui/primitives';
import { useLocation, useNavigate } from '@/lib/navigation';
import {
  categoryFromDocumentText, categoryForFilename, detectDocumentLanguage, emptyDemoFields, extractDocumentFields,
  extractDocumentDetails, CLIENT_MAX_UPLOAD_BYTES, validateDemoFile,
  DEMO_CATEGORIES, type DemoCategory, type DemoDocument,
} from '../shared/demoWorkflow';
import { useDemoDocumentsStore } from '@/stores/demoDocumentsStore';
import { clientProfileFor } from '../shared/clientDemoData';
import { checklistBlockers, folderPathForCategory, isChecklistComplete } from '../shared/storage/periods';
import { currentDemoPeriodId } from '../shared/storage/seedPeriods';
import { documentsVisibleTo } from '../shared/storage/selectors';
import type { AssistantLanguage } from './clientAssistant';
import LocalizedFinTaxLogo from '../shared/LocalizedFinTaxLogo';
import ClientDocumentUploadPage, { AREA_CHECKBOXES, uploadTypeForCategory } from './pages/ClientDocumentUploadPage';
import { createClientUploadQueue, type QueuedClientUpload } from './clientUploadQueue';
import ClientDashboardPage from './pages/ClientDashboardPage';
import type { ClientDocumentFilter } from './pages/ClientDocumentHistoryPage';
import { areaOf } from './clientUi';
import { t3 } from './clientPageUtils';
import { usePortalLanguage, localizeMonthName } from '../shared/portalLanguage';
import safeStorage from '@/lib/safeStorage';

import HelpBot from '../shared/HelpBot';
import ClientDocumentHistoryPage from './pages/ClientDocumentHistoryPage';

function validationWarnings(document: DemoDocument): string[] {
  const warnings = [...(document.validationWarnings ?? [])];
  if (['purchase_invoice', 'sales_invoice', 'receipt'].includes(document.category)) {
    const fields = document.fields;
    if (!fields.documentDate) warnings.push('Document date needs manual confirmation.');
    if (!fields.counterparty) warnings.push('Supplier or customer needs manual confirmation.');
    if (!fields.reference) warnings.push('Invoice or receipt reference was not detected.');
    const amounts = [fields.netAmount, fields.vatAmount, fields.grossAmount].map(Number);
    if (!fields.netAmount || !fields.vatAmount || !fields.grossAmount || !amounts.every(Number.isFinite)) warnings.push('Net, VAT, and gross values need review.');
    else if (Math.abs(amounts[0] + amounts[1] - amounts[2]) > 0.01) warnings.push('Net plus VAT does not equal gross total.');
  }
  if (document.category === 'bank_statement') {
    const details = document.extractedDetails ?? {};
    if (!details['Opening balance']) warnings.push('Opening balance needs manual confirmation.');
    if (!details['Closing balance']) warnings.push('Closing balance needs manual confirmation.');
    warnings.push('Transaction matching and balance reconciliation are not performed in this demo.');
  }
  if ((document.pageCount ?? 0) > 1) warnings.push('Multi-page PDF: confirm pages are in order and the file does not combine unrelated documents.');
  if (['payroll', 'timesheet', 'sick_note', 'employee_record', 'identity_document'].includes(document.category)) warnings.push('Sensitive payroll or identity details require manual staff review.');
  if (!document.detectedLanguage?.startsWith('German') && !document.detectedLanguage?.startsWith('English')) warnings.push('Language or OCR support is limited; manual review is required.');
  return [...new Set(warnings)];
}

/** Number that counts up when it changes (static when the user prefers reduced motion). */
function CountUp({ value }: { value: number }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (reduce) { setShown(value); from.current = value; return; }
    const start = performance.now(), a = from.current, dur = 700;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      setShown(Math.round(a + (value - a) * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick); else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reduce]);
  return <>{shown}</>;
}

let clientStorageHydration: Promise<void> | null = null;

export default function ClientWorkspace({
  clientEmail,
  advisorFirm = 'FinTax Consulting',
  advisorId = '7',
  onSignOut,
}: {
  clientEmail: string;
  advisorFirm?: string;
  advisorId?: string;
  onSignOut: () => void;
}) {
  const reduce = useReducedMotion();
  const location = useLocation();
  const navigate = useNavigate();
  const allDocuments = useDemoDocumentsStore((state) => state.documents);
  const addDocument = useDemoDocumentsStore((state) => state.addDocument);
  const updateDocument = useDemoDocumentsStore((state) => state.updateDocument);
  const periods = useDemoDocumentsStore((state) => state.periods);
  const storageHydrated = useDemoDocumentsStore((state) => state.storageHydrated);
  const setChecklistItem = useDemoDocumentsStore((state) => state.setChecklistItem);
  const submitPeriod = useDemoDocumentsStore((state) => state.submitPeriod);
  const storageError = useDemoDocumentsStore((state) => state.storageError);
  const quotaWarning = useDemoDocumentsStore((state) => state.quotaWarning);
  const respondToRequest = useDemoDocumentsStore((state) => state.respondToRequest);
  const activeClientEmail = clientEmail;
  const [selectedPeriodId, setSelectedPeriodId] = useState<string | null>(null);
  const activeClient = clientProfileFor(activeClientEmail);
  const documents = documentsVisibleTo(
    allDocuments,
    'client',
    activeClientEmail,
  );
  const clientPeriods = periods
    .filter((period) => period.clientId === activeClientEmail)
    .sort((left, right) => right.year - left.year || right.month - left.month);
  const currentPeriodId = currentDemoPeriodId(activeClientEmail);
  const activePeriod = clientPeriods.find((period) => period.id === selectedPeriodId)
    ?? clientPeriods.find((period) => period.id === currentPeriodId)
    ?? clientPeriods[0];
  const activePeriodDocuments = activePeriod
    ? documents.filter((document) => activePeriod.documentIds.includes(document.id))
    : [];
  const activePeriodDate = activePeriod ? new Date(activePeriod.year, activePeriod.month - 1, 1) : null;
  const portalLanguage = usePortalLanguage((state) => state.language);
  const setPortalLanguage = usePortalLanguage((state) => state.setLanguage);

  const [lang, setLang] = useState<'en' | 'de' | 'ar'>(() => {
    const saved = safeStorage.getItem('fintax-language') || safeStorage.getItem('fintax-portal-language');
    return saved === 'de' || saved === 'ar' ? saved : 'en';
  });

  useEffect(() => {
    if (portalLanguage && portalLanguage !== lang) {
      setLang(portalLanguage);
    }
  }, [portalLanguage, lang]);

  const handleLanguageChange = (next: 'en' | 'de' | 'ar') => {
    setLang(next);
    setPortalLanguage(next);
    safeStorage.setItem('fintax-language', next);
    safeStorage.setItem('fintax-portal-language', next);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = next;
      document.documentElement.dir = next === 'ar' ? 'rtl' : 'ltr';
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('fintax-language-change', { detail: next }));
    }
  };

  const activePeriodMonthLabel = activePeriodDate
    ? localizeMonthName(activePeriodDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }), lang)
    : t3(lang, 'No period selected', 'Kein Zeitraum ausgewählt', 'لم يتم تحديد فترة');
  const activeFinancialYearStart = activePeriodDate
    ? activePeriodDate.getMonth() + 1 >= 4 ? activePeriodDate.getFullYear() : activePeriodDate.getFullYear() - 1
    : null;
  const activePeriodFinancialYear = activeFinancialYearStart === null
    ? null
    : `${activeFinancialYearStart}–${activeFinancialYearStart + 1}`;
  const activePeriodNeedsAction = activePeriodDocuments.some((document) =>
    ['action_required', 'needs_information', 'rejected', 'password_required'].includes(document.status),
  );
  const activePeriodStatusLabel = activePeriodNeedsAction
    ? t3(lang, 'Action Required', 'Handlung erforderlich', 'مطلوب إجراء')
    : activePeriod?.status === 'in_review'
      ? t3(lang, 'In Review', 'In Prüfung', 'قيد المراجعة')
      : activePeriod?.status === 'submitted'
        ? t3(lang, 'Submitted', 'Eingereicht', 'تم الإرسال')
        : activePeriod?.status === 'changes_requested'
          ? t3(lang, 'Changes Requested', 'Änderungen erbeten', 'تم طلب تعديلات')
          : activePeriod?.status === 'completed'
            ? t3(lang, 'Completed', 'Abgeschlossen', 'مكتمل')
            : activePeriod
              ? t3(lang, 'Open', 'Offen', 'مفتوح')
              : t3(lang, 'Unavailable', 'Nicht verfügbar', 'غير متاح');
  const periodReadOnly = activePeriod?.status === 'submitted' || activePeriod?.status === 'in_review' || activePeriod?.status === 'completed';
  const canFinishPeriod = Boolean(activePeriod
    && isChecklistComplete(activePeriod.checklist)
    && !activePeriodDocuments.some((document) => document.status === 'processing' || document.status === 'action_required' || document.status === 'password_required' || document.clientSaved === false)
    && !periodReadOnly);
  const finishBlockers = activePeriod ? [
    ...checklistBlockers(activePeriod.checklist).map((item) => `${item.label} is still required.`),
    ...(activePeriodDocuments.some((document) => document.status === 'processing') ? ['Wait for document processing to finish.'] : []),
    ...(activePeriodDocuments.some((document) => document.status === 'action_required' || document.status === 'password_required') ? ['Resolve document processing failures.'] : []),
    ...(activePeriodDocuments.some((document) => document.clientSaved === false && document.extractedText !== undefined) ? ['Review and save each extracted document before submitting the month.'] : []),
  ] : ['No monthly period is available for this client.'];
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [activeBottomSection, setActiveBottomSection] = useState('client-overview');
  const [demoBannerVisible, setDemoBannerVisible] = useState(true);
  const [headerScrolled, setHeaderScrolled] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [helpBotLoaded, setHelpBotLoaded] = useState(false);
  const [helpBotOpen, setHelpBotOpen] = useState(false);
  const [helpBotOpenSignal, setHelpBotOpenSignal] = useState(0);
  const clientPage: 'dashboard' | 'documents' = location.pathname.endsWith('/documents') ? 'documents' : 'dashboard';
  const [uploadArea, setUploadArea] = useState<'formation' | 'payroll' | 'accounting' | 'correspondence'>('accounting');
  const [uploadNote, setUploadNote] = useState('');
  const [selectedUploadTypeIds, setSelectedUploadTypeIds] = useState(['a-purchase']);
  const [queuedUploads, setQueuedUploads] = useState<QueuedClientUpload[]>([]);
  const [dashboardTab, setDashboardTab] = useState<'months' | 'upload' | 'csv' | 'documents' | 'tasks'>(() => {
    if (typeof window !== 'undefined') {
      const saved = safeStorage.getItem('fintax-client-tab');
      if (saved && ['months', 'upload', 'csv', 'documents', 'tasks'].includes(saved)) {
        return saved as any;
      }
    }
    return 'months';
  });
  const [uploadOpen, setUploadOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [reviewTargetId, setReviewTargetId] = useState<string | null>(null);
  const [themeMode, setThemeMode] = useState<'light' | 'dark' | 'system'>(() => {
    const saved = safeStorage.getItem('fintax-client-theme');
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'light';
  });
  const [systemDarkMode, setSystemDarkMode] = useState(() => (typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)').matches : false));
  const darkMode = themeMode === 'system' ? systemDarkMode : themeMode === 'dark';
  const [uploadError, setUploadError] = useState('');
  const [notice, setNotice] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<ClientDocumentFilter>('all');
  const [documentSearch, setDocumentSearch] = useState('');
  const [debouncedDocumentSearch, setDebouncedDocumentSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState('all');
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [notApplicableReasons, setNotApplicableReasons] = useState<Record<string, string>>({});
  const [finishDialogOpen, setFinishDialogOpen] = useState(false);
  const [finishConfirmed, setFinishConfirmed] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    usePortalLanguage.getState().setLanguage(lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    window.dispatchEvent(new CustomEvent('fintax-language-change', { detail: lang }));
  }, [lang]);
  const [finishError, setFinishError] = useState('');
  const [passwordDialog, setPasswordDialog] = useState<{ fileName: string; resolve: (value: string | null) => void } | null>(null);
  const [passwordDraft, setPasswordDraft] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const cameraPreview = useRef<HTMLVideoElement>(null);
  const cameraStream = useRef<MediaStream | null>(null);
  const primarySaveRef = useRef<HTMLButtonElement>(null);
  const uploadDrawerRef = useRef<HTMLElement>(null);
  const pageScrollRef = useRef<HTMLDivElement>(null);
  const headerPreviousScrollTop = useRef(0);
  const drawerTouchStartY = useRef<number | null>(null);
  const replacementFor = useRef<string | undefined>();
  const uploadControllers = useRef(new Map<string, AbortController>());
  const cancelledUploadIds = useRef(new Set<string>());

  const stopCamera = useCallback(() => {
    cameraStream.current?.getTracks().forEach((track) => track.stop());
    cameraStream.current = null;
    if (cameraPreview.current) cameraPreview.current.srcObject = null;
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDarkMode(media.matches);
    const updateSystemTheme = () => setSystemDarkMode(media.matches);
    media.addEventListener('change', updateSystemTheme);
    return () => media.removeEventListener('change', updateSystemTheme);
  }, []);

  useEffect(() => {
    const metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (metaTheme) metaTheme.content = darkMode ? '#0B1220' : '#F7F4EC';
  }, [darkMode]);

  useEffect(() => {
    const scroller = pageScrollRef.current;
    if (!scroller) return;
    headerPreviousScrollTop.current = scroller.scrollTop;
    const updateHeader = () => {
      const currentTop = scroller.scrollTop;
      if (currentTop < 12 || currentTop < headerPreviousScrollTop.current - 3) setHeaderScrolled(false);
      else if (currentTop > headerPreviousScrollTop.current + 3) setHeaderScrolled(true);
      headerPreviousScrollTop.current = currentTop;
    };
    scroller.addEventListener('scroll', updateHeader, { passive: true });
    return () => scroller.removeEventListener('scroll', updateHeader);
  }, []);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const updateKeyboard = () => setKeyboardOpen(viewport.height < window.innerHeight * 0.75);
    viewport.addEventListener('resize', updateKeyboard);
    updateKeyboard();
    return () => viewport.removeEventListener('resize', updateKeyboard);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedDocumentSearch(documentSearch), 180);
    return () => window.clearTimeout(timer);
  }, [documentSearch]);

  useEffect(() => {
    const syncHelpState = (event: Event) => {
      if (event instanceof CustomEvent) setHelpBotOpen(Boolean(event.detail));
    };
    document.addEventListener('fintax-helpbot-state', syncHelpState);
    return () => document.removeEventListener('fintax-helpbot-state', syncHelpState);
  }, []);

  const openHelpGuide = () => {
    setHelpBotLoaded(true);
    setHelpBotOpenSignal((signal) => signal + 1);
  };

  const refreshDocuments = async () => {
    await useDemoDocumentsStore.getState().hydrateStorage();
    const error = useDemoDocumentsStore.getState().storageError;
    if (error) throw new Error(`Could not refresh documents: ${error}`);
  };

  const closeCamera = useCallback(() => {
    stopCamera();
    setCameraOpen(false);
  }, [stopCamera]);

  useEffect(() => {
    if (!clientStorageHydration && !useDemoDocumentsStore.getState().storageHydrated) {
      clientStorageHydration = useDemoDocumentsStore.getState().hydrateStorage();
    }
    return useDemoDocumentsStore.getState().startStorageSync();
  }, []);

  useEffect(() => () => {
    uploadControllers.current.forEach((controller) => controller.abort());
    cameraStream.current?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => {
    if (!cameraOpen) return;
    let cancelled = false;
    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraLoading(false);
        setCameraError('Live camera is unavailable in this browser. Use the device camera option or choose an image instead.');
        return;
      }
      setCameraLoading(true);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        cameraStream.current = stream;
        setCameraError('');
        if (cameraPreview.current) {
          cameraPreview.current.srcObject = stream;
          await cameraPreview.current.play();
        }
        setCameraLoading(false);
      } catch (error) {
        if (cancelled) return;
        setCameraLoading(false);
        setCameraError(error instanceof Error
          ? `Could not access the camera: ${error.message}. Check camera permission or use the device camera option.`
          : 'Could not access the camera. Check camera permission or use the device camera option.');
      }
    };
    void startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [cameraOpen, stopCamera]);

  useEffect(() => {
    if (!navigationOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNavigationOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [navigationOpen]);

  useEffect(() => {
    setUploadOpen(location.pathname.endsWith('/upload'));
  }, [location.pathname]);

  useEffect(() => {
    if (!uploadOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !passwordDialog) {
        if (cameraOpen) closeCamera();
        else closeUpload();
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [uploadOpen, passwordDialog, cameraOpen, closeCamera]);

  useEffect(() => {
    if (!uploadOpen) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const drawer = uploadDrawerRef.current;
    const focusFirst = window.requestAnimationFrame(() => drawer?.querySelector<HTMLElement>('[data-drawer-close]')?.focus());
    const trapTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !drawer) return;
      const focusable = [...drawer.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', trapTab);
    return () => {
      window.cancelAnimationFrame(focusFirst);
      document.removeEventListener('keydown', trapTab);
      previousFocus?.focus();
    };
  }, [uploadOpen]);

  const ATTENTION = ['needs_information', 'rejected', 'action_required', 'password_required'];
  const processing = documents.filter((d) => d.status === 'processing' || d.status === 'review');
  const attention = documents.filter((d) => ATTENTION.includes(d.status));
  const approved = documents.filter((d) => d.status === 'approved');
  const openTasks = activeClient.tasks.filter((task) => !task.complete);
  const activity = documents.filter((d) => ['approved', ...ATTENTION].includes(d.status));
  const documentFolders = [...new Set(documents.map((document) => document.folder ?? folderPathForCategory(
    document.category,
    Number(document.fields.documentDate.slice(0, 4)) || new Date(document.createdAt).getFullYear(),
    Number(document.fields.documentDate.slice(5, 7)) || new Date(document.createdAt).getMonth() + 1,
    document.area,
  )))].sort();
  const normalizedDocumentSearch = debouncedDocumentSearch.trim().toLowerCase();
  const visibleDocs = documents.filter((document) => {
    const matchesStatus = filter === 'all'
      || (filter === 'processing' && (document.status === 'processing' || document.status === 'review'))
      || (filter === 'attention' && ATTENTION.includes(document.status))
      || (filter === 'approved' && document.status === 'approved');
    const folder = document.folder ?? folderPathForCategory(
      document.category,
      Number(document.fields.documentDate.slice(0, 4)) || new Date(document.createdAt).getFullYear(),
      Number(document.fields.documentDate.slice(5, 7)) || new Date(document.createdAt).getMonth() + 1,
      document.area,
    );
    const searchableText = [
      document.name,
      document.category,
      folder,
      document.extractedText,
      ...Object.values(document.fields),
      ...Object.values(document.extractedDetails ?? {}),
    ].join(' ').toLowerCase();
    return matchesStatus
      && (folderFilter === 'all' || folder === folderFilter)
      && (!normalizedDocumentSearch || searchableText.includes(normalizedDocumentSearch));
  });
  const hour = new Date().getHours();
  const greeting = t3(lang, hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening', hour < 12 ? 'Guten Morgen' : hour < 18 ? 'Guten Tag' : 'Guten Abend', hour < 12 ? 'صباح الخير' : 'مساء الخير');
  const pageSections = [
    { id: 'client-overview', label: t3(lang, 'Overview', 'Übersicht', 'نظرة عامة'), icon: BarChart3 },
    { id: 'client-demo-tasks', label: t3(lang, 'Tasks', 'Aufgaben', 'المهام'), icon: ListChecks },
    ...(activity.length ? [{ id: 'client-advisor-updates', label: t3(lang, 'Advisor updates', 'Neuigkeiten vom Berater', 'تحديثات المستشار'), icon: CalendarClock }] : []),
    { id: 'client-upload', label: t3(lang, 'Upload documents', 'Dokumente hochladen', 'رفع المستندات'), icon: Upload },
    { id: 'client-documents', label: t3(lang, 'Document history', 'Dokumentenverlauf', 'سجل المستندات'), icon: FolderOpen },
  ];

  useEffect(() => {
    setActiveBottomSection(clientPage === 'documents' ? 'client-documents' : 'client-overview');
  }, [clientPage]);

  const goToDashboardTab = (tab: 'months' | 'upload' | 'csv' | 'documents' | 'tasks') => {
    setDashboardTab(tab);
    setActiveBottomSection(
      tab === 'upload' ? 'client-upload' :
      tab === 'documents' ? 'client-documents' :
      tab === 'tasks' ? 'client-demo-tasks' :
      tab === 'csv' ? 'client-overview' : 'client-overview'
    );
    setNavigationOpen(false);
    if (typeof window !== 'undefined') {
      safeStorage.setItem('fintax-client-tab', tab);
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    }
    if (pageScrollRef.current) {
      pageScrollRef.current.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    }
  };

  const goToPageSection = (sectionId: string) => {
    setActiveBottomSection(sectionId);
    if (sectionId === 'client-upload') {
      goToDashboardTab('upload');
      return;
    }
    if (sectionId === 'client-documents') {
      goToDashboardTab('documents');
      return;
    }
    if (sectionId === 'client-overview') {
      goToDashboardTab('months');
      return;
    }
    if (clientPage !== 'dashboard') navigate('/client/dashboard');
    pageScrollRef.current?.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    setNavigationOpen(false);
  };

  const openUpload = (_area?: typeof uploadArea, _nextCategory?: DemoCategory, _typeId?: string) => {
    goToDashboardTab('upload');
  };

  const closeUpload = () => {
    setUploadOpen(false);
    if (location.pathname.endsWith('/upload')) navigate('/client/dashboard', { replace: true });
  };

  const cancelUpload = (item: DemoDocument) => {
    const controller = uploadControllers.current.get(item.id);
    if (controller) controller.abort();
    else cancelledUploadIds.current.add(item.id);
    if (passwordDialog?.fileName === item.name) {
      passwordDialog.resolve(null);
      setPasswordDialog(null);
    }
    updateDocument(item.id, {
      status: 'action_required',
      workflowStage: 'staff_review',
      note: 'Processing was canceled. Upload the document again to retry.',
    });
    setNotice(`Processing canceled for ${item.name}.`);
  };

  const processFiles = async (uploads: QueuedClientUpload[]) => {
    setUploadError(''); setNotice('');
    setReviewTargetId(null);
    if (!useDemoDocumentsStore.getState().storageHydrated) {
      setUploadError('Browser storage is still preparing. Wait a moment, then try the upload again.');
      return;
    }
    if (useDemoDocumentsStore.getState().storageError) {
      setUploadError(`Browser storage is unavailable. Fix the storage issue before uploading: ${useDemoDocumentsStore.getState().storageError}`);
      return;
    }
    if (!activePeriod || periodReadOnly) {
      setUploadError('This month is read-only. Select an open month before uploading documents.');
      return;
    }
    const accepted: DemoDocument[] = [];
    const rejected: string[] = [];
    const processingErrors: string[] = [];
    const processedIds: string[] = [];
    let processedCount = 0;
    const targetReplacement = replacementFor.current;
    for (const queuedUpload of uploads) {
      const { file, category: uploadCategory } = queuedUpload;
      const issue = validateDemoFile(file, CLIENT_MAX_UPLOAD_BYTES);
      if (issue) { rejected.push(`${file.name}: ${issue}`); continue; }
      const existingDuplicate = documents.find((d) => d.name.toLowerCase() === file.name.toLowerCase() && d.id !== targetReplacement);
      if (existingDuplicate) {
        setNotice(`Warning: A document named "${file.name}" was already uploaded on ${new Date(existingDuplicate.createdAt).toLocaleDateString()}. Uploading will create an updated version.`);
      }
      let previousVersions = existingDuplicate?.previousVersions ? [...existingDuplicate.previousVersions] : [];
      if (existingDuplicate) {
        previousVersions.push({ id: existingDuplicate.id, name: existingDuplicate.name, uploadedAt: existingDuplicate.createdAt, sizeBytes: existingDuplicate.sizeBytes });
      }
      const id = `CLIENT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const selectedCategory = uploadCategory === 'other' ? categoryForFilename(file.name) : uploadCategory;
      const doc: DemoDocument = {
        id, name: file.name, category: selectedCategory, periodId: activePeriod.id,
        folder: folderPathForCategory(selectedCategory, activePeriod.year, activePeriod.month, queuedUpload.area), mime: file.type,
        sizeBytes: file.size, createdAt: new Date().toISOString(), status: 'processing', confidence: 0,
        fields: emptyDemoFields(), sample: false, clientSaved: false, clientId: activeClientEmail, currency: activeClient.currency, workflowStage: 'received', detectedLanguage: 'Detecting locally',
        validationWarnings: [], reviewHistory: [{ at: new Date().toISOString(), action: 'Received', details: 'Added in the browser-only demo session.' }],
        file, processingProgress: 0, note: 'The original is being saved to this browser’s IndexedDB.', clientNote: uploadNote.trim() || undefined, replacementFor: targetReplacement, area: queuedUpload.area, previousVersions: previousVersions.length ? previousVersions : undefined,
      };
      if (targetReplacement) {
        const previous = useDemoDocumentsStore.getState().documents.find((e) => e.id === targetReplacement);
        if (previous?.clientRequest) {
          useDemoDocumentsStore.getState().recordReview(targetReplacement, 'Replacement uploaded', `Client uploaded ${file.name} as a replacement.`,
            { clientRequest: { ...previous.clientRequest, response: `Replacement uploaded: ${file.name}`, resolvedAt: new Date().toISOString(), status: 'pending_review' } }, activeClientEmail);
        }
      }
      addDocument(doc); accepted.push(doc);
    }
    replacementFor.current = undefined;
    if (accepted.length) {
      setActiveBottomSection('client-upload');
      setUploadNote('');
      setUploadOpen(true);
    }
    const cancelledNames: string[] = [];
    for (const doc of accepted) {
      if (cancelledUploadIds.current.delete(doc.id)) {
        updateDocument(doc.id, {
          status: 'action_required',
          workflowStage: 'staff_review',
          note: 'Processing was canceled before it started. Upload the document again to retry.',
        });
        cancelledNames.push(doc.name);
        continue;
      }
      const controller = new AbortController();
      uploadControllers.current.set(doc.id, controller);
      const stage = (workflowStage: NonNullable<DemoDocument['workflowStage']>, note: string, processingProgress: number) => updateDocument(doc.id, { workflowStage, note, processingProgress });
      try {
        stage('validation', 'Checking file type, size and readability.', 12);
        await new Promise((r) => window.setTimeout(r, 320));
        stage('classification', 'Suggesting a document category from the filename and local text.', 26);
        await new Promise((r) => window.setTimeout(r, 320));
        stage('extraction', 'Reading text locally in this browser.', 38);
        const { processLocalDocument } = await import('./processDocument');
        const reportProgress = (progress: number, stageName?: string) => updateDocument(doc.id, {
            processingProgress: Math.min(82, 38 + Math.round(progress * 0.44)),
            ...(stageName ? { note: stageName } : {}),
          });
        const process = (password?: string) => processLocalDocument(
          doc.file!,
          reportProgress,
          password,
          lang === 'ar' ? 'deu+eng+ara' : 'deu+eng',
          controller.signal,
        );
        let extraction: Awaited<ReturnType<typeof processLocalDocument>>;
        try {
          extraction = await process();
        } catch (error) {
          if (!(error instanceof Error && 'code' in error && error.code === 'password_required')) throw error;
          const password = await new Promise<string | null>((resolve) => {
            setPasswordDraft('');
            setPasswordDialog({ fileName: doc.name, resolve });
          });
          if (!password) throw new Error('Password entry was cancelled. Upload an unlocked copy to continue.');
          extraction = await process(password);
        }
        const textCategory = categoryFromDocumentText(extraction.text);
        const detectedCategory = textCategory ?? (doc.category === 'other' ? categoryForFilename(doc.name) : doc.category);
        const detectedLanguage = detectDocumentLanguage(extraction.text);
        const documentFields = extractDocumentFields(detectedCategory, extraction.text, doc.name);
        const extracted: DemoDocument = {
          ...doc,
          category: detectedCategory,
          folder: doc.folder ?? folderPathForCategory(detectedCategory, activePeriod.year, activePeriod.month, doc.area),
          fields: documentFields.fields,
          extractedDetails: extractDocumentDetails(detectedCategory, extraction.text),
          extractedText: extraction.text,
          ocrPages: extraction.pages,
          ocrEngine: extraction.ocrEngine,
          confidence: Math.min(1, documentFields.confidence * extraction.ocrConfidence),
          pageCount: extraction.pageCount ?? undefined,
          detectedLanguage,
          note: extraction.note,
        };
        stage('checks', 'Running simple field-presence and amount checks. These are not accounting controls.', 88);
        const warnings = validationWarnings(extracted);
        if (textCategory && doc.category !== 'other' && textCategory !== doc.category) {
          warnings.unshift(`The extracted text indicates this is a ${DEMO_CATEGORIES.find(([key]) => key === textCategory)?.[1] ?? 'different document type'}, not the selected type. The document was reclassified automatically; verify the type and extracted fields before sending.`);
        }
        await new Promise((r) => window.setTimeout(r, 320));
        stage('confidence', 'Confidence is a rule-based text-match estimate, not an AI score.', 95);
        updateDocument(doc.id, {
          status: 'review',
          category: detectedCategory,
          folder: extracted.folder,
          fields: documentFields.fields,
          extractedDetails: extracted.extractedDetails,
          extractedText: extraction.text,
          ocrPages: extraction.pages,
          ocrEngine: extraction.ocrEngine,
          confidence: Math.min(1, documentFields.confidence * extraction.ocrConfidence),
          pageCount: extraction.pageCount ?? undefined,
          detectedLanguage,
          validationWarnings: warnings,
          workflowStage: 'checks',
          processingProgress: 100,
          note: `${extraction.note} Review the extracted text and fields, then save to share with your FinTax team.`,
        });
        processedCount += 1;
        processedIds.push(doc.id);
      } catch (error) {
        if (controller.signal.aborted) {
          cancelledUploadIds.current.delete(doc.id);
          cancelledNames.push(doc.name);
          updateDocument(doc.id, {
            status: 'action_required',
            workflowStage: 'staff_review',
            validationWarnings: [],
            note: 'Processing was canceled. Upload the document again to retry.',
          });
          uploadControllers.current.delete(doc.id);
          continue;
        }
        const passwordRequired = error instanceof Error && 'code' in error && error.code === 'password_required';
        const message = error instanceof Error ? error.message : 'The file could not be read.';
        const reason = passwordRequired
          ? 'This PDF is password-protected or the password was incorrect. Please provide the correct password or upload an unlocked copy.'
          : message.includes('upload it again') ? message : `${message} Please upload the file again.`;
        processingErrors.push(`${doc.name}: ${reason}`);
        updateDocument(doc.id, { status: passwordRequired ? 'password_required' : 'action_required', workflowStage: 'staff_review', validationWarnings: [reason], clientRequest: { reason, createdAt: new Date().toISOString() }, note: message });
      }
      uploadControllers.current.delete(doc.id);
    }
    if (processedCount) {
      const latestUploadId = processedIds[processedIds.length - 1];
      setExpandedId(latestUploadId);
      setFilter('all');
      setNotice(cancelledNames.length
        ? `${cancelledNames.length} file${cancelledNames.length === 1 ? '' : 's'} canceled; remaining queued files finished processing.`
        : `${processedCount} file${processedCount === 1 ? '' : 's'} processed. Review the extracted text and save each document to share it with your team.`);
      const firstNeedsReview = accepted.find((item) => {
        const processed = useDemoDocumentsStore.getState().documents.find((current) => current.id === item.id);
        return processed?.clientSaved === false && processed.extractedText !== undefined;
      });
      setReviewTargetId(firstNeedsReview?.id ?? null);
    }
    if (rejected.length || processingErrors.length) setUploadError([...rejected, ...processingErrors].join(' '));
  };

  const saveExtractionDraft = (document: DemoDocument, extractedText: string, fields: DemoDocument['fields'], details: Record<string, string>) => {
    const currentStorageError = useDemoDocumentsStore.getState().storageError;
    if (!useDemoDocumentsStore.getState().storageHydrated || currentStorageError) {
      setUploadError(currentStorageError || 'Browser storage is still preparing. Wait a moment before saving.');
      return;
    }
    const detectedCategory = document.category === 'other'
      ? categoryFromDocumentText(extractedText) ?? categoryForFilename(document.name, extractedText)
      : document.category;
    const updatedDocument: DemoDocument = {
      ...document,
      category: detectedCategory,
      fields,
      extractedText,
      extractedDetails: details,
      workflowStage: 'staff_review',
      status: 'review',
      clientSaved: true,
      processingProgress: 100,
      note: 'Client reviewed and saved the extracted text and fields for FinTax team review.',
    };
    updateDocument(document.id, {
      category: detectedCategory,
      folder: document.folder ?? folderPathForCategory(detectedCategory, activePeriod?.year ?? new Date().getFullYear(), activePeriod?.month ?? new Date().getMonth() + 1, document.area),
      fields,
      extractedText,
      extractedDetails: updatedDocument.extractedDetails,
      validationWarnings: validationWarnings(updatedDocument),
      detectedLanguage: detectDocumentLanguage(extractedText),
      workflowStage: 'staff_review',
      status: 'review',
      clientSaved: true,
      processingProgress: 100,
      note: updatedDocument.note,
    }, activeClientEmail);
    setNotice(`Sent to your FinTax team: ${document.name}`);
  };

  const handleFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.currentTarget.files ?? []);
    e.currentTarget.value = '';
    if (files.length) queueFiles(files);
  };
  const queueFiles = (files: FileList | File[]) => {
    const selectedTypes = AREA_CHECKBOXES[uploadArea]
      .filter((type) => selectedUploadTypeIds.includes(type.id))
      .map(({ id, category: selectedCategory }) => ({ id, category: selectedCategory }));
    const result = createClientUploadQueue(Array.from(files), uploadArea, selectedTypes);
    if (result.queued.length) {
      setQueuedUploads((current) => [...current, ...result.queued]);
      setUploadOpen(true);
      setUploadError('');
      setNotice('');
    }
    if (result.rejected.length) setUploadError(result.rejected.join(' '));
  };
  const submitQueuedUploads = () => {
    if (!queuedUploads.length) {
      fileInput.current?.click();
      return;
    }
    if (!storageHydrated || storageError || !activePeriod || periodReadOnly) {
      setUploadError(storageError
        ? `Browser storage is unavailable. Fix the storage issue before uploading: ${storageError}`
        : !activePeriod || periodReadOnly
          ? 'This month is read-only. Select an open month before uploading documents.'
          : 'Browser storage is still preparing. Wait a moment, then try the upload again.');
      return;
    }
    const uploads = queuedUploads;
    setQueuedUploads([]);
    void processFiles(uploads);
  };
  const handleDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    queueFiles(e.dataTransfer.files);
  };
  const openCamera = () => {
    setCameraLoading(true);
    setCameraError('');
    setCameraOpen(true);
  };
  const captureCameraPhoto = async () => {
    const video = cameraPreview.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setCameraError('The camera is not ready yet. Wait for the preview or choose an image instead.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      setCameraError('Could not prepare the camera image. Choose an image instead.');
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!image) {
      setCameraError('Could not capture the camera image. Please try again or choose an image instead.');
      return;
    }
    const file = new File([image], `fintax-camera-${new Date().toISOString().replace(/[:.]/g, '-')}.jpg`, { type: 'image/jpeg' });
    closeCamera();
    queueFiles([file]);
  };
  const useDeviceCamera = () => {
    cameraInput.current?.click();
    closeCamera();
  };
  const selectReplacement = (d: DemoDocument) => {
    replacementFor.current = d.id;
    openUpload(areaOf(d), d.category);
  };

  const rise = (i = 0) => reduce ? {} : { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, delay: 0.06 * i, ease: [0.22, 1, 0.36, 1] as const } };
  const statCards = [
    {
      key: 'all',
      label: t3(lang, 'Documents', 'Dokumente', 'المستندات'),
      compactLabel: t3(lang, 'Files', 'Belege', 'ملفات'),
      hint: t3(lang, 'Fictional records for this company', 'Fiktive Belege für dieses Unternehmen', 'سجلات خيالية لهذه الشركة'),
      value: documents.length,
      icon: FolderOpen,
      from: '#0B7F99',
      to: '#0B7F99',
    },
    {
      key: 'processing',
      label: t3(lang, 'In review', 'In Prüfung', 'قيد المراجعة'),
      compactLabel: t3(lang, 'Review', 'Prüfung', 'مراجعة'),
      hint: t3(lang, 'Processing or waiting for staff review', 'In Bearbeitung oder Teamprüfung', 'قيد المعالجة أو انتظار مراجعة الفريق'),
      value: processing.length,
      icon: FileSearch,
      from: '#2F6FDE',
      to: '#2F6FDE',
    },
    {
      key: 'attention',
      label: t3(lang, 'Needs you', 'Ihre Aktion', 'يحتاج إجراءك'),
      compactLabel: t3(lang, 'Action', 'Aktion', 'إجراء'),
      hint: t3(lang, 'Requests or issues need a response', 'Anfragen oder Probleme benötigen eine Antwort', 'تحتاج الطلبات أو المشكلات إلى رد'),
      value: attention.length,
      icon: CircleAlert,
      from: '#D98A1B',
      to: '#C9372C',
    },
    {
      key: 'approved',
      label: t3(lang, 'Approved', 'Freigegeben', 'معتمد'),
      compactLabel: t3(lang, 'Done', 'Fertig', 'معتمد'),
      hint: t3(lang, 'Reviewed and approved demo records', 'Geprüfte und freigegebene Demobelege', 'سجلات تجريبية تمت مراجعتها واعتمادها'),
      value: approved.length,
      icon: CheckCircle2,
      from: '#1F8A5B',
      to: '#1F8A5B',
    },
  ] as const;

  return (
    <div
      ref={pageScrollRef}
      data-theme={darkMode ? 'dark' : 'light'}
      data-client-portal
      className="client-portal relative h-[100dvh] overflow-x-hidden overflow-y-auto bg-[#f7f4ec] text-[#1f2a44]"
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      onDragEnter={(event) => { if (event.dataTransfer.types.includes('Files')) setDragOver(true); }}
      onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
      onDragLeave={(event) => { if (event.target === event.currentTarget) setDragOver(false); }}
      onDrop={handleDrop}
    >
      {demoBannerVisible && <div role="status" className="client-demo-banner relative z-40 flex h-7 items-center justify-center gap-1 border-b border-[#e8e2d2] bg-[#f2ecdc] px-8 text-center text-[10px] font-medium text-[#0f1f3d] sm:h-auto sm:px-4 sm:py-1.5 sm:text-xs">
        <span className="font-semibold text-[#9a7424]">DEMO:</span><span className="truncate">Fictional data, stored on this device, no real login.</span>
        <button type="button" aria-label="Dismiss demo notice" onClick={() => setDemoBannerVisible(false)} className="absolute end-1 grid size-6 place-items-center rounded text-[#4A5468] hover:bg-black/5"><X className="size-3.5" /></button>
      </div>}

      <div className="client-portal-shell mx-auto flex min-h-screen w-full max-w-[1540px]">
        {/* DESKTOP PERMANENT SIDEBAR (visible on lg+ screens) */}
        <aside
          id="client-desktop-sidebar"
          aria-label="Client Desktop Navigation"
          className="hidden lg:flex w-72 shrink-0 flex-col border-e border-[#e8e2d2] bg-white sticky top-0 h-[100dvh] overflow-y-auto px-4 py-4 z-20 shadow-xs"
        >
          {/* Logo Brand Header */}
          <div className="flex shrink-0 items-center justify-between pb-3.5 border-b border-slate-200/80">
            <LocalizedFinTaxLogo language={lang} className="w-36 h-auto" />
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
              <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Active
            </span>
          </div>

          {/* Company Profile Card */}
          <div className="mt-3 shrink-0 rounded-2xl border border-slate-200/90 bg-gradient-to-br from-slate-50 via-white to-slate-50/70 p-3 shadow-xs">
            <div className="flex items-center gap-2.5">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#0B7F99] text-white font-black text-xs shadow-xs">
                {(activeClient.company || activeClient.name || 'M').charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-slate-900 leading-tight">
                  {activeClient.company || activeClient.name}
                </p>
                <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded-md border border-amber-200/80">
                    Advisor ID: {activeClient.advisorId || '7'}
                  </span>
                  <span className="text-[10px] text-slate-500 font-medium truncate">
                    {activeClient.country || 'Germany'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Quick Metrics */}
          <div className="grid grid-cols-2 gap-2 my-3 shrink-0">
            <div className="rounded-xl bg-sky-50 border border-sky-200 p-2.5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-800">
                  {t3(lang, 'Total Docs', 'Dokumente', 'المستندات')}
                </span>
                <FileText className="size-3.5 text-[#0B7F99]" />
              </div>
              <p className="mt-1 text-lg font-black text-sky-950">{documents.length}</p>
              <p className="text-[10px] text-sky-700 font-medium">Stored files</p>
            </div>
            <div className={`rounded-xl border p-2.5 shadow-xs ${
              attention.length > 0 ? 'bg-rose-50/80 border-rose-200/90' : 'bg-slate-50 border-slate-200/80'
            }`}>
              <div className="flex items-center justify-between">
                <span className={`text-[10px] font-bold uppercase tracking-wider ${
                  attention.length > 0 ? 'text-rose-800' : 'text-slate-600'
                }`}>
                  {t3(lang, 'Attention', 'Aktion', 'إجراء')}
                </span>
                <AlertTriangle className={`size-3.5 ${
                  attention.length > 0 ? 'text-rose-600 animate-pulse' : 'text-slate-400'
                }`} />
              </div>
              <p className={`mt-1 text-lg font-black ${
                attention.length > 0 ? 'text-rose-950' : 'text-slate-700'
              }`}>{attention.length}</p>
              <p className={`text-[10px] font-medium ${
                attention.length > 0 ? 'text-rose-700' : 'text-slate-500'
              }`}>
                {attention.length > 0 ? t3(lang, 'Needs action', 'Handlung erforderlich', 'مطلوب إجراء') : t3(lang, 'All clear', 'Alles erledigt', 'مكتمل')}
              </p>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="space-y-1 shrink-0">
            <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">
              {t3(lang, 'Workflow Navigation', 'Workflow-Navigation', 'تنقل سير العمل')}
            </p>
            {[
              { id: 'months' as const, label: t3(lang, 'Monthly Dashboard', 'Monatsübersicht', 'لوحة التحكم الشهرية'), sub: t3(lang, '12-month overview', '12-Monats-Übersicht', 'نظرة عامة على 12 شهرًا'), icon: Calendar, count: null },
              { id: 'upload' as const, label: t3(lang, 'Upload Documents', 'Dokumente hochladen', 'رفع المستندات'), sub: t3(lang, '4 categories & intake', '4 Kategorien & Eingang', '4 فئات وإدخال'), icon: UploadCloud, count: t3(lang, 'Intake', 'Eingang', 'إدخال') },
              { id: 'csv' as const, label: t3(lang, 'Approved CSVs', 'Freigegebene CSVs', 'ملفات CSV المعتمدة'), sub: t3(lang, 'View available exports', 'Verfügbare Exporte ansehen', 'عرض الملفات المتاحة'), icon: FileSpreadsheet, count: null },
              { id: 'documents' as const, label: t3(lang, 'Document Register', 'Dokumentenregister', 'سجل المستندات'), sub: t3(lang, 'All uploaded files', 'Alle hochgeladenen Dateien', 'جميع الملفات المرفوعة'), icon: FolderOpen, count: `${documents.length}` },
            ].map(({ id, label, sub, icon: Icon, count }) => {
              const isSelected = dashboardTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => goToDashboardTab(id)}
                  className={`group relative flex min-h-[46px] w-full items-center gap-3 rounded-xl px-3 py-1.5 text-start transition-all ${
                    isSelected
                      ? 'bg-sky-50 font-bold text-sky-950 border border-sky-300 shadow-xs ring-1 ring-sky-200/50'
                      : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900 border border-transparent'
                  }`}
                >
                  {isSelected && (
                    <span aria-hidden className="absolute inset-y-2 start-0 w-1 rounded-e-full bg-[#0B7F99]" />
                  )}
                  <div className={`grid size-8 shrink-0 place-items-center rounded-lg ${
                    isSelected ? 'bg-[#0B7F99] text-white shadow-xs' : 'bg-slate-100 text-slate-500 group-hover:bg-slate-200 group-hover:text-slate-700'
                  }`}>
                    <Icon className="size-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-bold leading-tight">{label}</span>
                    <span className="block truncate text-[10px] text-slate-500 leading-snug">{sub}</span>
                  </div>
                  {count && (
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      isSelected ? 'bg-[#0B7F99] text-white' : 'bg-slate-100 text-slate-600'
                    }`}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Active Period Quick Card */}
          <div className="my-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 shrink-0">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{t3(lang, 'Active Period', 'Aktiver Zeitraum', 'الفترة النشطة')}</span>
              <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                activePeriodNeedsAction || activePeriod?.status === 'changes_requested' ? 'bg-rose-100 text-rose-800' : 'bg-sky-100 text-sky-800'
              }`}>
                {activePeriodStatusLabel}
              </span>
            </div>
            <p className="text-xs font-bold text-slate-900">{activePeriodMonthLabel}</p>
            {activePeriodFinancialYear && <p className="text-[10px] text-slate-500">{t3(lang, 'Financial Year', 'Geschäftsjahr', 'السنة المالية')} {activePeriodFinancialYear}</p>}
            <div className="mt-2 pt-2 border-t border-slate-200/60 flex items-center justify-between">
              <span className="text-[10px] text-slate-500">{activePeriodDocuments.length} {t3(lang, activePeriodDocuments.length === 1 ? 'file uploaded' : 'files uploaded', activePeriodDocuments.length === 1 ? 'Datei hochgeladen' : 'Dateien hochgeladen', 'ملفات تم رفعها')}</span>
              <button
                type="button"
                onClick={() => goToDashboardTab(activePeriodNeedsAction ? 'months' : 'upload')}
                className="text-[11px] font-bold text-[#0B7F99] hover:text-[#096B82] flex items-center gap-1"
              >
                <span>{activePeriodNeedsAction ? t3(lang, 'Resolve', 'Lösen', 'حل المشكلة') : t3(lang, 'Upload', 'Hochladen', 'رفع')}</span>
                <ArrowRight className="size-3" />
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-2" />

          {/* Desktop Sidebar Footer */}
          <div className="shrink-0 pt-3 border-t border-slate-200/90 space-y-2.5">
            {/* Client Account Row */}
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5">
              <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#0B7F99] text-white font-bold text-xs">
                {activeClient.name ? activeClient.name.slice(0, 2).toUpperCase() : 'CL'}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-slate-900 leading-tight">{activeClient.name}</p>
                <p className="truncate text-[10px] text-slate-500">{activeClient.email || activeClientEmail}</p>
              </div>
            </div>

            {/* Preferences: Language & Theme Mode */}
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-1.5">
                <Languages className="size-3.5 text-amber-600" />
                <select
                  value={lang}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (next === 'en' || next === 'de' || next === 'ar') handleLanguageChange(next);
                  }}
                  aria-label="Portal Language"
                  className="bg-transparent text-[11px] font-bold text-slate-700 cursor-pointer focus:outline-none"
                >
                  <option value="en">English (EN)</option>
                  <option value="de">Deutsch (DE)</option>
                  <option value="ar">العربية (AR)</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => {
                  const next = darkMode ? 'light' : 'dark';
                  safeStorage.setItem('fintax-client-theme', next);
                  setThemeMode(next);
                }}
                className="grid size-7 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {darkMode ? <Sun className="size-3.5 text-amber-500" /> : <Moon className="size-3.5" />}
              </button>
            </div>

            {/* Log Out Button */}
            <button
              type="button"
              onClick={onSignOut}
              className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white transition-all hover:bg-slate-800 shadow-sm"
            >
              <LogOut className="size-3.5" />
              <span>{t3(lang, 'Log out', 'Abmelden', 'تسجيل الخروج')}</span>
            </button>
          </div>
        </aside>

        {/* MAIN BODY */}
        <div className="flex-1 min-w-0 flex flex-col w-full overflow-x-hidden">
          <header data-scrolled={headerScrolled} className="client-topbar sticky top-0 z-30 bg-[#f7f4ec]/95 px-2 pt-2 sm:px-4">
            <div className="client-topbar-card mx-auto max-w-6xl rounded-2xl border border-[#e8e2d2] bg-white px-3 py-2 shadow-sm sm:px-5 sm:py-3">
              {/* MOBILE HEADER (< sm): Compact, single-row, hamburger left, logo & name center, profile right */}
              <div className="flex sm:hidden items-center justify-between h-11 w-full gap-2">
                <button
                  type="button"
                  aria-label={t3(lang, 'Open page navigation', 'Seitennavigation öffnen', 'فتح تنقل الصفحة')}
                  aria-controls="client-page-navigation"
                  aria-expanded={navigationOpen}
                  onClick={() => setNavigationOpen(true)}
                  className="grid size-9 shrink-0 place-items-center rounded-xl border border-[#e8e2d2] bg-white text-slate-700 hover:text-[#0B7F99] transition active:scale-95 shadow-xs"
                >
                  <Menu className="size-4" />
                </button>

                <div className="flex items-center gap-2 min-w-0 max-w-[calc(100%-88px)] justify-center">
                  <LocalizedFinTaxLogo language={lang} className="h-6 w-auto shrink-0" />
                  <div className="min-w-0 text-left">
                    <p className="truncate text-xs font-bold text-slate-900 leading-tight">
                      {activeClient.name || 'Your company'}
                    </p>
                    <p className="text-[10px] text-slate-400 font-medium leading-none truncate">
                      {t3(lang, 'Client portal', 'Kundenportal', 'بوابة العميل')}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  aria-label={t3(lang, 'Open account and settings', 'Konto und Einstellungen öffnen', 'فتح الحساب والإعدادات')}
                  onClick={() => setNavigationOpen(true)}
                  className="grid size-9 shrink-0 place-items-center rounded-full border border-[#e8e2d2] bg-white text-[#0F1B3D] hover:bg-slate-50 transition active:scale-95 shadow-xs"
                >
                  <UserRound className="size-4" />
                </button>
              </div>

              {/* DESKTOP HEADER (>= sm): Full layout preserved */}
              <div className="hidden sm:flex flex-wrap items-center gap-x-2 gap-y-2 sm:gap-3">
                <button
                  type="button"
                  aria-label={t3(lang, 'Open page navigation', 'Seitennavigation öffnen', 'فتح تنقل الصفحة')}
                  aria-controls="client-page-navigation"
                  aria-expanded={navigationOpen}
                  onClick={() => setNavigationOpen(true)}
                  className="lg:hidden grid size-10 shrink-0 place-items-center rounded-xl border border-[#e8e2d2] bg-white text-slate-600 transition-colors hover:text-[#9a7424]"
                >
                  <Menu className="size-4" />
                </button>
                <LocalizedFinTaxLogo language={lang} className="client-mobile-logo client-localized-logo shrink-0 lg:hidden" />
                <div className="client-topbar-brand min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold leading-tight">{activeClient.name}</p>
                  <p className="client-topbar-subtitle max-w-36 truncate text-xs text-slate-500">{t3(lang, 'Client workspace', 'Kundenbereich', 'مساحة العميل')}</p>
                </div>
                <div className="client-header-controls flex items-center gap-2 sm:ms-auto">
                  <Button size="sm" variant="outline" aria-label="Open Help Guide" title="Help Guide" className="client-header-control size-10 shrink-0 rounded-xl border border-[#e8e2d2] bg-white text-[#0B7F99] font-black p-0 text-sm" onClick={openHelpGuide} icon={<span>?</span>} />
                  <label className="client-header-control flex h-10 shrink-0 items-center gap-1 rounded-xl border border-[#e8e2d2] bg-white px-2 sm:gap-1.5 sm:px-2.5">
                    <Languages className="size-4 text-[#9a7424]" />
                    <span className="sr-only">{t3(lang, 'Language', 'Sprache', 'اللغة')}</span>
                    <select value={lang} onChange={(event) => {
                      const next = event.target.value;
                      if (next === 'en' || next === 'de' || next === 'ar') handleLanguageChange(next);
                    }} aria-label={t3(lang, 'Language', 'Sprache', 'اللغة')} className="h-9 max-w-[5.25rem] bg-transparent text-xs text-ink sm:max-w-[4.75rem] lg:max-w-none">
                      <option value="en">English (EN)</option>
                      <option value="de">Deutsch (DE)</option>
                      <option value="ar">العربية (AR)</option>
                    </select>
                  </label>
                  <Button size="sm" variant="outline" aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'} title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'} className="client-header-control size-10 shrink-0 rounded-xl border border-[#e8e2d2] bg-white p-0" onClick={() => {
                    const next = darkMode ? 'light' : 'dark';
                    safeStorage.setItem('fintax-client-theme', next);
                    setThemeMode(next);
                  }} icon={darkMode ? <Sun className="size-4" /> : <Moon className="size-4" />} />
                  <Button size="sm" aria-label={t3(lang, 'Log out', 'Abmelden', 'تسجيل الخروج')} title={t3(lang, 'Log out', 'Abmelden', 'تسجيل الخروج')} className="client-header-control size-10 shrink-0 rounded-xl border border-[#e8e2d2] bg-white p-0 sm:size-auto sm:px-3" onClick={onSignOut} icon={<LogOut className="size-3.5" />}>
                    <span className="sr-only sm:not-sr-only">{t3(lang, 'Log out', 'Abmelden', 'تسجيل الخروج')}</span>
                  </Button>
                </div>
              </div>
            </div>
          </header>

      {mounted && typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {navigationOpen && (
            <>
              <motion.button
                type="button"
                aria-label="Close page navigation"
                onClick={() => setNavigationOpen(false)}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[100] cursor-default bg-slate-950/40 backdrop-blur-sm"
              />
              <motion.aside
                id="client-page-navigation"
                aria-label="Client page navigation"
                initial={reduce ? false : { x: lang === 'ar' ? '100%' : '-100%' }}
                animate={{ x: '0%' }}
                exit={{ x: lang === 'ar' ? '100%' : '-100%' }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="client-navigation-drawer fixed inset-y-0 left-0 rtl:left-auto rtl:right-0 z-[101] flex h-[100dvh] max-h-[100dvh] w-[min(22rem,90vw)] max-w-sm flex-col overflow-hidden border-r rtl:border-r-0 rtl:border-l border-[#e8e2d2] bg-white px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl"
                style={{ left: lang === 'ar' ? 'auto' : 0, right: lang === 'ar' ? 0 : 'auto' }}
              >
                {/* Mobile Drawer Header */}
                <div className="client-navigation-header flex shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 pb-3.5">
                  <LocalizedFinTaxLogo language={lang} className="w-32 h-auto" />
                  <button
                    type="button"
                    aria-label={t3(lang, 'Close page navigation', 'Seitennavigation schließen', 'إغلاق تنقل الصفحة')}
                    onClick={() => setNavigationOpen(false)}
                    className="grid size-9 shrink-0 place-items-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 border border-slate-200/80"
                  >
                    <X className="size-4" />
                  </button>
                </div>

                {/* Company Profile Card */}
                <div className="mt-3 shrink-0 rounded-2xl border border-slate-200/90 bg-gradient-to-br from-slate-50 via-white to-slate-50/70 p-3 shadow-xs">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#0B7F99] text-white font-black text-xs shadow-xs">
                      {(activeClient.company || activeClient.name || 'M').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-slate-900 leading-tight">
                        {activeClient.company || activeClient.name}
                      </p>
                      <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded-md border border-amber-200/80">
                          Advisor ID: {activeClient.advisorId || '7'}
                        </span>
                        <span className="text-[10px] text-slate-500 font-medium truncate">
                          {activeClient.country || 'Germany'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="client-navigation-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain py-3 space-y-3.5">
                  {/* Quick Metrics */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-sky-50 border border-sky-200 p-2.5 shadow-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-sky-800">
                          {t3(lang, 'Total Docs', 'Dokumente', 'المستندات')}
                        </span>
                        <FileText className="size-3.5 text-[#0B7F99]" />
                      </div>
                      <p className="mt-1 text-lg font-black text-sky-950">{documents.length}</p>
                      <p className="text-[10px] text-sky-700 font-medium">Stored files</p>
                    </div>
                    <div className={`rounded-xl border p-2.5 shadow-xs ${
                      attention.length > 0 ? 'bg-rose-50/80 border-rose-200/90' : 'bg-slate-50 border-slate-200/80'
                    }`}>
                      <div className="flex items-center justify-between">
                        <span className={`text-[10px] font-bold uppercase tracking-wider ${
                          attention.length > 0 ? 'text-rose-800' : 'text-slate-600'
                        }`}>
                          {t3(lang, 'Attention', 'Aktion', 'إجراء')}
                        </span>
                        <AlertTriangle className={`size-3.5 ${
                          attention.length > 0 ? 'text-rose-600 animate-pulse' : 'text-slate-400'
                        }`} />
                      </div>
                      <p className={`mt-1 text-lg font-black ${
                        attention.length > 0 ? 'text-rose-950' : 'text-slate-700'
                      }`}>{attention.length}</p>
                      <p className={`text-[10px] font-medium ${
                        attention.length > 0 ? 'text-rose-700' : 'text-slate-500'
                      }`}>
                        {attention.length > 0 ? 'Needs action' : 'All clear'}
                      </p>
                    </div>
                  </div>

                  {/* Navigation Links */}
                  <nav aria-label={t3(lang, 'Client workspace sections', 'Bereiche des Kundenbereichs', 'أقسام مساحة العميل')} className="space-y-1">
                    <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">
                      {t3(lang, 'Workflow Navigation', 'Workflow-Navigation', 'تنقل سير العمل')}
                    </p>
                    {[
                      { id: 'months' as const, label: t3(lang, 'Monthly Dashboard', 'Monatsübersicht', 'لوحة التحكم الشهرية'), sub: '12-month overview', icon: Calendar, count: null },
                      { id: 'upload' as const, label: t3(lang, 'Upload Documents', 'Dokumente hochladen', 'رفع المستندات'), sub: '4 categories & intake', icon: UploadCloud, count: t3(lang, 'Intake', 'Eingang', 'إدخال') },
                      { id: 'csv' as const, label: t3(lang, 'Approved CSVs', 'Freigegebene CSVs', 'ملفات CSV المعتمدة'), sub: t3(lang, 'View available exports', 'Verfügbare Exporte ansehen', 'عرض الملفات المتاحة'), icon: FileSpreadsheet, count: null },
                      { id: 'documents' as const, label: t3(lang, 'Document Register', 'Dokumentenverlauf', 'سجل المستندات'), sub: 'All uploaded files', icon: FolderOpen, count: `${documents.length}` },
                    ].map(({ id, label, sub, icon: Icon, count }) => {
                      const isSelected = dashboardTab === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => goToDashboardTab(id)}
                          className={`group relative flex min-h-[46px] w-full items-center gap-3 rounded-xl px-3 py-1.5 text-start transition-all ${
                            isSelected
                              ? 'bg-sky-50 font-bold text-sky-950 border border-sky-300 shadow-xs ring-1 ring-sky-200/50'
                              : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900 border border-transparent'
                          }`}
                        >
                          {isSelected && (
                            <span aria-hidden className="absolute inset-y-2 start-0 w-1 rounded-e-full bg-[#0B7F99]" />
                          )}
                          <div className={`grid size-8 shrink-0 place-items-center rounded-lg ${
                            isSelected ? 'bg-[#0B7F99] text-white shadow-xs' : 'bg-slate-100 text-slate-500 group-hover:bg-slate-200 group-hover:text-slate-700'
                          }`}>
                            <Icon className="size-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-bold leading-tight">{label}</span>
                            <span className="block truncate text-[10px] text-slate-500 leading-snug">{sub}</span>
                          </div>
                          {count && (
                            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              isSelected ? 'bg-[#0B7F99] text-white' : 'bg-slate-100 text-slate-600'
                            }`}>
                              {count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </nav>

                  {/* Active Period Quick Card */}
                  <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{t3(lang, 'Active Period', 'Aktiver Zeitraum', 'الفترة النشطة')}</span>
                      <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                        activePeriodNeedsAction || activePeriod?.status === 'changes_requested' ? 'bg-rose-100 text-rose-800' : 'bg-sky-100 text-sky-800'
                      }`}>
                        {activePeriodStatusLabel}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-900">{activePeriodMonthLabel}</p>
                    {activePeriodFinancialYear && <p className="text-[10px] text-slate-500">{t3(lang, 'Financial Year', 'Geschäftsjahr', 'السنة المالية')} {activePeriodFinancialYear}</p>}
                    <div className="mt-2 pt-2 border-t border-slate-200/60 flex items-center justify-between">
                      <span className="text-[10px] text-slate-500">{activePeriodDocuments.length} {t3(lang, activePeriodDocuments.length === 1 ? 'file uploaded' : 'files uploaded', activePeriodDocuments.length === 1 ? 'Datei hochgeladen' : 'Dateien hochgeladen', 'ملفات تم رفعها')}</span>
                      <button
                        type="button"
                        onClick={() => goToDashboardTab(activePeriodNeedsAction ? 'months' : 'upload')}
                        className="text-[11px] font-bold text-[#0B7F99] hover:text-[#096B82] flex items-center gap-1"
                      >
                        <span>{activePeriodNeedsAction ? t3(lang, 'Resolve', 'Lösen', 'حل المشكلة') : t3(lang, 'Upload', 'Hochladen', 'رفع')}</span>
                        <ArrowRight className="size-3" />
                      </button>
                    </div>
                  </div>

                  <div className="client-navigation-settings space-y-2.5 border-t border-slate-200/80 pt-3">
                    <p className="px-1 text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">{t3(lang, 'Preferences', 'Einstellungen', 'التفضيلات')}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block text-xs font-semibold text-slate-600">{t3(lang, 'Language', 'Sprache', 'اللغة')}
                        <select value={lang} onChange={(event) => {
                          const next = event.target.value;
                          if (next === 'en' || next === 'de' || next === 'ar') handleLanguageChange(next);
                        }} aria-label="Portal language" className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-800"><option value="en">English (EN)</option><option value="de">Deutsch (DE)</option><option value="ar">العربية (AR)</option></select>
                      </label>
                      <label className="block text-xs font-semibold text-slate-600">{t3(lang, 'Theme', 'Darstellung', 'المظهر')}
                        <select value={themeMode} onChange={(event) => {
                          const next = event.target.value;
                          if (next === 'light' || next === 'dark' || next === 'system') {
                            safeStorage.setItem('fintax-client-theme', next);
                            setThemeMode(next);
                          }
                        }} aria-label={t3(lang, 'Color theme', 'Farbschema', 'سمة الألوان')} className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-800"><option value="system">{t3(lang, 'System', 'System', 'النظام')}</option><option value="light">{t3(lang, 'Light', 'Hell', 'فاتح')}</option><option value="dark">{t3(lang, 'Dark', 'Dunkel', 'داكن')}</option></select>
                      </label>
                    </div>
                  </div>
                </div>

                <div className="client-navigation-footer shrink-0 border-t border-slate-200/90 pt-3 space-y-2">
                  <div className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5">
                    <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-cyan-700 text-white font-bold text-xs">
                      {activeClient.name ? activeClient.name.slice(0, 2).toUpperCase() : 'CL'}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-slate-900 leading-tight">{activeClient.name}</p>
                      <p className="truncate text-[10px] text-slate-500">{activeClient.email || activeClientEmail}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => {
                      openHelpGuide();
                      setNavigationOpen(false);
                    }} className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"><CircleAlert className="size-3.5" />{t3(lang, 'Help', 'Hilfe', 'مساعدة')}</button>
                    <button type="button" onClick={onSignOut} className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-2.5 text-xs font-bold text-white hover:bg-slate-800 shadow-sm"><LogOut className="size-3.5" />{t3(lang, 'Log out', 'Abmelden', 'خروج')}</button>
                  </div>
                </div>
              </motion.aside>
            </>
          )}
        </AnimatePresence>,
        document.body
      )}

      <main className={`client-main relative z-10 mx-auto max-w-6xl w-full overflow-x-hidden space-y-4 px-3 pb-28 pt-4 sm:space-y-6 sm:px-6 sm:pb-20 sm:pt-6 ${clientPage === 'dashboard' ? 'client-main-dashboard' : ''}`}>
        {clientPage === 'dashboard' && <ClientDashboardPage
          activeTab={dashboardTab}
          onTabChange={setDashboardTab}
          advisorFirm={advisorFirm}
          advisorId={advisorId}
          onUploadForRequest={selectReplacement}
          activeClient={activeClient}
          activeClientEmail={activeClientEmail}
          documents={documents}
          clientPeriods={clientPeriods}
          activePeriod={activePeriod}
          periodReadOnly={periodReadOnly}
          canFinishPeriod={canFinishPeriod}
          finishBlockers={finishBlockers}
          language={lang}
          greeting={greeting}
          quotaWarning={quotaWarning}
          storageError={storageError}
          documentFilter={filter}
          onDocumentFilterChange={setFilter}
          onOpenDocuments={() => goToPageSection('client-documents')}
          onOpenUpload={openUpload}
          onSelectPeriod={setSelectedPeriodId}
          onSetNotApplicable={(periodId, key, reason, clientId, state) => setChecklistItem(periodId, key, state, reason, clientId)}
          onFinishPeriod={() => { setFinishError(''); setFinishConfirmed(false); setFinishDialogOpen(true); }}
          onRespondToRequest={respondToRequest}
          onUploadReplacement={selectReplacement}
        />}

        {mounted && typeof document !== 'undefined' && helpBotLoaded && createPortal(<HelpBot role="client" launcherVisible={false} openSignal={helpBotOpenSignal} />, document.body)}

        {mounted && typeof document !== 'undefined' && cameraOpen && createPortal(
          <div data-theme={darkMode ? 'dark' : 'light'} className="client-camera-backdrop fixed inset-0 z-[95] grid place-items-center bg-[#0B1220]/80 p-4" onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeCamera();
          }}>
            <section data-theme={darkMode ? 'dark' : 'light'} role="dialog" aria-modal="true" aria-labelledby="client-camera-title" className="client-camera-dialog w-full max-w-xl rounded-2xl border border-[#27364F] bg-[#121C30] p-4 text-[#EAF0FA] shadow-2xl sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 id="client-camera-title" className="font-serif text-lg font-semibold">Scan a document</h2>
                <button type="button" aria-label="Close camera" onClick={closeCamera} className="min-h-11 rounded-xl border border-[#27364F] px-3 text-sm text-[#A9B6CC] hover:bg-[#1A2740]">Close</button>
              </div>
              <video ref={cameraPreview} autoPlay muted playsInline aria-label="Live camera preview" className="mt-4 aspect-[4/3] w-full rounded-xl bg-[#0B1220] object-contain" />
              {cameraLoading && <p role="status" className="mt-3 text-sm text-[#A9B6CC]">Waiting for camera permission and preview…</p>}
              {cameraError && <p role="alert" className="mt-3 rounded-xl border border-amber-400/35 bg-amber-400/10 p-3 text-sm text-[#EAF0FA]">{cameraError}</p>}
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <Button variant="outline" className="min-h-11 rounded-xl border-[#27364F] text-[#EAF0FA] hover:bg-[#1A2740]" onClick={useDeviceCamera}>Use device camera / choose image</Button>
                <Button variant="primary" className="min-h-11 rounded-xl bg-[#14A3C2] text-[#04222B] hover:bg-[#2BB8D6]" onClick={() => void captureCameraPhoto()} disabled={cameraLoading || Boolean(cameraError)}>Take photo</Button>
              </div>
            </section>
          </div>,
          document.body,
        )}

        {passwordDialog && <div className="fixed inset-0 z-[90] grid place-items-center bg-ink/45 p-4">
          <form role="dialog" aria-modal="true" aria-labelledby="pdf-password-heading" className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl sm:p-6"
            onSubmit={(event) => {
              event.preventDefault();
              const { resolve } = passwordDialog;
              setPasswordDialog(null);
              resolve(passwordDraft);
              setPasswordDraft('');
            }}>
            <h2 id="pdf-password-heading" className="text-lg font-semibold text-ink">Unlock this PDF</h2>
            <p className="mt-1 text-sm text-muted">{passwordDialog.fileName} is password-protected. The password is used only for this local processing attempt and is not saved.</p>
            <label htmlFor="pdf-password-input" className="mt-4 block text-xs font-medium text-ink">PDF password</label>
            <input id="pdf-password-input" type="password" autoComplete="off" autoFocus value={passwordDraft}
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

        {finishDialogOpen && activePeriod && <div className="fixed inset-0 z-[80] grid place-items-center bg-ink/45 p-4" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setFinishDialogOpen(false);
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="finish-month-heading" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-6">
            <h2 id="finish-month-heading" className="text-lg font-semibold text-ink">Submit this month to FinTax?</h2>
            <p className="mt-1 text-sm text-muted">You will not be able to edit uploads after submission unless staff request changes.</p>
            <div className="mt-4 rounded-xl bg-bg/70 p-3 text-xs">
              <p className="font-semibold text-ink">Documents by folder</p>
              {Object.entries(activePeriodDocuments.reduce<Record<string, number>>((summary, document) => {
                const folder = document.folder ?? '01_FiBu';
                summary[folder] = (summary[folder] ?? 0) + 1;
                return summary;
              }, {})).map(([folder, count]) => <p key={folder} className="mt-1 text-muted">{folder}: {count}</p>)}
              {activePeriodDocuments.length === 0 && <p className="mt-1 text-muted">No documents currently attached.</p>}
              <p className="mt-3 font-semibold text-ink">Not applicable reasons</p>
              {activePeriod.checklist.filter((item) => item.state === 'not_applicable').map((item) => <p key={item.key} className="mt-1 text-muted">{item.label}: {item.naReason}</p>)}
              {activePeriodDocuments.some((document) => document.validationWarnings?.length) && <p className="mt-3 text-warn">Some documents have warnings and may need staff review.</p>}
            </div>
            {finishError && <p role="alert" className="mt-3 text-xs text-bad">{finishError}</p>}
            <label className="mt-4 flex items-start gap-2 text-xs text-ink">
              <input type="checkbox" checked={finishConfirmed} onChange={(event) => setFinishConfirmed(event.target.checked)} className="mt-0.5 size-4 accent-violet" />
              <span>I confirm all documents for {new Date(activePeriod.year, activePeriod.month - 1, 1).toLocaleDateString('en', { month: 'long', year: 'numeric' })} are uploaded.</span>
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="outline" className="min-h-11 rounded-full" onClick={() => setFinishDialogOpen(false)}>Cancel</Button>
              <Button variant="primary" className="min-h-11 rounded-full" disabled={!finishConfirmed} onClick={() => {
                const result = submitPeriod(activePeriod.id, activeClientEmail, activeClientEmail);
                if (!result.ok) {
                  setFinishError(result.blockers.join(' '));
                  return;
                }
                setFinishDialogOpen(false);
                setNotice('Month submitted to the FinTax review queue.');
              }}>Confirm submission</Button>
            </div>
          </section>
        </div>}

        <input ref={fileInput} id="client-document-upload" type="file" multiple className="sr-only" aria-label="Choose files to upload" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.tif,.tiff,.bmp,.xlsx,.csv,.txt,.docx,application/pdf,image/*,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={handleFiles} />
        <input ref={cameraInput} id="client-camera-upload" type="file" className="sr-only" aria-label="Scan a document with your camera" accept="image/*" capture="environment" onChange={handleFiles} />

        {clientPage === 'documents' && <ClientDocumentHistoryPage
          documents={documents}
          visibleDocuments={visibleDocs}
          documentFolders={documentFolders}
          filter={filter}
          documentSearch={documentSearch}
          folderFilter={folderFilter}
          expandedId={expandedId}
          lang={lang}
          reduceMotion={reduce}
          onFilterChange={setFilter}
          onDocumentSearchChange={setDocumentSearch}
          onFolderFilterChange={setFolderFilter}
          onExpandedIdChange={setExpandedId}
          onUploadReplacement={selectReplacement}
          onRefresh={refreshDocuments}
        />}
                <footer className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px] text-muted"><span><LockKeyhole className="me-1 inline size-3" />Demo files are not saved to a server</span><span>Use fictional sample documents only.</span></footer>
      </main>
        </div>
      </div>

      {/* Mobile Floating Action Button & Bottom Dock (Matching design reference) */}
      {!cameraOpen && (
        <>
          {/* Floating Help Guide Button */}
          <button
            type="button"
            onClick={openHelpGuide}
            aria-label="Help Guide"
            title="Help Guide"
            className="fixed bottom-[calc(env(safe-area-inset-bottom)+78px)] right-4 z-50 flex size-12 items-center justify-center rounded-full bg-[#0B7F99] text-white shadow-xl hover:bg-[#096A80] transition-all active:scale-95 md:hidden font-black text-xl leading-none cursor-pointer touch-manipulation select-none"
          >
            ?
          </button>

          {/* Mobile Bottom Dock */}
          <nav
            aria-label="Client mobile bottom navigation"
            style={{ pointerEvents: 'auto' }}
            className="client-bottom-nav fixed bottom-0 inset-x-0 z-50 bg-white/98 backdrop-blur-md border-t border-slate-100 rounded-t-[28px] shadow-[0_-8px_30px_rgba(0,0,0,0.08)] px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden pointer-events-auto"
          >
            <ul className="workspace-bottom-dock mx-auto flex max-w-md items-center justify-between" style={{ pointerEvents: 'auto' }}>
              {/* 1. Monthly Dashboard (Overview) */}
              <li className="flex-1 flex justify-center" style={{ pointerEvents: 'auto' }}>
                <button
                  type="button"
                  onClick={() => goToDashboardTab('months')}
                  style={{ pointerEvents: 'auto' }}
                  className="flex w-full flex-col items-center justify-center py-0.5 transition-all cursor-pointer touch-manipulation active:scale-95 select-none"
                >
                  <div className={`flex size-11 items-center justify-center rounded-2xl transition-all ${
                    dashboardTab === 'months'
                      ? 'bg-[#FFF9F0] text-[#0B7F99] shadow-xs'
                      : 'bg-transparent text-slate-500 hover:text-slate-800'
                  }`}>
                    <BarChart3 className="size-5.5 stroke-[2.2]" />
                  </div>
                  <span className={`text-[11px] mt-0.5 font-bold tracking-tight ${
                    dashboardTab === 'months' ? 'text-[#0B7F99]' : 'text-slate-500'
                  }`}>
                    {t3(lang, 'Overview', 'Übersicht', 'نظرة عامة')}
                  </span>
                </button>
              </li>

              {/* 2. Approved CSVs (CSVs) */}
              <li className="flex-1 flex justify-center" style={{ pointerEvents: 'auto' }}>
                <button
                  type="button"
                  onClick={() => goToDashboardTab('csv')}
                  style={{ pointerEvents: 'auto' }}
                  className="relative flex w-full flex-col items-center justify-center py-0.5 transition-all cursor-pointer touch-manipulation active:scale-95 select-none"
                >
                  <div className={`relative flex size-11 items-center justify-center rounded-2xl transition-all ${
                    dashboardTab === 'csv'
                      ? 'bg-[#FFF9F0] text-[#0B7F99] shadow-xs'
                      : 'bg-transparent text-slate-500 hover:text-slate-800'
                  }`}>
                    <FileSpreadsheet className="size-5.5 stroke-[1.8]" />
                    <span className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-[#E53E3E] text-white text-[10px] font-black shadow-xs ring-2 ring-white">
                      3
                    </span>
                  </div>
                  <span className={`text-[11px] mt-0.5 font-bold tracking-tight ${
                    dashboardTab === 'csv' ? 'text-[#0B7F99]' : 'text-slate-500'
                  }`}>
                    {t3(lang, 'CSVs', 'CSVs', 'ملفات CSV')}
                  </span>
                </button>
              </li>

              {/* 3. Upload Documents (Elevated Center Button) */}
              <li className="flex-1 flex justify-center" style={{ pointerEvents: 'auto' }}>
                <button
                  type="button"
                  onClick={() => goToDashboardTab('upload')}
                  style={{ pointerEvents: 'auto' }}
                  className="flex flex-col items-center -mt-6 group cursor-pointer touch-manipulation active:scale-95 select-none"
                >
                  <div className={`flex size-12 items-center justify-center rounded-2xl text-white shadow-lg ring-4 ring-white transition-all group-active:scale-95 ${
                    dashboardTab === 'upload' ? 'bg-[#086F85] shadow-xl ring-sky-200' : 'bg-[#0B7F99] group-hover:bg-[#096A80]'
                  }`}>
                    <Upload className="size-5.5 text-white stroke-[2.5]" />
                  </div>
                  <span className={`text-[11px] mt-1 font-bold tracking-tight ${
                    dashboardTab === 'upload' ? 'text-[#0B7F99]' : 'text-slate-500'
                  }`}>
                    {t3(lang, 'Upload', 'Hochladen', 'رفع')}
                  </span>
                </button>
              </li>

              {/* 4. Document Register (Documents) */}
              <li className="flex-1 flex justify-center" style={{ pointerEvents: 'auto' }}>
                <button
                  type="button"
                  onClick={() => goToDashboardTab('documents')}
                  style={{ pointerEvents: 'auto' }}
                  className="relative flex w-full flex-col items-center justify-center py-0.5 transition-all cursor-pointer touch-manipulation active:scale-95 select-none"
                >
                  <div className={`relative flex size-11 items-center justify-center rounded-2xl transition-all ${
                    dashboardTab === 'documents'
                      ? 'bg-[#FFF9F0] text-[#0B7F99] shadow-xs'
                      : 'bg-transparent text-slate-500 hover:text-slate-800'
                  }`}>
                    <Folder className="size-5.5 stroke-[1.8]" />
                    <span className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-[#E53E3E] text-white text-[10px] font-black shadow-xs ring-2 ring-white">
                      {attention.length || 1}
                    </span>
                  </div>
                  <span className={`text-[11px] mt-0.5 font-bold tracking-tight ${
                    dashboardTab === 'documents' ? 'text-[#0B7F99]' : 'text-slate-500'
                  }`}>
                    {t3(lang, 'Documents', 'Dokumente', 'المستندات')}
                  </span>
                </button>
              </li>
            </ul>
          </nav>
        </>
      )}
    </div>
  );
}