'use client';

import React, { useEffect, useState } from 'react';
import { Camera, FileText, LoaderCircle, MessageSquareText, Send, X } from 'lucide-react';
import type { PortalLanguage } from '../../../../shared/portalLanguage';
import type { SyncArea } from '../../../../shared/portalSync';
import type { AssistantLanguage } from '../../../domain/clientAssistant';
import { t3 } from '../../../clientPageUtils';
import { useCreateClientAreaRecord } from '../../../api/clientAreaQueries';
import type { JsonObject } from '../../../api/clientAreaApi';
import { uploadAccountingDriveFile } from '@/services/driveFiles';

const AREA_LABELS: Record<SyncArea, { en: string; de: string; ar: string }> = {
  stamm: { en: 'Company details', de: 'Stammdaten', ar: 'بيانات الشركة' },
  inv: { en: 'Invoices', de: 'Rechnungen', ar: 'الفواتير' },
  vert: { en: 'Contracts', de: 'Verträge', ar: 'العقود' },
  post: { en: 'Correspondence', de: 'Behördenpost', ar: 'المراسلات' },
  fibu: { en: 'Bookkeeping', de: 'Buchhaltung', ar: 'المحاسبة' },
  lohn: { en: 'Payroll', de: 'Lohn & Gehalt', ar: 'الرواتب' },
  term: { en: 'Appointments', de: 'Termine', ar: 'المواعيد' },
};

const MESSAGE_TYPES = {
  question: {
    en: 'Problem or question',
    de: 'Problem oder Frage',
    ar: 'مشكلة أو سؤال',
    title: { en: 'Client question', de: 'Kundenfrage', ar: 'سؤال العميل' },
  },
  update: {
    en: 'Request an update',
    de: 'Nach einem Update fragen',
    ar: 'طلب تحديث',
    title: { en: 'Update requested', de: 'Statusanfrage', ar: 'طلب تحديث الحالة' },
  },
} as const;

interface ClientMessageComposerProps {
  lang: PortalLanguage | AssistantLanguage;
  clientKey: string;
  companyName: string;
  area: SyncArea;
  allowAreaChange?: boolean;
  compact?: boolean;
}

interface MessageAttachment {
  id: string;
  file: File;
  uploadedId?: string;
}

const AREA_OPTIONS = Object.keys(AREA_LABELS) as SyncArea[];
const MAX_ATTACHMENT_COUNT = 10;
const MAX_ATTACHMENT_SIZE_BYTES = 25 * 1024 * 1024;

