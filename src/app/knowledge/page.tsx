'use client';

import { WorkspaceShell } from '@/components/layout/WorkspaceShell';
import KnowledgePage from '@/features/knowledge/KnowledgePage';

export default function KnowledgeBasePage() {
  return (
    <WorkspaceShell>
      <KnowledgePage />
    </WorkspaceShell>
  );
}
