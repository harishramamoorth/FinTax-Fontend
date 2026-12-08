export type CalendarView = 'week' | 'month' | 'list';
export type CalendarMeetingType = 'office' | 'video' | 'phone' | 'internal' | 'private';
export type CalendarAppointmentStatus =
  | 'confirmed'
  | 'requested'
  | 'reschedule_requested'
  | 'cancellation_requested'
  | 'proposal_pending'
  | 'cancelled';

export interface CalendarAppointment {
  id: string;
  title: string;
  startUtc: string;
  endUtc: string;
  type: CalendarMeetingType;
  people: string[];
  location: string;
  note: string;
  status: CalendarAppointmentStatus;
  source: 'team' | 'client';
  clientId?: string;
  clientName?: string;
  clientNumber?: string;
  prospect?: boolean;
  proposedStartUtc?: string;
}

export const CALENDAR_STORAGE_KEY = 'fintax-team-calendar';
export const CALENDAR_VIEWER_KEY = 'fintax-calendar-viewer';
export const CALENDAR_UPDATED_EVENT = 'fintax-calendar-updated';

export function getDateKey(date: Date, timeZone = 'Europe/Berlin'): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone,
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function getZonedDateParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).formatToParts(date);
  const value = (type: string) => Number(parts.find((item) => item.type === type)?.value ?? 0);
  return {
    year: value('year'),
    month: value('month'),
    day: value('day'),
    hour: value('hour'),
    minute: value('minute'),
  };
}

export function zonedDateTimeToUtc(dateKey: string, time: string, timeZone: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let timestamp = target;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const actual = getZonedDateParts(new Date(timestamp), timeZone);
    const represented = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute);
    timestamp += target - represented;
  }

  return new Date(timestamp).toISOString();
}

export function addDateDays(dateKey: string, amount: number): string {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export function getMonday(dateKey: string): string {
  const date = new Date(`${dateKey}T12:00:00Z`);
  const weekday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - weekday);
  return date.toISOString().slice(0, 10);
}

export function timeZoneForPerson(person: string): string {
  return /dubai|uae/i.test(person) ? 'Asia/Dubai' : 'Europe/Berlin';
}

export function createSeedAppointments(owner: string, now = new Date()): CalendarAppointment[] {
  const zone = timeZoneForPerson(owner);
  const today = getDateKey(now, zone);
  const makeEvent = (
    id: string,
    title: string,
    dayOffset: number,
    start: string,
    end: string,
    type: CalendarMeetingType,
    people: string[],
    details: Partial<CalendarAppointment> = {},
  ): CalendarAppointment => ({
    id,
    title,
    startUtc: zonedDateTimeToUtc(addDateDays(today, dayOffset), start, zone),
    endUtc: zonedDateTimeToUtc(addDateDays(today, dayOffset), end, zone),
    type,
    people,
    location: type === 'video' ? 'Google Meet' : type === 'phone' ? 'Phone call' : 'FinTax office · Hanau',
    note: '',
    status: 'confirmed',
    source: 'team',
    ...details,
  });

  return [
    makeEvent('seed-team-meeting', 'Team meeting', 0, '09:00', '09:30', 'internal', [owner, 'Mustafa']),
    makeEvent('seed-annual-review', 'Annual review · Muster GmbH', 0, '10:00', '11:00', 'office', [owner], {
      clientId: 'client',
      clientName: 'Muster GmbH',
      clientNumber: '07-002',
      location: 'FinTax office · Hanau',
      note: 'Review year-end documents and open questions.',
    }),
    makeEvent('seed-private', 'Private appointment', 1, '12:00', '13:00', 'private', [owner], {
      location: '',
      note: 'Visible only to assigned people.',
    }),
    makeEvent('seed-callback', 'Call back · adviser switch', 2, '15:00', '15:30', 'phone', [owner, 'Mustafa'], {
      clientId: 'client',
      clientName: 'Muster GmbH',
      clientNumber: '07-002',
    }),
    makeEvent('seed-formation', 'GmbH formation · first meeting', 3, '14:00', '15:00', 'video', ['Team Dubai'], {
      clientName: 'Prospect',
      prospect: true,
      location: 'Google Meet',
    }),
    makeEvent('seed-client-request', 'Payroll questions on new employee', 9, '11:00', '11:30', 'video', ['Mustafa'], {
      clientId: 'client',
      clientName: 'Muster GmbH',
      clientNumber: '07-002',
      source: 'client',
      status: 'requested',
      location: 'Google Meet',
      note: 'Client asked for help with a new employee.',
    }),
  ];
}

function isCalendarAppointment(value: unknown): value is CalendarAppointment {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === 'string'
    && typeof item.title === 'string'
    && typeof item.startUtc === 'string'
    && !Number.isNaN(Date.parse(item.startUtc))
    && typeof item.endUtc === 'string'
    && !Number.isNaN(Date.parse(item.endUtc))
    && Array.isArray(item.people)
    && item.people.every((person) => typeof person === 'string')
    && ['office', 'video', 'phone', 'internal', 'private'].includes(String(item.type))
    && ['confirmed', 'requested', 'reschedule_requested', 'cancellation_requested', 'proposal_pending', 'cancelled'].includes(String(item.status))
    && (item.source === 'team' || item.source === 'client');
}

export function loadCalendarAppointments(owner: string): { appointments: CalendarAppointment[]; error: string | null } {
  if (typeof window === 'undefined') return { appointments: createSeedAppointments(owner), error: null };
  try {
    const saved = window.localStorage.getItem(CALENDAR_STORAGE_KEY);
    if (!saved) return { appointments: createSeedAppointments(owner), error: null };
    const parsed: unknown = JSON.parse(saved);
    if (!Array.isArray(parsed) || !parsed.every(isCalendarAppointment)) {
      return { appointments: [], error: 'Saved calendar data is invalid. Clear the damaged demo calendar data before continuing.' };
    }
    return { appointments: parsed, error: null };
  } catch {
    return { appointments: [], error: 'Calendar data could not be read from this browser.' };
  }
}

export function saveCalendarAppointments(appointments: CalendarAppointment[]): string | null {
  if (typeof window === 'undefined') return 'Calendar changes are only available in a browser.';
  try {
    window.localStorage.setItem(CALENDAR_STORAGE_KEY, JSON.stringify(appointments));
    window.dispatchEvent(new CustomEvent(CALENDAR_UPDATED_EVENT));
    return null;
  } catch {
    return 'Calendar changes could not be saved in this browser.';
  }
}

export function countTodaysAppointments(appointments: CalendarAppointment[], person: string, now = new Date()): number {
  const today = getDateKey(now, timeZoneForPerson(person));
  return appointments.filter((appointment) =>
    appointment.status !== 'cancelled'
    && appointment.people.includes(person)
    && getDateKey(new Date(appointment.startUtc), timeZoneForPerson(person)) === today,
  ).length;
}
