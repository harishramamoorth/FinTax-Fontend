'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  Eye,
  FilePlus2,
  FileText,
  Info,
  LoaderCircle,
  MailOpen,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { uploadAccountingDriveFile } from '@/services/driveFiles';
import { resolveClientUploadPeriod } from '../../domain/clientDocumentArea';
import type { AssistantLanguage } from '../../domain/clientAssistant';
import { t3 } from '../../clientPageUtils';
import {
  useClientAreaRecords,
  useCreateClientAreaRecord,
  useMarkClientAreaRecordPaid,
  useReplyToClientAreaRecord,
} from '../../api/clientAreaQueries';
import type { ClientAreaRecord, JsonObject, JsonValue } from '../../api/clientAreaApi';
import { fetchProtectedFileBlob } from '../../api/portalApi';
import {
  extractCorrespondenceFields,
  isManualEntryFallbackError,
  type ExtractedCorrespondenceFields,
} from '../../domain/correspondenceOcr';
import {
  deadlineTone,
  daysUntilDeadline,
  isCorrespondenceActionNeeded,
} from '../../domain/correspondenceRules';
import { processLocalDocument } from '../../processDocument';
import {
  ConfirmationScreen,
  DocumentViewer,
  EmptyState,
  FinTaxQueryBox,
  ReadingState,
  StatusBadge,
  UploadSourceSheet,
  type UploadFormat,
} from '../../components/area/AreaPrimitives';
import type { ClientAreaPageProps } from './types';

type CorrespondenceStage = 'list' | 'upLetter' | 'reading' | 'check' | 'detail' | 'viewer' | 'done';
type RequestedAction = 'information' | 'check' | 'reply' | 'objection';
type LetterField = keyof ExtractedCorrespondenceFields | 'receivedDate' | 'requestedAction';

interface LetterFormData extends ExtractedCorrespondenceFields {
  receivedDate: string;
  requestedAction: RequestedAction;
}

interface LetterEntry {
  record: ClientAreaRecord;
  data: Record<string, JsonValue>;
  subject: string;
  sender: string;
  reference: string;
  receivedDate: string;
  letterDate: string;
  deadline: string;
  amount: number;
  dueDate: string;
  isAssessment: boolean;
  assessmentChecked: boolean;
  paidMarked: boolean;
  fileIds: string[];
  fileNames: string[];
}

const EMPTY_FORM: LetterFormData = {
  sender: '',
  subject: '',
  letterDate: '',
  reference: '',
  deadline: '',
  amount: '',
  dueDate: '',
  receivedDate: '',
  requestedAction: 'check',
};

function valueAsText(value: JsonValue | undefined): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  return '';
}

function valueAsBoolean(value: JsonValue | undefined): boolean {
  return value === true;
}

function valueAsStringArray(value: JsonValue | undefined): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function asLetter(record: ClientAreaRecord): LetterEntry {
  const data = record.data as Record<string, JsonValue>;
  const amountValue = valueAsText(data.payable_amount_eur) || valueAsText(data.amount);
  const amount = Number(amountValue);
  return {
    record,
    data,
    subject:
      valueAsText(data.subject) ||
      valueAsText(data.title) ||
      record.record_type.replace(/[_-]+/g, ' '),
    sender: valueAsText(data.sender),
    reference: valueAsText(data.reference),
    receivedDate: valueAsText(data.received_date),
    letterDate: valueAsText(data.letter_date),
    deadline: valueAsText(data.deadline),
    amount: Number.isFinite(amount) ? amount : 0,
    dueDate: valueAsText(data.due_date),
    isAssessment: valueAsBoolean(data.is_assessment),
    assessmentChecked: valueAsBoolean(data.assessment_checked),
    paidMarked: valueAsBoolean(data.client_paid_marked),
    fileIds: valueAsStringArray(data.file_ids),
    fileNames: valueAsStringArray(data.file_names),
  };
}

function isClosed(letter: LetterEntry): boolean {
  return letter.record.status === 'approved' || letter.record.status === 'done';
}

function statusLabel(status: string, lang: AssistantLanguage): string {
  if (status === 'draft') return t3(lang, 'Draft', 'Entwurf', 'مسودة');
  if (status === 'in_review' || status === 'needs_information') {
    return t3(lang, 'In progress', 'In Bearbeitung', 'قيد التنفيذ');
  }
  if (status === 'approved' || status === 'done') return t3(lang, 'Done', 'Erledigt', 'مكتمل');
  if (status === 'rejected') return t3(lang, 'Needs review', 'Prüfung erforderlich', 'تحتاج إلى مراجعة');
  return t3(lang, 'New', 'Neu', 'جديد');
}

function localizedAction(action: string, lang: AssistantLanguage): string {
  if (action === 'information') return t3(lang, 'Information only', 'Nur zur Information', 'للعلم فقط');
  if (action === 'reply') return t3(lang, 'Please reply', 'Bitte beantworten', 'يرجى الرد');
  if (action === 'objection') return t3(lang, 'Objection / appeal', 'Einspruch prüfen', 'اعتراض');
  return t3(lang, 'Please check', 'Bitte prüfen', 'يرجى المراجعة');
}

