'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Bell,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  FileText,
  HeartPulse,
  Keyboard,
  Lock,
  LogOut,
  Save,
  ScanLine,
  Send,
  Sparkles,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { t3 } from '../../clientPageUtils';
import { resolveClientUploadPeriod } from '../../domain/clientDocumentArea';
import AreaDocumentPage from './AreaDocumentPage';
import type { ClientAreaPageProps } from './types';
import { uploadAccountingDriveFile } from '@/services/driveFiles';
import { useCreateClientAreaRecord } from '../../api/clientAreaQueries';
import type { JsonObject } from '../../api/clientAreaApi';

// --- Domain Types ---

type PayrollScreen = 'home' | 'choose' | 'immediate' | 'flow' | 'ts' | 'employee_detail';
type EntryMode = 'upload' | 'type';
type EmployeeStatus = 'active' | 'draft' | 'data_missing' | 'in_review' | 'left';
type GenderOption = 'male' | 'female' | 'diverse' | 'unspecified';

interface EmployeeRecord {
  id: string;
  firstName: string;
  lastName: string;
  birthName: string;
  dob: string;
  placeOfBirth: string;
  gender: GenderOption;
  nationality: string;
  street: string;
  postcode: string;
  city: string;
  phone: string;
  email: string;
  roleTitle: string;
  employmentType: string;
  monthlyGrossEur: number;
  startDate: string;
  ssn: string;
  taxId: string;
  iban: string;
  healthInsurance: string;
  workPermitNumber?: string;
  status: EmployeeStatus;
  savedStepIndex?: number;
  isTransitionRange?: boolean;
  leaveDate?: string;
  sickNotesCount?: number;
  ocrTaggedFields?: string[];
}

interface WizardStepMeta {
  id: string;
  titleEn: string;
  titleDe: string;
  titleAr: string;
}

// --- Seed Data (Muster Gastro GmbH) ---

const INITIAL_EMPLOYEES: EmployeeRecord[] = [
  {
    id: 'emp-1',
    firstName: 'Emre',
    lastName: 'Yılmaz',
    birthName: 'Yılmaz',
    dob: '1991-04-18',
    placeOfBirth: 'Izmir',
    gender: 'male',
    nationality: 'Germany',
    street: 'Marktstraße 14',
    postcode: '63450',
    city: 'Hanau',
    phone: '0151 8899112',
    email: 'emre.yilmaz@example.de',
    roleTitle: 'Koch',
    employmentType: 'Full-time',
    monthlyGrossEur: 3100,
    startDate: '2025-03-01',
    ssn: '65 180491 Y 012',
    taxId: '44 819 203 511',
    iban: 'DE89 3704 0044 0532 0130 00',
    healthInsurance: 'TK (Techniker Krankenkasse)',
    status: 'active',
    sickNotesCount: 0,
  },
  {
    id: 'emp-2',
    firstName: 'Sara',
    lastName: 'Ahmadi',
    birthName: 'Ahmadi',
    dob: '1995-09-22',
    placeOfBirth: 'Tehran',
    gender: 'female',
    nationality: 'Germany',
    street: 'Lindenallee 4',
    postcode: '63452',
    city: 'Hanau',
    phone: '0176 4412098',
    email: 'sara.ahmadi@example.de',
    roleTitle: 'Service',
    employmentType: 'Part-time',
    monthlyGrossEur: 1250, // Midijob Transition Range (€603.01 – €2,000)
    startDate: '2025-08-15',
    ssn: '12 220995 A 044',
    taxId: '71 304 992 108',
    iban: 'DE44 5001 0517 5407 3249 31',
    healthInsurance: 'AOK Hessen',
    status: 'active',
    isTransitionRange: true,
    sickNotesCount: 1,
  },
  {
    id: 'emp-3',
    firstName: 'Murat',
    lastName: 'Kaya',
    birthName: 'Kaya',
    dob: '2001-11-03',
    placeOfBirth: 'Frankfurt am Main',
    gender: 'male',
    nationality: 'Germany',
    street: 'Bachstraße 19',
    postcode: '63450',
    city: 'Hanau',
    phone: '0160 7723104',
    email: 'murat.kaya@example.de',
    roleTitle: 'Aushilfe',
    employmentType: 'Mini-job up to €603',
    monthlyGrossEur: 556,
    startDate: '2026-01-10',
    ssn: '48 031101 K 019',
    taxId: '92 511 048 332',
    iban: 'DE12 1001 1001 2624 9183 02',
    healthInsurance: 'Minijob-Zentrale',
    status: 'active',
    sickNotesCount: 0,
  },
  {
    id: 'emp-4',
    firstName: 'Lena',
    lastName: 'Weber',
    birthName: 'Weber',
    dob: '1998-02-14',
    placeOfBirth: 'Offenbach',
    gender: 'female',
    nationality: 'Germany',
    street: 'Gartenweg 8',
    postcode: '63065',
    city: 'Offenbach',
    phone: '0152 3309812',
    email: 'lena.weber@example.de',
    roleTitle: 'Service',
    employmentType: 'Part-time',
    monthlyGrossEur: 1400,
    startDate: '2026-12-01',
    ssn: '',
    taxId: '',
    iban: '',
    healthInsurance: 'Barmer',
    status: 'draft',
    savedStepIndex: 1,
  },
  {
    id: 'emp-5',
    firstName: 'Tomasz',
    lastName: 'Nowak',
    birthName: 'Nowak',
    dob: '1988-07-30',
    placeOfBirth: 'Warsaw',
    gender: 'male',
    nationality: 'Poland',
    street: 'Ringstraße 22',
    postcode: '63454',
    city: 'Hanau',
    phone: '0171 9901234',
    email: 't.nowak@example.de',
    roleTitle: 'Küchenhilfe',
    employmentType: 'Full-time',
    monthlyGrossEur: 2650,
    startDate: '2024-05-01',
    ssn: '29 300788 N 007',
    taxId: '51 209 884 119',
    iban: 'DE71 5007 0010 0928 3710 00',
    healthInsurance: 'DAK-Gesundheit',
    status: 'left',
    leaveDate: '2026-09-30',
  },
];

const EU_EEA_SWISS_COUNTRIES = [
  'Germany',
  'Austria',
  'Switzerland',
  'France',
  'Italy',
  'Spain',
  'Poland',
  'Netherlands',
  'Romania',
  'Greece',
  'Croatia',
  'Bulgaria',
];

function isTransitionRangePay(grossEur: number): boolean {
  return grossEur > 603 && grossEur <= 2000;
}

function getInitials(first: string, last: string): string {
  return `${first.trim()[0] || ''}${last.trim()[0] || ''}`.toUpperCase() || 'MA';
}

// --- Main Component ---

