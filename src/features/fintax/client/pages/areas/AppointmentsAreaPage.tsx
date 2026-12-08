'use client';

import React, { useState, useMemo } from 'react';
import {
  Building2,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Globe,
  Phone,
  Video,
  X,
} from 'lucide-react';
import { t3 } from '../../clientPageUtils';
import ClientAreaRecordsPanel from '../../components/area/ClientAreaRecordsPanel';
import type { ClientAreaPageProps } from './types';

type TimeZoneId = 'Europe/Berlin' | 'Asia/Dubai';
type MeetingMode = 'office' | 'video' | 'phone';
type TopicId = 'payroll' | 'bookkeeping' | 'tax' | 'formation' | 'other';
type AptStatus = 'confirmed' | 'requested' | 'reschedule_requested' | 'cancellation_requested';
type DrawerMode = 'detail' | 'book' | 'move';

interface Appointment {
  id: string;
  title: string;
  mode: MeetingMode;
  status: AptStatus;
  startUtc: string;
  endUtc: string;
  advisor: string;
  where: string;
  meetUrl?: string;
  bring?: string;
  past?: boolean;
}

const SEED_APPOINTMENTS: Appointment[] = [
  {
    id: 'apt-1',
    title: 'Annual review',
    mode: 'office',
    status: 'confirmed',
    startUtc: '2026-12-08T09:00:00Z',
    endUtc: '2026-12-08T10:00:00Z',
    advisor: 'M. Niazi',
    where: 'Maria-Montessori-Allee 10, 63457 Hanau',
    bring: 'Plans for second location, cash book October',
  },
  {
    id: 'apt-2',
    title: 'Discuss tax assessment',
    mode: 'phone',
    status: 'confirmed',
    startUtc: '2026-12-15T15:00:00Z',
    endUtc: '2026-12-15T15:30:00Z',
    advisor: 'M. Niazi',
    where: 'FinTax calls you',
  },
  {
    id: 'apt-3',
    title: 'Payroll: questions on new employee',
    mode: 'video',
    status: 'requested',
    startUtc: '2026-12-17T10:00:00Z',
    endUtc: '2026-12-17T10:30:00Z',
    advisor: 'Mustafa',
    where: 'Google Meet',
    meetUrl: 'https://meet.google.com/fintax-client-room',
  },
  {
    id: 'apt-0',
    title: 'Q3 VAT check-in',
    mode: 'video',
    status: 'confirmed',
    startUtc: '2026-10-14T12:00:00Z',
    endUtc: '2026-10-14T12:30:00Z',
    advisor: 'M. Niazi',
    where: 'Google Meet',
    past: true,
  },
];

const FREE_SLOTS_UTC: Record<string, string[]> = {
  '2026-12-09': ['2026-12-09T08:30:00Z', '2026-12-09T10:00:00Z', '2026-12-09T14:30:00Z'],
  '2026-12-10': ['2026-12-10T08:30:00Z', '2026-12-10T13:00:00Z', '2026-12-10T14:30:00Z'],
  '2026-12-11': ['2026-12-11T10:00:00Z', '2026-12-11T13:00:00Z'],
  '2026-12-14': ['2026-12-14T10:00:00Z', '2026-12-14T13:00:00Z'],
  '2026-12-15': ['2026-12-15T08:30:00Z', '2026-12-15T10:00:00Z'],
};

function fmtDateTime(iso: string, tz: TimeZoneId, lang: ClientAreaPageProps['lang'], full = false) {
  const d = new Date(iso);
  const loc = lang === 'de' ? 'de-DE' : lang === 'ar' ? 'ar-AE' : 'en-GB';
  const date = d.toLocaleDateString(
    loc,
    full
      ? { weekday: 'long', day: '2-digit', month: 'long', timeZone: tz }
      : { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: tz },
  );
  const time = d.toLocaleTimeString(loc, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: tz,
  });
  return `${date}, ${time}`;
}

