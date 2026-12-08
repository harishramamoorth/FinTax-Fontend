import React from 'react';
import type { PortalLanguage } from '../../../../shared/portalLanguage';
import type { AssistantLanguage } from '../../../domain/clientAssistant';
import {
  normalizeWorkflowStatus,
  presentItemStatus,
  presentRegisterStatus,
  type ItemWorkflowStatus,
} from '../../../domain/clientStatus';

interface StatusBadgeProps {
  status: ItemWorkflowStatus | string;
  lang: PortalLanguage | AssistantLanguage;
  mode?: 'workflow' | 'register';
  className?: string;
}

export function StatusBadge({ status, lang, mode = 'workflow', className = '' }: StatusBadgeProps) {
  const presentation =
    mode === 'register'
      ? presentRegisterStatus(status, lang)
      : presentItemStatus(normalizeWorkflowStatus(status), lang);

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap ${presentation.pillClass} ${className}`}
    >
      {presentation.label}
    </span>
  );
}
