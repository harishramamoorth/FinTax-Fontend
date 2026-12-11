'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  Check,
  Clock3,
  Globe2,
  List,
  LockKeyhole,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  addDateDays,
  CALENDAR_VIEWER_KEY,
  getDateKey,
  getMonday,
  getZonedDateParts,
  timeZoneForPerson,
  zonedDateTimeToUtc,
  type CalendarAppointment,
  type CalendarAppointmentStatus,
  type CalendarMeetingType,
  type CalendarView,
} from './calendarData';
import {
  createStaffCalendarAppointment,
  deleteStaffCalendarAppointment,
  fetchAdminCalendarAppointments,
  fetchCalendarStaff,
  updateStaffCalendarAppointment,
  updateStaffCalendarStatus,
} from '@/services/calendar';
import { getBackendClientAccounts, type BackendClientAccount } from '@/services/driveFiles';
import { subscribeLiveEvents } from '@/services/liveEvents';

interface AdminCalendarPageProps {
  userName: string;
  onOpenClients: () => void;
}

interface AppointmentForm {
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  type: CalendarMeetingType;
  people: string[];
  location: string;
  note: string;
  clientId: string;
  prospect: boolean;
}

const HOURS = Array.from({ length: 14 }, (_, index) => index + 7);
const EMPTY_FORM = (date: string, person: string): AppointmentForm => ({
  title: '',
  date,
  startTime: '09:00',
  endTime: '09:30',
  type: 'office',
  people: [person],
  location: 'FinTax office · Hanau',
  note: '',
  clientId: '',
  prospect: false,
});

const typeLabels: Record<CalendarMeetingType, string> = {
  office: 'Office',
  video: 'Video',
  phone: 'Phone',
  internal: 'Internal',
  private: 'Private',
};

const statusLabels: Record<CalendarAppointmentStatus, string> = {
  confirmed: 'Confirmed',
  requested: 'Client request',
  reschedule_requested: 'Reschedule request',
  cancellation_requested: 'Cancellation request',
  proposal_pending: 'Waiting for client',
  cancelled: 'Cancelled',
};

function formatDate(dateKey: string, options: Intl.DateTimeFormatOptions = {}, locale = 'en-GB') {
  return new Date(`${dateKey}T12:00:00Z`).toLocaleDateString(locale, {
    day: '2-digit',
    month: 'short',
    ...options,
    timeZone: 'UTC',
  });
}

function formatTime(iso: string, timeZone: string) {
  return new Date(iso).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  });
}

function eventDateKey(event: CalendarAppointment, timeZone: string) {
  return getDateKey(new Date(event.startUtc), timeZone);
}

function isPrivateHidden(event: CalendarAppointment, viewer: string) {
  return event.type === 'private' && !event.people.includes(viewer);
}

function eventColor(event: CalendarAppointment) {
  if (event.status === 'requested' || event.status === 'reschedule_requested' || event.status === 'proposal_pending') {
    return 'border-amber-400 bg-amber-50 text-amber-950';
  }
  if (event.status === 'cancellation_requested') return 'border-rose-400 bg-rose-50 text-rose-950';
  if (event.type === 'private') return 'border-slate-400 bg-slate-100 text-slate-800';
  if (event.people.some((person) => /dubai|uae/i.test(person))) return 'border-blue-600 bg-blue-600 text-white';
  if (event.people.some((person) => /mustafa/i.test(person))) return 'border-emerald-600 bg-emerald-600 text-white';
  return 'border-violet-600 bg-violet-600 text-white';
}

function eventIcon(type: CalendarMeetingType) {
  if (type === 'office') return Building2;
  if (type === 'video') return Video;
  if (type === 'phone') return Phone;
  if (type === 'private') return LockKeyhole;
  return Users;
}

function getClientForEvent(event: CalendarAppointment, clients: BackendClientAccount[]) {
  return clients.find((client) => client.id === event.clientId);
}

