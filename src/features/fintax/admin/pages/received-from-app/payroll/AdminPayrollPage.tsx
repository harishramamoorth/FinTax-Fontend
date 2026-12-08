'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  Search,
  Sparkles,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import type { DemoDocument } from '../../../../shared/demoWorkflow';

type PayrollTileKey = 'sofort' | 'newEmp' | 'ts' | 'emps' | 'pay';

interface PayrollTaskItem {
  id: string;
  kd: number;
  type: 'sofort' | 'newEmp' | 'ts' | 'sick' | 'change' | 'exit';
  emp?: string;
  title: string;
  dueHours: number;
  status: 'neu' | 'arbeit' | 'rueck' | 'done';
  data: [string, string][];
  calc?: [string, string][];
  history: { at: string; note: string }[];
}

interface EmployeeSummary {
  name: string;
  pnr: string;
  job: string;
  employment: string;
  since: string;
  status: 'active' | 'review' | 'dataMiss' | 'leaving' | 'left';
}

interface PayslipSplitRow {
  page: number;
  emp: string;
  grossCents: number;
  netCents: number;
  payout: 'bank' | 'cash';
  bankLabel?: string;
  bookkeepingMatched: boolean;
  bookkeepingRef: string;
  unrecognized?: boolean;
}

interface PayrollClientBundle {
  kd: number;
  clientFolder: string;
  clientName: string;
  employees: EmployeeSummary[];
  items: PayrollTaskItem[];
  payslipsByMonth: Record<
    string,
    {
      fileName: string;
      uploadedAt: string;
      rows: PayslipSplitRow[];
      journalPage: number;
    }
  >;
}

