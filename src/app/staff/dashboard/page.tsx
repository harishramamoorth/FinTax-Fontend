'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { clearDemoSession, readDemoSession, type DemoSession } from '@/features/fintax/shared/demoAuth';
import StaffWorkspace from '@/features/fintax/staff/StaffWorkspace';

const DEFAULT_STAFF_SESSION: DemoSession = {
  role: 'staff',
  userName: 'Lena M.',
  email: 'lena@fintax.demo',
  advisorFirm: 'FinTax Consulting',
};

export default function StaffDashboardPage() {
  const router = useRouter();
  const [session, setSession] = useState<DemoSession>(() => {
    try {
      return readDemoSession() || DEFAULT_STAFF_SESSION;
    } catch {
      return DEFAULT_STAFF_SESSION;
    }
  });

  useEffect(() => {
    try {
      const s = readDemoSession();
      if (s) {
        if (s.role !== 'staff') {
          router.replace(s.role === 'client' ? '/client/dashboard' : '/admin/dashboard');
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
    router.replace('/admin/staff');
  };

  return <StaffWorkspace userName={session.userName} onSignOut={handleSignOut} />;
}
