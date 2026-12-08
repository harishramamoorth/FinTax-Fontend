'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileUp,
  FolderOpen,
  Paperclip,
  Plus,
  ScanLine,
  Search,
  Send,
  Settings2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { Button, Panel } from '@/components/ui/primitives';
import {
  AdminCrmPanel,
  AdminInvoicesPanel,
  AdminScreenDescriptionBanner,
} from '../../components/KanzleiAdminModules';
import { createBackendClientAccount } from '@/services/driveFiles';
import type { DemoRoleAssignment } from '@/stores/demoDocumentsStore';
import type { DemoDocument } from '../../../shared/demoWorkflow';
import {
  markSubmissionReviewed,
  PORTAL_SYNC_EVENT,
  pushAdminQuery,
  readClientSubmissions,
  type ClientPortalSubmission,
  type SyncArea,
} from '../../../shared/portalSync';

interface KanzleiDocDef {
  key: string;
  label: string;
  nrLabel?: string;
  linkedTask?: string;
}

interface KanzleiTaskDef {
  key: string;
  label: string;
  linkedDoc?: string;
}

const K_DOCS: KanzleiDocDef[] = [
  { key: 'd_ausweis', label: 'ID copy' },
  { key: 'd_hrb', label: 'Register extract', nrLabel: 'HRB' },
  { key: 'd_gewerbe', label: 'Trade registration' },
  { key: 'd_steuerid', label: 'Tax ID', nrLabel: 'IdNr.' },
  { key: 'd_steuernr', label: 'Tax number', nrLabel: 'StNr.', linkedTask: 't_steuernr' },
  { key: 'd_svn', label: 'SV number', nrLabel: 'SVN' },
  { key: 'd_iban', label: 'IBAN / bank', nrLabel: 'IBAN' },
  { key: 'd_kk', label: 'Health insurer' },
  { key: 'd_bg', label: 'BG (Liability Ins.)', nrLabel: 'BG-Nr.', linkedTask: 't_bg' },
  { key: 'd_bgpin', label: 'BG PIN', nrLabel: 'PIN', linkedTask: 't_bgpin' },
  { key: 'd_betrieb', label: 'Company number', nrLabel: 'AfA-Nr.', linkedTask: 't_betrieb' },
];

const RECEIVED_APP_PAGES = [
  { screen: 'uploads', label: 'Client uploads', summary: 'Review files and information submitted from the client app.' },
  { screen: 'company-details', label: 'Company details', summary: 'Process company master-data submissions and documents.' },
  { screen: 'review', label: 'Review queue', summary: 'Verify documents and request corrections.' },
  { screen: 'correspondence', label: 'Correspondence', summary: 'Process letters and client requests.' },
  { screen: 'contracts', label: 'Contracts', summary: 'Review client-submitted contracts and deadlines.' },
  { screen: 'payroll', label: 'Payroll', summary: 'Process payroll items and monthly payslips.' },
  { screen: 'bookkeeping', label: 'Bookkeeping', summary: 'Review bank, receipt, and cash submissions.' },
] as const;

const K_TASKS: KanzleiTaskDef[] = [
  { key: 't_agenda', label: 'Master data in Agenda' },
  { key: 't_elster', label: 'Set up Elster' },
  { key: 't_gewerbe', label: 'Trade registration (internal)' },
  { key: 't_finanzamt', label: 'Tax registration (Tax Office)' },
  { key: 't_steuernr', label: 'Obtain tax number', linkedDoc: 'd_steuernr' },
  { key: 't_bg', label: 'Obtain BG', linkedDoc: 'd_bg' },
  { key: 't_bgpin', label: 'Obtain BG PIN', linkedDoc: 'd_bgpin' },
  { key: 't_betrieb', label: 'Obtain company number', linkedDoc: 'd_betrieb' },
];

const OVERVIEW_COLS = [
  { key: 'd_ausweis', short: 'ID', isTask: false },
  { key: 'd_steuerid', short: 'TaxID', isTask: false },
  { key: 'd_iban', short: 'IBAN', isTask: false },
  { key: 'd_steuernr', short: 'TaxNo', isTask: false },
  { key: 'd_bg', short: 'BG', isTask: false },
  { key: 'd_bgpin', short: 'PIN', isTask: false },
  { key: 'd_betrieb', short: 'CoNo', isTask: false },
  { key: 't_agenda', short: 'Agenda', isTask: true },
  { key: 't_elster', short: 'Elster', isTask: true },
  { key: 't_finanzamt', short: 'TO', isTask: true },
];

interface KanzleiClientRecord {
  kd: number;
  clientFolder: string;
  name: string;
  art: 'kunde' | 'eigene';
  rf: string;
  branch: string;
  street: string;
  plz: string;
  ort: string;
  fa: string;
  stnr: string;
  mail: string;
  mob: string;
  grd: string;
  sofort: boolean;
  lead: number;
  bnr: string;
  team: string;
  status: 'aktiv' | 'archiv';
  overdueInvoices: number;
  openInvoiceEur: number;
  comment: string;
  checks: Record<string, boolean>;
  values: Record<string, string>;
  sources: Record<string, 'mandant' | 'intern' | ''>;
}