const INITIAL_PAYROLL: Record<number, PayrollClientBundle> = {
  751: {
    kd: 751,
    clientFolder: '07_004_taxi_rm',
    clientName: 'Taxi Rhein-Main UG',
    employees: [
      {
        name: 'Ali Rahimi',
        pnr: '–',
        job: 'Driver',
        employment: 'Full-time',
        since: '02.12.2026',
        status: 'dataMiss',
      },
      {
        name: 'Hamid Noori',
        pnr: '2001',
        job: 'Driver',
        employment: 'Full-time',
        since: '01.04.2025',
        status: 'active',
      },
    ],
    items: [
      {
        id: 'p-1',
        kd: 751,
        type: 'sofort',
        emp: 'Ali Rahimi',
        title: 'Ali Rahimi – starts tomorrow 06:00',
        dueHours: 15,
        status: 'neu',
        data: [
          ['Name', 'Ali Rahimi'],
          ['Start', 'tomorrow, 06:00'],
          ['SV no.', '12 010199 R 015'],
          ['Company no.', '23456789'],
        ],
        history: [{ at: '08/12, 18:40', note: 'Submitted via client app (Sofortmeldung)' }],
      },
    ],
    payslipsByMonth: {},
  },
  750: {
    kd: 750,
    clientFolder: '07_002_haris',
    clientName: 'Muster Gastro GmbH',
    employees: [
      {
        name: 'Emre Yılmaz',
        pnr: '1001',
        job: 'Cook',
        employment: 'Full-time',
        since: '01.03.2024',
        status: 'active',
      },
      {
        name: 'Murat Kaya',
        pnr: '1002',
        job: 'Kitchen help',
        employment: 'Mini-job → part-time from 1 Dec',
        since: '01.06.2025',
        status: 'active',
      },
      {
        name: 'Sara Ahmadi',
        pnr: '1003',
        job: 'Waitress',
        employment: 'Part-time',
        since: '15.01.2023',
        status: 'active',
      },
      {
        name: 'Aylin Demir',
        pnr: '–',
        job: 'Waitress',
        employment: 'Part-time (Midijob)',
        since: '01.12.2026',
        status: 'review',
      },
      {
        name: 'Leon Wagner',
        pnr: '–',
        job: 'Helper',
        employment: 'Mini-job',
        since: '07.12.2026',
        status: 'dataMiss',
      },
      {
        name: 'Tom Berger',
        pnr: '0998',
        job: 'Cook',
        employment: 'Full-time',
        since: '01.02.2022',
        status: 'left',
      },
    ],
    items: [
      {
        id: 'p-19',
        kd: 750,
        type: 'sofort',
        emp: 'Leon Wagner',
        title: 'Leon Wagner – starts Monday 08:00',
        dueHours: 20,
        status: 'neu',
        data: [
          ['Name', 'Leon Wagner'],
          ['Start', 'Monday, 08:00'],
          ['SV no.', 'none – birth data given'],
          ['Company no.', '12345678'],
        ],
        history: [{ at: '08/12, 16:10', note: 'Submitted via client app' }],
      },
      {
        id: 'p-2',
        kd: 750,
        type: 'newEmp',
        emp: 'Aylin Demir',
        title: 'Aylin Demir – waitress, part-time',
        dueHours: 96,
        status: 'neu',
        data: [
          ['Name', 'Aylin Demir'],
          ['Date of birth', '12.06.1997'],
          ['Nationality', 'Turkey (permit until 30 Sep 2028)'],
          ['SV no.', '65 120697 D 012'],
          ['Tax ID', '38592061748'],
          ['Health insurer', 'AOK Hessen'],
          ['Start', '01.12.2026'],
          ['Employment', 'Part-time, 25 h/week, permanent'],
          ['Pay', '€14.50/h → approx. €1,570.83/month'],
        ],
        calc: [
          ['Personengruppe', '101'],
          ['Beitragsgruppe', '1111'],
          ['Activity code (digits 6–9)', '3212'],
          ['Transition range', 'yes (Midijob)'],
        ],
        history: [{ at: '07/12, 14:20', note: 'Personnel questionnaire received via app' }],
      },
      {
        id: 'p-5',
        kd: 750,
        type: 'sick',
        emp: 'Emre Yılmaz',
        title: 'Emre Yılmaz – sick 24–26 Nov',
        dueHours: 48,
        status: 'neu',
        data: [
          ['Period', '24.11.–26.11.2026'],
          ['Sick-note photo', 'no – retrieve eAU'],
        ],
        history: [{ at: '08/12, 11:05', note: 'Sick note request received' }],
      },
      {
        id: 'p-12',
        kd: 750,
        type: 'change',
        emp: 'Murat Kaya',
        title: 'Murat Kaya – mini-job → part-time from 1 Dec',
        dueHours: 72,
        status: 'neu',
        data: [
          ['New', 'Part-time, 20 h, €1,200.00/month'],
          ['Note', 'Transition range (Midijob)'],
        ],
        history: [{ at: '08/12, 09:45', note: 'Employment change received via app' }],
      },
      {
        id: 'p-18',
        kd: 750,
        type: 'ts',
        title: 'Timesheets November – 4 employees',
        dueHours: 96,
        status: 'neu',
        data: [
          ['Month', 'November 2026'],
          ['Employees', '4'],
        ],
        history: [{ at: '07/12, 17:30', note: 'Monthly timesheets uploaded' }],
      },
    ],
    payslipsByMonth: {
      '2026-10': {
        fileName: 'Lohnabrechnungen_10-2026_Muster_Gastro.pdf',
        uploadedAt: '29/10/2026',
        journalPage: 4,
        rows: [
          {
            page: 1,
            emp: 'Emre Yılmaz',
            grossCents: 265000,
            netCents: 198730,
            payout: 'bank',
            bankLabel: 'Commerzbank ··· 0337',
            bookkeepingMatched: true,
            bookkeepingRef: '30/10 · Account 1755',
          },
          {
            page: 2,
            emp: 'Sara Ahmadi',
            grossCents: 165000,
            netCents: 124315,
            payout: 'bank',
            bankLabel: 'Sparkasse ··· 4821',
            bookkeepingMatched: true,
            bookkeepingRef: '30/10 · Account 1755',
          },
          {
            page: 3,
            emp: 'Murat Kaya',
            grossCents: 52000,
            netCents: 52000,
            payout: 'cash',
            bookkeepingMatched: true,
            bookkeepingRef: 'Cash book K-0022 · Account 1755',
          },
        ],
      },
    },
  },
};

