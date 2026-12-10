'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Lock,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { ensureLiveEventsConnected } from '@/services/liveEvents';
import {
  fetchAdminMoneyClients,
  fetchAdminClientMoneyDetail,
} from '@/services/moneyTracking';
import type { DemoDocument } from '../../../../shared/demoWorkflow';
import {
  PORTAL_SYNC_EVENT,
  pushAdminQuery,
  readClientSubmissions,
} from '../../../../shared/portalSync';

interface BankTx {
  id: string;
  date: string;
  text: string;
  amountCents: number;
  skr: number;
  salEmployee?: string;
  noReceiptNeeded?: boolean;
  asked?: boolean;
}

interface BankReceipt {
  id: string;
  name: string;
  date: string;
  counterparty: string;
  amountCents: number | null;
  skr: number | null;
  status: 'ok' | 'unread' | 'nomatch' | 'amount';
  matchedTxIndex: number | null;
  source?: 'lohn' | 'app';
  asked?: boolean;
}

interface BankMonthData {
  stmtFile: string | null;
  transactions: BankTx[];
  receipts: BankReceipt[];
}

interface BankAccountRecord {
  id: string;
  bank: string;
  last4: string;
  skr: string;
  months: Record<string, BankMonthData>;
}

interface CashEntry {
  id: string;
  no: string;
  date: string;
  text: string;
  amountCents: number;
  skr: number;
  src: 'app' | 'upload';
  receiptName: string | null;
  status: 'ok' | 'missing' | 'unread';
  salEmployee?: string;
  fromPayroll?: boolean;
  noReceiptNeeded?: boolean;
  asked?: boolean;
}

interface ClientBookkeepingBundle {
  kd: number;
  clientFolder: string;
  clientName: string;
  bankAccounts: BankAccountRecord[];
  cash: {
    balanceCents: number;
    months: Record<string, { src: 'app' | 'upload'; entries: CashEntry[] }>;
  } | null;
}

