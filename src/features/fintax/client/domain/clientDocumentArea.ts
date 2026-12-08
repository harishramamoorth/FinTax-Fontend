import type { DemoDocument } from '../../shared/demoWorkflow';
import type { ClientPortalAreaKey } from '../components/portal/types';

export function mapDocToPortalArea(document: DemoDocument): ClientPortalAreaKey {
  if (document.category === 'contract') return 'vert';
  if (
    document.area === 'formation' ||
    ['company_formation', 'commercial_register', 'identity_document'].includes(document.category)
  ) {
    return 'stamm';
  }
  if (
    document.area === 'payroll' ||
    ['payroll', 'timesheet', 'sick_note', 'employee_record'].includes(document.category)
  ) {
    return 'lohn';
  }
  if (
    document.area === 'correspondence' ||
    ['correspondence', 'other_correspondence'].includes(document.category)
  ) {
    return 'post';
  }
  return 'fibu';
}

export function resolveClientUploadPeriod(
  period?: { year: number; month: number },
): { year: number; month: number } {
  if (period) return period;
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}
