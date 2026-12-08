import type { LucideIcon } from 'lucide-react';
import type { AssistantLanguage } from '../../domain/clientAssistant';

export type UploadAreaId = 'formation' | 'contracts' | 'correspondence' | 'accounting' | 'payroll';

export type ClientPortalAreaKey = 'stamm' | 'inv' | 'vert' | 'post' | 'fibu' | 'lohn' | 'term';

export interface FinTaxQueryItem {
  id: string;
  area: ClientPortalAreaKey;
  ref: string;
  refLabel: { en: string; de: string; ar: string };
  from: string;
  at: string;
  text: { en: string; de: string; ar: string };
  answered?: boolean;
  answer?: string;
  files?: string[];
}

export interface StammItemDef {
  key: string;
  label: string;
  show: boolean;
  req: boolean;
}

export interface StammItemValue {
  value: string;
  source: 'you' | 'doc' | 'fintax';
  done: boolean;
}

export interface ContactPerson {
  id: string;
  name: string;
  role: string;
  phone: string;
  email: string;
  whatsapp: boolean;
  whatsappDate: string;
}

export interface ClientInvoiceItem {
  id: string;
  date: string;
  due: string;
  period: string;
  desc: string;
  amount: number;
  status: 'open' | 'overdue' | 'dunning' | 'paid' | 'other';
  stage?: string;
}

export interface ClientContractItem {
  id: string;
  title: string;
  partner: string;
  cycle: 'monthly' | 'quarterly' | 'yearly';
  cost: number;
  cancelBy: string;
  daysLeft: number;
  booking: string;
  ended: boolean;
}

export interface ClientLetterItem {
  id: string;
  sender: string;
  subject: string;
  ref: string;
  received: string;
  deadline: string;
  daysLeft: number;
  amount: number;
  dueDate: string;
  actionType: 'check' | 'reply';
  status: 'New' | 'In progress' | 'Done';
  reply: string;
  paidMarked: boolean;
}

export interface BankAccountItem {
  id: string;
  bank: string;
  last4: string;
  label?: string;
  statementOk: boolean;
  receipts: number;
}

export interface MissingReceiptItem {
  id: string;
  date: string;
  merchant: string;
  amount: number;
  note: string;
  status: 'open' | 'follow' | 'none' | 'uploaded';
  comment: string;
}

export interface EmployeeItem {
  id: string;
  name: string;
  role: string;
  salary: string;
  status: 'Active' | 'In review' | 'Data missing' | 'Draft' | 'Left';
  start: string;
}

export interface AppointmentItem {
  id: string;
  title: string;
  withWho: string;
  date: string;
  timeBerlin: string;
  timeDubai: string;
  type: string;
  bring: string;
  status: 'Confirmed' | 'Requested' | 'Reschedule requested' | 'Cancelled';
}

export interface PortalAreaTile {
  key: ClientPortalAreaKey;
  icon: LucideIcon;
  title: string;
  sub: string;
  count: number;
  urgent: boolean;
  hasQuery: boolean;
  dataAvailable: boolean;
}

export interface PortalCommonProps {
  lang: AssistantLanguage;
  notify: (msg: string) => void;
  onOpenRealUpload: (area?: UploadAreaId, docType?: string) => void;
}
