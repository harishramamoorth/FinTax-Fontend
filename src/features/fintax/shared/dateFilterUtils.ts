/**
 * Utilities for Year, Month, ISO Calendar Week (CW / KW), and Recently Uploaded filtering.
 */

export interface ISOWeekInfo {
  weekNum: number;
  year: number;
  weekKey: string;      // e.g. "2026-W48"
  weekLabel: string;    // e.g. "CW 48"
  dateRangeLabel: string; // e.g. "Nov 23 – Nov 29"
  fullLabel: string;    // e.g. "CW 48 (Nov 23 – Nov 29)"
  isRecent24h: boolean;
  isRecent7d: boolean;
  isRecent30d: boolean;
}

export function parseDateSafe(input?: string | Date | null): Date | null {
  if (!input) return null;
  if (input instanceof Date) return isNaN(input.getTime()) ? null : input;
  const str = String(input).trim();
  if (!str) return null;

  // Check YYYY-MM-DD
  const ymd = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  if (ymd) {
    const d = new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
    if (!isNaN(d.getTime())) return d;
  }

  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function getISOWeekInfo(input?: string | Date | null): ISOWeekInfo | null {
  const d = parseDateSafe(input);
  if (!d) return null;

  // ISO week calculation: Thursday in current week determines the year
  const target = new Date(d.valueOf());
  const dayNr = (d.getDay() + 6) % 7; // Monday = 0, Sunday = 6
  target.setDate(target.getDate() - dayNr + 3);
  const firstThursday = target.valueOf();
  target.setMonth(0, 1);
  if (target.getDay() !== 4) {
    target.setMonth(0, 1 + ((4 - target.getDay()) + 7) % 7);
  }
  const weekNum = 1 + Math.ceil((firstThursday - target.valueOf()) / 604800000);
  const year = new Date(firstThursday).getFullYear();
  const weekKey = `${year}-W${String(weekNum).padStart(2, '0')}`;
  const weekLabel = `CW ${String(weekNum).padStart(2, '0')}`;

  // Monday & Sunday of this calendar week
  const mon = new Date(d);
  mon.setDate(d.getDate() - dayNr);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);

  const startLabel = mon.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const endLabel = sun.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const dateRangeLabel = `${startLabel} – ${endLabel}`;
  const fullLabel = `${weekLabel} (${dateRangeLabel})`;

  // Calculate recency relative to current time
  const now = Date.now();
  const diffHours = (now - d.getTime()) / (1000 * 60 * 60);
  const isRecent24h = diffHours >= -1 && diffHours <= 24; // allow slight clock drift
  const isRecent7d = diffHours >= -1 && diffHours <= 24 * 7;
  const isRecent30d = diffHours >= -1 && diffHours <= 24 * 30;

  return {
    weekNum,
    year,
    weekKey,
    weekLabel,
    dateRangeLabel,
    fullLabel,
    isRecent24h,
    isRecent7d,
    isRecent30d,
  };
}

export type RecentPreset = 'all' | '24h' | '7d' | '30d';

export function isDateInRecentPreset(input: string | Date | null | undefined, preset: RecentPreset): boolean {
  if (preset === 'all') return true;
  const d = parseDateSafe(input);
  if (!d) return false;

  const now = Date.now();
  const diffHours = (now - d.getTime()) / (1000 * 60 * 60);
  if (preset === '24h') return diffHours >= -1 && diffHours <= 24;
  if (preset === '7d') return diffHours >= -1 && diffHours <= 24 * 7;
  if (preset === '30d') return diffHours >= -1 && diffHours <= 24 * 30;
  return true;
}

export interface GeneratedWeek {
  weekNum: number;
  year: number;
  weekKey: string;
  weekLabel: string;
  dateRangeLabel: string;
  startDate: Date;
  endDate: Date;
}

/**
 * Generates all ISO calendar weeks for a given year.
 */
export function generateWeeksForYear(year: number): GeneratedWeek[] {
  const weeks: GeneratedWeek[] = [];
  // Find first Monday of the ISO year (approx Jan 4)
  const d = new Date(year, 0, 4);
  const dayNr = (d.getDay() + 6) % 7;
  const monday = new Date(d);
  monday.setDate(d.getDate() - dayNr);

  for (let w = 1; w <= 53; w++) {
    const weekMon = new Date(monday);
    weekMon.setDate(monday.getDate() + (w - 1) * 7);
    const weekSun = new Date(weekMon);
    weekSun.setDate(weekMon.getDate() + 6);

    // If Thursday of this week is in the next year, stop at 52 or 53
    const thurs = new Date(weekMon);
    thurs.setDate(weekMon.getDate() + 3);
    if (thurs.getFullYear() > year) break;

    const startLabel = weekMon.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const endLabel = weekSun.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

    weeks.push({
      weekNum: w,
      year,
      weekKey: `${year}-W${String(w).padStart(2, '0')}`,
      weekLabel: `CW ${String(w).padStart(2, '0')}`,
      dateRangeLabel: `${startLabel} – ${endLabel}`,
      startDate: weekMon,
      endDate: weekSun,
    });
  }

  return weeks;
}
