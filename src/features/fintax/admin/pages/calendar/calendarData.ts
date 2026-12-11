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
  clientFolder?: string;
  clientName?: string;
  clientNumber?: string;
  prospect?: boolean;
  proposedStartUtc?: string;
}

export const CALENDAR_VIEWER_KEY = 'fintax-calendar-viewer';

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

export function countTodaysAppointments(appointments: CalendarAppointment[], person: string, now = new Date()): number {
  const today = getDateKey(now, timeZoneForPerson(person));
  return appointments.filter((appointment) =>
    appointment.status !== 'cancelled'
    && (appointment.people.includes(person) || appointment.people.includes('FinTax appointment team'))
    && getDateKey(new Date(appointment.startUtc), timeZoneForPerson(person)) === today,
  ).length;
}
