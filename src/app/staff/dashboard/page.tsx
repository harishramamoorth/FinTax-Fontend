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
  const [mounted, setMounted] = useState(false);
  const [session, setSession] = useState<DemoSession>(DEFAULT_STAFF_SESSION);

  useEffect(() => {
    setMounted(true);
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

  if (!mounted) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-slate-50">
        <div className="size-8 animate-spin rounded-full border-4 border-slate-200 border-t-[#0B7F99]" />
      </div>
    );
  }

  return <StaffWorkspace userName={session.userName} onSignOut={handleSignOut} />;
}
