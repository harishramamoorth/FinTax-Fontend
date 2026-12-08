import { Building2, Landmark, Mail, Users } from 'lucide-react';

export type ClientArea = 'formation' | 'payroll' | 'accounting' | 'correspondence';

export const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

export const AREAS: ReadonlyArray<{
  key: ClientArea;
  icon: typeof Building2;
  hasUploadPeriod: boolean;
}> = [
  { key: 'formation', icon: Building2, hasUploadPeriod: false },
  { key: 'payroll', icon: Users, hasUploadPeriod: true },
  { key: 'accounting', icon: Landmark, hasUploadPeriod: true },
  { key: 'correspondence', icon: Mail, hasUploadPeriod: false },
];

export const areaOf = (category: string): ClientArea => {
  if (category === 'identity_document' || category === 'company_formation' || category === 'stamm') return 'formation';
  if (
    category === 'payroll' ||
    category === 'timesheet' ||
    category === 'sick_note' ||
    category === 'employee_record' ||
    category === 'lohn' ||
    category === 'sofort' ||
    category === 'newEmp' ||
    category === 'sick' ||
    category === 'change' ||
    category === 'exit' ||
    category === 'ts'
  ) {
    return 'payroll';
  }
  if (category === 'authority_letter' || category === 'correspondence' || category === 'contract' || category === 'letter' || category === 'vert' || category === 'post') {
    return 'correspondence';
  }
  return 'accounting';
};

/**
 * Centralized Ink & Emerald design system tokens + reusable class primitives
 * matching the FinTax Client Portal Desktop (1280) + Mobile (390) specification.
 */
export const clientThemeTokens = {
  light: {
    page: '#F5F7F6',
    card: '#FFFFFF',
    border: '#E3E9E6',
    ink: '#10231C',
    muted: '#5A6B65',
    primary: '#0E7A5A',
    deep: '#0A3D2E',
    tint: '#E4F4EE',
    success: '#1E7A4F',
    successBg: '#E3F2EA',
    danger: '#B8372B',
    dangerBg: '#F8E4E1',
    info: '#2B5FA8',
    infoBg: '#E2EBF7',
    warning: '#8A5700',
    warningBg: '#FBF0DA',
  },
  dark: {
    page: '#0B1310',
    card: '#121E19',
    border: '#1F3029',
    ink: '#E9F0EC',
    muted: '#9BB0A7',
    primary: '#28A97F',
    deep: '#0E4D39',
    tint: '#143328',
    success: '#4CC28A',
    successBg: '#173A2A',
    danger: '#F07A6C',
    dangerBg: '#40201C',
    info: '#7FA9E8',
    infoBg: '#1C2D45',
    warning: '#E9B04F',
    warningBg: '#3C2E14',
  },
  radius: { card: '16px', panel: '14px', control: '12px', pill: '9999px' },
  spacing: { compact: '8px', row: '12px', panel: '16px', section: '24px' },
} as const;

export const ui = {
  page: 'bg-[var(--portal-page,#F5F7F6)] text-[var(--portal-ink,#10231C)]',
  card: 'rounded-[16px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)]',
  tile: 'rounded-[14px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)]',
  hero: 'rounded-[20px] bg-[var(--portal-deep,#0A3D2E)] text-white relative overflow-hidden',
  heading: 'font-semibold tracking-tight text-[var(--portal-ink,#10231C)]',
  muted: 'text-[var(--portal-muted,#5A6B65)]',
  btn: 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-4 py-2 text-[14px] font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--portal-primary,#0E7A5A)] disabled:cursor-not-allowed disabled:opacity-45 active:scale-[0.98]',
  btnPrimary: 'bg-[var(--portal-primary,#0E7A5A)] text-white hover:opacity-95 hover:-translate-y-0.5 shadow-sm hover:shadow-[0_8px_18px_rgba(14,122,90,0.28)]',
  btnHeroWhite: 'bg-white text-[#0A3D2E] hover:bg-[#F5F7F6] font-semibold',
  btnHeroGhost: 'bg-white/15 text-white hover:bg-white/25 font-semibold',
  btnSecondary: 'border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)] text-[var(--portal-ink,#10231C)] hover:bg-[var(--portal-tint,#E4F4EE)]',
  btnSoft: 'bg-[var(--portal-tint,#E4F4EE)] text-[var(--portal-primary,#0E7A5A)] hover:opacity-90',
  btnQuiet: 'border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)] text-[var(--portal-ink,#10231C)] hover:bg-[var(--portal-page,#F5F7F6)]',
  btnDanger: 'bg-[#B42318] text-white hover:bg-[#911B12]',
  pill: 'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold',
  input: 'min-h-[44px] w-full rounded-[10px] border border-[var(--portal-line,#E3E9E6)] bg-[var(--portal-card,#FFFFFF)] px-3 text-[14px] text-[var(--portal-ink,#10231C)] outline-none transition-colors focus:border-[var(--portal-primary,#0E7A5A)] focus:ring-2 focus:ring-[var(--portal-primary,#0E7A5A)]/15',
  row: 'flex items-center justify-between gap-3 rounded-[14px] px-3 py-2.5 transition-colors hover:bg-[var(--portal-page,#F5F7F6)]',
  focus: 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--portal-primary,#0E7A5A)]',
  space: 'space-y-5',
} as const;