const INITIAL_FIBU_DATA: Record<number, ClientBookkeepingBundle> = {
  750: {
    kd: 750,
    clientFolder: '07_002_haris',
    clientName: 'Muster Gastro GmbH',
    bankAccounts: [
      {
        id: 'sp-4821',
        bank: 'Sparkasse',
        last4: '4821',
        skr: '1200',
        months: {
          '2026-11': { stmtFile: null, transactions: [], receipts: [] },
          '2026-10': {
            stmtFile: 'Auszug_10-2026.pdf',
            transactions: [
              { id: 't1', date: '2026-10-02', text: 'Metro Cash & Carry', amountCents: -8420, skr: 3400 },
              { id: 't2', date: '2026-10-08', text: 'Telekom', amountCents: -5990, skr: 4920 },
              { id: 't3', date: '2026-10-14', text: 'Kunde Catering Müller', amountCents: 48000, skr: 8400 },
              { id: 't4', date: '2026-10-23', text: 'Miete Hausverwaltung', amountCents: -165000, skr: 4210 },
              { id: 't5', date: '2026-10-30', text: 'Lohn Sara Ahmadi', amountCents: -124315, skr: 1755, salEmployee: 'Sara Ahmadi' },
            ],
            receipts: [
              { id: 'r1', name: 'Beleg_Metro_02.pdf', date: '2026-10-02', counterparty: 'Metro Cash & Carry', amountCents: -8420, skr: 3400, status: 'ok', matchedTxIndex: 0 },
              { id: 'r2', name: 'Beleg_Telekom_08.pdf', date: '2026-10-08', counterparty: 'Telekom', amountCents: -5990, skr: 4920, status: 'ok', matchedTxIndex: 1 },
              { id: 'r3', name: 'Rechnung_Mueller_14.pdf', date: '2026-10-14', counterparty: 'Kunde Catering Müller', amountCents: 48000, skr: 8400, status: 'ok', matchedTxIndex: 2 },
              { id: 'r4', name: 'Beleg_Hausverwaltung.pdf', date: '2026-10-23', counterparty: 'Miete Hausverwaltung', amountCents: -150000, skr: 4210, status: 'amount', matchedTxIndex: 3 },
              { id: 'r5', name: 'Lohnabrechnung_Ahmadi_10-2026.pdf', date: '2026-10-30', counterparty: 'Sara Ahmadi', amountCents: -124315, skr: 1755, status: 'ok', matchedTxIndex: 4, source: 'lohn' },
            ],
          },
        },
      },
      {
        id: 'cb-0337',
        bank: 'Commerzbank',
        last4: '0337',
        skr: '1210',
        months: {
          '2026-11': {
            stmtFile: 'Auszug_11-2026.pdf',
            transactions: [
              { id: 'c1', date: '2026-11-05', text: 'Stadtwerke Hanau', amountCents: -21450, skr: 4240 },
              { id: 'c2', date: '2026-11-18', text: 'Kontoführung Entgelt', amountCents: -1490, skr: 4970 },
              { id: 'c3', date: '2026-11-30', text: 'Lohn Emre Yılmaz', amountCents: -198730, skr: 1755, salEmployee: 'Emre Yılmaz' },
            ],
            receipts: [
              { id: 'cr1', name: 'Beleg_Stadtwerke_05.pdf', date: '2026-11-05', counterparty: 'Stadtwerke Hanau', amountCents: -21450, skr: 4240, status: 'ok', matchedTxIndex: 0 },
            ],
          },
        },
      },
    ],
    cash: {
      balanceCents: 2543,
      months: {
        '2026-11': {
          src: 'app',
          entries: [
            { id: 'k1', no: 'K-0001', date: '2026-11-03', text: 'Tageseinnahmen', amountCents: 31000, skr: 8400, src: 'app', receiptName: 'Z-Bericht_03.pdf', status: 'ok' },
            { id: 'k2', no: 'K-0002', date: '2026-11-12', text: 'Metro Einkauf', amountCents: -6420, skr: 3400, src: 'app', receiptName: null, status: 'missing' },
            { id: 'k3', no: 'K-0003', date: '2026-11-30', text: 'Lohn bar Murat Kaya', amountCents: -53800, skr: 1755, src: 'app', receiptName: null, status: 'missing', salEmployee: 'Murat Kaya' },
          ],
        },
      },
    },
  },
  756: {
    kd: 756,
    clientFolder: '07_006_brandt',
    clientName: 'Elektro Brandt',
    bankAccounts: [
      {
        id: 'sp-7742',
        bank: 'Sparkasse',
        last4: '7742',
        skr: '1200',
        months: {
          '2026-11': {
            stmtFile: 'Auszug_11-2026.pdf',
            transactions: [
              { id: 'eb1', date: '2026-11-10', text: 'Großhandel Elektro', amountCents: -42000, skr: 3400 },
            ],
            receipts: [],
          },
        },
      },
    ],
    cash: {
      balanceCents: 18210,
      months: {
        '2026-11': {
          src: 'upload',
          entries: [
            { id: 'ebk1', no: 'K-0001', date: '2026-11-14', text: 'Büromaterial', amountCents: -1950, skr: 4930, src: 'upload', receiptName: null, status: 'missing' },
          ],
        },
      },
    },
  },
  752: {
    kd: 752,
    clientFolder: '07_005_weber',
    clientName: 'Bau & Fassade Weber GmbH',
    bankAccounts: [
      {
        id: 'vb-1180',
        bank: 'Volksbank',
        last4: '1180',
        skr: '1200',
        months: {
          '2026-11': {
            stmtFile: 'Auszug_11-2026.pdf',
            transactions: [
              { id: 'wb1', date: '2026-11-11', text: 'Baustoffe Rhein-Main', amountCents: -89000, skr: 3400 },
            ],
            receipts: [
              { id: 'wbr1', name: 'Rechnung_Baustoffe.pdf', date: '2026-11-11', counterparty: 'Baustoffe Rhein-Main', amountCents: -89000, skr: 3400, status: 'ok', matchedTxIndex: 0 },
            ],
          },
        },
      },
    ],
    cash: null,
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

function formatSignedEur(cents: number): string {
  const sign = cents > 0 ? '+' : '−';
  return `${sign}${formatEur(Math.abs(cents))}`;
}

function monthTitle(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

function countBankMonthOpen(m: BankMonthData): number {
  if (!m.stmtFile) return 1;
  const matchedIndices = new Set(
    m.receipts.filter((r) => r.matchedTxIndex !== null).map((r) => r.matchedTxIndex),
  );
  const missingTx = m.transactions.filter(
    (tx, idx) => !matchedIndices.has(idx) && !tx.noReceiptNeeded && !tx.salEmployee,
  ).length;
  const problemReceipts = m.receipts.filter((r) => r.status !== 'ok').length;
  return missingTx + problemReceipts;
}

function countCashMonthOpen(entries: CashEntry[]): number {
  return entries.filter(
    (e) => e.status !== 'ok' && !e.noReceiptNeeded && !(e.salEmployee && e.status === 'missing'),
  ).length;
}

export default function AdminBookkeepingPage({
  documents = [],
  initialKd = null,
}: {
  documents?: DemoDocument[];
  initialKd?: number | null;
}) {
  const [data, setData] = useState<Record<number, ClientBookkeepingBundle>>({});
  const [loadingClients, setLoadingClients] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedKd, setSelectedKd] = useState<number | null>(initialKd);
  const [area, setArea] = useState<'bank' | 'kasse' | null>(null);
  const [accountIndex, setAccountIndex] = useState<number | null>(null);
  const [subTab, setSubTab] = useState<'stmt' | 'rec'>('stmt');
  const [expandedMonths, setExpandedMonths] = useState<Record<string, boolean>>({
    'sp-4821|2026-10': true,
    'cb-0337|2026-11': true,
  });
  const [highlightedReceiptId, setHighlightedReceiptId] = useState<string | null>(null);
  const [exportedCsv, setExportedCsv] = useState<Record<string, boolean>>({});
  const [previewModal, setPreviewModal] = useState<{
    name: string;
    aiSummary: string;
    ok: boolean;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [portalFibuSubsCount, setPortalFibuSubsCount] = useState(0);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  useEffect(() => {
    const refreshPortalCount = () => {
      const count = readClientSubmissions().filter(
        (s) => s.area === 'fibu' && s.status === 'new',
      ).length;
      setPortalFibuSubsCount(count);
    };
    ensureLiveEventsConnected();
    refreshPortalCount();
    window.addEventListener(PORTAL_SYNC_EVENT, refreshPortalCount);
    window.addEventListener('storage', refreshPortalCount);
    return () => {
      window.removeEventListener(PORTAL_SYNC_EVENT, refreshPortalCount);
      window.removeEventListener('storage', refreshPortalCount);
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoadingClients(true);
    fetchAdminMoneyClients()
      .then((clients) => {
        if (!active) return;
        const next: Record<number, ClientBookkeepingBundle> = {};
        clients.forEach((c, idx) => {
          const parsedKd = Number.parseInt(String(c.client_id || '').replace(/\D+/g, ''), 10);
          const kd = Number.isFinite(parsedKd) && parsedKd > 0 ? parsedKd : 1000 + idx;
          next[kd] = {
            kd,
            clientFolder: c.client_id,
            clientName: c.company_name || c.client_id,
            bankAccounts: [],
            cash: null,
          };
        });
        setData(next);
      })
      .catch(() => {
        if (active) setData({});
      })
      .finally(() => {
        if (active) setLoadingClients(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedKd) return;
    const bundle = data[selectedKd];
    if (!bundle) return;
    let active = true;
    fetchAdminClientMoneyDetail(bundle.clientFolder)
      .then((detail) => {
        if (!active) return;
        const bankMap = new Map<string, BankAccountRecord>();
        const cashMonths: Record<string, { src: 'app' | 'upload'; entries: CashEntry[] }> = {};
        let cashBalanceCents = 0;

        for (const stmt of detail.statements) {
          const monthKey = stmt.month || '2026-01';
          const stmtTxs = detail.transactions.filter((tx) => tx.statement_id === stmt.id);

          if (stmt.type === 'cash') {
            const closing = Math.round(Number.parseFloat(stmt.closing_balance || '0') * 100);
            if (Number.isFinite(closing)) cashBalanceCents = closing;
            const entries: CashEntry[] = stmtTxs.map((tx, idx) => {
              const inCents = Math.round(Number.parseFloat(tx.amount_in || '0') * 100);
              const outCents = Math.round(Number.parseFloat(tx.amount_out || '0') * 100);
              const amountCents = inCents > 0 ? inCents : -Math.abs(outCents);
              const isExplained = Boolean((tx as { explained?: boolean }).explained);
              const status: CashEntry['status'] =
                tx.status === 'matched' || isExplained
                  ? 'ok'
                  : tx.status === 'partial'
                    ? 'unread'
                    : 'missing';
              return {
                id: tx.id,
                no: `K-${idx + 1}`,
                date: tx.date || '',
                text: tx.description || tx.counterparty || 'Cash entry',
                amountCents,
                skr: 4980,
                src: stmt.source === 'manual' ? 'app' : 'upload',
                receiptName: tx.linked_documents?.[0]?.filename || null,
                status,
                noReceiptNeeded: isExplained,
              };
            });
            cashMonths[monthKey] = {
              src: stmt.source === 'manual' ? 'app' : 'upload',
              entries,
            };
          } else {
            const accId = stmt.account_id || stmt.iban || stmt.id;
            if (!bankMap.has(accId)) {
              const last4 = (stmt.iban || stmt.account_no || '0000').slice(-4);
              bankMap.set(accId, {
                id: accId,
                bank: stmt.bank_name || 'Bank Account',
                last4,
                skr: '1200',
                months: {},
              });
            }
            const acc = bankMap.get(accId)!;
            const transactions: BankTx[] = [];
            const receipts: BankReceipt[] = [];
            stmtTxs.forEach((tx, idx) => {
              const inCents = Math.round(Number.parseFloat(tx.amount_in || '0') * 100);
              const outCents = Math.round(Number.parseFloat(tx.amount_out || '0') * 100);
              const amountCents = inCents > 0 ? inCents : -Math.abs(outCents);
              transactions.push({
                id: tx.id,
                date: tx.date || '',
                text: tx.description || tx.counterparty || 'Transaction',
                amountCents,
                skr: 4980,
                noReceiptNeeded: Boolean((tx as { explained?: boolean }).explained),
              });
              const doc = tx.linked_documents?.[0];
              if (doc) {
                const docStatus: BankReceipt['status'] =
                  tx.status === 'matched'
                    ? 'ok'
                    : tx.status === 'partial'
                      ? 'amount'
                      : 'nomatch';
                receipts.push({
                  id: doc.document_id || tx.id,
                  name: doc.filename,
                  date: doc.date || tx.date || '',
                  counterparty: doc.vendor || tx.counterparty || '',
                  amountCents: Math.round(Number.parseFloat(doc.matched_amount || '0') * 100),
                  skr: 4980,
                  status: docStatus,
                  matchedTxIndex: idx,
                  source: 'app',
                });
              }
            });
            acc.months[monthKey] = {
              stmtFile: stmt.filename || null,
              transactions,
              receipts,
            };
          }
        }

        setData((prev) => ({
          ...prev,
          [selectedKd]: {
            ...bundle,
            bankAccounts: Array.from(bankMap.values()),
            cash: Object.keys(cashMonths).length > 0 ? { balanceCents: cashBalanceCents, months: cashMonths } : null,
          },
        }));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [selectedKd]);

  // Master Client List sorted by total open items descending
  const clientSummaryList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return Object.values(data)
      .filter((c) => !q || String(c.kd).startsWith(q) || c.clientName.toLowerCase().includes(q))
      .map((c) => {
        const bankOpen = c.bankAccounts.reduce(
          (sum, acc) =>
            sum + Object.values(acc.months).reduce((mSum, m) => mSum + countBankMonthOpen(m), 0),
          0,
        );
        const cashOpen = c.cash
          ? Object.values(c.cash.months).reduce((sum, m) => sum + countCashMonthOpen(m.entries), 0)
          : 0;
        return { ...c, bankOpen, cashOpen, totalOpen: bankOpen + cashOpen };
      })
      .sort((a, b) => b.totalOpen - a.totalOpen || a.kd - b.kd);
  }, [data, search]);

  const activeClient = selectedKd ? data[selectedKd] || null : null;

  // ==================== LEVEL 0: CLIENT OVERVIEW TABLE & MOBILE CARDS ====================
  if (!activeClient) {
    const totalOpenAll = clientSummaryList.reduce((sum, c) => sum + c.totalOpen, 0);

    return (
      <div className="space-y-4">
        {/* Top Search & Live Portal Sync Pill */}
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

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-rose-50 border border-rose-200 px-3 py-1 font-bold text-rose-700">
              {totalOpenAll} open bookkeeping items
            </span>
            {portalFibuSubsCount > 0 && (
              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 font-bold text-emerald-800">
                +{portalFibuSubsCount} new app uploads
              </span>
            )}
          </div>
        </div>

        {/* Mobile Cards (< md) */}
        <div className="grid grid-cols-1 gap-3 md:hidden">
          {clientSummaryList.map((row) => (
            <button
              key={row.kd}
              type="button"
              onClick={() => {
                setSelectedKd(row.kd);
                setArea(null);
                setAccountIndex(null);
              }}
              className="w-full rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-mono text-xs text-slate-400 mr-1.5">#{row.kd}</span>
                  <span className="text-sm font-bold text-slate-900">{row.clientName}</span>
                </div>
                <ChevronRight className="size-4 text-slate-400" />
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span
                  className={`rounded-md px-2 py-0.5 font-bold ${
                    row.bankOpen > 0
                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  }`}
                >
                  Bank: {row.bankOpen > 0 ? `${row.bankOpen} open` : '✓'}
                </span>
                {row.cash && (
                  <span
                    className={`rounded-md px-2 py-0.5 font-bold ${
                      row.cashOpen > 0
                        ? 'bg-rose-50 text-rose-700 border border-rose-200'
                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    }`}
                  >
                    Cash: {row.cashOpen > 0 ? `${row.cashOpen} open` : '✓'}
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>

        {/* Desktop Table (md+) */}
        <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full min-w-[560px] border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/80 text-xs font-bold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">No.</th>
                <th className="px-4 py-3">Client</th>
                <th className="px-4 py-3">Bank</th>
                <th className="px-4 py-3">Cash</th>
                <th className="px-4 py-3">Open total</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {clientSummaryList.map((row) => (
                <tr
                  key={row.kd}
                  onClick={() => {
                    setSelectedKd(row.kd);
                    setArea(null);
                    setAccountIndex(null);
                  }}
                  className="hover:bg-slate-50 cursor-pointer transition"
                >
                  <td className="px-4 py-3.5 font-mono text-xs text-slate-500">{row.kd}</td>
                  <td className="px-4 py-3.5 font-bold text-slate-900">{row.clientName}</td>
                  <td className="px-4 py-3.5">
                    {row.bankOpen > 0 ? (
                      <span className="inline-flex rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-xs font-bold text-rose-700">
                        {row.bankOpen}
                      </span>
                    ) : (
                      <span className="inline-flex rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                        ✓
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    {!row.cash ? (
                      <span className="text-slate-400">–</span>
                    ) : row.cashOpen > 0 ? (
                      <span className="inline-flex rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-xs font-bold text-rose-700">
                        {row.cashOpen}
                      </span>
                    ) : (
                      <span className="inline-flex rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                        ✓
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 font-bold text-slate-900">
                    {row.totalOpen > 0 ? row.totalOpen : '–'}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700">
                      Open →
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Breadcrumb Bar
  const renderBreadcrumb = () => (
    <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs sm:text-sm shadow-2xs">
      <button
        type="button"
        onClick={() => {
          setSelectedKd(null);
          setArea(null);
          setAccountIndex(null);
        }}
        className="font-bold text-[#1E7A4F] hover:underline cursor-pointer"
      >
        All clients
      </button>
      <span className="text-slate-400">›</span>
      <button
        type="button"
        onClick={() => {
          setArea(null);
          setAccountIndex(null);
        }}
        className="font-bold text-[#1E7A4F] hover:underline cursor-pointer"
      >
        {activeClient.kd} · {activeClient.clientName}
      </button>
      {area && (
        <>
          <span className="text-slate-400">›</span>
          <button
            type="button"
            onClick={() => setAccountIndex(null)}
            className="font-bold text-[#1E7A4F] hover:underline cursor-pointer"
          >
            {area === 'bank' ? 'Bank' : 'Cash'}
          </button>
        </>
      )}
      {area === 'bank' && accountIndex !== null && activeClient.bankAccounts[accountIndex] && (
        <>
          <span className="text-slate-400">›</span>
          <span className="font-bold text-slate-900">
            {activeClient.bankAccounts[accountIndex].bank} ···{' '}
            {activeClient.bankAccounts[accountIndex].last4}
          </span>
        </>
      )}
    </div>
  );

  // ==================== LEVEL 1: BANK & CASH TILES ====================
  if (!area) {
    const bankOpen = activeClient.bankAccounts.reduce(
      (sum, acc) =>
        sum + Object.values(acc.months).reduce((mSum, m) => mSum + countBankMonthOpen(m), 0),
      0,
    );
    const cashOpen = activeClient.cash
      ? Object.values(activeClient.cash.months).reduce(
          (sum, m) => sum + countCashMonthOpen(m.entries),
          0,
        )
      : 0;

    return (
      <div className="space-y-4">
        {renderBreadcrumb()}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
          <button
            type="button"
            onClick={() => {
              setArea('bank');
              setAccountIndex(null);
            }}
            className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white hover:border-sky-500 hover:shadow-md p-5 text-left min-h-[155px] transition cursor-pointer shadow-2xs"
          >
            <span className="flex size-11 items-center justify-center rounded-xl bg-sky-50 text-sky-700 border border-sky-200">
              <Building2 className="size-6" />
            </span>
            <div>
              <div className="text-lg font-bold text-slate-900">Bank</div>
              <div className="text-xs text-slate-500 mt-0.5">
                {activeClient.bankAccounts.length} accounts
              </div>
            </div>
            <div>
              {bankOpen > 0 ? (
                <span className="rounded-full bg-rose-50 border border-rose-200 px-3 py-0.5 text-xs font-bold text-rose-700">
                  {bankOpen} open
                </span>
              ) : (
                <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-0.5 text-xs font-bold text-emerald-700">
                  ✓ all fine
                </span>
              )}
            </div>
          </button>

          <button
            type="button"
            disabled={!activeClient.cash}
            onClick={() => {
              setArea('kasse');
              setSubTab('stmt');
            }}
            className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white hover:border-emerald-500 hover:shadow-md disabled:opacity-50 p-5 text-left min-h-[155px] transition cursor-pointer shadow-2xs"
          >
            <span className="flex size-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
              <Banknote className="size-6" />
            </span>
            <div>
              <div className="text-lg font-bold text-slate-900">Cash</div>
              <div className="text-xs text-slate-500 mt-0.5">
                {activeClient.cash
                  ? `Balance ${formatEur(activeClient.cash.balanceCents)}`
                  : 'No cash book for this client'}
              </div>
            </div>
            {activeClient.cash && (
              <div>
                {cashOpen > 0 ? (
                  <span className="rounded-full bg-rose-50 border border-rose-200 px-3 py-0.5 text-xs font-bold text-rose-700">
                    {cashOpen} open
                  </span>
                ) : (
                  <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-0.5 text-xs font-bold text-emerald-700">
                    ✓ all fine
                  </span>
                )}
              </div>
            )}
          </button>
        </div>
      </div>
    );
  }

  // ==================== LEVEL 2A: BANK ACCOUNT LIST ====================
  if (area === 'bank' && accountIndex === null) {
    return (
      <div className="space-y-4">
        {renderBreadcrumb()}

        <div className="space-y-2.5 max-w-2xl">
          {activeClient.bankAccounts.map((acc, idx) => {
            const open = Object.values(acc.months).reduce(
              (sum, m) => sum + countBankMonthOpen(m),
              0,
            );
            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => {
                  setAccountIndex(idx);
                  setSubTab('stmt');
                }}
                className="w-full flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white hover:border-sky-500 hover:shadow-sm p-4 text-left transition cursor-pointer shadow-2xs"
              >
                <div className="flex items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-sky-50 text-sky-700 border border-sky-200">
                    <Building2 className="size-5" />
                  </span>
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {acc.bank} ··· {acc.last4}
                    </div>
                    <div className="text-xs text-slate-500">SKR03 {acc.skr}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  {open > 0 ? (
                    <span className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-xs font-bold text-rose-700">
                      {open} open
                    </span>
                  ) : (
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                      ✓ all fine
                    </span>
                  )}
                  <ChevronRight className="size-4 text-slate-400" />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // ==================== LEVEL 3A: BANK STATEMENTS | RECEIPTS DRILL-DOWN ====================
  if (area === 'bank' && accountIndex !== null) {
    const account = activeClient.bankAccounts[accountIndex];
    const monthKeys = Object.keys(account.months).sort().reverse();

    const mutateBankMonth = (ym: string, updater: (m: BankMonthData) => BankMonthData) => {
      setData((prev) => {
        const client = prev[activeClient.kd];
        const nextAccounts = client.bankAccounts.map((acc, idx) =>
          idx === accountIndex
            ? { ...acc, months: { ...acc.months, [ym]: updater(acc.months[ym]) } }
            : acc,
        );
        return { ...prev, [activeClient.kd]: { ...client, bankAccounts: nextAccounts } };
      });
    };

    return (
      <div className="space-y-4">
        {toast && (
          <div className="fixed bottom-5 right-5 left-5 sm:left-auto sm:w-96 z-50 flex items-center gap-2 rounded-2xl bg-[#13332B] px-4 py-3 text-xs font-bold text-white shadow-xl">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />
            <span>{toast}</span>
          </div>
        )}

        {renderBreadcrumb()}

        {/* Tabs: Statements | Receipts + Admin Edit/Delete Account */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-bold shadow-2xs">
            <button
              type="button"
              onClick={() => setSubTab('stmt')}
              className={`min-h-[36px] rounded-lg px-4 transition ${
                subTab === 'stmt' ? 'bg-[#13332B] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Statements
            </button>
            <button
              type="button"
              onClick={() => setSubTab('rec')}
              className={`min-h-[36px] rounded-lg px-4 transition ${
                subTab === 'rec' ? 'bg-[#13332B] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Receipts
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              notify('Admin function (password-protected in production): edit or delete bank account.')
            }
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 text-xs font-semibold text-slate-600"
          >
            <Lock className="size-3.5" />
            <span>Edit / delete account (admin)</span>
          </button>
        </div>

        {/* Collapsible Months Accordion */}
        <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-xs overflow-hidden">
          {monthKeys.map((ym) => {
            const m = account.months[ym];
            const openCount = countBankMonthOpen(m);
            const expKey = `${account.id}|${ym}`;
            const isOpen = Boolean(expandedMonths[expKey]);
            const csvKey = `${activeClient.kd}|${account.id}|${ym}`;
            const isCsvDone = Boolean(exportedCsv[csvKey]);

            return (
              <div key={ym}>
                <button
                  type="button"
                  onClick={() =>
                    setExpandedMonths((prev) => ({ ...prev, [expKey]: !prev[expKey] }))
                  }
                  className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-slate-50 transition cursor-pointer"
                >
                  <span className="text-sm font-bold text-slate-900">{monthTitle(ym)}</span>
                  <div className="flex items-center gap-2">
                    {isCsvDone ? (
                      <span className="rounded-full bg-sky-50 border border-sky-200 px-2.5 py-0.5 text-xs font-bold text-sky-800">
                        CSV generated
                      </span>
                    ) : !m.stmtFile ? (
                      <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                        Statement missing
                      </span>
                    ) : openCount > 0 ? (
                      <span className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-xs font-bold text-rose-700">
                        {openCount} open
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                        ✓ complete
                      </span>
                    )}
                    <ChevronDown
                      className={`size-4 text-slate-400 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                </button>

                {isOpen && (
                  <div className="px-4 pb-4 pt-1 space-y-4 border-t border-slate-100 bg-slate-50/40">
                    {subTab === 'stmt' ? (
                      !m.stmtFile ? (
                        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                          Statement missing for {monthTitle(ym)}.
                        </div>
                      ) : (
                        <>
                          {/* Top Statement PDF Link */}
                          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs">
                            <span className="text-slate-500 font-medium">Statement:</span>
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewModal({
                                  name: m.stmtFile!,
                                  aiSummary: `${m.transactions.length} transactions extracted from ${m.stmtFile}`,
                                  ok: true,
                                })
                              }
                              className="font-bold text-sky-700 underline cursor-pointer"
                            >
                              📄 {m.stmtFile}
                            </button>
                          </div>

                          {/* AI Analysis Transaction Rows */}
                          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                            <table className="w-full min-w-[620px] border-collapse text-left text-xs">
                              <thead>
                                <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 font-bold">
                                  <th className="px-3 py-2.5">Date</th>
                                  <th className="px-3 py-2.5">Text</th>
                                  <th className="px-3 py-2.5 text-right">Amount</th>
                                  <th className="px-3 py-2.5 text-right">Receipt / status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {m.transactions.map((tx, txIdx) => {
                                  const linkedRec = m.receipts.find(
                                    (r) => r.matchedTxIndex === txIdx,
                                  );
                                  const isGood =
                                    (linkedRec && linkedRec.status === 'ok') ||
                                    Boolean(tx.noReceiptNeeded);

                                  return (
                                    <tr
                                      key={tx.id}
                                      className={isGood ? 'bg-white' : 'bg-rose-50/50'}
                                    >
                                      <td className="px-3 py-2.5 font-mono text-slate-500">
                                        {tx.date.slice(5)}
                                      </td>
                                      <td className="px-3 py-2.5 font-semibold text-slate-900">
                                        {tx.text}
                                      </td>
                                      <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-900">
                                        {formatSignedEur(tx.amountCents)}
                                      </td>
                                      <td className="px-3 py-2.5 text-right space-x-2 whitespace-nowrap">
                                        {linkedRec && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setSubTab('rec');
                                              setHighlightedReceiptId(linkedRec.id);
                                              setTimeout(() => setHighlightedReceiptId(null), 3500);
                                            }}
                                            className="text-sky-700 underline font-semibold cursor-pointer"
                                          >
                                            📄 {linkedRec.name}
                                          </button>
                                        )}

                                        {isGood ? (
                                          <>
                                            <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-bold text-emerald-700">
                                              ✓
                                            </span>
                                            {linkedRec?.source === 'lohn' && (
                                              <span className="text-[11px] text-slate-500">
                                                from payroll (automatic)
                                              </span>
                                            )}
                                            {tx.noReceiptNeeded && (
                                              <span className="text-[11px] text-slate-500">
                                                no receipt needed
                                              </span>
                                            )}
                                          </>
                                        ) : tx.salEmployee && !linkedRec ? (
                                          <span className="rounded-md bg-sky-50 border border-sky-200 px-2 py-0.5 font-semibold text-sky-800">
                                            Payslip follows from payroll
                                          </span>
                                        ) : tx.asked ? (
                                          <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 font-bold text-amber-800">
                                            requested
                                          </span>
                                        ) : linkedRec ? (
                                          <>
                                            <span className="rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 font-bold text-rose-700">
                                              Amount differs
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                mutateBankMonth(ym, (cur) => ({
                                                  ...cur,
                                                  transactions: cur.transactions.map((t, i) =>
                                                    i === txIdx ? { ...t, asked: true } : t,
                                                  ),
                                                }));
                                                pushAdminQuery({
                                                  clientKey: activeClient.clientFolder,
                                                  area: 'fibu',
                                                  refLabel: `${tx.date} · ${tx.text}`,
                                                  from: 'FinTax Bookkeeping',
                                                  text: `Amount on receipt (${linkedRec.name}) differs from bank statement (${formatSignedEur(tx.amountCents)}). Please check.`,
                                                });
                                                notify('Query sent to client portal (push).');
                                              }}
                                              className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-800 cursor-pointer"
                                            >
                                              Ask client
                                            </button>
                                          </>
                                        ) : (
                                          <>
                                            <span className="rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 font-bold text-rose-700">
                                              Receipt missing
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                mutateBankMonth(ym, (cur) => ({
                                                  ...cur,
                                                  transactions: cur.transactions.map((t, i) =>
                                                    i === txIdx ? { ...t, asked: true } : t,
                                                  ),
                                                }));
                                                pushAdminQuery({
                                                  clientKey: activeClient.clientFolder,
                                                  area: 'fibu',
                                                  refLabel: `${tx.date} · ${tx.text}`,
                                                  from: 'FinTax Bookkeeping',
                                                  text: `Please upload missing receipt for "${tx.text}" (${formatSignedEur(tx.amountCents)} on ${tx.date}).`,
                                                });
                                                notify('Receipt requested from client (push).');
                                              }}
                                              className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-800 cursor-pointer"
                                            >
                                              Request
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                mutateBankMonth(ym, (cur) => ({
                                                  ...cur,
                                                  transactions: cur.transactions.map((t, i) =>
                                                    i === txIdx
                                                      ? { ...t, noReceiptNeeded: true }
                                                      : t,
                                                  ),
                                                }))
                                              }
                                              className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 cursor-pointer"
                                            >
                                              No receipt needed
                                            </button>
                                          </>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </>
                      )
                    ) : (
                      /* RECEIPTS TAB */
                      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                        {m.receipts.length === 0 ? (
                          <p className="p-4 text-xs text-slate-500">No receipts uploaded.</p>
                        ) : (
                          m.receipts.map((rec) => {
                            const isOk = rec.status === 'ok';
                            const isHl = highlightedReceiptId === rec.id;
                            return (
                              <div
                                key={rec.id}
                                className={`flex flex-wrap items-center justify-between gap-3 p-3 text-xs transition ${
                                  isHl
                                    ? 'bg-amber-50 ring-2 ring-inset ring-amber-400'
                                    : isOk
                                      ? 'bg-white'
                                      : 'bg-rose-50/50'
                                }`}
                              >
                                <div className="flex flex-wrap items-center gap-2.5">
                                  <span className="font-mono text-slate-500">
                                    {rec.date.slice(5)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewModal({
                                        name: rec.name,
                                        aiSummary: `${rec.counterparty} · SKR03 ${rec.skr || '—'} · ${
                                          rec.amountCents !== null
                                            ? formatSignedEur(rec.amountCents)
                                            : 'Unreadable'
                                        }`,
                                        ok: isOk,
                                      })
                                    }
                                    className="font-bold text-sky-700 underline cursor-pointer"
                                  >
                                    📄 {rec.name}
                                  </button>
                                  <span
                                    className={`rounded-lg border px-2.5 py-1 font-semibold ${
                                      isOk
                                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                        : 'bg-rose-50 border-rose-200 text-rose-800'
                                    }`}
                                  >
                                    {isOk ? '✓' : '!'} {rec.counterparty} · SKR03 {rec.skr || '—'}{' '}
                                    ·{' '}
                                    {rec.amountCents !== null
                                      ? formatSignedEur(rec.amountCents)
                                      : 'Unreadable'}
                                    {!isOk && ' — Amount differs'}
                                  </span>
                                </div>

                                {!isOk && (
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        mutateBankMonth(ym, (cur) => ({
                                          ...cur,
                                          receipts: cur.receipts.map((r) =>
                                            r.id === rec.id ? { ...r, status: 'ok' } : r,
                                          ),
                                        }));
                                        notify(
                                          'Difference accepted — receipt matched, also green on the statement.',
                                        );
                                      }}
                                      className="rounded-lg bg-[#1E7A4F] hover:bg-[#17633f] px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                                    >
                                      Accept difference
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => notify('Query sent to client app (push).')}
                                      className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-800 cursor-pointer"
                                    >
                                      Ask client
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}

                    {/* Month Footer Actions: Ask Client + Gated Generate CSV (Agenda) */}
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
                      {openCount > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            notify('Query with all open items sent to client app (push).')
                          }
                          className="min-h-[38px] rounded-xl bg-amber-600 hover:bg-amber-700 px-3.5 text-xs font-bold text-white cursor-pointer"
                        >
                          Ask client about all open items
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={openCount > 0}
                        onClick={() => {
                          setExportedCsv((prev) => ({ ...prev, [csvKey]: true }));
                          notify(
                            `CSV generated and stored in Drive FiBu/Bank/${ym}/ (Agenda format).`,
                          );
                        }}
                        className="min-h-[38px] rounded-xl bg-[#1E7A4F] hover:bg-[#17633f] disabled:bg-slate-200 disabled:text-slate-500 px-3.5 text-xs font-extrabold text-white cursor-pointer"
                      >
                        {openCount > 0 ? '🔒 Generate CSV (Agenda)' : 'Generate CSV (Agenda)'}
                      </button>
                      {openCount > 0 && (
                        <span className="text-[11px] text-slate-500">
                          CSV only once nothing is open.
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Document Preview Modal */}
        {previewModal && (
          <div
            onClick={() => setPreviewModal(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="m-0 text-sm font-bold text-slate-900">📄 {previewModal.name}</h3>
                <button
                  type="button"
                  onClick={() => setPreviewModal(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                >
                  <X className="size-4" />
                </button>
              </div>
              <div
                className={`rounded-xl border p-3 text-xs font-semibold ${
                  previewModal.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                ✨ AI analysis: {previewModal.aiSummary}
              </div>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 py-2.5 text-xs font-bold text-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==================== LEVEL 3B: CASH BOOK | RECEIPTS DRILL-DOWN ====================
  const cashData = activeClient.cash!;
  const cashMonths = Object.keys(cashData.months).sort().reverse();

  return (
    <div className="space-y-4">
      {toast && (
        <div className="fixed bottom-5 right-5 left-5 sm:left-auto sm:w-96 z-50 flex items-center gap-2 rounded-2xl bg-[#13332B] px-4 py-3 text-xs font-bold text-white shadow-xl">
          <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {renderBreadcrumb()}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-600">
          Balance: <strong className="text-slate-900">{formatEur(cashData.balanceCents)}</strong>
        </div>
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-bold shadow-2xs">
          <button
            type="button"
            onClick={() => setSubTab('stmt')}
            className={`min-h-[36px] rounded-lg px-4 transition ${
              subTab === 'stmt' ? 'bg-[#13332B] text-white' : 'text-slate-600'
            }`}
          >
            Cash book
          </button>
          <button
            type="button"
            onClick={() => setSubTab('rec')}
            className={`min-h-[36px] rounded-lg px-4 transition ${
              subTab === 'rec' ? 'bg-[#13332B] text-white' : 'text-slate-600'
            }`}
          >
            Receipts
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-xs overflow-hidden">
        {cashMonths.map((ym) => {
          const m = cashData.months[ym];
          const open = countCashMonthOpen(m.entries);
          const expKey = `kasse|${activeClient.kd}|${ym}`;
          const isOpen = Boolean(expandedMonths[expKey]);

          return (
            <div key={ym}>
              <button
                type="button"
                onClick={() =>
                  setExpandedMonths((prev) => ({ ...prev, [expKey]: !prev[expKey] }))
                }
                className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-slate-50"
              >
                <span className="text-sm font-bold text-slate-900">{monthTitle(ym)}</span>
                <div className="flex items-center gap-2">
                  {open > 0 ? (
                    <span className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-xs font-bold text-rose-700">
                      {open} open
                    </span>
                  ) : (
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                      ✓ all fine
                    </span>
                  )}
                  <ChevronDown
                    className={`size-4 text-slate-400 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </div>
              </button>

              {isOpen && (
                <div className="px-4 pb-4 pt-2 space-y-3 border-t border-slate-100 bg-slate-50/40">
                  <div className="text-xs text-slate-500">
                    Source:{' '}
                    <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-semibold text-slate-800">
                      {m.src === 'app' ? 'typed in the app' : 'uploaded and read'}
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                    <table className="w-full min-w-[560px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 font-bold">
                          <th className="px-3 py-2.5">No.</th>
                          <th className="px-3 py-2.5">Date</th>
                          <th className="px-3 py-2.5">Text</th>
                          <th className="px-3 py-2.5 text-right">Amount</th>
                          <th className="px-3 py-2.5 text-right">Receipt / status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {m.entries.map((en) => {
                          const isGood = en.status === 'ok' || Boolean(en.noReceiptNeeded);
                          return (
                            <tr key={en.id} className={isGood ? 'bg-white' : 'bg-rose-50/50'}>
                              <td className="px-3 py-2.5 font-mono text-slate-500">{en.no}</td>
                              <td className="px-3 py-2.5 font-mono text-slate-500">
                                {en.date.slice(5)}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-slate-900">{en.text}</td>
                              <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-900">
                                {formatSignedEur(en.amountCents)}
                              </td>
                              <td className="px-3 py-2.5 text-right space-x-2 whitespace-nowrap">
                                {en.receiptName && (
                                  <span className="text-sky-700 underline font-semibold">
                                    📄 {en.receiptName}
                                  </span>
                                )}
                                {isGood ? (
                                  <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-bold text-emerald-700">
                                    ✓
                                  </span>
                                ) : en.salEmployee ? (
                                  <span className="rounded-md bg-sky-50 border border-sky-200 px-2 py-0.5 font-semibold text-sky-800">
                                    Payslip follows from payroll
                                  </span>
                                ) : (
                                  <span className="rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 font-bold text-rose-700">
                                    Receipt missing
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
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}