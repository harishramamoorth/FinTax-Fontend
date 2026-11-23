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

    // 1. First attempt: Authenticate against real backend database
    try {
      const backendRes = await backendClientLogin({
        advisor_id: advId,
        username: rawClientName,
        password,
      });

      if (backendRes?.user) {
        return {
          role: 'client',
          userName: backendRes.user.company || backendRes.user.name || rawClientName,
          email: backendRes.user.email,
          advisorId: backendRes.user.advisorId || advId,
          advisorFirm: backendRes.user.advisorFirm || 'FinTax Consulting',
          clientFolder: backendRes.user.clientFolder,
          privacyAccepted: true,
        };
      }
    } catch {
      // Backend client login attempt failed or server offline; proceed to local store check
    }

    // 2. Second attempt: Check local admin client accounts storage
    try {
      const saved = safeStorage.getItem('fintax-admin-clients');
      if (saved) {
        const localClients = JSON.parse(saved) as any[];
        const norm = (val?: string | null) => (val || '').trim().toLowerCase();
        const normAdv = (val?: string | number | null) => String(val || '').trim().replace(/^0+/, '');

        // Find candidate accounts matching username, email, company, or name
        const candidates = localClients.filter((acc) => {
          return (
            norm(acc.username) === norm(rawClientName) ||
            norm(acc.email) === norm(rawClientName) ||
            norm(acc.name) === norm(rawClientName) ||
            norm(acc.company) === norm(rawClientName)
          );
        });

        if (candidates.length > 0) {
          // Check password on candidate
          let matched = candidates.find((acc) => {
            const passOk = acc.password === password;
            const advOk = !advId || normAdv(acc.advisorId) === normAdv(advId);
            return passOk && advOk;
          });

          // If advisor was entered loosely but password is correct for the user
          if (!matched) {
            matched = candidates.find((acc) => acc.password === password);
          }

          if (matched) {
            return {
              role: 'client',
              userName: matched.company || matched.name || rawClientName,
              email: matched.email || `${matched.username || 'client'}@fintax.client`,
              advisorId: matched.advisorId || advId,
              advisorFirm: matched.advisorFirm || (matched.advisorId === '7' ? 'FinTax Consulting' : `Advisor Firm ${matched.advisorId}`),
              clientFolder: matched.client_folder || matched.clientFolder || '07_002_haris',
              privacyAccepted: true,
            };
          }
        }
      }
    } catch {
      // Ignore local storage parse error
    }

    // 3. Fallback for built-in clientdemo / haris
    const validAdvisor = advId === '7' || advId === '1';
    const validClient = rawClientName.toLowerCase() === 'clientdemo' || rawClientName.toLowerCase() === 'haris';
    const validPassword = password === 'client123';

    if (!validAdvisor) throw new DemoLoginError('advisorId', 'Invalid Advisor ID, username, or password. Please verify your login details.');
    if (!validClient) throw new DemoLoginError('clientName', 'Invalid Advisor ID, username, or password. Please verify your login details.');
    if (!validPassword) throw new DemoLoginError('password', 'Invalid Advisor ID, username, or password. Please verify your login details.');

    const firm = ADVISOR_FIRMS[advId] ?? 'FinTax Consulting';
    return {
      role,
      userName: 'Muster GmbH',
      email: 'client@fintax.demo',
      advisorId: advId,
      advisorFirm: firm,
      clientFolder: '07_002_haris',
      privacyAccepted: true,
    };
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
}

export function clearDemoSession(): void {
  sessionStorage.removeItem(SESSION_KEY);
}
