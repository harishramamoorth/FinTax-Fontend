import React from 'react';
import type { PortalLanguage } from '../../../../shared/portalLanguage';
import type { PortalItem } from '../../../../shared/portalSync';
import type { AssistantLanguage } from '../../../domain/clientAssistant';
import { t3 } from '../../../clientPageUtils';
import { ui } from '../../../clientUi';

interface ActionNeededCardProps {
  lang: PortalLanguage | AssistantLanguage;
  openItem?: PortalItem | null;
  percentDone: number;
  onAnswerNow?: () => void;
  onRemindLater: () => void;
  allCaughtUpTitle?: string;
  dataAvailable?: boolean;
}

/**
 * Deep-emerald Next-step hero matching the Desktop & Mobile HTML design spec:
 * - Animated light sweep (.cp-hero-sweep)
 * - Amber pulse dot (.cp-ping)
 * - Animated SVG circular progress ring + integer counter (.cp-cnt)
 */
export function ActionNeededCard({
  lang,
  openItem,
  percentDone,
  onAnswerNow,
  onRemindLater,
  dataAvailable = true,
}: ActionNeededCardProps) {
  const clampedPct = Math.max(0, Math.min(100, Math.round(percentDone)));
  const desktopCirc = 327;
  const desktopOffset = Math.round(desktopCirc - (desktopCirc * clampedPct) / 100);
  const mobileCirc = 232;
  const mobileOffset = Math.round(mobileCirc - (mobileCirc * clampedPct) / 100);

  const hasOpenQuestion = Boolean(openItem);
  const hasLiveStatus = dataAvailable;

  return (
    <section
      className={`${ui.hero} cp-hero-sweep cp-rise flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:gap-7 sm:px-[30px] sm:py-[26px]`}
      style={{ animationDelay: '0.05s' }}
    >
      <div className="flex min-w-0 flex-col items-start gap-3 sm:flex-1 sm:flex-row sm:items-center sm:gap-3.5">
        <div className="flex-1 min-w-0">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-0.5 text-[12.5px] font-semibold">
            <span className="cp-ping shrink-0" />
            {hasOpenQuestion
              ? t3(lang, 'Next step · 2 min', 'Nächster Schritt · 2 Min.', 'الخطوة التالية · دقيقتان')
              : hasLiveStatus
                ? t3(lang, 'No pending request', 'Keine offene Rückfrage', 'لا توجد طلبات معلقة')
                : t3(lang, 'Status unavailable', 'Status nicht verfügbar', 'الحالة غير متاحة')}
          </span>

          <h2 className="mt-2.5 mb-1 text-[21px] sm:text-[26px] font-bold leading-snug text-white">
            {hasOpenQuestion
              ? t3(
                  lang,
                  'FinTax needs one thing from you',
                  'FinTax benötigt eine Angabe von Ihnen',
                  'FinTax بحاجة إلى رد واحد منك',
                )
              : t3(
                  lang,
                  hasLiveStatus ? 'No pending action is recorded' : 'Monthly status is not available yet',
                  hasLiveStatus ? 'Es ist keine offene Aufgabe erfasst' : 'Der Monatsstatus ist noch nicht verfügbar',
                  hasLiveStatus ? 'لا توجد مهام معلقة مسجلة' : 'حالة الشهر غير متاحة بعد',
                )}
          </h2>

          <p className="m-0 text-[14px] sm:text-[15px] text-[#BFE3D4]">
            {hasOpenQuestion
              ? openItem?.clientMessage || openItem?.title
              : t3(
                  lang,
                  hasLiveStatus
                    ? 'This reflects the latest status data available in your portal.'
                    : 'No live checklist or update data is connected to this account yet.',
                  hasLiveStatus
                    ? 'Dies basiert auf den aktuell im Portal verfügbaren Statusdaten.'
                    : 'Für dieses Konto sind noch keine Live-Checklisten oder Aktualisierungen verfügbar.',
                  hasLiveStatus
                    ? 'تعكس هذه الحالة أحدث البيانات المتاحة في البوابة.'
                    : 'لا توجد حالياً قائمة مهام أو تحديثات مباشرة لهذا الحساب.',
                )}
          </p>
        </div>

        {/* Mobile progress ring follows the message */}
        <div className="relative size-24 shrink-0 self-center sm:hidden">
          <svg viewBox="0 0 96 96" className="size-24 -rotate-90 fill-none stroke-[9]" strokeLinecap="round" aria-hidden="true">
            <circle cx="48" cy="48" r="37" stroke="rgba(255,255,255,0.18)" />
            <circle
              cx="48"
              cy="48"
              r="37"
              className="cp-ring-pg-sm"
              style={{ strokeDashoffset: mobileOffset }}
            />
          </svg>
          <b
            role="img"
            aria-label={`${clampedPct} percent done this month`}
            className="absolute inset-0 flex items-center justify-center text-[20px] font-bold text-white"
          >
            <span className="cp-cnt" style={{ ['--cp-n' as string]: clampedPct } as React.CSSProperties} />
          </b>
        </div>
      </div>

      {/* Desktop Action Buttons + 132px ring */}
      <div className="flex w-full flex-col gap-2.5 sm:hidden">
        {hasOpenQuestion && onAnswerNow && (
          <button
            type="button"
            onClick={onAnswerNow}
            className={`${ui.btn} ${ui.btnHeroWhite} min-h-11 w-full`}
          >
            {t3(lang, 'Answer now', 'Jetzt antworten', 'أجب الآن')}
          </button>
        )}
        {hasOpenQuestion && (
          <button
            type="button"
            onClick={onRemindLater}
            className={`${ui.btn} ${ui.btnHeroGhost} min-h-11 w-full`}
          >
            {t3(lang, 'Later', 'Später', 'لاحقاً')}
          </button>
        )}
      </div>

      {/* Desktop 132px Ring + Desktop buttons inside left text column */}
      <div className="hidden sm:flex items-center gap-6 shrink-0">
        <div className="flex flex-col gap-2">
          {hasOpenQuestion && onAnswerNow && (
            <button
              type="button"
              onClick={onAnswerNow}
              className={`${ui.btn} ${ui.btnHeroWhite}`}
            >
              {t3(lang, 'Answer now', 'Jetzt antworten', 'أجب الآن')}
            </button>
          )}
          {hasOpenQuestion && (
            <button
              type="button"
              onClick={onRemindLater}
              className={`${ui.btn} ${ui.btnHeroGhost}`}
            >
              {t3(lang, 'Remind me later', 'Später erinnern', 'تذكيري لاحقاً')}
            </button>
          )}
        </div>

        <div className="relative size-[132px] shrink-0 text-center">
          <svg viewBox="0 0 132 132" className="size-[132px] -rotate-90 fill-none stroke-[10]" strokeLinecap="round" aria-hidden="true">
            <circle cx="66" cy="66" r="52" stroke="rgba(255,255,255,0.18)" />
            <circle
              cx="66"
              cy="66"
              r="52"
              className="cp-ring-pg"
              style={{ strokeDashoffset: desktopOffset }}
            />
          </svg>
          <div
            role="img"
            aria-label={`${clampedPct} percent done`}
            className="absolute inset-0 flex flex-col items-center justify-center text-[12px] text-[#BFE3D4] leading-tight"
          >
            <b className="text-[30px] font-bold text-white">
              <span className="cp-cnt" style={{ ['--cp-n' as string]: clampedPct } as React.CSSProperties} />
            </b>
            <span>{t3(lang, 'this month', 'diesen Monat', 'هذا الشهر')}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
