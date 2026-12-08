'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  MessageSquareText,
  Send,
  X,
  FileText,
  UploadCloud,
  FolderOpen,
  Mail,
} from 'lucide-react';
import { useLocation, useNavigate } from '@/lib/navigation';
import safeStorage from '@/lib/safeStorage';
import type { DemoRole, DemoClientAccount } from './demoAccounts';
import type { DemoDocument } from './demoWorkflow';
import { clientProfileFor } from './clientDemoData';
import { answerClientQuestion, type AssistantAction } from '../client/clientAssistant';
import { useDemoDocumentsStore } from '@/stores/demoDocumentsStore';

type Language = 'en' | 'de' | 'ar';
type Destination = { path: string; screen?: string; target: string };

interface HelpMessage {
  id: string;
  role: 'guide' | 'user';
  text: string;
  destination?: Destination;
  references?: string[];
  actions?: AssistantAction[];
}

const translations = {
  en: {
    title: 'FinTax demo guide',
    subtitle: 'Help using this project & records',
    placeholder: 'Ask how to use the demo or about records…',
    send: 'Send',
    close: 'Close help',
    open: 'Open FinTax Assistant',
    welcome: "Hi! I can guide you around this fictional FinTax demo and answer questions about your financial records, invoices, bank statements, and payroll.",
    startTour: 'Start 4-step tour',
    next: 'Next tour step',
    dismiss: 'Dismiss tour',
    refusal: 'I can help with invoices, bank statements, payroll, or demo navigation — try one of these:',
    takeMe: 'Take me there',
    quick: [
      'How do I upload?',
      'How do folders work?',
      'What documents are missing?',
      'Which invoices are unpaid?',
      'Summarize bank statement',
      'Show payroll summary',
    ],
  },
  de: {
    title: 'FinTax Demo-Guide',
    subtitle: 'Hilfe zu Belegen & Demo',
    placeholder: 'Fragen zur Demo oder zu Belegen…',
    send: 'Senden',
    close: 'Hilfe schließen',
    open: 'FinTax Assistent öffnen',
    welcome: 'Hallo! Ich führe Sie durch diese FinTax-Demo und beantworte Fragen zu Ihren Finanzdaten, Rechnungen, Bankauszügen und Lohn.',
    startTour: '4-Schritte-Tour starten',
    next: 'Nächster Tour-Schritt',
    dismiss: 'Tour beenden',
    refusal: 'Ich kann bei Rechnungen, Bankauszügen, Lohn oder der Demo-Bedienung helfen — versuchen Sie eine dieser Fragen:',
    takeMe: 'Dorthin wechseln',
    quick: [
      'Wie lade ich etwas hoch?',
      'Wie funktionieren Ordner?',
      'Welche Dokumente fehlen?',
      'Welche Rechnungen sind unbezahlt?',
      'Kontoauszug zusammenfassen',
      'Lohnübersicht anzeigen',
    ],
  },
  ar: {
    title: 'دليل FinTax التجريبي',
    subtitle: 'المساعدة في استخدام المنصة والسجلات',
    placeholder: 'اسأل عن استخدام المنصة أو السجلات…',
    send: 'إرسال',
    close: 'إغلاق المساعدة',
    open: 'فتح مساعد FinTax',
    welcome: 'مرحبًا! يمكنني إرشادك خلال هذا العرض التوضيحي لـ FinTax والإجابة عن استفساراتك حول السجلات المالية والفواتير وكشوف الحسابات والرواتب.',
    startTour: 'ابدأ الجولة ذات الخطوات الأربع',
    next: 'الخطوة التالية',
    dismiss: 'إنهاء الجولة',
    refusal: 'يمكنني المساعدة في الفواتير وكشوف الحسابات والرواتب واستخدام النظام — جرّب أحد الأسئلة التالية:',
    takeMe: 'انتقل إلى الصفحة',
    quick: [
      'كيف أرفع مستنداً؟',
      'كيف تعمل المجلدات؟',
      'ما هي المستندات الناقصة؟',
      'ما هي الفواتير غير المدفوعة؟',
      'لخص كشف الحساب البنكي',
      'عرض ملخص الرواتب',
    ],
  },
};

