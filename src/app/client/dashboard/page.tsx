'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { clearDemoSession, readDemoSession, saveDemoSession, type DemoSession } from '@/features/fintax/shared/demoAuth';
import ClientWorkspace from '@/features/fintax/client/ClientWorkspace';
import PrivacyNotice from '@/features/fintax/shared/PrivacyNotice';
import { recordPrivacyConsent } from '@/features/fintax/shared/privacyConsent';
import { portalText, usePortalLanguage } from '@/features/fintax/shared/portalLanguage';

const DEFAULT_CLIENT_SESSION: DemoSession = {
  role: 'client',
  userName: 'Muster GmbH',
  email: 'client@fintax.demo',
  advisorId: '7',
  advisorFirm: 'FinTax Consulting',
  privacyAccepted: true,
};

export default function ClientDashboardPage() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [session, setSession] = useState<DemoSession | null>(null);
  const [privacyError, setPrivacyError] = useState('');
  const language = usePortalLanguage((state) => state.language);
  const setLanguage = usePortalLanguage((state) => state.setLanguage);

  useEffect(() => {
    setMounted(true);
    try {
      const s = readDemoSession() || DEFAULT_CLIENT_SESSION;
      if (s) {
        if (s.role !== 'client') {
          router.replace(s.role === 'staff' ? '/staff/dashboard' : '/admin/dashboard');
          return;
        }
        setSession(s);
      }
    } catch {
      setSession(DEFAULT_CLIENT_SESSION);
    }
  }, [router]);

  const handleSignOut = () => {
    clearDemoSession();
    router.replace('/login');
  };

  if (!mounted || !session) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-slate-50">
        <div className="size-8 animate-spin rounded-full border-4 border-slate-200 border-t-[#0B7F99]" />
      </div>
    );
  }

  if (!session.privacyAccepted) {
    return (
      <PrivacyNotice
        language={language}
        onLanguageChange={setLanguage}
        firm={session.advisorFirm ?? 'FinTax Consulting'}
        demo
        requireEveryLogin={false}
        error={privacyError}
        onAccept={() => {
          try {
            recordPrivacyConsent(`demo:${session.email}`, true, {
              firm: session.advisorFirm ?? 'FinTax Consulting',
              textVersion: '1.0.0',
            });
            const updated = { ...session, privacyAccepted: true };
            saveDemoSession(updated);
            setSession(updated);
            setPrivacyError('');
          } catch {
            setPrivacyError(portalText(language, 'privacyStorageError'));
          }
        }}
        onDecline={handleSignOut}
      />
    );
  }

  return (
    <ClientWorkspace
      clientEmail={session.email}
      advisorFirm={session.advisorFirm}
      advisorId={session.advisorId}
      clientFolder={session.clientFolder}
      onSignOut={handleSignOut}
    />
  );
}
