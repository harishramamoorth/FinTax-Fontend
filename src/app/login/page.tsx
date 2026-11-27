'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { readDemoSession, saveDemoSession, type DemoSession } from '@/features/fintax/shared/demoAuth';
import RoleLoginPage from '@/features/fintax/shared/RoleLoginPage';

export default function LoginPage() {
  const router = useRouter();

  useEffect(() => {
    // Fast prefetch next pages for instant 0ms transition on click
    router.prefetch('/client/dashboard');
    router.prefetch('/staff/dashboard');
    router.prefetch('/admin/dashboard');

    try {
      const s = readDemoSession();
      if (s) {
        if (s.role === 'client') router.replace('/client/dashboard');
        else if (s.role === 'staff') router.replace('/staff/dashboard');
        else router.replace('/admin/dashboard');
      }
    } catch {
      // ignore
    }
  }, [router]);

  return (
    <RoleLoginPage
      portal="client"
      showPortalOptions={false}
      onPortalSwitch={(selected) => {
        if (selected === 'client') router.push('/login');
        else if (selected === 'staff') router.push('/admin/staff');
        else router.push('/admin/super-admin');
      }}
      onLogin={(newSession: DemoSession) => {
        saveDemoSession(newSession);
        router.replace('/client/dashboard');
      }}
    />
  );
}
