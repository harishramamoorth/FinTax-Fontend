'use client';

import { WorkspaceShell } from '@/components/layout/WorkspaceShell';
import SettingsPage from '@/features/settings/SettingsPage';

export default function SettingsRoute() {
  return (
    <WorkspaceShell>
      <SettingsPage />
    </WorkspaceShell>
  );
}