function buildInitialClients(roleAssignments: DemoRoleAssignment[]): KanzleiClientRecord[] {
  const realClients = roleAssignments.filter((a) => a.role === 'client');
  if (realClients.length > 0) {
    return realClients.map((c, idx) => {
      const anyC = c as any;
      const folder = anyC.client_folder || anyC.clientFolder || c.id;
      return {
        kd: 750 + idx,
        clientFolder: folder,
        name: c.name,
        art: 'kunde',
        rf: 'GmbH',
        branch: 'Business',
        street: '',
        plz: '',
        ort: '',
        fa: 'Finanzamt',
        stnr: '',
        mail: c.email || '',
        mob: '',
        grd: '2026',
        sofort: true,
        lead: 24,
        bnr: '',
        team: 'M. Niazi',
        status: c.active === false ? 'archiv' : 'aktiv',
        overdueInvoices: idx === 0 ? 2 : 0,
        openInvoiceEur: idx === 0 ? 1666 : 0,
        comment: '',
        checks: {
          d_ausweis: true,
          d_iban: idx === 0,
          t_agenda: idx === 0,
        },
        values: {},
        sources: {},
      };
    });
  }
  return [
    {
      kd: 750,
      clientFolder: '07_002_haris',
      name: 'Muster Gastro GmbH',
      art: 'kunde',
      rf: 'GmbH',
      branch: 'Hospitality',
      street: 'Hauptstraße 1',
      plz: '63450',
      ort: 'Hanau',
      fa: 'Finanzamt Hanau',
      stnr: '035 228 61234',
      mail: 'info@muster-gastro.de',
      mob: '0151 1111111',
      grd: '01.03.2022',
      sofort: true,
      lead: 24,
      bnr: '12345678',
      team: 'M. Niazi',
      status: 'aktiv',
      overdueInvoices: 2,
      openInvoiceEur: 1666.0,
      comment: '',
      checks: {
        d_ausweis: true,
        d_hrb: true,
        d_gewerbe: true,
        d_steuerid: true,
        d_steuernr: true,
        d_iban: true,
        d_kk: true,
        d_bg: true,
        t_agenda: true,
        t_elster: true,
        t_finanzamt: true,
        t_steuernr: true,
        t_bg: true,
      },
      values: { d_steuernr: '035 228 61234', d_hrb: 'HRB 98765' },
      sources: { steuernr: 'mandant', bg: 'intern' },
    },
  ];
}

function clientProgress(c: KanzleiClientRecord): number {
  const done = OVERVIEW_COLS.filter((col) => Boolean(c.checks[col.key])).length;
  return Math.round((done / OVERVIEW_COLS.length) * 100);
}

