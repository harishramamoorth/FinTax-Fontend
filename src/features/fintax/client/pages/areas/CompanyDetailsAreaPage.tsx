'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Clock,
  FileCheck,
  FileText,
  FolderOpen,
  Keyboard,
  MessageSquareReply,
  PenTool,
  Plus,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { t3 } from '../../clientPageUtils';
import { resolveClientUploadPeriod } from '../../domain/clientDocumentArea';
import AreaDocumentPage from './AreaDocumentPage';
import type { ClientAreaPageProps } from './types';
import { uploadAccountingDriveFile } from '@/services/driveFiles';
import { replyToClientAreaRecord, type ClientAreaRecord, type JsonObject } from '../../api/clientAreaApi';
import {
  useClientAreaRecords,
  useCreateClientAreaRecord,
  useUpdateClientAreaDraft,
} from '../../api/clientAreaQueries';

// --- Domain Types ---

type LegalForm = 'sole_proprietorship' | 'gmbh_ug';
type BusinessSituation = 'new' | 'existing_no_adviser' | 'switching_adviser' | '';
type DataSourceTag = 'by_you' | 'from_document' | 'by_fintax';
type WorkflowStage = 'setup' | 'contacts' | 'documents' | 'sign';

interface TaggedValue {
  value: string;
  source: DataSourceTag;
}

interface ContactPerson {
  id: string;
  name: string;
  role: string;
  phone: string;
  email: string;
  whatsappConsent: boolean;
  whatsappConsentDate?: string;
}

interface FinTaxOfficeQuery {
  id: string;
  itemId: string;
  stage: WorkflowStage;
  author: string;
  date: string;
  message: string;
  resolved: boolean;
  replyText?: string;
  replyFile?: string;
  replyFileId?: string;
}

interface ChecklistContext {
  legalForm: LegalForm | '';
  situation: BusinessSituation;
  hasEmployees: boolean | null;
}

interface ChecklistRequirement {
  id: string;
  titleEn: string;
  titleDe: string;
  titleAr: string;
  hintEn: string;
  hintDe: string;
  hintAr: string;
  supportsUpload: boolean;
  supportsTypeIn: boolean;
  show: (ctx: ChecklistContext) => boolean;
  req: (ctx: ChecklistContext) => boolean;
}

