import { getBackendBaseUrl } from './driveFiles';

export interface LiveEventMessage {
  type: 'files_updated' | 'pipeline_updated' | 'booking_updated' | 'live_events_connected' | string;
  client_folder?: string;
  area?: string;
  stage?: string;
  action?: string;
}

let socket: WebSocket | null = null;
let reconnectTimer: number | null = null;
let keepaliveTimer: number | null = null;
let reconnectDelayMs = 1500;
let started = false;
const listeners = new Set<(msg: LiveEventMessage) => void>();

function buildWsUrl(): string {
  const isRemoteBrowser = typeof window !== 'undefined'
    && window.location.hostname !== 'localhost'
    && window.location.hostname !== '127.0.0.1';
  const configuredBackendUrl = process.env.NEXT_PUBLIC_FASTAPI_URL || '';
  const httpUrl = (isRemoteBrowser ? configuredBackendUrl : getBackendBaseUrl()).replace(/\/+$/, '');
  if (!httpUrl || httpUrl.startsWith('/')) {
    if (typeof window !== 'undefined') {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${proto}//${window.location.host}/ws/events`;
    }
    return 'ws://127.0.0.1:8000/ws/events';
  }
  const wsBase = httpUrl.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://');
  return `${wsBase}/ws/events`;
}

function connectSocket(): void {
  if (typeof window === 'undefined') return;
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
    return;
  }

  try {
    const ws = new WebSocket(buildWsUrl());
    socket = ws;

    ws.onopen = () => {
      reconnectDelayMs = 1500;
      if (keepaliveTimer !== null) window.clearInterval(keepaliveTimer);
      keepaliveTimer = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          try {
            ws.send('ping');
          } catch {}
        }
      }, 25000);
      listeners.forEach((cb) => {
        try {
          cb({ type: 'live_events_connected' });
        } catch {}
      });
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data || '{}')) as LiveEventMessage;
        if (!msg || !msg.type) return;
        window.dispatchEvent(
          new CustomEvent('fintax-drive-files-changed', {
            detail: { clientFolder: msg.client_folder, type: msg.type, stage: msg.stage },
          })
        );
        listeners.forEach((cb) => {
          try {
            cb(msg);
          } catch {}
        });
      } catch {}
    };

    ws.onclose = () => {
      if (keepaliveTimer !== null) {
        window.clearInterval(keepaliveTimer);
        keepaliveTimer = null;
      }
      socket = null;
      if (started && reconnectTimer === null) {
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = null;
          reconnectDelayMs = Math.min(10000, reconnectDelayMs * 1.5);
          connectSocket();
        }, reconnectDelayMs);
      }
    };

    ws.onerror = () => {
      try {
        ws.close();
      } catch {}
    };
  } catch {}
}

export function ensureLiveEventsConnected(): void {
  if (typeof window === 'undefined') return;
  started = true;
  connectSocket();
}

export function subscribeLiveEvents(cb: (msg: LiveEventMessage) => void): () => void {
  ensureLiveEventsConnected();
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
