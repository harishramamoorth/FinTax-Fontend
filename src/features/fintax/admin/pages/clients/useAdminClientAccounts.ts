'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import safeStorage from '@/lib/safeStorage';
import { createBackendClientAccount, getBackendClientAccounts } from '@/services/driveFiles';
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
    getBackendClientAccounts()
      .then((backendClients) => {
        if (!active || !backendClients?.length) return;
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

        const merged: AdminClientAccount[] = mapped.map((account) => ({
          ...account,
          password: account.password
            || passwords.get(account.id)
            || (account.email ? passwords.get(account.email.toLowerCase()) : undefined)
            || (account.username ? passwords.get(account.username.toLowerCase()) : undefined)
            || 'FinTax#2026!',
        }));

        for (const account of previous) {
          const email = (account.email || '').toLowerCase().trim();
          const username = (account.username || '').toLowerCase().trim();
          const exists = merged.some((candidate) => (
            candidate.id === account.id
            || (email && (candidate.email || '').toLowerCase().trim() === email)
            || (username && (candidate.username || '').toLowerCase().trim() === username)
          ));
          if (exists) continue;

          merged.push(account);
          void createBackendClientAccount({
            company_name: account.company || account.name,
            username: account.username || account.name,
            password: account.password || 'FinTax#2026!',
            email: account.email,
            advisor_id: account.advisorId || '7',
            client_folder: account.client_folder || account.clientFolder,
            country: account.country,
            currency: account.currency,
          }).catch(() => undefined);
        }

        clientAccountsRef.current = merged;
        setClientAccounts(merged);
        safeStorage.setItem(CLIENTS_STORAGE_KEY, JSON.stringify(merged));
        window.dispatchEvent(new CustomEvent('fintax-clients-updated', { detail: merged }));
      })
      .catch((error: unknown) => {
        console.warn('Backend clients load notice (offline or starting):', error);
      });

    return () => {
      active = false;
    };
  }, []);

  return { clientAccounts, saveClientAccounts };
}