interface ItemAnswer {
  done: boolean;
  summary?: string;
  source?: DataSourceTag;
  fileName?: string;
  fileId?: string;
  typedValue?: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function objectValue(value: unknown): Record<string, unknown> {
  return isObject(value) ? value : {};
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function sanitizeVatIdInput(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.startsWith('DE')) {
    return `DE${cleaned.slice(2).replace(/\D/g, '').slice(0, 9)}`;
  }
  return cleaned.slice(0, 14);
}

// --- Adaptive Checklist Matrix (ITEMS[].show / req) ---

const DOCUMENT_REQUIREMENTS: ChecklistRequirement[] = [
  {
    id: 'directors_id',
    titleEn: 'ID of all managing directors and shareholders',
    titleDe: 'Ausweis aller Geschäftsführer und Gesellschafter',
    titleAr: 'هوية جميع المديرين التنفيذيين والمساهمين',
    hintEn: 'Valid ID card or passport (front & back)',
    hintDe: 'Gültiger Personalausweis oder Reisepass (Vorder- und Rückseite)',
    hintAr: 'بطاقة هوية سارية أو جواز سفر (الوجه والخلف)',
    supportsUpload: true,
    supportsTypeIn: false,
    show: () => true,
    req: () => true,
  },
  {
    id: 'trade_registration',
    titleEn: 'Trade registration (Gewerbeanmeldung)',
    titleDe: 'Gewerbeanmeldung',
    hintEn: 'Trade office registration certificate',
    hintDe: 'Bescheinigung des Gewerbeamts',
    titleAr: 'السجل التجاري',
    hintAr: 'شهادة التسجيل التجاري الرسمية',
    supportsUpload: true,
    supportsTypeIn: false,
    show: (c) => c.legalForm === 'sole_proprietorship' || c.situation === 'existing_no_adviser' || c.situation === 'switching_adviser',
    req: (c) => c.legalForm === 'sole_proprietorship' || c.situation === 'switching_adviser',
  },
  {
    id: 'notary_documents',
    titleEn: 'Notary documents (GmbH / UG)',
    titleDe: 'Notarielle Unterlagen (GmbH / UG)',
    titleAr: 'وثائق كاتب العدل',
    hintEn: 'Articles of association, shareholder list & commercial register filing',
    hintDe: 'Gesellschaftsvertrag, Gesellschafterliste & Handelsregisteranmeldung',
    hintAr: 'عقد التأسيس، قائمة المساهمين وطلب السجل التجاري',
    supportsUpload: true,
    supportsTypeIn: false,
    show: (c) => c.legalForm === 'gmbh_ug',
    req: (c) => c.legalForm === 'gmbh_ug',
  },
  {
    id: 'business_bank',
    titleEn: 'Business bank account',
    titleDe: 'Geschäftskonto',
    titleAr: 'الحساب البنكي التجاري',
    hintEn: 'Upload bank card/statement (OCR) or type IBAN directly',
    hintDe: 'Bankkarte/Kontoauszug hochladen (OCR) oder IBAN eintippen',
    hintAr: 'ارفع صورة البطاقة/الكشف أو أدخل رقم IBAN',
    supportsUpload: true,
    supportsTypeIn: true,
    show: () => true,
    req: () => true,
  },
  {
    id: 'previous_adviser',
    titleEn: 'Previous tax adviser & data handover consent',
    titleDe: 'Bisheriger Steuerberater & Übernahme-Einwilligung',
    titleAr: 'المستشار الضريبي السابق وموافقة نقل البيانات',
    hintEn: 'FinTax requests all historical accounting records directly from them',
    hintDe: 'FinTax fordert alle historischen Buchhaltungsdaten direkt an',
    hintAr: 'يطلب FinTax جميع السجلات المحاسبية السابقة مباشرة منهم',
    supportsUpload: false,
    supportsTypeIn: true,
    show: (c) => c.situation === 'switching_adviser',
    req: (c) => c.situation === 'switching_adviser',
  },
  {
    id: 'tax_number',
    titleEn: 'Tax number (Steuernummer)',
    titleDe: 'Steuernummer',
    titleAr: 'الرقم الضريبي',
    hintEn: 'Shown on your latest tax assessment or Finanzamt letter',
    hintDe: 'Aus Ihrem letzten Steuerbescheid oder Finanzamt-Schreiben',
    hintAr: 'يظهر في آخر إشعار ضريبي أو رسالة من مكتب الضرائب',
    supportsUpload: true,
    supportsTypeIn: true,
    show: (c) => c.situation === 'existing_no_adviser' || c.situation === 'switching_adviser',
    req: (c) => c.situation === 'switching_adviser',
  },
  {
    id: 'shareholders_tax_ids',
    titleEn: 'Shareholders’ personal tax IDs (11 digits)',
    titleDe: 'Persönliche Steuer-IDs der Gesellschafter (11 Ziffern)',
    titleAr: 'الأرقام الضريبية الشخصية للمساهمين',
    hintEn: 'Upload Federal Tax Office letter or enter the 11-digit IDs',
    hintDe: 'Schreiben vom Bundeszentralamt für Steuern hochladen oder eintippen',
    hintAr: 'ارفع رسالة مكتب الضرائب الفيدرالي أو أدخل الأرقام',
    supportsUpload: true,
    supportsTypeIn: true,
    show: (c) => c.legalForm === 'gmbh_ug' || c.situation === 'switching_adviser',
    req: (c) => c.situation === 'switching_adviser',
  },
  {
    id: 'company_bg_number',
    titleEn: 'Company number (Betriebsnummer) & BG data',
    titleDe: 'Betriebsnummer & Berufsgenossenschaft (BG)',
    titleAr: 'رقم المنشأة وبيانات التأمين المهني',
    hintEn: 'Optional — if you already run payroll',
    hintDe: 'Optional — falls bereits Lohnabrechnungen laufen',
    hintAr: 'اختياري — إذا كنت تدير كشوف الرواتب بالفعل',
    supportsUpload: true,
    supportsTypeIn: true,
    show: (c) => c.hasEmployees === true && (c.situation === 'existing_no_adviser' || c.situation === 'switching_adviser'),
    req: () => false,
  },
  {
    id: 'bg_pin',
    titleEn: 'BG PIN',
    titleDe: 'BG-PIN',
    titleAr: 'رقم PIN للتأمين المهني',
    hintEn: 'Upload the BG PIN letter if you have received one',
    hintDe: 'Laden Sie das BG-PIN-Schreiben hoch, falls Sie es erhalten haben',
    hintAr: 'ارفع خطاب PIN الخاص بالتأمين المهني إذا استلمته',
    supportsUpload: true,
    supportsTypeIn: false,
    show: (c) => c.hasEmployees === true && (c.situation === 'existing_no_adviser' || c.situation === 'switching_adviser'),
    req: () => false,
  },
];

function emptyAnswers(): Record<string, ItemAnswer> {
  const answers: Record<string, ItemAnswer> = {};
  DOCUMENT_REQUIREMENTS.forEach(({ id }) => {
    answers[id] = { done: false };
  });
  return answers;
}

const IMMEDIATE_NOTIFICATION_SECTORS = [
  'Restaurant / hotel',
  'Construction',
  'Logistics & transport',
  'Security & cleaning',
];

const FINTAX_MANAGED_TASKS = [
  {
    en: 'Tax registration questionnaire with the tax office',
    de: 'Fragebogen zur steuerlichen Erfassung beim Finanzamt',
    ar: 'استبيان التسجيل الضريبي لدى مكتب الضرائب',
  },
  {
    en: 'Apply for tax number and, if needed, VAT ID',
    de: 'Beantragung der Steuernummer und ggf. USt-IdNr.',
    ar: 'طلب الرقم الضريبي ورقم ضريبة القيمة المضافة',
  },
  {
    en: 'Trade registration after entry in the commercial register',
    de: 'Gewerbeanmeldung nach Handelsregistereintragung',
    ar: 'التسجيل التجاري بعد القيد في السجل التجاري',
  },
  {
    en: 'Check transparency register entry',
    de: 'Prüfung der Eintragung im Transparenzregister',
    ar: 'التحقق من القيد في سجل الشفافية',
  },
  {
    en: 'Apply for employer number & BG registration',
    de: 'Beantragung der Betriebsnummer & BG-Anmeldung',
    ar: 'طلب رقم صاحب العمل والتسجيل لدى هيئة التأمين المهني',
  },
];

// --- Main Component ---

export default function CompanyDetailsAreaPage(props: ClientAreaPageProps) {
  const { lang } = props;
  const recordsQuery = useClientAreaRecords('stamm', true, props.clientKey || '');
  const createRecord = useCreateClientAreaRecord('stamm');
  const updateRecord = useUpdateClientAreaDraft('stamm');

  // Guided Workflow Navigation
  const [stage, setStage] = useState<WorkflowStage>('setup');
  const [showAllDataDrawer, setShowAllDataDrawer] = useState<boolean>(false);
  const [showActionDropdown, setShowActionDropdown] = useState<boolean>(false);
  const [showArchivePanel, setShowArchivePanel] = useState<boolean>(false);

  // Core 3 Adaptive Questions
  const [legalForm, setLegalForm] = useState<LegalForm | ''>('');
  const [situation, setSituation] = useState<BusinessSituation>('');
  const [hasEmployees, setHasEmployees] = useState<boolean | null>(null);

  // Master Data Fields with Provenance Tags
  const [companyMeta, setCompanyMeta] = useState<{
    name: TaggedValue;
    address: TaggedValue;
    industry: TaggedValue;
    vatId: TaggedValue;
  }>({
    name: { value: props.companyName || '', source: 'by_you' },
    address: { value: '', source: 'by_you' },
    industry: { value: '', source: 'by_you' },
    vatId: { value: '', source: 'by_fintax' },
  });
  const [taxOffice, setTaxOffice] = useState('');

  // Contact Persons (Required: >= 1 with name + phone or email, explicit WhatsApp consent + date)
  const [contacts, setContacts] = useState<ContactPerson[]>([]);

  // Previous Adviser Handover Details
  const [adviserHandover, setAdviserHandover] = useState({
    firmName: '',
    contact: '',
    consent: false,
  });

  // Document Checklist Submissions
  const [answers, setAnswers] = useState<Record<string, ItemAnswer>>(emptyAnswers);

  // Inline Type-In State
  const [typingItemId, setTypingItemId] = useState<string | null>(null);
  const [typingText, setTypingText] = useState<string>('');

  // Digital Power of Attorney Signature State
  const [poaSigned, setPoaSigned] = useState<boolean>(false);
  const [poaSignerName, setPoaSignerName] = useState<string>('');
  const [poaSignedDate, setPoaSignedDate] = useState<string | null>(null);

  // Draft & Submission Status
  const [isDraft, setIsDraft] = useState<boolean>(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    tone: 'error' | 'success';
    message: string;
  } | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [savingRecord, setSavingRecord] = useState(false);
  const [activeRecordId, setActiveRecordId] = useState('');
  const [activeRecordStatus, setActiveRecordStatus] = useState<'draft' | 'submitted' | 'in_review' | 'needs_information' | 'approved' | 'rejected' | 'done'>('draft');
  const [hydratedRecordId, setHydratedRecordId] = useState('');
  const [hydratedClientKey, setHydratedClientKey] = useState('');

  // Office Queries ("Query from FinTax")
  const [queries, setQueries] = useState<FinTaxOfficeQuery[]>([]);
  const [replyTextMap, setReplyTextMap] = useState<Record<string, string>>({});
  const [replyFileMap, setReplyFileMap] = useState<Record<string, File>>({});

  // --- Computed Adaptive Rules & Progress ---

  const context: ChecklistContext = useMemo(
    () => ({ legalForm, situation, hasEmployees }),
    [legalForm, situation, hasEmployees],
  );

  const visibleDocItems = useMemo(
    () => DOCUMENT_REQUIREMENTS.filter((item) => item.show(context)),
    [context],
  );

  const requiredDocItems = useMemo(
    () => visibleDocItems.filter((item) => item.req(context)),
    [visibleDocItems, context],
  );

  const companyInfoValid =
    companyMeta.name.value.trim().length > 0 &&
    companyMeta.address.value.trim().length > 0 &&
    companyMeta.industry.value.trim().length > 0;
  const profileValid = Boolean(legalForm && situation && hasEmployees !== null);

  const contactsValid = useMemo(
    () =>
      contacts.some(
        (c) => c.name.trim().length > 0 && (c.phone.trim().length > 0 || c.email.trim().length > 0),
      ),
    [contacts],
  );

  // Required items include the business profile, company details, contact, documents, and signature.
  const totalRequiredCount = 4 + requiredDocItems.length;
  const completedRequiredCount = useMemo(() => {
    const docsCompleted = requiredDocItems.filter((item) => answers[item.id]?.done).length;
    return (
      (profileValid ? 1 : 0) +
      (companyInfoValid ? 1 : 0) +
      (contactsValid ? 1 : 0) +
      docsCompleted +
      (poaSigned ? 1 : 0)
    );
  }, [requiredDocItems, answers, profileValid, companyInfoValid, contactsValid, poaSigned]);

  const progressPercent = Math.round((completedRequiredCount / totalRequiredCount) * 100);

  const openQueries = useMemo(() => queries.filter((q) => !q.resolved), [queries]);

  const latestRecord = recordsQuery.data?.find((record) => record.record_type === 'company_details');

  useEffect(() => {
    if (!recordsQuery.isSuccess) return;
    const clientKey = props.clientKey || '';
    if (hydratedClientKey !== clientKey) {
      setCompanyMeta({
        name: { value: props.companyName || '', source: 'by_you' },
        address: { value: '', source: 'by_you' },
        industry: { value: '', source: 'by_you' },
        vatId: { value: '', source: 'by_fintax' },
      });
      setTaxOffice('');
      setLegalForm('');
      setSituation('');
      setHasEmployees(null);
      setContacts([]);
      setAdviserHandover({ firmName: '', contact: '', consent: false });
      setAnswers(emptyAnswers());
      setPoaSigned(false);
      setPoaSignerName('');
      setPoaSignedDate(null);
      setStage('setup');
      setActiveRecordId('');
      setActiveRecordStatus('draft');
      setIsDraft(false);
      setQueries([]);
      setReplyTextMap({});
      setReplyFileMap({});
      setHydratedRecordId('');
      setHydratedClientKey(clientKey);
      return;
    }
    if (!latestRecord) {
      if (hydratedRecordId !== 'none') {
        setCompanyMeta((current) => ({
          ...current,
          name: { ...current.name, value: props.companyName || '' },
        }));
        setTaxOffice('');
        setLegalForm('');
        setSituation('');
        setHasEmployees(null);
        setContacts([]);
        setAdviserHandover({ firmName: '', contact: '', consent: false });
        setAnswers(emptyAnswers());
        setPoaSigned(false);
        setPoaSignerName('');
        setPoaSignedDate(null);
        setStage('setup');
        setActiveRecordId('');
        setActiveRecordStatus('draft');
        setIsDraft(false);
        setQueries([]);
        setReplyTextMap({});
        setReplyFileMap({});
        setHydratedRecordId('none');
      }
      return;
    }

    setActiveRecordId(latestRecord.id);
    setActiveRecordStatus(latestRecord.status);
    setIsDraft(latestRecord.status === 'draft');
    const queryText = stringValue(latestRecord.data.query_text);
    setQueries(queryText ? [{
      id: latestRecord.id,
      itemId: 'company_details',
      stage: 'documents',
      author: stringValue(latestRecord.data.query_author) || 'FinTax',
      date: latestRecord.updated_at ? new Date(latestRecord.updated_at).toLocaleDateString() : '',
      message: queryText,
      resolved: latestRecord.status !== 'needs_information',
    }] : []);

    const hydrateKey = `${latestRecord.id}:${latestRecord.updated_at || ''}`;
    if (hydratedRecordId === hydrateKey) return;
    const data = latestRecord.data;
    const fieldSources = isObject(data.field_sources) ? data.field_sources : {};
    const defaultSrc: 'by_you' | 'from_document' | 'by_fintax' = stringValue(data.created_by_admin) ? 'by_fintax' : 'by_you';
    const pickSource = (
      key: string,
      fallback: 'by_you' | 'from_document' | 'by_fintax',
    ): 'by_you' | 'from_document' | 'by_fintax' => {
      const s = stringValue(fieldSources[key]);
      return s === 'from_document' || s === 'by_fintax' || s === 'by_you' ? s : fallback;
    };
    setCompanyMeta({
      name: { value: stringValue(data.company_name) || props.companyName || '', source: pickSource('company_name', defaultSrc) },
      address: { value: stringValue(data.address), source: pickSource('address', defaultSrc) },
      industry: { value: stringValue(data.industry), source: pickSource('industry', defaultSrc) },
      vatId: { value: stringValue(data.vat_id), source: pickSource('vat_id', 'by_fintax') },
    });
    setTaxOffice(stringValue(data.tax_office));
    const rawLegal = stringValue(data.legal_form).toLowerCase();
    setLegalForm(
      rawLegal === 'sole_proprietorship' || rawLegal.includes('einzel') || rawLegal.includes('freiberuf')
        ? 'sole_proprietorship'
        : rawLegal === 'gmbh_ug' || rawLegal.includes('gmbh') || rawLegal.includes('ug') || rawLegal === 'gbr' || rawLegal === 'ohg' || rawLegal === 'kg'
          ? 'gmbh_ug'
          : '',
    );
    setSituation(data.situation === 'new' || data.situation === 'existing_no_adviser' || data.situation === 'switching_adviser'
      ? data.situation
      : '');
    setHasEmployees(typeof data.has_employees === 'boolean' ? data.has_employees : null);
    setStage(data.workflow_stage === 'contacts' || data.workflow_stage === 'documents' || data.workflow_stage === 'sign'
      ? data.workflow_stage
      : 'setup');
    const savedContacts = Array.isArray(data.contacts) ? data.contacts.map(objectValue) : [];
    setContacts(savedContacts.filter((contact) => Object.keys(contact).length > 0).map((contact, index) => ({
      id: stringValue(contact.id) || `contact-${index + 1}`,
      name: stringValue(contact.name),
      role: stringValue(contact.role),
      phone: stringValue(contact.phone),
      email: stringValue(contact.email),
      whatsappConsent: contact.whatsappConsent === true,
      whatsappConsentDate: stringValue(contact.whatsappConsentDate) || undefined,
    })));
    const savedAnswers = objectValue(data.answers);
    const restoredAnswers: Record<string, ItemAnswer> = {};
    for (const requirement of DOCUMENT_REQUIREMENTS) {
      const adminAlias = requirement.id === 'directors_id'
        ? 'ids'
        : requirement.id === 'business_bank'
          ? 'bank_account'
          : '';
      const clientAnswer = objectValue(savedAnswers[requirement.id]);
      const adminAnswer = adminAlias ? objectValue(savedAnswers[adminAlias]) : {};
      const answer = adminAnswer.done === true ? adminAnswer : clientAnswer;
      const source = answer.source === 'from_document' || answer.source === 'by_fintax' || answer.source === 'by_you'
        ? answer.source
        : undefined;
      restoredAnswers[requirement.id] = {
        done: answer.done === true,
        summary: stringValue(answer.summary) || undefined,
        source,
        fileName: stringValue(answer.fileName) || undefined,
        fileId: stringValue(answer.fileId) || undefined,
        typedValue: stringValue(answer.typedValue) || undefined,
      };
    }
    const employerDetails = [stringValue(data.company_number), stringValue(data.bg_data)].filter(Boolean).join(' · ');
    const adminPrefillMap: Array<[string, string]> = [
      ['tax_number', stringValue(data.tax_number)],
      ['business_bank', stringValue(data.iban)],
      ['shareholders_tax_ids', stringValue(data.shareholders_tax_ids)],
      ['company_bg_number', employerDetails],
    ];
    for (const [itemId, val] of adminPrefillMap) {
      if (val && !restoredAnswers[itemId]?.done) {
        restoredAnswers[itemId] = {
          done: true,
          summary: val,
          typedValue: val,
          source: 'by_fintax',
        };
      }
    }
    setAnswers(restoredAnswers);
    const handover = isObject(data.adviser_handover) ? data.adviser_handover : {};
    setAdviserHandover({
      firmName: stringValue(handover.firmName),
      contact: stringValue(handover.contact),
      consent: handover.consent === true,
    });
    setPoaSigned(data.poa_signed === true);
    setPoaSignerName(stringValue(data.poa_signer_name));
    setPoaSignedDate(stringValue(data.poa_signed_date) || null);
    setHydratedRecordId(hydrateKey);
  }, [hydratedClientKey, hydratedRecordId, latestRecord, props.clientKey, props.companyName, recordsQuery.isSuccess]);

  const recordDataForSave = (answersToSave: Record<string, ItemAnswer> = answers): JsonObject => {
    const currentData = latestRecord?.data || {};
    const savedAnswers: JsonObject = {};
    Object.entries(answersToSave).forEach(([id, answer]) => {
      const entry: JsonObject = { done: answer.done };
      if (answer.summary) entry.summary = answer.summary;
      if (answer.source) entry.source = answer.source;
      if (answer.fileName) entry.fileName = answer.fileName;
      if (answer.fileId) entry.fileId = answer.fileId;
      if (answer.typedValue) entry.typedValue = answer.typedValue;
      savedAnswers[id] = entry;
    });
    for (const [adminKey, clientKey] of [['ids', 'directors_id'], ['bank_account', 'business_bank']] as const) {
      if (answersToSave[clientKey]) {
        savedAnswers[adminKey] = savedAnswers[clientKey];
      }
    }
    const fileIds = [...new Set(Object.values(answersToSave).map((answer) => answer.fileId).filter((id): id is string => Boolean(id)))];
    const valueFromAnswer = (key: string) => answersToSave[key]?.typedValue?.trim() || '';
    const fieldSources = isObject(currentData.field_sources) ? currentData.field_sources : {};
    return {
      ...currentData,
      company_name: companyMeta.name.value,
      address: companyMeta.address.value,
      industry: companyMeta.industry.value,
      vat_id: companyMeta.vatId.value,
      tax_office: taxOffice,
      iban: valueFromAnswer('business_bank') || stringValue(currentData.iban),
      tax_number: valueFromAnswer('tax_number') || stringValue(currentData.tax_number),
      shareholders_tax_ids: valueFromAnswer('shareholders_tax_ids') || stringValue(currentData.shareholders_tax_ids),
      workflow_stage: stage,
      legal_form: legalForm,
      situation,
      has_employees: hasEmployees,
      contacts: contacts.map((contact) => ({
        id: contact.id,
        name: contact.name,
        role: contact.role,
        phone: contact.phone,
        email: contact.email,
        whatsappConsent: contact.whatsappConsent,
        whatsappConsentDate: contact.whatsappConsentDate || null,
      })),
      adviser_handover: {
        firmName: adviserHandover.firmName,
        contact: adviserHandover.contact,
        consent: adviserHandover.consent,
      },
      answers: savedAnswers,
      file_ids: fileIds,
      poa_signed: poaSigned,
      poa_signer_name: poaSignerName,
      poa_signed_date: poaSignedDate,
      field_sources: {
        ...fieldSources,
        company_name: companyMeta.name.source,
        address: companyMeta.address.source,
        industry: companyMeta.industry.source,
        vat_id: companyMeta.vatId.source,
        tax_office: 'by_you',
      },
    };
  };

  const persistCompanyDetails = async (
    status: 'draft' | 'submitted',
    answersToSave: Record<string, ItemAnswer> = answers,
  ) => {
    const data = recordDataForSave(answersToSave);
    const saved = activeRecordId && activeRecordStatus === 'draft'
      ? await updateRecord.mutateAsync({ id: activeRecordId, data, status })
      : await createRecord.mutateAsync({ record_type: 'company_details', status, data });
    setActiveRecordId(saved.id);
    setActiveRecordStatus(saved.status);
    setHydratedRecordId(`${saved.id}:${saved.updated_at || ''}`);
    return saved;
  };

  // Action Needed Queue: Open Queries first, then missing required items
  const actionNeededList = useMemo(() => {
    const queue: { id: string; stage: WorkflowStage; label: string; isQuery: boolean }[] = [];

    for (const q of openQueries) {
      queue.push({
        id: q.id,
        stage: q.stage,
        label: `${t3(lang, 'FinTax Query', 'FinTax-Rückfrage', 'استفسار FinTax')}: ${q.message}`,
        isQuery: true,
      });
    }

    if (!profileValid) {
      queue.push({
        id: 'missing-profile',
        stage: 'setup',
        label: t3(lang, 'Choose legal form, business situation, and employee status', 'Rechtsform, Situation und Mitarbeiterstatus auswählen', 'حدد الشكل القانوني ووضع الشركة والموظفين'),
        isQuery: false,
      });
    }

    if (!companyInfoValid) {
      queue.push({
        id: 'missing-company',
        stage: 'setup',
        label: t3(lang, 'Company name, address & industry', 'Firmenname, Adresse & Branche', 'بيانات الشركة الأساسية'),
        isQuery: false,
      });
    }

    if (!contactsValid) {
      queue.push({
        id: 'missing-contacts',
        stage: 'contacts',
        label: t3(lang, 'At least one contact person', 'Mindestens ein Ansprechpartner', 'جهة اتصال واحدة على الأقل'),
        isQuery: false,
      });
    }

    for (const doc of requiredDocItems) {
      if (!answers[doc.id]?.done) {
        queue.push({
          id: `missing-${doc.id}`,
          stage: 'documents',
          label: t3(lang, doc.titleEn, doc.titleDe, doc.titleAr),
          isQuery: false,
        });
      }
    }

    if (!poaSigned) {
      queue.push({
        id: 'missing-poa',
        stage: 'sign',
        label: t3(
          lang,
          'Digital signature on Power of Attorney',
          'Digitale Unterschrift auf der Vollmacht',
          'التوقيع الرقمي على التوكيل الرسمي',
        ),
        isQuery: false,
      });
    }

    return queue;
  }, [openQueries, profileValid, companyInfoValid, contactsValid, requiredDocItems, answers, poaSigned, lang]);

  const isImmediateNotificationSector = IMMEDIATE_NOTIFICATION_SECTORS.includes(
    companyMeta.industry.value,
  );

  // --- Handlers ---

  const renderSourceChip = (source: DataSourceTag) => {
    if (source === 'from_document') {
      return (
        <span className="inline-flex items-center rounded-md bg-sky-50 border border-sky-200 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
          {t3(lang, 'from document', 'aus Dokument', 'من مستند')}
        </span>
      );
    }
    if (source === 'by_fintax') {
      return (
        <span className="inline-flex items-center rounded-md bg-violet-50 border border-violet-200 px-2 py-0.5 text-[10px] font-semibold text-violet-800">
          {t3(lang, 'by FinTax', 'von FinTax', 'بواسطة FinTax')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
        {t3(lang, 'by you', 'von Ihnen', 'بواسطتك')}
      </span>
    );
  };

  const handleDocumentUpload = async (reqItem: ChecklistRequirement, file?: File) => {
    if (!file) return;
    const clientFolder = props.clientKey?.trim();
    if (!clientFolder) {
      setFeedbackBanner({
        tone: 'error',
        message: t3(
          lang,
          'Your client folder is not available. Please sign in again before uploading.',
          'Ihr Mandantenordner ist nicht verfügbar. Bitte melden Sie sich erneut an.',
          'مجلد العميل غير متاح. يرجى تسجيل الدخول مرة أخرى قبل الرفع.',
        ),
      });
      return;
    }

    setUploadingFile(true);
    setFeedbackBanner(null);
    setUploadProgress(null);
    let uploadedFileId = '';
    try {
      const uploaded = await uploadAccountingDriveFile(
        file,
        clientFolder,
        'Formation',
        reqItem.id,
        resolveClientUploadPeriod(props.activePeriod),
        {
          allowLocalFallback: false,
          createDemoOcrRecord: false,
          onProgress: setUploadProgress,
        },
      );
      uploadedFileId = uploaded.id;
      const nextAnswers: Record<string, ItemAnswer> = {
        ...answers,
        [reqItem.id]: {
          done: true,
          summary: file.name,
          source: 'from_document',
          fileName: file.name,
          fileId: uploadedFileId,
        },
      };
      setAnswers(nextAnswers);
      await persistCompanyDetails('draft', nextAnswers);
      setIsDraft(true);
      setFeedbackBanner({
        tone: 'success',
        message: t3(
          lang,
          `${file.name} uploaded and saved to your company details draft.`,
          `${file.name} wurde hochgeladen und in Ihrem Stammdatendraft gespeichert.`,
          `تم رفع ${file.name} وحفظه في مسودة بيانات الشركة.`,
        ),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Upload failed.';
      const message = uploadedFileId
        ? t3(
          lang,
          `The file uploaded, but its company details could not be saved: ${reason}`,
          `Die Datei wurde hochgeladen, aber konnte nicht in den Stammdaten gespeichert werden: ${reason}`,
          `تم رفع الملف، لكن تعذر حفظه في بيانات الشركة: ${reason}`,
        )
        : t3(lang, `Upload failed: ${reason}`, `Upload fehlgeschlagen: ${reason}`, `فشل الرفع: ${reason}`);
      setFeedbackBanner({ tone: 'error', message });
    } finally {
      setUploadingFile(false);
      setUploadProgress(null);
    }
  };

  const handleSaveTypedAnswer = (reqItem: ChecklistRequirement) => {
    if (!typingText.trim()) return;
    setAnswers((prev) => ({
      ...prev,
      [reqItem.id]: {
        done: true,
        summary: typingText.trim(),
        source: 'by_you',
        typedValue: typingText.trim(),
      },
    }));
    setTypingItemId(null);
    setTypingText('');
    setFeedbackBanner(null);
  };

  const handleResolveQuery = async (q: FinTaxOfficeQuery) => {
    const text = (replyTextMap[q.id] || '').trim();
    const file = replyFileMap[q.id];
    if (!text && !file) return;
    let replyFileId = '';

    if (file) {
      const clientFolder = props.clientKey?.trim();
      if (!clientFolder) {
        setFeedbackBanner({
          tone: 'error',
          message: t3(
            lang,
            'Your client folder is not available. Please sign in again before uploading.',
            'Ihr Mandantenordner ist nicht verfügbar. Bitte melden Sie sich erneut an.',
            'مجلد العميل غير متاح. يرجى تسجيل الدخول مرة أخرى قبل الرفع.',
          ),
        });
        return;
      }

      setUploadingFile(true);
      try {
        const uploaded = await uploadAccountingDriveFile(
          file,
          clientFolder,
          'Formation',
          'Company details reply',
          resolveClientUploadPeriod(props.activePeriod),
          { allowLocalFallback: false, createDemoOcrRecord: false },
        );
        replyFileId = uploaded.id;
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'Upload failed.';
        setFeedbackBanner({
          tone: 'error',
          message: t3(lang, `Upload failed: ${reason}`, `Upload fehlgeschlagen: ${reason}`, `فشل الرفع: ${reason}`),
        });
        setUploadingFile(false);
        return;
      }
      setUploadingFile(false);
    }

    try {
      await replyToClientAreaRecord('stamm', q.id, {
        text,
        file_ids: replyFileId ? [replyFileId] : [],
      });
      await recordsQuery.refetch();
    } catch (error) {
      setFeedbackBanner({
        tone: 'error',
        message: error instanceof Error ? error.message : t3(lang, 'Could not send your reply.', 'Ihre Antwort konnte nicht gesendet werden.', 'تعذر إرسال ردك.'),
      });
      return;
    }

    setQueries((prev) =>
      prev.map((item) =>
        item.id === q.id ? { ...item, resolved: true, replyText: text, replyFile: file?.name, replyFileId } : item,
      ),
    );

    if (file) {
      setAnswers((prev) => ({
        ...prev,
        [q.itemId]: {
          done: true,
          summary: `Updated upload: ${file.name}`,
          source: 'from_document',
          fileName: file.name,
          fileId: replyFileId,
        },
      }));
    }
  };

  const handleAddContactPerson = () => {
    setContacts((prev) => [
      ...prev,
      {
        id: `contact-${Date.now()}`,
        name: '',
        role: 'Authorized signatory',
        phone: '',
        email: '',
        whatsappConsent: false,
      },
    ]);
  };

  const handleUpdateContact = (id: string, patch: Partial<ContactPerson>) => {
    setContacts((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const next = { ...c, ...patch };
        if (typeof patch.whatsappConsent === 'boolean') {
          next.whatsappConsentDate = patch.whatsappConsent
            ? new Date().toISOString().slice(0, 10)
            : undefined;
        }
        return next;
      }),
    );
  };

  const handleSaveDraft = async () => {
    setSavingRecord(true);
    try {
      await persistCompanyDetails('draft');
      setIsDraft(true);
      setFeedbackBanner({
        tone: 'success',
        message: t3(
          lang,
          'Draft saved to your FinTax account.',
          'Entwurf in Ihrem FinTax-Konto gespeichert.',
          'تم حفظ المسودة في حساب FinTax الخاص بك.',
        ),
      });
    } catch (error) {
      setFeedbackBanner({
        tone: 'error',
        message: error instanceof Error ? error.message : t3(lang, 'Could not save your draft.', 'Entwurf konnte nicht gespeichert werden.', 'تعذر حفظ المسودة.'),
      });
    } finally {
      setSavingRecord(false);
    }
  };

  const handleFinalSubmit = async () => {
    if (actionNeededList.length > 0) {
      setFeedbackBanner({
        tone: 'error',
        message: t3(
          lang,
          `${actionNeededList.length} required item(s) or office queries still need your attention before sending.`,
          `Es sind noch ${actionNeededList.length} Pflichtangabe(n) oder Rückfragen offen, bevor Sie senden können.`,
          `لا يزال هناك ${actionNeededList.length} عنصر(عناصر) مطلوبة أو استفسارات مفتوحة قبل الإرسال.`,
        ),
      });
      setShowActionDropdown(true);
      return;
    }

    setSavingRecord(true);
    try {
      await persistCompanyDetails('submitted');
      setIsDraft(false);
      setFeedbackBanner({
        tone: 'success',
        message: t3(
          lang,
          'Your company details were sent to FinTax and are now visible to your adviser.',
          'Ihre Unternehmensdaten wurden an FinTax gesendet und sind jetzt für Ihre Beratung sichtbar.',
          'تم إرسال بيانات شركتك إلى FinTax وأصبحت مرئية لمستشارك.',
        ),
      });
    } catch (error) {
      setFeedbackBanner({
        tone: 'error',
        message: error instanceof Error ? error.message : t3(lang, 'Could not submit your company details.', 'Unternehmensdaten konnten nicht gesendet werden.', 'تعذر إرسال بيانات الشركة.'),
      });
    } finally {
      setSavingRecord(false);
    }
  };

  const stagesMeta: { key: WorkflowStage; step: number; label: string }[] = [
    { key: 'setup', step: 1, label: t3(lang, 'Company & Profile', 'Unternehmen', 'الشركة') },
    { key: 'contacts', step: 2, label: t3(lang, 'Contacts', 'Ansprechpartner', 'جهات الاتصال') },
    { key: 'documents', step: 3, label: t3(lang, 'Documents', 'Unterlagen', 'المستندات') },
    { key: 'sign', step: 4, label: t3(lang, 'Sign & Send', 'Vollmacht & Senden', 'التوقيع والإرسال') },
  ];

  const currentStageIndex = stagesMeta.findIndex((s) => s.key === stage);

  if (recordsQuery.isPending) {
    return (
      <div role="status" aria-live="polite" className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
        {t3(lang, 'Loading your saved company details…', 'Gespeicherte Unternehmensdaten werden geladen…', 'جارٍ تحميل بيانات شركتك المحفوظة…')}
      </div>
    );
  }

  if (recordsQuery.isError) {
    return (
      <section role="alert" className="mx-auto max-w-3xl space-y-3 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900">
        <p className="m-0 font-semibold">{recordsQuery.error instanceof Error ? recordsQuery.error.message : t3(lang, 'Could not load your saved company details.', 'Gespeicherte Unternehmensdaten konnten nicht geladen werden.', 'تعذر تحميل بيانات شركتك المحفوظة.')}</p>
        <button type="button" onClick={() => void recordsQuery.refetch()} className="min-h-10 rounded-xl border border-rose-300 bg-white px-4 font-semibold">
          {t3(lang, 'Try again', 'Erneut versuchen', 'حاول مرة أخرى')}
        </button>
      </section>
    );
  }

  return (
    <div className="min-h-screen bg-[#f4f5f7] text-slate-900 antialiased">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        {/* TOP HEADER & ACTION NEEDED BAR */}
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs">
              <Building2 className="size-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-slate-900">
                  {t3(lang, 'Company details', 'Unternehmensdaten', 'بيانات الشركة')}
                </h1>
                {isDraft && (
                  <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                    {t3(lang, 'Draft', 'Entwurf', 'مسودة')}
                  </span>
                )}
                {activeRecordId && !isDraft && (
                  <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-bold text-sky-800">
                    {activeRecordStatus === 'needs_information' || activeRecordStatus === 'rejected'
                      ? t3(lang, 'Needs your attention', 'Ihre Rückmeldung erforderlich', 'يتطلب انتباهك')
                      : activeRecordStatus === 'in_review'
                        ? t3(lang, 'In review', 'In Prüfung', 'قيد المراجعة')
                        : activeRecordStatus === 'approved' || activeRecordStatus === 'done'
                          ? t3(lang, 'Completed', 'Abgeschlossen', 'مكتمل')
                          : t3(lang, 'Sent to FinTax', 'An FinTax gesendet', 'تم الإرسال إلى FinTax')}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                {t3(
                  lang,
                  'Guided master-data onboarding · Shared with your FinTax adviser',
                  'Geführte Stammdaten-Erfassung · Für Ihre FinTax-Beratung verfügbar',
                  'إعداد البيانات الأساسية للشركة · متزامن مع FinTax',
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Collapsible Action Needed Pill */}
            {actionNeededList.length > 0 && (
              <button
                type="button"
                onClick={() => setShowActionDropdown((v) => !v)}
                className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 px-3.5 py-2 text-xs font-bold text-rose-900 transition"
              >
                <AlertTriangle className="size-4 text-rose-600" />
                <span>{t3(lang, 'Action needed', 'Handlungsbedarf', 'إجراء مطلوب')}</span>
                <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-extrabold text-white">
                  {actionNeededList.length}
                </span>
                {showActionDropdown ? (
                  <ChevronUp className="size-3.5" />
                ) : (
                  <ChevronDown className="size-3.5" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowArchivePanel((v) => !v)}
              className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition"
            >
              {t3(lang, 'Files', 'Archiv', 'الملفات')}
            </button>
          </div>
        </header>

        {/* EXPANDABLE ACTION NEEDED QUEUE (Open Queries first, clicking jumps directly to step) */}
        {showActionDropdown && actionNeededList.length > 0 && (
          <div className="rounded-2xl border border-rose-200 bg-white shadow-sm overflow-hidden">
            <div className="bg-rose-50/80 px-4 py-2.5 text-xs font-bold text-rose-900 border-b border-rose-100">
              {t3(
                lang,
                'Tap any item to jump straight to that step:',
                'Tippen Sie auf einen Punkt, um direkt dorthin zu springen:',
                'اضغط على أي عنصر للانتقال مباشرة إلى خطوته:',
              )}
            </div>
            <div className="divide-y divide-slate-100">
              {actionNeededList.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setStage(item.stage);
                    setShowActionDropdown(false);
                  }}
                  className="w-full px-4 py-3 text-left text-xs hover:bg-slate-50 flex items-center justify-between gap-3 transition"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`size-2 rounded-full shrink-0 ${
                        item.isQuery ? 'bg-rose-600' : 'bg-amber-500'
                      }`}
                    />
                    <span className="font-semibold text-slate-800 truncate">{item.label}</span>
                  </div>
                  <span className="shrink-0 font-bold text-indigo-600">
                    {t3(lang, 'Open →', 'Öffnen →', 'فتح ←')}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* VALIDATION / DRAFT FEEDBACK BANNER */}
        {feedbackBanner && (
          <div
            className={`rounded-2xl border p-4 flex items-center justify-between gap-3 text-sm font-medium ${
              feedbackBanner.tone === 'error'
                ? 'border-rose-300 bg-rose-50 text-rose-900'
                : 'border-emerald-300 bg-emerald-50 text-emerald-900'
            }`}
          >
            <span>{feedbackBanner.message}</span>
            <button
              type="button"
              onClick={() => setFeedbackBanner(null)}
              className="opacity-60 hover:opacity-100"
            >
              <X className="size-4" />
            </button>
          </div>
        )}

        {/* GUIDED 4-STAGE STEPPER BAR */}
        <nav
          aria-label="Onboarding steps"
          className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-2xs"
        >
          {stagesMeta.map((s) => {
            const active = stage === s.key;
            const hasStepBlocker = actionNeededList.some((a) => a.stage === s.key);
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => setStage(s.key)}
                className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-left transition ${
                  active
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold ${
                      active ? 'bg-emerald-400 text-slate-950' : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {s.step}
                  </span>
                  <span className="text-xs font-bold truncate">{s.label}</span>
                </div>
                {hasStepBlocker && (
                  <span
                    className="size-2 shrink-0 rounded-full bg-rose-500"
                    title="Action needed"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* MAIN 12-COLUMN WORKSPACE */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* LEFT 7 COLUMNS: ACTIVE STAGE WORKFLOW */}
          <div className="lg:col-span-7 space-y-5">
            {/* ==================== STAGE 1: COMPANY SETUP & 3 QUESTIONS ==================== */}
            {stage === 'setup' && (
              <div className="space-y-5">
                {/* Question 1: Legal form */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                    {t3(lang, 'Step 1A · Legal Structure', 'Schritt 1A · Rechtsform', 'الشكل القانوني')}
                  </div>
                  <h2 className="text-base font-bold text-slate-900">
                    {t3(
                      lang,
                      'What is your company’s legal form?',
                      'Welche Rechtsform hat Ihr Unternehmen?',
                      'ما هو الشكل القانوني لشركتك؟',
                    )}
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(
                      [
                        {
                          id: 'sole_proprietorship',
                          title: t3(
                            lang,
                            'Sole proprietorship',
                            'Einzelunternehmen',
                            'مؤسسة فردية',
                          ),
                          sub: t3(
                            lang,
                            'Incl. freelancers (Freiberufler)',
                            'Inkl. Freiberufler',
                            'يشمل أصحاب المهن الحرة',
                          ),
                        },
                        {
                          id: 'gmbh_ug',
                          title: 'GmbH / UG',
                          sub: t3(
                            lang,
                            'Limited liability company',
                            'Kapitalgesellschaft',
                            'شركة ذات مسؤولية محدودة',
                          ),
                        },
                      ] as const
                    ).map((opt) => {
                      const selected = legalForm === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setLegalForm(opt.id)}
                          className={`rounded-xl border-2 p-4 text-left transition ${
                            selected
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 text-slate-900'
                          }`}
                        >
                          <div className="text-sm font-bold">{opt.title}</div>
                          <div
                            className={`text-xs mt-0.5 ${
                              selected ? 'text-slate-300' : 'text-slate-500'
                            }`}
                          >
                            {opt.sub}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Question 2: Situation */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                    {t3(lang, 'Step 1B · Onboarding Mode', 'Schritt 1B · Situation', 'وضع الشركة')}
                  </div>
                  <h2 className="text-base font-bold text-slate-900">
                    {t3(
                      lang,
                      'What is your current business situation?',
                      'Wie ist Ihre aktuelle Ausgangslage?',
                      'ما هو الوضع الحالي لشركتك؟',
                    )}
                  </h2>
                  <div className="space-y-2.5">
                    {(
                      [
                        {
                          id: 'new',
                          title: t3(lang, 'New business', 'Neugründung', 'تأسيس شركة جديدة'),
                          sub: t3(
                            lang,
                            'No tax number yet — FinTax handles registrations for you.',
                            'Noch keine Steuernummer — FinTax übernimmt die Anmeldungen.',
                            'لا يوجد رقم ضريبي بعد — تتولى FinTax التسجيلات.',
                          ),
                        },
                        {
                          id: 'existing_no_adviser',
                          title: t3(
                            lang,
                            'Existing business without tax adviser',
                            'Bestehendes Unternehmen ohne Steuerberater',
                            'شركة قائمة بدون مستشار ضريبي',
                          ),
                          sub: t3(
                            lang,
                            'You handled taxes yourself until now.',
                            'Sie haben Ihre Steuern bisher selbst erledigt.',
                            'كنت تدير ضرائبك بنفسك حتى الآن.',
                          ),
                        },
                        {
                          id: 'switching_adviser',
                          title: t3(
                            lang,
                            'Existing business, switching tax adviser',
                            'Bestehendes Unternehmen, Steuerberaterwechsel',
                            'شركة قائمة، تغيير المستشار الضريبي',
                          ),
                          sub: t3(
                            lang,
                            'We request historical data directly from your previous adviser.',
                            'Wir fordern Vorjahresdaten direkt beim bisherigen Berater an.',
                            'نطلب البيانات السابقة مباشرة من مستشارك السابق.',
                          ),
                        },
                      ] as const
                    ).map((opt) => {
                      const selected = situation === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSituation(opt.id)}
                          className={`w-full rounded-xl border-2 p-3.5 text-left transition flex items-center justify-between gap-3 ${
                            selected
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 text-slate-900'
                          }`}
                        >
                          <div>
                            <div className="text-sm font-bold">{opt.title}</div>
                            <div
                              className={`text-xs mt-0.5 ${
                                selected ? 'text-slate-300' : 'text-slate-500'
                              }`}
                            >
                              {opt.sub}
                            </div>
                          </div>
                          {selected && <CheckCircle2 className="size-5 shrink-0 text-emerald-400" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Question 3: Employees + Core Master Data Inputs */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
                  <div className="space-y-2">
                    <h2 className="text-base font-bold text-slate-900">
                      {situation === 'new'
                        ? t3(
                            lang,
                            'Do you plan to hire employees?',
                            'Planen Sie Mitarbeiter einzustellen?',
                            'هل تخطط لتوظيف موظفين؟',
                          )
                        : situation
                          ? t3(
                              lang,
                              'Do you employ staff?',
                              'Beschäftigen Sie Mitarbeiter?',
                              'هل لديك موظفون؟',
                            )
                          : t3(
                              lang,
                              'Do you have or plan to hire employees?',
                              'Beschäftigen Sie Mitarbeiter oder planen Sie Einstellungen?',
                              'هل لديك موظفون أو تخطط لتوظيفهم؟',
                            )}
                    </h2>
                    <div className="flex gap-2.5">
                      {[
                        { val: true, label: t3(lang, 'Yes', 'Ja', 'نعم') },
                        { val: false, label: t3(lang, 'No', 'Nein', 'لا') },
                      ].map((choice) => (
                        <button
                          key={String(choice.val)}
                          type="button"
                          onClick={() => setHasEmployees(choice.val)}
                          className={`rounded-xl px-5 py-2 text-xs font-bold border transition ${
                            hasEmployees === choice.val
                              ? 'bg-slate-900 border-slate-900 text-white'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {choice.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <hr className="border-slate-100" />

                  {/* Company Name, Address & Industry */}
                  <div className="grid grid-cols-1 gap-3.5">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {t3(lang, 'Company name *', 'Firmenname *', 'اسم الشركة *')}
                      </label>
                      <input
                        type="text"
                        value={companyMeta.name.value}
                        onChange={(e) =>
                          setCompanyMeta((prev) => ({
                            ...prev,
                            name: { value: e.target.value, source: 'by_you' },
                          }))
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {t3(lang, 'Business address *', 'Geschäftsadresse *', 'عنوان الشركة *')}
                      </label>
                      <input
                        type="text"
                        value={companyMeta.address.value}
                        onChange={(e) =>
                          setCompanyMeta((prev) => ({
                            ...prev,
                            address: { value: e.target.value, source: 'by_you' },
                          }))
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {t3(lang, 'Industry sector *', 'Branche *', 'القطاع *')}
                      </label>
                      <select
                        value={companyMeta.industry.value}
                        onChange={(e) =>
                          setCompanyMeta((prev) => ({
                            ...prev,
                            industry: { value: e.target.value, source: 'by_you' },
                          }))
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                      >
                        <option value="Restaurant / hotel">Restaurant / hotel</option>
                        <option value="Construction">Construction</option>
                        <option value="Logistics & transport">Logistics & transport</option>
                        <option value="Security & cleaning">Security & cleaning</option>
                        <option value="IT & Software">IT & Software</option>
                        <option value="Retail & E-Commerce">Retail & E-Commerce</option>
                        <option value="Consulting">Consulting</option>
                      </select>
                      {hasEmployees && isImmediateNotificationSector && (
                        <p className="mt-1.5 rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs text-amber-900">
                          {t3(
                            lang,
                            'Note: This industry activates Immediate Notification (Sofortmeldung) in Payroll.',
                            'Hinweis: Diese Branche aktiviert die Sofortmeldung in der Lohnbuchhaltung.',
                            'ملاحظة: هذا القطاع يفعّل الإخطار الفوري في كشوف الرواتب.',
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== STAGE 2: CONTACT PERSONS & WHATSAPP CONSENT ==================== */}
            {stage === 'contacts' && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      {t3(lang, 'Authorized contact persons *', 'Ansprechpartner *', 'جهات الاتصال المعتمدة *')}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {t3(
                        lang,
                        'Required: at least one contact with name and phone or email. WhatsApp is only used with explicit consent.',
                        'Erforderlich: mindestens ein Kontakt mit Name sowie Telefon oder E-Mail. WhatsApp wird nur mit Einwilligung genutzt.',
                        'مطلوب: جهة اتصال واحدة على الأقل بالاسم والهاتف أو البريد الإلكتروني.',
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddContactPerson}
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-3 py-2 text-xs font-bold text-white transition"
                  >
                    <Plus className="size-3.5" />
                    <span>{t3(lang, 'Add person', 'Person hinzufügen', 'إضافة شخص')}</span>
                  </button>
                </div>

                <div className="space-y-4">
                  {contacts.map((person, idx) => (
                    <div
                      key={person.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-500">
                          {t3(lang, 'Contact', 'Kontakt', 'جهة اتصال')} #{idx + 1}
                        </span>
                        {contacts.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setContacts((prev) => prev.filter((c) => c.id !== person.id))
                            }
                            className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline"
                          >
                            <Trash2 className="size-3.5" />
                            <span>{t3(lang, 'Remove', 'Entfernen', 'حذف')}</span>
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            {t3(lang, 'Full name *', 'Vollständiger Name *', 'الاسم الكامل *')}
                          </label>
                          <input
                            type="text"
                            value={person.name}
                            onChange={(e) =>
                              handleUpdateContact(person.id, { name: e.target.value })
                            }
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            {t3(lang, 'Role', 'Rolle', 'المنصب')}
                          </label>
                          <select
                            value={person.role}
                            onChange={(e) =>
                              handleUpdateContact(person.id, { role: e.target.value })
                            }
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                          >
                            <option value="Managing director">
                              {t3(lang, 'Managing director', 'Geschäftsführer', 'المدير التنفيذي')}
                            </option>
                            <option value="Owner / Founder">
                              {t3(lang, 'Owner / Founder', 'Inhaber / Gründer', 'المالك / المؤسس')}
                            </option>
                            <option value="Office / Accounting">
                              {t3(lang, 'Office / Accounting', 'Büro / Buchhaltung', 'المكتب / المحاسبة')}
                            </option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            {t3(lang, 'Phone / mobile', 'Telefon / Mobil', 'الهاتف / الجوال')}
                          </label>
                          <input
                            type="tel"
                            value={person.phone}
                            onChange={(e) =>
                              handleUpdateContact(person.id, { phone: e.target.value })
                            }
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            E-Mail
                          </label>
                          <input
                            type="email"
                            value={person.email}
                            onChange={(e) =>
                              handleUpdateContact(person.id, { email: e.target.value })
                            }
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                          />
                        </div>
                      </div>

                      {/* Explicit Withdrawable WhatsApp Consent with Timestamp */}
                      <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={person.whatsappConsent}
                          onChange={(e) =>
                            handleUpdateContact(person.id, { whatsappConsent: e.target.checked })
                          }
                          className="mt-0.5 size-4 accent-emerald-600"
                        />
                        <div className="text-xs text-slate-700 leading-relaxed">
                          <span>
                            {t3(
                              lang,
                              'I agree that FinTax may also contact me about my tax matters via WhatsApp. I can withdraw this consent at any time.',
                              'Ich bin einverstanden, dass FinTax mich zu meinen Steuerangelegenheiten auch per WhatsApp kontaktieren darf. Diese Einwilligung kann ich jederzeit widerrufen.',
                              'أوافق على أن تتواصل معي FinTax بشأن أموري الضريبية عبر واتساب. يمكنني سحب هذه الموافقة في أي وقت.',
                            )}
                          </span>
                          {person.whatsappConsent && person.whatsappConsentDate && (
                            <span className="mt-1 block font-semibold text-emerald-700">
                              ✓ {t3(lang, 'Consent stored with date:', 'Einwilligung gespeichert am:', 'تاريخ الموافقة:')}{' '}
                              {person.whatsappConsentDate}
                            </span>
                          )}
                        </div>
                      </label>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ==================== STAGE 3: ADAPTIVE DOCUMENTS & OCR + QUERIES ==================== */}
            {stage === 'documents' && (
              <div className="space-y-4">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {t3(lang, 'Tax registration details', 'Steuerliche Angaben', 'بيانات التسجيل الضريبي')}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {t3(lang, 'These details are shared with your FinTax adviser.', 'Diese Angaben werden mit Ihrem FinTax-Berater geteilt.', 'تتم مشاركة هذه البيانات مع مستشارك في FinTax.')}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700">
                        {t3(lang, 'Tax Office (Finanzamt)', 'Finanzamt', 'مكتب الضرائب')}
                      </label>
                      <input
                        maxLength={80}
                        value={taxOffice}
                        onChange={(event) => setTaxOffice(event.target.value.slice(0, 80))}
                        placeholder={t3(lang, 'e.g. Finanzamt Hanau', 'z. B. Finanzamt Hanau', 'مثال: Finanzamt Hanau')}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700">
                        {t3(lang, 'VAT ID (USt-IdNr.)', 'USt-IdNr.', 'رقم ضريبة القيمة المضافة')}
                      </label>
                      <input
                        maxLength={14}
                        value={companyMeta.vatId.value}
                        onChange={(event) =>
                          setCompanyMeta((current) => ({
                            ...current,
                            vatId: { value: sanitizeVatIdInput(event.target.value), source: 'by_you' },
                          }))
                        }
                        placeholder="DE123456789"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm uppercase text-slate-900 focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>
                </section>
                {visibleDocItems.map((item) => {
                  const ans = answers[item.id] || { done: false };
                  const isReq = item.req(context);
                  const itemQueries = queries.filter((q) => q.itemId === item.id && !q.resolved);

                  return (
                    <div
                      key={item.id}
                      className={`rounded-2xl border bg-white p-5 shadow-2xs space-y-3.5 transition ${
                        itemQueries.length > 0
                          ? 'border-rose-300 ring-2 ring-rose-100'
                          : ans.done
                          ? 'border-emerald-300'
                          : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div
                            className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full ${
                              ans.done
                                ? 'bg-emerald-600 text-white'
                                : 'border-2 border-slate-300 text-transparent'
                            }`}
                          >
                            <Check className="size-3.5 stroke-[3]" />
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm font-bold text-slate-900">
                                {t3(lang, item.titleEn, item.titleDe, item.titleAr)}
                              </h3>
                              {isReq ? (
                                <span className="rounded-md bg-rose-50 border border-rose-200 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                  {t3(lang, 'Required', 'Pflicht', 'مطلوب')}
                                </span>
                              ) : (
                                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                  {t3(lang, 'Optional', 'Optional', 'اختياري')}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {t3(lang, item.hintEn, item.hintDe, item.hintAr)}
                            </p>
                          </div>
                        </div>

                        {ans.done && ans.source && renderSourceChip(ans.source)}
                      </div>

                      {/* Extracted / Entered Summary */}
                      {ans.done && ans.summary && (
                        <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 px-3.5 py-2 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2">
                          <span>✓ {ans.summary}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setAnswers((prev) => ({ ...prev, [item.id]: { done: false } }))
                            }
                            className="text-emerald-700 hover:underline text-[11px]"
                          >
                            {t3(lang, 'Reset', 'Zurücksetzen', 'إعادة ضبط')}
                          </button>
                        </div>
                      )}

                      {/* Office Query Box (Red alert inside item) */}
                      {itemQueries.map((q) => (
                        <div
                          key={q.id}
                          className="rounded-xl border border-rose-300 bg-rose-50 p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-rose-800 flex items-center gap-1.5">
                              <MessageSquareReply className="size-4" />
                              {t3(lang, 'Query from FinTax', 'Rückfrage von FinTax', 'استفسار من FinTax')}
                            </span>
                            <span className="text-rose-600">
                              {q.author} · {q.date}
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm font-semibold text-rose-950">
                            {q.message}
                          </p>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={replyTextMap[q.id] || ''}
                              onChange={(e) =>
                                setReplyTextMap((prev) => ({ ...prev, [q.id]: e.target.value }))
                              }
                              placeholder={t3(
                                lang,
                                'Write your answer...',
                                'Ihre Antwort eingeben...',
                                'اكتب إجابتك...',
                              )}
                              className="flex-1 rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs text-slate-900"
                            />
                            <label className="cursor-pointer rounded-xl border border-rose-300 bg-white hover:bg-rose-100/60 px-3 py-2 text-xs font-bold text-rose-900 inline-flex items-center justify-center gap-1.5">
                              <Camera className="size-3.5" />
                              <span>
                                {replyFileMap[q.id]
                                  ? '1 file'
                                  : t3(lang, 'Attach file', 'Datei anhängen', 'إرفاق ملف')}
                              </span>
                              <input
                                type="file"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) {
                                    setReplyFileMap((prev) => ({ ...prev, [q.id]: f }));
                                  }
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              disabled={uploadingFile}
                              onClick={() => void handleResolveQuery(q)}
                              className="rounded-xl bg-rose-600 hover:bg-rose-700 disabled:cursor-wait disabled:opacity-60 px-4 py-2 text-xs font-bold text-white"
                            >
                              {t3(lang, 'Send answer', 'Antwort senden', 'إرسال')}
                            </button>
                          </div>
                        </div>
                      ))}

                      {/* Special Inline Form for Switching Adviser */}
                      {item.id === 'previous_adviser' && !ans.done && (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
                          <input
                            type="text"
                            value={adviserHandover.firmName}
                            onChange={(e) =>
                              setAdviserHandover((p) => ({ ...p, firmName: e.target.value }))
                            }
                            placeholder={t3(
                              lang,
                              'Previous tax adviser / firm name',
                              'Name des bisherigen Steuerberaters',
                              'اسم المستشار الضريبي السابق',
                            )}
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                          />
                          <input
                            type="text"
                            value={adviserHandover.contact}
                            onChange={(e) =>
                              setAdviserHandover((p) => ({ ...p, contact: e.target.value }))
                            }
                            placeholder={t3(
                              lang,
                              'Email or phone of previous adviser',
                              'E-Mail oder Telefon des bisherigen Beraters',
                              'البريد الإلكتروني أو الهاتف',
                            )}
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                          />
                          <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={adviserHandover.consent}
                              onChange={(e) =>
                                setAdviserHandover((p) => ({ ...p, consent: e.target.checked }))
                              }
                              className="mt-0.5 accent-slate-900"
                            />
                            <span>
                              {t3(
                                lang,
                                'I consent to FinTax requesting all accounting & tax documents from my previous adviser.',
                                'Ich bin einverstanden, dass FinTax alle Buchhaltungs- und Steuerunterlagen beim bisherigen Berater anfordert.',
                                'أوافق على قيام FinTax بطلب جميع المستندات من مستشاري السابق.',
                              )}
                            </span>
                          </label>
                          <button
                            type="button"
                            disabled={!adviserHandover.firmName.trim() || !adviserHandover.consent}
                            onClick={() =>
                              setAnswers((prev) => ({
                                ...prev,
                                previous_adviser: {
                                  done: true,
                                  summary: `${adviserHandover.firmName} (Transfer consent given)`,
                                  source: 'by_you',
                                },
                              }))
                            }
                            className="w-full rounded-xl bg-slate-900 disabled:opacity-40 py-2 text-xs font-bold text-white"
                          >
                            {t3(lang, 'Save adviser details', 'Beraterdaten speichern', 'حفظ البيانات')}
                          </button>
                        </div>
                      )}

                      {/* Inline Type-In Box */}
                      {typingItemId === item.id && (
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={typingText}
                            onChange={(e) => setTypingText(e.target.value)}
                            placeholder={
                              item.id === 'business_bank'
                                ? 'DE00 0000 0000 0000 0000 00'
                                : t3(lang, 'Type value...', 'Wert eingeben...', 'أدخل القيمة...')
                            }
                            className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveTypedAnswer(item)}
                            className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white"
                          >
                            {t3(lang, 'Save', 'Speichern', 'حفظ')}
                          </button>
                        </div>
                      )}

                      {/* Upload (OCR) & Type-In Buttons */}
                      {item.id !== 'previous_adviser' && (
                        <div className="flex flex-wrap gap-2">
                          {item.supportsUpload && (
                            <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 transition">
                              <Camera className="size-3.5 text-indigo-600" />
                              <span>
                                {uploadingFile
                                  ? uploadProgress === null
                                    ? t3(lang, 'Uploading…', 'Wird hochgeladen…', 'جارٍ الرفع…')
                                    : uploadProgress >= 100
                                      ? t3(lang, 'Saving…', 'Wird gespeichert…', 'جارٍ الحفظ…')
                                      : t3(lang, `Uploading ${uploadProgress}%`, `Wird hochgeladen: ${uploadProgress}%`, `جارٍ الرفع ${uploadProgress}%`)
                                  : t3(lang, 'Upload (OCR)', 'Hochladen (OCR)', 'رفع (OCR)')}
                              </span>
                              <input
                                type="file"
                                className="hidden"
                                disabled={uploadingFile}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  e.currentTarget.value = '';
                                  if (file) void handleDocumentUpload(item, file);
                                }}
                              />
                            </label>
                          )}
                          {item.supportsTypeIn && (
                            <button
                              type="button"
                              onClick={() => {
                                setTypingItemId((cur) => (cur === item.id ? null : item.id));
                                setTypingText(ans.typedValue || '');
                              }}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 transition"
                            >
                              <Keyboard className="size-3.5 text-slate-600" />
                              <span>{t3(lang, 'Type in', 'Eintippen', 'إدخال يدوي')}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* ==================== STAGE 4: POWER OF ATTORNEY SIGNATURE & SCOPE ==================== */}
            {stage === 'sign' && (
              <div className="space-y-5">
                {/* Digital Power of Attorney Card (Always Required) */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                        {t3(lang, 'Always required', 'Immer erforderlich', 'مطلوب دائماً')}
                      </span>
                      <h2 className="mt-1.5 text-base font-bold text-slate-900">
                        {t3(
                          lang,
                          'Engagement and Power of Attorney',
                          'Steuerberatungsvertrag und Vollmacht',
                          'عقد التكليف والتوكيل الرسمي',
                        )}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {t3(
                          lang,
                          'Sign digitally so FinTax may represent your company before the tax office and authorities.',
                          'Digital unterschreiben, damit FinTax Sie gegenüber Finanzamt und Behörden vertreten darf.',
                          'وقّع رقمياً لنتمكن من تمثيل شركتك أمام مكتب الضرائب والسلطات.',
                        )}
                      </p>
                    </div>
                    {poaSigned && <BadgeCheck className="size-6 shrink-0 text-emerald-600" />}
                  </div>

                  {poaSigned ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-center justify-between gap-3">
                      <div className="text-xs text-emerald-950">
                        <div className="font-bold">
                          ✓ {t3(lang, 'Digitally signed', 'Digital unterschrieben', 'تم التوقيع رقمياً')}
                        </div>
                        <div className="mt-0.5">
                          {poaSignerName} · {poaSignedDate}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPoaSigned(false)}
                        className="text-xs font-semibold text-emerald-800 hover:underline"
                      >
                        {t3(lang, 'Re-sign', 'Neu unterschreiben', 'إعادة التوقيع')}
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <label className="block text-xs font-bold text-slate-700">
                        {t3(
                          lang,
                          'Authorized signatory full name',
                          'Vollständiger Name des Zeichnungsberechtigten',
                          'الاسم الكامل للمفوض بالتوقيع',
                        )}
                      </label>
                      <input
                        type="text"
                        value={poaSignerName}
                        onChange={(e) => setPoaSignerName(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-serif italic text-base text-slate-900"
                      />
                      <button
                        type="button"
                        disabled={!poaSignerName.trim()}
                        onClick={() => {
                          setPoaSigned(true);
                          setPoaSignedDate(new Date().toLocaleDateString('de-DE'));
                          setFeedbackBanner(null);
                        }}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 py-3 text-xs font-bold text-white transition"
                      >
                        <PenTool className="size-4 text-emerald-400" />
                        <span>
                          {t3(lang, 'Sign digitally now', 'Jetzt digital unterschreiben', 'وقّع رقمياً الآن')}
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                {/* "We take care of this" Service Scope Card */}
                <div className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-5 space-y-2.5">
                  <h3 className="text-sm font-bold text-indigo-950">
                    {t3(
                      lang,
                      'What FinTax handles automatically for you',
                      'Darum kümmert sich FinTax automatisch',
                      'ما تتولاه FinTax تلقائياً نيابة عنك',
                    )}
                  </h3>
                  <ul className="space-y-1.5 text-xs text-indigo-900 list-disc pl-4">
                    {FINTAX_MANAGED_TASKS.map((t, i) => (
                      <li key={i}>{t3(lang, t.en, t.de, t.ar)}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* BOTTOM STEP NAVIGATION & DRAFT / SUBMIT BAR */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {currentStageIndex > 0 && (
                  <button
                    type="button"
                    onClick={() => setStage(stagesMeta[currentStageIndex - 1].key)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3.5 py-2.5 text-xs font-bold text-slate-700"
                  >
                    <ArrowLeft className="size-3.5" />
                    <span>{t3(lang, 'Previous', 'Zurück', 'السابق')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleSaveDraft}
                  disabled={savingRecord || uploadingFile}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Save className="size-3.5 text-slate-500" />
                  <span>{savingRecord ? t3(lang, 'Saving…', 'Wird gespeichert…', 'جارٍ الحفظ…') : t3(lang, 'Save draft', 'Entwurf speichern', 'حفظ المسودة')}</span>
                </button>
              </div>

              {currentStageIndex < stagesMeta.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setStage(stagesMeta[currentStageIndex + 1].key)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-5 py-2.5 text-xs font-bold text-white"
                >
                  <span>{t3(lang, 'Continue', 'Weiter', 'التالي')}</span>
                  <ArrowRight className="size-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleFinalSubmit}
                  disabled={savingRecord || uploadingFile}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-5 py-2.5 text-xs font-extrabold text-white shadow-xs disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Send className="size-3.5" />
                  <span>{savingRecord ? t3(lang, 'Sending…', 'Wird gesendet…', 'جارٍ الإرسال…') : t3(lang, 'Send to FinTax', 'An FinTax senden', 'إرسال إلى FinTax')}</span>
                </button>
              )}
            </div>
          </div>

          {/* RIGHT 5 COLUMNS: LIVE COMPANY PROFILE & SOURCE PROVENANCE CARD */}
          <aside className="lg:col-span-5 space-y-4 lg:sticky lg:top-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {t3(lang, 'Live Company Profile', 'Live-Unternehmensprofil', 'ملف الشركة المباشر')}
                  </span>
                  <h2 className="text-lg font-extrabold text-slate-900 mt-0.5">
                    {companyMeta.name.value || t3(lang, 'Unnamed company', 'Unbenannt', 'بدون اسم')}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {legalForm === 'gmbh_ug'
                      ? 'GmbH / UG'
                      : t3(lang, 'Sole proprietorship', 'Einzelunternehmen', 'مؤسسة فردية')}{' '}
                    ·{' '}
                    {situation === 'new'
                      ? t3(lang, 'New business', 'Neugründung', 'شركة جديدة')
                      : situation === 'existing_no_adviser'
                      ? t3(lang, 'Existing (no adviser)', 'Bestehend (ohne Berater)', 'قائمة بدون مستشار')
                      : t3(lang, 'Switching adviser', 'Beraterwechsel', 'تغيير المستشار')}
                  </p>
                </div>

                {isDraft && (
                  <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                    {t3(lang, 'Draft', 'Entwurf', 'مسودة')}
                  </span>
                )}
              </div>

              {/* Completion Meter */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-slate-700">
                    {completedRequiredCount} / {totalRequiredCount}{' '}
                    {t3(lang, 'required items done', 'Pflichtpunkte erledigt', 'عناصر مطلوبة مكتملة')}
                  </span>
                  <span className="text-emerald-700">{progressPercent}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>

              {/* Source-Tagged Profile Summary */}
              <div className="space-y-2 border-t border-slate-100 pt-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">
                    {t3(lang, 'Address', 'Adresse', 'العنوان')}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-slate-800 truncate max-w-[170px]">
                      {companyMeta.address.value}
                    </span>
                    {renderSourceChip(companyMeta.address.source)}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">
                    {t3(lang, 'Industry', 'Branche', 'القطاع')}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-slate-800">{companyMeta.industry.value}</span>
                    {renderSourceChip(companyMeta.industry.source)}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">USt-IdNr.</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-slate-700 truncate max-w-[170px]">
                      {companyMeta.vatId.value}
                    </span>
                    {renderSourceChip(companyMeta.vatId.source)}
                  </div>
                </div>

                {/* Toggle all collected fields */}
                <button
                  type="button"
                  onClick={() => setShowAllDataDrawer((v) => !v)}
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 py-2 text-xs font-bold text-slate-700 transition"
                >
                  {showAllDataDrawer
                    ? t3(lang, 'Hide collected fields', 'Felder ausblenden', 'إخفاء الحقول')
                    : t3(lang, 'View all collected data', 'Alle erfassten Daten anzeigen', 'عرض جميع البيانات')}
                </button>

                {showAllDataDrawer && (
                  <div className="mt-2 space-y-2 rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    {Object.entries(answers)
                      .filter(([, val]) => val.done && val.summary)
                      .map(([k, val]) => (
                        <div key={k} className="flex items-center justify-between gap-2">
                          <span className="text-slate-500 capitalize">{k.replace('_', ' ')}</span>
                          <div className="flex items-center gap-1.5 max-w-[65%]">
                            <span className="font-semibold text-slate-900 truncate">
                              {val.summary}
                            </span>
                            {val.source && renderSourceChip(val.source)}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>

            {/* Master Data Document Archive */}
            <div
              className={`${
                showArchivePanel ? 'block' : 'hidden'
              } lg:block rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs`}
            >
              <AreaDocumentPage
                {...props}
                area="stamm"
                description={t3(
                  lang,
                  'Company registration, IDs, and master-data documents shared with FinTax appear here.',
                  'Hier erscheinen Handelsregister-, Ausweis- und Stammdatenunterlagen, die mit FinTax geteilt wurden.',
                  'تظهر هنا مستندات تسجيل الشركة والهويات والبيانات الأساسية التي تمت مشاركتها مع FinTax.',
                )}
              />
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}