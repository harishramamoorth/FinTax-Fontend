'use client';

import AdminWorkflowDashboard from './AdminWorkflowDashboard';
import type { DemoDocument } from '../../../shared/demoWorkflow';

type AdminInitialTab = 'monitoring' | 'staff' | 'drive' | 'skr03';

export default function AdminAdministrationPage({
  documents,
  initialTab,
  onNavigateToClients,
}: {
  documents: DemoDocument[];
  initialTab: AdminInitialTab;
  onNavigateToClients: () => void;
}) {
  return <AdminWorkflowDashboard documents={documents} initialTab={initialTab} onNavigateToClients={onNavigateToClients} />;
}