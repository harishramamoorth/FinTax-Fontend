'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { clearDemoSession, readDemoSession, type DemoSession } from '@/features/fintax/shared/demoAuth';
import AdminWorkspace from '@/features/fintax/admin/AdminWorkspace';

const DEFAULT_ADMIN_SESSION: DemoSession = {
  role: 'admin',
  userName: 'Alex Morgan',
  email: 'admin@fintax.demo',
  advisorFirm: 'FinTax Consulting',
};

export default function AdminDashboardPage() {
  const router = useRouter();
  const [session, setSession] = useState<DemoSession>(() => {
    try {
      return readDemoSession() || DEFAULT_ADMIN_SESSION;
    } catch {
      return DEFAULT_ADMIN_SESSION;
    }
  });

  useEffect(() => {
    try {
      const s = readDemoSession();
      if (s) {
        if (s.role !== 'admin') {
          router.replace(s.role === 'client' ? '/client/dashboard' : '/staff/dashboard');
          return;
        }
        setSession(s);
      }
    } catch {
      // ignore
    }
  }, [router]);

  const handleSignOut = () => {
    clearDemoSession();
    router.replace('/admin');
  };

  return <AdminWorkspace userName={session.userName} onSignOut={handleSignOut} />;
}
