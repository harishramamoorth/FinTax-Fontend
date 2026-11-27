'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { readDemoSession, saveDemoSession, type DemoSession } from '@/features/fintax/shared/demoAuth';
import RoleLoginPage from '@/features/fintax/shared/RoleLoginPage';

export default function AdminPage() {
  const router = useRouter();

  useEffect(() => {
    // Fast prefetch next pages for instant 0ms transition on click
    router.prefetch('/admin/dashboard');
    router.prefetch('/staff/dashboard');
    router.prefetch('/client/dashboard');

    try {
      const s = readDemoSession();
      if (s) {
        if (s.role === 'admin') router.replace('/admin/dashboard');
        else if (s.role === 'staff') router.replace('/staff/dashboard');
        else router.replace('/client/dashboard');
      }
    } catch {
      // ignore
    }
  }, [router]);

  return (
    <RoleLoginPage
      portal="admin"
      showPortalOptions={true}
      onPortalSwitch={(selected) => {
        if (selected === 'client') router.push('/login');
        else if (selected === 'staff') router.push('/admin/staff');
        else router.push('/admin/super-admin');
      }}
      onLogin={(newSession: DemoSession) => {
        saveDemoSession(newSession);
        router.replace(newSession.role === 'staff' ? '/staff/dashboard' : '/admin/dashboard');
      }}
    />
  );
}
