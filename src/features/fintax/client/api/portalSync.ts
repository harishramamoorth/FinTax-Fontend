import { useCallback, useEffect, useState } from 'react';
import { PORTAL_SYNC_EVENT, type ClientCapabilitiesConfig } from '../../shared/portalSync';
import { loadPortalSnapshot, type PortalSnapshot } from './portalApi';

const DEFAULT_POLL_MS = 30_000;

/**
 * Live synchronization hook across Client, Staff, and Admin portals:
 * listens to same-tab custom events, cross-tab storage/BroadcastChannel events,
 * and polls every 30s so status transitions and Rückfrage replies reflect automatically.
 */
export function usePortalSync(
  clientKey: string,
  defaults?: Partial<ClientCapabilitiesConfig>,
  pollMs = DEFAULT_POLL_MS,
): PortalSnapshot & { refresh: () => void; lastSyncedAt: number } {
  const [snapshot, setSnapshot] = useState<PortalSnapshot>(() => loadPortalSnapshot(clientKey, defaults));
  const [lastSyncedAt, setLastSyncedAt] = useState<number>(() => Date.now());

  const refresh = useCallback(() => {
    setSnapshot(loadPortalSnapshot(clientKey, defaults));
    setLastSyncedAt(Date.now());
  }, [clientKey, defaults?.companyName, defaults?.advisorName, defaults?.kd, defaults?.userRole]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onEvent = () => refresh();
    window.addEventListener(PORTAL_SYNC_EVENT, onEvent);
    window.addEventListener('storage', onEvent);

    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('fintax_portal_sync');
        bc.onmessage = onEvent;
      }
    } catch {}

    const timer = window.setInterval(refresh, pollMs);
    return () => {
      window.removeEventListener(PORTAL_SYNC_EVENT, onEvent);
      window.removeEventListener('storage', onEvent);
      if (bc) bc.close();
      window.clearInterval(timer);
    };
  }, [refresh, pollMs]);

  return { ...snapshot, refresh, lastSyncedAt };
}
