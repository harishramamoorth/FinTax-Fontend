'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import safeStorage from '@/lib/safeStorage';
import { getBackendClientAccounts } from '@/services/driveFiles';
import { subscribeLiveEvents } from '@/services/liveEvents';
import type { DemoClientAccount } from '../../../shared/demoAccounts';

export type AdminClientAccount = DemoClientAccount & {
  client_folder?: string;
  clientFolder?: string;
  username?: string;
  password?: string;
  assignedStaff?: string;
  clientNumber?: string;
  client_number?: string;
};

const CLIENTS_STORAGE_KEY = 'fintax-admin-clients';

function readStoredAccounts(): AdminClientAccount[] {
  const saved = safeStorage.getItem(CLIENTS_STORAGE_KEY);
  if (!saved) return [];
  try {
    const accounts: unknown = JSON.parse(saved);
    return Array.isArray(accounts) ? accounts as AdminClientAccount[] : [];
  } catch {
    return [];
  }
}

export default function useAdminClientAccounts() {
  const [clientAccounts, setClientAccounts] = useState<AdminClientAccount[]>(readStoredAccounts);
  const clientAccountsRef = useRef(clientAccounts);

  const saveClientAccounts = useCallback((accounts: AdminClientAccount[]) => {
    clientAccountsRef.current = accounts;
    setClientAccounts(accounts);
    safeStorage.setItem(CLIENTS_STORAGE_KEY, JSON.stringify(accounts));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('fintax-clients-updated', { detail: accounts }));
    }
  }, []);

  useEffect(() => {
    const syncStoredAccounts = (event?: Event) => {
      if (event instanceof CustomEvent && Array.isArray(event.detail)) {
        const accounts = event.detail as AdminClientAccount[];
        clientAccountsRef.current = accounts;
        setClientAccounts(accounts);
        return;
      }
      const storageEvent = event as StorageEvent | undefined;
      if (!storageEvent || storageEvent.key === CLIENTS_STORAGE_KEY || storageEvent.key === null) {
        const accounts = readStoredAccounts();
        clientAccountsRef.current = accounts;
        setClientAccounts(accounts);
      }
    };

    window.addEventListener('fintax-clients-updated', syncStoredAccounts);
    window.addEventListener('storage', syncStoredAccounts);
    return () => {
      window.removeEventListener('fintax-clients-updated', syncStoredAccounts);
      window.removeEventListener('storage', syncStoredAccounts);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const refreshBackendClients = async () => {
      try {
        const backendClients = await getBackendClientAccounts();
        if (!active) return;
        const mapped: AdminClientAccount[] = backendClients.map((client) => ({
          id: client.id,
          name: client.company_name,
          company: client.company_name,
          email: client.email,
          country: client.country,
          currency: client.currency,
          advisorId: client.advisor_id,
          advisorFirm: client.advisor_firm,
          username: client.username,
          client_folder: client.client_folder,
          clientNumber: client.client_number,
          client_number: client.client_number,
        }));

        const previous = clientAccountsRef.current;
        const passwords = new Map<string, string>();
        for (const account of previous) {
          if (!account.password) continue;
          passwords.set(account.id, account.password);
          if (account.email) passwords.set(account.email.toLowerCase(), account.password);
          if (account.username) passwords.set(account.username.toLowerCase(), account.password);
        }

        const canonicalAccounts = mapped.map((account) => ({
          ...account,
          password: account.password
            || passwords.get(account.id)
            || (account.email ? passwords.get(account.email.toLowerCase()) : undefined)
            || (account.username ? passwords.get(account.username.toLowerCase()) : undefined)
        }));

        clientAccountsRef.current = canonicalAccounts;
        setClientAccounts(canonicalAccounts);
        safeStorage.setItem(CLIENTS_STORAGE_KEY, JSON.stringify(canonicalAccounts));
        window.dispatchEvent(new CustomEvent('fintax-clients-updated', { detail: canonicalAccounts }));
      } catch (error: unknown) {
        console.warn('Backend clients load notice (offline or starting):', error);
      }
    };

    void refreshBackendClients();
    const interval = window.setInterval(() => void refreshBackendClients(), 30_000);
    const unsubscribe = subscribeLiveEvents((event) => {
      if (event.type === 'client_accounts_updated' || (event.type === 'client_area_updated' && event.area === 'stamm')) {
        void refreshBackendClients();
      }
    });

    return () => {
      active = false;
      window.clearInterval(interval);
      unsubscribe();
    };
  }, []);

  return { clientAccounts, saveClientAccounts };
}