export default function AdminCalendarPage({ userName, onOpenClients }: AdminCalendarPageProps) {
  const [appointments, setAppointments] = useState<CalendarAppointment[]>([]);
  const [clientAccounts, setClientAccounts] = useState<BackendClientAccount[]>([]);
  const [staffNames, setStaffNames] = useState<string[]>([]);
  const [signedInAs, setSignedInAs] = useState(userName);
  const [view, setView] = useState<CalendarView>('week');
  const [selectedDate, setSelectedDate] = useState(() => getDateKey(new Date(), timeZoneForPerson(userName)));
  const [calendarMode, setCalendarMode] = useState<'team' | 'personal'>('team');
  const [selectedPeople, setSelectedPeople] = useState<string[]>([]);
  const [selectedAppointment, setSelectedAppointment] = useState<CalendarAppointment | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<AppointmentForm>(() => EMPTY_FORM(getDateKey(new Date()), userName));
  const [clientQuery, setClientQuery] = useState('');
  const [proposalId, setProposalId] = useState<string | null>(null);
  const [proposalDate, setProposalDate] = useState(selectedDate);
  const [proposalTime, setProposalTime] = useState('10:00');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [calendarError, setCalendarError] = useState('');
  const [notice, setNotice] = useState('');

  const timeZone = timeZoneForPerson(signedInAs);
  const people = useMemo(() => {
    const assigned = appointments.flatMap((appointment) => appointment.people);
    const activeViewer = staffNames.includes(userName) ? userName : staffNames[0] || userName;
    return [...new Set([activeViewer, ...staffNames, ...assigned].filter(Boolean))];
  }, [appointments, staffNames, userName]);

  useEffect(() => {
    try {
      const savedViewer = window.localStorage.getItem(CALENDAR_VIEWER_KEY);
      if (savedViewer) setSignedInAs(savedViewer);
    } catch {
      setCalendarError('Calendar view preferences could not be read in this browser.');
    }
  }, []);

  const reload = useCallback(async () => {
    try {
      const [nextAppointments, nextStaff] = await Promise.all([
        fetchAdminCalendarAppointments(),
        fetchCalendarStaff(),
      ]);
      setAppointments(nextAppointments);
      setStaffNames(nextStaff);
      if (nextStaff.length) {
        setSignedInAs((current) => nextStaff.includes(current) ? current : nextStaff[0]);
      }
      setCalendarError('');
    } catch (error) {
      setCalendarError(error instanceof Error ? error.message : 'Could not load FinTax calendar data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    const unsubscribe = subscribeLiveEvents((event) => {
      if (event.type === 'calendar_updated') void reload();
    });
    const interval = window.setInterval(() => void reload(), 30_000);
    return () => {
      unsubscribe();
      window.clearInterval(interval);
    };
  }, [reload]);

  useEffect(() => {
    let active = true;
    getBackendClientAccounts()
      .then((clients) => {
        if (active) setClientAccounts(clients.filter((client) => client.is_active));
      })
      .catch((error: unknown) => {
        if (active) {
          setCalendarError(error instanceof Error ? error.message : 'Could not load real client accounts.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleAppointments = useMemo(() => appointments
    .filter((appointment) => appointment.status !== 'cancelled')
    .filter((appointment) => calendarMode === 'team' || appointment.people.includes(signedInAs))
    .filter((appointment) => selectedPeople.length === 0 || appointment.people.some((person) => selectedPeople.includes(person)))
    .sort((left, right) => left.startUtc.localeCompare(right.startUtc)), [appointments, calendarMode, selectedPeople, signedInAs]);
  const requests = appointments.filter((appointment) =>
    ['requested', 'reschedule_requested', 'cancellation_requested', 'proposal_pending'].includes(appointment.status),
  );
  const filteredClients = clientAccounts.filter((client) =>
    `${client.company_name} ${client.username} ${client.client_number ?? ''}`.toLowerCase().includes(clientQuery.trim().toLowerCase()),
  ).slice(0, 6);
  const selectedClient = clientAccounts.find((client) => client.id === form.clientId);
  const monthStart = `${selectedDate.slice(0, 7)}-01`;
  const weekStart = getMonday(selectedDate);
  const weekDays = Array.from({ length: 7 }, (_, index) => addDateDays(weekStart, index));
  const monthGridStart = getMonday(monthStart);
  const monthDays = Array.from({ length: 42 }, (_, index) => addDateDays(monthGridStart, index));

  const changeViewer = (person: string) => {
    setSignedInAs(person);
    try {
      window.localStorage.setItem(CALENDAR_VIEWER_KEY, person);
    } catch {
      setCalendarError('The calendar view preference could not be saved in this browser.');
    }
  };

  const shiftDate = (direction: number) => {
    if (view === 'week') setSelectedDate((current) => addDateDays(current, direction * 7));
    else if (view === 'month') {
      const date = new Date(`${selectedDate}T12:00:00Z`);
      date.setUTCMonth(date.getUTCMonth() + direction);
      setSelectedDate(`${date.toISOString().slice(0, 7)}-01`);
    } else setSelectedDate((current) => addDateDays(current, direction));
  };

  const openNewAppointment = (date = selectedDate) => {
    setEditingId(null);
    setForm(EMPTY_FORM(date, signedInAs));
    setClientQuery('');
    setFormOpen(true);
  };

  const openEditAppointment = (appointment: CalendarAppointment) => {
    const startParts = getZonedDateParts(new Date(appointment.startUtc), timeZone);
    const endParts = getZonedDateParts(new Date(appointment.endUtc), timeZone);
    setEditingId(appointment.id);
    setForm({
      title: appointment.title,
      date: `${startParts.year}-${String(startParts.month).padStart(2, '0')}-${String(startParts.day).padStart(2, '0')}`,
      startTime: `${String(startParts.hour).padStart(2, '0')}:${String(startParts.minute).padStart(2, '0')}`,
      endTime: `${String(endParts.hour).padStart(2, '0')}:${String(endParts.minute).padStart(2, '0')}`,
      type: appointment.type,
      people: appointment.people,
      location: appointment.location,
      note: appointment.note,
      clientId: appointment.clientId ?? '',
      prospect: Boolean(appointment.prospect),
    });
    const client = clientAccounts.find((item) => item.id === appointment.clientId);
    setClientQuery(client ? client.company_name : appointment.clientName ?? '');
    setSelectedAppointment(null);
    setFormOpen(true);
  };

  const saveAppointment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form.title.trim() || !form.date || !form.startTime || !form.endTime || !form.people.length) return;
    const startUtc = zonedDateTimeToUtc(form.date, form.startTime, timeZone);
    const endUtc = zonedDateTimeToUtc(form.date, form.endTime, timeZone);
    if (Date.parse(endUtc) <= Date.parse(startUtc)) {
      setNotice('The end time must be after the start time.');
      return;
    }
    try {
      setSaving(true);
      setCalendarError('');
      const input = {
        title: form.title.trim(),
        startUtc,
        endUtc,
        type: form.type,
        people: form.type === 'private' ? [signedInAs] : form.people,
        location: form.type === 'private' ? '' : form.location.trim(),
        note: form.note.trim(),
        clientFolder: selectedClient?.client_folder,
        clientLabel: form.prospect ? clientQuery.trim() || 'Prospect' : undefined,
        prospect: form.prospect,
      };
      const appointment = editingId
        ? await updateStaffCalendarAppointment(editingId, input)
        : await createStaffCalendarAppointment(input);
      setAppointments((previous) => editingId
        ? previous.map((item) => item.id === editingId ? appointment : item)
        : [...previous, appointment]);
      setFormOpen(false);
      setNotice(editingId ? 'Appointment updated in the shared FinTax calendar.' : 'Appointment added to the shared FinTax calendar.');
    } catch (error) {
      setCalendarError(error instanceof Error ? error.message : 'Could not save this appointment.');
    } finally {
      setSaving(false);
    }
  };

  const removeAppointment = async (appointment: CalendarAppointment) => {
    if (!window.confirm(`Delete “${isPrivateHidden(appointment, signedInAs) ? 'Busy' : appointment.title}” from the shared FinTax calendar?`)) return;
    try {
      setCalendarError('');
      await deleteStaffCalendarAppointment(appointment.id);
      setAppointments((previous) => previous.filter((item) => item.id !== appointment.id));
      setSelectedAppointment(null);
      setNotice('Appointment removed from the shared FinTax calendar.');
    } catch (error) {
      setCalendarError(error instanceof Error ? error.message : 'Could not delete the appointment.');
    }
  };

  const confirmRequest = async (appointment: CalendarAppointment) => {
    try {
      setCalendarError('');
      const updated = await updateStaffCalendarStatus(appointment.id, 'confirm');
      setAppointments((previous) => previous.map((item) => item.id === appointment.id ? updated : item));
      setNotice(appointment.status === 'cancellation_requested'
        ? 'Client cancellation was recorded in the shared calendar.'
        : 'Client appointment was confirmed in the shared calendar.');
    } catch (error) {
      setCalendarError(error instanceof Error ? error.message : 'Could not confirm this client request.');
    }
  };

  const openProposal = (appointment: CalendarAppointment) => {
    const parts = getZonedDateParts(new Date(appointment.startUtc), timeZone);
    const date = `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
    setProposalId(appointment.id);
    setProposalDate(addDateDays(date, 1));
    setProposalTime(`${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`);
  };

  const submitProposal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const appointment = appointments.find((item) => item.id === proposalId);
    if (!appointment) return;
    const proposedStartUtc = zonedDateTimeToUtc(proposalDate, proposalTime, timeZone);
    if (Date.parse(proposedStartUtc) <= Date.now()) {
      setNotice('Choose a proposed time in the future.');
      return;
    }
    try {
      setSaving(true);
      setCalendarError('');
      const updated = await updateStaffCalendarStatus(appointment.id, 'propose', proposedStartUtc);
      setAppointments((previous) => previous.map((item) => item.id === appointment.id ? updated : item));
      setProposalId(null);
      setNotice('Alternative time sent to the client. It remains pending until they respond.');
    } catch (error) {
      setCalendarError(error instanceof Error ? error.message : 'Could not send this time proposal.');
    } finally {
      setSaving(false);
    }
  };

  const appointmentButton = (appointment: CalendarAppointment, compact = false) => {
    const hidden = isPrivateHidden(appointment, signedInAs);
    const Icon = hidden ? LockKeyhole : eventIcon(appointment.type);
    const label = hidden ? 'Busy' : appointment.title;
    return (
      <button
        key={appointment.id}
        type="button"
        onClick={() => setSelectedAppointment(appointment)}
        className={`block w-full overflow-hidden rounded-md border-s-2 px-2 py-1 text-start shadow-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-violet-600 ${eventColor(appointment)} ${appointment.status !== 'confirmed' ? 'border-dashed' : ''} ${compact ? 'text-[10px]' : 'text-xs'}`}
        aria-label={`${label}, ${formatTime(appointment.startUtc, timeZone)}`}
      >
        <span className="flex items-center gap-1 font-semibold">
          <Icon className="size-3 shrink-0" />
          <span className="truncate">{formatTime(appointment.startUtc, timeZone)} {label}</span>
        </span>
        {!compact && !hidden && appointment.clientName && <span className="block truncate ps-4 text-[10px] opacity-80">{appointment.clientName}</span>}
      </button>
    );
  };

  const selectedDateTitle = view === 'week'
    ? `${formatDate(weekDays[0], { day: '2-digit', month: '2-digit' })} – ${formatDate(weekDays[6], { day: '2-digit', month: '2-digit' })}`
    : view === 'month'
      ? new Date(`${selectedDate}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
      : formatDate(selectedDate, { weekday: 'long', day: '2-digit', month: 'long' });

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="grid size-9 place-items-center rounded-xl bg-violet-100 text-violet-700"><CalendarDays className="size-5" /></span>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900">Calendar</h1>
              <p className="text-xs text-slate-500">Team appointments · Hanau and Dubai local times</p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${calendarError ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
            <span className={`size-1.5 rounded-full ${calendarError ? 'bg-rose-500' : 'bg-emerald-500'}`} />
            {calendarError ? 'Calendar connection issue' : loading ? 'Loading shared calendar' : 'FinTax calendar live · Google sync off'}
          </span>
          <button type="button" onClick={() => openNewAppointment()} disabled={saving} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-violet-700 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-700 disabled:opacity-60">
            <Plus className="size-4" />Appointment
          </button>
        </div>
      </header>

      <div role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-900">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        <span><strong>Shared FinTax calendar.</strong> Appointments are saved on the server and shared between client and staff pages. Google Calendar is not connected, so events will not appear in Google Calendar or personal phones.</span>
      </div>

      {calendarError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{calendarError}</div>}
      {loading && <div role="status" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">Loading shared calendar appointments…</div>}
      {!loading && !calendarError && appointments.length === 0 && (
        <div role="status" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
          No appointments are saved yet. Add one here, or clients can request an available time from their portal.
        </div>
      )}
      {notice && <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-900"><span>{notice}</span><button type="button" onClick={() => setNotice('')} aria-label="Dismiss message"><X className="size-4" /></button></div>}

      <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4" aria-label="Calendar controls">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
            <button type="button" onClick={() => setCalendarMode('team')} aria-pressed={calendarMode === 'team'} className={`min-h-9 rounded-lg px-3 text-xs font-semibold ${calendarMode === 'team' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>Team calendar</button>
            <button type="button" onClick={() => setCalendarMode('personal')} aria-pressed={calendarMode === 'personal'} className={`min-h-9 rounded-lg px-3 text-xs font-semibold ${calendarMode === 'personal' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>My calendar</button>
          </div>
          <label className="flex min-h-9 items-center gap-2 text-xs text-slate-500">
            <span>Signed in as</span>
            <select value={signedInAs} onChange={(event) => changeViewer(event.target.value)} className="max-w-[200px] rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-800">
              {people.map((person) => <option key={person} value={person}>{person}</option>)}
            </select>
          </label>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => shiftDate(-1)} aria-label="Previous period" className="grid size-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><ArrowLeft className="size-4" /></button>
              <button type="button" onClick={() => setSelectedDate(getDateKey(new Date(), timeZone))} className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">Today</button>
              <button type="button" onClick={() => shiftDate(1)} aria-label="Next period" className="grid size-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><ArrowRight className="size-4" /></button>
            </div>
            <h2 className="min-w-[150px] text-sm font-bold text-slate-900">{selectedDateTitle}</h2>
          </div>
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1" role="group" aria-label="Calendar view">
            {([
              ['week', 'Week', CalendarDays],
              ['month', 'Month', CalendarCheck],
              ['list', 'List', List],
            ] as const).map(([id, label, Icon]) => (
              <button key={id} type="button" onClick={() => setView(id)} aria-pressed={view === id} className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold ${view === id ? 'bg-white text-violet-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
                <Icon className="size-3.5" />{label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="me-1 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500"><Users className="size-3.5" />People</span>
          {people.map((person, index) => {
            const active = selectedPeople.length === 0 || selectedPeople.includes(person);
            const colors = ['bg-violet-600', 'bg-emerald-600', 'bg-blue-600', 'bg-amber-500'];
            return (
              <button key={person} type="button" aria-pressed={active} onClick={() => setSelectedPeople((current) => current.length === 0 ? people.filter((item) => item !== person) : current.includes(person) ? current.filter((item) => item !== person) : [...current, person])} className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold transition ${active ? 'border-slate-200 bg-white text-slate-700 shadow-sm' : 'border-transparent bg-slate-100 text-slate-400'}`}>
                <span className={`size-2 rounded-full ${colors[index % colors.length]}`} />{person}
              </button>
            );
          })}
          <span className="ms-auto inline-flex items-center gap-1 text-[10px] text-slate-500"><Globe2 className="size-3.5" />Times shown in {timeZone === 'Asia/Dubai' ? 'Dubai' : 'Hanau'} time</span>
        </div>
      </section>

      {requests.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50/70 p-3 shadow-sm sm:p-4" aria-labelledby="calendar-requests-heading">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 id="calendar-requests-heading" className="flex items-center gap-2 text-sm font-bold text-amber-950"><CalendarClock className="size-4" />Appointment requests from the client app</h2>
            <span className="grid min-w-6 place-items-center rounded-full bg-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-950">{requests.filter((item) => item.status !== 'proposal_pending').length}</span>
          </div>
          <div className="space-y-2">
            {requests.map((appointment) => (
              <div key={appointment.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{isPrivateHidden(appointment, signedInAs) ? 'Busy' : appointment.title}</p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {formatDate(eventDateKey(appointment, timeZone), { weekday: 'long' })} · {formatTime(appointment.startUtc, timeZone)}–{formatTime(appointment.endUtc, timeZone)}
                    {!isPrivateHidden(appointment, signedInAs) && appointment.clientName ? ` · ${appointment.clientName}` : ''}
                    {!isPrivateHidden(appointment, signedInAs) && appointment.people.length ? ` · ${appointment.people.join(', ')}` : ''}
                  </p>
                  {(appointment.status === 'proposal_pending' || appointment.status === 'reschedule_requested') && appointment.proposedStartUtc && <p className="mt-1 text-xs font-semibold text-violet-700">{appointment.status === 'reschedule_requested' ? 'Client requested:' : 'Proposed:'} {formatDate(eventDateKey({ ...appointment, startUtc: appointment.proposedStartUtc }, timeZone), { weekday: 'short', day: '2-digit', month: 'short' })} · {formatTime(appointment.proposedStartUtc, timeZone)}</p>}
                  <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${appointment.status === 'proposal_pending' ? 'bg-violet-100 text-violet-800' : 'bg-amber-100 text-amber-900'}`}>{statusLabels[appointment.status]}</span>
                </div>
                {appointment.status !== 'proposal_pending' && (
                  <div className="flex shrink-0 items-center gap-2">
                    <button type="button" disabled={saving} onClick={() => openProposal(appointment)} className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Propose other time</button>
                    <button type="button" disabled={saving} onClick={() => void confirmRequest(appointment)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"><Check className="size-3.5" />{appointment.status === 'cancellation_requested' ? 'Confirm cancellation' : 'Confirm'}</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {view === 'week' && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-label="Weekly calendar">
          <div className="overflow-x-auto">
            <div className="min-w-[900px]">
              <div className="grid grid-cols-[64px_repeat(7,minmax(110px,1fr))] border-b border-slate-200 bg-slate-50">
                <div className="sticky left-0 z-10 bg-slate-50" />
                {weekDays.map((day) => {
                  const today = day === getDateKey(new Date(), timeZone);
                  return <div key={day} className={`border-s border-slate-200 px-2 py-2 text-center ${today ? 'bg-violet-50' : ''}`}><span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">{formatDate(day, { weekday: 'short' })}</span><span className={`mt-0.5 inline-grid size-7 place-items-center rounded-full text-sm font-bold ${today ? 'bg-violet-700 text-white' : 'text-slate-800'}`}>{Number(day.slice(-2))}</span></div>;
                })}
              </div>
              <div className="grid grid-cols-[64px_repeat(7,minmax(110px,1fr))]">
                <div className="sticky left-0 z-10 bg-white">
                  {HOURS.map((hour) => <div key={hour} className="h-14 border-b border-slate-100 pe-2 pt-1 text-right text-[10px] text-slate-400">{String(hour).padStart(2, '0')}:00</div>)}
                </div>
                {weekDays.map((day) => {
                  const dayEvents = visibleAppointments.filter((appointment) => eventDateKey(appointment, timeZone) === day);
                  return (
                    <div key={day} className="relative border-s border-slate-200" style={{ height: `${HOURS.length * 56}px`, backgroundImage: 'repeating-linear-gradient(to bottom, transparent 0, transparent 55px, #e2e8f0 55px, #e2e8f0 56px)' }}>
                      {dayEvents.map((appointment) => {
                        const local = getZonedDateParts(new Date(appointment.startUtc), timeZone);
                        const endLocal = getZonedDateParts(new Date(appointment.endUtc), timeZone);
                        const startMinutes = local.hour * 60 + local.minute;
                        const endMinutes = endLocal.hour * 60 + endLocal.minute;
                        const top = Math.max(0, (startMinutes - 7 * 60) / 60 * 56);
                        const height = Math.max(30, Math.min(HOURS.length * 56 - top, (endMinutes - startMinutes) / 60 * 56 - 2));
                        return <div key={appointment.id} className="absolute inset-x-1 z-[1]" style={{ top, height }}>{appointmentButton(appointment)}</div>;
                      })}
                      <button type="button" onClick={() => openNewAppointment(day)} aria-label={`Add appointment on ${formatDate(day, { weekday: 'long', day: 'numeric', month: 'long' })}`} className="absolute inset-0 z-0 w-full focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-violet-500" />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      {view === 'month' && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-label="Monthly calendar">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => <div key={day} className="px-1 py-2 text-center text-[10px] font-semibold uppercase text-slate-500 sm:text-xs">{day}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {monthDays.map((day) => {
              const inMonth = day.slice(0, 7) === selectedDate.slice(0, 7);
              const dayEvents = visibleAppointments.filter((appointment) => eventDateKey(appointment, timeZone) === day);
              return (
                <div key={day} className={`min-h-24 border-b border-e border-slate-100 p-1 text-left sm:min-h-28 sm:p-2 ${inMonth ? 'bg-white' : 'bg-slate-50/70 text-slate-400'}`}>
                  <button type="button" onClick={() => { setSelectedDate(day); setView('list'); }} aria-label={`Show appointments on ${formatDate(day, { weekday: 'long', day: 'numeric', month: 'long' })}`} className={`mb-1 grid size-6 place-items-center rounded-full text-xs font-semibold hover:bg-violet-100 ${day === getDateKey(new Date(), timeZone) ? 'bg-violet-700 text-white hover:bg-violet-800' : ''}`}>{Number(day.slice(-2))}</button>
                  <span className="grid gap-1">{dayEvents.slice(0, 3).map((appointment) => appointmentButton(appointment, true))}</span>
                  {dayEvents.length > 3 && <span className="mt-1 block text-[9px] font-semibold text-slate-500">+{dayEvents.length - 3} more</span>}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {view === 'list' && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-label="Upcoming appointments">
          {(() => {
            const rangeStart = view === 'list' ? selectedDate : weekStart;
            const rangeEnd = addDateDays(rangeStart, 30);
            const list = visibleAppointments.filter((appointment) => {
              const day = eventDateKey(appointment, timeZone);
              return day >= rangeStart && day <= rangeEnd;
            });
            if (!list.length) return <div className="px-5 py-12 text-center"><CalendarDays className="mx-auto size-8 text-slate-300" /><p className="mt-2 text-sm font-semibold text-slate-700">No appointments in this period</p><p className="mt-1 text-xs text-slate-500">Choose another date or add an appointment.</p><button type="button" onClick={() => openNewAppointment(selectedDate)} className="mt-4 rounded-lg bg-violet-700 px-3 py-2 text-xs font-semibold text-white">Add appointment</button></div>;
            return <div className="divide-y divide-slate-100">{list.map((appointment) => {
              const Icon = eventIcon(appointment.type);
              const hidden = isPrivateHidden(appointment, signedInAs);
              return (
                <button key={appointment.id} type="button" onClick={() => setSelectedAppointment(appointment)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50">
                  <span className="w-16 shrink-0 text-xs font-semibold tabular-nums text-slate-600">{formatTime(appointment.startUtc, timeZone)}</span>
                  <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${eventColor(appointment).split(' ').slice(1).join(' ')}`}><Icon className="size-4" /></span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{hidden ? 'Busy' : appointment.title}</span><span className="mt-0.5 block truncate text-xs text-slate-500">{formatDate(eventDateKey(appointment, timeZone), { weekday: 'short', day: '2-digit', month: 'short' })} · {formatTime(appointment.startUtc, timeZone)}–{formatTime(appointment.endUtc, timeZone)}{!hidden && appointment.clientName ? ` · ${appointment.clientName}` : ''}</span></span>
                  <span className="hidden rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600 sm:inline">{statusLabels[appointment.status]}</span>
                </button>
              );
            })}</div>;
          })()}
        </section>
      )}

      {selectedAppointment && (
        <div className="fixed inset-0 z-[80] grid place-items-center overflow-y-auto bg-slate-950/40 p-3 sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedAppointment(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="calendar-event-title" className="my-auto w-full max-w-xl rounded-2xl bg-white shadow-2xl">
            {(() => {
              const hidden = isPrivateHidden(selectedAppointment, signedInAs);
              const client = getClientForEvent(selectedAppointment, clientAccounts);
              return <>
                <header className="flex items-start justify-between gap-3 border-b border-slate-100 p-4 sm:p-5">
                  <div className="flex min-w-0 gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-100 text-violet-700"><CalendarDays className="size-5" /></span>
                    <div className="min-w-0">
                      <h2 id="calendar-event-title" className="truncate text-base font-bold text-slate-900">{hidden ? 'Busy' : selectedAppointment.title}</h2>
                      <p className="mt-1 text-xs text-slate-500">{hidden ? 'Private appointment' : statusLabels[selectedAppointment.status]}</p>
                    </div>
                  </div>
                  <button type="button" onClick={() => setSelectedAppointment(null)} aria-label="Close appointment details" className="grid size-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><X className="size-4" /></button>
                </header>
                <div className="space-y-4 p-4 sm:p-5">
                  <div className="flex items-start gap-3 text-sm text-slate-700"><Clock3 className="mt-0.5 size-4 shrink-0 text-violet-700" /><div><p>{formatDate(eventDateKey(selectedAppointment, timeZone), { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}</p><p className="mt-1 font-semibold">{formatTime(selectedAppointment.startUtc, timeZone)}–{formatTime(selectedAppointment.endUtc, timeZone)} · {timeZone === 'Asia/Dubai' ? 'Dubai' : 'Hanau'} time</p><p className="mt-1 text-xs text-slate-500">Other office: {formatTime(selectedAppointment.startUtc, timeZone === 'Asia/Dubai' ? 'Europe/Berlin' : 'Asia/Dubai')}–{formatTime(selectedAppointment.endUtc, timeZone === 'Asia/Dubai' ? 'Europe/Berlin' : 'Asia/Dubai')} {timeZone === 'Asia/Dubai' ? 'Hanau' : 'Dubai'}</p></div></div>
                  {!hidden && <>
                    <div className="flex items-start gap-3 text-sm text-slate-700"><Users className="mt-0.5 size-4 shrink-0 text-violet-700" /><span>{selectedAppointment.people.join(', ') || 'No people assigned'}</span></div>
                    <div className="flex items-start gap-3 text-sm text-slate-700"><MapPin className="mt-0.5 size-4 shrink-0 text-violet-700" /><span>{selectedAppointment.location || 'No location set'} · {typeLabels[selectedAppointment.type]}</span></div>
                    {(selectedAppointment.clientName || client) && <div className="flex items-start gap-3 text-sm text-slate-700"><Building2 className="mt-0.5 size-4 shrink-0 text-violet-700" /><span>{selectedAppointment.clientName || client?.company_name}{selectedAppointment.clientNumber || client?.client_number ? ` · ${selectedAppointment.clientNumber || client?.client_number}` : ''}{selectedAppointment.prospect ? ' · Prospect' : ''}</span></div>}
                    {selectedAppointment.note && <p className="rounded-xl bg-slate-50 p-3 text-sm leading-5 text-slate-700">{selectedAppointment.note}</p>}
                    {selectedAppointment.proposedStartUtc && <p className="rounded-xl bg-violet-50 p-3 text-sm text-violet-900">Proposed time: {formatDate(eventDateKey({ ...selectedAppointment, startUtc: selectedAppointment.proposedStartUtc }, timeZone), { weekday: 'long', day: '2-digit', month: 'long' })} · {formatTime(selectedAppointment.proposedStartUtc, timeZone)}</p>}
                  </>}
                </div>
                <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 p-4">
                  <div className="flex gap-2">
                    {selectedAppointment.clientId && <button type="button" onClick={() => { setSelectedAppointment(null); onOpenClients(); }} className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">Open client</button>}
                  </div>
                  {!hidden && <div className="flex gap-2"><button type="button" onClick={() => openEditAppointment(selectedAppointment)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-violet-700 px-3 text-xs font-semibold text-white hover:bg-violet-800"><Pencil className="size-3.5" />Edit</button><button type="button" onClick={() => removeAppointment(selectedAppointment)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-rose-200 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50"><Trash2 className="size-3.5" />Delete</button></div>}
                </footer>
              </>;
            })()}
          </section>
        </div>
      )}

      {formOpen && (
        <div className="fixed inset-0 z-[80] grid place-items-center overflow-y-auto bg-slate-950/40 p-3 sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) setFormOpen(false); }}>
          <form onSubmit={saveAppointment} role="dialog" aria-modal="true" aria-labelledby="calendar-form-title" className="my-auto w-full max-w-2xl rounded-2xl bg-white shadow-2xl">
            <header className="flex items-center justify-between border-b border-slate-100 p-4 sm:p-5">
              <h2 id="calendar-form-title" className="text-base font-bold text-slate-900">{editingId ? 'Edit appointment' : 'New appointment'}</h2>
              <button type="button" onClick={() => setFormOpen(false)} aria-label="Close form" className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><X className="size-4" /></button>
            </header>
            <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
              <label className="sm:col-span-2"><span className="mb-1 block text-xs font-semibold text-slate-700">Title</span><input required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className="min-h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100" placeholder="Appointment title" /></label>
              <label><span className="mb-1 block text-xs font-semibold text-slate-700">Date</span><input required type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} className="min-h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" /></label>
              <div className="grid grid-cols-2 gap-2">
                <label><span className="mb-1 block text-xs font-semibold text-slate-700">From</span><input required type="time" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} className="min-h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" /></label>
                <label><span className="mb-1 block text-xs font-semibold text-slate-700">To</span><input required type="time" value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} className="min-h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" /></label>
              </div>
              <label><span className="mb-1 block text-xs font-semibold text-slate-700">Type</span><select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as CalendarMeetingType })} className="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm">{Object.entries(typeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <label><span className="mb-1 block text-xs font-semibold text-slate-700">Location / link</span><input value={form.location} disabled={form.type === 'private'} onChange={(event) => setForm({ ...form, location: event.target.value })} className="min-h-10 w-full rounded-lg border border-slate-200 px-3 text-sm disabled:bg-slate-100" placeholder="Office address, phone, or meeting link" /></label>
              <fieldset className="sm:col-span-2">
                <legend className="mb-2 text-xs font-semibold text-slate-700">People</legend>
                <div className="flex flex-wrap gap-2">{people.map((person) => <label key={person} className={`inline-flex min-h-8 items-center gap-2 rounded-full border px-3 text-xs ${form.people.includes(person) ? 'border-violet-300 bg-violet-50 text-violet-900' : 'border-slate-200 text-slate-600'} ${form.type === 'private' ? 'opacity-60' : ''}`}><input type="checkbox" disabled={form.type === 'private'} checked={form.type === 'private' ? person === signedInAs : form.people.includes(person)} onChange={(event) => setForm((current) => ({ ...current, people: event.target.checked ? [...current.people, person] : current.people.filter((item) => item !== person) }))} />{person}</label>)}</div>
                {form.type === 'private' && <p className="mt-1 text-[11px] text-slate-500">Private appointments are visible only to the signed-in person.</p>}
              </fieldset>
              <fieldset className="sm:col-span-2">
                <legend className="mb-1 text-xs font-semibold text-slate-700">Client (optional)</legend>
                <input value={clientQuery} onChange={(event) => { setClientQuery(event.target.value); setForm((current) => ({ ...current, clientId: '' })); }} className="min-h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" placeholder={form.prospect ? 'Prospect name' : 'Search by client name or number'} />
                {clientQuery && !form.clientId && !form.prospect && <div className="mt-1 max-h-36 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-sm">{filteredClients.map((client) => <button key={client.id} type="button" onClick={() => { setForm((current) => ({ ...current, clientId: client.id })); setClientQuery(client.company_name); }} className="block w-full border-b border-slate-100 px-3 py-2 text-left text-xs hover:bg-violet-50">{client.company_name}{client.client_number && <span className="text-slate-400"> · {client.client_number}</span>}</button>)}</div>}
                {!clientQuery && clientAccounts.length > 0 && <p className="mt-1 text-[11px] text-slate-500">{clientAccounts.length} client accounts available to search.</p>}
                <label className="mt-2 inline-flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={form.prospect} onChange={(event) => { setForm((current) => ({ ...current, prospect: event.target.checked, clientId: '' })); if (event.target.checked) setClientQuery(''); }} />This is a prospect (not a client)</label>
              </fieldset>
              <label className="sm:col-span-2"><span className="mb-1 block text-xs font-semibold text-slate-700">Note</span><textarea rows={3} value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100" placeholder="Internal note" /></label>
            </div>
            <footer className="flex justify-end gap-2 border-t border-slate-100 p-4 sm:px-5">
              <button type="button" onClick={() => setFormOpen(false)} className="min-h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700">Cancel</button>
              <button type="submit" disabled={saving} className="min-h-10 rounded-lg bg-violet-700 px-4 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-60">{saving ? 'Saving…' : editingId ? 'Save changes' : 'Add appointment'}</button>
            </footer>
          </form>
        </div>
      )}

      {proposalId && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-slate-950/40 p-4">
          <form onSubmit={submitProposal} role="dialog" aria-modal="true" aria-labelledby="proposal-title" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between"><div><h2 id="proposal-title" className="text-base font-bold text-slate-900">Propose another time</h2><p className="mt-1 text-xs text-slate-500">The request stays pending until the client responds.</p></div><button type="button" onClick={() => setProposalId(null)} aria-label="Close proposal" className="grid size-8 place-items-center rounded-lg hover:bg-slate-100"><X className="size-4" /></button></div>
            <div className="mt-4 grid grid-cols-2 gap-3"><label><span className="mb-1 block text-xs font-semibold">Date</span><input required type="date" value={proposalDate} onChange={(event) => setProposalDate(event.target.value)} className="min-h-10 w-full rounded-lg border border-slate-200 px-2 text-sm" /></label><label><span className="mb-1 block text-xs font-semibold">Time</span><input required type="time" value={proposalTime} onChange={(event) => setProposalTime(event.target.value)} className="min-h-10 w-full rounded-lg border border-slate-200 px-2 text-sm" /></label></div>
            <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setProposalId(null)} className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold">Cancel</button><button type="submit" disabled={saving} className="min-h-9 rounded-lg bg-violet-700 px-3 text-xs font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Send proposal'}</button></div>
          </form>
        </div>
      )}
    </div>
  );
}