function senderMonogram(sender: string): { code: string; accent: string } {
  const s = sender.toLowerCase();
  if (s.includes('finanzamt') || s.includes('tax')) {
    return { code: 'FA', accent: 'bg-indigo-100 text-indigo-800 border-indigo-200' };
  }
  if (s.includes('krankenkasse') || s.includes('health') || s.includes('aok') || s.includes('tk')) {
    return { code: 'KK', accent: 'bg-sky-100 text-sky-800 border-sky-200' };
  }
  if (s.includes('berufsgenossenschaft') || s.includes('bg') || s.includes('liability')) {
    return { code: 'BG', accent: 'bg-amber-100 text-amber-800 border-amber-200' };
  }
  if (s.includes('stadt') || s.includes('city') || s.includes('municipality') || s.includes('gewerbe')) {
    return { code: 'ST', accent: 'bg-teal-100 text-teal-800 border-teal-200' };
  }
  if (s.includes('ihk')) {
    return { code: 'IH', accent: 'bg-purple-100 text-purple-800 border-purple-200' };
  }
  const letters = sender
    .replace(/[^a-zA-ZäöüÄÖÜ]/g, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('')
    .slice(0, 2);
  return {
    code: letters || 'BR',
    accent: 'bg-slate-100 text-slate-700 border-slate-200',
  };
}

function fileKey(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

async function compressLetterPhoto(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(
      t3(
        'en',
        `Could not prepare ${file.name} for upload. Save the photo as JPEG or PNG and try again.`,
        `${file.name} konnte nicht vorbereitet werden. Speichern Sie das Foto als JPEG oder PNG und versuchen Sie es erneut.`,
        `تعذر تجهيز ${file.name} للرفع. احفظ الصورة بصيغة JPEG أو PNG ثم حاول مرة أخرى.`,
      ),
    );
  }
  const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (!context) {
    bitmap.close();
    throw new Error('Photo compression is not available in this browser.');
  }
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
  if (!blob) throw new Error(`Could not compress ${file.name}.`);
  const jpegName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
  return new File([blob], jpegName, { type: 'image/jpeg', lastModified: file.lastModified });
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function DeadlinePill({ deadline, lang }: { deadline: string; lang: AssistantLanguage }) {
  const daysLeft = daysUntilDeadline(deadline);
  const tone = deadlineTone(daysLeft);
  if (daysLeft === null) return null;

  // Red at <= 7 days, amber when soon, neutral slate otherwise
  const isUrgent = daysLeft <= 7 || tone === 'urgent';
  const color = isUrgent
    ? 'bg-rose-50 text-rose-700 border-rose-200'
    : tone === 'soon'
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-slate-100 text-slate-700 border-slate-200';

  const label =
    daysLeft < 0
      ? `${Math.abs(daysLeft)} ${t3(lang, 'days overdue', 'Tage überfällig', 'أيام متأخرة')}`
      : daysLeft === 0
        ? t3(lang, 'Due today', 'Heute fällig', 'مستحق اليوم')
        : `${daysLeft} ${t3(lang, 'days left', 'Tage verbleibend', 'أيام متبقية')}`;

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${color}`}
    >
      {label}
    </span>
  );
}

function VirtualizedArchive({
  letters,
  selectedId,
  onSelect,
  lang,
}: {
  letters: LetterEntry[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  lang: AssistantLanguage;
}) {
  const [scrollTop, setScrollTop] = useState(0);
  const itemHeight = 76;
  const viewportHeight = 380;
  const overscan = 4;
  const first = Math.max(0, Math.floor(scrollTop / itemHeight) - overscan);
  const visibleCount = Math.ceil(viewportHeight / itemHeight) + overscan * 2;
  const visible = letters.slice(first, first + visibleCount);
  const topPadding = first * itemHeight;
  const bottomPadding = Math.max(0, (letters.length - first - visible.length) * itemHeight);

  useEffect(() => setScrollTop(0), [letters]);

  return (
    <div
      role="region"
      aria-label={t3(lang, 'Archived letters', 'Archivierte Schreiben', 'الخطابات المؤرشفة')}
      tabIndex={0}
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      className="max-h-[380px] overflow-auto rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100"
      style={{ height: Math.min(viewportHeight, Math.max(itemHeight, letters.length * itemHeight)) }}
    >
      <ul className="m-0 p-0" role="list">
        {topPadding > 0 && <li aria-hidden="true" style={{ height: topPadding }} />}
        {visible.map((letter) => {
          const mono = senderMonogram(letter.sender || letter.subject);
          const active = selectedId === letter.record.id;
          return (
            <li key={letter.record.id} role="listitem" style={{ height: itemHeight }}>
              <button
                type="button"
                onClick={() => onSelect(letter.record.id)}
                className={`flex h-full w-full items-center justify-between gap-3 px-4 text-start transition ${
                  active ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`flex size-9 shrink-0 items-center justify-center rounded-xl border text-xs font-extrabold ${mono.accent}`}
                  >
                    {mono.code}
                  </span>
                  <div className="min-w-0">
                    <span className="block truncate text-sm font-bold text-slate-900">
                      {letter.subject}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-slate-500">
                      {letter.sender ||
                        t3(lang, 'Sender not identified', 'Absender unbekannt', 'المرسل غير معروف')}
                      {letter.letterDate ? ` · ${letter.letterDate}` : ''}
                      {letter.amount > 0
                        ? ` · ${new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-GB', {
                            style: 'currency',
                            currency: 'EUR',
                          }).format(letter.amount)} · ${t3(lang, 'Paid', 'Bezahlt', 'مدفوع')}`
                        : ''}
                    </span>
                  </div>
                </div>
                <span className="shrink-0 rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                  {t3(lang, 'Done', 'Erledigt', 'مكتمل')}
                </span>
              </button>
            </li>
          );
        })}
        {bottomPadding > 0 && <li aria-hidden="true" style={{ height: bottomPadding }} />}
      </ul>
    </div>
  );
}

