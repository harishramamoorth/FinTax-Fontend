'use client';

import { WorkspaceShell } from '@/components/layout/WorkspaceShell';
import WorkspacePage from '@/features/agents/WorkspacePage';

export default function AgentWorkspacePage() {
  return (
    <WorkspaceShell>
      <WorkspacePage />
    </WorkspaceShell>
  );
}