const TOUR_STEPS: Record<Language, string[]> = {
  en: [
    'Step 1 of 4: The client dashboard shows the selected month, checklist, staff requests, and deadlines.',
    'Step 2 of 4: Open All 7 areas to browse document categories and their current status.',
    'Step 3 of 4: Documents are stored only in this browser. OCR is a local helper and must be checked against the original.',
    'Step 4 of 4: Finish month sends the checklist and documents to the demo staff review queue.',
  ],
  de: [
    'Schritt 1 von 4: Das Client-Dashboard zeigt Monat, Checkliste, Rückfragen und Fristen.',
    'Schritt 2 von 4: Öffnen Sie „Alle 7 Bereiche“, um Dokumentkategorien und ihren aktuellen Status anzusehen.',
    'Schritt 3 von 4: Dokumente bleiben in diesem Browser. OCR ist eine lokale Hilfe und muss mit dem Original verglichen werden.',
    'Schritt 4 von 4: „Monat abschließen“ sendet Checkliste und Dokumente in die Demo-Prüfung.',
  ],
  ar: [
    'الخطوة 1 من 4: تعرض لوحة العميل الشهر المحدد والقائمة والطلبات والمواعيد.',
    'الخطوة 2 من 4: افتح «جميع الأقسام السبعة» لتصفح فئات المستندات وحالتها الحالية.',
    'الخطوة 3 من 4: تُحفظ الملفات في هذا المتصفح فقط. OCR أداة محلية ويجب التحقق من نتائجها.',
    'الخطوة 4 من 4: يؤدي إنهاء الشهر إلى إرسال الملفات والقائمة إلى مراجعة فريق العرض.',
  ],
};

const CLIENT_TOUR_DESTINATIONS: Destination[] = [
  { path: '/client/dashboard', target: 'client-overview' },
  { path: '/client/dashboard', target: 'client-portal-areas' },
  { path: '/client/dashboard', target: 'client-overview' },
  { path: '/client/dashboard', target: 'client-month' },
];

