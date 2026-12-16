'use client';

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { createPortal } from 'react-dom';
import {
  AlertTriangle, ArrowLeft, ArrowRight, BarChart3, Building2, Calendar, CalendarClock, CheckCircle2, ChevronDown, CircleAlert, FileSearch, FileText,
  FileUp, Folder, FolderOpen, Home, Languages, ListChecks, LockKeyhole, LogOut, Menu, MessageSquareText, MoreHorizontal, Paperclip, Receipt,
  ShieldCheck, Moon, Sun, Upload, UploadCloud, UserRound, Wallet, X, Settings,
} from 'lucide-react';
import { usePortalSync } from './api/portalSync';
import { useClientAreaRecords } from './api/clientAreaQueries';
import { Badge, Button } from '@/components/ui/primitives';
import { useLocation, useNavigate } from '@/lib/navigation';
import {
  categoryFromDocumentText, categoryForFilename, detectDocumentLanguage, emptyDemoFields, extractDocumentFields,
  extractDocumentDetails, validateDemoFile,
  DEMO_CATEGORIES, type DemoCategory, type DemoDocument,
} from '../shared/demoWorkflow';
import { useDemoDocumentsStore } from '@/stores/demoDocumentsStore';
import { readDemoSession } from '../shared/demoAuth';
import { checklistBlockers, folderPathForCategory, isChecklistComplete } from '../shared/storage/periods';
import type { MonthlyPeriod } from '../shared/storage/models';
import { getAccountingDriveFiles } from '@/services/driveFiles';
import type { AssistantLanguage } from './domain/clientAssistant';
import LocalizedFinTaxLogo from '../shared/LocalizedFinTaxLogo';
import { AREA_CHECKBOXES, uploadTypeForCategory } from './clientUploadTypes';
import { createClientUploadQueue, type QueuedClientUpload } from './clientUploadQueue';
import ClientDashboardPage, { type ClientDashboardTab } from './pages/ClientDashboardPage';
import type { ClientDocumentFilter } from './pages/ClientDocumentHistoryPage';
import { areaOf } from './clientUi';
import { t3 } from './clientPageUtils';
import { usePortalLanguage, localizeMonthName } from '../shared/portalLanguage';
import { clientProfileFromSession } from './domain/clientProfile';
import safeStorage from '@/lib/safeStorage';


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
  advisorFirm = '',
  advisorId = '7',
  clientFolder,
  onSignOut,
}: {
  clientEmail: string;
  advisorFirm?: string;
  advisorId?: string;
  clientFolder?: string;
  onSignOut: () => void;
}) {
  const reduce = useReducedMotion();
  const location = useLocation();
  const navigate = useNavigate();
  const addDocument = useDemoDocumentsStore((state) => state.addDocument);
  const updateDocument = useDemoDocumentsStore((state) => state.updateDocument);
  const storageHydrated = useDemoDocumentsStore((state) => state.storageHydrated);
  const setChecklistItem = useDemoDocumentsStore((state) => state.setChecklistItem);
  const submitPeriod = useDemoDocumentsStore((state) => state.submitPeriod);
  const storageError = useDemoDocumentsStore((state) => state.storageError);
  const quotaWarning = useDemoDocumentsStore((state) => state.quotaWarning);
  const respondToRequest = useDemoDocumentsStore((state) => state.respondToRequest);
  const activeClientEmail = clientEmail;
  const session = readDemoSession();
  const activeClient = clientProfileFromSession(session, activeClientEmail, clientFolder);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string | null>(null);
  const resolvedClientFolder = clientFolder?.trim() || (
    session?.email?.trim().toLowerCase() === activeClientEmail.trim().toLowerCase()
      ? session.clientFolder?.trim()
      : ''
  ) || '';
  const documents: DemoDocument[] = [];

  const [liveVaultCount, setLiveVaultCount] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const folderToUse = resolvedClientFolder;
    const updateCount = () => {
      if (folderToUse) {
        getAccountingDriveFiles(folderToUse, 'all', { allowLocalFallback: false })
          .then((files) => {
            if (active && files) {
              const cleanFiles = files.filter((f) => !f.is_csv);
              const uniqueNames = new Set(cleanFiles.map((f) => (f.filename || '').trim().toLowerCase()));
              setLiveVaultCount(uniqueNames.size);
            }
          })
          .catch(() => {
            if (active) setLiveVaultCount(null);
          });
      } else {
        setLiveVaultCount(null);
      }
    };

    updateCount();

    const handleFilesChanged = (e: Event) => {
      const customEvt = e as CustomEvent;
      if (!customEvt.detail?.clientFolder || customEvt.detail.clientFolder === folderToUse) {
        updateCount();
      }
    };
    window.addEventListener('fintax-drive-files-changed', handleFilesChanged);

    return () => {
      active = false;
      window.removeEventListener('fintax-drive-files-changed', handleFilesChanged);
    };
  }, [resolvedClientFolder, activeClientEmail]);
  const clientPeriods: MonthlyPeriod[] = [];
  const activePeriod = clientPeriods.find((period) => period.id === selectedPeriodId);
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
  const activePeriodFinancialYear = activePeriodDate
    ? String(activePeriodDate.getFullYear())
    : null;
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
  const mobileNavTriggerRef = useRef<HTMLButtonElement>(null);
  const navigationWasOpenRef = useRef(false);
  const [homeNavigationSignal, setHomeNavigationSignal] = useState(0);
  const [headerScrolled, setHeaderScrolled] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [helpBotOpenSignal, setHelpBotOpenSignal] = useState(0);
  const [uploadArea, setUploadArea] = useState<'formation' | 'payroll' | 'accounting' | 'correspondence'>('accounting');
  const [uploadNote, setUploadNote] = useState('');
  const [selectedUploadTypeIds, setSelectedUploadTypeIds] = useState(['a-purchase']);
  const [queuedUploads, setQueuedUploads] = useState<QueuedClientUpload[]>([]);
  const [dashboardTab, setDashboardTab] = useState<ClientDashboardTab>(() => {
    if (typeof window !== 'undefined') {
      const saved = safeStorage.getItem('fintax-client-tab');
      if (saved === 'months' || saved === 'tasks' || saved === 'settings') return saved;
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
  const [filter, setFilter] = useState<ClientDocumentFilter>('all');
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
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', darkMode ? 'dark' : 'light');
    }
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

  const openHelpGuide = () => {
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
    if (!navigationOpen) {
      if (navigationWasOpenRef.current) mobileNavTriggerRef.current?.focus();
      navigationWasOpenRef.current = false;
      return;
    }

    navigationWasOpenRef.current = true;
    const drawer = document.getElementById('client-page-navigation');
    const getFocusableElements = () => drawer?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), select:not(:disabled), input:not(:disabled), a[href]',
    );
    getFocusableElements()?.[0]?.focus();

    const handleNavigationKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setNavigationOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;

      const focusableElements = getFocusableElements();
      if (!focusableElements?.length) return;
      const first = focusableElements[0];
      const last = focusableElements[focusableElements.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleNavigationKeydown);
    return () => document.removeEventListener('keydown', handleNavigationKeydown);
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
  const hour = new Date().getHours();
  const greeting = t3(lang, hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening', hour < 12 ? 'Guten Morgen' : hour < 18 ? 'Guten Tag' : 'Guten Abend', hour < 12 ? 'صباح الخير' : 'مساء الخير');
  const normalizedClientKey = (resolvedClientFolder || activeClient.id || activeClientEmail).trim();
  const portalSnapshot = usePortalSync(normalizedClientKey, {
    companyName: activeClient.company || activeClient.name || '',
    contactName: activeClient.name || '',
    kd: 0,
  });
  const correspondenceRecordsQuery = useClientAreaRecords('post', Boolean(normalizedClientKey), normalizedClientKey);
  const bookkeepingRecordsQuery = useClientAreaRecords('fibu', Boolean(normalizedClientKey), normalizedClientKey);
  const correspondenceRecords = correspondenceRecordsQuery.data || [];
  const bookkeepingRecords = bookkeepingRecordsQuery.data || [];
  const openAdminMessageCount = correspondenceRecords.filter((record) => (
    record.status === 'needs_information'
  )).length;
  const openReceiptRequestCount = bookkeepingRecords.filter((record) => {
    if (record.record_type !== 'action_request' || record.status !== 'needs_information') return false;
    const items = record.data.items;
    return Array.isArray(items) && items.some((item) => (
      Boolean(item)
      && typeof item === 'object'
      && !Array.isArray(item)
      && item.resolved !== true
    ));
  }).length;
  const openMessagesCount =
    portalSnapshot.items.filter((it) => it.status === 'Rückfrage').length +
    portalSnapshot.queries.filter((q) => !q.answered).length +
    openAdminMessageCount +
    openReceiptRequestCount;
  const [tabHistory, setTabHistory] = useState<ClientDashboardTab[]>([]);
  const goToDashboardTab = (tab: ClientDashboardTab | 'documents' | 'upload') => {
    const nextTab = tab === 'documents' || tab === 'upload' ? 'months' : tab;
    if (nextTab !== dashboardTab) {
      setTabHistory((prev) => [...prev.slice(-19), dashboardTab]);
    }
    setDashboardTab(nextTab);
    if (nextTab === 'months') setHomeNavigationSignal((signal) => signal + 1);
    setNavigationOpen(false);
    if (typeof window !== 'undefined') {
      safeStorage.setItem('fintax-client-tab', nextTab);
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    }
    if (pageScrollRef.current) {
      pageScrollRef.current.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    }
  };
  const handleGoBack = () => {
    if (tabHistory.length > 0) {
      const prev = tabHistory[tabHistory.length - 1];
      setTabHistory((hist) => hist.slice(0, -1));
      setDashboardTab(prev);
      if (prev === 'months') setHomeNavigationSignal((signal) => signal + 1);
      return;
    }
    if (dashboardTab !== 'months') {
      setDashboardTab('months');
      setHomeNavigationSignal((signal) => signal + 1);
    }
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
      const issue = validateDemoFile(file);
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
        validationWarnings: [], reviewHistory: [{ at: new Date().toISOString(), action: 'Received', details: 'Uploaded from the client workspace.' }],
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
  const rise = (i = 0) => reduce ? {} : { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, delay: 0.06 * i, ease: [0.22, 1, 0.36, 1] as const } };
  const statCards = [
    {
      key: 'all',
      label: t3(lang, 'Documents', 'Dokumente', 'المستندات'),
      compactLabel: t3(lang, 'Files', 'Belege', 'ملفات'),
      hint: t3(lang, 'Files uploaded to this workspace', 'In diesem Workspace hochgeladene Dokumente', 'المستندات المرفوعة إلى مساحة العمل'),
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
      hint: t3(lang, 'Documents reviewed and approved by your accounting team', 'Von Ihrem Buchhaltungsteam geprüfte und freigegebene Dokumente', 'المستندات التي راجعها واعتمدها فريق المحاسبة'),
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
      className="client-portal relative h-[100dvh] overflow-x-hidden overflow-y-auto bg-[var(--portal-page,#F5F7F6)] text-[var(--portal-ink,#10231C)]"
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
    >
      <div className="client-portal-shell mx-auto flex min-h-screen w-full max-w-[1540px]">
        {/* DESKTOP PERMANENT SIDEBAR (248px white sidebar matching Ink & Emerald spec) */}
        <aside
          id="client-desktop-sidebar"
          aria-label="Client Desktop Navigation"
          className="hidden min-[1025px]:flex w-[248px] shrink-0 flex-col border-e border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)] sticky top-0 h-[100dvh] overflow-y-auto px-[14px] py-5 z-20"
        >
          {/* Logo Brand Header */}
          <div className="flex shrink-0 items-center justify-between px-2 pb-3.5">
            <LocalizedFinTaxLogo language={lang} className="w-32 h-auto shrink-0" />
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--portal-tint,#E4F4EE)] px-2 py-0.5 text-[10px] font-bold text-[var(--portal-primary,#0E7A5A)]">
              <span className="size-1.5 rounded-full bg-[var(--portal-primary,#0E7A5A)]" />
              Live
            </span>
          </div>

          {/* Client Company Pill */}
          <button
            type="button"
            onClick={() => goToDashboardTab('settings')}
            title={t3(lang, 'View Account & Settings', 'Konto & Einstellungen anzeigen', 'عرض الحساب والإعدادات')}
            className="mb-2.5 w-full text-start rounded-[12px] bg-[var(--portal-page,#F5F7F6)] px-3 py-2.5 transition hover:bg-[var(--portal-tint,#E4F4EE)]/60 cursor-pointer"
          >
            <p className="truncate text-[14px] font-bold text-[var(--portal-ink,#10231C)] leading-snug">
              {portalSnapshot.capabilities.companyName || activeClient.company || activeClient.name || t3(lang, 'Client workspace', 'Kundenbereich', 'مساحة العميل')}
            </p>
            {portalSnapshot.capabilities.kd > 0 && (
              <p className="truncate text-[13px] text-[var(--portal-muted,#5A6B65)] mt-0.5">
                {t3(lang, 'Client no.', 'Mandanten-Nr.', 'رقم العميل')} {portalSnapshot.capabilities.kd}
              </p>
            )}
          </button>

          {/* Primary Navigation Links */}
          <nav aria-label={t3(lang, 'Main navigation', 'Hauptnavigation', 'القائمة الرئيسية')} className="mt-1 space-y-1 shrink-0">
            {[
              {
                id: 'months' as const,
                label: t3(lang, 'Home', 'Startseite', 'الرئيسية'),
                icon: Home,
                badgeCount: 0,
              },
              {
                id: 'areas' as const,
                label: t3(lang, 'All 7 areas', 'Alle 7 Bereiche', 'جميع الأقسام'),
                icon: FolderOpen,
                badgeCount: 0,
              },
              {
                id: 'tasks' as const,
                label: t3(lang, 'Messages', 'Nachrichten', 'الرسائل'),
                icon: MessageSquareText,
                badgeCount: openMessagesCount,
              },
              {
                id: 'settings' as const,
                label: t3(lang, 'Account', 'Konto', 'الحساب'),
                icon: Settings,
                badgeCount: 0,
              },
            ].map(({ id, label, icon: Icon, badgeCount }) => {
              const isSelected = dashboardTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => goToDashboardTab(id)}
                  className={`group relative flex min-h-[44px] w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-start text-[15px] transition-all duration-150 ${
                    isSelected
                      ? 'bg-[var(--portal-tint,#E4F4EE)] font-semibold text-[var(--portal-primary,#0E7A5A)]'
                      : 'text-[var(--portal-muted,#5A6B65)] font-medium hover:bg-[var(--portal-page,#F5F7F6)] hover:text-[var(--portal-ink,#10231C)] hover:translate-x-[3px] rtl:hover:-translate-x-[3px]'
                  }`}
                >
                  {isSelected && <span aria-hidden className="cp-nav-active-bar" />}
                  <Icon className="size-5 shrink-0" strokeWidth={1.8} />
                  <span className="truncate flex-1">{label}</span>
                  {badgeCount > 0 && (
                    <span className="ms-auto inline-flex min-w-[22px] h-[22px] px-1.5 items-center justify-center rounded-full bg-[#B42318] text-white text-[12px] font-bold">
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex-1 min-h-3" />

          {/* Desktop Sidebar Footer: Advisor Contact Card + Compact Controls */}
          <div className="shrink-0 space-y-2.5 pt-3">
            <div className="rounded-[14px] bg-[var(--portal-tint,#E4F4EE)] p-3.5 text-[13.5px] text-[var(--portal-deep,#0A3D2E)] dark:text-[#E9F0EC]">
              <strong className="block font-bold">{t3(lang, 'Your contact', 'Ihr Ansprechpartner', 'مستشارك')}</strong>
              <span className="block mt-0.5">{portalSnapshot.capabilities.advisorName}</span>
              <span className="block text-[12.5px] opacity-85">{portalSnapshot.capabilities.advisorHours}</span>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-[10px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-page,#F5F7F6)] px-2.5 py-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <Languages className="size-3.5 text-[var(--portal-primary,#0E7A5A)] shrink-0" />
                <select
                  value={lang}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (next === 'en' || next === 'de' || next === 'ar') handleLanguageChange(next);
                  }}
                  aria-label="Portal Language"
                  className="bg-transparent text-xs font-semibold text-[var(--portal-ink,#10231C)] cursor-pointer focus:outline-none"
                >
                  <option value="en">EN</option>
                  <option value="de">DE</option>
                  <option value="ar">AR</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => {
                  const next = darkMode ? 'light' : 'dark';
                  safeStorage.setItem('fintax-client-theme', next);
                  setThemeMode(next);
                }}
                className="flex min-h-[34px] items-center gap-1 rounded-[8px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)] px-2 py-1 text-xs font-semibold text-[var(--portal-ink,#10231C)] hover:bg-[var(--portal-tint,#E4F4EE)] transition"
                title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {darkMode ? <Sun className="size-3.5 text-amber-400" /> : <Moon className="size-3.5 text-[var(--portal-muted,#5A6B65)]" />}
                <span>{darkMode ? 'Dark' : 'Light'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={openHelpGuide}
                data-help-trigger
                className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-[10px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)] text-xs font-semibold text-[var(--portal-ink,#10231C)] hover:bg-[var(--portal-page,#F5F7F6)] transition"
              >
                <CircleAlert className="size-3.5 text-[var(--portal-primary,#0E7A5A)]" />
                <span>{t3(lang, 'Help', 'Hilfe', 'مساعدة')}</span>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-[10px] bg-[#10231C] dark:bg-[#1F3029] text-xs font-semibold text-white hover:opacity-90 transition"
              >
                <LogOut className="size-3.5" />
                <span>{t3(lang, 'Log out', 'Abmelden', 'خروج')}</span>
              </button>
            </div>
          </div>
        </aside>

        {/* MAIN BODY */}
        <div className="flex-1 min-w-0 flex flex-col w-full overflow-x-hidden">
          {/* Compact primary navigation; preferences live in the account drawer. */}
          <header data-scrolled={headerScrolled} className="client-mobile-topbar min-[1025px]:hidden sticky top-0 z-30 mx-2 mt-2 flex min-h-[calc(3.5rem+env(safe-area-inset-top))] items-center justify-between gap-3 rounded-[18px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)] px-3 pt-[env(safe-area-inset-top)] shadow-sm min-[640px]:mx-0 min-[640px]:mt-0 min-[640px]:rounded-none min-[640px]:border-x-0 min-[640px]:border-t-0 min-[640px]:shadow-none min-[640px]:px-4">
            <div className="flex min-w-0 items-center gap-2.5 min-[640px]:hidden">
              {(tabHistory.length > 0 || dashboardTab !== 'months') && (
                <button
                  type="button"
                  onClick={handleGoBack}
                  aria-label={t3(lang, 'Go back', 'Zurück', 'رجوع')}
                  className="grid size-9 shrink-0 place-items-center rounded-[10px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-page,#F5F7F6)] text-[var(--portal-ink,#10231C)] hover:bg-[var(--portal-tint,#E4F4EE)] transition"
                >
                  <ArrowLeft className="size-4" />
                </button>
              )}
              <LocalizedFinTaxLogo language={lang} markOnly />
              <span aria-hidden="true" className="h-8 w-px shrink-0 bg-[var(--portal-line,#E3E9E6)]" />
              <div className="min-w-0">
                <span className="block truncate text-[14px] font-bold leading-tight text-[var(--portal-ink,#10231C)]">
                  {activeClient.company || activeClient.name}
                </span>
                <span className="flex items-center gap-1 text-[11px] font-medium leading-tight text-[var(--portal-muted,#5A6B65)]">
                  <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-[var(--portal-primary,#0E7A5A)]" />
                  {t3(lang, 'Client portal', 'Mandantenportal', 'بوابة العميل')}
                </span>
              </div>
            </div>
            <div className="hidden min-w-0 items-center gap-2.5 min-[640px]:flex">
              {(tabHistory.length > 0 || dashboardTab !== 'months') && (
                <button
                  type="button"
                  onClick={handleGoBack}
                  aria-label={t3(lang, 'Go back', 'Zurück', 'رجوع')}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-page,#F5F7F6)] px-2.5 text-xs font-semibold text-[var(--portal-ink,#10231C)] hover:bg-[var(--portal-tint,#E4F4EE)] transition"
                >
                  <ArrowLeft className="size-3.5" />
                  <span>{t3(lang, 'Back', 'Zurück', 'رجوع')}</span>
                </button>
              )}
              <LocalizedFinTaxLogo language={lang} className="w-32 h-auto shrink-0" />
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--portal-tint,#E4F4EE)] px-2 py-1 text-[11px] font-bold text-[var(--portal-primary,#0E7A5A)]">
                <span className="size-1.5 rounded-full bg-[var(--portal-primary,#0E7A5A)]" />
                Live
              </span>
            </div>
            <button
              ref={mobileNavTriggerRef}
              type="button"
              data-help-trigger
              aria-label={t3(lang, 'Open menu and account settings', 'Menü und Kontoeinstellungen öffnen', 'فتح القائمة وإعدادات الحساب')}
              aria-controls="client-page-navigation"
              aria-expanded={navigationOpen}
              onClick={() => setNavigationOpen(true)}
              className="grid size-11 shrink-0 place-items-center rounded-[12px] text-[var(--portal-ink,#10231C)] transition-colors hover:bg-[var(--portal-page,#F5F7F6)] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--portal-primary,#0E7A5A)]"
            >
              <Menu className="size-[22px]" strokeWidth={1.8} />
            </button>
          </header>

          <div className="hidden">{/* Placeholder preserved */}</div>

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
                data-theme={darkMode ? 'dark' : 'light'}
                role="dialog"
                aria-modal="true"
                aria-label="Client page navigation"
                initial={reduce ? false : { x: lang === 'ar' ? '100%' : '-100%' }}
                animate={{ x: '0%' }}
                exit={{ x: lang === 'ar' ? '100%' : '-100%' }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="client-navigation-drawer fixed inset-y-0 left-0 rtl:left-auto rtl:right-0 z-[101] flex h-[100dvh] max-h-[100dvh] w-[min(22rem,90vw)] max-w-sm flex-col overflow-hidden border-r rtl:border-r-0 rtl:border-l border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)] px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[var(--portal-ink,#10231C)] shadow-2xl"
                style={{ left: lang === 'ar' ? 'auto' : 0, right: lang === 'ar' ? 0 : 'auto' }}
              >
                {/* Mobile Drawer Header */}
                <div className="client-navigation-header flex shrink-0 items-center justify-between gap-3 border-b border-[var(--portal-line,#E3E9E6)] pb-3.5">
                  <LocalizedFinTaxLogo language={lang} className="w-32 h-auto" />
                  <button
                    type="button"
                    aria-label={t3(lang, 'Close page navigation', 'Seitennavigation schließen', 'إغلاق تنقل الصفحة')}
                    onClick={() => setNavigationOpen(false)}
                    className="grid size-11 shrink-0 place-items-center rounded-xl border border-[var(--portal-line,#E3E9E6)] text-[var(--portal-muted,#5A6B65)] transition-colors hover:bg-[var(--portal-page,#F5F7F6)] hover:text-[var(--portal-ink,#10231C)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--portal-primary,#0E7A5A)]"
                  >
                    <X className="size-4" />
                  </button>
                </div>

                {/* Company Profile Card (Single & Consolidated) */}
                <button
                  type="button"
                  onClick={() => goToDashboardTab('settings')}
                  title={t3(lang, 'View Account & Settings', 'Konto & Einstellungen anzeigen', 'عرض الحساب والإعدادات')}
                  className="mt-3 shrink-0 w-full text-start rounded-2xl border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-page,#F5F7F6)] p-3 shadow-2xs transition hover:border-[var(--portal-primary,#0E7A5A)] hover:bg-[var(--portal-tint,#E4F4EE)]/50 group cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--portal-primary,#0E7A5A)]"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--portal-primary,#0E7A5A)] text-white font-black text-xs shadow-xs transition-colors">
                      {(activeClient.company || activeClient.name || 'M').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[var(--portal-ink,#10231C)] leading-tight">
                        {activeClient.company || activeClient.name || t3(lang, 'Client workspace', 'Kundenbereich', 'مساحة العميل')}
                      </p>
                      <p className="truncate text-xs text-[var(--portal-muted,#5A6B65)] font-medium">
                        {activeClient.email || activeClientEmail}
                      </p>
                      {(activeClient.advisorId || activeClient.country) && (
                        <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                          {activeClient.advisorId && (
                            <span className="inline-flex items-center gap-1 text-[9px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200/80">
                              Advisor ID: {activeClient.advisorId}
                            </span>
                          )}
                          {activeClient.country && (
                            <span className="text-[11px] text-[var(--portal-muted,#5A6B65)] font-medium truncate">
                              {activeClient.country}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </button>

                <div className="client-navigation-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain py-3 space-y-3">
                  {/* Navigation Links */}
                  <nav aria-label={t3(lang, 'Client workspace sections', 'Bereiche des Kundenbereichs', 'أقسام مساحة العميل')} className="space-y-1.5">
                    <p className="mb-2 px-1 text-[11px] font-bold uppercase tracking-[.14em] text-[var(--portal-muted,#5A6B65)]">
                      {t3(lang, 'Workflow Navigation', 'Workflow-Navigation', 'تنقل سير العمل')}
                    </p>
                    {[
                      {
                        id: 'months' as const,
                        label: t3(lang, 'Home', 'Startseite', 'الرئيسية'),
                        sub: t3(lang, 'Overview & areas', 'Übersicht & Bereiche', 'نظرة عامة والأقسام'),
                        icon: Home,
                        badge: null,
                      },
                      {
                        id: 'areas' as const,
                        label: t3(lang, 'All 7 areas', 'Alle 7 Bereiche', 'جميع الأقسام'),
                        sub: t3(lang, 'Area details and live documents', 'Bereiche und Live-Dokumente', 'تفاصيل الأقسام والمستندات المباشرة'),
                        icon: FolderOpen,
                        badge: null,
                      },
                      {
                        id: 'tasks' as const,
                        label: t3(lang, 'Messages', 'Nachrichten', 'الرسائل'),
                        sub: t3(lang, 'Questions & replies', 'Rückfragen & Antworten', 'الاستفسارات والردود'),
                        icon: MessageSquareText,
                        badge: openMessagesCount > 0 ? (
                          <span className="rounded-full bg-[#B42318] text-white px-2 py-0.5 text-[11px] font-bold">
                            {openMessagesCount}
                          </span>
                        ) : null,
                      },
                      {
                        id: 'settings' as const,
                        label: t3(lang, 'Account', 'Konto', 'الحساب'),
                        sub: t3(lang, 'Company & advisor details', 'Unternehmens- & Beraterdaten', 'بيانات الشركة والمستشار'),
                        icon: Settings,
                        badge: null,
                      },
                    ].map(({ id, label, sub, icon: Icon, badge }) => {
                      const isSelected = dashboardTab === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => goToDashboardTab(id)}
                          className={`group relative flex min-h-[48px] w-full items-center gap-3 rounded-xl border px-3 py-2 text-start transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--portal-primary,#0E7A5A)] ${
                            isSelected
                              ? 'border-[var(--portal-primary,#0E7A5A)] bg-[var(--portal-tint,#E4F4EE)] font-bold text-[var(--portal-primary,#0E7A5A)]'
                              : 'border-transparent text-[var(--portal-muted,#5A6B65)] hover:border-[var(--portal-line,#E3E9E6)] hover:bg-[var(--portal-page,#F5F7F6)] hover:text-[var(--portal-ink,#10231C)]'
                          }`}
                        >
                          {isSelected && (
                            <span aria-hidden className="absolute inset-y-2 start-0 w-1 rounded-e-full bg-[var(--portal-primary,#0E7A5A)]" />
                          )}
                          <div className={`grid size-8 shrink-0 place-items-center rounded-lg ${
                            isSelected ? 'bg-[var(--portal-primary,#0E7A5A)] text-white shadow-xs' : 'bg-[var(--portal-tint,#E4F4EE)] text-[var(--portal-muted,#5A6B65)] group-hover:bg-[var(--portal-line,#E3E9E6)] group-hover:text-[var(--portal-ink,#10231C)]'
                          }`}>
                            <Icon className="size-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-bold leading-tight">{label}</span>
                            <span className="block truncate text-sm text-[var(--portal-muted,#5A6B65)] leading-snug">{sub}</span>
                          </div>
                          {badge && <div className="shrink-0">{badge}</div>}
                        </button>
                      );
                    })}
                  </nav>

                  {(portalSnapshot.capabilities.advisorName?.trim() || portalSnapshot.capabilities.advisorHours?.trim()) && (
                    <section className="rounded-2xl bg-[var(--portal-tint,#E4F4EE)] p-3.5 text-sm text-[var(--portal-ink,#10231C)]">
                      <strong className="block font-bold">{t3(lang, 'Your contact', 'Ihr Ansprechpartner', 'مستشارك')}</strong>
                      {portalSnapshot.capabilities.advisorName?.trim() && (
                        <span className="mt-1 block">{portalSnapshot.capabilities.advisorName}</span>
                      )}
                      {portalSnapshot.capabilities.advisorHours?.trim() && (
                        <span className="block text-[13px] opacity-85">{portalSnapshot.capabilities.advisorHours}</span>
                      )}
                    </section>
                  )}

                  {/* Preferences: Clean non-truncated section */}
                  <div className="client-navigation-settings space-y-2 rounded-2xl border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-page,#F5F7F6)] p-3">
                    <p className="text-[11px] font-bold uppercase tracking-[.14em] text-[var(--portal-muted,#5A6B65)]">{t3(lang, 'Preferences', 'Einstellungen', 'التفضيلات')}</p>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <Languages className="size-4 text-[var(--portal-primary,#0E7A5A)] shrink-0" />
                        <span className="text-sm font-semibold text-[var(--portal-ink,#10231C)]">{t3(lang, 'Language', 'Sprache', 'اللغة')}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = darkMode ? 'light' : 'dark';
                          safeStorage.setItem('fintax-client-theme', next);
                          setThemeMode(next);
                        }}
                        className="flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)] px-2.5 py-1 text-sm font-bold text-[var(--portal-ink,#10231C)] transition hover:bg-[var(--portal-tint,#E4F4EE)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--portal-primary,#0E7A5A)]"
                        title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                      >
                        {darkMode ? <Sun className="size-4 text-amber-500" /> : <Moon className="size-4 text-[var(--portal-muted,#5A6B65)]" />}
                        <span>{darkMode ? 'Dark' : 'Light'}</span>
                      </button>
                    </div>
                    <div role="group" aria-label="Portal language" className="grid grid-cols-3 gap-1 rounded-[10px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)] p-1">
                        {(['en', 'de', 'ar'] as const).map((code) => (
                          <button
                            key={code}
                            type="button"
                            onClick={() => handleLanguageChange(code)}
                            aria-pressed={lang === code}
                            className={`min-h-10 w-full rounded-[8px] px-2 text-sm font-bold uppercase transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--portal-primary,#0E7A5A)] ${
                              lang === code
                                ? 'bg-[var(--portal-primary,#0E7A5A)] text-white'
                                : 'text-[var(--portal-muted,#5A6B65)] hover:bg-[var(--portal-page,#F5F7F6)] hover:text-[var(--portal-ink,#10231C)]'
                            }`}
                          >
                            {code}
                          </button>
                        ))}
                      </div>
                    </div>
                </div>

                {/* Footer with Help & Log out */}
                <div className="client-navigation-footer shrink-0 border-t border-[var(--portal-line,#E3E9E6)] pt-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-help-trigger
                      onClick={() => {
                        openHelpGuide();
                        setNavigationOpen(false);
                      }}
                      className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)] px-2.5 text-sm font-bold text-[var(--portal-ink,#10231C)] shadow-2xs transition hover:bg-[var(--portal-page,#F5F7F6)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--portal-primary,#0E7A5A)]"
                    >
                      <CircleAlert className="size-4 text-[var(--portal-primary,#0E7A5A)]" />
                      <span>{t3(lang, 'Help', 'Hilfe', 'مساعدة')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#10231C] px-2.5 text-sm font-bold text-white shadow-sm transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--portal-primary,#0E7A5A)]"
                    >
                      <LogOut className="size-3.5" />
                      <span>{t3(lang, 'Log out', 'Abmelden', 'خروج')}</span>
                    </button>
                  </div>
                </div>
              </motion.aside>
            </>
          )}
        </AnimatePresence>,
        document.body
      )}

      <main className="client-main client-main-dashboard relative z-10 mx-auto max-w-7xl w-full overflow-x-hidden space-y-3 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-3 min-[640px]:space-y-4 min-[640px]:px-6 min-[640px]:pb-[calc(6rem+env(safe-area-inset-bottom))] min-[640px]:pt-5 min-[1025px]:px-8 min-[1025px]:pb-10">
        {(tabHistory.length > 0 || dashboardTab !== 'months') && (
          <div className="hidden min-[1025px]:flex items-center">
            <button
              type="button"
              onClick={handleGoBack}
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)] px-3 py-1.5 text-xs font-semibold text-[var(--portal-ink,#10231C)] hover:bg-[var(--portal-tint,#E4F4EE)] transition shadow-2xs"
            >
              <ArrowLeft className="size-3.5" />
              <span>{t3(lang, 'Back', 'Zurück', 'رجوع')}</span>
            </button>
          </div>
        )}
        <ClientDashboardPage
          activeTab={dashboardTab}
          homeNavigationSignal={homeNavigationSignal}
          onTabChange={setDashboardTab}
          advisorFirm={advisorFirm}
          advisorId={advisorId}
          clientFolder={resolvedClientFolder}
          activeClient={activeClient}
          activeClientEmail={activeClientEmail}
          helpBotOpenSignal={helpBotOpenSignal}
          documents={documents}
          clientPeriods={clientPeriods}
          activePeriod={activePeriod}
          periodReadOnly={periodReadOnly}
          canFinishPeriod={canFinishPeriod}
          finishBlockers={finishBlockers}
          language={lang}
          greeting={greeting}
          quotaWarning={false}
          storageError=""
          documentFilter={filter}
          onDocumentFilterChange={setFilter}
          onSelectPeriod={setSelectedPeriodId}
          onSetNotApplicable={(periodId, key, reason, clientId, state) => setChecklistItem(periodId, key, state, reason, clientId)}
          onFinishPeriod={() => { setFinishError(''); setFinishConfirmed(false); setFinishDialogOpen(true); }}
          onRespondToRequest={respondToRequest}
          darkMode={darkMode}
          onToggleTheme={() => {
            const next = darkMode ? 'light' : 'dark';
            safeStorage.setItem('fintax-client-theme', next);
            setThemeMode(next);
          }}
          onLanguageChange={handleLanguageChange}
          onOpenHelp={openHelpGuide}
          correspondenceRecords={correspondenceRecords}
          bookkeepingRecords={bookkeepingRecords}
          liveMessagesLoading={correspondenceRecordsQuery.isPending || bookkeepingRecordsQuery.isPending}
          liveMessagesError={
            [correspondenceRecordsQuery.error, bookkeepingRecordsQuery.error]
              .filter(Boolean)
              .map((error) => error instanceof Error ? error.message : 'Live messages could not be loaded.')
              .join(' ')
          }
        />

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

                <footer className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px] text-[var(--portal-muted,#5A6B65)]"><span><LockKeyhole className="me-1 inline size-3" />{t3(lang, 'Access-checked & encrypted transfer with your FinTax team', 'Zugriffsgeschützte Übertragung an Ihr FinTax-Team', 'نقل مشفر ومحمي إلى فريق FinTax')}</span><span>{t3(lang, 'Draft preferences saved locally', 'Entwurfs-Einstellungen lokal gespeichert', 'يتم حفظ تفضيلات المسودة محلياً')}</span></footer>
      </main>
        </div>
      </div>

      {/* Mobile client navigation dock */}
      {!cameraOpen && (
        <>
          <nav
            aria-label={t3(lang, 'Primary navigation', 'Hauptnavigation', 'التنقل الرئيسي')}
            style={{ touchAction: 'manipulation', pointerEvents: 'auto' }}
            className="client-bottom-nav min-[1025px]:hidden pointer-events-auto"
          >
            <ul className="client-mobile-nav-list mx-auto grid w-full max-w-lg grid-cols-4" style={{ pointerEvents: 'auto' }}>
              <li className="flex justify-center" style={{ pointerEvents: 'auto' }}>
                <motion.button
                  type="button"
                  onClick={() => goToDashboardTab('months')}
                  aria-current={dashboardTab === 'months' ? 'page' : undefined}
                  style={{ pointerEvents: 'auto' }}
                  whileTap={reduce ? undefined : { scale: 0.94 }}
                  transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 26 }}
                  className={`client-nav-item ${dashboardTab === 'months' ? 'is-active' : ''}`}
                >
                  <motion.span className={`client-nav-icon ${dashboardTab === 'months' ? 'client-mobile-nav-highlight' : ''}`}>
                    <Home className="size-[22px]" strokeWidth={1.9} />
                  </motion.span>
                  <span className="client-nav-label">{t3(lang, 'Home', 'Startseite', 'الرئيسية')}</span>
                </motion.button>
              </li>

              <li className="flex justify-center" style={{ pointerEvents: 'auto' }}>
                <motion.button
                  type="button"
                  onClick={() => goToDashboardTab('areas')}
                  aria-label={t3(lang, 'All 7 areas', 'Alle 7 Bereiche', 'جميع الأقسام')}
                  aria-current={dashboardTab === 'areas' ? 'page' : undefined}
                  style={{ pointerEvents: 'auto' }}
                  whileTap={reduce ? undefined : { scale: 0.94 }}
                  transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 26 }}
                  className={`client-nav-item ${dashboardTab === 'areas' ? 'is-active' : ''}`}
                >
                  <motion.span className={`client-nav-icon ${dashboardTab === 'areas' ? 'client-mobile-nav-highlight' : ''}`}>
                    <FolderOpen className="size-[22px]" strokeWidth={1.9} />
                  </motion.span>
                  <span className="client-nav-label">{t3(lang, 'Areas', 'Bereiche', 'الأقسام')}</span>
                </motion.button>
              </li>

              <li className="flex justify-center" style={{ pointerEvents: 'auto' }}>
                <motion.button
                  type="button"
                  onClick={() => goToDashboardTab('tasks')}
                  aria-current={dashboardTab === 'tasks' ? 'page' : undefined}
                  style={{ pointerEvents: 'auto' }}
                  whileTap={reduce ? undefined : { scale: 0.94 }}
                  transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 26 }}
                  className={`client-nav-item ${dashboardTab === 'tasks' ? 'is-active' : ''}`}
                >
                  <motion.span className={`client-nav-icon ${dashboardTab === 'tasks' ? 'client-mobile-nav-highlight' : ''}`}>
                    <span className="relative">
                      <MessageSquareText className="size-[22px]" strokeWidth={1.9} />
                      {openMessagesCount > 0 && (
                        <em className="not-italic absolute -top-1 -end-3 inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-[#B42318] px-1 text-[11px] font-bold text-white">
                          {openMessagesCount}
                        </em>
                      )}
                    </span>
                  </motion.span>
                  <span className="client-nav-label">{t3(lang, 'Messages', 'Nachrichten', 'الرسائل')}</span>
                </motion.button>
              </li>

              <li className="flex justify-center" style={{ pointerEvents: 'auto' }}>
                <motion.button
                  type="button"
                  onClick={() => goToDashboardTab('settings')}
                  aria-current={dashboardTab === 'settings' ? 'page' : undefined}
                  style={{ pointerEvents: 'auto' }}
                  whileTap={reduce ? undefined : { scale: 0.94 }}
                  transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 26 }}
                  className={`client-nav-item ${dashboardTab === 'settings' ? 'is-active' : ''}`}
                >
                  <motion.span className={`client-nav-icon ${dashboardTab === 'settings' ? 'client-mobile-nav-highlight' : ''}`}>
                    <Settings className="size-[22px]" strokeWidth={1.9} />
                  </motion.span>
                  <span className="client-nav-label">{t3(lang, 'Account', 'Konto', 'الحساب')}</span>
                </motion.button>
              </li>
            </ul>
          </nav>
        </>
      )}
    </div>
  );
}