export default function PayrollAreaPage(props: ClientAreaPageProps) {
  const { lang } = props;

  // Company context (Industry controls Immediate Notification / Sofortmeldung visibility)
  const companyName = '';
  const requiresImmediateNotification = true; // Gastronomy / Hospitality requires Sofortmeldung

  // Screen & Directory State
  const [screen, setScreen] = useState<PayrollScreen>('home');
  const [teamTab, setTeamTab] = useState<'active' | 'left'>('active');
  const [actionOpen, setActionOpen] = useState<boolean>(false);
  const [showArchiveDrawer, setShowArchiveDrawer] = useState<boolean>(false);
  const storageKey = `fintax_payroll_employees_${props.clientKey || 'default'}`;
  const [employees, setEmployees] = useState<EmployeeRecord[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(`fintax_payroll_employees_${props.clientKey || 'default'}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage read errors
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(employees));
    } catch {
      // Ignore storage write errors
    }
  }, [employees, storageKey]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('emp-1');
  const [toastBanner, setToastBanner] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<{ id: string; message: string; time: string }[]>([]);
  const createPayrollRecord = useCreateClientAreaRecord('lohn');

  // Employee Detail Actions State (Sick note, Pay change, Leaving)
  const [activeSubAction, setActiveSubAction] = useState<'none' | 'sick' | 'pay' | 'leave'>('none');
  const [sickFromDate, setSickFromDate] = useState('');
  const [sickToDate, setSickToDate] = useState('');
  const [newGrossPay, setNewGrossPay] = useState('');
  const [leavingDateInput, setLeavingDateInput] = useState('');

  // Onboarding Wizard State ('choose' -> 'immediate' | 'flow')
  const [entryMode, setEntryMode] = useState<EntryMode>('upload');
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [stepErrors, setStepErrors] = useState<Record<string, string>>({});
  const [wizDocs, setWizDocs] = useState<File[]>([]);
  const [ocrPrefilledKeys, setOcrPrefilledKeys] = useState<Set<string>>(new Set());

  // Immediate Notification Quick Form State
  const [immFirstName, setImmFirstName] = useState('');
  const [immLastName, setImmLastName] = useState('');
  const [immStartDate, setImmStartDate] = useState('2026-12-10');
  const [immSsn, setImmSsn] = useState('');
  const [immError, setImmError] = useState<string | null>(null);

  // Full Onboarding Form State (10-step structure, conditional Work Permit step)
  const [wizForm, setWizForm] = useState({
    firstName: '',
    lastName: '',
    birthName: '',
    dob: '',
    placeOfBirth: '',
    gender: 'unspecified' as GenderOption,
    nationality: '',
    street: '',
    postcode: '',
    city: '',
    phone: '',
    email: '',
    workPermitNumber: '',
    workPermitExpiry: '',
    roleTitle: '',
    employmentType: 'Full-time',
    startDate: '',
    monthlyGrossEur: '',
    taxId: '',
    taxClass: 'I',
    ssn: '',
    healthInsurance: '',
    iban: '',
  });

  // Timesheets Screen State ('ts')
  const [tsMonth, setTsMonth] = useState<'2026-10' | '2026-11'>('2026-11');
  const [tsMode, setTsMode] = useState<'file' | 'hours'>('hours');
  const [tsHoursMap, setTsHoursMap] = useState<Record<string, string>>({});
  const [tsFile, setTsFile] = useState<File | null>(null);
  const [tsUploading, setTsUploading] = useState(false);
  const [tsSubmittedMonths, setTsSubmittedMonths] = useState<Record<string, boolean>>({});
  const [tsError, setTsError] = useState<string | null>(null);

  // --- Computed Team Lists & Action Needed ---

  const activeTeam = useMemo(
    () => employees.filter((e) => e.status !== 'left'),
    [employees],
  );
  const leftTeam = useMemo(
    () => employees.filter((e) => e.status === 'left'),
    [employees],
  );

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === selectedEmployeeId) || activeTeam[0],
    [employees, selectedEmployeeId, activeTeam],
  );

  // Dynamic Wizard Steps (Nationality outside EU/EEA/Switzerland adds Work Permit step)
  const needsWorkPermit = !EU_EEA_SWISS_COUNTRIES.includes(wizForm.nationality);

  const wizardSteps: WizardStepMeta[] = useMemo(() => {
    const base: WizardStepMeta[] = [
      { id: 'personal', titleEn: 'Personal details', titleDe: 'Persönliche Daten', titleAr: 'البيانات الشخصية' },
      { id: 'address', titleEn: 'Address & contact', titleDe: 'Adresse & Kontakt', titleAr: 'العنوان والتواصل' },
      ...(needsWorkPermit
        ? [{ id: 'permit', titleEn: 'Work permit', titleDe: 'Arbeitserlaubnis', titleAr: 'تصريح العمل' }]
        : []),
      { id: 'job', titleEn: 'Employment & hours', titleDe: 'Beschäftigung', titleAr: 'بيانات العمل' },
      { id: 'pay', titleEn: 'Compensation', titleDe: 'Vergütung', titleAr: 'الراتب' },
      { id: 'tax', titleEn: 'Tax details', titleDe: 'Steuerdaten', titleAr: 'البيانات الضريبية' },
      { id: 'social', titleEn: 'Social security', titleDe: 'Sozialversicherung', titleAr: 'التأمين الاجتماعي' },
      { id: 'bank', titleEn: 'Bank account', titleDe: 'Bankverbindung', titleAr: 'الحساب البنكي' },
      { id: 'docs', titleEn: 'Documents', titleDe: 'Unterlagen', titleAr: 'المستندات' },
      { id: 'review', titleEn: 'Review & send', titleDe: 'Prüfen & senden', titleAr: 'المراجعة والإرسال' },
    ];
    return base;
  }, [needsWorkPermit]);

  // Action Needed Items: Drafts, Data missing (after immediate notification), Timesheet deadline (25th)
  const actionNeededItems = useMemo(() => {
    const list: { id: string; label: string; badge: string; onClick: () => void }[] = [];

    for (const emp of activeTeam) {
      if (emp.status === 'draft') {
        list.push({
          id: `draft-${emp.id}`,
          label: `${emp.firstName} ${emp.lastName} — ${t3(
            lang,
            'Incomplete registration',
            'Unvollständige Anmeldung',
            'تسجيل غير مكتمل',
          )}`,
          badge: t3(lang, 'Draft', 'Entwurf', 'مسودة'),
          onClick: () => resumeEmployeeOnboarding(emp),
        });
      } else if (emp.status === 'data_missing') {
        list.push({
          id: `missing-${emp.id}`,
          label: `${emp.firstName} ${emp.lastName} — ${t3(
            lang,
            'Complete details after immediate notification',
            'Daten nach Sofortmeldung vervollständigen',
            'إكمال البيانات بعد الإخطار الفوري',
          )}`,
          badge: t3(lang, 'Data missing', 'Daten fehlen', 'بيانات ناقصة'),
          onClick: () => resumeEmployeeOnboarding(emp),
        });
      }
    }

    if (!tsSubmittedMonths['2026-11']) {
      list.push({
        id: 'ts-deadline',
        label: t3(
          lang,
          'Timesheets November 2026 · Deadline 25th of the month',
          'Stundenzettel November 2026 · Frist 25. des Monats',
          'سجلات الدوام نوفمبر 2026 · الموعد النهائي 25 من الشهر',
        ),
        badge: '25.11.',
        onClick: () => {
          setTsMonth('2026-11');
          setScreen('ts');
        },
      });
    }

    return list;
  }, [activeTeam, tsSubmittedMonths, lang]);

  // --- Helpers & Handlers ---

  const notify = (msg: string) => {
    setToastBanner(msg);
    setNotifications((prev) => [
      { id: `notif-${Date.now()}`, message: msg, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) },
      ...prev.slice(0, 4),
    ]);
    setTimeout(() => setToastBanner(null), 3800);
  };

  const submitPayrollRecord = async (
    recordType: string,
    status: 'draft' | 'submitted',
    data: JsonObject,
  ): Promise<boolean> => {
    if (!props.clientKey?.trim()) {
      notify(t3(lang, 'Your client folder is unavailable. Sign in again and retry.', 'Ihr Mandantenordner ist nicht verfügbar. Bitte erneut anmelden.', 'مجلد العميل غير متاح. يرجى تسجيل الدخول مجدداً.'));
      return false;
    }
    try {
      await createPayrollRecord.mutateAsync({ record_type: recordType, status, data });
      return true;
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Could not save your payroll submission.';
      notify(t3(lang, `Payroll submission was not saved: ${reason}`, `Lohnmeldung wurde nicht gespeichert: ${reason}`, `لم يتم حفظ طلب الرواتب: ${reason}`));
      return false;
    }
  };

  const openNewEmployeeFlow = () => {
    setEditingDraftId(null);
    setOcrPrefilledKeys(new Set());
    setStepErrors({});
    setStepIndex(0);
    setScreen('choose');
  };

  const resumeEmployeeOnboarding = (emp: EmployeeRecord) => {
    setEditingDraftId(emp.id);
    setWizForm((prev) => ({
      ...prev,
      firstName: emp.firstName || prev.firstName,
      lastName: emp.lastName || prev.lastName,
      birthName: emp.birthName || emp.lastName || prev.birthName,
      dob: emp.dob || prev.dob,
      placeOfBirth: emp.placeOfBirth || prev.placeOfBirth,
      gender: emp.gender || prev.gender,
      nationality: emp.nationality || prev.nationality,
      street: emp.street || prev.street,
      postcode: emp.postcode || prev.postcode,
      city: emp.city || prev.city,
      phone: emp.phone || prev.phone,
      email: emp.email || prev.email,
      roleTitle: emp.roleTitle || prev.roleTitle,
      employmentType: emp.employmentType || prev.employmentType,
      startDate: emp.startDate || prev.startDate,
      monthlyGrossEur: emp.monthlyGrossEur ? String(emp.monthlyGrossEur) : prev.monthlyGrossEur,
      ssn: emp.ssn || prev.ssn,
      taxId: emp.taxId || prev.taxId,
      iban: emp.iban || prev.iban,
      healthInsurance: emp.healthInsurance || prev.healthInsurance,
    }));
    setStepIndex(emp.savedStepIndex ?? 0);
    setStepErrors({});
    setScreen('flow');
  };

  const startWizardWithMode = (mode: EntryMode) => {
    setEntryMode(mode);
    if (mode === 'upload') {
      // Simulate OCR extraction tagging fields read from ID / previous payslip
      setOcrPrefilledKeys(
        new Set(['firstName', 'lastName', 'birthName', 'dob', 'placeOfBirth', 'nationality', 'street', 'postcode', 'city', 'iban']),
      );
    } else {
      setOcrPrefilledKeys(new Set());
    }
    setStepIndex(0);
    setStepErrors({});
    setScreen('flow');
  };

  const handleSubmitImmediateNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!immFirstName.trim() || !immLastName.trim() || !immStartDate || !immSsn.trim()) {
      setImmError(
        t3(
          lang,
          'Please enter first name, last name, start date, and social security number.',
          'Bitte Vorname, Nachname, Eintrittsdatum und Sozialversicherungsnummer angeben.',
          'يرجى إدخال الاسم الأول واسم العائلة وتاريخ البدء ورقم التأمين الاجتماعي.',
        ),
      );
      return;
    }

    const newEmp: EmployeeRecord = {
      id: `emp-${Date.now()}`,
      firstName: immFirstName.trim(),
      lastName: immLastName.trim(),
      birthName: immLastName.trim(),
      dob: '',
      placeOfBirth: '',
      gender: 'unspecified',
      nationality: 'Germany',
      street: '',
      postcode: '',
      city: '',
      phone: '',
      email: '',
      roleTitle: 'New hire',
      employmentType: 'Full-time',
      monthlyGrossEur: 0,
      startDate: immStartDate,
      ssn: immSsn.trim(),
      taxId: '',
      iban: '',
      healthInsurance: '',
      status: 'data_missing',
      savedStepIndex: 0,
    };

    const saved = await submitPayrollRecord('payroll_sofortmeldung', 'submitted', {
      employee_id: newEmp.id,
      employee_name: `${newEmp.firstName} ${newEmp.lastName}`,
      first_name: newEmp.firstName,
      last_name: newEmp.lastName,
      start_date: newEmp.startDate,
      social_security_number: newEmp.ssn,
    });
    if (!saved) return;

    setEmployees((prev) => [newEmp, ...prev]);
    setImmFirstName('');
    setImmLastName('');
    setImmSsn('');
    setImmError(null);
    setScreen('home');
    setWizDocs([]);
    notify(
      t3(
        lang,
        `Immediate notification sent for ${newEmp.firstName} ${newEmp.lastName}. Complete remaining details anytime.`,
        `Sofortmeldung für ${newEmp.firstName} ${newEmp.lastName} gesendet. Restliche Daten bitte ergänzen.`,
        `تم إرسال الإخطار الفوري للموظف ${newEmp.firstName} ${newEmp.lastName}.`,
      ),
    );
  };

  // Validate only current wizard step before moving Next
  const validateCurrentStep = (): boolean => {
    const currentStepId = wizardSteps[stepIndex]?.id;
    const errs: Record<string, string> = {};

    if (currentStepId === 'personal') {
      if (!wizForm.firstName.trim()) errs.firstName = t3(lang, 'Required', 'Pflichtfeld', 'مطلوب');
      if (!wizForm.lastName.trim()) errs.lastName = t3(lang, 'Required', 'Pflichtfeld', 'مطلوب');
      if (!wizForm.birthName.trim()) errs.birthName = t3(lang, 'Required', 'Pflichtfeld', 'مطلوب');
      if (!wizForm.dob) errs.dob = t3(lang, 'Required', 'Pflichtfeld', 'مطلوب');
      if (!wizForm.placeOfBirth.trim()) errs.placeOfBirth = t3(lang, 'Required', 'Pflichtfeld', 'مطلوب');
    } else if (currentStepId === 'address') {
      if (!wizForm.street.trim()) errs.street = t3(lang, 'Required', 'Pflichtfeld', 'مطلوب');
      if (!/^\d{5}$/.test(wizForm.postcode.trim())) {
        errs.postcode = t3(
          lang,
          'German postcode must be exactly 5 digits',
          'Deutsche PLZ muss genau 5 Ziffern haben',
          'يجب أن يتكون الرمز البريدي الألماني من 5 أرقام',
        );
      }
      if (!wizForm.city.trim()) errs.city = t3(lang, 'Required', 'Pflichtfeld', 'مطلوب');
    } else if (currentStepId === 'permit') {
      const permit = wizForm.workPermitNumber.trim().toUpperCase();
      if (!/^[A-Z0-9]{8,12}$/.test(permit)) {
        errs.workPermitNumber = t3(
          lang,
          'Permit / eAT number must be 8–12 letters/digits (e.g. Y12345678)',
          'Aufenthaltstitel-Nr. muss 8–12 Zeichen lang sein (z. B. Y12345678)',
          'يجب أن يتكون رقم تصريح العمل من 8 إلى 12 حرفاً/رقماً',
        );
      }
    }

    setStepErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleWizardNext = () => {
    if (!validateCurrentStep()) return;
    if (stepIndex < wizardSteps.length - 1) {
      setStepIndex((i) => i + 1);
    } else {
      handleWizardSubmitFinal();
    }
  };

  const handleWizardSaveDraft = () => {
    const gross = Number(wizForm.monthlyGrossEur) || 0;
    const draftRecord: EmployeeRecord = {
      id: editingDraftId || `emp-${Date.now()}`,
      firstName: wizForm.firstName.trim() || 'New',
      lastName: wizForm.lastName.trim() || 'Employee',
      birthName: wizForm.birthName.trim() || wizForm.lastName.trim(),
      dob: wizForm.dob,
      placeOfBirth: wizForm.placeOfBirth,
      gender: wizForm.gender,
      nationality: wizForm.nationality,
      street: wizForm.street,
      postcode: wizForm.postcode,
      city: wizForm.city,
      phone: wizForm.phone,
      email: wizForm.email,
      roleTitle: wizForm.roleTitle,
      employmentType: wizForm.employmentType,
      monthlyGrossEur: gross,
      startDate: wizForm.startDate,
      ssn: wizForm.ssn,
      taxId: wizForm.taxId,
      iban: wizForm.iban,
      healthInsurance: wizForm.healthInsurance,
      workPermitNumber: wizForm.workPermitNumber,
      status: 'draft',
      savedStepIndex: stepIndex,
      isTransitionRange: isTransitionRangePay(gross),
    };

    setEmployees((prev) => {
      const exists = prev.some((e) => e.id === draftRecord.id);
      return exists
        ? prev.map((e) => (e.id === draftRecord.id ? draftRecord : e))
        : [draftRecord, ...prev];
    });
    setScreen('home');
    setWizDocs([]);
    notify(
      t3(
        lang,
        `Draft saved at Step ${stepIndex + 1}. Tap the red Draft badge anytime to resume.`,
        `Entwurf bei Schritt ${stepIndex + 1} gespeichert.`,
        `تم حفظ المسودة عند الخطوة ${stepIndex + 1}.`,
      ),
    );
  };

  const handleWizardSubmitFinal = async () => {
    const gross = Number(wizForm.monthlyGrossEur) || 0;
    const completedRecord: EmployeeRecord = {
      id: editingDraftId || `emp-${Date.now()}`,
      firstName: wizForm.firstName.trim(),
      lastName: wizForm.lastName.trim(),
      birthName: wizForm.birthName.trim(),
      dob: wizForm.dob,
      placeOfBirth: wizForm.placeOfBirth,
      gender: wizForm.gender,
      nationality: wizForm.nationality,
      street: wizForm.street,
      postcode: wizForm.postcode,
      city: wizForm.city,
      phone: wizForm.phone,
      email: wizForm.email,
      roleTitle: wizForm.roleTitle,
      employmentType: wizForm.employmentType,
      monthlyGrossEur: gross,
      startDate: wizForm.startDate,
      ssn: wizForm.ssn,
      taxId: wizForm.taxId,
      iban: wizForm.iban,
      healthInsurance: wizForm.healthInsurance,
      workPermitNumber: wizForm.workPermitNumber,
      status: 'in_review',
      isTransitionRange: isTransitionRangePay(gross),
    };

    const saved = await submitPayrollRecord('payroll_employee', 'submitted', {
      ...completedRecord,
      employee_name: `${completedRecord.firstName} ${completedRecord.lastName}`,
    });
    if (!saved) return;

    setEmployees((prev) => {
      const exists = prev.some((e) => e.id === completedRecord.id);
      return exists
        ? prev.map((e) => (e.id === completedRecord.id ? completedRecord : e))
        : [completedRecord, ...prev];
    });
    setScreen('home');
    setWizDocs([]);
    notify(
      t3(
        lang,
        `${completedRecord.firstName} ${completedRecord.lastName} sent to FinTax (In review).`,
        `${completedRecord.firstName} ${completedRecord.lastName} an FinTax gesendet (In Prüfung).`,
        `تم إرسال بيانات ${completedRecord.firstName} ${completedRecord.lastName} إلى FinTax.`,
      ),
    );
  };

  // Timesheet Submission
  const handleSendTimesheets = async (e: React.FormEvent) => {
    e.preventDefault();
    const hasHours = Object.values(tsHoursMap).some((val) => Number(val) > 0);
    if (!tsFile && !hasHours) {
      setTsError(
        t3(
          lang,
          'Please upload a timesheet photo/file or enter hours for at least one employee.',
          'Bitte laden Sie ein Foto/eine Datei hoch oder tragen Sie Stunden für mindestens einen Mitarbeiter ein.',
          'يرجى رفع ملف/صورة أو إدخال الساعات لموظف واحد على الأقل.',
        ),
      );
      return;
    }

    let uploadedFile: { id: string; filename: string } | null = null;
    if (tsFile) {
      const clientFolder = props.clientKey?.trim();
      if (!clientFolder) {
        setTsError(
          t3(
            lang,
            'Your client folder is not available. Please sign in again before uploading.',
            'Ihr Mandantenordner ist nicht verfügbar. Bitte melden Sie sich erneut an.',
            'مجلد العميل غير متاح. يرجى تسجيل الدخول مرة أخرى قبل الرفع.',
          ),
        );
        return;
      }

      const [year, month] = tsMonth.split('-').map(Number);
      setTsUploading(true);
      try {
        uploadedFile = await uploadAccountingDriveFile(
          tsFile,
          clientFolder,
          'Payroll',
          'Timesheet',
          resolveClientUploadPeriod({ year, month }),
          { allowLocalFallback: false, createDemoOcrRecord: false },
        );
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'Upload failed.';
        setTsError(
          t3(lang, `Upload failed: ${reason}`, `Upload fehlgeschlagen: ${reason}`, `فشل الرفع: ${reason}`),
        );
        setTsUploading(false);
        return;
      }
      setTsUploading(false);
    }

    const hours = Object.entries(tsHoursMap)
      .filter(([, value]) => Number(value) > 0)
      .map(([employeeId, value]) => {
        const employee = employees.find((candidate) => candidate.id === employeeId);
        return {
          employee_id: employeeId,
          employee_name: employee ? `${employee.firstName} ${employee.lastName}` : employeeId,
          hours: Number(value),
        };
      });
    const submissionData: JsonObject = { period: tsMonth, hours };
    if (uploadedFile) {
      submissionData.file_id = uploadedFile.id;
      submissionData.file_name = uploadedFile.filename;
    }
    const saved = await submitPayrollRecord('payroll_timesheet', 'submitted', submissionData);
    if (!saved) {
      setTsError(t3(lang, 'The file was uploaded, but its submission record could not be saved. Please contact FinTax before sending it again.', 'Die Datei wurde hochgeladen, aber der Eintrag konnte nicht gespeichert werden. Bitte kontaktieren Sie FinTax, bevor Sie erneut senden.', 'تم رفع الملف ولكن تعذر حفظ سجل الإرسال. يرجى التواصل مع FinTax قبل إعادة الإرسال.'));
      return;
    }

    setTsError(null);
    setTsSubmittedMonths((prev) => ({ ...prev, [tsMonth]: true }));
    setTsFile(null);
    setScreen('home');
    setWizDocs([]);
    notify(
      t3(
        lang,
        `Timesheets for ${tsMonth === '2026-11' ? 'November 2026' : 'October 2026'} sent to FinTax.`,
        `Stundenzettel für ${tsMonth === '2026-11' ? 'November 2026' : 'Oktober 2026'} gesendet.`,
        `تم إرسال سجلات الدوام إلى FinTax.`,
      ),
    );
  };

  // Helper to tag OCR prefilled fields
  const renderFieldTag = (key: string, value: string) => {
    if (entryMode === 'upload' && ocrPrefilledKeys.has(key) && value.trim()) {
      return (
        <span className="rounded-md bg-sky-50 border border-sky-200 px-2 py-0.5 text-[10px] font-bold text-sky-800">
          {t3(lang, 'from document', 'aus Dokument', 'من مستند')}
        </span>
      );
    }
    return null;
  };

  const isFieldGap = (key: string, value: string) =>
    entryMode === 'upload' && !value.trim();

  return (
    <div className="min-h-screen bg-[#f4f6f8] text-slate-900 antialiased">
      {/* Toast Notification */}
      {toastBanner && (
        <div className="fixed bottom-5 right-5 left-5 sm:left-auto sm:w-96 z-50 flex items-center gap-3 rounded-2xl bg-slate-900 px-4 py-3.5 text-sm font-medium text-white shadow-2xl">
          <CheckCircle2 className="size-5 shrink-0 text-emerald-400" />
          <span>{toastBanner}</span>
        </div>
      )}

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        {/* TOP PORTAL HEADER */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            {screen !== 'home' && (
              <button
                type="button"
                onClick={() => setScreen('home')}
                aria-label={t3(lang, 'Back', 'Zurück', 'رجوع')}
                className="flex size-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition"
              >
                <ArrowLeft className="size-5" />
              </button>
            )}
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                  {screen === 'home' && t3(lang, 'Payroll', 'Lohnbuchhaltung', 'الرواتب')}
                  {(screen === 'choose' || screen === 'immediate' || screen === 'flow') &&
                    t3(lang, 'New employee', 'Neuer Mitarbeiter', 'موظف جديد')}
                  {screen === 'ts' && t3(lang, 'Timesheets', 'Stundenzettel', 'سجلات الدوام')}
                  {screen === 'employee_detail' &&
                    selectedEmployee &&
                    `${selectedEmployee.firstName} ${selectedEmployee.lastName}`}
                </h1>
              </div>
              <p className="text-xs font-medium text-slate-500">{companyName}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowArchiveDrawer((v) => !v)}
            className="lg:hidden rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700"
          >
            {t3(lang, 'Payslips & files', 'Abrechnungen', 'كشوف الرواتب')}
          </button>
        </header>

        {/* Persistent On-Page Notifications */}
        {notifications.length > 0 && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-emerald-900">
                {t3(lang, 'Recent notifications', 'Aktuelle Benachrichtigungen', 'الإشعارات الأخيرة')}
              </span>
              <button
                type="button"
                onClick={() => setNotifications([])}
                className="text-[11px] font-bold text-emerald-700 hover:underline"
              >
                {t3(lang, 'Clear', 'Löschen', 'مسح')}
              </button>
            </div>
            <ul className="space-y-1">
              {notifications.map((n) => (
                <li key={n.id} className="flex items-center justify-between gap-2 text-xs text-emerald-900">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />
                    <span>{n.message}</span>
                  </span>
                  <span className="font-mono text-[11px] text-emerald-700 shrink-0">{n.time}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* MAIN 12-COLUMN RESPONSIVE GRID */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* LEFT 7 COLUMNS: ACTIVE PAYROLL WORKFLOW */}
          <div className="lg:col-span-7 space-y-5">
            {/* ==================== SCREEN: home (Payroll Start) ==================== */}
            {screen === 'home' && (
              <>
                {/* Collapsible "Action needed" Alert Accordion */}
                {actionNeededItems.length > 0 && (
                  <div className="rounded-2xl border border-rose-200 bg-white shadow-2xs overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setActionOpen((o) => !o)}
                      className="w-full px-4 py-3.5 flex items-center justify-between text-left bg-rose-50/70 hover:bg-rose-50 transition"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="flex size-8 items-center justify-center rounded-lg bg-rose-600 text-white">
                          <Bell className="size-4" />
                        </div>
                        <span className="text-sm font-extrabold text-rose-950">
                          {t3(lang, 'Action needed', 'Handlungsbedarf', 'إجراء مطلوب')}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 min-w-[24px] items-center justify-center rounded-full bg-rose-600 px-2 text-xs font-extrabold text-white">
                          {actionNeededItems.length}
                        </span>
                        <ChevronRight
                          className={`size-4 text-rose-600 transition-transform ${
                            actionOpen ? 'rotate-90' : ''
                          }`}
                        />
                      </div>
                    </button>

                    {actionOpen && (
                      <div className="divide-y divide-slate-100">
                        {actionNeededItems.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={item.onClick}
                            className="w-full px-4 py-3 text-left text-xs hover:bg-slate-50 flex items-center justify-between gap-3 transition"
                          >
                            <span className="font-semibold text-slate-800">{item.label}</span>
                            <span className="shrink-0 rounded-md bg-rose-100 px-2 py-0.5 font-bold text-rose-800">
                              {item.badge}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ONLY TWO PRIMARY ACTIONS: New Employee & Timesheets */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <button
                    type="button"
                    onClick={openNewEmployeeFlow}
                    className="rounded-3xl border-2 border-emerald-600/30 bg-emerald-50/70 hover:bg-emerald-50 hover:border-emerald-600 p-5 text-left transition flex items-center justify-between gap-3 group"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-xs">
                        <UserPlus className="size-6" />
                      </div>
                      <div>
                        <div className="text-base font-extrabold text-slate-900">
                          {t3(lang, 'New employee', 'Neuer Mitarbeiter', 'موظف جديد')}
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          {t3(
                            lang,
                            'Register a new employee',
                            'Neuen Mitarbeiter anmelden',
                            'تسجيل موظف جديد',
                          )}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="size-5 text-emerald-700 group-hover:translate-x-0.5 transition-transform shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTsError(null);
                      setScreen('ts');
                    }}
                    className="rounded-3xl border border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 p-5 text-left transition flex items-center justify-between gap-3 shadow-2xs group"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-emerald-400">
                        <Clock className="size-6" />
                      </div>
                      <div>
                        <div className="text-base font-extrabold text-slate-900">
                          {t3(lang, 'Timesheets', 'Stundenzettel', 'سجلات الدوام')}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {t3(
                            lang,
                            'Send this month’s hours',
                            'Stunden für diesen Monat senden',
                            'إرسال ساعات هذا الشهر',
                          )}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="size-5 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
                  </button>
                </div>

                {/* YOUR TEAM DIRECTORY (Tabs: Active / Left — Employees are never deleted) */}
                <section className="space-y-3 pt-1">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500">
                      {t3(lang, 'Your team', 'Ihr Team', 'فريق العمل')}
                    </h2>
                    <span className="text-xs text-slate-400">
                      {t3(
                        lang,
                        'Tap an employee for sick notes, pay changes, or leaving',
                        'Mitarbeiter antippen für Krankmeldung, Gehalt oder Austritt',
                        'اضغط على الموظف للإجازات أو تعديل الراتب',
                      )}
                    </span>
                  </div>

                  {/* Active / Left Segmented Switch */}
                  <div className="grid grid-cols-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xs">
                    <button
                      type="button"
                      onClick={() => setTeamTab('active')}
                      className={`rounded-xl py-2.5 text-xs sm:text-sm font-bold transition ${
                        teamTab === 'active'
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t3(lang, 'Active', 'Aktiv', 'نشط')} ({activeTeam.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTeamTab('left')}
                      className={`rounded-xl py-2.5 text-xs sm:text-sm font-bold transition ${
                        teamTab === 'left'
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t3(lang, 'Left', 'Ausgeschieden', 'سابقون')} ({leftTeam.length})
                    </button>
                  </div>

                  {/* Team Member Rows */}
                  <div className="rounded-3xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-2xs overflow-hidden">
                    {(teamTab === 'active' ? activeTeam : leftTeam).map((emp) => {
                      const isDraft = emp.status === 'draft';
                      const isDataMissing = emp.status === 'data_missing';
                      const isInReview = emp.status === 'in_review';

                      return (
                        <button
                          key={emp.id}
                          type="button"
                          onClick={() => {
                            if (isDraft || isDataMissing) {
                              resumeEmployeeOnboarding(emp);
                            } else {
                              setSelectedEmployeeId(emp.id);
                              setActiveSubAction('none');
                              setScreen('employee_detail');
                            }
                          }}
                          className="w-full p-4 hover:bg-slate-50 transition flex items-center justify-between gap-3 text-left"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <div
                              className={`flex size-11 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                                isDraft || isDataMissing
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {getInitials(emp.firstName, emp.lastName)}
                            </div>
                            <div className="min-w-0">
                              <div
                                className={`text-sm sm:text-base font-bold truncate ${
                                  isDraft ? 'text-rose-700' : 'text-slate-900'
                                }`}
                              >
                                {emp.firstName} {emp.lastName}
                              </div>
                              <div className="text-xs text-slate-500 truncate mt-0.5">
                                {isDraft
                                  ? t3(
                                      lang,
                                      'Incomplete — tap to complete',
                                      'Unvollständig — tippen zum Fortsetzen',
                                      'غير مكتمل — اضغط للإكمال',
                                    )
                                  : isDataMissing
                                  ? t3(
                                      lang,
                                      'Immediate notification sent — complete profile',
                                      'Sofortmeldung gesendet — Daten vervollständigen',
                                      'تم إرسال الإخطار الفوري — أكمل الملف',
                                    )
                                  : emp.status === 'left'
                                  ? `${emp.roleTitle} · ${t3(lang, 'Left on', 'Ausgetreten am', 'غادر في')} ${emp.leaveDate}`
                                  : `${emp.roleTitle} · ${emp.employmentType}`}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {emp.isTransitionRange && emp.status === 'active' && (
                              <span className="rounded-md bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                                {t3(lang, 'Transition range', 'Übergangsbereich', 'نطاق انتقالي')}
                              </span>
                            )}
                            {isDraft && (
                              <span className="rounded-md bg-rose-600 px-2.5 py-0.5 text-xs font-bold text-white">
                                {t3(lang, 'Draft', 'Entwurf', 'مسودة')}
                              </span>
                            )}
                            {isDataMissing && (
                              <span className="rounded-md bg-amber-600 px-2.5 py-0.5 text-xs font-bold text-white">
                                {t3(lang, 'Data missing', 'Daten fehlen', 'بيانات ناقصة')}
                              </span>
                            )}
                            {isInReview && (
                              <span className="rounded-md bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-xs font-bold text-indigo-700">
                                {t3(lang, 'In review', 'In Prüfung', 'قيد المراجعة')}
                              </span>
                            )}
                            <ChevronRight className="size-4 text-slate-400" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              </>
            )}

            {/* ==================== SCREEN: choose (New Employee Entry Mode) ==================== */}
            {screen === 'choose' && (
              <div className="space-y-5">
                {/* Immediate Notification Banner (Shown only when industry requires Sofortmeldung) */}
                {requiresImmediateNotification && (
                  <button
                    type="button"
                    onClick={() => setScreen('immediate')}
                    className="w-full rounded-3xl border-2 border-amber-300 bg-amber-50/90 hover:bg-amber-50 p-5 text-left transition flex items-center justify-between gap-4 group"
                  >
                    <div className="flex items-start gap-4">
                      <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500 text-white shadow-xs">
                        <Clock className="size-6" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-amber-800">
                          {t3(
                            lang,
                            'Someone starting at short notice?',
                            'Startet jemand kurzfristig?',
                            'هل يبدأ موظف جديد بشكل عاجل؟',
                          )}
                        </div>
                        <div className="text-base font-extrabold text-slate-900 mt-0.5">
                          {t3(lang, 'Immediate notification', 'Sofortmeldung', 'إخطار فوري')}
                        </div>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {t3(
                            lang,
                            'Only name, start date and social security no. Everything else later.',
                            'Nur Name, Eintrittsdatum und Sozialversicherungsnr. Alles Weitere später.',
                            'الاسم وتاريخ البدء ورقم التأمين الاجتماعي فقط. الباقي لاحقاً.',
                          )}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="size-5 text-amber-700 group-hover:translate-x-0.5 transition-transform shrink-0" />
                  </button>
                )}

                <div className="space-y-1">
                  <h2 className="text-xl font-extrabold text-slate-900">
                    {t3(
                      lang,
                      'How would you like to enter the details?',
                      'Wie möchten Sie die Daten erfassen?',
                      'كيف تفضل إدخال بيانات الموظف؟',
                    )}
                  </h2>
                  <p className="text-sm text-slate-500">
                    {t3(
                      lang,
                      'You can switch at any time. Anything read from documents is shown to you before sending.',
                      'Sie können jederzeit wechseln. Ausgelesene Daten werden Ihnen vor dem Senden gezeigt.',
                      'يمكنك التبديل في أي وقت. تُعرض جميع البيانات المستخرجة للمراجعة قبل الإرسال.',
                    )}
                  </p>
                </div>

                {/* Upload Documents (Recommended) vs Type it in */}
                <div className="space-y-3.5">
                  <button
                    type="button"
                    onClick={() => startWizardWithMode('upload')}
                    className="w-full rounded-3xl border-2 border-emerald-600 bg-white hover:bg-emerald-50/40 p-5 text-left transition shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex size-12 items-center justify-center rounded-2xl bg-emerald-600 text-white">
                        <ScanLine className="size-6" />
                      </div>
                      <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-extrabold text-emerald-800">
                        {t3(lang, 'Recommended', 'Empfohlen', 'موصى به')}
                      </span>
                    </div>
                    <h3 className="mt-4 text-lg font-extrabold text-slate-900">
                      {t3(lang, 'Upload documents', 'Dokumente hochladen', 'رفع المستندات')}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      {t3(
                        lang,
                        'Photograph ID, previous payslip, contract. We read the details; you only add what is missing.',
                        'Ausweis, letzte Abrechnung oder Vertrag fotografieren. Wir lesen die Daten aus; Sie ergänzen nur Fehlendes.',
                        'صوّر الهوية أو قسيمة الراتب أو العقد. نقرأ التفاصيل وتكمل ما ينقص فقط.',
                      )}
                    </p>
                    <div className="mt-3 text-xs font-bold text-emerald-700">
                      {t3(lang, 'About 3 minutes', 'Ca. 3 Minuten', 'حوالي 3 دقائق')}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => startWizardWithMode('type')}
                    className="w-full rounded-3xl border border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 p-5 text-left transition shadow-2xs"
                  >
                    <div className="flex size-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-700">
                      <Keyboard className="size-6" />
                    </div>
                    <h3 className="mt-4 text-lg font-extrabold text-slate-900">
                      {t3(lang, 'Type it in', 'Manuell eintippen', 'الإدخال اليدوي')}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      {t3(
                        lang,
                        'Fill in step by step, without documents.',
                        'Schritt für Schritt ausfüllen, ohne Dokumente.',
                        'املأ البيانات خطوة بخطوة بدون مستندات.',
                      )}
                    </p>
                    <div className="mt-3 text-xs font-bold text-slate-500">
                      {t3(lang, 'About 10 minutes', 'Ca. 10 Minuten', 'حوالي 10 دقائق')}
                    </div>
                  </button>
                </div>

                <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
                  <Lock className="size-4 shrink-0 text-slate-400" />
                  <span>
                    {t3(
                      lang,
                      'Documents are stored encrypted and only seen by your tax office.',
                      'Dokumente werden verschlüsselt gespeichert und sind nur für Ihre Kanzlei sichtbar.',
                      'تُحفظ المستندات مشفرة ولا يطلع عليها سوى مكتب الضرائب الخاص بك.',
                    )}
                  </span>
                </div>
              </div>
            )}

            {/* ==================== SCREEN: immediate (Immediate Notification / Sofortmeldung) ==================== */}
            {screen === 'immediate' && (
              <form
                onSubmit={handleSubmitImmediateNotification}
                className="rounded-3xl border border-slate-200 bg-white p-6 shadow-2xs space-y-4"
              >
                <div>
                  <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-900">
                    {t3(lang, 'Sofortmeldung · § 28a SGB IV', 'Sofortmeldung', 'إخطار فوري')}
                  </span>
                  <h2 className="mt-2 text-xl font-extrabold text-slate-900">
                    {t3(
                      lang,
                      'Immediate notification before start of work',
                      'Sofortmeldung vor Arbeitsaufnahme',
                      'إخطار فوري قبل بدء العمل',
                    )}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    {t3(
                      lang,
                      'These details carry over automatically when you complete the full registration later.',
                      'Diese Angaben werden später automatisch in die vollständige Anmeldung übernommen.',
                      'تُنقل هذه البيانات تلقائياً عند إكمال التسجيل الكامل لاحقاً.',
                    )}
                  </p>
                </div>

                {immError && (
                  <p className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-700">
                    {immError}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {t3(lang, 'First name *', 'Vorname *', 'الاسم الأول *')}
                    </label>
                    <input
                      type="text"
                      required
                      value={immFirstName}
                      onChange={(e) => setImmFirstName(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {t3(lang, 'Last name *', 'Nachname *', 'اسم العائلة *')}
                    </label>
                    <input
                      type="text"
                      required
                      value={immLastName}
                      onChange={(e) => setImmLastName(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {t3(lang, 'Start date *', 'Eintrittsdatum *', 'تاريخ البدء *')}
                    </label>
                    <input
                      type="date"
                      required
                      value={immStartDate}
                      onChange={(e) => setImmStartDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {t3(
                        lang,
                        'Social security number *',
                        'Sozialversicherungsnummer *',
                        'رقم التأمين الاجتماعي *',
                      )}
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="12 150595 M 014"
                      value={immSsn}
                      onChange={(e) => setImmSsn(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono"
                    />
                  </div>
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setScreen('choose')}
                    className="rounded-xl border border-slate-200 px-4 py-3 text-xs font-bold text-slate-700"
                  >
                    {t3(lang, 'Back', 'Zurück', 'رجوع')}
                  </button>
                  <button
                    type="submit"
                    className="flex-1 rounded-xl bg-amber-500 hover:bg-amber-600 py-3 text-sm font-extrabold text-slate-950 transition"
                  >
                    {t3(
                      lang,
                      'Send immediate notification',
                      'Sofortmeldung senden',
                      'إرسال الإخطار الفوري',
                    )}
                  </button>
                </div>
              </form>
            )}

            {/* ==================== SCREEN: flow (Multi-Step Onboarding Wizard) ==================== */}
            {screen === 'flow' && (
              <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs space-y-5">
                {/* Segmented Progress Bar (Yellow segments highlight pages with missing required gaps) */}
                <div className="space-y-2">
                  <div className="grid grid-cols-10 gap-1.5">
                    {wizardSteps.map((st, idx) => {
                      const isCurrent = idx === stepIndex;
                      const isCompleted = idx < stepIndex;
                      const hasGap =
                        (st.id === 'permit' && !wizForm.workPermitNumber.trim()) ||
                        (st.id === 'tax' && !wizForm.taxId.trim());

                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setStepIndex(idx)}
                          aria-label={st.titleEn}
                          className={`h-2 rounded-full transition ${
                            isCurrent
                              ? 'bg-emerald-600'
                              : hasGap
                              ? 'bg-amber-400'
                              : isCompleted
                              ? 'bg-slate-900'
                              : 'bg-slate-200'
                          }`}
                        />
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                    <span>
                      {t3(lang, 'Step', 'Schritt', 'خطوة')} {stepIndex + 1}{' '}
                      {t3(lang, 'of', 'von', 'من')} {wizardSteps.length}
                    </span>
                    <span className="text-slate-700">
                      {entryMode === 'upload'
                        ? t3(lang, 'OCR Upload Mode', 'Dokumenten-Modus', 'وضع الرفع')
                        : t3(lang, 'Manual Entry Mode', 'Manuelle Eingabe', 'إدخال يدوي')}
                    </span>
                  </div>
                </div>

                {/* STEP 1: PERSONAL DETAILS (Matches Screenshots 3 & 4) */}
                {wizardSteps[stepIndex]?.id === 'personal' && (
                  <div className="space-y-4">
                    <h2 className="text-xl font-extrabold text-slate-900">
                      {t3(lang, 'Personal details', 'Persönliche Daten', 'البيانات الشخصية')}
                    </h2>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-bold text-slate-700">
                            {t3(lang, 'First name *', 'Vorname *', 'الاسم الأول *')}
                          </label>
                          {renderFieldTag('firstName', wizForm.firstName)}
                        </div>
                        <input
                          type="text"
                          maxLength={50}
                          value={wizForm.firstName}
                          onChange={(e) =>
                            setWizForm((f) => ({
                              ...f,
                              firstName: e.target.value.replace(/[^\p{L}\s'-]/gu, '').slice(0, 50),
                            }))
                          }
                          className={`w-full rounded-xl border px-3.5 py-2.5 text-sm ${
                            isFieldGap('firstName', wizForm.firstName)
                              ? 'border-amber-400 bg-amber-50/50'
                              : 'border-slate-300'
                          }`}
                        />
                        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                          <span>{stepErrors.firstName ? <span className="text-rose-600">{stepErrors.firstName}</span> : t3(lang, 'Letters only', 'Nur Buchstaben', 'أحرف فقط')}</span>
                          <span className="font-mono">{wizForm.firstName.length}/50</span>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-bold text-slate-700">
                            {t3(lang, 'Last name *', 'Nachname *', 'اسم العائلة *')}
                          </label>
                          {renderFieldTag('lastName', wizForm.lastName)}
                        </div>
                        <input
                          type="text"
                          maxLength={50}
                          value={wizForm.lastName}
                          onChange={(e) =>
                            setWizForm((f) => ({
                              ...f,
                              lastName: e.target.value.replace(/[^\p{L}\s'-]/gu, '').slice(0, 50),
                            }))
                          }
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                        />
                        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                          <span>{stepErrors.lastName ? <span className="text-rose-600">{stepErrors.lastName}</span> : t3(lang, 'Letters only', 'Nur Buchstaben', 'أحرف فقط')}</span>
                          <span className="font-mono">{wizForm.lastName.length}/50</span>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-bold text-slate-700">
                            {t3(lang, 'Birth name *', 'Geburtsname *', 'اسم الولادة *')}
                          </label>
                          {renderFieldTag('birthName', wizForm.birthName)}
                        </div>
                        <input
                          type="text"
                          maxLength={50}
                          value={wizForm.birthName}
                          onChange={(e) =>
                            setWizForm((f) => ({
                              ...f,
                              birthName: e.target.value.replace(/[^\p{L}\s'-]/gu, '').slice(0, 50),
                            }))
                          }
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                        />
                        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                          <span>
                            {t3(
                              lang,
                              'If the same, repeat last name',
                              'Falls unverändert, Nachname wiederholen',
                              'إذا كان نفسه، كرر اسم العائلة',
                            )}
                          </span>
                          <span className="font-mono text-slate-400">{wizForm.birthName.length}/50</span>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-bold text-slate-700">
                            {t3(lang, 'Date of birth *', 'Geburtsdatum *', 'تاريخ الميلاد *')}
                          </label>
                          {renderFieldTag('dob', wizForm.dob)}
                        </div>
                        <input
                          type="date"
                          value={wizForm.dob}
                          onChange={(e) => setWizForm((f) => ({ ...f, dob: e.target.value }))}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-bold text-slate-700">
                            {t3(lang, 'Place of birth *', 'Geburtsort *', 'مكان الميلاد *')}
                          </label>
                          {renderFieldTag('placeOfBirth', wizForm.placeOfBirth)}
                        </div>
                        <input
                          type="text"
                          value={wizForm.placeOfBirth}
                          onChange={(e) =>
                            setWizForm((f) => ({ ...f, placeOfBirth: e.target.value }))
                          }
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-bold text-slate-700">
                            {t3(lang, 'Nationality *', 'Staatsangehörigkeit *', 'الجنسية *')}
                          </label>
                          {renderFieldTag('nationality', wizForm.nationality)}
                        </div>
                        <select
                          value={wizForm.nationality}
                          onChange={(e) =>
                            setWizForm((f) => ({ ...f, nationality: e.target.value }))
                          }
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
                        >
                          <option value="Germany">Germany</option>
                          <option value="Turkey">Turkey</option>
                          <option value="Syria">Syria</option>
                          <option value="Poland">Poland</option>
                          <option value="India">India</option>
                          <option value="Italy">Italy</option>
                          <option value="Spain">Spain</option>
                        </select>
                        {needsWorkPermit && (
                          <span className="mt-1 block text-[11px] font-semibold text-amber-800">
                            {t3(
                              lang,
                              'Work-permit step added automatically (non-EU/EEA)',
                              'Arbeitserlaubnis-Schritt automatisch hinzugefügt',
                              'تمت إضافة خطوة تصريح العمل تلقائياً',
                            )}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Gender Pills */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700">
                        {t3(lang, 'Gender *', 'Geschlecht *', 'الجنس *')}
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {(
                          [
                            { id: 'male', label: t3(lang, 'male', 'männlich', 'ذكر') },
                            { id: 'female', label: t3(lang, 'female', 'weiblich', 'أنثى') },
                            { id: 'diverse', label: t3(lang, 'diverse', 'divers', 'متنوع') },
                            {
                              id: 'unspecified',
                              label: t3(lang, 'unspecified', 'ohne Angabe', 'غير محدد'),
                            },
                          ] as const
                        ).map((g) => (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => setWizForm((f) => ({ ...f, gender: g.id }))}
                            className={`rounded-full px-4 py-2 text-xs font-bold border transition ${
                              wizForm.gender === g.id
                                ? 'bg-slate-900 border-slate-900 text-white'
                                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {g.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* STEP 2: ADDRESS & CONTACT (5-digit German Postcode Validation) */}
                {wizardSteps[stepIndex]?.id === 'address' && (
                  <div className="space-y-4">
                    <h2 className="text-xl font-extrabold text-slate-900">
                      {t3(lang, 'Address & contact', 'Adresse & Kontakt', 'العنوان والتواصل')}
                    </h2>

                    <div className="space-y-3.5">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-bold text-slate-700">
                            {t3(lang, 'Street and number *', 'Straße und Hausnummer *', 'الشارع والرقم *')}
                          </label>
                          {renderFieldTag('street', wizForm.street)}
                        </div>
                        <input
                          type="text"
                          maxLength={80}
                          value={wizForm.street}
                          onChange={(e) => setWizForm((f) => ({ ...f, street: e.target.value.slice(0, 80) }))}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                        />
                        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                          <span>{stepErrors.street ? <span className="text-rose-600">{stepErrors.street}</span> : t3(lang, 'Street & house number', 'Straße & Hausnummer', 'الشارع والرقم')}</span>
                          <span className="font-mono">{wizForm.street.length}/80</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-xs font-bold text-slate-700">
                              {t3(lang, 'Postcode *', 'PLZ *', 'الرمز البريدي *')}
                            </label>
                            {renderFieldTag('postcode', wizForm.postcode)}
                          </div>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={5}
                            value={wizForm.postcode}
                            onChange={(e) =>
                              setWizForm((f) => ({ ...f, postcode: e.target.value.replace(/\D/g, '').slice(0, 5) }))
                            }
                            placeholder="63450"
                            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono"
                          />
                          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                            <span>{stepErrors.postcode ? <span className="text-rose-600">{stepErrors.postcode}</span> : t3(lang, '5 digits', '5 Ziffern', '5 أرقام')}</span>
                            <span className="font-mono">{wizForm.postcode.length}/5</span>
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-xs font-bold text-slate-700">
                              {t3(lang, 'City *', 'Ort *', 'المدينة *')}
                            </label>
                            {renderFieldTag('city', wizForm.city)}
                          </div>
                          <input
                            type="text"
                            maxLength={50}
                            value={wizForm.city}
                            onChange={(e) => setWizForm((f) => ({ ...f, city: e.target.value.replace(/[^\p{L}\s'-]/gu, '').slice(0, 50) }))}
                            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                          />
                          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                            <span>{stepErrors.city ? <span className="text-rose-600">{stepErrors.city}</span> : t3(lang, 'Letters only', 'Nur Buchstaben', 'أحرف فقط')}</span>
                            <span className="font-mono">{wizForm.city.length}/50</span>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            {t3(lang, 'Phone', 'Telefon', 'الهاتف')}
                          </label>
                          <input
                            type="tel"
                            maxLength={20}
                            value={wizForm.phone}
                            onChange={(e) => setWizForm((f) => ({ ...f, phone: e.target.value.replace(/[^\d+\s()-]/g, '').slice(0, 20) }))}
                            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono"
                          />
                          <div className="mt-1 flex justify-end text-[11px] font-mono text-slate-400">
                            {wizForm.phone.length}/20
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Email
                          </label>
                          <input
                            type="email"
                            value={wizForm.email}
                            onChange={(e) => setWizForm((f) => ({ ...f, email: e.target.value }))}
                            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* CONDITIONAL STEP: WORK PERMIT (Appears only for non-EU/EEA/Swiss nationalities) */}
                {wizardSteps[stepIndex]?.id === 'permit' && (
                  <div className="space-y-4">
                    <div>
                      <span className="rounded-md bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                        {wizForm.nationality}
                      </span>
                      <h2 className="mt-1.5 text-xl font-extrabold text-slate-900">
                        {t3(
                          lang,
                          'Residence & work permit',
                          'Aufenthaltstitel & Arbeitserlaubnis',
                          'تصريح الإقامة والعمل',
                        )}
                      </h2>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {t3(lang, 'Permit / eAT number *', 'Aufenthaltstitel-Nr. *', 'رقم التصريح *')}
                        </label>
                        <input
                          type="text"
                          maxLength={12}
                          value={wizForm.workPermitNumber}
                          onChange={(e) =>
                            setWizForm((f) => ({
                              ...f,
                              workPermitNumber: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12),
                            }))
                          }
                          placeholder="Y12345678"
                          className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono uppercase ${
                            isFieldGap('workPermitNumber', wizForm.workPermitNumber)
                              ? 'border-amber-400 bg-amber-50/60'
                              : 'border-slate-300'
                          }`}
                        />
                        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                          <span>
                            {stepErrors.workPermitNumber ? (
                              <span className="text-rose-600">{stepErrors.workPermitNumber}</span>
                            ) : (
                              t3(lang, '8–12 letters/digits', '8–12 Zeichen (A–Z, 0–9)', '8–12 حرفاً/رقماً')
                            )}
                          </span>
                          <span className="font-mono">{wizForm.workPermitNumber.length}/12</span>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {t3(lang, 'Valid until', 'Gültig bis', 'صالح حتى')}
                        </label>
                        <input
                          type="date"
                          value={wizForm.workPermitExpiry}
                          onChange={(e) =>
                            setWizForm((f) => ({ ...f, workPermitExpiry: e.target.value }))
                          }
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* STEP: Employment & hours */}
                {wizardSteps[stepIndex]?.id === 'job' && (
                  <div className="space-y-4">
                    <h2 className="text-xl font-extrabold text-slate-900">
                      {t3(lang, 'Employment & hours', 'Beschäftigung', 'بيانات العمل')}
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {t3(lang, 'Job title', 'Tätigkeit', 'المسمى الوظيفي')}
                        </label>
                        <input
                          type="text"
                          maxLength={60}
                          value={wizForm.roleTitle}
                          onChange={(e) =>
                            setWizForm((f) => ({ ...f, roleTitle: e.target.value.slice(0, 60) }))
                          }
                          placeholder={t3(lang, 'e.g. Service, Kitchen, Driver', 'z. B. Service, Küche', 'مثال: خدمة، مطبخ')}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                        />
                        <div className="mt-1 flex justify-end text-[11px] font-mono text-slate-400">
                          {wizForm.roleTitle.length}/60
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {t3(lang, 'Employment type', 'Beschäftigungsart', 'نوع التوظيف')}
                        </label>
                        <select
                          value={wizForm.employmentType}
                          onChange={(e) =>
                            setWizForm((f) => ({ ...f, employmentType: e.target.value }))
                          }
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
                        >
                          <option value="Full-time">{t3(lang, 'Full-time', 'Vollzeit', 'دوام كامل')}</option>
                          <option value="Part-time">{t3(lang, 'Part-time', 'Teilzeit', 'دوام جزئي')}</option>
                          <option value="Minijob">{t3(lang, 'Minijob (€603)', 'Minijob (603 €)', 'عمل مصغر')}</option>
                          <option value="Midijob">{t3(lang, 'Midijob', 'Midijob', 'عمل متوسط')}</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {t3(lang, 'Start date', 'Eintrittsdatum', 'تاريخ البدء')}
                        </label>
                        <input
                          type="date"
                          value={wizForm.startDate}
                          onChange={(e) =>
                            setWizForm((f) => ({ ...f, startDate: e.target.value }))
                          }
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* STEP: Compensation */}
                {wizardSteps[stepIndex]?.id === 'pay' && (
                  <div className="space-y-4">
                    <h2 className="text-xl font-extrabold text-slate-900">
                      {t3(lang, 'Compensation', 'Vergütung', 'الراتب')}
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {t3(lang, 'Monthly gross pay (€)', 'Bruttogehalt (€)', 'الراتب الإجمالي (€)')}
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          maxLength={10}
                          value={wizForm.monthlyGrossEur}
                          onChange={(e) =>
                            setWizForm((f) => ({
                              ...f,
                              monthlyGrossEur: e.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1').slice(0, 10),
                            }))
                          }
                          placeholder="0.00"
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono"
                        />
                        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                          <span>{t3(lang, 'Numbers only', 'Nur Zahlen', 'أرقام فقط')}</span>
                          <span className="font-mono">€ {wizForm.monthlyGrossEur || '0'}</span>
                        </div>
                        {isTransitionRangePay(Number(wizForm.monthlyGrossEur)) && (
                          <span className="mt-1 inline-block rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                            {t3(
                              lang,
                              'Midijob Transition range (€603.01 – €2,000)',
                              'Übergangsbereich (Midijob)',
                              'نطاق انتقالي',
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* STEP: Tax details */}
                {wizardSteps[stepIndex]?.id === 'tax' && (
                  <div className="space-y-4">
                    <h2 className="text-xl font-extrabold text-slate-900">
                      {t3(lang, 'Tax details', 'Steuerdaten', 'البيانات الضريبية')}
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {t3(lang, 'Tax ID (11 digits)', 'Steuer-ID (11 Ziffern)', 'الرقم الضريبي (11 رقماً)')}
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={11}
                          value={wizForm.taxId}
                          onChange={(e) =>
                            setWizForm((f) => ({ ...f, taxId: e.target.value.replace(/\D/g, '').slice(0, 11) }))
                          }
                          placeholder="12345678901"
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono"
                        />
                        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                          <span>{t3(lang, '11 digits only', 'Nur 11 Ziffern', '11 رقماً فقط')}</span>
                          <span className="font-mono">{wizForm.taxId.length}/11</span>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {t3(lang, 'Tax class', 'Steuerklasse', 'الفئة الضريبية')}
                        </label>
                        <select
                          value={wizForm.taxClass}
                          onChange={(e) =>
                            setWizForm((f) => ({ ...f, taxClass: e.target.value }))
                          }
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
                        >
                          {['I', 'II', 'III', 'IV', 'V', 'VI'].map((cls) => (
                            <option key={cls} value={cls}>{cls}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {/* STEP: Social security */}
                {wizardSteps[stepIndex]?.id === 'social' && (
                  <div className="space-y-4">
                    <h2 className="text-xl font-extrabold text-slate-900">
                      {t3(lang, 'Social security', 'Sozialversicherung', 'التأمين الاجتماعي')}
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {t3(lang, 'Social security number (SV-Nr.)', 'Sozialversicherungsnummer', 'رقم التأمين الاجتماعي')}
                        </label>
                        <input
                          type="text"
                          maxLength={12}
                          value={wizForm.ssn}
                          onChange={(e) =>
                            setWizForm((f) => ({
                              ...f,
                              ssn: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12),
                            }))
                          }
                          placeholder="19120697D052"
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono uppercase"
                        />
                        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                          <span>{t3(lang, '12 characters (A–Z, 0–9)', '12 Zeichen (A–Z, 0–9)', '12 حرفاً/رقماً')}</span>
                          <span className="font-mono">{wizForm.ssn.length}/12</span>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {t3(lang, 'Health insurance', 'Krankenkasse', 'التأمين الصحي')}
                        </label>
                        <input
                          type="text"
                          maxLength={60}
                          value={wizForm.healthInsurance}
                          onChange={(e) =>
                            setWizForm((f) => ({ ...f, healthInsurance: e.target.value.slice(0, 60) }))
                          }
                          placeholder="e.g. TK, AOK, Barmer"
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                        />
                        <div className="mt-1 flex justify-end text-[11px] font-mono text-slate-400">
                          {wizForm.healthInsurance.length}/60
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* STEP: Bank account */}
                {wizardSteps[stepIndex]?.id === 'bank' && (
                  <div className="space-y-4">
                    <h2 className="text-xl font-extrabold text-slate-900">
                      {t3(lang, 'Bank account', 'Bankverbindung', 'الحساب البنكي')}
                    </h2>
                    <div className="grid grid-cols-1 gap-3.5">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-bold text-slate-700">IBAN</label>
                          {renderFieldTag('iban', wizForm.iban)}
                        </div>
                        <input
                          type="text"
                          maxLength={22}
                          value={wizForm.iban}
                          onChange={(e) =>
                            setWizForm((f) => ({
                              ...f,
                              iban: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 22),
                            }))
                          }
                          placeholder="DE89370400440532013000"
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono uppercase"
                        />
                        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                          <span>{t3(lang, 'Letters & digits only', 'Nur Buchstaben & Zahlen', 'أحرف وأرقام فقط')}</span>
                          <span className="font-mono">{wizForm.iban.length}/22</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* STEP: Documents */}
                {wizardSteps[stepIndex]?.id === 'docs' && (
                  <div className="space-y-4">
                    <h2 className="text-xl font-extrabold text-slate-900">
                      {t3(lang, 'Documents', 'Unterlagen', 'المستندات')}
                    </h2>
                    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 text-xs text-slate-600 space-y-3">
                      <div>
                        <p className="font-bold text-slate-800">
                          {t3(
                            lang,
                            'Supporting documents (ID / Passport, Tax ID letter, Health insurance card)',
                            'Nachweise (Ausweis / Reisepass, Steuer-ID, Krankenkassenkarte)',
                            'المستندات الداعمة (الهوية/الجواز، خطاب الرقم الضريبي، بطاقة التأمين)',
                          )}
                        </p>
                        <p className="mt-1 text-slate-500">
                          {t3(
                            lang,
                            'Optional: attach PDF or photo files now, or proceed to review.',
                            'Optional: PDF- oder Fotodateien jetzt anhängen oder direkt zur Übersicht.',
                            'اختياري: أرفق ملفات PDF أو صور الآن أو انتقل للمراجعة.',
                          )}
                        </p>
                      </div>
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
                        <Upload className="size-4 text-emerald-600" />
                        <span>{t3(lang, 'Choose files (PDF / Image)', 'Dateien auswählen (PDF / Bild)', 'اختر ملفات (PDF / صورة)')}</span>
                        <input
                          type="file"
                          multiple
                          accept=".pdf,.jpg,.jpeg,.png"
                          className="hidden"
                          onChange={(e) => {
                            const files = Array.from(e.target.files || []);
                            if (files.length > 0) {
                              setWizDocs((prev) => [...prev, ...files]);
                            }
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {wizDocs.length > 0 && (
                        <ul className="space-y-1.5 pt-1">
                          {wizDocs.map((file, idx) => (
                            <li
                              key={`${file.name}-${idx}`}
                              className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                            >
                              <span className="truncate font-medium text-slate-800">{file.name}</span>
                              <button
                                type="button"
                                onClick={() => setWizDocs((prev) => prev.filter((_, i) => i !== idx))}
                                className="ml-2 text-rose-600 font-bold hover:underline"
                              >
                                {t3(lang, 'Remove', 'Entfernen', 'إزالة')}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}

                {/* STEP: Review & send (Single summary form) */}
                {wizardSteps[stepIndex]?.id === 'review' && (
                  <div className="space-y-4">
                    <h2 className="text-xl font-extrabold text-slate-900">
                      {t3(lang, 'Review & send', 'Prüfen & senden', 'المراجعة والإرسال')}
                    </h2>
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <span className="text-slate-500">{t3(lang, 'Full name', 'Vollständiger Name', 'الاسم الكامل')}:</span>{' '}
                          <span className="font-bold text-slate-900">{wizForm.firstName || '—'} {wizForm.lastName || ''}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">{t3(lang, 'Date of birth', 'Geburtsdatum', 'تاريخ الميلاد')}:</span>{' '}
                          <span className="font-bold text-slate-900">{wizForm.dob || '—'}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">{t3(lang, 'Nationality', 'Staatsangehörigkeit', 'الجنسية')}:</span>{' '}
                          <span className="font-bold text-slate-900">{wizForm.nationality || '—'}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">{t3(lang, 'Address', 'Adresse', 'العنوان')}:</span>{' '}
                          <span className="font-bold text-slate-900">
                            {[wizForm.street, wizForm.postcode, wizForm.city].filter(Boolean).join(', ') || '—'}
                          </span>
                        </div>
                        {needsWorkPermit && (
                          <div>
                            <span className="text-slate-500">{t3(lang, 'Work permit', 'Arbeitserlaubnis', 'تصريح العمل')}:</span>{' '}
                            <span className="font-mono font-bold text-slate-900">{wizForm.workPermitNumber || '—'}</span>
                          </div>
                        )}
                        <div>
                          <span className="text-slate-500">{t3(lang, 'Job title', 'Tätigkeit', 'المسمى الوظيفي')}:</span>{' '}
                          <span className="font-bold text-slate-900">{wizForm.roleTitle || '—'} ({wizForm.employmentType})</span>
                        </div>
                        <div>
                          <span className="text-slate-500">{t3(lang, 'Monthly gross', 'Bruttogehalt', 'الراتب الإجمالي')}:</span>{' '}
                          <span className="font-mono font-bold text-slate-900">€ {wizForm.monthlyGrossEur || '0'}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">{t3(lang, 'Tax ID / Class', 'Steuer-ID / Klasse', 'الرقم الضريبي')}:</span>{' '}
                          <span className="font-mono font-bold text-slate-900">{wizForm.taxId || '—'} / {wizForm.taxClass}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">{t3(lang, 'SV-Nr. / Health', 'SV-Nr. / Kasse', 'التأمين')}:</span>{' '}
                          <span className="font-mono font-bold text-slate-900">{wizForm.ssn || '—'}</span>{' '}
                          <span className="text-slate-700">{wizForm.healthInsurance ? `(${wizForm.healthInsurance})` : ''}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">IBAN:</span>{' '}
                          <span className="font-mono font-bold text-slate-900">{wizForm.iban || '—'}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* WIZARD FOOTER: Back / Next + Save Draft */}
                <div className="space-y-3 border-t border-slate-100 pt-4">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        stepIndex > 0 ? setStepIndex((i) => i - 1) : setScreen('choose')
                      }
                      className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-5 py-3 text-sm font-bold text-slate-800"
                    >
                      {t3(lang, 'Back', 'Zurück', 'رجوع')}
                    </button>
                    <button
                      type="button"
                      onClick={handleWizardNext}
                      className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 py-3 text-sm font-extrabold text-white transition"
                    >
                      {stepIndex === wizardSteps.length - 1
                        ? t3(lang, 'Submit employee to FinTax', 'An FinTax senden', 'إرسال إلى FinTax')
                        : t3(lang, 'Next', 'Weiter', 'التالي')}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleWizardSaveDraft}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-bold text-indigo-600 hover:text-indigo-800"
                  >
                    <Save className="size-3.5" />
                    <span>{t3(lang, 'Save draft', 'Entwurf speichern', 'حفظ المسودة')}</span>
                  </button>
                </div>
              </div>
            )}

            {/* ==================== SCREEN: ts (Timesheets) ==================== */}
            {screen === 'ts' && (
              <form
                onSubmit={handleSendTimesheets}
                className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs space-y-5"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-extrabold text-slate-900">
                    {t3(lang, 'Timesheets', 'Stundenzettel', 'سجلات الدوام')}
                  </h2>
                  <span className="rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-bold text-amber-800">
                    {t3(lang, 'Due 25th of month', 'Frist: 25. des Monats', 'الموعد: 25 من الشهر')}
                  </span>
                </div>

                {/* Month Pill Selector */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700">
                    {t3(lang, 'Month', 'Monat', 'الشهر')}
                  </label>
                  <div className="flex flex-wrap gap-2.5">
                    {(
                      [
                        {
                          key: '2026-10',
                          label: t3(lang, 'October 2026', 'Oktober 2026', 'أكتوبر 2026'),
                        },
                        {
                          key: '2026-11',
                          label: t3(lang, 'November 2026', 'November 2026', 'نوفمبر 2026'),
                        },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => setTsMonth(m.key)}
                        className={`rounded-full px-5 py-2.5 text-sm font-bold border transition ${
                          tsMonth === m.key
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Mode Switch: Photo or file | Type in hours */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700">
                    {t3(
                      lang,
                      'How would you like to send the hours?',
                      'Wie möchten Sie die Stunden übermitteln?',
                      'كيف تفضل إرسال الساعات؟',
                    )}
                  </label>
                  <div className="grid grid-cols-2 rounded-2xl border border-slate-200 bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setTsMode('file')}
                      className={`rounded-xl py-2.5 text-xs sm:text-sm font-bold transition ${
                        tsMode === 'file'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t3(lang, 'Photo or file', 'Foto oder Datei', 'صورة أو ملف')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTsMode('hours')}
                      className={`rounded-xl py-2.5 text-xs sm:text-sm font-bold transition ${
                        tsMode === 'hours'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t3(lang, 'Type in hours', 'Stunden eintippen', 'إدخال الساعات')}
                    </button>
                  </div>
                </div>

                {tsError && (
                  <p className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-700">
                    {tsError}
                  </p>
                )}

                {tsMode === 'file' ? (
                  <label className="cursor-pointer flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 hover:border-emerald-600 p-8 text-center transition">
                    <Upload className="size-6 text-emerald-600" />
                    <span className="text-sm font-bold text-slate-900">
                      {tsFile
                        ? tsFile.name
                        : t3(
                            lang,
                            'Upload timesheet photo, PDF, or Excel',
                            'Stundenzettel als Foto, PDF oder Excel hochladen',
                            'ارفع صورة أو ملف PDF أو Excel',
                          )}
                    </span>
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        setTsFile(e.target.files?.[0] || null);
                        setTsError(null);
                      }}
                    />
                  </label>
                ) : (
                  <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                    {activeTeam.map((emp) => (
                      <div
                        key={emp.id}
                        className="p-4 flex items-center justify-between gap-4 bg-white"
                      >
                        <div>
                          <div className="text-sm font-bold text-slate-900">
                            {emp.firstName} {emp.lastName}
                          </div>
                          <div className="text-xs text-slate-500">
                            {emp.status === 'draft' ? '—' : emp.employmentType}
                          </div>
                        </div>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          placeholder={t3(lang, 'Hours', 'Stunden', 'ساعات')}
                          value={tsHoursMap[emp.id] || ''}
                          onChange={(e) =>
                            setTsHoursMap((prev) => ({ ...prev, [emp.id]: e.target.value }))
                          }
                          className="w-28 rounded-xl border border-slate-300 px-3 py-2 text-right text-sm font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={tsUploading}
                  className="w-full rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60 py-3.5 text-sm font-extrabold text-white shadow-sm transition"
                >
                  {tsUploading
                    ? t3(lang, 'Uploading…', 'Wird hochgeladen…', 'جارٍ الرفع…')
                    : t3(lang, 'Send to tax office', 'An Kanzlei senden', 'إرسال إلى مكتب الضرائب')}
                </button>
              </form>
            )}

            {/* ==================== SCREEN: employee_detail (Sick Note, Pay Change, Leaving) ==================== */}
            {screen === 'employee_detail' && selectedEmployee && (
              <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs space-y-5">
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-3.5">
                    <div className="flex size-12 items-center justify-center rounded-2xl bg-slate-900 text-sm font-extrabold text-white">
                      {getInitials(selectedEmployee.firstName, selectedEmployee.lastName)}
                    </div>
                    <div>
                      <h2 className="text-lg font-extrabold text-slate-900">
                        {selectedEmployee.firstName} {selectedEmployee.lastName}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {selectedEmployee.roleTitle} · {selectedEmployee.employmentType} · €
                        {selectedEmployee.monthlyGrossEur.toLocaleString('de-DE')}/mo
                      </p>
                    </div>
                  </div>
                  {selectedEmployee.isTransitionRange && (
                    <span className="rounded-md bg-amber-50 border border-amber-200 px-2.5 py-1 text-xs font-bold text-amber-800">
                      {t3(lang, 'Transition range', 'Übergangsbereich', 'نطاق انتقالي')}
                    </span>
                  )}
                </div>

                {/* Employee Lifecycle Actions (Sick note, Pay change, Leaving — never delete) */}
                {selectedEmployee.status !== 'left' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setActiveSubAction('sick')}
                      className="rounded-2xl border border-slate-200 hover:border-slate-300 p-3.5 text-left transition"
                    >
                      <HeartPulse className="size-5 text-rose-600 mb-1.5" />
                      <div className="text-xs font-extrabold text-slate-900">
                        {t3(lang, 'Report sick note', 'Krankmeldung', 'إبلاغ عن إجازة مرضية')}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setNewGrossPay(String(selectedEmployee.monthlyGrossEur));
                        setActiveSubAction('pay');
                      }}
                      className="rounded-2xl border border-slate-200 hover:border-slate-300 p-3.5 text-left transition"
                    >
                      <Wallet className="size-5 text-emerald-600 mb-1.5" />
                      <div className="text-xs font-extrabold text-slate-900">
                        {t3(lang, 'Pay change', 'Gehaltsänderung', 'تعديل الراتب')}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveSubAction('leave')}
                      className="rounded-2xl border border-slate-200 hover:border-rose-300 p-3.5 text-left transition"
                    >
                      <LogOut className="size-5 text-slate-600 mb-1.5" />
                      <div className="text-xs font-extrabold text-slate-900">
                        {t3(lang, 'Report leaving', 'Austritt melden', 'إبلاغ عن ترك العمل')}
                      </div>
                    </button>
                  </div>
                )}

                {/* Full Employee Details */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                      {t3(lang, 'Employee details', 'Mitarbeiterdaten', 'بيانات الموظف')}
                    </h3>
                    <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-bold text-slate-700 capitalize">
                      {selectedEmployee.status}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-slate-500">{t3(lang, 'Full name', 'Vollständiger Name', 'الاسم الكامل')}:</span>{' '}
                      <span className="font-bold text-slate-900">{selectedEmployee.firstName} {selectedEmployee.lastName}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">{t3(lang, 'Date of birth', 'Geburtsdatum', 'تاريخ الميلاد')}:</span>{' '}
                      <span className="font-bold text-slate-900">{selectedEmployee.dob || '—'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">{t3(lang, 'Nationality', 'Staatsangehörigkeit', 'الجنسية')}:</span>{' '}
                      <span className="font-bold text-slate-900">{selectedEmployee.nationality || '—'}</span>
                    </div>
                    {selectedEmployee.workPermitNumber && (
                      <div>
                        <span className="text-slate-500">{t3(lang, 'Work permit', 'Arbeitserlaubnis', 'تصريح العمل')}:</span>{' '}
                        <span className="font-mono font-bold text-slate-900">
                          {selectedEmployee.workPermitNumber}
                        </span>
                      </div>
                    )}
                    <div>
                      <span className="text-slate-500">{t3(lang, 'Phone / Email', 'Telefon / E-Mail', 'الهاتف / البريد')}:</span>{' '}
                      <span className="font-bold text-slate-900">
                        {[selectedEmployee.phone, selectedEmployee.email].filter(Boolean).join(' · ') || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">{t3(lang, 'Start date', 'Eintrittsdatum', 'تاريخ البدء')}:</span>{' '}
                      <span className="font-bold text-slate-900">{selectedEmployee.startDate || '—'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">{t3(lang, 'Monthly gross', 'Bruttogehalt', 'الراتب الإجمالي')}:</span>{' '}
                      <span className="font-mono font-bold text-slate-900">€ {selectedEmployee.monthlyGrossEur || 0}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">{t3(lang, 'Tax ID', 'Steuer-ID', 'الرقم الضريبي')}:</span>{' '}
                      <span className="font-mono font-bold text-slate-900">
                        {selectedEmployee.taxId || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">{t3(lang, 'SV-Nr. / Health', 'SV-Nr. / Kasse', 'التأمين')}:</span>{' '}
                      <span className="font-mono font-bold text-slate-900">{selectedEmployee.ssn || '—'}</span>{' '}
                      <span className="text-slate-700">{selectedEmployee.healthInsurance ? `(${selectedEmployee.healthInsurance})` : ''}</span>
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-slate-500">IBAN:</span>{' '}
                      <span className="font-mono font-bold text-slate-900">{selectedEmployee.iban || '—'}</span>
                    </div>
                  </div>
                </div>

                {/* Sub-form: Sick note */}
                {activeSubAction === 'sick' && (
                  <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                    <h3 className="text-sm font-bold text-slate-900">
                      {t3(lang, 'Sick leave period (eAU)', 'Krankheitszeitraum (eAU)', 'فترة الإجازة المرضية')}
                    </h3>
                    <div className="grid grid-cols-2 gap-3">
                      <input
                        type="date"
                        value={sickFromDate}
                        onChange={(e) => setSickFromDate(e.target.value)}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                      <input
                        type="date"
                        value={sickToDate}
                        onChange={(e) => setSickToDate(e.target.value)}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const saved = await submitPayrollRecord('payroll_employee_update', 'submitted', {
                          update_type: 'sick_leave',
                          employee_id: selectedEmployee.id,
                          employee_name: `${selectedEmployee.firstName} ${selectedEmployee.lastName}`,
                          from_date: sickFromDate,
                          to_date: sickToDate,
                        });
                        if (!saved) return;
                        setActiveSubAction('none');
                        notify(
                          t3(
                            lang,
                            'Sick leave period reported to FinTax.',
                            'Krankmeldung an FinTax übermittelt.',
                            'تم إرسال الإجازة المرضية إلى FinTax.',
                          ),
                        );
                      }}
                      className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
                    >
                      {t3(lang, 'Send sick note info', 'Krankmeldung senden', 'إرسال')}
                    </button>
                  </div>
                )}

                {/* Sub-form: Pay Change (Auto-updates Transition Range / Midijob badge) */}
                {activeSubAction === 'pay' && (
                  <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                    <h3 className="text-sm font-bold text-slate-900">
                      {t3(lang, 'New monthly gross pay (€)', 'Neues Bruttogehalt (€)', 'الراتب الإجمالي الجديد (€)')}
                    </h3>
                    <input
                      type="number"
                      value={newGrossPay}
                      onChange={(e) => setNewGrossPay(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const updatedGross = Number(newGrossPay) || selectedEmployee.monthlyGrossEur;
                        const saved = await submitPayrollRecord('payroll_employee_update', 'submitted', {
                          update_type: 'pay_change',
                          employee_id: selectedEmployee.id,
                          employee_name: `${selectedEmployee.firstName} ${selectedEmployee.lastName}`,
                          monthly_gross_eur: updatedGross,
                        });
                        if (!saved) return;
                        setEmployees((prev) =>
                          prev.map((e) =>
                            e.id === selectedEmployee.id
                              ? {
                                  ...e,
                                  monthlyGrossEur: updatedGross,
                                  isTransitionRange: isTransitionRangePay(updatedGross),
                                }
                              : e,
                          ),
                        );
                        setActiveSubAction('none');
                        notify(
                          t3(
                            lang,
                            'Pay change sent to FinTax.',
                            'Gehaltsänderung an FinTax gesendet.',
                            'تم إرسال تعديل الراتب إلى FinTax.',
                          ),
                        );
                      }}
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
                    >
                      {t3(lang, 'Save & notify FinTax', 'Speichern & senden', 'حفظ وإرسال')}
                    </button>
                  </div>
                )}

                {/* Sub-form: Leaving (Moves employee to Left tab — never deleted) */}
                {activeSubAction === 'leave' && (
                  <div className="rounded-2xl bg-rose-50/70 border border-rose-200 p-4 space-y-3">
                    <h3 className="text-sm font-bold text-rose-950">
                      {t3(
                        lang,
                        'Last working day (moves employee to Left tab)',
                        'Letzter Arbeitstag (verschiebt Mitarbeiter nach Ausgeschieden)',
                        'آخر يوم عمل (ينقل الموظف إلى قائمة السابقين)',
                      )}
                    </h3>
                    <input
                      type="date"
                      value={leavingDateInput}
                      onChange={(e) => setLeavingDateInput(e.target.value)}
                      className="w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      disabled={!leavingDateInput}
                      onClick={async () => {
                        const saved = await submitPayrollRecord('payroll_employee_update', 'submitted', {
                          update_type: 'exit',
                          employee_id: selectedEmployee.id,
                          employee_name: `${selectedEmployee.firstName} ${selectedEmployee.lastName}`,
                          last_working_day: leavingDateInput,
                        });
                        if (!saved) return;
                        setEmployees((prev) =>
                          prev.map((e) =>
                            e.id === selectedEmployee.id
                              ? { ...e, status: 'left', leaveDate: leavingDateInput }
                              : e,
                          ),
                        );
                        setActiveSubAction('none');
                        setTeamTab('left');
                        setScreen('home');
                        notify(
                          t3(
                            lang,
                            'Employee moved to Left and deregistration sent to FinTax.',
                            'Mitarbeiter unter Ausgeschieden gespeichert und Abmeldung gesendet.',
                            'تم نقل الموظف إلى السابقين وإرسال الإشعار.',
                          ),
                        );
                      }}
                      className="rounded-xl bg-rose-600 disabled:opacity-40 px-4 py-2 text-xs font-bold text-white"
                    >
                      {t3(lang, 'Confirm leaving date', 'Austritt bestätigen', 'تأكيد تاريخ الترك')}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* RIGHT 5 COLUMNS: PAYSLIPS & PAYROLL DOCUMENTS ARCHIVE */}
          <aside
            className={`${
              showArchiveDrawer ? 'block' : 'hidden'
            } lg:block lg:col-span-5 sticky top-6`}
          >
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs">
              <AreaDocumentPage
                {...props}
                area="lohn"
                description={t3(
                  lang,
                  'Payslips, timesheets, and employee documents shared with FinTax appear here.',
                  'Hier erscheinen Lohnabrechnungen, Stundenzettel und Personalunterlagen, die mit FinTax geteilt wurden.',
                  'تظهر هنا كشوف الرواتب وسجلات الدوام ومستندات الموظفين التي تمت مشاركتها مع FinTax.',
                )}
              />
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}