function guideAnswer(question: string, role: DemoRole, language: Language): { text: string; destination?: Destination } {
  const value = question.toLowerCase();
  const phrases = language === 'de' ? {
    upload: /upload|hochlad|foto|kamera|scan/,
    folders: /ordner|dokument|datei|suchen/,
    finish: /monat|abschlie|einreich/,
    review: /prüfung|review|team|staff|admin|finding|befund/,
    ocr: /ocr|text|erkennung|sprache/,
    login: /anmeld|rolle|login|konto/,
    language: /sprache|arab|deutsch|englisch/,
  } : language === 'ar' ? {
    upload: /رفع|تحميل|كاميرا|مسح/,
    folders: /مجلد|مستند|ملف|بحث/,
    finish: /شهر|إنهاء|إرسال/,
    review: /مراجعة|فريق|موظف|مسؤول/,
    ocr: /ocr|نص|قراءة|لغة/,
    login: /دخول|تسجيل|حساب|دور/,
    language: /لغة|عربي|ألماني|إنجليزي/,
  } : {
    upload: /upload|attach|camera|scan|photo|file/,
    folders: /folder|document|search|download/,
    finish: /finish|submit|month|checklist/,
    review: /review|staff|admin|finding|approval|request/,
    ocr: /ocr|text|recogn|language|arabic/,
    login: /login|role|account|sign in/,
    language: /language|arabic|german|english|voice/,
  };

  if (phrases.upload.test(value)) return {
    text: language === 'de'
      ? 'Die separate Upload-Seite ist nicht mehr verfügbar. Verwenden Sie die Monats-Checkliste auf der Startseite, um Dokumente einzureichen. Unter „Alle 7 Bereiche“ sehen Sie Kategorien und Status.'
      : language === 'ar'
        ? 'صفحة رفع المستندات المنفصلة لم تعد متاحة. استخدم قائمة التحقق الشهرية في الصفحة الرئيسية لإرسال المستندات. يعرض «جميع الأقسام السبعة» الفئات والحالة.'
        : 'The standalone upload page is no longer available. Use the monthly checklist on Home to submit documents. All 7 areas shows categories and their status.',
    destination: { path: '/client/dashboard', target: 'client-portal-areas' },
  };
  if (phrases.folders.test(value)) return {
    text: language === 'de'
      ? 'Dokumente werden in den jeweiligen Bereichen organisiert. Öffnen Sie „Alle 7 Bereiche“, um Kategorien und verfügbare Dokumente anzusehen. Bei Fragen schreiben Sie FinTax eine Nachricht.'
      : language === 'ar'
        ? 'تُنظّم المستندات ضمن الأقسام المناسبة. افتح «جميع الأقسام السبعة» لعرض الفئات والمستندات المتاحة. للاستفسار، راسل فريق FinTax.'
        : 'Documents are organized in their relevant areas. Open All 7 areas to browse categories and available documents. Message FinTax if you have questions.',
    destination: { path: '/client/dashboard', target: 'client-portal-areas' },
  };
  if (phrases.finish.test(value)) return {
    text: language === 'de'
      ? 'Alle Pflichtpunkte müssen hochgeladen oder mit einem Grund als nicht zutreffend markiert sein. Nach der Bestätigung ist der Monat schreibgeschützt und erscheint in der Staff-Prüfung.'
      : language === 'ar'
        ? 'يجب رفع جميع العناصر المطلوبة أو تحديد عدم انطباقها مع سبب. بعد التأكيد يصبح الشهر للقراءة فقط ويظهر في مراجعة الفريق.'
        : 'Required checklist items must be uploaded or marked not applicable with a reason. After confirmation the month becomes read-only and appears in staff review.',
    destination: { path: '/client/dashboard', target: 'client-month' },
  };
  if (phrases.review.test(value)) {
    if (role === 'client') return {
      text: language === 'de' ? 'Das FinTax-Team prüft eingereichte Monate, kann Rückfragen senden und den Monat nach der Prüfung freigeben.' : language === 'ar' ? 'يراجع فريق FinTax الأشهر المرسلة، وقد يطلب توضيحات ثم يعتمد الشهر بعد المراجعة.' : 'FinTax staff review submitted months, may request clarification, and can approve the month after review.',
      destination: { path: '/client/dashboard', target: 'client-month' },
    };
    return {
      text: language === 'de'
        ? 'Öffnen Sie „Review queue“, um Belege zu prüfen, Daten zu validieren und Einträge freizugeben.'
        : language === 'ar'
          ? 'افتح «قائمة المراجعة» لفحص المستندات والتحقق من البيانات واعتماد الإدخالات.'
          : 'Open Review queue to check documents, validate accounting data, and approve entries.',
      destination: { path: `/demo/${role}`, screen: 'review', target: 'review-queue' },
    };
  }
  if (phrases.ocr.test(value)) return {
    text: language === 'de'
      ? 'PDF-Text wird lokal gelesen; Scans und unterstützte Bilder verwenden Tesseract OCR. Scans sind auf 10 Seiten je PDF begrenzt. Handschrift, Fotos und Arabisch können ungenau sein.'
      : language === 'ar'
        ? 'تُقرأ نصوص PDF محلياً وتستخدم الصور المدعومة Tesseract OCR. يقتصر المسح على 10 صفحات لكل PDF. قد تكون الكتابة اليدوية والصور والعربية غير دقيقة.'
        : 'PDF text is read locally; scans and supported images use Tesseract OCR. Scanned PDFs are limited to 10 OCR pages. Handwriting, photos, and Arabic can be inaccurate.',
  };
  if (phrases.login.test(value)) return {
    text: language === 'de'
      ? 'Wählen Sie auf der Startseite Client, Staff oder Admin und verwenden Sie „Continue as Demo User“. Die Demo nutzt fiktive Profile und keine echten Konten.'
      : language === 'ar'
        ? 'في صفحة البداية اختر Client أو Staff أو Admin ثم «Continue as Demo User». يستخدم العرض ملفات وهمية وليس حسابات حقيقية.'
        : 'On the start page choose Client, Staff, or Admin and select Continue as Demo User. The demo uses fictional profiles, not real accounts.',
  };
  if (phrases.language.test(value)) return {
    text: language === 'de'
      ? 'Die Client-Oberfläche bietet Englisch, Deutsch und Arabisch. Arabische Sprache kann zusätzliches OCR-Sprachmodell laden; Spracheingabe hängt vom Browser ab.'
      : language === 'ar'
        ? 'تدعم واجهة العميل الإنجليزية والألمانية والعربية. قد تُحمّل العربية بيانات OCR إضافية، ويعتمد الإدخال الصوتي على المتصفح.'
        : 'The client interface supports English, German, and Arabic. Arabic may load additional OCR data; voice input depends on browser support.',
  };
  return {
    text: translations[language].refusal,
  };
}