export default function ClientMessageComposer({
  lang,
  clientKey,
  companyName,
  area,
  allowAreaChange = false,
  compact = false,
}: ClientMessageComposerProps) {
  const [selectedArea, setSelectedArea] = useState<SyncArea>(area);
  const [messageType, setMessageType] = useState<'question' | 'update'>('question');
  const [message, setMessage] = useState('');
  const [attachments, setAttachments] = useState<MessageAttachment[]>([]);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const createRecord = useCreateClientAreaRecord('post');

  useEffect(() => {
    setSelectedArea(area);
  }, [area]);

  const areaLabel = (key: SyncArea) => {
    const labels = AREA_LABELS[key];
    return lang === 'de' ? labels.de : lang === 'ar' ? labels.ar : labels.en;
  };

  const handleFiles = (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const files = Array.from(input.files || []);
    input.value = '';
    if (!files.length) return;

    const validFiles = files.filter((file) => file.size <= MAX_ATTACHMENT_SIZE_BYTES);
    const rejectedForSize = validFiles.length !== files.length;
    const availableSlots = Math.max(0, MAX_ATTACHMENT_COUNT - attachments.length);
    const acceptedFiles = validFiles.slice(0, availableSlots);
    const rejectedForCount = acceptedFiles.length !== validFiles.length;

    if (acceptedFiles.length) {
      setAttachments((current) => [
        ...current,
        ...acceptedFiles.map((file) => ({
          id: `message_att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          file,
        })),
      ]);
    }

    if (rejectedForSize) {
      setNotice({
        kind: 'error',
        text: t3(
          lang,
          'Each attachment must be 25 MB or smaller.',
          'Jeder Anhang darf höchstens 25 MB groß sein.',
          'يجب ألا يتجاوز حجم كل مرفق 25 ميغابايت.',
        ),
      });
    } else if (rejectedForCount) {
      setNotice({
        kind: 'error',
        text: t3(
          lang,
          'You can attach up to 10 files to one message.',
          'Sie können bis zu 10 Dateien an eine Nachricht anhängen.',
          'يمكنك إرفاق 10 ملفات كحد أقصى في الرسالة الواحدة.',
        ),
      });
    } else {
      setNotice(null);
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedMessage = message.trim();
    if (!trimmedMessage) {
      setNotice({
        kind: 'error',
        text: t3(lang, 'Enter a message before sending.', 'Geben Sie vor dem Senden eine Nachricht ein.', 'اكتب رسالة قبل الإرسال.'),
      });
      return;
    }
    if (!clientKey.trim()) {
      setNotice({
        kind: 'error',
        text: t3(
          lang,
          'Your client account could not be identified. Please sign in again and retry.',
          'Ihr Mandantenkonto konnte nicht erkannt werden. Bitte melden Sie sich erneut an.',
          'تعذر التعرّف على حسابك. يرجى تسجيل الدخول مرة أخرى.',
        ),
      });
      return;
    }

    setIsSubmitting(true);
    setNotice(null);
    try {
      const fileIds: string[] = [];
      const fileNames: string[] = [];

      for (const attachment of attachments) {
        let fileId = attachment.uploadedId;
        if (!fileId) {
          const uploaded = await uploadAccountingDriveFile(
            attachment.file,
            clientKey.trim(),
            'Correspondence',
            'Client message attachment',
            undefined,
            { allowLocalFallback: false, createDemoOcrRecord: false },
          );
          fileId = uploaded.id;
          setAttachments((current) => current.map((item) => (
            item.id === attachment.id ? { ...item, uploadedId: fileId } : item
          )));
        }
        fileIds.push(fileId);
        fileNames.push(attachment.file.name);
      }

      const subject = `${t3(
        lang,
        MESSAGE_TYPES[messageType].title.en,
        MESSAGE_TYPES[messageType].title.de,
        MESSAGE_TYPES[messageType].title.ar,
      )} — ${areaLabel(selectedArea)}`;
      const data: JsonObject = {
        subject,
        sender: companyName.trim() || t3(lang, 'Client', 'Mandant', 'العميل'),
        requested_action: messageType === 'question' ? 'reply' : 'information',
        notes: trimmedMessage,
        message_type: messageType,
        related_area: selectedArea,
        file_ids: fileIds,
        file_names: fileNames,
      };

      await createRecord.mutateAsync({
        record_type: 'correspondence',
        status: 'submitted',
        data,
      });
      setMessage('');
      setAttachments([]);
      setNotice({
        kind: 'success',
        text: t3(
          lang,
          'Your message was sent to FinTax. You can find the correspondence and any reply in the Correspondence area.',
          'Ihre Nachricht wurde an FinTax gesendet. Die Nachricht und eine Antwort finden Sie im Bereich Behördenpost.',
          'تم إرسال رسالتك إلى FinTax. يمكنك العثور على المراسلة وأي رد في قسم المراسلات.',
        ),
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Please try again.';
      setNotice({
        kind: 'error',
        text: t3(
          lang,
          `Message not sent: ${detail}`,
          `Nachricht nicht gesendet: ${detail}`,
          `لم تُرسل الرسالة: ${detail}`,
        ),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className={`cp-rise overflow-hidden rounded-[16px] border border-[var(--portal-line,#DCE6F7)] bg-[var(--portal-card,#FFFFFF)] text-[var(--portal-ink,#0F1B3D)] shadow-sm ${compact ? 'space-y-2.5 p-3' : 'space-y-3 p-4 sm:p-5'}`}>
      <div className="flex items-start gap-3">
        <span className={`flex shrink-0 items-center justify-center rounded-[12px] bg-[var(--portal-tint,#E6EEFF)] text-[var(--portal-primary,#2F6BFF)] ${compact ? 'size-8' : 'size-10'}`}>
          <MessageSquareText className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className={`m-0 font-bold text-[var(--portal-ink,#0F1B3D)] ${compact ? 'text-sm' : 'text-[15px]'}`}>
            {t3(lang, 'Message to FinTax', 'Nachricht an FinTax', 'رسالة إلى FinTax')}
          </h3>
          <p className={`m-0 mt-1 leading-relaxed text-[var(--portal-muted,#7B88A6)] ${compact ? 'text-xs' : 'text-[12.5px]'}`}>
            {t3(lang, 'Ask a question, report a problem, or request an update.', 'Stellen Sie eine Frage, melden Sie ein Problem oder bitten Sie um ein Update.', 'اطرح سؤالًا أو أبلغ عن مشكلة أو اطلب تحديثًا.')}
          </p>
          <p className={`m-0 leading-relaxed text-[var(--portal-muted,#7B88A6)] ${compact ? 'mt-1 text-[11px]' : 'mt-2 text-[12px]'}`}>
            {t3(lang, 'Messages are delivered to the FinTax correspondence inbox.', 'Nachrichten werden an den FinTax-Posteingang für Behördenpost gesendet.', 'تُرسل الرسائل إلى صندوق مراسلات FinTax.')}
          </p>
        </div>
        {compact && (
          <span className="shrink-0 rounded-full bg-[var(--portal-tint,#E6EEFF)] px-2 py-1 text-[10px] font-semibold text-[var(--portal-primary,#2F6BFF)]">
            {areaLabel(selectedArea)}
          </span>
        )}
      </div>

      <form onSubmit={handleSubmit} className={compact ? 'space-y-2' : 'space-y-3'}>
        {!compact && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-[12px] font-semibold text-[var(--portal-muted,#7B88A6)]">
              {t3(lang, 'Message type', 'Nachrichtentyp', 'نوع الرسالة')}
              <select
                value={messageType}
                onChange={(event) => {
                  setMessageType(event.target.value as 'question' | 'update');
                  setNotice(null);
                }}
                className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[var(--portal-line,#DCE6F7)] bg-[var(--portal-card,#FFFFFF)] px-3 text-[14px] text-[var(--portal-ink,#0F1B3D)] outline-none transition focus:border-[var(--portal-primary,#2F6BFF)] focus:ring-2 focus:ring-[var(--portal-primary,#2F6BFF)]/20"
              >
                <option value="question">{t3(lang, MESSAGE_TYPES.question.en, MESSAGE_TYPES.question.de, MESSAGE_TYPES.question.ar)}</option>
                <option value="update">{t3(lang, MESSAGE_TYPES.update.en, MESSAGE_TYPES.update.de, MESSAGE_TYPES.update.ar)}</option>
              </select>
            </label>

            {allowAreaChange ? (
              <label className="block text-[12px] font-semibold text-[var(--portal-muted,#7B88A6)]">
                {t3(lang, 'Area', 'Bereich', 'القسم')}
                <select
                  value={selectedArea}
                  onChange={(event) => {
                    setSelectedArea(event.target.value as SyncArea);
                    setNotice(null);
                  }}
                  className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[var(--portal-line,#DCE6F7)] bg-[var(--portal-card,#FFFFFF)] px-3 text-[14px] text-[var(--portal-ink,#0F1B3D)] outline-none transition focus:border-[var(--portal-primary,#2F6BFF)] focus:ring-2 focus:ring-[var(--portal-primary,#2F6BFF)]/20"
                >
                  {AREA_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {areaLabel(option)}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="flex items-end">
                <span className="inline-flex min-h-[44px] w-full items-center rounded-[10px] bg-[var(--portal-tint,#E6EEFF)] px-3 text-[13px] font-semibold text-[var(--portal-ink,#0F1B3D)]">
                  {areaLabel(selectedArea)}
                </span>
              </div>
            )}
          </div>
        )}

        <label className="block text-[12px] font-semibold text-[var(--portal-muted,#7B88A6)]">
          {t3(lang, 'Your message', 'Ihre Nachricht', 'رسالتك')}
          <textarea
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
              setNotice(null);
            }}
            rows={compact ? 3 : 4}
            maxLength={2000}
            required
            placeholder={compact
              ? t3(lang, 'Ask about this area…', 'Frage zu diesem Bereich…', 'اسأل عن هذا القسم…')
              : t3(lang, 'Describe what you need help with…', 'Beschreiben Sie, wobei Sie Hilfe benötigen…', 'اشرح ما تحتاج إلى المساعدة فيه…')}
            className={`mt-1 w-full resize-y rounded-[10px] border border-[var(--portal-line,#DCE6F7)] bg-[var(--portal-page,#F3F7FF)] px-3 py-2.5 text-[14px] text-[var(--portal-ink,#0F1B3D)] outline-none transition placeholder:text-[var(--portal-muted,#7B88A6)] focus:border-[var(--portal-primary,#2F6BFF)] focus:ring-2 focus:ring-[var(--portal-primary,#2F6BFF)]/20 ${compact ? 'min-h-[96px]' : 'min-h-[112px]'}`}
          />
        </label>

        {attachments.length > 0 && (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {attachments.map((attachment) => (
              <li
                key={attachment.id}
                className="inline-flex max-w-full items-center gap-2 rounded-[9px] border border-[var(--portal-line,#DCE6F7)] bg-[var(--portal-page,#F3F7FF)] px-2.5 py-1.5 text-[12px] text-[var(--portal-ink,#0F1B3D)]"
              >
                <FileText className="size-3.5 shrink-0" />
                <span className="max-w-[200px] truncate">{attachment.file.name}</span>
                <button
                  type="button"
                  disabled={isSubmitting}
                  aria-label={t3(lang, `Remove ${attachment.file.name}`, `${attachment.file.name} entfernen`, `إزالة ${attachment.file.name}`)}
                  onClick={() => setAttachments((current) => current.filter((file) => file.id !== attachment.id))}
                  className="rounded-full p-0.5 text-[var(--portal-muted,#7B88A6)] transition hover:bg-blue-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <X className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {notice && (
          <p
            role={notice.kind === 'error' ? 'alert' : 'status'}
            className={`m-0 rounded-[10px] px-3 py-2 text-[12.5px] font-semibold ${
              notice.kind === 'success'
                ? 'border border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200'
                : 'border border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-200'
            }`}
          >
            {notice.text}
          </p>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*,application/pdf,.pdf"
            multiple
            className="sr-only"
            onChange={handleFiles}
          />
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => fileRef.current?.click()}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-[11px] border border-dashed border-[var(--portal-line,#DCE6F7)] bg-[var(--portal-card,#FFFFFF)] px-3 py-2 text-center text-[12.5px] font-bold text-[var(--portal-primary,#2F6BFF)] transition hover:bg-[var(--portal-tint,#E6EEFF)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--portal-primary,#2F6BFF)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Camera className="size-4 shrink-0" />
            <span>{t3(lang, 'Attach photo or file', 'Foto oder Datei anhängen', 'إرفاق صورة أو ملف')}</span>
          </button>
          <button
            type="submit"
            disabled={isSubmitting || !message.trim()}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-[11px] bg-[var(--portal-primary,#2F6BFF)] px-3 py-2 text-[13px] font-bold text-white transition hover:bg-[var(--portal-deep,#1D3FAE)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--portal-primary,#2F6BFF)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
            {isSubmitting
              ? t3(lang, 'Sending…', 'Wird gesendet…', 'جارٍ الإرسال…')
              : t3(lang, 'Send message', 'Nachricht senden', 'إرسال الرسالة')}
          </button>
        </div>
        <p className="m-0 text-[11px] text-[var(--portal-muted,#7B88A6)]">{message.length}/2000</p>
      </form>
    </section>
  );
}
