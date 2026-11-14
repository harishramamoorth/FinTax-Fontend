'use client';

import { WorkspaceShell } from '@/components/layout/WorkspaceShell';
import AnalyticsPage from '@/features/analytics/AnalyticsPage';

export default function AnalyticsRoute() {
  return (
    <WorkspaceShell>
      <AnalyticsPage />
    </WorkspaceShell>
  );
}
