'use client';

import React, { useEffect, useState } from 'react';
import { Camera, FileText, MessageSquareText, Send, X } from 'lucide-react';
import type { PortalLanguage } from '../../../../shared/portalLanguage';
import type { PortalItemAttachment, SyncArea } from '../../../../shared/portalSync';
import type { AssistantLanguage } from '../../../domain/clientAssistant';
import { t3 } from '../../../clientPageUtils';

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

const AREA_OPTIONS = Object.keys(AREA_LABELS) as SyncArea[];

export default function ClientMessageComposer({
  lang,
  area,
  allowAreaChange = false,
  compact = false,
}: ClientMessageComposerProps) {
  const [selectedArea, setSelectedArea] = useState<SyncArea>(area);
  const [messageType, setMessageType] = useState<'question' | 'update'>('question');
  const [message, setMessage] = useState('');
  const [attachments, setAttachments] = useState<PortalItemAttachment[]>([]);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSelectedArea(area);
  }, [area]);

  const areaLabel = (key: SyncArea) => {
    const labels = AREA_LABELS[key];
    return lang === 'de' ? labels.de : lang === 'ar' ? labels.ar : labels.en;
  };

  const handleFiles = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.currentTarget.files || []);
    if (!files.length) return;
    setAttachments((current) => [
      ...current,
      ...files.map((file) => ({
        id: `message_att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        sizeBytes: file.size,
        mimeType: file.type,
      })),
    ]);
    event.currentTarget.value = '';
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice({
      kind: 'error',
      text: t3(lang, 'Live messaging is not connected. No message was sent; please contact FinTax through your usual channel.', 'Der Live-Nachrichtendienst ist nicht verbunden. Es wurde keine Nachricht gesendet. Bitte kontaktieren Sie FinTax über Ihren üblichen Kontaktweg.', 'المراسلة المباشرة غير متصلة. لم يتم إرسال أي رسالة؛ يرجى التواصل مع FinTax عبر وسيلتك المعتادة.'),
    });
  };

  return (
    <section className={`cp-rise overflow-hidden rounded-[16px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)] text-[var(--portal-ink,#10231C)] shadow-sm dark:border-[#56302C] dark:bg-[#1E1716] dark:text-[#F8EEEC] ${compact ? 'space-y-2.5 p-3' : 'space-y-3 p-4 sm:p-5'}`}>
      <div className="flex items-start gap-3">
        <span className={`flex shrink-0 items-center justify-center rounded-[12px] bg-[#FDECEA] text-[#B42318] dark:bg-[#512923] dark:text-[#FFD4CE] ${compact ? 'size-8' : 'size-10'}`}>
          <MessageSquareText className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className={`m-0 font-bold text-[#B42318] dark:text-[#FF8A7E] ${compact ? 'text-sm' : 'text-[15px]'}`}>
            {t3(lang, 'Message to FinTax', 'Nachricht an FinTax', 'رسالة إلى FinTax')}
          </h3>
          <p className={`m-0 mt-1 leading-relaxed text-[var(--portal-muted,#5A6B65)] dark:text-[#D4B8B3] ${compact ? 'text-xs' : 'text-[12.5px]'}`}>
            {t3(lang, 'Ask a question, report a problem, or request an update.', 'Stellen Sie eine Frage, melden Sie ein Problem oder bitten Sie um ein Update.', 'اطرح سؤالًا أو أبلغ عن مشكلة أو اطلب تحديثًا.')}
          </p>
          <p role="status" className={`m-0 leading-relaxed text-[#8F251B] dark:text-[#FFB5AA] ${compact ? 'mt-1 text-[11px]' : 'mt-2 text-[12px]'}`}>
            {t3(lang, 'Live messaging is not connected yet. Messages are not sent from this page.', 'Der Live-Nachrichtendienst ist noch nicht verbunden. Nachrichten werden auf dieser Seite nicht gesendet.', 'المراسلة المباشرة غير متصلة بعد. لا تُرسل الرسائل من هذه الصفحة.')}
          </p>
        </div>
        {compact && (
          <span className="shrink-0 rounded-full bg-[var(--portal-page,#F5F7F6)] px-2 py-1 text-[10px] font-semibold text-[var(--portal-muted,#5A6B65)]">
            {areaLabel(selectedArea)}
          </span>
        )}
      </div>

      <form onSubmit={handleSubmit} className={compact ? 'space-y-2' : 'space-y-3'}>
        {!compact && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-[12px] font-semibold text-[var(--portal-muted,#5A6B65)] dark:text-[#F4D8D3]">
              {t3(lang, 'Message type', 'Nachrichtentyp', 'نوع الرسالة')}
              <select
                value={messageType}
                onChange={(event) => setMessageType(event.target.value as 'question' | 'update')}
                className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)] px-3 text-[14px] text-[var(--portal-ink,#10231C)] outline-none transition focus:border-[#B8372B] focus:ring-2 focus:ring-[#B8372B]/20 dark:border-[#75433D] dark:bg-[#211719] dark:text-white dark:focus:border-[#F16B5E] dark:focus:ring-[#F16B5E]/25"
              >
                <option value="question">{t3(lang, MESSAGE_TYPES.question.en, MESSAGE_TYPES.question.de, MESSAGE_TYPES.question.ar)}</option>
                <option value="update">{t3(lang, MESSAGE_TYPES.update.en, MESSAGE_TYPES.update.de, MESSAGE_TYPES.update.ar)}</option>
              </select>
            </label>

            {allowAreaChange ? (
              <label className="block text-[12px] font-semibold text-[var(--portal-muted,#5A6B65)] dark:text-[#F4D8D3]">
                {t3(lang, 'Area', 'Bereich', 'القسم')}
                <select
                  value={selectedArea}
                  onChange={(event) => setSelectedArea(event.target.value as SyncArea)}
                  className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)] px-3 text-[14px] text-[var(--portal-ink,#10231C)] outline-none transition focus:border-[#B8372B] focus:ring-2 focus:ring-[#B8372B]/20 dark:border-[#75433D] dark:bg-[#211719] dark:text-white dark:focus:border-[#F16B5E] dark:focus:ring-[#F16B5E]/25"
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
                <span className="inline-flex min-h-[44px] w-full items-center rounded-[10px] bg-[var(--portal-page,#F5F7F6)] px-3 text-[13px] font-semibold text-[var(--portal-ink,#10231C)] dark:bg-[#482824] dark:text-[#FFE0DB]">
                  {areaLabel(selectedArea)}
                </span>
              </div>
            )}
          </div>
        )}

        <label className="block text-[12px] font-semibold text-[var(--portal-muted,#5A6B65)] dark:text-[#F4D8D3]">
          {t3(lang, 'Your message', 'Ihre Nachricht', 'رسالتك')}
          <textarea
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
              if (notice?.kind === 'error') setNotice(null);
            }}
            rows={compact ? 2 : 3}
            maxLength={2000}
            placeholder={compact
              ? t3(lang, 'Ask about this area…', 'Frage zu diesem Bereich…', 'اسأل عن هذا القسم…')
              : t3(lang, 'Describe what you need help with…', 'Beschreiben Sie, wobei Sie Hilfe benötigen…', 'اشرح ما تحتاج إلى المساعدة فيه…')}
            className={`mt-1 w-full resize-y rounded-[10px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-page,#F5F7F6)] px-3 py-2.5 text-[14px] text-[var(--portal-ink,#10231C)] outline-none transition placeholder:text-[var(--portal-muted,#5A6B65)] focus:border-[#B8372B] focus:ring-2 focus:ring-[#B8372B]/20 dark:border-[#75433D] dark:bg-[#151D20] dark:text-white dark:placeholder:text-[#A9B2B4] dark:focus:border-[#F16B5E] dark:focus:ring-[#F16B5E]/25 ${compact ? 'min-h-[56px]' : 'min-h-[80px]'}`}
          />
        </label>

        {attachments.length > 0 && (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {attachments.map((attachment) => (
              <li
                key={attachment.id}
                className="inline-flex max-w-full items-center gap-2 rounded-[9px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-page,#F5F7F6)] px-2.5 py-1.5 text-[12px] text-[var(--portal-ink,#10231C)] dark:border-[#75433D] dark:bg-[#482824] dark:text-[#FFE0DB]"
              >
                <FileText className="size-3.5 shrink-0" />
                <span className="max-w-[200px] truncate">{attachment.name}</span>
                <button
                  type="button"
                  aria-label={t3(lang, `Remove ${attachment.name}`, `${attachment.name} entfernen`, `إزالة ${attachment.name}`)}
                  onClick={() => setAttachments((current) => current.filter((file) => file.id !== attachment.id))}
                  className="rounded-full p-0.5 text-[var(--portal-muted,#5A6B65)] transition hover:bg-rose-50 hover:text-rose-700 dark:text-[#F4D8D3] dark:hover:bg-white/10 dark:hover:text-white"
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

        <div className="grid grid-cols-2 gap-2">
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
            onClick={() => fileRef.current?.click()}
            className={`inline-flex items-center justify-center gap-2 rounded-[11px] border border-dashed border-[#E6B9B2] bg-[#FFF9F8] px-2 py-2 text-center text-[12.5px] font-bold text-[#8F251B] transition hover:bg-[#FDECEA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B8372B] dark:border-[#8D5149] dark:bg-[#291A19] dark:text-[#F7D8D3] dark:hover:bg-[#482824] dark:focus-visible:outline-[#F16B5E] ${compact ? 'min-h-10' : 'min-h-[58px]'}`}
          >
            <Camera className="size-4 shrink-0" />
            <span>{t3(lang, 'Attach photo or file', 'Foto oder Datei anhängen', 'إرفاق صورة أو ملف')}</span>
          </button>
          <button
            type="submit"
            disabled
            className={`inline-flex items-center justify-center gap-2 rounded-[11px] bg-[#B8372B] px-3 py-2 text-[13px] font-bold text-white transition hover:bg-[#9E2D22] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F16B5E] disabled:cursor-not-allowed disabled:opacity-50 ${compact ? 'min-h-10' : 'min-h-[58px]'}`}
          >
            <Send className="size-4" />
            {t3(lang, 'Messaging unavailable', 'Nachrichten nicht verfügbar', 'المراسلة غير متاحة')}
          </button>
        </div>
        <p className="m-0 text-[11px] text-[var(--portal-muted,#5A6B65)] dark:text-[#C4A6A1]">{message.length}/2000</p>
      </form>
    </section>
  );
}
