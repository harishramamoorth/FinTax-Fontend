'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { clearDemoSession, readDemoSession, type DemoSession } from '@/features/fintax/shared/demoAuth';

const StaffWorkspace = dynamic(() => import('@/features/fintax/staff/StaffWorkspace'), {
  ssr: false,
  loading: () => (
    <div className="flex h-screen w-full items-center justify-center bg-slate-50">
      <div className="flex flex-col items-center gap-3">
        <div className="size-8 animate-spin rounded-full border-4 border-slate-200 border-t-[#0B7F99]" />
        <span className="text-xs font-semibold text-slate-500">Loading Staff Workspace...</span>
      </div>
    </div>
  ),
});

const DEFAULT_STAFF_SESSION: DemoSession = {
  role: 'staff',
  userName: 'Lena M.',
  email: 'lena@fintax.demo',
  advisorFirm: 'FinTax Consulting',
};

export default function StaffDashboardPage() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [session, setSession] = useState<DemoSession>(() => {
    if (typeof window !== 'undefined') {
      try {
        return readDemoSession() || DEFAULT_STAFF_SESSION;
      } catch {
        return DEFAULT_STAFF_SESSION;
      }
    }
    return DEFAULT_STAFF_SESSION;
  });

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
