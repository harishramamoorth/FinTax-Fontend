'use client';

import React, { useState, useRef, useEffect, type DragEvent } from 'react';
import { motion } from 'framer-motion';
import {
  UploadCloud,
  Building2,
  Users,
  FolderOpen,
  Receipt,
  CheckCircle2,
  Trash2,
  HardDrive,
  Cpu,
  ArrowRight,
  ArrowLeft,
  Check,
  Camera,
  Calendar,
  AlertTriangle,
  RefreshCw,
  FileWarning,
} from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import type { DemoDocument, DemoCategory } from '../../shared/demoWorkflow';
import { usePortalLanguage, localizeMonthName } from '../../shared/portalLanguage';
import { t3 } from '../clientPageUtils';
import { uploadAccountingDriveFile, checkDriveStatus } from '@/services/driveFiles';
import { readDemoSession } from '../../shared/demoAuth';
import StatementUploadWizard from './StatementUploadWizard';
import {
  fetchSavedBankAccounts,
  uploadMoneyStatement,
  validateIbanMod97,
  type MoneyStatementItem,
  type SavedBankAccount,
} from '@/services/moneyTracking';

export type UploadAreaId = 'formation' | 'payroll' | 'accounting' | 'correspondence';

export interface AreaDefinition {
  id: UploadAreaId;
  title: string;
  isStorageOnly: boolean;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  options: string[];
}

const AREA_TRANSLATIONS: Record<
  UploadAreaId,
  {
    title: { en: string; de: string; ar: string };
    description: { en: string; de: string; ar: string };
  }
> = {
  formation: {
    title: { en: 'Company details', de: 'Stammdaten', ar: 'بيانات الشركة' },
    description: {
      en: 'Company master data, ID card, trade registration, notary documents, bank details, and power of attorney.',
      de: 'Stammdaten, Ausweis, Gewerbeanmeldung, Notarunterlagen, Bankverbindung und Vollmacht.',
      ar: 'البيانات الأساسية للشركة، الهوية، السجل التجاري، بيانات البنك والتوكيل.',
    },
  },
  payroll: {
    title: { en: 'Payroll', de: 'Lohn', ar: 'الرواتب والأجور' },
    description: {
      en: 'Immediate notifications (Sofortmeldung), new hires, sickness notes, timesheets, pay changes, and payslips.',
      de: 'Sofortmeldungen, Neueintritte, Krankmeldungen, Stundenzettel, Änderungen und Lohnabrechnungen.',
      ar: 'الإشعارات الفورية، الموظفون الجدد، الإجازات المرضية، جداول الدوام وكشوف الرواتب.',
    },
  },
  accounting: {
    title: { en: 'Bookkeeping', de: 'Finanzbuchhaltung', ar: 'المحاسبة المالية' },
    description: {
      en: 'Bank statements, cash book / Z-reports, missing receipts, and incoming/outgoing invoices.',
      de: 'Kontoauszüge, Kassenbuch / Z-Bons, fehlende Belege sowie Ein- und Ausgangsrechnungen.',
      ar: 'كشوف الحسابات البنكية، دفتر الصندوق، الإيصالات المفقودة والفواتير.',
    },
  },
  correspondence: {
    title: { en: 'Correspondence & Contracts', de: 'Schriftverkehr & Verträge', ar: 'المراسلات والعقود' },
    description: {
      en: 'Letters from tax office / authorities (sorted by deadline) and running business contracts or leases.',
      de: 'Behördenbriefe (nach Frist) sowie laufende Geschäftsverträge und Mietvereinbarungen.',
      ar: 'خطابات الجهات الرسمية والعقود التجارية واتفاقيات الإيجار.',
    },
  },
};

const OPTION_TRANSLATIONS: Record<string, { en: string; de: string; ar: string }> = {
  'ID card / Passport': { en: 'ID card / Passport', de: 'Personalausweis / Reisepass', ar: 'بطاقة الهوية / جواز السفر' },
  'Business registration': { en: 'Business registration', de: 'Gewerbeanmeldung', ar: 'التسجيل التجاري' },
  'Commercial register extract': { en: 'Commercial register extract', de: 'Handelsregisterauszug', ar: 'مستخرج السجل التجاري' },
  'Articles of association': { en: 'Articles of association', de: 'Gesellschaftsvertrag', ar: 'عقد التأسيس' },
  'Tax number': { en: 'Tax number', de: 'Steuernummer / USt-IdNr.', ar: 'الرقم الضريبي' },
  'Bank details (IBAN)': { en: 'Bank details (IBAN)', de: 'Bankverbindung (IBAN)', ar: 'بيانات الحساب البنكي (IBAN)' },
  'Social security documents': { en: 'Social security documents', de: 'Sozialversicherungsunterlagen', ar: 'وثائق التأمين الاجتماعي' },
  'BG / Company number': { en: 'BG / Company number', de: 'BG / Betriebsnummer', ar: 'التأمين المهني / رقم المنشأة' },
  'Power of attorney (Vollmacht)': { en: 'Power of attorney (Vollmacht)', de: 'Vollmacht (signiert)', ar: 'توكيل رسمي' },
  'Immediate notification (Sofortmeldung)': { en: 'Immediate notification (Sofortmeldung)', de: 'Sofortmeldung', ar: 'إبلاغ فوري للموظف' },
  'New employee': { en: 'New employee', de: 'Neuer Mitarbeiter (Personalfragebogen)', ar: 'موظف جديد' },
  'Pay / hours change': { en: 'Pay / hours change', de: 'Änderung Lohn / Arbeitszeit', ar: 'تعديل الراتب / ساعات العمل' },
  'Employee leaving': { en: 'Employee leaving', de: 'Austritt / Kündigung', ar: 'انتهاء خدمة موظف' },
  'Receipts & expense bills': { en: 'Receipts & expense bills', de: 'Belege & Quittungen', ar: 'الإيصالات وفواتير المصروفات' },
  'Payslips': { en: 'Payslips', de: 'Lohnabrechnungen', ar: 'قسائم الرواتب' },
  'Payroll Reports': { en: 'Payroll Reports', de: 'Lohnberichte', ar: 'تقارير الرواتب' },
  'Salary Certificates': { en: 'Salary Certificates', de: 'Gehaltsbescheinigungen', ar: 'شهادات الراتب' },
  'Overtime Records': { en: 'Overtime Records', de: 'Überstundennachweise', ar: 'سجلات العمل الإضافي' },
  'Allowances & Deductions': { en: 'Allowances & Deductions', de: 'Zulagen & Abzüge', ar: 'البدلات والاستقطاعات' },
  'WPS / SIF Files': { en: 'WPS / SIF Files', de: 'WPS / SIF-Dateien', ar: 'ملفات WPS / SIF' },
  'Final Settlement': { en: 'Final Settlement', de: 'Endabrechnung', ar: 'التسوية النهائية' },
  'Others': { en: 'Others', de: 'Sonstiges', ar: 'أخرى' },
  'Payroll documents': { en: 'Payroll documents', de: 'Lohnabrechnungen', ar: 'مستندات الرواتب' },
  'Sick notes': { en: 'Sick notes', de: 'Krankmeldungen (AU)', ar: 'الإجازات المرضية' },
  'Timesheets': { en: 'Timesheets', de: 'Stundenzettel / Zeiterfassung', ar: 'جداول ساعات العمل' },
  'New employees': { en: 'New employees', de: 'Neue Mitarbeiter', ar: 'موظفون جدد' },
  'Departures': { en: 'Departures', de: 'Mitarbeiter-Austritte', ar: 'مغادرة العمل' },
  'Leave / time off': { en: 'Leave / time off', de: 'Urlaub / Abwesenheiten', ar: 'الإجازات والعطلات' },
  'Bank statements': { en: 'Bank statements', de: 'Kontoauszüge', ar: 'كشوف الحساب البنكي' },
  'Cash Statement': { en: 'Cash Statement', de: 'Kassenbericht / Barbelege', ar: 'كشف الصندوق / النقدية' },
  'Incoming invoices': { en: 'Incoming invoices', de: 'Eingangsrechnungen', ar: 'فواتير الشراء (الواردة)' },
  'Outgoing invoices': { en: 'Outgoing invoices', de: 'Ausgangsrechnungen', ar: 'فواتير المبيعات (الصادرة)' },
  'Cash receipts': { en: 'Cash receipts', de: 'Barbelege / Kassenbelege', ar: 'الإيصالات النقدية' },
  'Business meal receipts': { en: 'Business meal receipts', de: 'Bewirtungsbelege', ar: 'إيصالات الضيافة والعمل' },
  'Fuel receipts': { en: 'Fuel receipts', de: 'Tankbelege', ar: 'إيصالات الوقود' },
  'Letters from authorities': { en: 'Letters from authorities', de: 'Behördenschreiben / Bescheide', ar: 'خطابات الجهات الرسمية' },
  'Contracts / lease agreements': { en: 'Contracts / lease agreements', de: 'Verträge / Mietverträge', ar: 'العقود واتفاقيات الإيجار' },
  'Other documents': { en: 'Other documents', de: 'Sonstige Dokumente', ar: 'مستندات أخرى' },
  'Other': { en: 'Other', de: 'Sonstiges', ar: 'أخرى' },
};

