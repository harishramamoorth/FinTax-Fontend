'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { clearDemoSession, readDemoSession, type DemoSession } from '@/features/fintax/shared/demoAuth';

const AdminWorkspace = dynamic(() => import('@/features/fintax/admin/AdminWorkspace'), {
  ssr: false,
  loading: () => (
    <div className="flex h-screen w-full items-center justify-center bg-slate-50">
      <div className="flex flex-col items-center gap-3">
        <div className="size-8 animate-spin rounded-full border-4 border-slate-200 border-t-[#0B7F99]" />
        <span className="text-xs font-semibold text-slate-500">Loading Admin Operations...</span>
      </div>
    </div>
  ),
});

const DEFAULT_ADMIN_SESSION: DemoSession = {
  role: 'admin',
  userName: 'Alex Morgan',
  email: 'admin@fintax.demo',
  advisorFirm: 'FinTax Consulting',
};

export default function AdminDashboardPage() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [session, setSession] = useState<DemoSession>(() => {
    if (typeof window !== 'undefined') {
      try {
        return readDemoSession() || DEFAULT_ADMIN_SESSION;
      } catch {
        return DEFAULT_ADMIN_SESSION;
      }
    }
    return DEFAULT_ADMIN_SESSION;
  });

  useEffect(() => {
    setMounted(true);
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

  if (!mounted) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-slate-50">
        <div className="size-8 animate-spin rounded-full border-4 border-slate-200 border-t-[#0B7F99]" />
      </div>
    );
  }

  return <AdminWorkspace userName={session.userName} onSignOut={handleSignOut} />;
}
