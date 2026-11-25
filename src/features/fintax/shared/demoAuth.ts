import { type DemoRole, ADVISOR_FIRMS } from './demoAccounts';
import { backendClientLogin } from '@/services/driveFiles';
import safeStorage from '@/lib/safeStorage';

const SESSION_KEY = 'fintax-authenticated-session-v1';

export interface DemoSession {
  role: DemoRole;
  userName: string;
  email: string;
  advisorId?: string;
  advisorFirm?: string;
  clientFolder?: string;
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

    // FAST-PATH 1: Built-in demo accounts (instant 0ms - zero waiting)
    const isBuiltIn = rawClientName.toLowerCase() === 'clientdemo' || rawClientName.toLowerCase() === 'haris';
    if (isBuiltIn) {
      const validAdvisor = advId === '7' || advId === '1';
      const validPassword = password === 'client123';
      if (!validAdvisor) throw new DemoLoginError('advisorId', 'Wrong authorize number. Invalid Advisor ID for this account.');
      if (!validPassword) throw new DemoLoginError('password', 'Wrong password. The password you entered is incorrect.');

      const firm = ADVISOR_FIRMS[advId] ?? 'FinTax Consulting';
      const session: DemoSession = {
        role,
        userName: 'Muster GmbH',
        email: 'client@fintax.demo',
        advisorId: advId,
        advisorFirm: firm,
        clientFolder: '07_002_haris',
        token: 'token_clientdemo_07_002_haris',
        privacyAccepted: true,
      };

      // Non-blocking background sync if backend is available
      backendClientLogin({ advisor_id: advId, username: rawClientName, password }).catch(() => {});
      return session;
    }

    // FAST-PATH 2: Check local admin client accounts storage (instant 0ms)
    try {
      const saved = safeStorage.getItem('fintax-admin-clients');
      if (saved) {
        const localClients = JSON.parse(saved) as any[];
        const norm = (val?: string | null) => (val || '').trim().toLowerCase();
        const normAdv = (val?: string | number | null) => String(val || '').trim().replace(/^0+/, '');

        // Find candidate accounts matching username, email, company, or name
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
          // Check advisor ID first
          const matchedAdv = candidates.find((acc) => !advId || normAdv(acc.advisorId) === normAdv(advId));
          if (!matchedAdv) {
            throw new DemoLoginError('advisorId', 'Wrong authorize number. Invalid Advisor ID for this account.');
          }

          // Check password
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

          const session: DemoSession = {
            role: 'client',
            userName: matchedAdv.company || matchedAdv.name || rawClientName,
            email: matchedAdv.email || `${matchedAdv.username || 'client'}@fintax.client`,
            advisorId: matchedAdv.advisorId || advId,
            advisorFirm: matchedAdv.advisorFirm || (matchedAdv.advisorId === '7' ? 'FinTax Consulting' : `Advisor Firm ${matchedAdv.advisorId}`),
            clientFolder: dedicatedFolder,
            token,
            privacyAccepted: true,
          };

          // Non-blocking background sync if backend is available
          backendClientLogin({ advisor_id: advId, username: rawClientName, password }).catch(() => {});
          return session;
        }
      }
    } catch (err) {
      if (err instanceof DemoLoginError) throw err;
      // Continue to backend
    }

    // PATH 3: Authenticate against backend database with quick timeout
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
      // If error message indicates wrong password / username / advisor, map directly
      const msgLower = (backendErr?.message || '').toLowerCase();
      if (msgLower.includes('password')) {
        throw new DemoLoginError('password', 'Wrong password. The password you entered is incorrect.');
      } else if (msgLower.includes('advisor') || msgLower.includes('authorize')) {
        throw new DemoLoginError('advisorId', 'Wrong authorize number. Invalid Advisor ID for this client.');
      } else if (msgLower.includes('username') || msgLower.includes('name') || msgLower.includes('account found')) {
        throw new DemoLoginError('clientName', 'Wrong name / username. No account found matching this username.');
      }
    }

    throw new DemoLoginError('clientName', 'Wrong name / username. No account found matching this username.');
  }

  const expectedUsername = role === 'staff' ? 'staffdemo' : 'admindemo';
  const expectedEmail = role === 'staff' ? 'lena@fintax.demo' : 'admin@fintax.demo';
  const expectedPassword = role === 'staff' ? 'staff123' : 'admin123';
  const username = credentials.username?.trim().toLowerCase();
  if (username !== expectedUsername && username !== expectedEmail) {
    throw new DemoLoginError('username', 'Invalid username or password.');
  }
  if (credentials.password !== expectedPassword) throw new DemoLoginError('password', 'Invalid username or password.');

  return role === 'staff'
    ? { role, userName: 'Lena M.', email: 'lena@fintax.demo', advisorFirm: 'FinTax Consulting' }
    : { role, userName: 'Alex Morgan', email: 'admin@fintax.demo', advisorFirm: 'FinTax Consulting' };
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
