import type { DemoRole } from './demoAccounts';
import { backendClientLogin, backendStaffLogin } from '@/services/driveFiles';
import safeStorage from '@/lib/safeStorage';

const SESSION_KEY = 'fintax-authenticated-session-v1';

export interface DemoSession {
  role: DemoRole;
  userName: string;
  email: string;
  advisorId?: string;
  advisorFirm?: string;
  clientFolder?: string;
  country?: string;
  currency?: string;
  token?: string;
  privacyAccepted?: boolean;
}

export interface DemoCredentials {
  advisorId?: string;
  clientName?: string;
  username?: string;
  password: string;
}

export type LoginField = 'advisorId' | 'clientName' | 'username' | 'password' | 'general';

export class DemoLoginError extends Error {
  constructor(public field: LoginField, message: string) {
    super(message);
    this.name = 'DemoLoginError';
  }
}

export async function authenticateDemoUser(role: DemoRole, credentials: DemoCredentials): Promise<DemoSession> {
  if (role === 'client') {
    const advId = (credentials.advisorId || '7').trim();
    const rawClientName = (credentials.clientName || credentials.username || '').trim();
    const password = credentials.password?.trim() || '';

    try {
      const backendRes = await backendClientLogin({
        advisor_id: advId,
        username: rawClientName,
        password,
      });

      if (!backendRes?.user) {
        throw new DemoLoginError('clientName', 'No client account found for those credentials.');
      }
      const token = backendRes.token;
      safeStorage.setItem('fintax_jwt_token', token);
      return {
        role: 'client',
        userName: backendRes.user.company || backendRes.user.name || rawClientName,
        email: backendRes.user.email,
        advisorId: backendRes.user.advisorId || advId,
        advisorFirm: backendRes.user.advisorFirm || 'FinTax Consulting',
        clientFolder: backendRes.user.clientFolder,
        country: backendRes.user.country,
        currency: backendRes.user.currency,
        token,
        privacyAccepted: true,
      };
    } catch (backendErr: unknown) {
      const errorData = backendErr && typeof backendErr === 'object'
        ? backendErr as { field?: unknown; message?: unknown }
        : {};
      if (typeof errorData.field === 'string') {
        const fieldKey: LoginField =
          errorData.field === 'advisorId' ? 'advisorId'
          : errorData.field === 'password' ? 'password'
          : 'clientName';
        throw new DemoLoginError(
          fieldKey,
          typeof errorData.message === 'string' ? errorData.message : 'Authentication failed',
        );
      }
      const message = typeof errorData.message === 'string'
        ? errorData.message
        : backendErr instanceof Error
          ? backendErr.message
          : '';
      const msgLower = message.toLowerCase();
      if (msgLower.includes('wrong password') || msgLower.includes('password is incorrect')) {
        throw new DemoLoginError('password', 'Wrong password. The password you entered is incorrect.');
      }
      if (msgLower.includes('authorize number') || msgLower.includes('invalid advisor id')) {
        throw new DemoLoginError('advisorId', 'Wrong authorize number. Invalid Advisor ID for this client.');
      }
      if (msgLower.includes('no account found') || msgLower.includes('wrong name')) {
        throw new DemoLoginError('clientName', 'Wrong name / username. No account found matching this username.');
      }
      throw new DemoLoginError(
        'general',
        message || 'Unable to reach the authentication service. Try again shortly.',
      );
    }

  }

  const username = credentials.username?.trim();
  if (!username) throw new DemoLoginError('username', 'Username is required.');
  try {
    const response = await backendStaffLogin({ username, password: credentials.password });
    if (response.user.role !== role) {
      throw new DemoLoginError('general', 'This account does not have access to the selected portal.');
    }
    return {
      role: response.user.role,
      userName: response.user.name,
      email: response.user.email,
      token: response.access_token || response.token,
    };
  } catch (error) {
    if (error instanceof DemoLoginError) throw error;
    throw new DemoLoginError(
      'general',
      error instanceof Error ? error.message : 'Invalid username or password.',
    );
  }
}

function isDemoSession(value: unknown): value is DemoSession {
  if (!value || typeof value !== 'object') return false;
  const session = value as Partial<DemoSession>;
  return (session.role === 'client' || session.role === 'staff' || session.role === 'admin')
    && typeof session.userName === 'string'
    && typeof session.email === 'string'
    && (session.privacyAccepted === undefined || typeof session.privacyAccepted === 'boolean');
}

export function readDemoSession(): DemoSession | null {
  const value = sessionStorage.getItem(SESSION_KEY);
  if (!value) return null;
  const parsed: unknown = JSON.parse(value);
  if (!isDemoSession(parsed)) {
    sessionStorage.removeItem(SESSION_KEY);
    return null;
  }
  return parsed;
}

export function saveDemoSession(session: DemoSession): void {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  try {
    safeStorage.setItem(SESSION_KEY, JSON.stringify(session));
    if (session.token) {
      safeStorage.setItem('fintax_jwt_token', session.token);
    }
  } catch {}
}

export function clearDemoSession(): void {
  sessionStorage.removeItem(SESSION_KEY);
  try {
    safeStorage.removeItem(SESSION_KEY);
    safeStorage.removeItem('fintax_jwt_token');
  } catch {}
}
