import { fetchWithBackendFallback, getClientAuthToken } from './driveFiles';
import type { CalendarAppointment, CalendarAppointmentStatus, CalendarMeetingType } from '@/features/fintax/admin/pages/calendar/calendarData';

export interface CalendarAppointmentInput {
  title: string;
  startUtc: string;
  endUtc: string;
  type: CalendarMeetingType;
  people: string[];
  location: string;
  note: string;
  clientFolder?: string;
  clientLabel?: string;
  prospect: boolean;
}

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const token = getClientAuthToken();
  return {
    ...extra,
    'x-user-role': 'admin',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function readError(response: Response, fallback: string): Promise<Error> {
  const body = await response.json().catch(() => ({ detail: fallback }));
  return new Error(body.detail || fallback);
}

export async function fetchAdminCalendarAppointments(): Promise<CalendarAppointment[]> {
  const response = await fetchWithBackendFallback('/api/calendar/appointments', {
    headers: headers(),
    cache: 'no-store',
  });
  if (!response.ok) throw await readError(response, 'Could not load the FinTax calendar.');
  const body = await response.json() as CalendarAppointment[];
  if (!Array.isArray(body)) throw new Error('Calendar response was invalid.');
  return body;
}

export async function fetchCalendarStaff(): Promise<string[]> {
  const response = await fetchWithBackendFallback('/api/calendar/staff', {
    headers: headers(),
    cache: 'no-store',
  });
  if (!response.ok) throw await readError(response, 'Could not load staff members.');
  const body = await response.json() as Array<{ id: string; name: string }>;
  if (!Array.isArray(body)) throw new Error('Calendar staff response was invalid.');
  return body.map((staff) => staff.name).filter(Boolean);
}

function appointmentBody(input: CalendarAppointmentInput) {
  return {
    title: input.title,
    start_utc: input.startUtc,
    end_utc: input.endUtc,
    meeting_type: input.type,
    people: input.people,
    location: input.location,
    note: input.note,
    client_folder: input.clientFolder || null,
    client_label: input.clientLabel || null,
    prospect: input.prospect,
  };
}

export async function createStaffCalendarAppointment(input: CalendarAppointmentInput): Promise<CalendarAppointment> {
  const response = await fetchWithBackendFallback('/api/calendar/appointments', {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(appointmentBody(input)),
  });
  if (!response.ok) throw await readError(response, 'Could not add the appointment.');
  return response.json() as Promise<CalendarAppointment>;
}

export async function updateStaffCalendarAppointment(
  id: string,
  input: CalendarAppointmentInput,
): Promise<CalendarAppointment> {
  const response = await fetchWithBackendFallback(`/api/calendar/appointments/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(appointmentBody(input)),
  });
  if (!response.ok) throw await readError(response, 'Could not save appointment changes.');
  return response.json() as Promise<CalendarAppointment>;
}

export async function updateStaffCalendarStatus(
  id: string,
  action: 'confirm' | 'cancel' | 'propose',
  proposedStartUtc?: string,
): Promise<CalendarAppointment> {
  const response = await fetchWithBackendFallback(`/api/calendar/appointments/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ action, proposed_start_utc: proposedStartUtc }),
  });
  if (!response.ok) throw await readError(response, 'Could not update appointment status.');
  return response.json() as Promise<CalendarAppointment>;
}

export async function deleteStaffCalendarAppointment(id: string): Promise<void> {
  const response = await fetchWithBackendFallback(`/api/calendar/appointments/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: headers(),
  });
  if (!response.ok) throw await readError(response, 'Could not delete the appointment.');
}

export async function fetchClientCalendarAppointments(): Promise<CalendarAppointment[]> {
  const response = await fetchWithBackendFallback('/api/calendar/client/appointments', {
    headers: headers(),
    cache: 'no-store',
  });
  if (!response.ok) throw await readError(response, 'Could not load your appointments.');
  const body = await response.json() as CalendarAppointment[];
  if (!Array.isArray(body)) throw new Error('Appointments response was invalid.');
  return body;
}

export async function fetchClientCalendarAvailability(): Promise<string[]> {
  const response = await fetchWithBackendFallback('/api/calendar/client/availability?days=21', {
    headers: headers(),
    cache: 'no-store',
  });
  if (!response.ok) throw await readError(response, 'Could not load available appointment times.');
  const body = await response.json() as { slots?: string[] };
  if (!Array.isArray(body.slots)) throw new Error('Availability response was invalid.');
  return body.slots;
}

export async function createClientCalendarAppointment(input: {
  title: string;
  startUtc: string;
  endUtc: string;
  type: Extract<CalendarMeetingType, 'office' | 'video' | 'phone'>;
  note: string;
}): Promise<CalendarAppointment> {
  const response = await fetchWithBackendFallback('/api/calendar/client/appointments', {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      title: input.title,
      start_utc: input.startUtc,
      end_utc: input.endUtc,
      meeting_type: input.type,
      note: input.note,
    }),
  });
  if (!response.ok) throw await readError(response, 'Could not send your appointment request.');
  return response.json() as Promise<CalendarAppointment>;
}

export async function updateClientCalendarAppointment(
  id: string,
  action: 'cancel' | 'reschedule' | 'accept_proposal',
  startUtc?: string,
): Promise<CalendarAppointment> {
  const response = await fetchWithBackendFallback(
    `/api/calendar/client/appointments/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ action, start_utc: startUtc }),
    },
  );
  if (!response.ok) throw await readError(response, 'Could not update this appointment.');
  return response.json() as Promise<CalendarAppointment>;
}

export function isCalendarAppointmentStatus(value: string): value is CalendarAppointmentStatus {
  return ['confirmed', 'requested', 'reschedule_requested', 'cancellation_requested', 'proposal_pending', 'cancelled'].includes(value);
}