function localizeOption(opt: string, lang: 'en' | 'de' | 'ar'): string {
  const trans = OPTION_TRANSLATIONS[opt];
  if (!trans) return opt;
  return trans[lang] || trans.en;
}

function localizeAreaTitle(areaId: UploadAreaId, lang: 'en' | 'de' | 'ar'): string {
  return AREA_TRANSLATIONS[areaId]?.title[lang] || AREA_TRANSLATIONS[areaId]?.title.en || areaId;
}

function localizeAreaDesc(areaId: UploadAreaId, lang: 'en' | 'de' | 'ar'): string {
  return AREA_TRANSLATIONS[areaId]?.description[lang] || AREA_TRANSLATIONS[areaId]?.description.en || '';
}

export const UPLOAD_AREAS: AreaDefinition[] = [
  {
    id: 'formation',
    title: 'Formation',
    isStorageOnly: true,
    description: 'One-time company setup, registry extracts, articles of association, and ID verification.',
    icon: Building2,
    options: [
      'ID card / Passport',
      'Business registration',
      'Commercial register extract',
      'Articles of association',
      'Tax number',
      'Bank details (IBAN)',
      'Social security documents',
      'BG / Company number',
      'Power of attorney (Vollmacht)',
      'Other',
    ],
  },
  {
    id: 'payroll',
    title: 'Payroll',
    isStorageOnly: true,
    description: 'Immediate notifications, new hires, sick notes, timesheets, changes, departures, and payslips.',
    icon: Users,
    options: [
      'Payslips',
      'Payroll Reports',
      'Salary Certificates',
      'Overtime Records',
      'Allowances & Deductions',
      'WPS / SIF Files',
      'Final Settlement',
      'Immediate notification (Sofortmeldung)',
      'New employee',
      'Sick notes',
      'Timesheets',
      'Pay / hours change',
      'Employee leaving',
      'Others',
    ],
  },
  {
    id: 'accounting',
    title: 'Accounting',
    isStorageOnly: false,
    description: 'Bank statements, cash statements, invoices, and receipts for bookkeeping.',
    icon: Receipt,
    options: [
      'Bank statements',
      'Cash Statement',
      'Incoming invoices',
      'Outgoing invoices',
      'Receipts & expense bills',
    ],
  },
  {
    id: 'correspondence',
    title: 'Correspondence',
    isStorageOnly: true,
    description: 'Letters, official notices from authorities, commercial contracts, and lease agreements.',
    icon: FolderOpen,
    options: [
      'Letters from authorities',
      'Contracts / lease agreements',
      'Other documents',
    ],
  },
];

export function optionToDemoCategory(area: UploadAreaId, option: string): DemoCategory {
  switch (option) {
    // Formation
    case 'ID card / Passport':
      return 'identity_document';
    case 'Business registration':
    case 'Articles of association':
    case 'Tax number':
    case 'Bank details (IBAN)':
      return 'company_formation';
    case 'Commercial register extract':
      return 'commercial_register';
    case 'Social security documents':
      return 'payroll';

    // Payroll
    case 'Payslips':
    case 'Payroll Reports':
    case 'Salary Certificates':
    case 'Allowances & Deductions':
    case 'WPS / SIF Files':
    case 'Final Settlement':
    case 'Payroll documents':
    case 'Pay / hours change':
    case 'Leave / time off':
      return 'payroll';
    case 'Overtime Records':
    case 'Timesheets':
      return 'timesheet';
    case 'Sick notes':
      return 'sick_note';
    case 'Immediate notification (Sofortmeldung)':
    case 'New employee':
    case 'New employees':
    case 'Employee leaving':
    case 'Departures':
      return 'employee_record';

    // Accounting
    case 'Bank statements':
      return 'bank_statement';
    case 'Cash Statement':
    case 'Cash statement':
    case 'Cash receipts':
      return 'cash_book';
    case 'Incoming invoices':
      return 'purchase_invoice';
    case 'Outgoing invoices':
      return 'sales_invoice';
    case 'Business meal receipts':
    case 'Fuel receipts':
      return 'receipt';

    // Correspondence
    case 'Letters from authorities':
      return 'correspondence';
    case 'Contracts / lease agreements':
      return 'contract';
    case 'Other documents':
      return 'other_correspondence';

    default:
      return 'other';
  }
}

