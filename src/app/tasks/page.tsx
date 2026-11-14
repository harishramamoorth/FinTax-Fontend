'use client';

import { WorkspaceShell } from '@/components/layout/WorkspaceShell';
import TaskHistoryPage from '@/features/tasks/TaskHistoryPage';

export default function TasksPage() {
  return (
    <WorkspaceShell>
      <TaskHistoryPage />
    </WorkspaceShell>
  );
}
