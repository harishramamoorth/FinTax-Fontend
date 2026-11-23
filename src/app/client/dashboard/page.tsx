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
  const [session, setSession] = useState<DemoSession>(() => {
    try {
      return readDemoSession() || DEFAULT_CLIENT_SESSION;
    } catch {
      return DEFAULT_CLIENT_SESSION;
    }
  });
  const [privacyError, setPrivacyError] = useState('');
  const language = usePortalLanguage((state) => state.language);
  const setLanguage = usePortalLanguage((state) => state.setLanguage);

  useEffect(() => {
    try {
      const s = readDemoSession();
      if (s) {
        if (s.role !== 'client') {
          router.replace(s.role === 'staff' ? '/staff/dashboard' : '/admin/dashboard');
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
    router.replace('/login');
  };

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