interface QueuedFile {
  id: string;
  file: File;
  name: string;
  sizeBytes: number;
  format: string;
  area: UploadAreaId;
  selectedOption: string;
}

interface ClientUploadInterfaceProps {
  companyName?: string;
  selectedMonth?: string;
  selectedYear?: string;
  initialArea?: UploadAreaId;
  clientFolder?: string;
  onUploadSuccess?: (newDocs: Partial<DemoDocument>[]) => void;
  onGoToDashboard?: () => void;
  onGoToRegister?: (month?: string) => void;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function currentFinancialYear(): string {
  const now = new Date();
  const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
  return `${startYear}–${startYear + 1}`;
}

function monthsForFinancialYear(financialYear: string): string[] {
  const startYear = Number(financialYear.match(/^(\d{4})/)?.[1]);
  if (!Number.isFinite(startYear)) return [];
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(startYear, 3 + index, 1);
    return `${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`;
  });
}

export default function ClientUploadInterface({
  companyName = 'Your company',
  selectedMonth = `${MONTH_NAMES[new Date().getMonth()]} ${new Date().getFullYear()}`,
  selectedYear = currentFinancialYear(),
  initialArea = 'accounting',
  clientFolder,
  onUploadSuccess,
  onGoToDashboard,
  onGoToRegister,
}: ClientUploadInterfaceProps) {
  const portalLang = usePortalLanguage((state) => state.language) || 'en';
  const [targetMonth, setTargetMonth] = useState<string>(selectedMonth);
  const [selectedArea, setSelectedArea] = useState<UploadAreaId>(initialArea);
  const [selectedOption, setSelectedOption] = useState<string>(() => {
    const defaultDef = UPLOAD_AREAS.find((a) => a.id === initialArea) ?? UPLOAD_AREAS[2];
    return defaultDef.options[0] ?? 'Bank statements';
  });

  React.useEffect(() => {
    if (initialArea) {
      setSelectedArea(initialArea);
      const def = UPLOAD_AREAS.find((a) => a.id === initialArea);
      if (def?.options?.length) {
        setSelectedOption(def.options[0]);
      }
    }
  }, [initialArea]);
  const [queuedFiles, setQueuedFiles] = useState<QueuedFile[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadComplete, setUploadComplete] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [uploadedWarnings, setUploadedWarnings] = useState<Array<{ name: string; warning: string }>>([]);
  const [driveConnected, setDriveConnected] = useState<boolean | null>(null); // null = checking

  // Money-tracking structured fields for Bank statements & Cash Statement
  const [savedAccounts, setSavedAccounts] = useState<SavedBankAccount[]>([]);
  const [bankName, setBankName] = useState<string>('RAKBANK');
  const [bankNameOther, setBankNameOther] = useState<string>('');
  const [ibanInput, setIbanInput] = useState<string>('');
  const [accountNo, setAccountNo] = useState<string>('');
  const [cashMethod, setCashMethod] = useState<string>('Petty cash box');
  const [cashMethodOther, setCashMethodOther] = useState<string>('');
  const [custodian, setCustodian] = useState<string>('');
  const [stmtCurrency, setStmtCurrency] = useState<'AED' | 'USD' | 'EUR'>('AED');
  const [stmtMonth, setStmtMonth] = useState<string>(() => {
    const mIdx = MONTH_NAMES.findIndex((m) => selectedMonth.toLowerCase().includes(m.toLowerCase()));
    const mm = mIdx >= 0 ? String(mIdx + 1).padStart(2, '0') : '12';
    return `${selectedYear}-${mm}`;
  });
  const [openingBalance, setOpeningBalance] = useState<string>('');
  const [closingBalance, setClosingBalance] = useState<string>('');
  const [uploadedStatementSummary, setUploadedStatementSummary] = useState<MoneyStatementItem | null>(null);

  React.useEffect(() => {
    const mIdx = MONTH_NAMES.findIndex((m) => targetMonth.toLowerCase().includes(m.toLowerCase()));
    const mm = mIdx >= 0 ? String(mIdx + 1).padStart(2, '0') : '12';
    const yMatch = targetMonth.match(/\b(20\d{2})\b/);
    const yr = yMatch ? yMatch[1] : String(selectedYear);
    setStmtMonth(`${yr}-${mm}`);
  }, [targetMonth, selectedYear]);

  React.useEffect(() => {
    const sess = readDemoSession();
    const folder = clientFolder || sess?.clientFolder || '07_002_haris';
    fetchSavedBankAccounts(folder).then(setSavedAccounts).catch(() => setSavedAccounts([]));
  }, [clientFolder]);

  const isBankStmt = selectedArea === 'accounting' && selectedOption === 'Bank statements';
  const isCashStmt = selectedArea === 'accounting' && selectedOption === 'Cash Statement';
  const ibanValidation = validateIbanMod97(ibanInput);
  const effectiveBankName = bankName === 'Other' ? bankNameOther.trim() : bankName.trim();
  const effectiveCashMethod = cashMethod === 'Other' ? cashMethodOther.trim() : cashMethod.trim();
  const isValidNum = (v: string) => v.trim() !== '' && !Number.isNaN(Number(v.trim()));
  const isStatementFormValid = isBankStmt
    ? Boolean(effectiveBankName && ibanValidation.valid && stmtMonth && isValidNum(openingBalance) && isValidNum(closingBalance))
    : isCashStmt
      ? Boolean(effectiveCashMethod && custodian.trim() && stmtMonth && isValidNum(openingBalance) && isValidNum(closingBalance))
      : true;

  // Check Drive connection once on mount
  React.useEffect(() => {
    checkDriveStatus().then((s) => setDriveConnected(s.connected)).catch(() => setDriveConnected(false));
  }, []);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const currentAreaDef = UPLOAD_AREAS.find((a) => a.id === selectedArea) ?? UPLOAD_AREAS[2];
  const uploadMonths = monthsForFinancialYear(selectedYear);

  const handleAreaChange = (areaId: UploadAreaId) => {
    setSelectedArea(areaId);
    const areaDef = UPLOAD_AREAS.find((a) => a.id === areaId);
    if (areaDef && areaDef.options.length > 0) {
      setSelectedOption(areaDef.options[0]);
    }
  };

  const handleFilesAdded = (files: FileList | null) => {
    if (!isStatementFormValid) {
      setQueueError('Please complete all required statement fields above before adding files.');
      return;
    }
    if (!files || files.length === 0) return;
    setQueueError(null);
    const validItems: QueuedFile[] = [];
    const errs: string[] = [];

    Array.from(files).forEach((file) => {
      // 1. Min size limitation: 150 bytes (no maximum file size limit)
      if (file.size < 150) {
        errs.push(
          t3(
            portalLang,
            `"${file.name}" is empty or corrupted (under 150 bytes). Please choose a valid document.`,
            `"${file.name}" ist leer oder beschädigt (unter 150 Bytes). Bitte ein gültiges Dokument auswählen.`,
            `الملف "${file.name}" فارغ أو تالف. يرجى اختيار ملف صالح.`
          )
        );
        return;
      }

      // 3. Format limitation
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      if (!['pdf', 'png', 'jpg', 'jpeg', 'webp', 'xlsx', 'csv'].includes(ext)) {
        errs.push(
          t3(
            portalLang,
            `Format ".${ext}" is not supported for "${file.name}". Allowed: PDF, PNG, JPG, WEBP.`,
            `Format ".${ext}" wird für "${file.name}" nicht unterstützt. Erlaubt: PDF, PNG, JPG, WEBP.`,
            `صيغة الملف ".${ext}" غير مدعومة للملف "${file.name}". المسموح: PDF, PNG, JPG, WEBP.`
          )
        );
        return;
      }

      validItems.push({
        id: `upload-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        file,
        name: file.name,
        sizeBytes: file.size,
        format: ext.toUpperCase(),
        area: selectedArea,
        selectedOption,
      });
    });

    if (errs.length > 0) {
      setQueueError(errs.join(' '));
    }

    if (validItems.length > 0) {
      setQueuedFiles((prev) => [...prev, ...validItems]);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    handleFilesAdded(e.dataTransfer.files);
  };

  const removeFile = (id: string) => {
    setQueuedFiles((prev) => prev.filter((f) => f.id !== id));
  };

  const updateFileOption = (id: string, newOption: string) => {
    setQueuedFiles((prev) =>
      prev.map((f) => (f.id === id ? { ...f, selectedOption: newOption } : f))
    );
  };

  const startUpload = async () => {
    if (queuedFiles.length === 0) return;
    setUploading(true);
    setUploadProgress(15);
    setUploadedWarnings([]);

    // Smooth progress tick for ultra-responsive visual feedback
    const progressTimer = setInterval(() => {
      setUploadProgress((prev) => {
        if (prev < 90) {
          return prev + Math.max(1, Math.round((90 - prev) / 5));
        }
        return prev;
      });
    }, 120);

    const currentSession = readDemoSession();
    const targetFolder = clientFolder?.trim() || currentSession?.clientFolder?.trim() || '';
    if (!targetFolder) {
      clearInterval(progressTimer);
      setUploading(false);
      setUploadProgress(0);
      setQueueError('Your client storage folder is missing. Sign in again or contact FinTax support; this upload was not saved.');
      return;
    }

    let completedCount = 0;
    const warningsFound: Array<{ name: string; warning: string }> = [];

    try {
      const uploadPromises = queuedFiles.map(async (qf, i) => {
        let docId = `DOC-NEW-${Date.now()}-${i}`;
        let warningNotice: string | undefined = undefined;

        try {
          const backendCategory = qf.area === 'formation' ? 'Formation'
            : qf.area === 'payroll' ? 'Payroll'
              : qf.area === 'accounting' ? 'Accounting'
                : 'Correspondence';

          const parsedYearMatch = targetMonth.match(/\b(20\d{2})\b/);
          const uploadYear = parsedYearMatch ? Number(parsedYearMatch[1]) : undefined;
          const monthIdx = MONTH_NAMES.findIndex((m) => targetMonth.toLowerCase().includes(m.toLowerCase()));
          const uploadMonth = monthIdx >= 0 ? monthIdx + 1 : undefined;

          if (qf.area === 'accounting' && (qf.selectedOption === 'Bank statements' || qf.selectedOption === 'Cash Statement')) {
            const form = new FormData();
            form.append('file', qf.file);
            form.append('client_id', targetFolder);
            form.append('type', qf.selectedOption === 'Bank statements' ? 'bank' : 'cash');
            form.append('month', stmtMonth);
            form.append('currency', stmtCurrency);
            form.append('opening_balance', openingBalance.trim());
            form.append('closing_balance', closingBalance.trim());
            if (qf.selectedOption === 'Bank statements') {
              form.append('bank_name', effectiveBankName);
              form.append('iban', ibanValidation.normalized);
              form.append('account_no', accountNo.trim());
            } else {
              form.append('cash_method', effectiveCashMethod);
              form.append('custodian', custodian.trim());
            }
            const stmtRes = await uploadMoneyStatement(form);
            setUploadedStatementSummary(stmtRes);
            if (!stmtRes.drive_file_id) throw new Error('The storage service did not confirm the uploaded statement.');
            docId = stmtRes.drive_file_id;
            if (stmtRes.balance_status === 'mismatch') {
              const msg = `Balance mismatch: ${stmtRes.balance_diff} ${stmtRes.currency}`;
              warningNotice = msg;
              warningsFound.push({ name: qf.name, warning: msg });
            } else if (stmtRes.iban_mismatch) {
              const msg = `IBAN mismatch: typed ${stmtRes.iban}, file shows ${stmtRes.file_iban}`;
              warningNotice = msg;
              warningsFound.push({ name: qf.name, warning: msg });
            }
            // Refresh saved accounts
            fetchSavedBankAccounts(targetFolder).then(setSavedAccounts).catch(() => { });
          } else {
            const driveResult = await uploadAccountingDriveFile(
              qf.file,
              targetFolder,
              backendCategory,
              qf.selectedOption,
              { year: uploadYear, month: uploadMonth },
              { allowLocalFallback: false, createDemoOcrRecord: false },
            );
            if (!driveResult?.id) throw new Error('The storage service did not confirm the uploaded file.');
            docId = driveResult.id;
            if (driveResult?.warning) {
              warningNotice = driveResult.warning;
              warningsFound.push({ name: qf.name, warning: driveResult.warning });
            }
          }
        } catch (err) {
          const reason = err instanceof Error ? err.message : 'Storage service failed.';
          throw new Error(`${qf.name} was not saved to Google Drive: ${reason}`);
        }

        completedCount++;
        const targetPercent = Math.max(20, Math.round((completedCount / queuedFiles.length) * 96));
        setUploadProgress((prev) => Math.max(prev, targetPercent));

        const blobUrl = typeof URL !== 'undefined' ? URL.createObjectURL(qf.file) : undefined;

        return {
          id: docId,
          name: qf.name,
          clientId: currentSession?.email || targetFolder,
          folder: targetFolder,
          category: optionToDemoCategory(qf.area, qf.selectedOption),
          area: qf.area,
          documentType: qf.selectedOption,
          status: warningNotice ? ('rejected' as const) : ('processing' as const),
          sample: false,
          confidence: 0,
          createdAt: new Date().toISOString(),
          sizeBytes: qf.sizeBytes,
          file: qf.file,
          contentUrl: blobUrl,
          note: `${targetMonth} · ${qf.selectedOption}`,
          fields: {
            documentDate: '',
            counterparty: '',
            reference: '',
            description: warningNotice || qf.selectedOption,
            netAmount: '',
            vatRate: '',
            vatAmount: '',
            grossAmount: '',
            debitAccount: '',
            creditAccount: '',
          },
        } as Partial<DemoDocument>;
      });

      const uploadResults = await Promise.allSettled(uploadPromises);
      const generatedDocs = uploadResults.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []);
      const failedIndices = uploadResults.flatMap((result, index) => result.status === 'rejected' ? [index] : []);
      if (generatedDocs.length > 0) onUploadSuccess?.(generatedDocs);
      if (failedIndices.length > 0) {
        setQueuedFiles(failedIndices.map((index) => queuedFiles[index]));
        setQueueError(uploadResults
          .filter((result): result is PromiseRejectedResult => result.status === 'rejected')
          .map((result) => result.reason instanceof Error ? result.reason.message : 'A file could not be saved to Google Drive.')
          .join(' '));
        setUploadProgress(0);
        setUploading(false);
        setUploadComplete(false);
        return;
      }

      clearInterval(progressTimer);
      setUploadedWarnings(warningsFound);
      setUploadProgress(100);
      setUploading(false);
      setUploadComplete(true);
    } catch (err) {
      clearInterval(progressTimer);
      setUploading(false);
      setUploadProgress(0);
      setQueueError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
    }
  };

  useEffect(() => {
    if (!uploadComplete || uploadedWarnings.length > 0) return;
    const timer = window.setTimeout(() => {
      if (onGoToRegister) {
        onGoToRegister(targetMonth);
      } else if (onGoToDashboard) {
        onGoToDashboard();
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [uploadComplete, uploadedWarnings.length, onGoToRegister, onGoToDashboard, targetMonth]);

  const resetUpload = () => {
    setQueuedFiles([]);
    setUploadComplete(false);
    setUploadProgress(0);
    setQueueError(null);
    setUploadedWarnings([]);
    setUploadedStatementSummary(null);
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Drive connection warning banner */}
      {driveConnected === false && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 shadow-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" />
          <div>
            <span className="font-semibold">
              {t3(portalLang, 'Google Drive not connected', 'Google Drive nicht verbunden', 'Google Drive غير متصل')}
            </span>
            {' — '}
            {t3(
              portalLang,
              'Uploads require Google Drive. Reconnect and try again; files are not saved locally.',
              'Uploads erfordern Google Drive. Stellen Sie die Verbindung wieder her und versuchen Sie es erneut; Dateien werden nicht lokal gespeichert.',
              'يتطلب الرفع الاتصال بـ Google Drive. أعد الاتصال وحاول مرة أخرى؛ لا تُحفظ الملفات محلياً.'
            )}
          </div>
        </div>
      )}
      {/* Target Period Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-sm">
        <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          {onGoToDashboard && (
            <button
              type="button"
              onClick={onGoToDashboard}
              className="flex size-8 sm:size-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition shrink-0 mt-0.5 sm:mt-0"
              title={t3(portalLang, 'Back to Monthly Dashboard', 'Zurück zur Monatsübersicht', 'العودة إلى لوحة التحكم')}
            >
              <ArrowLeft className="size-4" />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-700">
                {t3(portalLang, 'Monthly Document Intake', 'Monatlicher Belegeingang', 'استلام المستندات الشهرية')}
              </span>
              <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-[10px] font-bold text-[#0B7F99]">
                {t3(portalLang, '4 Functional Areas', '4 Funktionsbereiche', '4 مجالات وظيفية')}
              </span>
            </div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 break-words leading-tight mt-0.5">
              {t3(portalLang, 'Upload for', 'Hochladen für', 'رفع لـ')} {companyName} — {localizeMonthName(targetMonth, portalLang)}
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 leading-relaxed line-clamp-2 sm:line-clamp-none mt-0.5">
              {t3(portalLang, 'Financial Year:', 'Wirtschaftsjahr:', 'السنة المالية:')} {selectedYear} · {t3(portalLang, 'Organized by functional area in your document register', 'Organisiert nach Funktionsbereich in Ihrem Belegregister', 'منظمة حسب المجال الوظيفي في سجل المستندات')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
          <div className="col-span-2 sm:col-span-1 sm:flex-initial min-w-0">
            <label htmlFor="upload-target-month-select" className="sr-only">Target Month</label>
            <select
              id="upload-target-month-select"
              value={targetMonth}
              onChange={(e) => setTargetMonth(e.target.value)}
              className="h-10 sm:h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 focus:border-[#0B7F99] focus:ring-1 focus:ring-[#0B7F99] focus:outline-none cursor-pointer"
            >
              {uploadMonths.map((m) => (
                <option key={m} value={m}>{localizeMonthName(m, portalLang)}</option>
              ))}
            </select>
          </div>
          {onGoToRegister && (
            <button
              type="button"
              onClick={() => onGoToRegister(targetMonth)}
              className="min-w-0 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2 sm:px-3 h-10 sm:h-9 text-xs font-bold text-slate-700 hover:bg-slate-100 transition shadow-xs"
            >
              <FolderOpen className="size-3.5 text-slate-500" />
              <span className="truncate">{t3(portalLang, 'Register', 'Belegregister', 'السجل')}</span>
            </button>
          )}
          {onGoToDashboard && (
            <button
              type="button"
              onClick={onGoToDashboard}
              className="hidden sm:flex min-w-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2 sm:px-3 h-10 sm:h-9 text-xs font-bold text-slate-700 hover:bg-slate-100 transition shadow-xs"
            >
              <Calendar className="size-3.5 text-slate-500" />
              <span>{t3(portalLang, 'Monthly', 'Monat', 'شهري')}</span>
            </button>
          )}
        </div>
      </div>

      {uploadComplete ? (
        uploadedWarnings.length > 0 ? (
          /* Action Required: Re-upload Needed due to Missing Fields or Low Quality */
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl border-2 border-rose-300 bg-white p-5 sm:p-6 shadow-md text-left max-w-2xl mx-auto space-y-4"
          >
            <div className="flex items-center gap-3">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-700 ring-4 ring-rose-50">
                <AlertTriangle className="size-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {t3(portalLang, 'Action Required: Re-upload Needed', 'Handlung erforderlich: Neuer Upload nötig', 'مطلوب إجراء: يلزم إعادة الرفع')}
                </h3>
                <p className="text-xs text-rose-700 font-medium">
                  {t3(
                    portalLang,
                    'One or more uploaded files need attention. See the missing details below and re-upload.',
                    'Eine oder mehrere hochgeladene Dateien erfordern Ihre Aufmerksamkeit. Siehe fehlende Angaben unten.',
                    'ملف واحد أو أكثر يحتاج إلى انتباهك. راجع التفاصيل الناقصة أدناه وأعد الرفع.'
                  )}
                </p>
              </div>
            </div>

            {/* List of Flagged Documents */}
            <div className="space-y-2 pt-1">
              {uploadedWarnings.map((uw, idx) => (
                <div key={idx} className="rounded-xl border border-rose-200 bg-rose-50/60 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 truncate max-w-[280px]">{uw.name}</span>
                    <span className="rounded bg-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-900">
                      {t3(portalLang, 'Re-upload Required', 'Neuer Upload nötig', 'مطلوب إعادة الرفع')}
                    </span>
                  </div>
                  <p className="text-rose-800 leading-relaxed text-[11px] font-mono">{uw.warning}</p>
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 space-y-1">
              <p className="font-bold text-slate-800">
                {t3(portalLang, 'Tips for Successful Extraction:', 'Tipps für erfolgreiche Beleg-Erkennung:', 'نصائح لنجاح استخراج البيانات:')}
              </p>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600">
                <li>{t3(portalLang, 'Minimum 300 DPI resolution, good contrast, and flat angle', 'Mindestens 300 DPI, hoher Kontrast und flacher Winkel', 'دقة لا تقل عن 300 نقطة/بوصة، تباين جيد، وزاوية مستوية')}</li>
                <li>{t3(portalLang, 'Ensure Vendor Name, Date, Invoice #, and Gross Total are clearly visible', 'Ausstellername, Belegdatum, Rechnungs-Nr. und Gesamtbetrag müssen deutlich sichtbar sein', 'تأكد من وضوح اسم المصدر، التاريخ، رقم الفاتورة، والمبلغ الإجمالي')}</li>
                <li>{t3(portalLang, 'Avoid shadows, blur, or glare on paper receipts', 'Schatten, Unschärfe und Reflexionen auf Belegen vermeiden', 'تجنب الظلال أو التمويه أو الانعكاسات على الإيصالات')}</li>
              </ul>
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <Button
                variant="primary"
                size="sm"
                onClick={resetUpload}
                className="w-full sm:w-auto min-h-11 sm:min-h-9 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs"
                icon={<RefreshCw className="size-3.5" />}
              >
                {t3(portalLang, 'Re-upload Clear Copy Now', 'Jetzt klare Kopie hochladen', 'إعادة رفع نسخة واضحة الآن')}
              </Button>
              {onGoToRegister && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onGoToRegister(targetMonth)}
                  className="w-full sm:w-auto min-h-11 sm:min-h-9 rounded-xl text-xs text-slate-700"
                  icon={<FolderOpen className="size-3.5" />}
                >
                  {t3(portalLang, 'View Register', 'Zum Register', 'عرض السجل')}
                </Button>
              )}
            </div>
          </motion.div>
        ) : (
          /* Customer-Facing 5-Step Confirmation Screen */
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm text-center max-w-2xl mx-auto space-y-6"
          >
            <div className="flex size-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 mx-auto ring-4 ring-emerald-50">
              <CheckCircle2 className="size-8" />
            </div>

            <div>
              <h3 className="text-lg font-bold text-slate-900">
                {t3(portalLang, 'Documents uploaded successfully', 'Dokumente erfolgreich hochgeladen', 'تم رفع المستندات بنجاح')}
              </h3>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">
                {t3(portalLang, 'Your documents have been received and queued for review. Opening your Document Register...', 'Ihre Dokumente wurden empfangen und zur Prüfung eingereiht. Belegregister wird geöffnet...', 'تم استلام مستنداتك وإدراجها للمراجعة. جارٍ الانتقال إلى سجل المستندات...')}
              </p>
            </div>

            {uploadedStatementSummary && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-left text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">
                    {uploadedStatementSummary.type === 'bank'
                      ? `${uploadedStatementSummary.bank_name} · ${uploadedStatementSummary.iban}`
                      : `${uploadedStatementSummary.cash_method} · ${uploadedStatementSummary.custodian}`}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${uploadedStatementSummary.status === 'Verified'
                      ? 'bg-emerald-100 text-emerald-800'
                      : uploadedStatementSummary.status === 'Needs attention'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-sky-100 text-sky-800'
                      }`}
                  >
                    {uploadedStatementSummary.status}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
                  <div><span className="text-slate-500 block">Opening</span><strong>{uploadedStatementSummary.opening_balance} {uploadedStatementSummary.currency}</strong></div>
                  <div><span className="text-slate-500 block">Total In</span><strong className="text-emerald-700">+{uploadedStatementSummary.total_in}</strong></div>
                  <div><span className="text-slate-500 block">Total Out</span><strong className="text-rose-700">-{uploadedStatementSummary.total_out}</strong></div>
                  <div><span className="text-slate-500 block">Closing</span><strong>{uploadedStatementSummary.closing_balance} {uploadedStatementSummary.currency}</strong></div>
                </div>
                {uploadedStatementSummary.transactions_count !== undefined && (
                  <p className="text-[11px] text-slate-600">
                    Extracted {uploadedStatementSummary.transactions_count} transaction(s) · Balance check: <strong>{uploadedStatementSummary.balance_status}</strong>
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-center gap-2.5 sm:gap-3 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={resetUpload}
                className="w-full sm:w-auto min-h-11 sm:min-h-9 rounded-xl text-xs"
                icon={<UploadCloud className="size-4" />}
              >
                {t3(portalLang, 'Upload Additional Files', 'Weitere Dateien hochladen', 'رفع ملفات إضافية')}
              </Button>
              {onGoToRegister && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onGoToRegister(targetMonth)}
                  className="w-full sm:w-auto min-h-11 sm:min-h-9 rounded-xl text-xs text-sky-800 border-sky-200 hover:bg-sky-50 font-bold"
                  icon={<FolderOpen className="size-4" />}
                >
                  {t3(portalLang, 'View in Document Register', 'Im Belegregister ansehen', 'عرض في سجل المستندات')}
                </Button>
              )}
              {onGoToDashboard && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={onGoToDashboard}
                  className="w-full sm:w-auto min-h-11 sm:min-h-9 bg-[#0B7F99] text-white hover:bg-[#096B82] rounded-xl text-xs font-bold"
                  icon={<ArrowRight className="size-4" />}
                >
                  {t3(portalLang, 'Go to Monthly Dashboard', 'Zur Monatsübersicht', 'الانتقال للوحة الشهرية')}
                </Button>
              )}
            </div>
          </motion.div>
        )
      ) : (
        /* Upload Form */
        <div className="space-y-6">
          {/* STEP 1: CHOOSE A DOCUMENT AREA */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-800">
                {t3(portalLang, '1. Choose a Document Area', '1. Belegbereich auswählen', '1. اختر مجال المستند')}
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 pt-0.5">
              {UPLOAD_AREAS.map((area) => {
                const Icon = area.icon;
                const isSelected = selectedArea === area.id;

                return (
                  <button
                    key={area.id}
                    type="button"
                    onClick={() => handleAreaChange(area.id)}
                    className={`flex min-w-0 flex-col text-left rounded-2xl p-3 sm:p-4 transition-all cursor-pointer touch-manipulation active:scale-[0.98] ${isSelected
                      ? 'border-2 border-[#1E88E5] bg-[#F4F9FF] shadow-sm ring-1 ring-[#1E88E5]/30'
                      : 'border border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60 shadow-xs'
                      }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-2.5">
                      <span
                        className={`flex size-8 sm:size-9 items-center justify-center rounded-xl transition ${isSelected ? 'bg-[#0B7F99] text-white shadow-xs' : 'bg-slate-100 text-slate-500'
                          }`}
                      >
                        <Icon className="size-4 sm:size-4.5" />
                      </span>
                      {isSelected ? (
                        <span className="flex size-5 sm:size-6 items-center justify-center rounded-full bg-[#0B7F99] text-white shrink-0 shadow-xs">
                          <Check className="size-3 sm:size-3.5 stroke-[3]" />
                        </span>
                      ) : (
                        <span className="size-5 sm:size-6" />
                      )}
                    </div>
                    <div>
                      <h4 className="text-xs sm:text-base font-bold text-slate-900 leading-tight">
                        {localizeAreaTitle(area.id, portalLang)}
                      </h4>
                      <p className="mt-1 text-[11px] sm:text-xs text-slate-500 leading-relaxed line-clamp-2 sm:line-clamp-none">
                        {localizeAreaDesc(area.id, portalLang)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* STEP 2: TYPE OF DOCUMENTS / OPTIONS */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-xs space-y-3">
            <div className="border-b border-slate-100 pb-2.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-800">
                {t3(portalLang, '2. Type of Documents', '2. Dokumenttyp', '2. نوع المستند')} ({localizeAreaTitle(currentAreaDef.id, portalLang).toUpperCase()})
              </label>
              <p className="text-xs text-slate-500 mt-0.5">
                {t3(portalLang, 'Select the document type for this upload batch', 'Wählen Sie den Belegtyp für diesen Upload-Stapel', 'حدد نوع المستند لهذه المجموعة')}
              </p>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-0.5">
              {currentAreaDef.options.map((option) => {
                const isSelected = selectedOption === option;

                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setSelectedOption(option)}
                    title={option}
                    className={`group flex min-w-0 items-center justify-between gap-1.5 rounded-xl border p-2 sm:p-3 text-left transition-all cursor-pointer min-h-[48px] touch-manipulation active:scale-[0.98] ${isSelected
                      ? 'border-2 border-[#1E88E5] bg-white text-slate-900 font-bold shadow-xs'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50/70'
                      }`}
                  >
                    <span className={`min-w-0 text-[11px] sm:text-sm leading-tight break-words ${isSelected ? 'font-bold text-slate-900' : 'font-medium text-slate-700'}`}>
                      {localizeOption(option, portalLang)}
                    </span>
                    <span
                      className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-all ${isSelected
                        ? 'border-[#1E88E5] bg-transparent'
                        : 'border-slate-200 bg-transparent group-hover:border-slate-300'
                        }`}
                    >
                      {isSelected && <span className="size-2 rounded-full bg-[#1E88E5]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3-STEP STATEMENT WIZARD FOR BANK & CASH STATEMENTS */}
          {(isBankStmt || isCashStmt) ? (
            <StatementUploadWizard
              clientFolder={clientFolder || readDemoSession()?.clientFolder || '07_002_haris'}
              stmtType={isBankStmt ? 'bank' : 'cash'}
              defaultMonth={stmtMonth}
              uploadedBy={readDemoSession()?.email || 'client@fintax.demo'}
              onCompleted={(stmt) => {
                const docTypeLabel = stmt.type === 'bank' ? 'Bank statements' : 'Cash Statement';
                onUploadSuccess?.([
                  {
                    id: stmt.drive_file_id || stmt.id,
                    name: stmt.filename,
                    clientId: readDemoSession()?.email || 'client@fintax.demo',
                    folder: stmt.client_id,
                    category: stmt.type === 'bank' ? 'bank_statement' : 'cash_book',
                    area: 'accounting',
                    documentType: docTypeLabel,
                    status: stmt.status === 'Needs attention' ? 'rejected' : 'processing',
                    sample: false,
                    confidence: 0.98,
                    createdAt: new Date().toISOString(),
                    sizeBytes: 0,
                    note: `${stmt.month} · ${docTypeLabel}`,
                    fields: {
                      documentDate: stmt.period_to || `${stmt.month}-01`,
                      counterparty: stmt.bank_name || stmt.custodian || '',
                      reference: stmt.iban || stmt.cash_method || '',
                      description: `${docTypeLabel} · ${stmt.currency} (${stmt.balance_status})`,
                      netAmount: '',
                      vatRate: '',
                      vatAmount: '',
                      grossAmount: stmt.closing_balance || '0.00',
                      debitAccount: '',
                      creditAccount: '',
                    },
                  },
                ]);
              }}
            />
          ) : (
            <>
              {/* STEP 3: DRAG & DROP UPLOAD ZONE */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                  {t3(portalLang, '3. Choose Files or Drop Them Here', '3. Dateien auswählen oder hier ablegen', '3. اختر الملفات أو اسحبها هنا')}
                </label>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (isStatementFormValid) setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    if (!isStatementFormValid) {
                      setQueueError('Complete all required statement fields above before dropping files.');
                      return;
                    }
                    handleDrop(e);
                  }}
                  onClick={() => {
                    if (!isStatementFormValid) {
                      setQueueError('Complete all required statement fields above before selecting files.');
                      return;
                    }
                    fileInputRef.current?.click();
                  }}
                  aria-disabled={!isStatementFormValid}
                  className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 sm:p-8 text-center transition-all touch-manipulation ${!isStatementFormValid
                    ? 'border-slate-200 bg-slate-100/80 opacity-60 cursor-not-allowed'
                    : dragOver
                      ? 'border-sky-500 bg-sky-50/70 scale-[0.99] cursor-pointer'
                      : 'border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50/50 shadow-sm cursor-pointer active:scale-[0.99]'
                    }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    className="hidden"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.csv"
                    onChange={(e) => handleFilesAdded(e.target.files)}
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => handleFilesAdded(e.target.files)}
                  />
                  <div className="flex size-11 sm:size-14 items-center justify-center rounded-2xl bg-sky-50 text-sky-700 mb-2 sm:mb-3 ring-4 ring-sky-100/70">
                    <UploadCloud className="size-5 sm:size-7" />
                  </div>
                  <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                    {t3(portalLang, 'Tap to choose files', 'Tippen zum Auswählen', 'انقر لاختيار الملفات')} <span className="font-normal text-slate-500 hidden sm:inline">{t3(portalLang, 'or drop them here', 'oder hier ablegen', 'أو اسحبها هنا')}</span>
                  </h4>
                  <p className="mt-1 text-[11px] sm:text-xs text-slate-500 max-w-md">
                    {t3(portalLang, 'PDF, PNG, JPG, WEBP · Min 300 DPI recommended for OCR extraction', 'PDF, PNG, JPG, WEBP · Mindestens 300 DPI für OCR-Erkennung empfohlen', 'PDF، PNG، JPG، WEBP · يوصى بدقة 300 نقطة/بوصة لاستخراج OCR')}
                  </p>
                  <div className="mt-2.5 flex items-center gap-2">
                    <span className="rounded-lg bg-sky-50 border border-sky-200 px-2.5 py-1 text-[11px] font-semibold text-sky-800 break-words text-center">
                      {t3(portalLang, 'Tagging as:', 'Kategorisierung als:', 'التصنيف كـ:')}{' '}
                      <span className="font-bold text-sky-900">{localizeAreaTitle(currentAreaDef.id, portalLang)}</span> &rarr;{' '}
                      <span className="font-bold text-sky-900">{localizeOption(selectedOption, portalLang)}</span>
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-center gap-2 sm:hidden" onClick={(e) => e.stopPropagation()}>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-xl bg-[#0B7F99] text-white text-xs h-9"
                      icon={<UploadCloud className="size-3.5" />}
                    >
                      {t3(portalLang, 'Browse Files', 'Dateien durchsuchen', 'استعراض الملفات')}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => cameraInputRef.current?.click()}
                      className="rounded-xl border-slate-300 text-slate-700 text-xs h-9"
                      icon={<Camera className="size-3.5 text-[#0B7F99]" />}
                    >
                      {t3(portalLang, 'Camera Scan', 'Kamera-Scan', 'مسح بالكاميرا')}
                    </Button>
                  </div>
                </div>
              </div>

              {/* PRE-UPLOAD LIMITATION & QUALITY NOTICES */}
              {queueError && (
                <div className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-4 text-xs text-rose-800 flex items-start gap-3 shadow-xs">
                  <AlertTriangle className="size-5 text-rose-600 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <span className="font-bold block text-rose-950 mb-0.5">
                      {t3(portalLang, 'File Upload Limitation Warning:', 'Upload-Einschränkung:', 'تنبيه قيود الرفع:')}
                    </span>
                    <span className="leading-relaxed">{queueError}</span>
                  </div>
                </div>
              )}

              {/* STEP 4: SELECTED FILES QUEUE */}
              {queuedFiles.length > 0 && (
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      {t3(portalLang, 'Ready to Upload', 'Bereit zum Upload', 'جاهز للرفع')} ({queuedFiles.length} {queuedFiles.length > 1 ? t3(portalLang, 'files', 'Dateien', 'ملفات') : t3(portalLang, 'file', 'Datei', 'ملف')})
                    </span>
                    <button
                      type="button"
                      onClick={() => setQueuedFiles([])}
                      className="text-xs text-rose-600 hover:text-rose-700 font-semibold"
                    >
                      {t3(portalLang, 'Clear All', 'Alle entfernen', 'مسح الكل')}
                    </button>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    {queuedFiles.map((qf) => {
                      const areaDef = UPLOAD_AREAS.find((a) => a.id === qf.area) ?? UPLOAD_AREAS[0];

                      return (
                        <div
                          key={qf.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3 shadow-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-[10px] font-bold text-slate-700 uppercase">
                              {qf.format}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-slate-900 truncate">{qf.name}</p>
                              <div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-500">
                                <span>{(qf.sizeBytes / 1024).toFixed(1)} KB</span>
                                <span>·</span>
                                <select
                                  value={qf.selectedOption}
                                  onChange={(e) => updateFileOption(qf.id, e.target.value)}
                                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700"
                                >
                                  {areaDef.options.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {localizeOption(opt, portalLang)}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => removeFile(qf.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                            title={t3(portalLang, 'Remove file before submission', 'Datei vor dem Einreichen entfernen', 'إزالة الملف قبل الإرسال')}
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* Upload Progress UI */}
                  {uploading && (
                    <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4 space-y-2">
                      <div className="flex justify-between text-xs font-bold text-sky-900">
                        <span>{t3(portalLang, 'Uploading and queuing files for processing...', 'Dateien werden hochgeladen und zur Verarbeitung eingereiht...', 'جارٍ رفع الملفات وإدراجها للمعالجة...')}</span>
                        <span>{uploadProgress}%</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-sky-200">
                        <div
                          className="h-full bg-sky-600 transition-all duration-300"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Submit Button */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-2">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={uploading}
                      onClick={startUpload}
                      className="w-full sm:w-auto bg-[#0B7F99] text-white hover:bg-[#096B82] rounded-xl px-5 h-11 sm:h-10 text-sm font-bold shadow-md"
                      icon={<UploadCloud className="size-4" />}
                    >
                      {uploading
                        ? t3(portalLang, 'Processing Upload...', 'Upload wird verarbeitet...', 'جارٍ معالجة الرفع...')
                        : `${t3(portalLang, 'Upload & Submit', 'Hochladen & Einreichen', 'رفع وإرسال')} ${queuedFiles.length} ${queuedFiles.length > 1 ? t3(portalLang, 'Files', 'Dateien', 'ملفات') : t3(portalLang, 'File', 'Datei', 'ملف')}`}
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