export default function HelpBot({
  role,
  launcherVisible = true,
  openSignal = 0,
  activeClient,
  documents,
  onNavigateTab,
  onOpenDocument,
}: {
  role: DemoRole;
  launcherVisible?: boolean;
  openSignal?: number;
  activeClient?: DemoClientAccount;
  documents?: DemoDocument[];
  onNavigateTab?: (tab: 'months' | 'areas' | 'upload' | 'documents' | 'tasks') => void;
  onOpenDocument?: (documentId: string) => void;
}) {
  const reducedMotion = useReducedMotion();
  const navigate = useNavigate();
  const location = useLocation();
  const panelRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const pendingDestination = useRef<string | null>(null);
  const touchStartY = useRef<number | null>(null);

  const [language, setLanguage] = useState<Language>(() => {
    const saved = safeStorage.getItem('fintax-language');
    return saved === 'de' || saved === 'ar' ? saved : 'en';
  });
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [messages, setMessages] = useState<HelpMessage[]>([]);

  const addAssistantQuestion = useDemoDocumentsStore((state) => state.addAssistantQuestion);

  const profile = clientProfileFor(activeClient?.email || 'muster@example.demo');
  const clientDocs = documents ?? useDemoDocumentsStore.getState().documents;

  const text = translations[language];
  const rtl = language === 'ar';

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'nearest' });
  }, [messages, reducedMotion, tourStep]);

  useEffect(() => {
    const targetId = pendingDestination.current;
    if (!targetId) return;
    pendingDestination.current = null;
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(targetId);
      target?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
      target?.classList.add('helpbot-highlight');
      window.setTimeout(() => target?.classList.remove('helpbot-highlight'), 2200);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [location.pathname, reducedMotion]);

  useEffect(() => {
    const syncLanguage = (event: Event) => {
      const selected = event instanceof CustomEvent ? event.detail : safeStorage.getItem('fintax-language');
      if (selected === 'en' || selected === 'de' || selected === 'ar') setLanguage(selected);
    };
    window.addEventListener('storage', syncLanguage);
    window.addEventListener('fintax-language-change', syncLanguage);
    return () => {
      window.removeEventListener('storage', syncLanguage);
      window.removeEventListener('fintax-language-change', syncLanguage);
    };
  }, []);

  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        const returnTarget = returnFocusRef.current;
        returnFocusRef.current = null;
        if (returnTarget?.isConnected) {
          returnTarget.focus();
        } else if (role === 'client') {
          const selector = window.matchMedia('(min-width: 1025px)').matches
            ? '#client-desktop-sidebar [data-help-trigger]'
            : '.client-mobile-topbar [data-help-trigger]';
          document.querySelector<HTMLElement>(selector)?.focus();
        }
      }
      return;
    }

    wasOpenRef.current = true;
    panelRef.current?.querySelector<HTMLButtonElement | HTMLInputElement>('button, input')?.focus();
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const controls = panelRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled)');
      if (!controls.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', trapFocus);
    const outsideClick = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !panelRef.current?.contains(target) && !launcherRef.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outsideClick);
    return () => {
      document.removeEventListener('keydown', trapFocus);
      document.removeEventListener('pointerdown', outsideClick);
    };
  }, [open, role]);

  const openGuide = () => {
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      returnFocusRef.current = document.activeElement;
    }
    setOpen(true);
    setMessages((current) => current.length
      ? current
      : [{ id: crypto.randomUUID(), role: 'guide', text: text.welcome }]);
    if (!safeStorage.getItem('fintax-helpbot-seen-v1')) {
      safeStorage.setItem('fintax-helpbot-seen-v1', 'true');
    }
  };

  useEffect(() => {
    if (openSignal > 0) openGuide();
  }, [openSignal]);

  useEffect(() => {
    if (role === 'client') document.dispatchEvent(new CustomEvent('fintax-helpbot-state', { detail: open }));
  }, [open, role]);

  const send = (question: string) => {
    const userText = question.trim();
    if (!userText) return;

    // First check guide Answer
    const guideResult = guideAnswer(userText, role, language);

    // If client role, check intelligent records answer
    if (role === 'client') {
      const isRecordQuery = /invoice|rechnung|فواتير|bank|konto|auszug|بنك|payroll|lohn|gehalt|رواتب|missing|fehlend|ناقص|unpaid|offen|غير مدفوع|tax|steuer|ضرائب|vat|mwst|ضريبة|task|aufgabe|مهام|statement|summary|übersicht|ملخص|ask|accountant|berater|مستشار/.test(userText.toLowerCase());

      if (isRecordQuery || guideResult.text === translations[language].refusal) {
        const clientRecords = clientDocs.filter((d) => d.clientId === profile.email || !d.clientId);
        const recordAnswer = answerClientQuestion(
          userText,
          language,
          profile,
          clientRecords,
          profile.tasks
        );

        if (recordAnswer && recordAnswer.answer) {
          setMessages((current) => [
            ...current,
            { id: crypto.randomUUID(), role: 'user', text: userText },
            {
              id: crypto.randomUUID(),
              role: 'guide',
              text: recordAnswer.answer,
              references: recordAnswer.references,
              actions: recordAnswer.actions,
              destination: guideResult.destination,
            },
          ]);
          setDraft('');
          return;
        }
      }
    }

    setMessages((current) => [
      ...current,
      { id: crypto.randomUUID(), role: 'user', text: userText },
      { id: crypto.randomUUID(), role: 'guide', ...guideResult },
    ]);
    setDraft('');
  };

  const handleActionClick = (action: AssistantAction) => {
    if (action.type === 'view_document') {
      if (action.documentId && onOpenDocument) {
        onOpenDocument(action.documentId);
      }
      if (onNavigateTab) {
        onNavigateTab(role === 'client' ? 'months' : 'documents');
      } else if (role === 'client') {
        navigate('/client/dashboard');
      }
      setOpen(false);
    } else if (action.type === 'upload') {
      if (onNavigateTab) {
        onNavigateTab('upload');
      } else if (role === 'client') {
        navigate('/client/dashboard');
      } else {
        navigate(`/demo/${role}`);
      }
      setOpen(false);
    } else if (action.type === 'view_tasks') {
      if (onNavigateTab) {
        onNavigateTab('months');
      } else {
        navigate('/client/dashboard');
      }
      setOpen(false);
    } else if (action.type === 'ask_accountant') {
      addAssistantQuestion({
        id: `q-${Date.now()}`,
        clientId: profile.email,
        question: messages[messages.length - 2]?.text || action.label,
        answer: messages[messages.length - 1]?.text || '',
        references: messages[messages.length - 1]?.references || [],
        createdAt: new Date().toISOString(),
        replies: [],
      });

      const confirmedText = language === 'de'
        ? 'Ihre Frage wurde an Ihren Steuerberater weitergeleitet. Sie erhalten eine Benachrichtigung im Korrespondenzbereich.'
        : language === 'ar'
          ? 'تم تحويل سؤالك إلى مستشارك الضريبي. ستتلقى تحديثًا في مساحة المراسلات.'
          : 'Your question has been forwarded to your tax advisor. You will receive an update in the correspondence workspace.';

      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'guide',
          text: confirmedText,
        },
      ]);
    }
  };

  const startTour = () => {
    setTourStep(0);
    setMessages((current) => [...current, {
      id: crypto.randomUUID(),
      role: 'guide',
      text: TOUR_STEPS[language][0],
      ...(role === 'client' ? { destination: CLIENT_TOUR_DESTINATIONS[0] } : {}),
    }]);
  };

  const nextTourStep = () => {
    if (tourStep === null) return;
    const next = tourStep + 1;
    if (next >= TOUR_STEPS[language].length) {
      setTourStep(null);
      setMessages((current) => [...current, {
        id: crypto.randomUUID(),
        role: 'guide',
        text: language === 'de' ? 'Tour abgeschlossen. Wählen Sie eine Frage oder stellen Sie eine weitere Frage zur Bedienung.' : language === 'ar' ? 'اكتملت الجولة. اختر سؤالًا أو اسأل عن استخدام العرض.' : 'Tour complete. Choose a quick question or ask how to use another part of the demo.',
      }]);
      return;
    }
    setTourStep(next);
    setMessages((current) => [...current, {
      id: crypto.randomUUID(),
      role: 'guide',
      text: TOUR_STEPS[language][next],
      ...(role === 'client' ? { destination: CLIENT_TOUR_DESTINATIONS[next] } : {}),
    }]);
  };

  const navigateTo = (destination: Destination) => {
    if (onNavigateTab) {
      if (destination.target === 'client-portal-areas') onNavigateTab('areas');
      else onNavigateTab('months');
    }
    if (location.pathname !== destination.path) {
      pendingDestination.current = destination.target;
      navigate(destination.path);
    } else {
      const target = document.getElementById(destination.target);
      target?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
      target?.classList.add('helpbot-highlight');
      window.setTimeout(() => target?.classList.remove('helpbot-highlight'), 2200);
    }
    setOpen(false);
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    send(draft);
  };

  const quickReplies = role === 'client'
    ? text.quick
    : role === 'staff'
      ? language === 'de' ? ['Monatsprüfung öffnen', 'Dokument prüfen', 'Rückfrage senden'] : language === 'ar' ? ['مراجعة الشهر', 'فحص المستند', 'إرسال طلب'] : ['Review a submitted month', 'Check a document', 'Request clarification']
      : language === 'de' ? ['Übersicht öffnen', 'Admin-Ansicht', 'Demo-Rollen'] : language === 'ar' ? ['عرض النظرة العامة', 'عرض المسؤول', 'أدوار العرض'] : ['View overview', 'Admin read-only view', 'Demo roles'];

  const showClientLauncher = launcherVisible;

  return (
    <div data-client-portal={role === 'client' ? '' : undefined} className={role === 'client' ? 'client-portal' : undefined}>
      {/* ─── FLOATING ACTION LAUNCHER (Right Bottom matching user screenshot) ─── */}
      {showClientLauncher && (
        <button
          ref={launcherRef}
          type="button"
          aria-label={text.open}
          aria-expanded={open}
          onClick={openGuide}
          className={`helpbot-launcher ${role === 'client' ? 'client-helpbot-launcher' : ''} fixed bottom-[calc(env(safe-area-inset-bottom)+76px)] right-4 z-40 md:bottom-6 md:right-6 grid size-12 md:size-13 place-items-center rounded-full bg-[#0B7F99] text-white shadow-[0_8px_25px_rgba(11,127,153,0.38)] ring-4 ring-white/90 hover:scale-105 active:scale-95 transition-all cursor-pointer touch-manipulation select-none`}
        >
          {role === 'client' ? (
            <span aria-hidden="true" className="text-xl font-bold leading-none select-none">?</span>
          ) : (
            <MessageSquareText className="size-5.5" />
          )}
          {!safeStorage.getItem('fintax-helpbot-seen-v1') && (
            <span className="absolute -right-0.5 -top-0.5 size-3 rounded-full border-2 border-white bg-amber-400" />
          )}
          <span className="sr-only">{text.open}</span>
        </button>
      )}

      {/* ─── CHAT BOT DIALOG (Matching design reference in user screenshot) ─── */}
      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-[69] bg-black/20 backdrop-blur-xs md:bg-transparent" aria-hidden onClick={() => setOpen(false)} />
            <motion.section
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="helpbot-title"
              dir={rtl ? 'rtl' : 'ltr'}
              onTouchStart={(event) => { touchStartY.current = event.touches[0]?.clientY ?? null; }}
              onTouchEnd={(event) => {
                const startY = touchStartY.current;
                const endY = event.changedTouches[0]?.clientY;
                touchStartY.current = null;
                if (startY !== null && endY !== undefined && endY - startY > 80) setOpen(false);
              }}
              initial={reducedMotion ? false : { opacity: 0, y: 18, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: 18, scale: 0.98 }}
              transition={{ duration: reducedMotion ? 0 : 0.18 }}
              className={`helpbot-panel fixed inset-x-0 bottom-0 z-[71] flex h-[min(90dvh,700px)] flex-col overflow-hidden rounded-t-3xl border border-[#e8e2d2] bg-white shadow-2xl md:inset-x-auto md:bottom-22 md:right-5 md:h-[580px] md:w-[400px] md:rounded-3xl ${role === 'client' ? 'client-helpbot-panel' : ''}`}
            >
              {/* Header: Exact layout from user screenshot */}
              <header className="flex items-center gap-3 border-b border-[#e8e2d2] bg-[#f7f4ec] px-4 py-3">
                <span className="grid size-9 place-items-center rounded-xl bg-[#0B7F99] text-white shadow-xs">
                  <MessageSquareText className="size-4.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 id="helpbot-title" className="truncate text-sm font-bold text-[#0F1B3D] leading-tight">
                    {text.title}
                  </h2>
                  <p className="text-[10px] text-slate-500 font-medium truncate">
                    {text.subtitle}
                  </p>
                </div>
                <label className="sr-only" htmlFor="helpbot-language">Help language</label>
                <select
                  id="helpbot-language"
                  value={language}
                  onChange={(event) => {
                    const next = event.target.value as Language;
                    setLanguage(next);
                    safeStorage.setItem('fintax-language', next);
                    document.documentElement.lang = next;
                    document.documentElement.dir = next === 'ar' ? 'rtl' : 'ltr';
                    window.dispatchEvent(new CustomEvent('fintax-language-change', { detail: next }));
                  }}
                  className="h-8 rounded-xl border border-slate-200/90 bg-white px-2.5 text-xs font-bold text-slate-800 shadow-2xs cursor-pointer focus:outline-none"
                >
                  <option value="en">EN</option>
                  <option value="de">DE</option>
                  <option value="ar">AR</option>
                </select>
                <button
                  type="button"
                  aria-label={text.close}
                  onClick={() => setOpen(false)}
                  className="grid size-8 place-items-center rounded-full text-slate-400 hover:text-slate-800 hover:bg-black/5 transition"
                >
                  <X className="size-4" />
                </button>
              </header>

              {/* Chat Message Stream */}
              <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 text-xs" aria-live="polite" aria-label="Help conversation">
                {!messages.length && (
                  <div className="max-w-[95%] rounded-2xl rounded-tl-xs bg-[#FAF6ED] border border-[#EBE3D0] p-4 text-xs sm:text-sm leading-relaxed text-[#0F1B3D] shadow-2xs">
                    {text.welcome}
                  </div>
                )}
                {messages.map((message) => (
                  <div
                    key={message.id}
                    className={`max-w-[88%] rounded-2xl px-4 py-3 leading-relaxed shadow-2xs ${
                      message.role === 'user'
                        ? 'ms-auto bg-[#0B7F99] text-white rounded-tr-xs'
                        : 'me-auto bg-[#FAF6ED] border border-[#EBE3D0] text-[#0F1B3D] rounded-tl-xs'
                    }`}
                  >
                    <p className="whitespace-pre-line">{message.text}</p>

                    {/* Sources / References */}
                    {message.references && message.references.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-[#E8DFC9] flex flex-wrap gap-1">
                        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block w-full mb-0.5">
                          Sources:
                        </span>
                        {message.references.map((ref, idx) => (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 border border-[#E0D5BD] shadow-2xs"
                          >
                            <FileText className="size-2.5 text-[#0B7F99]" />
                            <span className="truncate max-w-[140px]">{ref}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Interactive Action Buttons */}
                    {message.actions && message.actions.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-[#E8DFC9] flex flex-wrap gap-1.5">
                        {message.actions.map((act, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => handleActionClick(act)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-white hover:bg-slate-50 border border-[#E0D5BD] px-2.5 py-1 text-[11px] font-bold text-[#0B7F99] shadow-2xs transition active:scale-95"
                          >
                            {act.type === 'upload' ? (
                              <UploadCloud className="size-3" />
                            ) : act.type === 'view_document' ? (
                              <FolderOpen className="size-3" />
                            ) : (
                              <Mail className="size-3" />
                            )}
                            <span>{act.label}</span>
                            <ArrowRight className="size-2.5 text-slate-400" />
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Destination Button ("Take me there") */}
                    {message.destination && !message.actions?.length && (
                      <button
                        type="button"
                        onClick={() => navigateTo(message.destination!)}
                        className="mt-3 inline-flex min-h-8 items-center gap-1.5 rounded-full bg-[#0F1B3D] px-3.5 text-xs font-bold text-white hover:bg-[#1B2C52] transition active:scale-95 shadow-2xs"
                      >
                        {text.takeMe}
                        <ArrowRight className="size-3" />
                      </button>
                    )}
                  </div>
                ))}
                <div ref={messagesEndRef} />

                {/* Tour Step Button (Gold Pill) */}
                {tourStep === null && (
                  <button
                    type="button"
                    onClick={startTour}
                    className="min-h-10 rounded-full border border-[#c9a24b] bg-white px-4 text-xs font-bold text-[#9a7424] hover:bg-[#FAF6ED] transition shadow-2xs cursor-pointer select-none"
                  >
                    {text.startTour}
                  </button>
                )}
                {tourStep !== null && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={nextTourStep}
                      className="min-h-9 rounded-full bg-[#0B7F99] px-4 text-xs font-bold text-white shadow-2xs hover:bg-[#086F85] transition"
                    >
                      {text.next} ({tourStep + 1}/4)
                    </button>
                    <button
                      type="button"
                      onClick={() => setTourStep(null)}
                      className="min-h-9 rounded-full border border-slate-200 bg-white px-3 text-xs font-bold text-slate-500 hover:bg-slate-50 transition"
                    >
                      {text.dismiss}
                    </button>
                  </div>
                )}

                {/* Quick Suggestion Pills (Matching image design) */}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {quickReplies.map((reply) => (
                    <button
                      key={reply}
                      type="button"
                      onClick={() => send(reply)}
                      className="min-h-8 shrink-0 rounded-full border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:border-[#0B7F99] hover:text-[#0B7F99] hover:bg-[#FBF8F1] transition shadow-2xs active:scale-95"
                    >
                      {reply}
                    </button>
                  ))}
                </div>
              </div>

              {/* Bottom Composer: Matching user screenshot */}
              <form
                onSubmit={onSubmit}
                className="flex items-center gap-2 border-t border-[#e8e2d2] bg-white p-3 pb-[max(12px,env(safe-area-inset-bottom))]"
              >
                <input
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder={text.placeholder}
                  aria-label={text.placeholder}
                  className="min-h-11 min-w-0 flex-1 rounded-full border border-[#c9a24b] bg-white px-4 text-xs text-[#0F1B3D] placeholder-slate-400 outline-none focus:border-[#0B7F99] transition shadow-2xs"
                />
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  aria-label={text.send}
                  className="grid size-11 shrink-0 place-items-center rounded-full bg-[#82BFCA] hover:bg-[#0B7F99] text-white transition-colors disabled:opacity-40 active:scale-95 shadow-xs"
                >
                  <Send className="size-4" />
                </button>
              </form>
            </motion.section>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