function formatEur(cents: number): string {
  return (
    (cents / 100).toLocaleString('de-DE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) + ' €'
  );
}

function nowTimeStamp(): string {
  return new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AdminPayrollPage({
  documents = [],
  contextClientKd = null,
  onOpenClientPage,
  onOpenBookkeepingReceipt,
}: {
  documents?: DemoDocument[];
  contextClientKd?: number | null;
  onOpenClientPage?: (kd: number) => void;
  onOpenBookkeepingReceipt?: (kd: number, ref: string) => void;
}) {
  const [payrollData, setPayrollData] = useState<Record<number, PayrollClientBundle>>(INITIAL_PAYROLL);
  const [search, setSearch] = useState('');
  const [selectedKd, setSelectedKd] = useState<number | null>(contextClientKd);
  const [activeTile, setActiveTile] = useState<PayrollTileKey | null>(null);
  const [selectedEmployeeName, setSelectedEmployeeName] = useState<string | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  // Checklist Form Inputs
  const [checkedOk, setCheckedOk] = useState(false);
  const [tksDigits, setTksDigits] = useState('');
  const [persNrInput, setPersNrInput] = useState('');
  const [uploadMonth, setUploadMonth] = useState('2026-11');
  const [dragActive, setDragActive] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  // Client list sorted by urgency (immediate notification due <= 24h first)
  const clientList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return Object.values(payrollData)
      .filter(
        (c) =>
          !q ||
          String(c.kd).startsWith(q) ||
          c.clientName.toLowerCase().includes(q),
      )
      .map((c) => {
        const openItems = c.items.filter((i) => i.status !== 'done');
        const urgentImmediate = openItems.some((i) => i.type === 'sofort' && i.dueHours <= 24);
        return { ...c, openCount: openItems.length, urgentImmediate };
      })
      .sort(
        (a, b) =>
          Number(b.urgentImmediate) - Number(a.urgentImmediate) || a.kd - b.kd,
      );
  }, [payrollData, search]);

  const activeClient = selectedKd ? payrollData[selectedKd] || null : null;

  const completePayrollItem = (item: PayrollTaskItem) => {
    if (item.type === 'newEmp') {
      if (!tksDigits.trim() || !persNrInput.trim() || !checkedOk) {
        setValidationError(
          'Activity code digits 1–5, personnel number, and confirmation checkbox are required.',
        );
        return;
      }
    } else if (!checkedOk) {
      setValidationError('Please confirm the Agenda action before marking Done.');
      return;
    }

    setValidationError(null);
    const stamp = nowTimeStamp();

    setPayrollData((prev) => {
      const c = prev[item.kd];
      return {
        ...prev,
        [item.kd]: {
          ...c,
          items: c.items.map((it) =>
            it.id === item.id
              ? {
                  ...it,
                  status: 'done',
                  history: [...it.history, { at: stamp, note: 'Completed & synced to client app' }],
                }
              : it,
          ),
          employees: c.employees.map((emp) =>
            emp.name === item.emp
              ? {
                  ...emp,
                  pnr: item.type === 'newEmp' ? persNrInput.trim() : emp.pnr,
                  status: item.type === 'exit' ? 'left' : 'active',
                }
              : emp,
          ),
        },
      };
    });

    setCheckedOk(false);
    setTksDigits('');
    setPersNrInput('');
    notify('Done. Client app status updated automatically.');
  };

  const simulatePayslipPdfSplit = (fileName: string) => {
    if (!activeClient) return;
    const activeEmps = activeClient.employees.filter((e) => e.status === 'active');
    const newRows: PayslipSplitRow[] = activeEmps.map((e, idx) => ({
      page: idx + 1,
      emp: e.name,
      grossCents: 265000 - idx * 45000,
      netCents: Math.round((265000 - idx * 45000) * 0.745),
      payout: idx === 2 ? 'cash' : 'bank',
      bankLabel: idx === 2 ? undefined : 'Commerzbank ··· 0337',
      bookkeepingMatched: idx === 0,
      bookkeepingRef:
        idx === 0
          ? 'Matched · Account 1755 (from payroll automatic)'
          : 'Pending statement — matches automatically when statement arrives',
    }));

    newRows.push({
      page: activeEmps.length + 1,
      emp: '',
      grossCents: 145000,
      netCents: 112000,
      payout: 'bank',
      bankLabel: 'Sparkasse ··· 4821',
      bookkeepingMatched: false,
      bookkeepingRef: 'Assign employee to link receipt',
      unrecognized: true,
    });

    setPayrollData((prev) => ({
      ...prev,
      [activeClient.kd]: {
        ...activeClient,
        payslipsByMonth: {
          ...activeClient.payslipsByMonth,
          [uploadMonth]: {
            fileName,
            uploadedAt: new Date().toLocaleDateString('en-GB'),
            journalPage: newRows.length + 1,
            rows: newRows,
          },
        },
      },
    }));

    notify(
      `${newRows.length} pages split & stored in Drive Lohn/${uploadMonth}/. Push: “Payslips ${uploadMonth} are ready”.`,
    );
  };

  // ==================== LEVEL 0: PAYROLL CLIENT LIST ====================
  if (!activeClient) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <label className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search client: name or no."
              className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#13332B] focus:bg-white focus:outline-none"
            />
          </label>

          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-800">
            {clientList.length} payroll clients · {documents.length} portal docs
          </span>
        </div>

        {/* Mobile Cards (< md) */}
        <div className="grid grid-cols-1 gap-3 md:hidden">
          {clientList.map((c) => {
            const countBy = (types: PayrollTaskItem['type'][]) =>
              c.items.filter((i) => types.includes(i.type) && i.status !== 'done').length;
            const sofortCount = countBy(['sofort']);
            const newEmpCount = countBy(['newEmp']);
            const tsCount = countBy(['ts']);
            const existingCount = countBy(['sick', 'change', 'exit']);

            return (
              <button
                key={c.kd}
                type="button"
                onClick={() => {
                  setSelectedKd(c.kd);
                  setActiveTile(null);
                  setSelectedEmployeeName(null);
                }}
                className="w-full rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {c.urgentImmediate && (
                      <span className="h-4 w-1 rounded-full bg-rose-600" title="Urgent < 24h" />
                    )}
                    <span className="font-mono text-xs text-slate-400">#{c.kd}</span>
                    <span className="text-sm font-bold text-slate-900">{c.clientName}</span>
                  </div>
                  <ChevronRight className="size-4 text-slate-400" />
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                  {sofortCount > 0 && (
                    <span className="rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-rose-700">
                      Sofortmeldung: {sofortCount}
                    </span>
                  )}
                  {newEmpCount > 0 && (
                    <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-amber-800">
                      New emp: {newEmpCount}
                    </span>
                  )}
                  {tsCount > 0 && (
                    <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-amber-800">
                      Timesheets: {tsCount}
                    </span>
                  )}
                  {existingCount > 0 && (
                    <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-amber-800">
                      Changes: {existingCount}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Desktop Table (md+) */}
        <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/80 text-xs font-bold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">No.</th>
                <th className="px-4 py-3">Client</th>
                <th className="px-4 py-3">Immediate notif.</th>
                <th className="px-4 py-3">New employee</th>
                <th className="px-4 py-3">Timesheets</th>
                <th className="px-4 py-3">Existing emp.</th>
                <th className="px-4 py-3">Payslips</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {clientList.map((c) => {
                const countBy = (types: PayrollTaskItem['type'][]) =>
                  c.items.filter((i) => types.includes(i.type) && i.status !== 'done').length;
                const sofort = countBy(['sofort']);
                const newEmp = countBy(['newEmp']);
                const ts = countBy(['ts']);
                const existing = countBy(['sick', 'change', 'exit']);

                return (
                  <tr
                    key={c.kd}
                    onClick={() => {
                      setSelectedKd(c.kd);
                      setActiveTile(null);
                      setSelectedEmployeeName(null);
                    }}
                    className="hover:bg-slate-50 cursor-pointer transition"
                  >
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-500">{c.kd}</td>
                    <td className="px-4 py-3.5 font-bold text-slate-900">
                      <div className="flex items-center gap-2">
                        {c.urgentImmediate && (
                          <span
                            className="h-4 w-1 rounded-full bg-rose-600 shrink-0"
                            title="Urgent < 24h"
                          />
                        )}
                        <span>{c.clientName}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      {sofort > 0 ? (
                        <span className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-xs font-bold text-rose-700">
                          {sofort}
                        </span>
                      ) : (
                        <span className="text-slate-400">–</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      {newEmp > 0 ? (
                        <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                          {newEmp}
                        </span>
                      ) : (
                        <span className="text-slate-400">–</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      {ts > 0 ? (
                        <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                          {ts}
                        </span>
                      ) : (
                        <span className="text-slate-400">–</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      {existing > 0 ? (
                        <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                          {existing}
                        </span>
                      ) : (
                        <span className="text-slate-400">–</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      {c.payslipsByMonth['2026-11'] ? (
                        <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                          ✓ ready
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                          Nov missing
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Breadcrumb Header
  const renderBreadcrumb = () => (
    <div className="space-y-3">
      {contextClientKd && (
        <div className="flex items-center justify-between rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-xs text-sky-950">
          <span>
            Only for <strong>{activeClient.kd} · {activeClient.clientName}</strong>
          </span>
          {onOpenClientPage && (
            <button
              type="button"
              onClick={() => onOpenClientPage(activeClient.kd)}
              className="inline-flex items-center gap-1 font-bold text-[#1E7A4F] hover:underline cursor-pointer"
            >
              <span>Client page</span>
              <ExternalLink className="size-3" />
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs sm:text-sm shadow-2xs">
        {!contextClientKd && (
          <>
            <button
              type="button"
              onClick={() => {
                setSelectedKd(null);
                setActiveTile(null);
                setSelectedEmployeeName(null);
              }}
              className="font-bold text-[#1E7A4F] hover:underline cursor-pointer"
            >
              All clients
            </button>
            <span className="text-slate-400">›</span>
          </>
        )}
        <button
          type="button"
          onClick={() => {
            setActiveTile(null);
            setSelectedEmployeeName(null);
            setSelectedItemId(null);
            setValidationError(null);
          }}
          className="font-bold text-[#1E7A4F] hover:underline cursor-pointer"
        >
          {activeClient.kd} · {activeClient.clientName}
        </button>
        {activeTile && (
          <>
            <span className="text-slate-400">›</span>
            <button
              type="button"
              onClick={() => {
                setSelectedEmployeeName(null);
                setSelectedItemId(null);
                setValidationError(null);
              }}
              className="font-bold text-[#1E7A4F] hover:underline cursor-pointer"
            >
              {
                {
                  sofort: 'Immediate notification',
                  newEmp: 'New employee',
                  ts: 'Timesheets',
                  emps: 'Existing employees',
                  pay: 'Payslips',
                }[activeTile]
              }
            </button>
          </>
        )}
        {selectedEmployeeName && (
          <>
            <span className="text-slate-400">›</span>
            <span className="font-bold text-slate-900">{selectedEmployeeName}</span>
          </>
        )}
      </div>
    </div>
  );

  // ==================== LEVEL 1: 5 PAYROLL TILES ====================
  if (!activeTile) {
    const openBy = (types: PayrollTaskItem['type'][]) =>
      activeClient.items.filter((i) => types.includes(i.type) && i.status !== 'done');

    const tiles: {
      key: PayrollTileKey;
      icon: string;
      title: string;
      desc: string;
      openList: PayrollTaskItem[];
      customBadge?: React.ReactNode;
    }[] = [
      {
        key: 'sofort',
        icon: '⚡',
        title: 'Immediate notification',
        desc: 'Report new staff before work starts',
        openList: openBy(['sofort']),
      },
      {
        key: 'newEmp',
        icon: '👤',
        title: 'New employee',
        desc: 'Personnel form from the app',
        openList: openBy(['newEmp']),
      },
      {
        key: 'ts',
        icon: '🕒',
        title: 'Timesheets',
        desc: 'Hours of the month',
        openList: openBy(['ts']),
      },
      {
        key: 'emps',
        icon: '👥',
        title: 'Existing employees',
        desc: `${activeClient.employees.filter((e) => e.status !== 'left').length} Active`,
        openList: openBy(['sick', 'change', 'exit']),
      },
      {
        key: 'pay',
        icon: '📄',
        title: 'Payslips',
        desc: 'Upload one PDF – AI distributes',
        openList: [],
        customBadge: activeClient.payslipsByMonth['2026-11'] ? (
          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
            ✓ all receipts in bookkeeping
          </span>
        ) : (
          <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-bold text-amber-800">
            November 2026 missing
          </span>
        ),
      },
    ];

    return (
      <div className="space-y-4">
        {renderBreadcrumb()}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {tiles.map((t) => {
            const urgent = t.openList.some((i) => i.dueHours <= 24);
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setActiveTile(t.key);
                  setSelectedItemId(t.openList[0]?.id || null);
                  setCheckedOk(false);
                  setValidationError(null);
                }}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white hover:border-[#1E7A4F] hover:shadow-md p-4 text-left min-h-[155px] transition cursor-pointer shadow-2xs"
              >
                <span className="flex size-10 items-center justify-center rounded-xl bg-slate-50 border border-slate-200 text-xl">
                  {t.icon}
                </span>
                <div>
                  <div className="text-base font-bold text-slate-900">{t.title}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{t.desc}</div>
                </div>
                <div>
                  {t.customBadge ? (
                    t.customBadge
                  ) : t.openList.length > 0 ? (
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold border ${
                        urgent
                          ? 'bg-rose-50 border-rose-200 text-rose-700'
                          : 'bg-amber-50 border-amber-200 text-amber-800'
                      }`}
                    >
                      {t.openList.length} open{urgent ? ' · urgent' : ''}
                    </span>
                  ) : (
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                      ✓ nothing open
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // ==================== LEVEL 2A: PAYSLIPS AI PDF SPLIT & BOOKKEEPING LINK ====================
  if (activeTile === 'pay') {
    const monthEntries = Object.entries(activeClient.payslipsByMonth).sort(([a], [b]) =>
      b.localeCompare(a),
    );

    return (
      <div className="space-y-4">
        {toast && (
          <div className="fixed bottom-5 right-5 left-5 sm:left-auto sm:w-96 z-50 flex items-center gap-2 rounded-2xl bg-[#13332B] px-4 py-3 text-xs font-bold text-white shadow-xl">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />
            <span>{toast}</span>
          </div>
        )}

        {renderBreadcrumb()}

        {/* Upload Combined Payslips PDF Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
          <div>
            <h3 className="m-0 text-base font-bold text-slate-900">📄 Upload payslips</h3>
            <p className="m-0 mt-1 text-xs text-slate-500 leading-relaxed">
              One PDF with all payslips of the month. The AI recognises each page, assigns it to the
              employee, shows it in the app (Drive: Lohn/YYYY-MM/&lt;name&gt;.pdf) and files it as
              the receipt for the salary payment in bookkeeping (account 1755).
            </p>
          </div>

          <div className="max-w-xs">
            <label className="block text-xs font-bold text-slate-800 mb-1">Payroll month</label>
            <select
              value={uploadMonth}
              onChange={(e) => setUploadMonth(e.target.value)}
              className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-900"
            >
              <option value="2026-11">November 2026</option>
              <option value="2026-12">December 2026</option>
            </select>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const f = e.dataTransfer.files?.[0];
              if (f) simulatePayslipPdfSplit(f.name);
            }}
            className={`rounded-2xl border-2 border-dashed p-6 text-center space-y-2 transition ${
              dragActive
                ? 'border-[#1E7A4F] bg-emerald-50/50'
                : 'border-slate-200 bg-slate-50/70'
            }`}
          >
            <UploadCloud className="mx-auto size-7 text-[#1E7A4F]" />
            <div className="text-sm font-bold text-slate-900">Drop the combined PDF here</div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <label className="cursor-pointer rounded-xl bg-[#1E7A4F] hover:bg-[#17633f] px-4 py-2 text-xs font-extrabold text-white">
                Choose PDF
                <input
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) simulatePayslipPdfSplit(f.name);
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  simulatePayslipPdfSplit(`Lohnabrechnungen_${uploadMonth}_Muster_Gastro.pdf`)
                }
                className="text-xs font-bold text-[#1E7A4F] underline cursor-pointer"
              >
                Use sample PDF ({uploadMonth})
              </button>
            </div>
          </div>
        </div>

        {/* Distributed Payslips Months */}
        {monthEntries.map(([ym, bundle]) => (
          <div
            key={ym}
            className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-slate-900">
                {ym} · <span className="text-sky-700 font-mono text-xs">{bundle.fileName}</span>
              </div>
              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                {bundle.rows.length} distributed
              </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 font-bold">
                    <th className="px-3 py-2.5">Page</th>
                    <th className="px-3 py-2.5">Employee</th>
                    <th className="px-3 py-2.5 text-right">Gross</th>
                    <th className="px-3 py-2.5 text-right">Net</th>
                    <th className="px-3 py-2.5">Payout</th>
                    <th className="px-3 py-2.5">In the app</th>
                    <th className="px-3 py-2.5">Receipt in bookkeeping</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bundle.rows.map((row, rIdx) => (
                    <tr
                      key={row.page}
                      className={row.bookkeepingMatched ? 'bg-white' : 'bg-amber-50/40'}
                    >
                      <td className="px-3 py-2.5 font-mono text-slate-500">{row.page}</td>
                      <td className="px-3 py-2.5">
                        {row.unrecognized && !row.emp ? (
                          <select
                            defaultValue=""
                            onChange={(e) => {
                              const chosenEmp = e.target.value;
                              if (!chosenEmp) return;
                              setPayrollData((prev) => {
                                const c = prev[activeClient.kd];
                                const nextRows = c.payslipsByMonth[ym].rows.map((r, idx) =>
                                  idx === rIdx
                                    ? {
                                        ...r,
                                        emp: chosenEmp,
                                        unrecognized: false,
                                        bookkeepingMatched: true,
                                        bookkeepingRef: 'Matched · Account 1755 (manual assignment)',
                                      }
                                    : r,
                                );
                                return {
                                  ...prev,
                                  [activeClient.kd]: {
                                    ...c,
                                    payslipsByMonth: {
                                      ...c.payslipsByMonth,
                                      [ym]: { ...c.payslipsByMonth[ym], rows: nextRows },
                                    },
                                  },
                                };
                              });
                              notify(`Page ${row.page} assigned to ${chosenEmp}.`);
                            }}
                            className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs font-bold text-amber-900"
                          >
                            <option value="">Assign employee…</option>
                            {activeClient.employees
                              .filter((e) => e.status !== 'left')
                              .map((e) => (
                                <option key={e.name} value={e.name}>
                                  {e.name}
                                </option>
                              ))}
                          </select>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTile('emps');
                              setSelectedEmployeeName(row.emp);
                            }}
                            className="font-bold text-[#1E7A4F] underline cursor-pointer"
                          >
                            {row.emp}
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-700">
                        {formatEur(row.grossCents)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-900">
                        {formatEur(row.netCents)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">
                        {row.payout === 'cash' ? '💶 Cash' : `🏦 ${row.bankLabel}`}
                      </td>
                      <td className="px-3 py-2.5">
                        {row.emp ? (
                          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                            ✓ under employee
                          </span>
                        ) : (
                          <span className="text-slate-400">Unassigned</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {row.bookkeepingMatched ? (
                          <span className="inline-flex items-center gap-2">
                            <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-bold text-emerald-700">
                              ✓
                            </span>
                            <span className="text-slate-800">{row.bookkeepingRef}</span>
                            <button
                              type="button"
                              onClick={() =>
                                onOpenBookkeepingReceipt
                                  ? onOpenBookkeepingReceipt(activeClient.kd, row.bookkeepingRef)
                                  : notify(`Opened ${row.emp}'s receipt in Bookkeeping (highlighted).`)
                              }
                              className="text-sky-700 underline font-bold cursor-pointer"
                            >
                              view
                            </button>
                          </span>
                        ) : (
                          <span className="text-amber-800 font-semibold">
                            … {row.bookkeepingRef}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50/70">
                    <td className="px-3 py-2.5 font-mono text-slate-400">{bundle.journalPage}</td>
                    <td colSpan={6} className="px-3 py-2.5 text-slate-500">
                      Payroll journal (all employees) – not distributed, stays with FinTax
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    );
  }

  // ==================== LEVEL 2B: EXISTING EMPLOYEES TABLE & DETAIL ====================
  if (activeTile === 'emps' && !selectedEmployeeName) {
    return (
      <div className="space-y-4">
        {renderBreadcrumb()}

        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full min-w-[660px] border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/80 text-xs font-bold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3">Pers. no.</th>
                <th className="px-4 py-3">Job</th>
                <th className="px-4 py-3">Employment</th>
                <th className="px-4 py-3">Since</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Open items</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeClient.employees.map((emp) => {
                const empOpen = activeClient.items.filter(
                  (i) => i.emp === emp.name && i.status !== 'done',
                );
                const statusMap: Record<EmployeeSummary['status'], { label: string; cls: string }> = {
                  active: {
                    label: 'Active',
                    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                  },
                  review: {
                    label: 'In review',
                    cls: 'bg-amber-50 text-amber-800 border-amber-200',
                  },
                  dataMiss: {
                    label: 'Data missing',
                    cls: 'bg-rose-50 text-rose-700 border-rose-200',
                  },
                  leaving: {
                    label: 'Leaving announced',
                    cls: 'bg-amber-50 text-amber-800 border-amber-200',
                  },
                  left: { label: 'Left', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
                };

                return (
                  <tr
                    key={emp.name}
                    onClick={() => {
                      setSelectedEmployeeName(emp.name);
                      setSelectedItemId(empOpen[0]?.id || null);
                      setValidationError(null);
                    }}
                    className="hover:bg-slate-50 cursor-pointer transition"
                  >
                    <td className="px-4 py-3.5 font-bold text-slate-900">{emp.name}</td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-500">{emp.pnr}</td>
                    <td className="px-4 py-3.5 text-slate-700">{emp.job}</td>
                    <td className="px-4 py-3.5 text-slate-700">{emp.employment}</td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-500">{emp.since}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                          statusMap[emp.status].cls
                        }`}
                      >
                        {statusMap[emp.status].label}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      {empOpen.length > 0 ? (
                        <span className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                          {empOpen.map((i) => i.type).join(', ')}
                        </span>
                      ) : (
                        <span className="text-slate-400">–</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // ==================== LEVEL 3: ITEM LIST + CHECKLIST DETAIL ====================
  const scopedItems = activeClient.items.filter((item) => {
    if (selectedEmployeeName) return item.emp === selectedEmployeeName;
    if (activeTile === 'sofort') return item.type === 'sofort';
    if (activeTile === 'newEmp') return item.type === 'newEmp';
    if (activeTile === 'ts') return item.type === 'ts';
    return true;
  });

  const currentItem =
    scopedItems.find((i) => i.id === selectedItemId) || scopedItems[0] || null;

  const selectedEmpObj = selectedEmployeeName
    ? activeClient.employees.find((e) => e.name === selectedEmployeeName)
    : null;

  return (
    <div className="space-y-4">
      {toast && (
        <div className="fixed bottom-5 right-5 left-5 sm:left-auto sm:w-96 z-50 flex items-center gap-2 rounded-2xl bg-[#13332B] px-4 py-3 text-xs font-bold text-white shadow-xl">
          <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {renderBreadcrumb()}

      {selectedEmpObj && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2">
          <h3 className="m-0 text-base font-bold text-slate-900">{selectedEmpObj.name}</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-slate-400 block">Pers. no.</span>
              <strong className="font-mono text-slate-900">{selectedEmpObj.pnr}</strong>
            </div>
            <div>
              <span className="text-slate-400 block">Job</span>
              <strong className="text-slate-900">{selectedEmpObj.job}</strong>
            </div>
            <div>
              <span className="text-slate-400 block">Employment</span>
              <strong className="text-slate-900">{selectedEmpObj.employment}</strong>
            </div>
            <div>
              <span className="text-slate-400 block">Since</span>
              <strong className="text-slate-900">{selectedEmpObj.since}</strong>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
        {/* Left List */}
        <div
          className={`${
            mobileDetailOpen ? 'hidden lg:block' : 'block'
          } lg:col-span-5 rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-xs overflow-hidden`}
        >
          {scopedItems.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">No open items.</div>
          ) : (
            scopedItems.map((it) => {
              const active = currentItem?.id === it.id;
              const isUrgent = it.status !== 'done' && it.dueHours <= 24;
              return (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => {
                    setSelectedItemId(it.id);
                    setCheckedOk(false);
                    setValidationError(null);
                    setMobileDetailOpen(true);
                  }}
                  className={`w-full p-3.5 text-left transition flex items-stretch gap-3 cursor-pointer ${
                    active ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`w-1 shrink-0 rounded-full ${
                      it.status === 'done'
                        ? 'bg-emerald-500'
                        : isUrgent
                          ? 'bg-rose-600'
                          : 'bg-amber-500'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                      {it.title}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {it.status === 'done' ? 'Done' : `${it.dueHours} h left`}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 self-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                      it.status === 'done'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-sky-50 border-sky-200 text-sky-800'
                    }`}
                  >
                    {it.status === 'done' ? 'Done' : 'New'}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Right Detail & Checklist */}
        <div
          className={`${
            mobileDetailOpen ? 'block' : 'hidden lg:block'
          } lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-4`}
        >
          <div className="lg:hidden">
            <button
              type="button"
              onClick={() => setMobileDetailOpen(false)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800"
            >
              <ArrowLeft className="size-3.5" />
              <span>Back to items</span>
            </button>
          </div>

          {!currentItem ? (
            <div className="p-6 text-center text-xs text-slate-500">Select an item.</div>
          ) : (
            <>
              <h3 className="m-0 text-base sm:text-lg font-bold text-slate-900">
                {currentItem.title}
              </h3>

              <div className="rounded-xl border border-slate-200 bg-slate-50/50 divide-y divide-slate-200/70 px-4">
                {currentItem.data.map(([k, v], i) => (
                  <div key={i} className="flex justify-between gap-4 py-2 text-xs">
                    <span className="text-slate-500 font-medium">{k}</span>
                    <span className="font-bold text-slate-900 text-right">{v}</span>
                  </div>
                ))}
              </div>

              {currentItem.calc && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Calculated by the app
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 divide-y divide-slate-200/70 px-4">
                    {currentItem.calc.map(([k, v], i) => (
                      <div key={i} className="flex justify-between gap-4 py-2 text-xs">
                        <span className="text-slate-500 font-medium">{k}</span>
                        <span className="font-mono font-bold text-[#1E7A4F]">{v}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {validationError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                  {validationError}
                </div>
              )}

              {currentItem.status === 'done' ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-900">
                  ✓ Completed and synced with client app.
                </div>
              ) : (
                <div className="space-y-3 border-t border-slate-100 pt-3 text-xs">
                  {currentItem.type === 'sofort' && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 font-semibold text-rose-800">
                      Transmit in Agenda before work starts.
                    </div>
                  )}

                  {currentItem.type === 'newEmp' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-slate-800 mb-1">
                          Activity code digits 1–5 (Agenda) *
                        </label>
                        <input
                          type="text"
                          maxLength={5}
                          value={tksDigits}
                          onChange={(e) => setTksDigits(e.target.value)}
                          placeholder="63302"
                          className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-800 mb-1">
                          Personnel no. in Agenda *
                        </label>
                        <input
                          type="text"
                          value={persNrInput}
                          onChange={(e) => setPersNrInput(e.target.value)}
                          placeholder="1005"
                          className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-slate-900"
                        />
                      </div>
                    </div>
                  )}

                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checkedOk}
                      onChange={(e) => setCheckedOk(e.target.checked)}
                      className="size-4 accent-[#1E7A4F]"
                    />
                    <span className="font-semibold text-slate-800">
                      {currentItem.type === 'sofort' &&
                        'Immediate notification sent via Agenda'}
                      {currentItem.type === 'newEmp' && 'Set up in Agenda and registered'}
                      {currentItem.type === 'ts' && 'Hours entered in Agenda'}
                      {currentItem.type === 'sick' && 'eAU retrieved and entered in Agenda'}
                      {currentItem.type === 'change' &&
                        'Changed in Agenda, notifications created'}
                      {currentItem.type === 'exit' &&
                        'Deregistration created, remaining leave included'}
                    </span>
                  </label>

                  <button
                    type="button"
                    onClick={() => completePayrollItem(currentItem)}
                    className="min-h-[40px] rounded-xl bg-[#1E7A4F] hover:bg-[#17633f] px-4 text-xs font-extrabold text-white shadow-xs cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              )}

              {/* Audit Log */}
              <div className="space-y-2 border-t border-slate-100 pt-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  History
                </div>
                <div className="border-l-2 border-slate-200 ml-1.5 pl-4 space-y-1.5">
                  {currentItem.history.map((h, idx) => (
                    <div key={idx} className="relative text-xs">
                      <span className="absolute -left-[21px] top-1 size-2 rounded-full bg-[#1E7A4F]" />
                      <span className="text-slate-400 mr-2">{h.at}</span>
                      <span className="text-slate-700">{h.note}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}