function downloadIcs(apt: Appointment) {
  const stamp = (s: string) => s.replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const body = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    `UID:${apt.id}@fintax.app`,
    `DTSTART:${stamp(apt.startUtc)}`,
    `DTEND:${stamp(apt.endUtc)}`,
    `SUMMARY:FinTax: ${apt.title}`,
    `LOCATION:${apt.meetUrl || apt.where}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], { type: 'text/calendar' }));
  a.download = `${apt.id}.ics`;
  a.click();
}

export default function AppointmentsAreaPage({ lang }: ClientAreaPageProps) {
  const [tz, setTz] = useState<TimeZoneId>('Europe/Berlin');
  const [items, setItems] = useState<Appointment[]>(SEED_APPOINTMENTS);
  const [selectedId, setSelectedId] = useState<string>('apt-1');
  const [drawer, setDrawer] = useState<DrawerMode>('detail');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Booking & Reschedule State
  const [topic, setTopic] = useState<TopicId>('tax');
  const [mode, setMode] = useState<MeetingMode>('video');
  const [pickedSlot, setPickedSlot] = useState<string>('');
  const [note, setNote] = useState('');

  const upcoming = useMemo(
    () =>
      items
        .filter((a) => !a.past)
        .sort((a, b) => a.startUtc.localeCompare(b.startUtc)),
    [items],
  );
  const past = useMemo(() => items.filter((a) => a.past), [items]);
  const nextApt = upcoming[0] || null;
  const activeApt = useMemo(
    () => items.find((a) => a.id === selectedId) || nextApt,
    [items, selectedId, nextApt],
  );

  // 36h reminder banner check
  const reminderApt = useMemo(() => {
    if (!nextApt || nextApt.status !== 'confirmed' || !nextApt.bring) return null;
    const hrs = (new Date(nextApt.startUtc).getTime() - Date.now()) / 3_600_000;
    return hrs <= 36 ? nextApt : null;
  }, [nextApt]);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const ModeIcon = ({ m }: { m: MeetingMode }) =>
    m === 'office' ? (
      <Building2 className="size-4" />
    ) : m === 'phone' ? (
      <Phone className="size-4" />
    ) : (
      <Video className="size-4" />
    );

  const modeLabel = (m: MeetingMode) =>
    m === 'office'
      ? t3(lang, 'Hanau office', 'Büro Hanau', 'مكتب هاناو')
      : m === 'phone'
        ? t3(lang, 'Phone call', 'Telefonat', 'مكالمة هاتفية')
        : t3(lang, 'Video call', 'Videogespräch', 'مكالمة فيديو');

  const statusChip = (s: AptStatus) => {
    const map: Record<AptStatus, { cls: string; text: string }> = {
      confirmed: {
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        text: t3(lang, 'Confirmed', 'Bestätigt', 'مؤكد'),
      },
      requested: {
        cls: 'bg-amber-50 text-amber-800 border-amber-200',
        text: t3(lang, 'Requested', 'Angefragt', 'مطلوب'),
      },
      reschedule_requested: {
        cls: 'bg-amber-50 text-amber-800 border-amber-200',
        text: t3(lang, 'Reschedule requested', 'Verschiebung angefragt', 'طلب تغيير الموعد'),
      },
      cancellation_requested: {
        cls: 'bg-rose-50 text-rose-700 border-rose-200',
        text: t3(lang, 'Cancellation requested', 'Stornierung angefragt', 'طلب إلغاء'),
      },
    };
    return (
      <span className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${map[s].cls}`}>
        {map[s].text}
      </span>
    );
  };

  const handleBook = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pickedSlot) return;
    const titles: Record<TopicId, string> = {
      payroll: t3(lang, 'Payroll consultation', 'Lohnbuchhaltung', 'استشارة الرواتب'),
      bookkeeping: t3(lang, 'Bookkeeping review', 'Buchhaltung', 'مراجعة المحاسبة'),
      tax: t3(lang, 'Tax return / assessment', 'Steuererklärung / Bescheid', 'الإقرار الضريبي'),
      formation: t3(lang, 'Company formation', 'Unternehmensgründung', 'تأسيس شركة'),
      other: t3(lang, 'General consultation', 'Allgemeine Beratung', 'استشارة عامة'),
    };
    const endUtc = new Date(new Date(pickedSlot).getTime() + 1_800_000).toISOString();
    const created: Appointment = {
      id: `apt-${Date.now()}`,
      title: titles[topic],
      mode,
      status: 'requested',
      startUtc: pickedSlot,
      endUtc,
      advisor: 'M. Niazi',
      where:
        mode === 'office'
          ? 'Maria-Montessori-Allee 10, 63457 Hanau'
          : mode === 'video'
            ? 'Google Meet'
            : t3(lang, 'FinTax calls you', 'FinTax ruft Sie an', 'سيتصل بك FinTax'),
      meetUrl: mode === 'video' ? 'https://meet.google.com/fintax-client-room' : undefined,
      bring: note.trim() || undefined,
    };
    setItems((prev) => [...prev, created]);
    setSelectedId(created.id);
    setDrawer('detail');
    setPickedSlot('');
    setNote('');
    notify(t3(lang, 'Request sent — FinTax will confirm shortly.', 'Anfrage gesendet.', 'تم إرسال الطلب.'));
  };

  const handleMove = () => {
    if (!activeApt || !pickedSlot) return;
    const dur = new Date(activeApt.endUtc).getTime() - new Date(activeApt.startUtc).getTime();
    setItems((prev) =>
      prev.map((a) =>
        a.id === activeApt.id
          ? {
              ...a,
              startUtc: pickedSlot,
              endUtc: new Date(new Date(pickedSlot).getTime() + dur).toISOString(),
              status: 'reschedule_requested',
            }
          : a,
      ),
    );
    setDrawer('detail');
    setPickedSlot('');
    notify(t3(lang, 'Reschedule requested.', 'Verschiebung angefragt.', 'تم طلب تغيير الموعد.'));
  };

  const SlotPicker = () => (
    <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
      {Object.entries(FREE_SLOTS_UTC).map(([day, slots]) => (
        <div key={day} className="space-y-1.5">
          <div className="text-xs font-bold text-slate-500">
            {new Date(slots[0]).toLocaleDateString(
              lang === 'de' ? 'de-DE' : lang === 'ar' ? 'ar-AE' : 'en-GB',
              { weekday: 'long', day: '2-digit', month: 'short', timeZone: tz },
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {slots.map((s) => {
              const timeStr = new Date(s).toLocaleTimeString(
                lang === 'de' ? 'de-DE' : 'en-GB',
                { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz },
              );
              const active = pickedSlot === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setPickedSlot(s)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold border transition ${
                    active
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-indigo-400'
                  }`}
                >
                  {timeStr}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );

  const InspectorContent = () => {
    if (drawer === 'book') {
      return (
        <form onSubmit={handleBook} className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-extrabold text-slate-900">
              {t3(lang, 'Book an appointment', 'Termin buchen', 'حجز موعد')}
            </h2>
            <button
              type="button"
              onClick={() => setDrawer('detail')}
              className="text-xs font-bold text-slate-500 hover:text-slate-900"
            >
              {t3(lang, 'Cancel', 'Abbrechen', 'إلغاء')}
            </button>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-bold text-slate-700">
              {t3(lang, 'Topic *', 'Thema *', 'الموضوع *')}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['payroll', t3(lang, 'Payroll', 'Lohn', 'الرواتب')],
                  ['bookkeeping', t3(lang, 'Bookkeeping', 'Buchhaltung', 'المحاسبة')],
                  ['tax', t3(lang, 'Tax / assessment', 'Steuer / Bescheid', 'الضرائب')],
                  ['formation', t3(lang, 'Formation', 'Gründung', 'تأسيس')],
                  ['other', t3(lang, 'Other', 'Sonstiges', 'أخرى')],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTopic(id)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold border transition ${
                    topic === id
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(['office', 'video', 'phone'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold border transition ${
                  mode === m
                    ? 'bg-indigo-50 border-indigo-600 text-indigo-900'
                    : 'bg-white border-slate-200 text-slate-700'
                }`}
              >
                <ModeIcon m={m} />
                <span>{modeLabel(m)}</span>
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-bold text-slate-700">
              {t3(lang, 'Free slots *', 'Freie Zeiten *', 'الأوقات المتاحة *')}
            </span>
            <SlotPicker />
          </div>

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t3(lang, 'Optional message...', 'Optionale Nachricht...', 'رسالة اختيارية...')}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
          />

          <button
            type="submit"
            disabled={!pickedSlot}
            className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 py-3 text-xs font-extrabold text-white"
          >
            {t3(lang, 'Send request', 'Anfrage senden', 'إرسال الطلب')}
          </button>
        </form>
      );
    }

    if (drawer === 'move' && activeApt) {
      return (
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <div className="text-[11px] font-bold text-slate-400">{activeApt.title}</div>
              <h2 className="text-base font-extrabold text-slate-900">
                {t3(lang, 'Choose a new time', 'Neue Zeit wählen', 'اختر وقتاً جديداً')}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setDrawer('detail')}
              className="text-xs font-bold text-slate-500"
            >
              {t3(lang, 'Back', 'Zurück', 'رجوع')}
            </button>
          </div>
          <SlotPicker />
          <button
            type="button"
            disabled={!pickedSlot}
            onClick={handleMove}
            className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 py-3 text-xs font-extrabold text-white"
          >
            {t3(lang, 'Request new time', 'Neue Zeit anfragen', 'طلب الوقت الجديد')}
          </button>
        </div>
      );
    }

    if (!activeApt) return null;

    return (
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3.5">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
              <ModeIcon m={activeApt.mode} />
              <span>{modeLabel(activeApt.mode)}</span>
            </div>
            <h2 className="mt-1 text-lg font-extrabold text-slate-900">{activeApt.title}</h2>
          </div>
          {statusChip(activeApt.status)}
        </div>

        <dl className="divide-y divide-slate-100 text-xs">
          <div className="py-2.5 flex justify-between gap-3">
            <dt className="text-slate-400">{t3(lang, 'When', 'Wann', 'متى')}</dt>
            <dd className="font-bold text-slate-900 text-right">
              {fmtDateTime(activeApt.startUtc, tz, lang, true)}
            </dd>
          </div>
          <div className="py-2.5 flex justify-between gap-3">
            <dt className="text-slate-400">{t3(lang, 'With', 'Mit', 'مع')}</dt>
            <dd className="font-bold text-slate-900">{activeApt.advisor}</dd>
          </div>
          <div className="py-2.5 flex justify-between gap-3">
            <dt className="text-slate-400">{t3(lang, 'Where', 'Wo', 'أين')}</dt>
            <dd className="font-bold text-slate-900 text-right">{activeApt.where}</dd>
          </div>
          {activeApt.bring && (
            <div className="py-2.5 flex justify-between gap-3">
              <dt className="text-slate-400 shrink-0">
                {t3(lang, 'Please bring', 'Bitte mitbringen', 'يرجى إحضار')}
              </dt>
              <dd className="font-bold text-amber-900 text-right">{activeApt.bring}</dd>
            </div>
          )}
        </dl>

        {activeApt.mode === 'video' && activeApt.meetUrl && (
          <a
            href={activeApt.meetUrl}
            target="_blank"
            rel="noreferrer"
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 py-2.5 text-xs font-bold text-white"
          >
            <Video className="size-4" />
            <span>{t3(lang, 'Join video call', 'Videogespräch beitreten', 'انضم للمكالمة')}</span>
          </a>
        )}

        <button
          type="button"
          onClick={() => {
            downloadIcs(activeApt);
            notify(t3(lang, 'Calendar file (.ics) downloaded.', '.ics heruntergeladen.', 'تم تنزيل التقويم.'));
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 py-2.5 text-xs font-bold text-slate-800"
        >
          <CalendarPlus className="size-4 text-indigo-600" />
          <span>{t3(lang, 'Add to my calendar', 'In meinen Kalender', 'إضافة إلى تقويمي')}</span>
        </button>

        {!activeApt.past && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setPickedSlot('');
                setDrawer('move');
              }}
              className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 py-2.5 text-xs font-bold text-slate-800"
            >
              {t3(lang, 'Reschedule', 'Verschieben', 'تغيير الموعد')}
            </button>
            <button
              type="button"
              onClick={() => {
                setItems((prev) =>
                  prev.map((a) =>
                    a.id === activeApt.id ? { ...a, status: 'cancellation_requested' } : a,
                  ),
                );
                notify(t3(lang, 'Cancellation requested.', 'Stornierung angefragt.', 'تم طلب الإلغاء.'));
              }}
              className="rounded-xl bg-rose-50 border border-rose-200 hover:bg-rose-100 py-2.5 text-xs font-bold text-rose-700"
            >
              {t3(lang, 'Cancel', 'Absagen', 'إلغاء')}
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#f6f7f9] text-slate-900 antialiased">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-xs font-bold text-white shadow-lg">
          <Check className="size-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-5">
        {/* Header Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
              {t3(lang, 'Appointments', 'Termine', 'المواعيد')}
            </h1>
            <p className="text-xs text-slate-500">
              {t3(
                lang,
                'Synced with FinTax Team Google Calendar',
                'Synchronisiert mit dem FinTax-Teamkalender',
                'متزامن مع تقويم فريق FinTax',
              )}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* Timezone Switcher */}
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700">
              <Globe className="size-3.5 text-indigo-600" />
              <select
                value={tz}
                onChange={(e) => setTz(e.target.value as TimeZoneId)}
                className="bg-transparent focus:outline-none"
              >
                <option value="Europe/Berlin">Germany (CET)</option>
                <option value="Asia/Dubai">Dubai (GST)</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setShowLog((v) => !v)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              {t3(lang, 'CRM Log', 'Verlauf', 'السجل')}
            </button>
          </div>
        </header>

        {/* 36-Hour Reminder Banner ("Please bring ...") */}
        {reminderApt && (
          <button
            type="button"
            onClick={() => {
              setSelectedId(reminderApt.id);
              setDrawer('detail');
              setMobileOpen(true);
            }}
            className="w-full rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-amber-100/70 transition"
          >
            <div className="flex items-center gap-2.5 text-xs text-amber-950">
              <Clock className="size-4 text-amber-600 shrink-0" />
              <span>
                <strong>{t3(lang, 'Reminder:', 'Erinnerung:', 'تذكير:')}</strong>{' '}
                {t3(lang, 'Please bring', 'Bitte mitbringen', 'يرجى إحضار')}{' '}
                <span className="underline font-semibold">{reminderApt.bring}</span>
              </span>
            </div>
            <ChevronRight className="size-4 text-amber-700 shrink-0" />
          </button>
        )}

        {/* Main 2-Column Workspace */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* LEFT 7 COLUMNS: Next Appointment, Book CTA, Upcoming & Past */}
          <div className="lg:col-span-7 space-y-4">
            {/* Book Appointment CTA + Next Appointment Highlight */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              {nextApt && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(nextApt.id);
                    setDrawer('detail');
                    setMobileOpen(true);
                  }}
                  className="sm:col-span-7 rounded-2xl bg-indigo-950 p-4 text-left text-white shadow-xs hover:bg-indigo-900 transition"
                >
                  <div className="flex items-center justify-between text-[11px] font-bold text-indigo-300">
                    <span>{t3(lang, 'NEXT APPOINTMENT', 'NÄCHSTER TERMIN', 'الموعد القادم')}</span>
                    <span>{nextApt.advisor}</span>
                  </div>
                  <div className="mt-1.5 text-base font-extrabold">{nextApt.title}</div>
                  <div className="mt-1 text-xs text-indigo-200">
                    {fmtDateTime(nextApt.startUtc, tz, lang)} · {modeLabel(nextApt.mode)}
                  </div>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setPickedSlot('');
                  setDrawer('book');
                  setMobileOpen(true);
                }}
                className={`${
                  nextApt ? 'sm:col-span-5' : 'sm:col-span-12'
                } rounded-2xl border-2 border-indigo-600/30 bg-white hover:border-indigo-600 hover:bg-indigo-50/40 p-4 text-left transition flex items-center justify-between gap-2`}
              >
                <div>
                  <div className="flex size-9 items-center justify-center rounded-xl bg-indigo-600 text-white mb-2">
                    <CalendarPlus className="size-4" />
                  </div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {t3(lang, 'Book appointment', 'Termin buchen', 'حجز موعد')}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {t3(lang, 'Office, video or phone', 'Vor Ort, Video oder Telefon', 'مكتب أو فيديو أو هاتف')}
                  </div>
                </div>
                <ChevronRight className="size-4 text-indigo-600 shrink-0" />
              </button>
            </div>

            {/* Upcoming Appointments List */}
            <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-2xs overflow-hidden">
              {upcoming.map((apt) => {
                const selected = activeApt?.id === apt.id && drawer !== 'book';
                return (
                  <button
                    key={apt.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(apt.id);
                      setDrawer('detail');
                      setMobileOpen(true);
                    }}
                    className={`w-full p-4 text-left transition flex items-center justify-between gap-3 ${
                      selected ? 'bg-indigo-50/60 ring-1 ring-inset ring-indigo-200' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                        <ModeIcon m={apt.mode} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 truncate">{apt.title}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {fmtDateTime(apt.startUtc, tz, lang)} · {apt.advisor}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0">{statusChip(apt.status)}</div>
                  </button>
                );
              })}
            </div>

            {/* Collapsed Past Appointments */}
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => setShowPast((v) => !v)}
                className="w-full px-4 py-3 text-left text-xs font-bold text-slate-600 flex items-center justify-between hover:bg-slate-50"
              >
                <span>
                  {t3(lang, 'Past appointments', 'Vergangene Termine', 'المواعيد السابقة')} ({past.length})
                </span>
                <ChevronDown
                  className={`size-4 transition-transform ${showPast ? 'rotate-180' : ''}`}
                />
              </button>
              {showPast && (
                <div className="border-t border-slate-100 divide-y divide-slate-100">
                  {past.map((apt) => (
                    <button
                      key={apt.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(apt.id);
                        setDrawer('detail');
                        setMobileOpen(true);
                      }}
                      className="w-full px-4 py-3 text-left text-xs hover:bg-slate-50 flex justify-between"
                    >
                      <span className="font-semibold text-slate-700">{apt.title}</span>
                      <span className="text-slate-400">{fmtDateTime(apt.startUtc, tz, lang)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT 5 COLUMNS: Desktop Live Inspector / Booking Workbench */}
          <aside className="hidden lg:block lg:col-span-5 sticky top-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <InspectorContent />
          </aside>
        </div>

        {/* Optional CRM Sync Log */}
        {showLog && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <ClientAreaRecordsPanel area="term" lang={lang} />
          </div>
        )}
      </div>

      {/* Mobile Bottom Sheet for Detail / Booking / Reschedule */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 lg:hidden">
          <div className="w-full max-w-lg rounded-t-3xl bg-white p-5 shadow-2xl max-h-[88vh] overflow-y-auto">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="size-5" />
              </button>
            </div>
            <InspectorContent />
          </div>
        </div>
      )}
    </div>
  );
}