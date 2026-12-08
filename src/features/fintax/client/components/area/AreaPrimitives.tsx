'use client';

import { useId, useState, type FormEvent } from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Image,
  LoaderCircle,
  MessageSquareText,
  Paperclip,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AssistantLanguage } from '../../domain/clientAssistant';
import { t3 } from '../../clientPageUtils';
import { ui } from '../../clientUi';

const isRtl = (lang: AssistantLanguage) => lang === 'ar' || lang === 'fa';

export function AreaHeader({
  lang,
  title,
  onBack,
  month,
  onPreviousMonth,
  onNextMonth,
}: {
  lang: AssistantLanguage;
  title: string;
  onBack: () => void;
  month?: string;
  onPreviousMonth?: () => void;
  onNextMonth?: () => void;
}) {
  const rtl = isRtl(lang);
  return (
    <header dir={rtl ? 'rtl' : 'ltr'} className={`${ui.card} flex min-h-16 flex-wrap items-center justify-between gap-3 p-3 sm:p-4`}>
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label={t3(lang, 'Back to areas', 'Zurück zu den Bereichen', 'العودة إلى المجالات')}
          className={`${ui.btnQuiet} inline-flex size-11 shrink-0 items-center justify-center rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--portal-primary)]`}
        >
          <ArrowLeft className={`size-4 ${rtl ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        <h1 className="m-0 truncate text-lg font-bold text-[var(--portal-ink)] sm:text-xl">{title}</h1>
      </div>
      {month && onPreviousMonth && onNextMonth && (
        <div className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--portal-line)] bg-[var(--portal-page)] p-1">
          <button
            type="button"
            onClick={onPreviousMonth}
            aria-label={t3(lang, 'Previous month', 'Vorheriger Monat', 'الشهر السابق')}
            className="inline-flex size-9 items-center justify-center rounded-lg text-[var(--portal-ink)] hover:bg-[var(--portal-card)] focus-visible:outline-2 focus-visible:outline-[var(--portal-primary)]"
          >
            <ChevronLeft className={`size-4 ${rtl ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          <span className="min-w-28 text-center text-sm font-semibold text-[var(--portal-ink)]">{month}</span>
          <button
            type="button"
            onClick={onNextMonth}
            aria-label={t3(lang, 'Next month', 'Nächster Monat', 'الشهر التالي')}
            className="inline-flex size-9 items-center justify-center rounded-lg text-[var(--portal-ink)] hover:bg-[var(--portal-card)] focus-visible:outline-2 focus-visible:outline-[var(--portal-primary)]"
          >
            <ChevronRight className={`size-4 ${rtl ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
        </div>
      )}
    </header>
  );
}

export interface ActionNeededItem {
  id: string;
  title: string;
  detail?: string;
  targetId?: string;
  onSelect?: () => void;
}

export function ActionNeededList({
  lang,
  items,
  initiallyOpen = false,
}: {
  lang: AssistantLanguage;
  items: ActionNeededItem[];
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  if (!items.length) return null;
  return (
    <section className="overflow-hidden rounded-2xl border border-[var(--portal-danger)] bg-[var(--portal-danger-bg)] text-start">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2 text-sm font-bold text-[var(--portal-danger)]"
      >
        <span>{t3(lang, `Action needed (${items.length})`, `Handlungsbedarf (${items.length})`, `إجراء مطلوب (${items.length})`)}</span>
        <ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <ul className="m-0 divide-y divide-[var(--portal-line)] border-t border-[var(--portal-line)] bg-[var(--portal-card)] p-0">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  item.onSelect?.();
                  if (item.targetId) {
                    document.getElementById(item.targetId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }
                }}
                className="flex min-h-11 w-full flex-col items-start gap-1 px-4 py-2 text-start hover:bg-[var(--portal-page)] focus-visible:outline-2 focus-visible:outline-[var(--portal-primary)]"
              >
                <span className="text-sm font-semibold text-[var(--portal-ink)]">{item.title}</span>
                {item.detail && <span className="text-xs text-[var(--portal-muted)]">{item.detail}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function FinTaxQueryBox({
  lang,
  query,
  onReply,
}: {
  lang: AssistantLanguage;
  query: { from: string; text: string };
  onReply: (reply: { text: string; file?: File }) => Promise<void>;
}) {
  const [reply, setReply] = useState('');
  const [file, setFile] = useState<File>();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const inputId = useId();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if ((!reply.trim() && !file) || sending) return;
    setSending(true);
    setError('');
    try {
      await onReply({ text: reply.trim(), file });
      setReply('');
      setFile(undefined);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t3(lang, 'Could not send reply.', 'Antwort konnte nicht gesendet werden.', 'تعذر إرسال الرد.'));
    } finally {
      setSending(false);
    }
  };
  return (
    <section className="space-y-3 rounded-2xl border border-[var(--portal-danger)] bg-[var(--portal-danger-bg)] p-4 text-start" aria-labelledby={`${inputId}-title`}>
      <div>
        <h2 id={`${inputId}-title`} className="m-0 text-sm font-bold text-[var(--portal-danger)]">
          {t3(lang, 'Question from FinTax', 'Rückfrage von FinTax', 'سؤال من FinTax')}
        </h2>
        <p className="m-0 mt-1 text-xs font-semibold text-[var(--portal-muted)]">{query.from}</p>
        <p className="m-0 mt-2 whitespace-pre-wrap text-sm text-[var(--portal-ink)]">{query.text}</p>
      </div>
      <form onSubmit={submit} className="space-y-2">
        <label className="sr-only" htmlFor={`${inputId}-reply`}>{t3(lang, 'Your reply', 'Ihre Antwort', 'ردك')}</label>
        <textarea
          id={`${inputId}-reply`}
          value={reply}
          onChange={(event) => setReply(event.target.value)}
          rows={3}
          className="w-full rounded-xl border border-[var(--portal-line)] bg-[var(--portal-card)] p-3 text-sm text-[var(--portal-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--portal-primary)]"
          placeholder={t3(lang, 'Write a reply…', 'Antwort schreiben…', 'اكتب رداً…')}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-[var(--portal-line)] bg-[var(--portal-card)] px-3 text-sm font-semibold text-[var(--portal-ink)] focus-within:ring-2 focus-within:ring-[var(--portal-primary)]">
            <Paperclip className="size-4" aria-hidden="true" />
            <span>{file?.name || t3(lang, 'Attach a file', 'Datei anhängen', 'إرفاق ملف')}</span>
            <input type="file" className="sr-only" onChange={(event) => setFile(event.target.files?.[0])} />
          </label>
          <button
            type="submit"
            disabled={sending || (!reply.trim() && !file)}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--portal-primary)] px-4 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="size-4" aria-hidden="true" />
            {sending ? t3(lang, 'Sending…', 'Wird gesendet…', 'جارٍ الإرسال…') : t3(lang, 'Send reply', 'Antwort senden', 'إرسال الرد')}
          </button>
        </div>
        {error && <p role="alert" className="m-0 text-sm text-[var(--portal-danger)]">{error}</p>}
      </form>
    </section>
  );
}

export type UploadFormat = 'searchable-pdf' | 'images' | 'original';

export function UploadSourceSheet({
  lang,
  open,
  onClose,
  onFilesSelected,
  accept = 'application/pdf,image/*,.csv',
  showFormatChooser = true,
  initialFormat = 'searchable-pdf',
}: {
  lang: AssistantLanguage;
  open: boolean;
  onClose: () => void;
  onFilesSelected: (files: File[], format: UploadFormat) => Promise<void>;
  accept?: string;
  showFormatChooser?: boolean;
  initialFormat?: UploadFormat;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [format, setFormat] = useState<UploadFormat>(initialFormat);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const titleId = useId();
  if (!open) return null;
  const closeAndClear = () => {
    setFiles([]);
    setError('');
    onClose();
  };
  const addFiles = (selected: FileList | null) => {
    if (selected) setFiles((current) => [...current, ...Array.from(selected)]);
  };
  const submit = async () => {
    if (!files.length || sending) return;
    setSending(true);
    setError('');
    try {
      await onFilesSelected(files, format);
      setFiles([]);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t3(lang, 'Upload failed. Please try again.', 'Upload fehlgeschlagen. Bitte erneut versuchen.', 'فشل الرفع. حاول مرة أخرى.'));
    } finally {
      setSending(false);
    }
  };
  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) closeAndClear();
    }}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        dir={isRtl(lang) ? 'rtl' : 'ltr'}
        className={`${ui.card} max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-b-none p-4 sm:rounded-2xl sm:p-6`}
      >
        <header className="mb-4 flex items-center justify-between gap-3">
          <h2 id={titleId} className="m-0 text-lg font-bold text-[var(--portal-ink)]">{t3(lang, 'Add documents', 'Dokumente hinzufügen', 'إضافة مستندات')}</h2>
          <button type="button" onClick={closeAndClear} aria-label={t3(lang, 'Close', 'Schließen', 'إغلاق')} className="inline-flex size-11 items-center justify-center rounded-xl text-[var(--portal-muted)] hover:bg-[var(--portal-page)] focus-visible:outline-2 focus-visible:outline-[var(--portal-primary)]">
            <X className="size-5" aria-hidden="true" />
          </button>
        </header>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--portal-line)] bg-[var(--portal-card)] px-3 text-sm font-semibold text-[var(--portal-ink)] hover:bg-[var(--portal-page)]">
            <Camera className="size-4" aria-hidden="true" />{t3(lang, 'Camera', 'Kamera', 'الكاميرا')}
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(event) => { addFiles(event.target.files); event.currentTarget.value = ''; }} />
          </label>
          <label className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--portal-line)] bg-[var(--portal-card)] px-3 text-sm font-semibold text-[var(--portal-ink)] hover:bg-[var(--portal-page)]">
            <Image className="size-4" aria-hidden="true" />{t3(lang, 'Gallery', 'Galerie', 'المعرض')}
            <input type="file" accept="image/*" multiple className="sr-only" onChange={(event) => { addFiles(event.target.files); event.currentTarget.value = ''; }} />
          </label>
          <label className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--portal-line)] bg-[var(--portal-card)] px-3 text-sm font-semibold text-[var(--portal-ink)] hover:bg-[var(--portal-page)]">
            <FileText className="size-4" aria-hidden="true" />{t3(lang, 'File', 'Datei', 'ملف')}
            <input type="file" accept={accept} multiple className="sr-only" onChange={(event) => { addFiles(event.target.files); event.currentTarget.value = ''; }} />
          </label>
        </div>
        {files.length > 0 && (
          <div className="mt-4 space-y-3">
            <h3 className="m-0 text-sm font-bold text-[var(--portal-ink)]">{t3(lang, 'Selected pages and files', 'Ausgewählte Seiten und Dateien', 'الصفحات والملفات المحددة')}</h3>
            <ul className="m-0 divide-y divide-[var(--portal-line)] rounded-xl border border-[var(--portal-line)] p-0">
              {files.map((file, index) => (
                <li key={`${file.name}-${file.lastModified}-${index}`} className="flex min-h-11 items-center justify-between gap-2 px-3 py-2">
                  <span className="min-w-0 truncate text-sm text-[var(--portal-ink)]">{file.name}</span>
                  <button type="button" onClick={() => setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))} aria-label={t3(lang, `Remove ${file.name}`, `${file.name} entfernen`, `إزالة ${file.name}`)} className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-[var(--portal-danger)] hover:bg-[var(--portal-danger-bg)]">
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            {showFormatChooser && files.some((file) => file.type.startsWith('image/')) && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold text-[var(--portal-ink)]">{t3(lang, 'Image format', 'Bildformat', 'تنسيق الصور')}</legend>
                <label className="flex min-h-11 items-center gap-2 text-sm text-[var(--portal-ink)]">
                  <input type="radio" name={`${titleId}-format`} checked={format === 'searchable-pdf'} onChange={() => setFormat('searchable-pdf')} />
                  {t3(lang, 'One searchable PDF with text recognition (recommended)', 'Ein durchsuchbares PDF mit Texterkennung (empfohlen)', 'ملف PDF واحد قابل للبحث مع التعرف على النص (موصى به)')}
                </label>
                <label className="flex min-h-11 items-center gap-2 text-sm text-[var(--portal-ink)]">
                  <input type="radio" name={`${titleId}-format`} checked={format === 'images'} onChange={() => setFormat('images')} />
                  {t3(lang, 'Keep as separate images', 'Als einzelne Bilder behalten', 'الاحتفاظ بها كصور منفصلة')}
                </label>
              </fieldset>
            )}
          </div>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-[var(--portal-danger)]">{error}</p>}
        <footer className="mt-5 flex flex-wrap justify-end gap-2 border-t border-[var(--portal-line)] pt-4">
          <button type="button" onClick={closeAndClear} className="min-h-11 rounded-xl border border-[var(--portal-line)] px-4 text-sm font-semibold text-[var(--portal-ink)]">
            {t3(lang, 'Cancel', 'Abbrechen', 'إلغاء')}
          </button>
          <button type="button" disabled={!files.length || sending} onClick={submit} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--portal-primary)] px-4 text-sm font-bold text-white disabled:opacity-50">
            {sending ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Upload className="size-4" aria-hidden="true" />}
            {sending ? t3(lang, 'Uploading…', 'Wird hochgeladen…', 'جارٍ الرفع…') : t3(lang, 'Continue', 'Weiter', 'متابعة')}
          </button>
        </footer>
      </section>
    </div>
  );
}

export function ReadingState({ lang, progress, label }: { lang: AssistantLanguage; progress?: number; label?: string }) {
  return (
    <section role="status" aria-live="polite" className="flex min-h-32 flex-col items-center justify-center gap-3 rounded-2xl border border-[var(--portal-line)] bg-[var(--portal-card)] p-5 text-center">
      <LoaderCircle className="size-7 animate-spin text-[var(--portal-primary)]" aria-hidden="true" />
      <p className="m-0 text-sm font-semibold text-[var(--portal-ink)]">{label || t3(lang, 'Reading document…', 'Dokument wird gelesen…', 'جارٍ قراءة المستند…')}</p>
      {typeof progress === 'number' && <progress className="h-2 w-full max-w-xs accent-[var(--portal-primary)]" max={100} value={progress} aria-label={t3(lang, 'Document processing progress', 'Verarbeitungsfortschritt', 'تقدم معالجة المستند')} />}
    </section>
  );
}

export function ExtractedField({
  lang,
  label,
  value,
  source,
  onChange,
}: {
  lang: AssistantLanguage;
  label: string;
  value: string;
  source: 'document' | 'you' | 'fintax';
  onChange?: (value: string) => void;
}) {
  const sourceLabel = {
    document: t3(lang, 'From document', 'Aus Dokument', 'من المستند'),
    you: t3(lang, 'By you', 'Von Ihnen', 'بواسطتك'),
    fintax: 'FinTax',
  }[source];
  return (
    <label className="block space-y-1.5 text-start">
      <span className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[var(--portal-muted)]">
        <span>{label}</span>
        <span className="rounded-full bg-[var(--portal-tint)] px-2 py-1 text-[10px] font-bold text-[var(--portal-deep)]">{sourceLabel}</span>
      </span>
      {onChange ? (
        <input value={value} onChange={(event) => onChange(event.target.value)} className="min-h-11 w-full rounded-xl border border-[var(--portal-line)] bg-[var(--portal-card)] px-3 text-sm text-[var(--portal-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--portal-primary)]" />
      ) : (
        <span className="flex min-h-11 items-center rounded-xl border border-[var(--portal-line)] bg-[var(--portal-page)] px-3 text-sm text-[var(--portal-ink)]">{value || '—'}</span>
      )}
    </label>
  );
}

export function StatusBadge({
  lang,
  status,
}: {
  lang: AssistantLanguage;
  status: 'new' | 'processing' | 'review' | 'approved' | 'needs-action' | 'overdue' | 'paid' | 'draft';
}) {
  const labels: Record<typeof status, [string, string, string]> = {
    new: ['New', 'Neu', 'جديد'],
    processing: ['Checking', 'In Prüfung', 'قيد التحقق'],
    review: ['Under review', 'In Prüfung', 'قيد المراجعة'],
    approved: ['Complete', 'Abgeschlossen', 'مكتمل'],
    'needs-action': ['Needs action', 'Handlungsbedarf', 'يتطلب إجراء'],
    overdue: ['Overdue', 'Überfällig', 'متأخر'],
    paid: ['Paid', 'Bezahlt', 'مدفوع'],
    draft: ['Draft', 'Entwurf', 'مسودة'],
  };
  const colorToken = status === 'paid' || status === 'approved'
    ? 'success'
    : status === 'overdue' || status === 'needs-action'
      ? 'danger'
      : status === 'processing' || status === 'review' || status === 'draft'
        ? 'warning'
        : 'info';
  const [en, de, ar] = labels[status];
  return (
    <span
      style={{ color: `var(--portal-${colorToken})`, borderColor: `var(--portal-${colorToken})`, backgroundColor: `var(--portal-${colorToken}-bg)` }}
      className="inline-flex min-h-7 items-center rounded-full border px-2.5 py-1 text-xs font-bold"
    >
      {t3(lang, en, de, ar)}
    </span>
  );
}

export function DocumentViewer({
  lang,
  title,
  pages,
  onDownload,
}: {
  lang: AssistantLanguage;
  title: string;
  pages: Array<{ src: string; label?: string }>;
  onDownload?: () => void;
}) {
  return (
    <section className={`${ui.card} space-y-3 p-4`} aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 min-w-0 truncate text-base font-bold text-[var(--portal-ink)]">{title}</h2>
        {onDownload && (
          <button type="button" onClick={onDownload} aria-label={t3(lang, 'Download document', 'Dokument herunterladen', 'تنزيل المستند')} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--portal-line)] px-3 text-sm font-semibold text-[var(--portal-ink)]">
            <ArrowDownToLine className="size-4" aria-hidden="true" />
            {t3(lang, 'Download', 'Herunterladen', 'تنزيل')}
          </button>
        )}
      </div>
      {pages.length ? pages.map((page, index) => (
        <figure key={`${page.src}-${index}`} className="m-0 overflow-hidden rounded-xl border border-[var(--portal-line)]">
          {page.src.startsWith('data:image/') || /\.(png|jpe?g|webp)$/i.test(page.src)
            ? <img src={page.src} alt={page.label || `${title} ${index + 1}`} className="h-auto max-h-[70vh] w-full object-contain" />
            : <iframe src={page.src} title={page.label || `${title} ${index + 1}`} className="h-[70vh] w-full" />}
          {page.label && <figcaption className="px-3 py-2 text-xs text-[var(--portal-muted)]">{page.label}</figcaption>}
        </figure>
      )) : (
        <EmptyState lang={lang} title={t3(lang, 'Preview unavailable', 'Vorschau nicht verfügbar', 'المعاينة غير متاحة')} description={t3(lang, 'The original document could not be loaded.', 'Das Originaldokument konnte nicht geladen werden.', 'تعذر تحميل المستند الأصلي.')} />
      )}
    </section>
  );
}

export function ConfirmationScreen({
  lang,
  title,
  description,
  onContinue,
}: {
  lang: AssistantLanguage;
  title: string;
  description: string;
  onContinue: () => void;
}) {
  return (
    <section role="status" className={`${ui.card} flex flex-col items-center gap-3 p-6 text-center`}>
      <span className="grid size-12 place-items-center rounded-full bg-[var(--portal-success-bg)] text-[var(--portal-success)]">
        <Check className="size-6" aria-hidden="true" />
      </span>
      <h2 className="m-0 text-lg font-bold text-[var(--portal-ink)]">{title}</h2>
      <p className="m-0 max-w-prose text-sm text-[var(--portal-muted)]">{description}</p>
      <button type="button" onClick={onContinue} className="mt-2 inline-flex min-h-11 items-center rounded-xl bg-[var(--portal-primary)] px-5 text-sm font-bold text-white">
        {t3(lang, 'Continue', 'Weiter', 'متابعة')}
      </button>
    </section>
  );
}

export function SaveDraftFooter({
  lang,
  onSaveDraft,
  onSubmit,
  submitDisabled = false,
  busy = false,
}: {
  lang: AssistantLanguage;
  onSaveDraft: () => void;
  onSubmit: () => void;
  submitDisabled?: boolean;
  busy?: boolean;
}) {
  return (
    <footer className="sticky bottom-0 z-10 -mx-4 flex flex-wrap justify-end gap-2 border-t border-[var(--portal-line)] bg-[var(--portal-card)]/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:mx-0 sm:rounded-b-2xl sm:px-4">
      <button type="button" onClick={onSaveDraft} disabled={busy} className="min-h-11 rounded-xl border border-[var(--portal-line)] px-4 text-sm font-semibold text-[var(--portal-ink)] disabled:opacity-50">
        {t3(lang, 'Save draft', 'Entwurf speichern', 'حفظ المسودة')}
      </button>
      <button type="button" onClick={onSubmit} disabled={busy || submitDisabled} className="min-h-11 rounded-xl bg-[var(--portal-primary)] px-4 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
        {busy ? t3(lang, 'Sending…', 'Wird gesendet…', 'جارٍ الإرسال…') : t3(lang, 'Send to FinTax', 'An FinTax senden', 'إرسال إلى FinTax')}
      </button>
    </footer>
  );
}

export function EmptyState({
  lang,
  title,
  description,
  action,
}: {
  lang: AssistantLanguage;
  title: string;
  description: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--portal-line)] bg-[var(--portal-card)] p-5 text-center">
      <MessageSquareText className="size-5 text-[var(--portal-muted)]" aria-hidden="true" />
      <h3 className="m-0 text-sm font-bold text-[var(--portal-ink)]">{title}</h3>
      <p className="m-0 max-w-prose text-sm text-[var(--portal-muted)]">{description}</p>
      {action && <button type="button" onClick={action.onClick} className="mt-2 min-h-11 rounded-xl border border-[var(--portal-line)] px-4 text-sm font-semibold text-[var(--portal-ink)]">{action.label}</button>}
    </div>
  );
}
