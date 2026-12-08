import React, { useRef, useState } from 'react';
import { FileText, Paperclip, Send, X } from 'lucide-react';
import type { PortalLanguage } from '../../../../shared/portalLanguage';
import type { PortalItem, PortalItemAttachment } from '../../../../shared/portalSync';
import type { AssistantLanguage } from '../../../domain/clientAssistant';
import { t3 } from '../../../clientPageUtils';
import { submitClientReply } from '../../../api/portalApi';
import { getClientStatusMessage } from '../../../domain/clientMessages';
import { StatusBadge } from './StatusBadge';
import { ui } from '../../../clientUi';

interface ItemThreadProps {
  item: PortalItem;
  clientName: string;
  lang: PortalLanguage | AssistantLanguage;
  onUpdated?: () => void;
}

/**
 * Threaded conversation inside any client portal item.
 * Replying to a Rückfrage item transitions it back to "In Bearbeitung" and notifies FinTax Staff & Admin.
 */
export function ItemThread({ item, clientName, lang, onUpdated }: ItemThreadProps) {
  const [replyText, setReplyText] = useState('');
  const [attachments, setAttachments] = useState<PortalItemAttachment[]>([]);
  const [sending, setSending] = useState(false);
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setAttachments((prev) => [
      ...prev,
      ...files.map((f) => ({
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: f.name,
        sizeBytes: f.size,
        mimeType: f.type,
      })),
    ]);
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() && attachments.length === 0) return;
    setSending(true);
    try {
      await submitClientReply({
        itemId: item.id,
        authorName: clientName,
        text: replyText.trim() || t3(lang, 'Uploaded requested file(s).', 'Angeforderte Datei(en) hochgeladen.', 'تم رفع الملفات المطلوبة.'),
        files: attachments,
      });
      setReplyText('');
      setAttachments([]);
      setSentNotice(
        t3(
          lang,
          'Reply sent to FinTax. Item status is now "FinTax is checking".',
          'Antwort an FinTax gesendet. Status ist nun „In Bearbeitung“.',
          'تم إرسال الرد إلى FinTax. الحالة الآن "قيد المراجعة".',
        ),
      );
      onUpdated?.();
    } finally {
      setSending(false);
    }
  };

  const clientWording = getClientStatusMessage(item.type, item.status, lang, item.clientMessage);

  return (
    <div className="space-y-3 rounded-[14px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-page,#F5F7F6)]/65 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[14px] font-bold text-[var(--portal-ink,#10231C)]">{item.title}</p>
          <p className="text-[12.5px] text-[var(--portal-muted,#5A6B65)] mt-0.5">
            {item.received} · {item.assignee || 'FinTax Team'}
          </p>
        </div>
        <StatusBadge status={item.status} lang={lang} />
      </div>

      {/* Violet/Tint client status banner matching staff specification */}
      <div className="rounded-[12px] border border-[#DDD3FA] bg-[#F0EBFD]/70 dark:bg-violet-950/30 dark:border-violet-800 px-3.5 py-2.5 text-[13px] font-medium text-[#4C1D95] dark:text-violet-200">
        {clientWording}
      </div>

      {/* Existing Thread Messages */}
      {(item.thread?.length ?? 0) > 0 && (
        <div className="space-y-2 pt-1">
          {item.thread.map((msg) => {
            const isClient = msg.authorRole === 'client';
            return (
              <div
                key={msg.id}
                className={`rounded-[12px] px-3.5 py-2.5 text-[13.5px] ${
                  isClient
                    ? 'bg-[var(--portal-tint,#E4F4EE)] text-[var(--portal-ink,#10231C)] ms-6'
                    : 'bg-[var(--portal-card,#FFFFFF)] border border-[var(--portal-line,#E3E9E6)] text-[var(--portal-ink,#10231C)] me-6'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11.5px] font-semibold text-[var(--portal-muted,#5A6B65)] mb-1">
                  <span>{msg.authorName}</span>
                  <span>{msg.createdAt.slice(0, 10)}</span>
                </div>
                <p className="leading-snug">{msg.text}</p>
                {msg.files && msg.files.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {msg.files.map((f) => (
                      <span
                        key={f.id}
                        className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)] px-2 py-0.5 text-[11.5px] font-medium"
                      >
                        <FileText className="size-3 text-[var(--portal-primary,#0E7A5A)]" />
                        {f.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {sentNotice && (
        <div className="rounded-[10px] border border-[#BCE3D4] bg-[#E4F4EE] px-3 py-2 text-[12.5px] font-semibold text-[#0A6B4D]">
          {sentNotice}
        </div>
      )}

      {/* Reply Composer */}
      {item.status !== 'Erledigt' && (
        <form onSubmit={handleSend} className="space-y-2 pt-1">
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {attachments.map((att) => (
                <span
                  key={att.id}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--portal-tint,#E4F4EE)] px-2.5 py-1 text-[12px] font-semibold text-[var(--portal-primary,#0E7A5A)]"
                >
                  <FileText className="size-3" />
                  {att.name}
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                    className="rounded-full p-0.5 hover:bg-black/10"
                    aria-label="Remove attachment"
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <label className="block text-[12px] font-medium text-[var(--portal-muted,#5A6B65)]">
            {t3(lang, 'Your answer', 'Ihre Antwort', 'إجابتك')}
            <textarea
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              rows={3}
              maxLength={2000}
              placeholder={t3(
                lang,
                'Write your answer for FinTax…',
                'Antwort an FinTax schreiben…',
                'اكتب ردك لـ FinTax…',
              )}
              className={`${ui.input} mt-1 resize-y py-2`}
            />
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input ref={fileRef} type="file" multiple className="hidden" onChange={handleAttach} />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className={`${ui.btn} ${ui.btnSecondary} border-dashed`}
              title={t3(lang, 'Attach photo or file', 'Foto oder Datei anhängen', 'إرفاق صورة أو ملف')}
            >
              <Paperclip className="size-4" />
              <span>{t3(lang, 'Attach photo or file', 'Foto oder Datei anhängen', 'إرفاق صورة أو ملف')}</span>
            </button>
            <button
              type="submit"
              disabled={sending || (!replyText.trim() && attachments.length === 0)}
              className={`${ui.btn} bg-[#B8372B] text-white hover:bg-[#9E2D22]`}
            >
              <Send className="size-4" />
              <span>{t3(lang, 'Send answer', 'Antwort senden', 'إرسال الإجابة')}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
