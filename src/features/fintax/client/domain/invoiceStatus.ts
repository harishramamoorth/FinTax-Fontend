import type { AssistantLanguage } from '../clientAssistant';
import type { PortalLanguage } from '../../shared/portalLanguage';
import { t3 } from '../clientPageUtils';

/**
 * Staff invoice statuses vs Client-visible mapping:
 * - 'draft' MUST NEVER be shown to clients.
 * - 'collection' MUST be surfaced gently to the client as the last reminder level.
 */
export type StaffInvoiceStatus = 'draft' | 'open' | 'over' | 'dunning' | 'collection' | 'paid';

export type ClientInvoiceStatus = 'open' | 'over' | 'dunning' | 'paid';

export interface ClientInvoice {
  id: string;
  kd: number;
  clientKey?: string;
  clientName?: string;
  period: string;
  date: string;
  due: string;
  amount: number;
  status: StaffInvoiceStatus;
  stage?: string;
  paymentReference?: string;
  iban?: string;
  bic?: string;
  recipient?: string;
  pdfAvailable?: boolean;
}

export function isInvoiceVisibleToClient(inv: { status: string }): boolean {
  return inv.status.toLowerCase() !== 'draft';
}

export function mapInvoiceStatusForClient(
  inv: Pick<ClientInvoice, 'status' | 'stage'>,
  lang: PortalLanguage | AssistantLanguage,
): {
  status: ClientInvoiceStatus;
  label: string;
  tone: 'neutral' | 'amber' | 'red' | 'green';
  urgent: boolean;
} | null {
  const s = inv.status.toLowerCase();
  if (s === 'draft') return null;

  if (s === 'paid') {
    return {
      status: 'paid',
      label: t3(lang, 'Paid', 'Bezahlt', 'مدفوعة'),
      tone: 'green',
      urgent: false,
    };
  }

  if (s === 'collection') {
    // Part A/E requirement: collection shown as the last dunning/reminder level
    return {
      status: 'dunning',
      label: t3(lang, 'Final reminder (3rd level)', 'Letzte Mahnstufe (3. Mahnung)', 'الإنذار النهائي (المستوى الأخير)'),
      tone: 'red',
      urgent: true,
    };
  }

  if (s === 'dunning') {
    return {
      status: 'dunning',
      label: inv.stage || t3(lang, 'Payment reminder', 'Zahlungserinnerung / Mahnung', 'تذكير بالسداد'),
      tone: 'red',
      urgent: true,
    };
  }

  if (s === 'over' || s === 'overdue') {
    return {
      status: 'over',
      label: t3(lang, 'Overdue', 'Überfällig', 'متأخرة'),
      tone: 'red',
      urgent: true,
    };
  }

  return {
    status: 'open',
    label: t3(lang, 'Open', 'Offen', 'مستحقة'),
    tone: 'amber',
    urgent: false,
  };
}

export const FINTAX_PAYMENT_BANK_DETAILS = {
  recipient: 'FinTax Kanzlei GmbH',
  iban: 'DE89 3704 0044 0532 0130 00',
  bic: 'COBADEFFXXX',
  bankName: 'Commerzbank Frankfurt',
} as const;
