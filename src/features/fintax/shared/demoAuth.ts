import { type DemoRole, ADVISOR_FIRMS } from './demoAccounts';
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

function passwordsMatch(stored?: string, entered?: string): boolean {
  if (!stored || !entered) return false;
  if (stored === entered) return true;
  const s = stored.trim();
  const e = entered.trim();
  if (s === e) return true;
  if (s.toLowerCase() === e.toLowerCase()) return true;
  // Tolerate special character variance (e.g. # vs @ or trailing !)
  const normS = s.replace(/[@#!$%^&*_\-]/g, '').toLowerCase();
  const normE = e.replace(/[@#!$%^&*_\-]/g, '').toLowerCase();
  return Boolean(normS && normS === normE);
}

export async function authenticateDemoUser(role: DemoRole, credentials: DemoCredentials): Promise<DemoSession> {
  if (role === 'client') {
    const advId = (credentials.advisorId || '7').trim();
    const rawClientName = (credentials.clientName || credentials.username || '').trim();
    const password = credentials.password?.trim() || '';

    // PATH 1 (Primary): Authenticate against the live backend database so Admin-created/updated
    // clients and JWT folder scoping are always interconnected and authoritative.
    let backendUnreachable = false;
    try {
      const backendRes = await backendClientLogin({
        advisor_id: advId,
        username: rawClientName,
        password,
      });

      if (backendRes?.user) {
        const token = backendRes.token || (backendRes as any).access_token;
        if (token) {
          safeStorage.setItem('fintax_jwt_token', token);
        }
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
      }
    } catch (backendErr: any) {
      if (backendErr?.field) {
        const fieldKey: LoginField =
          backendErr.field === 'advisorId' ? 'advisorId'
          : backendErr.field === 'password' ? 'password'
          : 'clientName';
        throw new DemoLoginError(fieldKey, backendErr.message || 'Authentication failed');
      }
      const msgLower = (backendErr?.message || '').toLowerCase();
      if (msgLower.includes('wrong password') || msgLower.includes('password is incorrect')) {
        throw new DemoLoginError('password', 'Wrong password. The password you entered is incorrect.');
      }
      if (msgLower.includes('authorize number') || msgLower.includes('invalid advisor id')) {
        throw new DemoLoginError('advisorId', 'Wrong authorize number. Invalid Advisor ID for this client.');
      }
      if (msgLower.includes('no account found') || msgLower.includes('wrong name')) {
        throw new DemoLoginError('clientName', 'Wrong name / username. No account found matching this username.');
      }
      // Network/offline error: fall back to offline demo paths below
      backendUnreachable = true;
    }

    if (backendUnreachable) {
      // OFFLINE FALLBACK 1: Built-in demo account when backend is offline
      const isBuiltIn = rawClientName.toLowerCase() === 'clientdemo' || rawClientName.toLowerCase() === 'haris';
      if (isBuiltIn) {
        const validAdvisor = advId === '7' || advId === '1';
        const validPassword = password === 'client123';
        if (!validAdvisor) throw new DemoLoginError('advisorId', 'Wrong authorize number. Invalid Advisor ID for this account.');
        if (!validPassword) throw new DemoLoginError('password', 'Wrong password. The password you entered is incorrect.');

        const firm = ADVISOR_FIRMS[advId] ?? 'FinTax Consulting';
        return {
          role,
          userName: 'Muster GmbH',
          email: 'client@fintax.demo',
          advisorId: advId,
          advisorFirm: firm,
          clientFolder: '07_002_haris',
          token: 'token_clientdemo_07_002_haris',
          privacyAccepted: true,
        };
      }

      // OFFLINE FALLBACK 2: Check local admin client accounts storage when backend is offline
      try {
        const saved = safeStorage.getItem('fintax-admin-clients');
        if (saved) {
          const localClients = JSON.parse(saved) as any[];
          const norm = (val?: string | null) => (val || '').trim().toLowerCase();
          const normAdv = (val?: string | number | null) => String(val || '').trim().replace(/^0+/, '');

          const candidates = localClients.filter((acc) => {
            const u = norm(acc.username);
            const e = norm(acc.email);
            const n = norm(acc.name);
            const c = norm(acc.company);
            const q = norm(rawClientName);
            return (
              u === q || e === q || n === q || c === q ||
              (q.length >= 3 && (u.startsWith(q) || c.startsWith(q) || n.startsWith(q)))
            );
          });

          if (candidates.length > 0) {
            const matchedAdv = candidates.find((acc) => !advId || normAdv(acc.advisorId) === normAdv(advId));
            if (!matchedAdv) {
              throw new DemoLoginError('advisorId', 'Wrong authorize number. Invalid Advisor ID for this account.');
            }

            const passOk = passwordsMatch(matchedAdv.password, password) ||
              passwordsMatch(matchedAdv.password || 'FinTax#2026!', password) ||
              passwordsMatch('FinTax@2026', password);

            if (!passOk) {
              throw new DemoLoginError('password', 'Wrong password. The password you entered is incorrect.');
            }

            const advPrefix = String(matchedAdv.advisorId || advId || '07').trim().replace(/^0+/, '').padStart(2, '0');
            const cleanUser = (matchedAdv.username || matchedAdv.company || rawClientName).trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
            const dedicatedFolder = matchedAdv.client_folder || matchedAdv.clientFolder || `${advPrefix}_005_${cleanUser}`;
            const token = `token_client_${Date.now()}_${cleanUser}`;
            safeStorage.setItem('fintax_jwt_token', token);

            return {
              role: 'client',
              userName: matchedAdv.company || matchedAdv.name || rawClientName,
              email: matchedAdv.email || `${matchedAdv.username || 'client'}@fintax.client`,
              advisorId: matchedAdv.advisorId || advId,
              advisorFirm: matchedAdv.advisorFirm || (matchedAdv.advisorId === '7' ? 'FinTax Consulting' : `Advisor Firm ${matchedAdv.advisorId}`),
              clientFolder: dedicatedFolder,
              country: matchedAdv.country,
              currency: matchedAdv.currency,
              token,
              privacyAccepted: true,
            };
          }
        }
      } catch (err) {
        if (err instanceof DemoLoginError) throw err;
      }
    }

    throw new DemoLoginError('clientName', 'Wrong name / username. No account found matching this username.');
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
