'use client';

import { WorkspaceShell } from '@/components/layout/WorkspaceShell';
import WorkflowBuilderPage from '@/features/workflows/WorkflowBuilderPage';

export default function WorkflowsPage() {
  return (
    <WorkspaceShell>
      <WorkflowBuilderPage />
    </WorkspaceShell>
  );
}