export default function AdminOverviewDashboard({
  documents,
  roleAssignments,
  reviewCount,
  openQuestions,
  onNavigate,
}: {
  documents: DemoDocument[];
  roleAssignments: DemoRoleAssignment[];
  reviewCount: number;
  openQuestions: number;
  onNavigate: (screen: any, tab?: any) => void;
}) {
  const [clients, setClients] = useState<KanzleiClientRecord[]>(() => buildInitialClients(roleAssignments));
  const [subView, setSubView] = useState<'clients' | 'settings'>('clients');
  const [clientTab, setClientTab] = useState<'master' | 'crm' | 'invoices' | 'app'>('master');
  const [adminTab, setAdminTab] = useState<'settings' | 'invoices' | 'crm' | 'app'>('settings');
  const [selectedKd, setSelectedKd] = useState<number | null>(null);
  const [highlightField, setHighlightField] = useState<string | null>(null);

  // Filters & sorting
  const [search, setSearch] = useState('');
  const [progressFilter, setProgressFilter] = useState<'all' | 'ok' | 'warn' | 'bad' | 'dunning'>('all');
  const [sortBy, setSortBy] = useState<{ col: 'kd' | 'name' | 'pc'; dir: 1 | -1 }>({ col: 'kd', dir: 1 });
  const [showArchive, setShowArchive] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // + New Client Modal state
  const [newClientOpen, setNewClientOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newKd, setNewKd] = useState('');
  const [newArt, setNewArt] = useState<'kunde' | 'eigene'>('kunde');
  const [newStreet, setNewStreet] = useState('');
  const [newPlz, setNewPlz] = useState('');
  const [newOrt, setNewOrt] = useState('');
  const [newMail, setNewMail] = useState('');
  const [newMob, setNewMob] = useState('');
  const [creatingClient, setCreatingClient] = useState(false);

  // Firm-wide settings state
  const [stageDays, setStageDays] = useState({
    erinnerung: 7,
    m1: 14,
    m2: 28,
    m3: 42,
    inkasso: 56,
  });
  const [flagMin, setFlagMin] = useState(2);
  const [pushOverdue, setPushOverdue] = useState(true);
  const [teamMail, setTeamMail] = useState(true);
  const [fridayCutoff, setFridayCutoff] = useState('12:00');

  // Portal sync & quick query state
  const [portalSubmissions, setPortalSubmissions] = useState<ClientPortalSubmission[]>(() => readClientSubmissions());
  const [askClientKey, setAskClientKey] = useState<string>('');
  const [askClientArea, setAskClientArea] = useState<SyncArea>('fibu');
  const [askClientText, setAskClientText] = useState<string>('');

  useEffect(() => {
    const refreshSubmissions = () => setPortalSubmissions(readClientSubmissions());
    window.addEventListener(PORTAL_SYNC_EVENT, refreshSubmissions);
    window.addEventListener('storage', refreshSubmissions);
    return () => {
      window.removeEventListener(PORTAL_SYNC_EVENT, refreshSubmissions);
      window.removeEventListener('storage', refreshSubmissions);
    };
  }, []);

  const activeClients = useMemo(() => clients.filter((c) => c.status === 'aktiv'), [clients]);
  const archivedClients = useMemo(() => clients.filter((c) => c.status === 'archiv'), [clients]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = activeClients.filter((c) => {
      if (
        q &&
        !c.name.toLowerCase().includes(q) &&
        !String(c.kd).includes(q) &&
        !c.stnr.toLowerCase().includes(q) &&
        !c.fa.toLowerCase().includes(q)
      ) {
        return false;
      }
      const p = clientProgress(c);
      if (progressFilter === 'ok') return p === 100;
      if (progressFilter === 'warn') return p > 0 && p < 100;
      if (progressFilter === 'bad') return p === 0;
      if (progressFilter === 'dunning') return c.overdueInvoices >= flagMin;
      return true;
    });
    return [...list].sort((a, b) => {
      const va = sortBy.col === 'kd' ? a.kd : sortBy.col === 'pc' ? clientProgress(a) : a.name.toLowerCase();
      const vb = sortBy.col === 'kd' ? b.kd : sortBy.col === 'pc' ? clientProgress(b) : b.name.toLowerCase();
      return (va > vb ? 1 : va < vb ? -1 : 0) * sortBy.dir;
    });
  }, [activeClients, search, progressFilter, sortBy, flagMin]);

  const kpiStats = useMemo(() => {
    const complete = activeClients.filter((c) => clientProgress(c) === 100).length;
    const inProg = activeClients.filter((c) => {
      const p = clientProgress(c);
      return p > 0 && p < 100;
    }).length;
    const open = activeClients.filter((c) => clientProgress(c) === 0).length;
    const dunningFlagged = activeClients.filter((c) => c.overdueInvoices >= flagMin).length;
    return { active: activeClients.length, complete, inProg, open, dunningFlagged, reviewCount };
  }, [activeClients, flagMin, reviewCount]);

  const appItemsForClient = (c: KanzleiClientRecord) => {
    const email = c.mail.toLowerCase().trim();
    const folder = c.clientFolder.toLowerCase().trim();
    const docMatches = documents.filter((d) => {
      const cid = (d.clientId || '').toLowerCase().trim();
      const open = ['review', 'action_required', 'needs_information', 'password_required', 'rejected'].includes(d.status);
      return open && ((email && cid === email) || (folder && cid === folder));
    }).length;
    const subMatches = portalSubmissions.filter(
      (s) => s.status === 'new' && folder && s.clientKey.toLowerCase() === folder,
    ).length;
    return docMatches + subMatches;
  };

  const toggleDocCheck = (kd: number, key: string) => {
    setClients((prev) =>
      prev.map((c) => {
        if (c.kd !== kd) return c;
        const nextVal = !c.checks[key];
        const nextChecks = { ...c.checks, [key]: nextVal };
        const nextSources = { ...c.sources };
        const docDef = K_DOCS.find((d) => d.key === key);
        if (docDef?.linkedTask) {
          const sk = key.replace('d_', '');
          if (nextVal) {
            nextChecks[docDef.linkedTask] = true;
            nextSources[sk] = 'mandant';
          } else if (nextSources[sk] === 'mandant') {
            nextChecks[docDef.linkedTask] = false;
            nextSources[sk] = '';
          }
        }
        if (key === 'd_steuernr') {
          if (nextVal) {
            nextChecks.t_finanzamt = true;
            nextSources.steuernr = 'mandant';
          } else if (nextSources.steuernr === 'mandant') {
            nextChecks.t_finanzamt = false;
            nextSources.steuernr = '';
          }
        }
        return { ...c, checks: nextChecks, sources: nextSources };
      }),
    );
  };

  const toggleTaskCheck = (kd: number, key: string) => {
    setClients((prev) =>
      prev.map((c) => {
        if (c.kd !== kd) return c;
        const nextVal = !c.checks[key];
        const nextChecks = { ...c.checks, [key]: nextVal };
        const nextSources = { ...c.sources };
        const taskDef = K_TASKS.find((t) => t.key === key);
        if (taskDef?.linkedDoc) {
          const sk = key.replace('t_', '');
          if (nextVal) {
            nextChecks[taskDef.linkedDoc] = true;
            nextSources[sk] = 'intern';
          } else if (nextSources[sk] === 'intern') {
            nextChecks[taskDef.linkedDoc] = false;
            nextSources[sk] = '';
          }
        }
        return { ...c, checks: nextChecks, sources: nextSources };
      }),
    );
  };

  const handleCreateNewClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newKd.trim()) {
      setNotice('Please fill in the required fields (Name and Client No.).');
      return;
    }
    setCreatingClient(true);
    const slug = newName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 12) || 'client';
    const folder = `07_${newKd.trim()}_${slug}`;
    try {
      await createBackendClientAccount({
        company_name: newName.trim(),
        email: newMail.trim() || `${slug}@client.fintax.demo`,
        client_folder: folder,
        username: slug,
        password: `${slug}123!`,
      }).catch(() => null);
    } finally {
      setCreatingClient(false);
    }

    const created: KanzleiClientRecord = {
      kd: Number(newKd) || Math.max(750, ...clients.map((c) => c.kd)) + 1,
      clientFolder: folder,
      name: newName.trim(),
      art: newArt,
      rf: 'GmbH',
      branch: 'Business',
      street: newStreet.trim(),
      plz: newPlz.trim(),
      ort: newOrt.trim(),
      fa: 'Finanzamt',
      stnr: '',
      mail: newMail.trim(),
      mob: newMob.trim(),
      grd: new Date().toISOString().slice(0, 10),
      sofort: false,
      lead: 24,
      bnr: '',
      team: 'M. Niazi',
      status: 'aktiv',
      overdueInvoices: 0,
      openInvoiceEur: 0,
      comment: '',
      checks: {},
      values: {},
      sources: {},
    };
    setClients((prev) => [created, ...prev]);
    setNewClientOpen(false);
    setNewName('');
    setNewKd('');
    setNewStreet('');
    setNewPlz('');
    setNewOrt('');
    setNewMail('');
    setNewMob('');
    setNotice(`Client "${created.name}" created (KdNr ${created.kd}) with Drive template folders.`);
  };

  const selectedClient = useMemo(
    () => clients.find((c) => c.kd === selectedKd) || null,
    [clients, selectedKd],
  );

  // ==================== CLIENT DETAIL VIEW ====================
  if (selectedClient) {
    const pct = clientProgress(selectedClient);
    const barColor = pct === 100 ? 'bg-emerald-600' : pct > 0 ? 'bg-amber-500' : 'bg-rose-600';
    const isFlagged = selectedClient.overdueInvoices >= flagMin;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button size="sm" variant="outline" icon={<ArrowLeft className="size-3.5" />} onClick={() => setSelectedKd(null)}>
            Back to Client Overview
          </Button>
          {notice && (
            <span className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-800">
              {notice}
            </span>
          )}
        </div>

        <AdminScreenDescriptionBanner screenKey="client" />

        {/* Client Header Card */}
        <Panel className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <span className="grid size-12 sm:size-13 shrink-0 place-items-center rounded-2xl bg-[#13332B] text-white font-bold text-base sm:text-lg">
              {selectedClient.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className={`text-lg sm:text-xl font-bold ${isFlagged ? 'text-rose-700' : 'text-slate-900'}`}>
                  {selectedClient.name}
                </h2>
                {isFlagged && (
                  <button
                    type="button"
                    onClick={() => setClientTab('invoices')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-800 hover:bg-rose-100"
                  >
                    <AlertTriangle className="size-3.5 text-rose-600" />
                    Dunning: please clarify ({selectedClient.overdueInvoices} overdue · €{selectedClient.openInvoiceEur.toFixed(2)})
                  </button>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-700">KdNr {selectedClient.kd}</span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-slate-600">{selectedClient.clientFolder}</span>
                <span className={`rounded-md px-2 py-0.5 font-semibold ${selectedClient.status === 'aktiv' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                  {selectedClient.status === 'aktiv' ? 'Active' : 'Archived'}
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600">{selectedClient.rf}</span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600">{selectedClient.branch}</span>
              </div>
            </div>
            <div className="text-right ml-auto sm:ml-0">
              <span className="text-2xl sm:text-3xl font-bold tabular-nums text-slate-900">{pct}%</span>
              <div className="mt-1 h-2 w-24 sm:w-28 rounded-full bg-slate-100 overflow-hidden">
                <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
              </div>
            </div>
          </div>

          {/* App Items Bar */}
          <div className="flex flex-wrap items-center gap-1.5 border-t hairline pt-3 text-xs">
            <span className="font-semibold text-muted mr-1">App items:</span>
            {([
              ['a_stamm', 'Company details', 1, 'red', () => onNavigate('company-details')],
              ['a_vert', 'Contracts', 1, 'blue', () => onNavigate('contracts')],
              ['a_post', 'Correspondence', 1, 'red', () => onNavigate('correspondence')],
              ['a_fibu', 'Bookkeeping', 1, 'blue', () => onNavigate('bookkeeping')],
              ['a_lohn', 'Payroll', 1, 'blue', () => onNavigate('payroll')],
            ] as const).map(([key, label, count, tone, action]) => (
              <button
                key={key}
                type="button"
                onClick={action}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <span>{label}</span>
                <span className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold text-white ${tone === 'red' ? 'bg-[#B8372B]' : 'bg-[#2B5FA8]'}`}>
                  {count}
                </span>
              </button>
            ))}
          </div>

          {/* Kanzlei Action Bar */}
          <div className="flex flex-wrap items-center gap-2 border-t hairline pt-3 text-xs">
            <span className="font-semibold text-muted mr-1">Actions:</span>
            <Button size="sm" variant="primary" icon={<Wallet className="size-3.5" />} onClick={() => onNavigate('banking')}>
              Money Tracking
            </Button>
            <Button size="sm" variant="outline" icon={<ScanLine className="size-3.5" />} onClick={() => onNavigate('exports')}>
              PaddleOCR Records
            </Button>
            <Button size="sm" variant="outline" icon={<FileUp className="size-3.5" />} onClick={() => onNavigate('uploads')}>
              Google Drive ↗
            </Button>
            <Button size="sm" variant="outline" icon={<ClipboardCheck className="size-3.5" />} onClick={() => onNavigate('review')}>
              Review Queue ({reviewCount})
            </Button>
            <Button size="sm" variant="outline" onClick={() => onNavigate('tasks')}>
              To-dos &amp; Deadlines
            </Button>
            <div className="w-full sm:w-auto sm:ml-auto flex items-center justify-end gap-2 pt-1 sm:pt-0">
              <span className="text-[11px] font-semibold text-slate-500">🔒 Admin:</span>
              {selectedClient.status === 'aktiv' ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setClients((prev) => prev.map((c) => (c.kd === selectedClient.kd ? { ...c, status: 'archiv' } : c)));
                    setSelectedKd(null);
                    setNotice(`Archived ${selectedClient.name}.`);
                  }}
                >
                  Archive
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setClients((prev) => prev.map((c) => (c.kd === selectedClient.kd ? { ...c, status: 'aktiv' } : c)));
                    setNotice(`Reactivated ${selectedClient.name}.`);
                  }}
                >
                  Reactivate
                </Button>
              )}
            </div>
          </div>
        </Panel>

        {/* Sub-tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-1.5">
          <div className="flex flex-wrap gap-1">
            {([
              ['master', 'Company details & Master Data'],
              ['crm', 'CRM & Timeline'],
              ['invoices', 'Invoices'],
              ['app', 'App Items'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setClientTab(id)}
                className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  clientTab === id ? 'bg-[#13332B] text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="min-h-[34px] rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              To-dos →
            </button>
            <button
              type="button"
              onClick={() => onNavigate('banking')}
              className="min-h-[34px] rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Money Tracking →
            </button>
          </div>
        </div>

        {clientTab === 'crm' && <AdminCrmPanel clientKd={selectedClient.kd} clientName={selectedClient.name} />}
        {clientTab === 'invoices' && <AdminInvoicesPanel filterKd={selectedClient.kd} />}
        {clientTab === 'app' && <ReceivedFromAppLinks onNavigate={onNavigate} />}

        {clientTab === 'master' && (
          <>
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel className="overflow-hidden">
                <div className="border-b hairline px-4 py-3 font-bold text-sm text-slate-900">
                  Documents (Master Data)
                </div>
                <div className="divide-y divide-slate-100">
                  {K_DOCS.map((doc) => {
                    const checked = Boolean(selectedClient.checks[doc.key]);
                    const sk = doc.linkedTask ? doc.linkedTask.replace('t_', '') : '';
                    const src = sk ? selectedClient.sources[sk] : '';
                    return (
                      <div
                        key={doc.key}
                        className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs ${
                          highlightField === doc.key ? 'bg-amber-50' : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="font-medium text-slate-800">{doc.label}</span>
                          {checked && src && (
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${src === 'intern' ? 'bg-blue-50 text-blue-700' : 'bg-emerald-50 text-emerald-700'}`}>
                              {src === 'intern' ? 'obtained internally' : 'from client'}
                            </span>
                          )}
                          {checked && (
                            <button
                              type="button"
                              onClick={() => onNavigate('uploads')}
                              className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-[#2B5FA8] hover:underline"
                              title="Open in Google Drive / Client Uploads"
                            >
                              📄 {doc.key.replace('d_', '')}.pdf
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-2 ml-auto">
                          {doc.nrLabel && (
                            <input
                              type="text"
                              value={selectedClient.values[doc.key] || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setClients((prev) =>
                                  prev.map((c) => (c.kd === selectedClient.kd ? { ...c, values: { ...c.values, [doc.key]: val } } : c)),
                                );
                              }}
                              placeholder={doc.nrLabel}
                              aria-label={doc.label}
                              className="h-8 w-32 sm:w-36 rounded-lg border border-slate-200 px-2 text-xs"
                            />
                          )}
                          <span className="w-14 text-right text-[11px] text-muted">{checked ? 'Present' : 'Missing'}</span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={checked}
                            onClick={() => toggleDocCheck(selectedClient.kd, doc.key)}
                            className={`relative h-5 w-9 rounded-full transition ${checked ? 'bg-emerald-600' : 'bg-slate-200'}`}
                          >
                            <span className={`absolute top-0.5 size-4 rounded-full bg-white transition ${checked ? 'left-4' : 'left-0.5'}`} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Panel>

              <Panel className="overflow-hidden">
                <div className="border-b hairline px-4 py-3 font-bold text-sm text-slate-900">
                  Internal Tasks
                </div>
                <div className="divide-y divide-slate-100">
                  {K_TASKS.map((task) => {
                    const checked = Boolean(selectedClient.checks[task.key]);
                    const sk = task.linkedDoc ? task.key.replace('t_', '') : '';
                    const lockedByClient = Boolean(task.linkedDoc && checked && selectedClient.sources[sk] === 'mandant');
                    return (
                      <div
                        key={task.key}
                        className={`flex items-center justify-between gap-2 px-4 py-2.5 text-xs ${
                          highlightField === task.key ? 'bg-amber-50' : ''
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-800">{task.label}</span>
                          {lockedByClient && (
                            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                              from client
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="w-12 text-right text-[11px] text-muted">{checked ? 'Done' : 'Open'}</span>
                          <button
                            type="button"
                            role="switch"
                            disabled={lockedByClient}
                            aria-checked={checked}
                            onClick={() => toggleTaskCheck(selectedClient.kd, task.key)}
                            className={`relative h-5 w-9 rounded-full transition ${checked ? 'bg-emerald-600' : 'bg-slate-200'} ${lockedByClient ? 'opacity-50 cursor-not-allowed' : ''}`}
                          >
                            <span className={`absolute top-0.5 size-4 rounded-full bg-white transition ${checked ? 'left-4' : 'left-0.5'}`} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Panel>
            </div>

            <div className="grid gap-4 sm:grid-cols-3 text-xs">
              <Panel className="p-4 space-y-1">
                <h3 className="font-bold text-slate-900 mb-1">Contact</h3>
                <p>{selectedClient.street || '—'}</p>
                <p>{[selectedClient.plz, selectedClient.ort].filter(Boolean).join(' ') || '—'}</p>
                <p className="text-blue-700">{selectedClient.mail || '—'}</p>
                <p>{selectedClient.mob || '—'}</p>
              </Panel>
              <Panel className="p-4 space-y-1">
                <h3 className="font-bold text-slate-900 mb-1">Tax Office</h3>
                <p>{selectedClient.fa || '—'}</p>
                <p className="font-mono">Tax No.: {selectedClient.stnr || '—'}</p>
              </Panel>
              <Panel className="p-4 space-y-1">
                <h3 className="font-bold text-slate-900 mb-1">Info</h3>
                <p>Founded: {selectedClient.grd || '—'}</p>
                <p>Team: {selectedClient.team}</p>
              </Panel>
            </div>

            <Panel className="p-4 space-y-2">
              <label htmlFor="kanzlei-client-comment" className="block text-xs font-bold text-slate-900">
                Internal Comment
              </label>
              <textarea
                id="kanzlei-client-comment"
                rows={3}
                value={selectedClient.comment}
                onChange={(e) => {
                  const val = e.target.value;
                  setClients((prev) => prev.map((c) => (c.kd === selectedClient.kd ? { ...c, comment: val } : c)));
                }}
                placeholder="Notes about this client..."
                className="w-full rounded-xl border border-slate-200 p-2.5 text-xs"
              />
              <Button size="sm" variant="primary" onClick={() => setNotice('Saved client comment and checklist.')}>
                Save
              </Button>
            </Panel>
          </>
        )}
      </div>
    );
  }

  // ==================== MAIN OVERVIEW ====================
  return (
    <div className="space-y-4">
      {/* Top Quick Module Strip + Sub-view Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs">
          <button
            type="button"
            onClick={() => setSubView('clients')}
            className={`min-h-[36px] rounded-lg px-3 py-1.5 font-bold transition ${subView === 'clients' ? 'bg-[#13332B] text-white' : 'text-slate-600 hover:text-slate-900'}`}
          >
            Client Overview
          </button>
          <button
            type="button"
            onClick={() => setSubView('settings')}
            className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition ${subView === 'settings' ? 'bg-[#13332B] text-white' : 'text-slate-600 hover:text-slate-900'}`}
          >
            <Settings2 className="size-3.5" /> Firm &amp; Client Settings
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="primary" icon={<Wallet className="size-3.5" />} onClick={() => onNavigate('banking')}>
            Money Tracking
          </Button>
          <Button size="sm" variant="outline" icon={<ScanLine className="size-3.5" />} onClick={() => onNavigate('exports')}>
            PaddleOCR Records
          </Button>
        </div>
      </div>

      {notice && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)}><X className="size-3.5" /></button>
        </div>
      )}

      {subView === 'settings' ? (
        <div className="space-y-4">
          <AdminScreenDescriptionBanner screenKey="admin" />

          <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5">
            {([
              ['settings', 'Global Settings'],
              ['invoices', 'Invoices (Admin)'],
              ['crm', 'CRM (Quick Entry)'],
              ['app', 'App Items'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setAdminTab(id)}
                className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                  adminTab === id ? 'bg-[#13332B] text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {adminTab === 'invoices' && <AdminInvoicesPanel />}
          {adminTab === 'crm' && <AdminCrmPanel />}
          {adminTab === 'app' && <ReceivedFromAppLinks onNavigate={onNavigate} />}

          {adminTab === 'settings' && (
            <>
              <Panel className="p-5 space-y-4">
                <h2 className="text-base font-bold text-slate-900">Firm-wide Settings</h2>

                <div className="flex flex-wrap items-center justify-between gap-4 border-b hairline pb-4 text-xs">
                  <div>
                    <p className="font-bold text-slate-800">Dunning stages (days after due date)</p>
                    <p className="text-muted">Overdue applies automatically; further stages are suggested from these day thresholds.</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {([
                      ['erinnerung', 'Reminder'],
                      ['m1', 'Dunning 1'],
                      ['m2', 'Dunning 2'],
                      ['m3', 'Dunning 3'],
                      ['inkasso', 'Collection'],
                    ] as const).map(([key, label]) => (
                      <label key={key} className="flex flex-col gap-1 text-[11px] text-muted">
                        {label}
                        <input
                          type="number"
                          value={stageDays[key]}
                          onChange={(e) => setStageDays((prev) => ({ ...prev, [key]: Number(e.target.value) || 0 }))}
                          className="h-9 w-20 rounded-lg border border-slate-200 px-2 text-xs font-mono text-slate-900"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 border-b hairline pb-4 text-xs">
                  <div>
                    <p className="font-bold text-slate-800">Flag client red from … overdue invoices</p>
                    <p className="text-muted">Applies to overdue and all dunning stages in the client overview.</p>
                  </div>
                  <input
                    type="number"
                    min={1}
                    value={flagMin}
                    onChange={(e) => setFlagMin(Math.max(1, Number(e.target.value) || 1))}
                    className="h-9 w-20 rounded-lg border border-slate-200 px-2 text-xs font-mono"
                  />
                </div>

                <div className="flex items-center justify-between gap-4 border-b hairline pb-4 text-xs">
                  <p className="font-bold text-slate-800">Push notification to client when overdue</p>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={pushOverdue}
                    onClick={() => setPushOverdue((v) => !v)}
                    className={`relative h-6 w-11 rounded-full transition ${pushOverdue ? 'bg-emerald-600' : 'bg-slate-200'}`}
                  >
                    <span className={`absolute top-0.5 size-5 rounded-full bg-white transition ${pushOverdue ? 'left-5' : 'left-0.5'}`} />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-4 border-b hairline pb-4 text-xs">
                  <p className="font-bold text-slate-800">Email to team when overdue &amp; at reminder</p>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={teamMail}
                    onClick={() => setTeamMail((v) => !v)}
                    className={`relative h-6 w-11 rounded-full transition ${teamMail ? 'bg-emerald-600' : 'bg-slate-200'}`}
                  >
                    <span className={`absolute top-0.5 size-5 rounded-full bg-white transition ${teamMail ? 'left-5' : 'left-0.5'}`} />
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
                  <div>
                    <p className="font-bold text-slate-800">Friday cut-off immediate notification (Sofortmeldung)</p>
                    <p className="text-muted">After this time, Monday 08:00 counts as received.</p>
                  </div>
                  <input
                    type="time"
                    value={fridayCutoff}
                    onChange={(e) => setFridayCutoff(e.target.value)}
                    className="h-9 w-28 rounded-lg border border-slate-200 px-2 text-xs font-mono"
                  />
                </div>
              </Panel>

              <Panel className="overflow-hidden">
                <div className="border-b hairline px-4 py-3 text-sm font-bold text-slate-900">
                  App Settings per Client
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-muted border-b hairline">
                      <tr>
                        <th className="px-4 py-2.5">No.</th>
                        <th className="px-4 py-2.5">Client</th>
                        <th className="px-4 py-2.5">Imm. notif.</th>
                        <th className="px-4 py-2.5">Lead (h)</th>
                        <th className="px-4 py-2.5">Company no.</th>
                        <th className="px-4 py-2.5">Team</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeClients.map((c) => (
                        <tr key={c.kd}>
                          <td className="px-4 py-2.5 font-mono">{c.kd}</td>
                          <td className="px-4 py-2.5 font-semibold text-slate-900">{c.name}</td>
                          <td className="px-4 py-2.5">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={c.sofort}
                              onClick={() =>
                                setClients((prev) => prev.map((x) => (x.kd === c.kd ? { ...x, sofort: !x.sofort } : x)))
                              }
                              className={`relative h-5 w-9 rounded-full transition ${c.sofort ? 'bg-emerald-600' : 'bg-slate-200'}`}
                            >
                              <span className={`absolute top-0.5 size-4 rounded-full bg-white transition ${c.sofort ? 'left-4' : 'left-0.5'}`} />
                            </button>
                          </td>
                          <td className="px-4 py-2.5">
                            <input
                              type="number"
                              value={c.lead}
                              onChange={(e) => {
                                const val = Number(e.target.value) || 0;
                                setClients((prev) => prev.map((x) => (x.kd === c.kd ? { ...x, lead: val } : x)));
                              }}
                              className="h-8 w-16 rounded-lg border border-slate-200 px-2 font-mono text-xs"
                            />
                          </td>
                          <td className="px-4 py-2.5">
                            <input
                              type="text"
                              value={c.bnr}
                              onChange={(e) => {
                                const val = e.target.value;
                                setClients((prev) => prev.map((x) => (x.kd === c.kd ? { ...x, bnr: val } : x)));
                              }}
                              className="h-8 w-28 rounded-lg border border-slate-200 px-2 font-mono text-xs"
                            />
                          </td>
                          <td className="px-4 py-2.5">
                            <select
                              value={c.team}
                              onChange={(e) => {
                                const val = e.target.value;
                                setClients((prev) => prev.map((x) => (x.kd === c.kd ? { ...x, team: val } : x)));
                              }}
                              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                            >
                              <option value="M. Niazi">M. Niazi</option>
                              <option value="Mustafa">Mustafa</option>
                              <option value="Team Dubai">Team Dubai</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="p-4 border-t hairline">
                  <Button size="sm" variant="primary" onClick={() => setNotice('Settings saved.')}>
                    Save Settings
                  </Button>
                </div>
              </Panel>
            </>
          )}
        </div>
      ) : (
        <>
          <AdminScreenDescriptionBanner screenKey="clients" />

          {/* 5 Kanzlei KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <Panel className="p-4">
              <p className="text-2xl font-bold text-slate-900 tabular-nums">{kpiStats.active}</p>
              <p className="text-xs text-muted">Active clients</p>
            </Panel>
            <Panel className="p-4">
              <p className="text-2xl font-bold text-emerald-700 tabular-nums">{kpiStats.complete}</p>
              <p className="text-xs text-muted">Complete (100%)</p>
            </Panel>
            <Panel className="p-4">
              <p className="text-2xl font-bold text-amber-700 tabular-nums">{kpiStats.inProg}</p>
              <p className="text-xs text-muted">In progress</p>
            </Panel>
            <Panel className="p-4">
              <p className="text-2xl font-bold text-rose-700 tabular-nums">{kpiStats.open}</p>
              <p className="text-xs text-muted">Open (0%)</p>
            </Panel>
            <Panel className="p-4 cursor-pointer hover:border-violet-300" onClick={() => onNavigate('review')}>
              <p className="text-2xl font-bold text-violet-700 tabular-nums">{kpiStats.reviewCount + openQuestions}</p>
              <p className="text-xs text-muted">Pending review &amp; queries</p>
            </Panel>
          </div>

          {/* Live Client Portal Sync: Submissions & Ask Client */}
          <Panel className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Client Portal Sync &amp; Quick Query</h3>
                <p className="text-xs text-muted">Live submissions from client portal and direct &quot;Ask client&quot; queries</p>
              </div>
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                {portalSubmissions.filter((s) => s.status === 'new').length} new submissions
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[180px_140px_1fr_auto] items-center">
              <select
                value={askClientKey}
                onChange={(e) => setAskClientKey(e.target.value)}
                className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs"
              >
                <option value="">All active clients</option>
                {clients.map((c) => (
                  <option key={c.kd} value={c.clientFolder}>{c.name} ({c.kd})</option>
                ))}
              </select>
              <select
                value={askClientArea}
                onChange={(e) => setAskClientArea(e.target.value as SyncArea)}
                className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs"
              >
                <option value="fibu">Bookkeeping</option>
                <option value="stamm">Company details</option>
                <option value="lohn">Payroll</option>
                <option value="post">Correspondence</option>
                <option value="vert">Contracts</option>
              </select>
              <input
                type="text"
                value={askClientText}
                onChange={(e) => setAskClientText(e.target.value)}
                placeholder="Ask client (e.g. Please upload November bank statement)..."
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs"
              />
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  if (!askClientText.trim()) return;
                  pushAdminQuery({
                    clientKey: askClientKey,
                    area: askClientArea,
                    refLabel: `Office query (${askClientArea.toUpperCase()})`,
                    from: 'FinTax Admin',
                    text: askClientText.trim(),
                  });
                  setAskClientText('');
                  setNotice('Query sent to Client Portal.');
                }}
              >
                Ask client
              </Button>
            </div>

            {portalSubmissions.length > 0 && (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/50">
                {portalSubmissions.slice(0, 5).map((sub) => (
                  <div key={sub.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                    <div>
                      <span className="font-bold text-slate-900">{sub.companyName || sub.clientKey}</span> ·{' '}
                      <span className="font-semibold text-[#0B7F99]">{sub.title}</span>
                      <div className="text-[11px] text-slate-500">{sub.detail}</div>
                      {sub.files && sub.files.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {sub.files.map((file) => (
                            <span
                              key={file.id}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700"
                            >
                              <Paperclip className="size-3" />
                              {file.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    {sub.status === 'new' ? (
                      <button
                        type="button"
                        onClick={() => setPortalSubmissions(markSubmissionReviewed(sub.id))}
                        className="rounded-lg bg-[#1E7A4F] px-2.5 py-1 text-[11px] font-bold text-white"
                      >
                        Mark reviewed
                      </button>
                    ) : (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">Reviewed</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Panel>

          {/* Toolbar */}
          <Panel className="p-3.5 flex flex-wrap items-center gap-2 text-xs">
            <label className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search: name, client no., tax no., tax office..."
                className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3"
              />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {([
                ['all', 'All'],
                ['ok', 'Complete'],
                ['warn', 'In progress'],
                ['bad', 'Open'],
                ['dunning', `Dunning (${kpiStats.dunningFlagged})`],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setProgressFilter(key)}
                  className={`min-h-[34px] rounded-full px-3 py-1 font-semibold transition ${
                    progressFilter === key ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setNewClientOpen(true)}>
              New client
            </Button>
          </Panel>

          {/* MOBILE CARDS (< md) */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {filteredClients.map((c) => {
              const p = clientProgress(c);
              const appCount = appItemsForClient(c);
              const isFlagged = c.overdueInvoices >= flagMin;
              return (
                <Panel
                  key={c.kd}
                  onClick={() => {
                    setHighlightField(null);
                    setSelectedKd(c.kd);
                  }}
                  className={`p-4 space-y-3 cursor-pointer ${isFlagged ? 'border-rose-300 bg-rose-50/30' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-500">#{c.kd}</span>
                        <h3 className={`text-sm font-bold ${isFlagged ? 'text-rose-700' : 'text-slate-900'}`}>
                          {c.name}
                        </h3>
                      </div>
                      <p className="text-[11px] text-muted mt-0.5">{c.fa} · {c.clientFolder}</p>
                    </div>
                    {isFlagged && (
                      <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        ⚠ {c.overdueInvoices} overdue
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="h-2 flex-1 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full ${p === 100 ? 'bg-emerald-600' : p > 0 ? 'bg-amber-500' : 'bg-rose-600'}`}
                        style={{ width: `${p}%` }}
                      />
                    </div>
                    <span className="font-mono text-xs font-bold">{p}%</span>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {OVERVIEW_COLS.map((col) => {
                      const ok = Boolean(c.checks[col.key]);
                      return (
                        <span
                          key={col.key}
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {col.short}: {ok ? '✓' : '✗'}
                        </span>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                    <span className="text-muted">App items: <strong>{appCount}</strong></span>
                    <span className="font-bold text-[#13332B]">Open client →</span>
                  </div>
                </Panel>
              );
            })}
          </div>

          {/* DESKTOP ONBOARDING & OPERATIONS TABLE (md+) */}
          <Panel className="hidden md:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-muted border-b hairline">
                  <tr className="text-[10px] uppercase tracking-wider">
                    <th colSpan={3} className="px-3 py-1.5" />
                    <th colSpan={7} className="px-2 py-1.5 text-center border-x hairline">Documents</th>
                    <th colSpan={3} className="px-2 py-1.5 text-center bg-slate-100/80 border-r hairline">Internal</th>
                    <th colSpan={2} className="px-3 py-1.5" />
                  </tr>
                  <tr>
                    <th
                      className="px-3 py-2.5 cursor-pointer"
                      onClick={() => setSortBy((s) => ({ col: 'kd', dir: s.col === 'kd' ? (s.dir === 1 ? -1 : 1) : 1 }))}
                    >
                      No. {sortBy.col === 'kd' ? (sortBy.dir === 1 ? '▲' : '▼') : ''}
                    </th>
                    <th
                      className="px-3 py-2.5 cursor-pointer"
                      onClick={() => setSortBy((s) => ({ col: 'name', dir: s.col === 'name' ? (s.dir === 1 ? -1 : 1) : 1 }))}
                    >
                      Client {sortBy.col === 'name' ? (sortBy.dir === 1 ? '▲' : '▼') : ''}
                    </th>
                    <th className="px-3 py-2.5">Tax office</th>
                    {OVERVIEW_COLS.map((col) => (
                      <th key={col.key} className={`px-1.5 py-2.5 text-center ${col.isTask ? 'bg-slate-100/70' : ''}`}>
                        {col.short}
                      </th>
                    ))}
                    <th
                      className="px-3 py-2.5 cursor-pointer"
                      onClick={() => setSortBy((s) => ({ col: 'pc', dir: s.col === 'pc' ? (s.dir === 1 ? -1 : 1) : 1 }))}
                    >
                      Progress {sortBy.col === 'pc' ? (sortBy.dir === 1 ? '▲' : '▼') : ''}
                    </th>
                    <th className="px-3 py-2.5 text-center">App items</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredClients.map((c) => {
                    const p = clientProgress(c);
                    const appCount = appItemsForClient(c);
                    const isFlagged = c.overdueInvoices >= flagMin;
                    return (
                      <tr
                        key={c.kd}
                        onClick={() => {
                          setHighlightField(null);
                          setSelectedKd(c.kd);
                        }}
                        className={`cursor-pointer transition ${
                          isFlagged ? 'bg-rose-50/60 hover:bg-rose-50' : 'hover:bg-blue-50/40'
                        }`}
                      >
                        <td className="px-3 py-2.5 font-mono text-slate-600">{c.kd}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-1.5">
                            <p className={`font-bold ${isFlagged ? 'text-rose-700' : 'text-slate-900'}`}>{c.name}</p>
                            {isFlagged && (
                              <span className="rounded bg-rose-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                                ⚠ {c.overdueInvoices}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-muted font-mono">{c.clientFolder}</p>
                        </td>
                        <td className="px-3 py-2.5 text-slate-600">{c.fa.replace('Finanzamt ', '')}</td>
                        {OVERVIEW_COLS.map((col) => {
                          const ok = Boolean(c.checks[col.key]);
                          return (
                            <td
                              key={col.key}
                              onClick={(e) => {
                                e.stopPropagation();
                                setHighlightField(col.key);
                                setSelectedKd(c.kd);
                              }}
                              className={`px-1.5 py-2.5 text-center font-bold ${col.isTask ? 'bg-slate-50/70' : ''}`}
                            >
                              <span className={ok ? 'text-emerald-700' : 'text-rose-600 opacity-80'}>
                                {ok ? '✓' : '✗'}
                              </span>
                            </td>
                          );
                        })}
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-14 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full ${p === 100 ? 'bg-emerald-600' : p > 0 ? 'bg-amber-500' : 'bg-rose-600'}`}
                                style={{ width: `${p}%` }}
                              />
                            </div>
                            <span className="font-mono text-[11px]">{p}%</span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          {appCount > 0 ? (
                            <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700">
                              {appCount}
                            </span>
                          ) : (
                            <span className="text-muted">–</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredClients.length === 0 && (
                    <tr>
                      <td colSpan={15} className="px-4 py-8 text-center text-muted">
                        No clients match your search.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Panel>

          {/* Archive Section */}
          <Panel className="overflow-hidden">
            <button
              type="button"
              onClick={() => setShowArchive((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <span>Archive ({archivedClients.length})</span>
              <span>{showArchive ? '▾' : '▸'}</span>
            </button>
            {showArchive && (
              <div className="divide-y divide-slate-100 border-t hairline">
                {archivedClients.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-muted">No archived clients.</p>
                ) : (
                  archivedClients.map((c) => (
                    <div key={c.kd} className="flex items-center justify-between px-4 py-2.5 text-xs">
                      <span>
                        <span className="font-mono text-muted mr-2">{c.kd}</span>
                        <strong className="text-slate-900">{c.name}</strong>
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setClients((prev) => prev.map((x) => (x.kd === c.kd ? { ...x, status: 'aktiv' } : x)));
                          setNotice(`Reactivated ${c.name}.`);
                        }}
                      >
                        Reactivate
                      </Button>
                    </div>
                  ))
                )}
              </div>
            )}
          </Panel>
        </>
      )}

      {/* + New Client Modal */}
      {newClientOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4">
          <form
            onSubmit={handleCreateNewClient}
            className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-white p-5 shadow-xl space-y-3 text-xs max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b hairline pb-2">
              <h3 className="text-base font-bold text-slate-900">New Client</h3>
              <button type="button" onClick={() => setNewClientOpen(false)}><X className="size-4 text-slate-500" /></button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Name *</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Client No. *</label>
                <input
                  type="text"
                  required
                  value={newKd}
                  onChange={(e) => setNewKd(e.target.value)}
                  placeholder={String(Math.max(750, ...clients.map((c) => c.kd)) + 1)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold mb-1">Kind</label>
              <select
                value={newArt}
                onChange={(e) => setNewArt(e.target.value as 'kunde' | 'eigene')}
                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3"
              >
                <option value="kunde">Client</option>
                <option value="eigene">Own</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold mb-1">Street</label>
              <input
                type="text"
                value={newStreet}
                onChange={(e) => setNewStreet(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200 px-3"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Postcode</label>
                <input
                  type="text"
                  value={newPlz}
                  onChange={(e) => setNewPlz(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">City</label>
                <input
                  type="text"
                  value={newOrt}
                  onChange={(e) => setNewOrt(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Email</label>
                <input
                  type="email"
                  value={newMail}
                  onChange={(e) => setNewMail(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Mobile</label>
                <input
                  type="text"
                  value={newMob}
                  onChange={(e) => setNewMob(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t hairline">
              <Button type="button" size="sm" variant="outline" onClick={() => setNewClientOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" variant="primary" disabled={creatingClient}>
                {creatingClient ? 'Creating...' : 'Create'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function ReceivedFromAppLinks({
  onNavigate,
}: {
  onNavigate: (screen: (typeof RECEIVED_APP_PAGES)[number]['screen']) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {RECEIVED_APP_PAGES.map((page) => (
        <button
          key={page.screen}
          type="button"
          onClick={() => onNavigate(page.screen)}
          className="rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-violet-300 hover:bg-violet-50/40"
        >
          <span className="block text-sm font-semibold text-slate-900">{page.label}</span>
          <span className="mt-1 block text-xs leading-5 text-slate-600">{page.summary}</span>
          <span className="mt-3 block text-xs font-semibold text-violet-700">Open page →</span>
        </button>
      ))}
    </div>
  );
}