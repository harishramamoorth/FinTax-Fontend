export interface ClientProfile {
  id: string;
  name: string;
  email: string;
  company: string;
  country?: string;
  currency?: string;
  advisorId?: string;
  advisorFirm?: string;
}

export interface ClientSessionIdentity {
  userName: string;
  email: string;
  advisorId?: string;
  advisorFirm?: string;
  country?: string;
  currency?: string;
  clientFolder?: string;
}

export function clientProfileFromSession(
  session: ClientSessionIdentity | null,
  email: string,
  clientFolder?: string,
): ClientProfile {
  const resolvedEmail = session?.email || email;
  const company = session?.userName.trim() || resolvedEmail.split('@')[0] || 'Client workspace';

  return {
    id: clientFolder?.trim() || session?.clientFolder?.trim() || resolvedEmail,
    name: company,
    email: resolvedEmail,
    company,
    country: session?.country,
    currency: session?.currency,
    advisorId: session?.advisorId,
    advisorFirm: session?.advisorFirm,
  };
}