function LetterInputField({
  lang,
  label,
  value,
  type = 'text',
  source = 'you',
  required = false,
  min,
  onChange,
  helper,
}: {
  lang: AssistantLanguage;
  label: string;
  value: string;
  type?: 'text' | 'date' | 'number';
  source?: 'document' | 'you';
  required?: boolean;
  min?: string;
  onChange: (value: string) => void;
  helper?: string;
}) {
  return (
    <label className="block space-y-1.5 text-start">
      <span className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-700">
        <span>
          {label}
          {required && <span className="text-rose-600" aria-hidden="true"> *</span>}
        </span>
        <span
          className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
            source === 'document'
              ? 'bg-sky-50 text-sky-800 border border-sky-200'
              : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
          }`}
        >
          {source === 'document'
            ? t3(lang, 'From letter', 'Aus dem Schreiben', 'من الخطاب')
            : t3(lang, 'Your entry', 'Ihre Angabe', 'إدخالك')}
        </span>
      </span>
      <input
        type={type}
        value={value}
        required={required}
        min={min}
        step={type === 'number' ? '0.01' : undefined}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
      />
      {helper && <span className="block text-xs leading-relaxed text-slate-500">{helper}</span>}
    </label>
  );
}

export default function CorrespondenceAreaPage({
  lang,
  clientKey,
  activePeriod,
}: ClientAreaPageProps) {
  const { data: records, error: recordsError, isPending, refetch } = useClientAreaRecords('post');
  const createRecord = useCreateClientAreaRecord('post');
  const replyMutation = useReplyToClientAreaRecord('post');
  const paidMutation = useMarkClientAreaRecordPaid('post');

  const [stage, setStage] = useState<CorrespondenceStage>('list');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [draftFiles, setDraftFiles] = useState<File[]>([]);
  const [uploadedFiles, setUploadedFiles] = useState<Record<string, string>>({});
  const [form, setForm] = useState<LetterFormData>(EMPTY_FORM);
  const [ocrSources, setOcrSources] = useState<Set<keyof ExtractedCorrespondenceFields>>(new Set());
  const [manualEntry, setManualEntry] = useState(false);
  const [isAssessment, setIsAssessment] = useState(false);
  const [progress, setProgress] = useState(0);
  const [actionError, setActionError] = useState('');
  const [saving, setSaving] = useState(false);
  const [doneTitle, setDoneTitle] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [actionOpen, setActionOpen] = useState(false);
  const [archiveSearch, setArchiveSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [archiveSender, setArchiveSender] = useState('all');
  const [viewerPages, setViewerPages] = useState<Array<{ src: string; label?: string }>>([]);
  const [viewerLoading, setViewerLoading] = useState(false);
  const [viewerError, setViewerError] = useState('');
  const [detailError, setDetailError] = useState('');
  const quickFileInputRef = useRef<HTMLInputElement | null>(null);

  const letters = useMemo(
    () =>
      (records || [])
        .filter((record) => record.record_type === 'correspondence' || record.record_type === 'letter')
        .map(asLetter),
    [records],
  );

  const openLetters = useMemo(
    () =>
      letters
        .filter((letter) => !isClosed(letter))
        .sort((left, right) =>
          (left.deadline || left.dueDate || '9999-12-31').localeCompare(
            right.deadline || right.dueDate || '9999-12-31',
          ),
        ),
    [letters],
  );

  const archivedLetters = useMemo(
    () =>
      letters
        .filter(isClosed)
        .sort((left, right) => right.record.updated_at.localeCompare(left.record.updated_at)),
    [letters],
  );

  const actionNeeded = useMemo(
    () =>
      letters.filter((letter) =>
        isCorrespondenceActionNeeded({
          status: letter.record.status,
          deadline: letter.deadline || (letter.paidMarked ? '' : letter.dueDate),
          isAssessment: letter.isAssessment,
          assessmentChecked: letter.assessmentChecked,
          amount: letter.amount,
          paidMarked: letter.paidMarked,
        }),
      ),
    [letters],
  );

  const archiveSenders = useMemo(
    () => [...new Set(archivedLetters.map((letter) => letter.sender).filter(Boolean))].sort(),
    [archivedLetters],
  );

  const filteredArchive = useMemo(() => {
    const query = debouncedSearch.trim().toLocaleLowerCase();
    return archivedLetters.filter((letter) => {
      const matchesSearch =
        !query ||
        `${letter.sender} ${letter.subject} ${letter.reference}`
          .toLocaleLowerCase()
          .includes(query);
      return matchesSearch && (archiveSender === 'all' || letter.sender === archiveSender);
    });
  }, [archiveSender, archivedLetters, debouncedSearch]);

  const selectedLetter = useMemo(
    () => letters.find((letter) => letter.record.id === selectedId) || openLetters[0] || null,
    [letters, selectedId, openLetters],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(archiveSearch), 250);
    return () => window.clearTimeout(timer);
  }, [archiveSearch]);

  // Run local OCR when entering 'reading' stage
  useEffect(() => {
    if (stage !== 'reading' || !draftFiles.length) return;
    const controller = new AbortController();
    let active = true;
    const runOcr = async () => {
      const textParts: string[] = [];
      let failedToRead = false;
      for (const [index, file] of draftFiles.entries()) {
        try {
          const extraction = await processLocalDocument(
            file,
            (value) => {
              if (active) setProgress(Math.round(((index + value / 100) / draftFiles.length) * 100));
            },
            undefined,
            lang === 'ar' || lang === 'fa' ? 'deu+eng+ara' : 'deu+eng',
            controller.signal,
          );
          if (extraction.text.trim()) textParts.push(extraction.text.trim());
          else failedToRead = true;
        } catch (reason) {
          if (!isManualEntryFallbackError(reason)) throw reason;
          failedToRead = true;
        }
      }
      if (!active) return;
      const extracted = extractCorrespondenceFields(textParts.join('\n\n'));
      const detected = new Set(
        (Object.keys(extracted) as Array<keyof ExtractedCorrespondenceFields>).filter((key) =>
          Boolean(extracted[key]),
        ),
      );
      setOcrSources(detected);
      setForm({ ...EMPTY_FORM, ...extracted, receivedDate: '', requestedAction: 'check' });
      setManualEntry(failedToRead || textParts.length === 0);
      setIsAssessment(
        /\b(steuerbescheid|festsetzungsbescheid|tax assessment)\b/i.test(textParts.join('\n')),
      );
      setProgress(100);
      setActionError('');
      setStage('check');
    };
    runOcr().catch((reason: unknown) => {
      if (!active || (reason instanceof Error && reason.name === 'AbortError')) return;
      setActionError(errorText(reason));
      setStage('list');
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [draftFiles, lang, stage]);

  // Load protected blobs when viewing original pages
  useEffect(() => {
    if (stage !== 'viewer' || !selectedLetter) return;
    let active = true;
    const urls: string[] = [];
    setViewerPages([]);
    setViewerError('');
    setViewerLoading(true);
    Promise.all(
      selectedLetter.fileIds.map(async (id, index) => {
        const blob = await fetchProtectedFileBlob(id);
        const src = URL.createObjectURL(blob);
        urls.push(src);
        return {
          src,
          label: selectedLetter.fileNames[index] || `${selectedLetter.subject} · ${index + 1}`,
        };
      }),
    )
      .then((pages) => {
        if (active) setViewerPages(pages);
      })
      .catch((reason: unknown) => {
        if (active) setViewerError(errorText(reason));
      })
      .finally(() => {
        if (active) setViewerLoading(false);
      });
    return () => {
      active = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [selectedLetter, stage]);

  const updateForm = (field: LetterField, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const openUpLetterStage = () => {
    setDraftFiles([]);
    setUploadedFiles({});
    setForm(EMPTY_FORM);
    setOcrSources(new Set());
    setManualEntry(false);
    setIsAssessment(false);
    setActionError('');
    setProgress(0);
    setStage('upLetter');
  };

  const appendDraftFiles = (incoming: File[]) => {
    if (!incoming.length) return;
    setDraftFiles((prev) => {
      const seen = new Set(prev.map(fileKey));
      const unique = incoming.filter((f) => !seen.has(fileKey(f)));
      return [...prev, ...unique];
    });
  };

  const saveLetter = async () => {
    setActionError('');
    if (!draftFiles.length) {
      setActionError(
        t3(
          lang,
          'Add at least one page before saving the letter.',
          'Fügen Sie vor dem Speichern mindestens eine Seite hinzu.',
          'أضف صفحة واحدة على الأقل قبل حفظ الخطاب.',
        ),
      );
      return;
    }
    if (!form.receivedDate) {
      setActionError(
        t3(
          lang,
          'Enter the date you received the letter. It can affect objection deadlines.',
          'Geben Sie an, wann Sie das Schreiben erhalten haben. Das kann Einspruchsfristen beeinflussen.',
          'أدخل تاريخ استلام الخطاب؛ فقد يؤثر في مواعيد الاعتراض.',
        ),
      );
      return;
    }
    if (form.amount.trim() && !form.dueDate) {
      setActionError(
        t3(
          lang,
          'Enter the payment due date because an amount is present.',
          'Geben Sie wegen des Betrags auch das Zahlungsziel ein.',
          'أدخل تاريخ استحقاق الدفع لوجود مبلغ.',
        ),
      );
      return;
    }
    if (!form.requestedAction) {
      setActionError(
        t3(
          lang,
          'Choose what you would like FinTax to do.',
          'Wählen Sie, was FinTax tun soll.',
          'اختر ما تريد من FinTax القيام به.',
        ),
      );
      return;
    }
    if (!clientKey?.trim()) {
      setActionError(
        t3(
          lang,
          'Your client folder is not available. Please sign in again before uploading.',
          'Ihr Mandantenordner ist nicht verfügbar. Bitte melden Sie sich erneut an.',
          'مجلد العميل غير متاح. يرجى تسجيل الدخول مرة أخرى قبل الرفع.',
        ),
      );
      return;
    }

    setSaving(true);
    try {
      const fileIds = { ...uploadedFiles };
      for (const file of draftFiles) {
        const key = fileKey(file);
        if (fileIds[key]) continue;
        const compressed = await compressLetterPhoto(file);
        const uploaded = await uploadAccountingDriveFile(
          compressed,
          clientKey.trim(),
          'Correspondence',
          'Authority letter',
          resolveClientUploadPeriod(activePeriod),
          { allowLocalFallback: false, createDemoOcrRecord: false },
        );
        fileIds[key] = uploaded.id;
        setUploadedFiles((current) => ({ ...current, [key]: uploaded.id }));
      }
      const data: JsonObject = {
        title:
          form.subject.trim() ||
          form.sender.trim() ||
          t3(lang, 'Authority letter', 'Behördenschreiben', 'خطاب رسمي'),
        sender: form.sender.trim(),
        subject: form.subject.trim(),
        letter_date: form.letterDate,
        received_date: form.receivedDate,
        reference: form.reference.trim(),
        deadline: form.deadline,
        amount: form.amount.trim(),
        due_date: form.dueDate,
        requested_action: form.requestedAction,
        is_assessment: isAssessment,
        ocr_manual_entry: manualEntry,
        file_ids: draftFiles.map((file) => fileIds[fileKey(file)]),
        file_names: draftFiles.map((file) => file.name),
      };
      await createRecord.mutateAsync({
        record_type: 'correspondence',
        status: 'submitted',
        data,
      });
      setDoneTitle(
        t3(lang, 'Letter sent to FinTax', 'Schreiben an FinTax gesendet', 'تم إرسال الخطاب إلى FinTax'),
      );
      setStage('done');
    } catch (reason) {
      setActionError(errorText(reason));
    } finally {
      setSaving(false);
    }
  };

  const replyToQuery = async ({ text, file }: { text: string; file?: File }) => {
    if (!selectedLetter) {
      throw new Error(
        t3(lang, 'Select a letter first.', 'Wählen Sie zuerst ein Schreiben aus.', 'اختر خطاباً أولاً.'),
      );
    }
    if (!clientKey?.trim()) {
      throw new Error(
        t3(
          lang,
          'Your client folder is unavailable. Please sign in again.',
          'Ihr Mandantenordner ist nicht verfügbar. Bitte melden Sie sich erneut an.',
          'مجلد العميل غير متاح. يرجى تسجيل الدخول مرة أخرى.',
        ),
      );
    }
    const fileIds: string[] = [];
    if (file) {
      const uploaded = await uploadAccountingDriveFile(
        await compressLetterPhoto(file),
        clientKey.trim(),
        'Correspondence',
        'Correspondence reply',
        resolveClientUploadPeriod(activePeriod),
        { allowLocalFallback: false, createDemoOcrRecord: false },
      );
      fileIds.push(uploaded.id);
    }
    await replyMutation.mutateAsync({
      id: selectedLetter.record.id,
      reply: { text, file_ids: fileIds },
    });
  };

  // --- Stage: Reading OCR ---
  if (stage === 'reading') {
    return (
      <div className="mx-auto max-w-xl py-8">
        <ReadingState
          lang={lang}
          progress={progress}
          label={t3(
            lang,
            'Reading sender, subject, deadline & amount…',
            'Absender, Betreff, Frist und Betrag werden gelesen…',
            'جارٍ قراءة المرسل والموضوع والموعد النهائي والمبلغ…',
          )}
        />
      </div>
    );
  }

  // --- Stage: Upload Letter (`upLetter`) ---
  if (stage === 'upLetter') {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <button
          type="button"
          onClick={() => setStage('list')}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t3(lang, 'Back to correspondence', 'Zurück zum Schriftverkehr', 'العودة إلى المراسلات')}
        </button>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs space-y-5">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-600">
              {t3(lang, 'Step 1 of 2 · Capture Pages', 'Schritt 1 von 2 · Seiten erfassen', 'الخطوة 1 من 2')}
            </span>
            <h2 className="mt-1 text-xl font-extrabold text-slate-900">
              {t3(lang, 'Upload letter', 'Schreiben hochladen', 'رفع خطاب')}
            </h2>
          </div>

          {/* Hint: Electronic tax assessments arrive via Agenda */}
          <div className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50/80 p-4 text-sm text-sky-950">
            <Info className="size-5 shrink-0 text-sky-600 mt-0.5" aria-hidden="true" />
            <p className="m-0 leading-relaxed">
              {t3(
                lang,
                'We usually receive tax assessments electronically from the tax office via Agenda. Uploading a paper copy is optional.',
                'Steuerbescheide erhalten wir meist elektronisch vom Finanzamt über Agenda. Ein Upload der Papierfassung ist daher optional.',
                'نستلم الإقرارات الضريبية عادةً إلكترونياً من مكتب الضرائب عبر Agenda، لذا فإن رفع النسخة الورقية اختياري.',
              )}
            </p>
          </div>

          {/* Multi-Page Drop / Camera Trigger */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 hover:border-indigo-500 hover:bg-indigo-50/40 p-6 text-center transition"
            >
              <div className="flex size-11 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-xs">
                <Camera className="size-5" aria-hidden="true" />
              </div>
              <span className="text-sm font-bold text-slate-900">
                {t3(lang, 'Take photo or scan', 'Foto aufnehmen / scannen', 'التقاط صورة أو مسح')}
              </span>
              <span className="text-xs text-slate-500">
                {t3(lang, 'Several pages allowed', 'Mehrere Seiten möglich', 'يُسمح بعدة صفحات')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => quickFileInputRef.current?.click()}
              className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 hover:border-slate-900 hover:bg-slate-100/70 p-6 text-center transition"
            >
              <div className="flex size-11 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-xs">
                <FilePlus2 className="size-5" aria-hidden="true" />
              </div>
              <span className="text-sm font-bold text-slate-900">
                {t3(lang, 'Choose PDF or images', 'PDF oder Bilder wählen', 'اختر ملف PDF أو صور')}
              </span>
              <span className="text-xs text-slate-500">
                {t3(lang, 'Add one or multiple files', 'Eine oder mehrere Dateien', 'إضافة ملف أو عدة ملفات')}
              </span>
            </button>

            <input
              ref={quickFileInputRef}
              type="file"
              accept="application/pdf,image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  appendDraftFiles(Array.from(e.target.files));
                }
              }}
            />
          </div>

          {/* Attached Pages Queue */}
          {draftFiles.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {t3(lang, 'Attached pages', 'Angehängte Seiten', 'الصفحات المرفقة')} (
                  {draftFiles.length})
                </span>
                <button
                  type="button"
                  onClick={() => setUploadOpen(true)}
                  className="text-xs font-bold text-indigo-600 hover:underline"
                >
                  + {t3(lang, 'Add another page', 'Weitere Seite hinzufügen', 'إضافة صفحة أخرى')}
                </button>
              </div>
              <ul className="m-0 p-0 space-y-2" role="list">
                {draftFiles.map((file, idx) => (
                  <li
                    key={fileKey(file)}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-[11px] font-bold text-white">
                        {idx + 1}
                      </span>
                      <span className="truncate font-semibold text-slate-800">{file.name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={t3(lang, 'Remove page', 'Seite entfernen', 'إزالة الصفحة')}
                      className="text-slate-400 hover:text-rose-600 p-1"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Read Letter CTA */}
          <button
            type="button"
            disabled={draftFiles.length === 0}
            onClick={() => {
              setProgress(0);
              setStage('reading');
            }}
            className="w-full min-h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-sm font-extrabold text-white shadow-sm transition flex items-center justify-center gap-2"
          >
            <Sparkles className="size-4" aria-hidden="true" />
            <span>{t3(lang, 'Read letter', 'Schreiben auslesen', 'قراءة الخطاب')}</span>
          </button>
        </section>

        <UploadSourceSheet
          lang={lang}
          open={uploadOpen}
          onClose={() => setUploadOpen(false)}
          onFilesSelected={async (files: File[], _format: UploadFormat) => {
            appendDraftFiles(files);
            setUploadOpen(false);
          }}
          accept="application/pdf,image/*"
          showFormatChooser={false}
          initialFormat="original"
        />
      </div>
    );
  }

  // --- Stage: Check Extracted Fields (`check`) ---
  if (stage === 'check') {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <button
          type="button"
          onClick={() => setStage('upLetter')}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t3(lang, 'Back to pages', 'Zurück zu den Seiten', 'العودة إلى الصفحات')}
        </button>

        <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs">
          <header>
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-600">
              {t3(lang, 'Step 2 of 2 · Verify & Send', 'Schritt 2 von 2 · Prüfen & Senden', 'الخطوة 2 من 2')}
            </span>
            <h2 className="m-0 mt-1 text-xl font-extrabold text-slate-900">
              {t3(lang, 'Check letter details', 'Angaben zum Schreiben prüfen', 'تحقق من تفاصيل الخطاب')}
            </h2>
            <p className="m-0 mt-1 text-sm text-slate-500">
              {t3(
                lang,
                'Review extracted fields and confirm when you received the letter.',
                'Prüfen Sie die erkannten Angaben und bestätigen Sie das Eingangsdatum.',
                'راجع البيانات المستخرجة وأكّد تاريخ استلام الخطاب.',
              )}
            </p>
          </header>

          {manualEntry && (
            <div
              role="status"
              className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-950"
            >
              {t3(
                lang,
                'We could not read the letter clearly. Enter the details manually; your original pages remain attached.',
                'Das Schreiben war nicht eindeutig lesbar. Geben Sie die Angaben manuell ein; die Originalseiten bleiben angehängt.',
                'تعذرت قراءة الخطاب بوضوح. أدخل التفاصيل يدوياً؛ وستظل الصفحات الأصلية مرفقة.',
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <LetterInputField
              lang={lang}
              label={t3(lang, 'Sender', 'Absender', 'المرسل')}
              value={form.sender}
              source={ocrSources.has('sender') ? 'document' : 'you'}
              onChange={(value) => updateForm('sender', value)}
            />
            <LetterInputField
              lang={lang}
              label={t3(lang, 'Subject', 'Betreff', 'الموضوع')}
              value={form.subject}
              source={ocrSources.has('subject') ? 'document' : 'you'}
              onChange={(value) => updateForm('subject', value)}
            />
            <LetterInputField
              lang={lang}
              label={t3(lang, 'Date on letter', 'Datum auf dem Schreiben', 'التاريخ على الخطاب')}
              type="date"
              value={form.letterDate}
              source={ocrSources.has('letterDate') ? 'document' : 'you'}
              onChange={(value) => updateForm('letterDate', value)}
            />
            <LetterInputField
              lang={lang}
              label={t3(lang, 'Reference', 'Aktenzeichen', 'المرجع')}
              value={form.reference}
              source={ocrSources.has('reference') ? 'document' : 'you'}
              onChange={(value) => updateForm('reference', value)}
            />
            <LetterInputField
              lang={lang}
              label={t3(lang, 'Deadline', 'Frist', 'الموعد النهائي')}
              type="date"
              value={form.deadline}
              source={ocrSources.has('deadline') ? 'document' : 'you'}
              onChange={(value) => updateForm('deadline', value)}
            />
            <LetterInputField
              lang={lang}
              label={t3(lang, 'Amount (if any)', 'Betrag (falls vorhanden)', 'المبلغ (إن وجد)')}
              type="number"
              min="0"
              value={form.amount}
              source={ocrSources.has('amount') ? 'document' : 'you'}
              onChange={(value) => updateForm('amount', value)}
            />
            <LetterInputField
              lang={lang}
              label={t3(lang, 'Payment due date', 'Zahlungsziel', 'تاريخ استحقاق الدفع')}
              type="date"
              required={Boolean(form.amount.trim())}
              value={form.dueDate}
              source={ocrSources.has('dueDate') ? 'document' : 'you'}
              onChange={(value) => updateForm('dueDate', value)}
              helper={
                form.amount.trim()
                  ? t3(
                      lang,
                      'Required because an amount is present.',
                      'Wegen des Betrags erforderlich.',
                      'مطلوب لوجود مبلغ.',
                    )
                  : undefined
              }
            />
            <LetterInputField
              lang={lang}
              label={t3(
                lang,
                'When did you receive the letter?',
                'Wann haben Sie das Schreiben erhalten?',
                'متى استلمت الخطاب؟',
              )}
              type="date"
              value={form.receivedDate}
              required
              onChange={(value) => updateForm('receivedDate', value)}
              helper={t3(
                lang,
                'The receipt date can affect objection deadlines.',
                'Das Eingangsdatum kann Einspruchsfristen beeinflussen.',
                'قد يؤثر تاريخ الاستلام في مواعيد الاعتراض.',
              )}
            />
          </div>

          <label className="block space-y-1.5 text-start">
            <span className="text-xs font-bold text-slate-700">
              {t3(lang, 'What should FinTax do?', 'Was soll FinTax tun?', 'ما الإجراء المطلوب من FinTax؟')}{' '}
              <span className="text-rose-600">*</span>
            </span>
            <select
              value={form.requestedAction}
              onChange={(event) =>
                updateForm('requestedAction', event.target.value as RequestedAction)
              }
              className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900"
            >
              <option value="information">
                {t3(lang, 'Information only', 'Nur zur Information', 'للعلم فقط')}
              </option>
              <option value="check">
                {t3(lang, 'Please check', 'Bitte prüfen', 'يرجى المراجعة')}
              </option>
              <option value="reply">
                {t3(lang, 'Please reply', 'Bitte beantworten', 'يرجى الرد')}
              </option>
              <option value="objection">
                {t3(lang, 'Objection / appeal', 'Einspruch / Widerspruch', 'اعتراض / استئناف')}
              </option>
            </select>
          </label>

          {actionError && (
            <p
              role="alert"
              className="m-0 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-medium text-rose-700"
            >
              {actionError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <span className="text-xs font-semibold text-slate-500">
              {draftFiles.length}{' '}
              {t3(lang, 'page(s) attached', 'Seite(n) angehängt', 'صفحة مرفقة')}
            </span>
            <button
              type="button"
              onClick={() => void saveLetter()}
              disabled={saving}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 px-5 text-sm font-extrabold text-white disabled:opacity-50"
            >
              {saving ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="size-4" aria-hidden="true" />
              )}
              {t3(lang, 'Send to FinTax', 'An FinTax senden', 'إرسال إلى FinTax')}
            </button>
          </div>
        </section>
      </div>
    );
  }

  // --- Stage: Full-Screen Document Viewer (`viewer`) ---
  if (stage === 'viewer' && selectedLetter) {
    return (
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setStage('detail')}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-800"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t3(lang, 'Back to letter', 'Zurück zum Schreiben', 'العودة إلى الخطاب')}
        </button>
        {viewerLoading ? (
          <ReadingState
            lang={lang}
            label={t3(
              lang,
              'Loading original letter…',
              'Originalschreiben wird geladen…',
              'جارٍ تحميل الخطاب الأصلي…',
            )}
          />
        ) : viewerError ? (
          <section
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-700"
          >
            {viewerError}
          </section>
        ) : (
          <DocumentViewer lang={lang} title={selectedLetter.subject} pages={viewerPages} />
        )}
      </div>
    );
  }

  // --- Stage: Confirmation (`done`) ---
  if (stage === 'done') {
    return (
      <ConfirmationScreen
        lang={lang}
        title={doneTitle}
        description={t3(
          lang,
          'The letter and its confirmed details are now saved in Correspondence.',
          'Das Schreiben und die bestätigten Angaben sind jetzt im Bereich Schriftverkehr gespeichert.',
          'تم حفظ الخطاب والتفاصيل المؤكدة في قسم المراسلات.',
        )}
        onContinue={() => {
          setDraftFiles([]);
          setUploadedFiles({});
          setStage('list');
        }}
      />
    );
  }

  // --- Detail Card Helper (Used both on Mobile 'detail' stage & Desktop Right Inspector) ---
  const renderLetterInspector = (letter: LetterEntry) => {
    const { record, data } = letter;
    const queryText = valueAsText(data.query_text) || valueAsText(data.query);
    const fintaxReply = valueAsText(data.fintax_reply) || valueAsText(data.staff_reply);
    const requestedAction = valueAsText(data.requested_action);
    const canMarkPaid = letter.isAssessment && letter.amount > 0 && !letter.paidMarked;
    const mono = senderMonogram(letter.sender || letter.subject);

    return (
      <div className="space-y-4">
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs">
          <header className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-start gap-3 min-w-0">
              <span
                className={`flex size-10 shrink-0 items-center justify-center rounded-xl border text-xs font-extrabold ${mono.accent}`}
              >
                {mono.code}
              </span>
              <div className="min-w-0">
                <p className="m-0 text-xs font-bold text-slate-500">
                  {letter.sender ||
                    t3(lang, 'Sender not identified', 'Absender unbekannt', 'المرسل غير معروف')}
                </p>
                <h2 className="m-0 mt-0.5 break-words text-lg font-extrabold text-slate-900">
                  {letter.subject}
                </h2>
                {letter.reference && (
                  <p className="m-0 mt-1 font-mono text-xs text-slate-500">
                    {t3(lang, 'Ref.', 'Az.', 'المرجع')}: {letter.reference}
                  </p>
                )}
              </div>
            </div>
            <StatusBadge
              lang={lang}
              status={
                record.status === 'in_review' || record.status === 'needs_information'
                  ? 'review'
                  : record.status === 'approved' || record.status === 'done'
                    ? 'approved'
                    : record.status === 'draft'
                      ? 'draft'
                      : 'new'
              }
            />
          </header>

          <dl className="m-0 grid gap-3 rounded-2xl bg-slate-50 border border-slate-100 p-4 sm:grid-cols-2">
            {[
              [
                t3(lang, 'Date on letter', 'Datum auf dem Schreiben', 'التاريخ على الخطاب'),
                letter.letterDate,
              ],
              [t3(lang, 'Received', 'Eingegangen', 'تاريخ الاستلام'), letter.receivedDate],
              [t3(lang, 'Deadline', 'Frist', 'الموعد النهائي'), letter.deadline],
              [
                t3(lang, 'Requested action', 'Gewünschte Aktion', 'الإجراء المطلوب'),
                localizedAction(requestedAction, lang),
              ],
              ...(letter.amount > 0
                ? [
                    [
                      t3(lang, 'Amount', 'Betrag', 'المبلغ'),
                      new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-GB', {
                        style: 'currency',
                        currency: 'EUR',
                      }).format(letter.amount),
                    ],
                    [
                      t3(lang, 'Payment due date', 'Zahlungsziel', 'تاريخ استحقاق الدفع'),
                      letter.dueDate,
                    ],
                  ]
                : []),
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {label}
                </dt>
                <dd className="m-0 mt-0.5 text-sm font-bold text-slate-900">{value || '—'}</dd>
              </div>
            ))}
          </dl>

          {fintaxReply && (
            <section className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4">
              <h3 className="m-0 text-xs font-extrabold uppercase tracking-wider text-indigo-800">
                {t3(lang, 'Reply from FinTax', 'Antwort von FinTax', 'رد FinTax')}
              </h3>
              <p className="m-0 mt-1 whitespace-pre-wrap text-sm text-slate-900">{fintaxReply}</p>
            </section>
          )}

          {letter.fileIds.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedId(letter.record.id);
                setViewerError('');
                setStage('viewer');
              }}
              className="w-full inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-4 text-sm font-bold text-slate-800 transition"
            >
              <Eye className="size-4 text-indigo-600" aria-hidden="true" />
              {t3(lang, 'View original letter', 'Originalschreiben ansehen', 'عرض الخطاب الأصلي')}
            </button>
          )}

          {canMarkPaid && (
            <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-2.5">
              <p className="m-0 text-sm font-bold text-amber-950">
                {t3(lang, 'Payment due', 'Zahlung fällig', 'الدفعة مستحقة')} ·{' '}
                {new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-GB', {
                  style: 'currency',
                  currency: 'EUR',
                }).format(letter.amount)}
              </p>
              <p className="m-0 text-xs text-amber-900/80 leading-relaxed">
                {t3(
                  lang,
                  'Marking this is information for FinTax only; it does not confirm that payment was received.',
                  'Diese Markierung informiert FinTax nur und bestätigt keinen Zahlungseingang.',
                  'هذا الإجراء لإبلاغ FinTax فقط ولا يؤكد استلام الدفع.',
                )}
              </p>
              <button
                type="button"
                disabled={paidMutation.isPending}
                onClick={() => {
                  setDetailError('');
                  paidMutation.mutate(record.id, {
                    onError: (reason) => setDetailError(errorText(reason)),
                  });
                }}
                className="min-h-10 rounded-xl bg-amber-900 hover:bg-amber-950 px-4 text-xs font-bold text-white disabled:opacity-50"
              >
                {t3(lang, 'Mark as paid', 'Als bezahlt markieren', 'تحديد كمدفوع')}
              </button>
            </section>
          )}

          {letter.paidMarked && (
            <p className="m-0 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-bold text-emerald-800">
              {t3(
                lang,
                'You marked this as paid. FinTax has not independently confirmed receipt.',
                'Sie haben die Zahlung als erfolgt markiert. FinTax hat den Eingang nicht unabhängig bestätigt.',
                'لقد حددت الدفع كمدفوع. لم تؤكد FinTax الاستلام بشكل مستقل.',
              )}
            </p>
          )}

          {detailError && (
            <p role="alert" className="m-0 text-sm text-rose-600">
              {detailError}
            </p>
          )}
        </section>

        {queryText && record.status === 'needs_information' && (
          <FinTaxQueryBox
            lang={lang}
            query={{ from: t3(lang, 'FinTax', 'FinTax', 'FinTax'), text: queryText }}
            onReply={replyToQuery}
          />
        )}
      </div>
    );
  };

  // --- Mobile Detail Stage (`detail`) ---
  if (stage === 'detail' && selectedLetter) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setStage('list')}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-800"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t3(lang, 'Back to letters', 'Zurück zu den Schreiben', 'العودة إلى الخطابات')}
        </button>
        {renderLetterInspector(selectedLetter)}
      </div>
    );
  }

  // --- Primary Correspondence Command Desk (`list`) ---
  return (
    <div className="space-y-5">
      {actionError && (
        <p
          role="alert"
          className="m-0 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm font-medium text-rose-700"
        >
          {actionError}
        </p>
      )}

      {/* Top Action Card + Action Needed Alert Strip */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Upload Letter Hero Card (Matches screenshot CTA intent in crisp light UI) */}
        <button
          type="button"
          onClick={openUpLetterStage}
          className="lg:col-span-7 rounded-3xl border-2 border-emerald-600/30 bg-emerald-50/70 hover:bg-emerald-50 hover:border-emerald-600 p-5 text-left transition flex items-center justify-between gap-4 group"
        >
          <div className="flex items-center gap-4">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-xs">
              <Camera className="size-6" aria-hidden="true" />
            </div>
            <div>
              <h2 className="m-0 text-base sm:text-lg font-extrabold text-slate-900">
                {t3(lang, 'Upload letter', 'Schreiben hochladen', 'رفع خطاب')}
              </h2>
              <p className="m-0 mt-0.5 text-xs sm:text-sm text-slate-600">
                {t3(
                  lang,
                  'Take a photo — we read sender, deadline and amount automatically',
                  'Foto aufnehmen — wir erkennen Absender, Frist und Betrag automatisch',
                  'التقط صورة — نقرأ المرسل والموعد النهائي والمبلغ تلقائياً',
                )}
              </p>
            </div>
          </div>
          <ChevronRight
            className="size-5 text-emerald-700 group-hover:translate-x-0.5 transition-transform shrink-0"
            aria-hidden="true"
          />
        </button>

        {/* Action Needed Pill Card (Deadlines <= 14 days & checked unpaid assessments) */}
        <div className="lg:col-span-5 rounded-3xl border border-rose-200 bg-white p-4 shadow-2xs flex flex-col justify-center">
          <button
            type="button"
            aria-expanded={actionOpen}
            onClick={() => setActionOpen((c) => !c)}
            className="flex w-full items-center justify-between gap-3 text-left"
          >
            <div className="flex items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">
                <Bell className="size-5" aria-hidden="true" />
              </div>
              <div>
                <div className="text-sm font-extrabold text-slate-900">
                  {t3(lang, 'Action needed', 'Handlungsbedarf', 'إجراء مطلوب')}
                </div>
                <div className="text-xs text-slate-500">
                  {t3(
                    lang,
                    'Deadlines ≤ 14 days & unpaid assessments',
                    'Fristen ≤ 14 Tage & offene Bescheide',
                    'مواعيد ≤ 14 يوماً وإقرارات غير مدفوعة',
                  )}
                </div>
              </div>
            </div>
            <span className="flex h-7 min-w-[28px] items-center justify-center rounded-full bg-rose-100 px-2.5 text-xs font-extrabold text-rose-700">
              {actionNeeded.length}
            </span>
          </button>

          {actionOpen && (
            <div className="mt-3 border-t border-slate-100 pt-2.5 space-y-1.5">
              {actionNeeded.length ? (
                actionNeeded.map((item) => (
                  <button
                    key={item.record.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(item.record.id);
                      setStage('detail');
                    }}
                    className="w-full rounded-xl px-2.5 py-2 text-left text-xs hover:bg-rose-50/70 flex items-center justify-between gap-2"
                  >
                    <span className="font-bold text-slate-800 truncate">{item.subject}</span>
                    <DeadlinePill deadline={item.deadline || item.dueDate} lang={lang} />
                  </button>
                ))
              ) : (
                <p className="m-0 text-xs text-slate-500">
                  {t3(
                    lang,
                    'No urgent deadlines right now.',
                    'Derzeit keine dringenden Fristen.',
                    'لا توجد مواعيد عاجلة حالياً.',
                  )}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Split-Pane Workspace: Open Letters + Archive (Left) | Desktop Live Inspector (Right) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-7 space-y-6">
          {/* OPEN LETTERS (Sorted by deadline / due date; no month/year filter on purpose) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="m-0 text-sm font-extrabold uppercase tracking-wider text-slate-500">
                {t3(lang, 'Open letters', 'Offene Schreiben', 'الخطابات المفتوحة')} (
                {openLetters.length})
              </h3>
              <span className="text-xs text-slate-400">
                {t3(lang, 'Sorted by deadline', 'Nach Frist sortiert', 'مرتبة حسب الموعد النهائي')}
              </span>
            </div>

            {isPending ? (
              <ReadingState
                lang={lang}
                label={t3(
                  lang,
                  'Loading correspondence…',
                  'Schriftverkehr wird geladen…',
                  'جارٍ تحميل المراسلات…',
                )}
              />
            ) : recordsError ? (
              <section
                role="alert"
                className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"
              >
                <p className="m-0 font-semibold">{errorText(recordsError)}</p>
                <button
                  type="button"
                  onClick={() => void refetch()}
                  className="mt-3 min-h-10 rounded-xl border border-rose-300 bg-white px-4 text-xs font-bold text-rose-700"
                >
                  {t3(lang, 'Try again', 'Erneut versuchen', 'حاول مرة أخرى')}
                </button>
              </section>
            ) : openLetters.length ? (
              <div className="space-y-2.5">
                {openLetters.map((letter) => {
                  const deadline = letter.deadline || (letter.paidMarked ? '' : letter.dueDate);
                  const mono = senderMonogram(letter.sender || letter.subject);
                  const isSelected = selectedLetter?.record.id === letter.record.id;

                  return (
                    <button
                      key={letter.record.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(letter.record.id);
                        setDetailError('');
                        // On mobile screens, switch directly to detail stage; on desktop, inspect side-by-side
                        if (window.innerWidth < 1024) {
                          setStage('detail');
                        }
                      }}
                      className={`w-full rounded-2xl border p-4 text-start transition flex items-start justify-between gap-3 ${
                        isSelected
                          ? 'border-slate-900 bg-white ring-2 ring-slate-900/10 shadow-xs'
                          : 'border-slate-200 bg-white hover:border-slate-300 shadow-2xs'
                      }`}
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <span
                          className={`mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl border text-xs font-extrabold ${mono.accent}`}
                        >
                          {mono.code}
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                            {letter.subject}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {letter.sender ||
                              t3(
                                lang,
                                'Sender not identified',
                                'Absender unbekannt',
                                'المرسل غير معروف',
                              )}
                            {letter.receivedDate ? ` · ${letter.receivedDate}` : ''}
                          </div>
                          {letter.amount > 0 && (
                            <div className="text-xs font-bold text-slate-700">
                              {t3(lang, 'To pay:', 'Zu zahlen:', 'المبلغ المستحق:')}{' '}
                              {new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-GB', {
                                style: 'currency',
                                currency: 'EUR',
                              }).format(letter.amount)}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0 flex flex-col items-end gap-1.5">
                        <DeadlinePill deadline={deadline} lang={lang} />
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          {statusLabel(letter.record.status, lang)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                lang={lang}
                title={t3(lang, 'No open letters', 'Keine offenen Schreiben', 'لا توجد خطابات مفتوحة')}
                description={t3(
                  lang,
                  'New correspondence and deadlines will appear here.',
                  'Neue Schreiben und Fristen erscheinen hier.',
                  'ستظهر هنا المراسلات والمواعيد الجديدة.',
                )}
                action={{
                  label: t3(lang, 'Upload letter', 'Schreiben hochladen', 'رفع خطاب'),
                  onClick: openUpLetterStage,
                }}
              />
            )}
          </section>

          {/* ARCHIVE SECTION (Search + Horizontal Pill Sender Filters) */}
          <section className="space-y-3 pt-2">
            <h3 className="m-0 text-sm font-extrabold uppercase tracking-wider text-slate-500">
              {t3(lang, 'Archive', 'Archiv', 'الأرشيف')} ({archivedLetters.length})
            </h3>

            {/* Search Input */}
            <label className="relative block">
              <Search
                className="absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={archiveSearch}
                onChange={(e) => setArchiveSearch(e.target.value)}
                placeholder={t3(
                  lang,
                  'Search: sender, reference, subject',
                  'Suchen: Absender, Aktenzeichen, Betreff',
                  'بحث: المرسل، المرجع، الموضوع',
                )}
                className="min-h-11 w-full rounded-2xl border border-slate-200 bg-white ps-10 pe-4 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-slate-900"
              />
            </label>

            {/* Sender Filter Pills (All, Tax office, Health insurer, etc.) */}
            {archiveSenders.length > 0 && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setArchiveSender('all')}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold border transition ${
                    archiveSender === 'all'
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {t3(lang, 'All', 'Alle', 'الكل')}
                </button>
                {archiveSenders.map((senderName) => {
                  const active = archiveSender === senderName;
                  return (
                    <button
                      key={senderName}
                      type="button"
                      onClick={() => setArchiveSender(senderName)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-bold border transition ${
                        active
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      {senderName}
                    </button>
                  );
                })}
              </div>
            )}

            {filteredArchive.length ? (
              <VirtualizedArchive
                letters={filteredArchive}
                selectedId={selectedLetter?.record.id || null}
                onSelect={(id) => {
                  setSelectedId(id);
                  if (window.innerWidth < 1024) {
                    setStage('detail');
                  }
                }}
                lang={lang}
              />
            ) : (
              <p className="m-0 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-500">
                {archivedLetters.length
                  ? t3(
                      lang,
                      'No archived letters match these filters.',
                      'Keine archivierten Schreiben entsprechen diesen Filtern.',
                      'لا توجد خطابات مؤرشفة تطابق هذه المرشحات.',
                    )
                  : t3(
                      lang,
                      'No archived letters yet.',
                      'Noch keine archivierten Schreiben.',
                      'لا توجد خطابات مؤرشفة بعد.',
                    )}
              </p>
            )}
          </section>
        </div>

        {/* DESKTOP RIGHT SIDEBAR: Live Letter Inspector */}
        <aside className="hidden lg:block lg:col-span-5 sticky top-6">
          {selectedLetter ? (
            renderLetterInspector(selectedLetter)
          ) : (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2">
              <MailOpen className="mx-auto size-8 text-slate-400" aria-hidden="true" />
              <div className="text-sm font-bold text-slate-800">
                {t3(
                  lang,
                  'Select a letter to inspect',
                  'Schreiben zur Ansicht auswählen',
                  'اختر خطاباً لعرض تفاصيله',
                )}
              </div>
              <p className="m-0 text-xs text-slate-500">
                {t3(
                  lang,
                  'Deadlines, extracted amounts, and original scans appear here.',
                  'Fristen, erkannte Beträge und Original-Scans erscheinen hier.',
                  'تظهر هنا المواعيد النهائية والمبالغ المستخرجة والنسخ الأصلية.',
                )}
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}