import type { AssistantLanguage } from '../clientAssistant';
import type { PortalLanguage } from '../../shared/portalLanguage';
import { t3 } from '../clientPageUtils';
import type { DemoDocument } from '../../shared/demoWorkflow';

/**
 * Canonical staff/client workflow status values matching the FinTax back-office contract.
 * Only FinTax staff/admin transition to In Bearbeitung / Rückfrage / Erledigt;
 * client replies on a Rückfrage item return it to In Bearbeitung automatically.
 */
export type ItemWorkflowStatus = 'Neu' | 'In Bearbeitung' | 'Rückfrage' | 'Erledigt';

export type StatusTone = 'blue' | 'violet' | 'amber' | 'green' | 'red' | 'neutral';

export interface StatusPresentation {
  status: ItemWorkflowStatus;
  tone: StatusTone;
  label: string;
  /** Tailwind pill styles matching Ink & Emerald + canonical palette */
  pillClass: string;
  /** Subtle tint surface class */
  surfaceClass: string;
}

const TONE_CLASSES: Record<StatusTone, { pill: string; surface: string }> = {
  blue: {
    pill: 'bg-[#E8EEFD] text-[#1D4ED8] border-[#C7D7FA] dark:bg-blue-950/60 dark:text-blue-200 dark:border-blue-800',
    surface: 'bg-[#E8EEFD]/70 text-[#1D4ED8]',
  },
  violet: {
    pill: 'bg-[#F0EBFD] text-[#6D28D9] border-[#DDD3FA] dark:bg-violet-950/60 dark:text-violet-200 dark:border-violet-800',
    surface: 'bg-[#F0EBFD]/70 text-[#6D28D9]',
  },
  amber: {
    pill: 'bg-[#FEF3E2] text-[#92400E] border-[#F6D8A8] dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800',
    surface: 'bg-[#FEF3E2]/80 text-[#92400E]',
  },
  green: {
    pill: 'bg-[#E4F4EE] text-[#0A6B4D] border-[#BCE3D4] dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
    surface: 'bg-[#E4F4EE]/80 text-[#0A6B4D]',
  },
  red: {
    pill: 'bg-[#FDECEA] text-[#B42318] border-[#F3B8B1] dark:bg-red-950/60 dark:text-red-200 dark:border-red-800',
    surface: 'bg-[#FDECEA]/80 text-[#B42318]',
  },
  neutral: {
    pill: 'bg-[#F5F7F6] text-[#5A6B65] border-[#E3E9E6] dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    surface: 'bg-[#F5F7F6] text-[#5A6B65]',
  },
};

export function statusToneClass(tone: StatusTone): string {
  return TONE_CLASSES[tone].pill;
}

export function statusSurfaceClass(tone: StatusTone): string {
  return TONE_CLASSES[tone].surface;
}

export function normalizeWorkflowStatus(raw?: string | null): ItemWorkflowStatus {
  const s = (raw || '').trim().toLowerCase();
  if (s === 'done' || s === 'erledigt' || s === 'approved' || s === 'reviewed') return 'Erledigt';
  if (
    s === 'rückfrage' ||
    s === 'rueckfrage' ||
    s === 'query' ||
    s === 'question' ||
    s === 'action_required' ||
    s === 'needs_information' ||
    s === 'password_required' ||
    s === 'rejected'
  ) {
    return 'Rückfrage';
  }
  if (s === 'in bearbeitung' || s === 'in progress' || s === 'in_progress' || s === 'review') {
    return 'In Bearbeitung';
  }
  return 'Neu';
}

export function presentItemStatus(status: ItemWorkflowStatus, lang: PortalLanguage | AssistantLanguage): StatusPresentation {
  switch (status) {
    case 'Neu': {
      const cls = TONE_CLASSES.blue;
      return {
        status,
        tone: 'blue',
        label: t3(lang, 'Received', 'Neu eingegangen', 'تم الاستلام'),
        pillClass: cls.pill,
        surfaceClass: cls.surface,
      };
    }
    case 'In Bearbeitung': {
      const cls = TONE_CLASSES.violet;
      return {
        status,
        tone: 'violet',
        label: t3(lang, 'FinTax is checking', 'In Bearbeitung', 'قيد المراجعة'),
        pillClass: cls.pill,
        surfaceClass: cls.surface,
      };
    }
    case 'Rückfrage': {
      const cls = TONE_CLASSES.amber;
      return {
        status,
        tone: 'amber',
        label: t3(lang, 'Question from FinTax', 'Rückfrage von FinTax', 'استفسار من FinTax'),
        pillClass: cls.pill,
        surfaceClass: cls.surface,
      };
    }
    case 'Erledigt': {
      const cls = TONE_CLASSES.green;
      return {
        status,
        tone: 'green',
        label: t3(lang, 'Done', 'Erledigt', 'مكتمل'),
        pillClass: cls.pill,
        surfaceClass: cls.surface,
      };
    }
  }
}

/**
 * Plain-language register status mapping required by Part E:
 * Processing -> Received | In Review -> FinTax is checking | Action Required -> Needed from you | CSV Ready / Cloud Vault -> Stored
 */
export function presentRegisterStatus(
  status: DemoDocument['status'] | string,
  lang: PortalLanguage | AssistantLanguage,
): { label: string; tone: StatusTone; pillClass: string } {
  const s = (status || '').toLowerCase();
  if (s === 'approved' || s === 'csv_ready' || s === 'vault' || s === 'stored') {
    return {
      label: t3(lang, 'Stored', 'Gespeichert', 'محفوظ'),
      tone: 'green',
      pillClass: TONE_CLASSES.green.pill,
    };
  }
  if (s === 'action_required' || s === 'needs_information' || s === 'password_required') {
    return {
      label: t3(lang, 'Needed from you', 'Von Ihnen benötigt', 'مطلوب منك'),
      tone: 'amber',
      pillClass: TONE_CLASSES.amber.pill,
    };
  }
  if (s === 'rejected') {
    return {
      label: t3(lang, 'Needed again', 'Erneut benötigt', 'مطلوب مجدداً'),
      tone: 'red',
      pillClass: TONE_CLASSES.red.pill,
    };
  }
  if (s === 'review' || s === 'in_review' || s === 'in bearbeitung') {
    return {
      label: t3(lang, 'FinTax is checking', 'FinTax prüft', 'قيد الفحص لدى FinTax'),
      tone: 'violet',
      pillClass: TONE_CLASSES.violet.pill,
    };
  }
  return {
    label: t3(lang, 'Received', 'Eingegangen', 'تم الاستلام'),
    tone: 'blue',
    pillClass: TONE_CLASSES.blue.pill,
  };
}

/**
 * Block client deletion once FinTax has started checking or completed the item.
 */
export function isClientDeleteBlocked(status?: string | null): boolean {
  const wf = normalizeWorkflowStatus(status);
  return wf === 'In Bearbeitung' || wf === 'Erledigt';
}
