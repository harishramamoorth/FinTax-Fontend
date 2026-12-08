import type { ClientArea } from '../clientUi';
import type { SyncArea } from '../../shared/portalSync';

/**
 * The 11 canonical item types exchanged between the Client Portal and FinTax Staff/Admin back-office.
 */
export type PortalItemType =
  | 'stamm'
  | 'contract'
  | 'letter'
  | 'cash'
  | 'receipts'
  | 'sofort'
  | 'newEmp'
  | 'sick'
  | 'change'
  | 'exit'
  | 'ts';

export type PortalUploadCategoryId = 'stamm' | 'vert' | 'post' | 'fibu' | 'lohn';

export interface ItemTypeMeta {
  type: PortalItemType;
  area: PortalUploadCategoryId;
  clientArea: ClientArea;
  syncArea: SyncArea;
  en: string;
  de: string;
  ar: string;
}

export const PORTAL_ITEM_TYPES: Record<PortalItemType, ItemTypeMeta> = {
  stamm: {
    type: 'stamm',
    area: 'stamm',
    clientArea: 'formation',
    syncArea: 'stamm',
    en: 'Company details',
    de: 'Stammdaten',
    ar: 'بيانات الشركة',
  },
  contract: {
    type: 'contract',
    area: 'vert',
    clientArea: 'correspondence',
    syncArea: 'vert',
    en: 'Contract',
    de: 'Vertrag',
    ar: 'عقد',
  },
  letter: {
    type: 'letter',
    area: 'post',
    clientArea: 'correspondence',
    syncArea: 'post',
    en: 'Authority letter',
    de: 'Behördenpost',
    ar: 'خطاب رسمي',
  },
  cash: {
    type: 'cash',
    area: 'fibu',
    clientArea: 'accounting',
    syncArea: 'fibu',
    en: 'Cash book',
    de: 'Kassenbuch',
    ar: 'دفتر الصندوق',
  },
  receipts: {
    type: 'receipts',
    area: 'fibu',
    clientArea: 'accounting',
    syncArea: 'fibu',
    en: 'Bank & receipts',
    de: 'Bank & Belege',
    ar: 'البنك والإيصالات',
  },
  sofort: {
    type: 'sofort',
    area: 'lohn',
    clientArea: 'payroll',
    syncArea: 'lohn',
    en: 'Immediate notification',
    de: 'Sofortmeldung',
    ar: 'إبلاغ فوري',
  },
  newEmp: {
    type: 'newEmp',
    area: 'lohn',
    clientArea: 'payroll',
    syncArea: 'lohn',
    en: 'New employee',
    de: 'Neuer Mitarbeiter',
    ar: 'موظف جديد',
  },
  sick: {
    type: 'sick',
    area: 'lohn',
    clientArea: 'payroll',
    syncArea: 'lohn',
    en: 'Sick leave',
    de: 'Krankmeldung',
    ar: 'إجازة مرضية',
  },
  change: {
    type: 'change',
    area: 'lohn',
    clientArea: 'payroll',
    syncArea: 'lohn',
    en: 'Employee change',
    de: 'Änderung Mitarbeiter',
    ar: 'تعديل بيانات موظف',
  },
  exit: {
    type: 'exit',
    area: 'lohn',
    clientArea: 'payroll',
    syncArea: 'lohn',
    en: 'Employee leaving',
    de: 'Austritt Mitarbeiter',
    ar: 'نهاية خدمة موظف',
  },
  ts: {
    type: 'ts',
    area: 'lohn',
    clientArea: 'payroll',
    syncArea: 'lohn',
    en: 'Timesheets',
    de: 'Stundenzettel',
    ar: 'سجلات الدوام',
  },
};

export const UPLOAD_CATEGORY_IDS: PortalUploadCategoryId[] = ['stamm', 'vert', 'post', 'fibu', 'lohn'];

export function itemTypeForArea(area: SyncArea, hint?: string): PortalItemType {
  const h = (hint || '').toLowerCase();
  switch (area) {
    case 'stamm':
      return 'stamm';
    case 'vert':
      return 'contract';
    case 'post':
      return 'letter';
    case 'fibu':
      return h.includes('cash') || h.includes('kasse') ? 'cash' : 'receipts';
    case 'lohn':
      if (h.includes('sofort') || h.includes('immediate')) return 'sofort';
      if (h.includes('new') || h.includes('neu')) return 'newEmp';
      if (h.includes('sick') || h.includes('krank')) return 'sick';
      if (h.includes('exit') || h.includes('austritt') || h.includes('leav')) return 'exit';
      if (h.includes('change') || h.includes('änder')) return 'change';
      return 'ts';
    default:
      return 'receipts';
  }
}

export function areaForItemType(type: PortalItemType): SyncArea {
  return PORTAL_ITEM_TYPES[type].syncArea;
}
