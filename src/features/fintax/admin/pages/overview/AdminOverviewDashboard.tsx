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
  RefreshCw,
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
import {
  createBackendClientAccount,
  getBackendClientAccounts,
  updateBackendClientAccount,
  type BackendClientAccount,
} from '@/services/driveFiles';
import {
  askClientAboutSubmission,
  fetchAdminPortalSubmissions,
  markAdminPortalSubmissionReviewed,
  type AdminPortalArea,
} from '@/services/adminPortalSubmissions';
import {
  fetchAdminCompanyDetailsWorkspace,
  type AdminCompanyDetailsRecord,
} from '@/services/companyDetails';
import { subscribeLiveEvents } from '@/services/liveEvents';
import type { ClientPortalSubmission } from '../../../shared/portalSync';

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
  id: string;
  kd: string;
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
  overdueInvoices: number | null;
  openInvoiceEur: number | null;
  comment: string;
  checks: Record<string, boolean | undefined>;
  values: Record<string, string>;
  sources: Record<string, 'mandant' | 'intern' | ''>;
}

function clientProgress(c: KanzleiClientRecord): number | null {
  const knownChecks = OVERVIEW_COLS.filter((col) => c.checks[col.key] !== undefined);
  if (knownChecks.length === 0) return null;
  const done = knownChecks.filter((col) => Boolean(c.checks[col.key])).length;
  return Math.round((done / knownChecks.length) * 100);
}

function mapBackendClient(client: BackendClientAccount): KanzleiClientRecord {
  return {
    id: client.id,
    kd: client.client_number || client.username || client.id,
    clientFolder: client.client_folder,
    name: client.company_name,
    art: 'kunde',
    rf: '',
    branch: '',
    street: '',
    plz: '',
    ort: '',
    fa: '',
    stnr: '',
    mail: client.email || '',
    mob: '',
    grd: client.created_at || '',
    sofort: false,
    lead: 0,
    bnr: '',
    team: '',
    status: client.is_active ? 'aktiv' : 'archiv',
    overdueInvoices: null,
    openInvoiceEur: null,
    comment: '',
    checks: {},
    values: {},
    sources: {},
  };
}

function objectRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function textValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

const COMPANY_CHECKLIST_LINKS = [
  { field: 'd_ausweis', answerKeys: ['directors_id', 'ids'], dataKeys: [] },
  { field: 'd_steuerid', answerKeys: ['shareholders_tax_ids'], dataKeys: ['shareholders_tax_ids'] },
  { field: 'd_iban', answerKeys: ['business_bank', 'bank_account'], dataKeys: ['iban'] },
  { field: 'd_steuernr', answerKeys: ['tax_number'], dataKeys: ['tax_number'] },
  { field: 'd_bg', answerKeys: ['company_bg_number', 'bg_data'], dataKeys: ['bg_data'] },
  { field: 'd_bgpin', answerKeys: ['bg_pin'], dataKeys: ['bg_pin'] },
  { field: 'd_betrieb', answerKeys: ['company_number'], dataKeys: ['company_number'] },
] as const;

function mergeCompanyDetails(
  client: KanzleiClientRecord,
  record: AdminCompanyDetailsRecord | undefined,
): KanzleiClientRecord {
  if (!record) return client;

  const data = record.data || {};
  const answers = objectRecord(data.answers);
  const fieldSources = objectRecord(data.field_sources);
  const checks: KanzleiClientRecord['checks'] = {};
  const values: KanzleiClientRecord['values'] = {};
  const sources: KanzleiClientRecord['sources'] = {};

  for (const link of COMPANY_CHECKLIST_LINKS) {
    const linkedAnswers = link.answerKeys.map((key) => objectRecord(answers[key]));
    const directValue = link.dataKeys.map((key) => textValue(data[key])).find(Boolean) || '';
    const answerValue = linkedAnswers
      .map((answer) => textValue(answer.typedValue) || textValue(answer.summary))
      .find(Boolean) || '';
    const hasSubmittedValue = Boolean(
      directValue || linkedAnswers.some((answer) =>
        answer.done === true || Boolean(answer.fileId || answer.fileName || answer.typedValue || answer.summary),
      ),
    );
    const hasChecklistEntry = linkedAnswers.some((answer) => Object.keys(answer).length > 0);

    if (hasSubmittedValue || hasChecklistEntry) checks[link.field] = hasSubmittedValue;
    if (directValue || answerValue) values[link.field] = directValue || answerValue;

    const source = linkedAnswers
      .map((answer) => textValue(answer.source))
      .find(Boolean) || link.answerKeys
        .map((key) => textValue(fieldSources[key]))
        .find(Boolean);
    if (source) {
      sources[link.field.replace(/^d_/, '')] = source === 'by_fintax' ? 'intern' : 'mandant';
    } else if (hasSubmittedValue) {
      sources[link.field.replace(/^d_/, '')] = 'mandant';
    }
  }

  return {
    ...client,
    name: textValue(data.company_name) || client.name,
    fa: textValue(data.tax_office) || client.fa,
    stnr: textValue(data.tax_number) || client.stnr,
    checks: { ...checks, ...client.checks },
    values: { ...values, ...client.values },
    sources: { ...sources, ...client.sources },
  };
}

export default function AdminOverviewDashboard({
  onNavigate,
}: {
  documents?: any[];
  roleAssignments?: any[];
  reviewCount?: number;
  openQuestions?: number;
  onNavigate: (screen: any, tab?: any) => void;
}) {
  const [clients, setClients] = useState<KanzleiClientRecord[]>([]);
  const [clientsLoading, setClientsLoading] = useState(true);
  const [clientsError, setClientsError] = useState<string | null>(null);
  const [clientRefreshKey, setClientRefreshKey] = useState(0);
  const [companyDetails, setCompanyDetails] = useState<AdminCompanyDetailsRecord[]>([]);
  const [companyDetailsLoading, setCompanyDetailsLoading] = useState(true);
  const [companyDetailsError, setCompanyDetailsError] = useState<string | null>(null);
  const [companyDetailsRefreshKey, setCompanyDetailsRefreshKey] = useState(0);
  const [subView, setSubView] = useState<'clients' | 'settings'>('clients');
  const [clientTab, setClientTab] = useState<'master' | 'app'>('master');
  const [adminTab, setAdminTab] = useState<'settings' | 'invoices' | 'crm' | 'app'>('settings');
  const [selectedKd, setSelectedKd] = useState<string | null>(null);
  const [highlightField, setHighlightField] = useState<string | null>(null);

  // Filters & sorting
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<{ col: 'kd' | 'name' | 'pc'; dir: 1 | -1 }>({ col: 'kd', dir: 1 });
  const [notice, setNotice] = useState<string | null>(null);

  // + New Client Modal state
  const [newClientOpen, setNewClientOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newKd, setNewKd] = useState('');
  const [newMail, setNewMail] = useState('');
  const [creatingClient, setCreatingClient] = useState(false);
  const [clientActionId, setClientActionId] = useState<string | null>(null);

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
  const [portalSubmissions, setPortalSubmissions] = useState<ClientPortalSubmission[]>([]);
  const [portalLoading, setPortalLoading] = useState(true);
  const [portalRefreshKey, setPortalRefreshKey] = useState(0);
  const [portalError, setPortalError] = useState<string | null>(null);
  const [portalLastUpdatedAt, setPortalLastUpdatedAt] = useState<Date | null>(null);
  const [portalActionId, setPortalActionId] = useState<string | null>(null);
  const [askClientKey, setAskClientKey] = useState<string>('');
  const [askClientArea, setAskClientArea] = useState<AdminPortalArea>('fibu');
  const [askClientText, setAskClientText] = useState<string>('');
  const latestCompanyDetails = useMemo(() => {
    const latest = new Map<string, AdminCompanyDetailsRecord>();
    for (const record of companyDetails) {
      const current = latest.get(record.client_folder);
      if (!current || record.updated_at > current.updated_at) {
        latest.set(record.client_folder, record);
      }
    }
    return latest;
  }, [companyDetails]);
  const overviewClients = useMemo(
    () => clients.map((client) => mergeCompanyDetails(client, latestCompanyDetails.get(client.clientFolder))),
    [clients, latestCompanyDetails],
  );
  const activeClients = useMemo(() => overviewClients.filter((c) => c.status === 'aktiv'), [overviewClients]);

  useEffect(() => {
    const refreshClients = () => setClientRefreshKey((current) => current + 1);
    const refreshCompanyDetails = () => setCompanyDetailsRefreshKey((current) => current + 1);
    const unsubscribe = subscribeLiveEvents((event) => {
      if (event.type === 'clients_updated' || event.type === 'client_accounts_updated') {
        refreshClients();
      }
      if (event.type === 'client_area_updated' && (!event.area || event.area === 'stamm')) {
        refreshCompanyDetails();
      }
    });
    const interval = window.setInterval(() => {
      if (!document.hidden) {
        refreshClients();
        refreshCompanyDetails();
      }
    }, 30_000);
    const refreshOnFocus = () => {
      refreshClients();
      refreshCompanyDetails();
    };
    window.addEventListener('focus', refreshOnFocus);
    return () => {
      unsubscribe();
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshOnFocus);
    };
  }, []);

  useEffect(() => {
    let active = true;
    setClientsLoading(true);
    getBackendClientAccounts()
      .then((accounts) => {
        if (active) {
          setClients(accounts.map(mapBackendClient));
          setClientsError(null);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setClientsError(error instanceof Error ? error.message : 'Could not load clients from the backend.');
        }
      })
      .finally(() => {
        if (active) setClientsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [clientRefreshKey]);

  useEffect(() => {
    let active = true;
    setCompanyDetailsLoading(true);
    fetchAdminCompanyDetailsWorkspace()
      .then((workspace) => {
        if (active) {
          setCompanyDetails(workspace.records.filter((record) => record.record_type === 'company_details'));
          setCompanyDetailsError(null);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setCompanyDetailsError(error instanceof Error ? error.message : 'Could not load client company details.');
        }
      })
      .finally(() => {
        if (active) setCompanyDetailsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [companyDetailsRefreshKey]);

  useEffect(() => {
    const refresh = () => setPortalRefreshKey((current) => current + 1);
    const unsubscribe = subscribeLiveEvents((event) => {
      if (event.type === 'client_area_updated' && (!event.area || ['fibu', 'lohn', 'stamm', 'post', 'vert'].includes(event.area))) {
        refresh();
      }
    });
    const interval = window.setInterval(() => {
      if (!document.hidden) refresh();
    }, 30_000);
    window.addEventListener('focus', refresh);
    return () => {
      unsubscribe();
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  const portalClientFolders = useMemo(
    () => activeClients.map((client) => client.clientFolder).filter(Boolean),
    [activeClients],
  );

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setPortalLoading(true);
    setPortalError(null);
    fetchAdminPortalSubmissions(portalClientFolders, controller.signal)
      .then((submissions) => {
        if (active) {
          setPortalSubmissions(submissions);
          setPortalLastUpdatedAt(new Date());
        }
      })
      .catch((error: unknown) => {
        if (active && !(error instanceof Error && error.name === 'AbortError')) {
          setPortalError(error instanceof Error ? error.message : 'Could not load client portal submissions.');
        }
      })
      .finally(() => {
        if (active) setPortalLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [portalClientFolders, portalRefreshKey]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = activeClients.filter((c) => {
      if (
        q &&
        !c.name.toLowerCase().includes(q) &&
        !c.kd.toLowerCase().includes(q) &&
        !c.clientFolder.toLowerCase().includes(q) &&
        !c.stnr.toLowerCase().includes(q) &&
        !c.fa.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      const va = sortBy.col === 'kd' ? a.kd.toLowerCase() : sortBy.col === 'pc' ? clientProgress(a) ?? -1 : a.name.toLowerCase();
      const vb = sortBy.col === 'kd' ? b.kd.toLowerCase() : sortBy.col === 'pc' ? clientProgress(b) ?? -1 : b.name.toLowerCase();
      return (va > vb ? 1 : va < vb ? -1 : 0) * sortBy.dir;
    });
  }, [activeClients, search, sortBy]);

  const kpiStats = useMemo(() => {
    const linked = activeClients.filter((c) => clientProgress(c) !== null).length;
    return { active: activeClients.length, linked };
  }, [activeClients]);

  const appItemsForClient = (c: KanzleiClientRecord) => {
    const folder = c.clientFolder.toLowerCase().trim();
    const subMatches = portalSubmissions.filter(
      (s) => s.status === 'new' && folder && s.clientKey.toLowerCase() === folder,
    ).length;
    return subMatches;
  };

  const toggleDocCheck = (kd: string, key: string) => {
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

  const toggleTaskCheck = (kd: string, key: string) => {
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
      setNotice('Please enter both the client name and username.');
      return;
    }
    const slug = newKd.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '').slice(0, 40);
    if (!slug) {
      setNotice('Enter a valid client username.');
      return;
    }
    const password = `${crypto.randomUUID()}A!`;
    setCreatingClient(true);
    try {
      const created = await createBackendClientAccount({
        company_name: newName.trim(),
        email: newMail.trim() || undefined,
        client_folder: `07_${slug}`,
        username: slug,
        password,
      });
      setClientRefreshKey((current) => current + 1);
      setClients((prev) => [mapBackendClient(created), ...prev.filter((client) => client.id !== created.id)]);
      setClientsError(null);
      setNotice(`Client "${created.company_name}" created.`);
      setNewClientOpen(false);
      setNewName('');
      setNewKd('');
      setNewMail('');
    } catch (error: unknown) {
      setClientsError(error instanceof Error ? error.message : 'Could not create the client.');
    } finally {
      setCreatingClient(false);
    }
  };

  const selectedClient = useMemo(
    () => overviewClients.find((c) => c.kd === selectedKd) || null,
    [overviewClients, selectedKd],
  );

  // ==================== CLIENT DETAIL VIEW ====================
  if (selectedClient) {
    const pct = clientProgress(selectedClient);
    const barColor = pct === null ? 'bg-slate-300' : pct === 100 ? 'bg-emerald-600' : pct > 0 ? 'bg-amber-500' : 'bg-rose-600';
    const isFlagged = selectedClient.overdueInvoices !== null && selectedClient.overdueInvoices >= flagMin;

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
                {isFlagged && selectedClient.overdueInvoices !== null && (
                  <button
                    type="button"
                    onClick={() => setClientTab('app')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-800 hover:bg-rose-100"
                  >
                    <AlertTriangle className="size-3.5 text-rose-600" />
                    Dunning: please clarify ({selectedClient.overdueInvoices} overdue · €{(selectedClient.openInvoiceEur ?? 0).toFixed(2)})
                  </button>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-700">Account {selectedClient.kd}</span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-slate-600">{selectedClient.clientFolder}</span>
                <span className={`rounded-md px-2 py-0.5 font-semibold ${selectedClient.status === 'aktiv' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                  {selectedClient.status === 'aktiv' ? 'Active' : 'Archived'}
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600">{selectedClient.rf}</span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600">{selectedClient.branch}</span>
              </div>
            </div>
            <div className="text-right ml-auto sm:ml-0">
              <span className="text-2xl sm:text-3xl font-bold tabular-nums text-slate-900">{pct === null ? '—' : `${pct}%`}</span>
              <div className="mt-1 h-2 w-24 sm:w-28 rounded-full bg-slate-100 overflow-hidden">
                <div className={`h-full ${barColor}`} style={{ width: `${pct ?? 0}%` }} />
              </div>
            </div>
          </div>

          {/* App Items Bar */}
          <div className="flex flex-wrap items-center gap-1.5 border-t hairline pt-3 text-xs">
            <span className="font-semibold text-muted mr-1">App items:</span>
            {([
              ['a_stamm', 'Company details', () => onNavigate('company-details')],
              ['a_vert', 'Contracts', () => onNavigate('contracts')],
              ['a_post', 'Correspondence', () => onNavigate('correspondence')],
              ['a_fibu', 'Bookkeeping', () => onNavigate('bookkeeping')],
              ['a_lohn', 'Payroll', () => onNavigate('payroll')],
            ] as const).map(([key, label, action]) => (
              <button
                key={key}
                type="button"
                onClick={action}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <span>{label}</span>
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
              Review Queue ({portalSubmissions.filter((submission) => submission.status === 'new').length})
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
                  disabled={clientActionId === selectedClient.id}
                  onClick={() => {
                    setClientActionId(selectedClient.id);
                    void updateBackendClientAccount(selectedClient.id, { is_active: false })
                      .then(() => {
                        setClientRefreshKey((current) => current + 1);
                        setSelectedKd(null);
                        setNotice(`Archived ${selectedClient.name}.`);
                      })
                      .catch((error: unknown) => setClientsError(error instanceof Error ? error.message : 'Could not archive client.'))
                      .finally(() => setClientActionId(null));
                  }}
                >
                  {clientActionId === selectedClient.id ? 'Archiving…' : 'Archive'}
                </Button>
              ) : <span className="text-xs text-muted">Inactive account</span>}
            </div>
          </div>
        </Panel>

        {/* Sub-tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-1.5">
          <div className="flex flex-wrap gap-1">
            {([
              ['master', 'Company details & Master Data'],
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
                    const check = selectedClient.checks[doc.key];
                    const checked = check === true;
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
                              disabled
                              placeholder={doc.nrLabel}
                              aria-label={doc.label}
                              className="h-8 w-32 sm:w-36 rounded-lg border border-slate-200 px-2 text-xs"
                            />
                          )}
                          <span className="w-24 text-right text-[11px] text-muted">
                            {check === undefined ? 'Not connected' : checked ? 'Present' : 'Missing'}
                          </span>
                          <button
                            type="button"
                            role="switch"
                            disabled
                            aria-checked={checked}
                            className={`relative h-5 w-9 rounded-full transition ${checked ? 'bg-emerald-600' : 'bg-slate-200'} opacity-60`}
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
                    const check = selectedClient.checks[task.key];
                    const checked = check === true;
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
                          <span className="w-24 text-right text-[11px] text-muted">
                            {check === undefined ? 'Not connected' : checked ? 'Done' : 'Open'}
                          </span>
                          <button
                            type="button"
                            role="switch"
                            disabled
                            aria-checked={checked}
                            className={`relative h-5 w-9 rounded-full transition ${checked ? 'bg-emerald-600' : 'bg-slate-200'} opacity-60`}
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
                value=""
                disabled
                placeholder="Client notes are not connected to the backend."
                className="w-full rounded-xl border border-slate-200 p-2.5 text-xs"
              />
              <p className="text-[11px] text-slate-500">Master-data checks and notes will appear when their backend fields are available.</p>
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

          {(clientsError || companyDetailsError) && (
            <Panel role="alert" className="border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              {clientsError && <p>Could not load live client data: {clientsError}</p>}
              {companyDetailsError && <p>Could not sync company-detail checklist data: {companyDetailsError}</p>}
            </Panel>
          )}

          {/* Live client and submission counts */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <Panel className="p-4">
              <p className="text-2xl font-bold text-slate-900 tabular-nums">{kpiStats.active}</p>
              <p className="text-xs text-muted">Active clients</p>
            </Panel>
            <Panel className="p-4">
              <p className="text-2xl font-bold text-emerald-700 tabular-nums">
                {companyDetailsLoading ? '…' : kpiStats.linked}
              </p>
              <p className="text-xs text-muted">Clients with linked checklist</p>
            </Panel>
            <Panel className="p-4">
              <p className="text-2xl font-bold text-amber-700 tabular-nums">
                {portalLoading ? '…' : portalSubmissions.length}
              </p>
              <p className="text-xs text-muted">Portal submissions</p>
            </Panel>
            <Panel className="p-4">
              <p className="text-2xl font-bold text-rose-700 tabular-nums">
                {portalLoading ? '…' : portalSubmissions.filter((submission) => submission.status === 'new').length}
              </p>
              <p className="text-xs text-muted">New submissions</p>
            </Panel>
            <Panel className="p-4">
              <p className="text-2xl font-bold text-violet-700 tabular-nums">
                {clientsLoading ? '…' : clientsError ? 'Offline' : 'Live'}
              </p>
              <p className="text-xs text-muted">Client directory</p>
            </Panel>
          </div>

          {/* Live Client Portal Sync: Submissions & Ask Client */}
          <Panel className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Client Portal Sync &amp; Quick Query</h3>
                <p className="text-xs text-muted">
                  Live updates with a 30-second refresh fallback
                  {portalLastUpdatedAt ? ` · Last synced ${portalLastUpdatedAt.toLocaleTimeString()}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                  {portalLoading ? 'Updating…' : `${portalSubmissions.filter((s) => s.status === 'new').length} new submissions`}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  icon={<RefreshCw className={`size-3.5 ${portalLoading || clientsLoading || companyDetailsLoading ? 'animate-spin' : ''}`} />}
                  onClick={() => {
                    setClientRefreshKey((current) => current + 1);
                    setCompanyDetailsRefreshKey((current) => current + 1);
                    setPortalRefreshKey((current) => current + 1);
                  }}
                  disabled={portalLoading || clientsLoading || companyDetailsLoading}
                >
                  {portalLoading || clientsLoading || companyDetailsLoading ? 'Refreshing…' : 'Refresh'}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[180px_140px_1fr_auto] items-center">
              <select
                value={askClientKey}
                onChange={(e) => setAskClientKey(e.target.value)}
                className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs"
              >
                <option value="">All active clients</option>
                {overviewClients.map((c) => (
                  <option key={c.kd} value={c.clientFolder}>{c.name} ({c.kd})</option>
                ))}
              </select>
              <select
                value={askClientArea}
                onChange={(e) => setAskClientArea(e.target.value as AdminPortalArea)}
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
                  const candidates = portalSubmissions
                    .filter((submission) => submission.area === askClientArea)
                    .filter((submission) => !askClientKey || submission.clientKey === askClientKey)
                    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
                  const targetClientKeys = new Set<string>();
                  const targets = candidates.filter((submission) => {
                    if (targetClientKeys.has(submission.clientKey)) return false;
                    targetClientKeys.add(submission.clientKey);
                    return true;
                  });
                  if (targets.length === 0) {
                    setPortalError('No client submission is available for this area. Select a client with a submission first.');
                    return;
                  }
                  setPortalError(null);
                  setPortalActionId('query');
                  void Promise.all(
                    targets.map((submission) =>
                      askClientAboutSubmission(askClientArea, submission.id, askClientText.trim()),
                    ),
                  )
                    .then(() => {
                      setAskClientText('');
                      setNotice(`Query sent to ${targets.length} client${targets.length === 1 ? '' : 's'}.`);
                      setPortalRefreshKey((current) => current + 1);
                    })
                    .catch((error: unknown) => {
                      setPortalError(error instanceof Error ? error.message : 'Could not send the client query.');
                    })
                    .finally(() => setPortalActionId(null));
                }}
                disabled={portalActionId !== null}
              >
                Ask client
              </Button>
            </div>

            {portalError && <p role="alert" className="text-xs font-medium text-rose-700">{portalError}</p>}

            {portalSubmissions.length === 0 && !portalError && (
              <p className="text-xs text-slate-500">
                {portalLoading ? 'Loading live submissions…' : 'No client submissions yet.'}
              </p>
            )}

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
                        disabled={portalActionId !== null}
                        onClick={() => {
                          setPortalError(null);
                          setPortalActionId(sub.id);
                          void markAdminPortalSubmissionReviewed(
                            sub.area as AdminPortalArea,
                            sub.id,
                          )
                            .then(() => setPortalRefreshKey((current) => current + 1))
                            .catch((error: unknown) => {
                              setPortalError(error instanceof Error ? error.message : 'Could not mark the submission reviewed.');
                            })
                            .finally(() => setPortalActionId(null));
                        }}
                        className="rounded-lg bg-[#1E7A4F] px-2.5 py-1 text-[11px] font-bold text-white"
                      >
                        {portalActionId === sub.id ? 'Saving…' : 'Mark reviewed'}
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
                placeholder="Search company, username, client folder, or email..."
                className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3"
              />
            </label>
            <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setNewClientOpen(true)}>
              New client
            </Button>
          </Panel>

          {/* MOBILE CARDS (< md) */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {filteredClients.map((c) => {
              const p = clientProgress(c);
              const appCount = appItemsForClient(c);
              const isFlagged = c.overdueInvoices !== null && c.overdueInvoices >= flagMin;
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
                        <span className="font-mono text-xs font-bold text-slate-500">{c.kd}</span>
                        <h3 className={`text-sm font-bold ${isFlagged ? 'text-rose-700' : 'text-slate-900'}`}>
                          {c.name}
                        </h3>
                      </div>
                      <p className="text-[11px] text-muted mt-0.5">{c.clientFolder}</p>
                    </div>
                    {isFlagged && c.overdueInvoices !== null && (
                      <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        ⚠ {c.overdueInvoices} overdue
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="h-2 flex-1 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full ${p === null ? 'bg-slate-300' : p === 100 ? 'bg-emerald-600' : p > 0 ? 'bg-amber-500' : 'bg-rose-600'}`}
                        style={{ width: `${p ?? 0}%` }}
                      />
                    </div>
                    <span className="font-mono text-xs font-bold">{p === null ? '—' : `${p}%`}</span>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {OVERVIEW_COLS.map((col) => {
                      const check = c.checks[col.key];
                      return (
                        <span
                          key={col.key}
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            check === undefined ? 'bg-slate-100 text-slate-500' : check ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {col.short}: {check === undefined ? '—' : check ? '✓' : '✗'}
                        </span>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                    <span className="text-muted">App items: <strong>{portalLoading ? '…' : appCount}</strong></span>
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
                      Account {sortBy.col === 'kd' ? (sortBy.dir === 1 ? '▲' : '▼') : ''}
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
                    const isFlagged = c.overdueInvoices !== null && c.overdueInvoices >= flagMin;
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
                            {isFlagged && c.overdueInvoices !== null && (
                              <span className="rounded bg-rose-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                                ⚠ {c.overdueInvoices}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-muted font-mono">{c.clientFolder}</p>
                        </td>
                        <td className="px-3 py-2.5 text-slate-600">{c.fa || '—'}</td>
                        {OVERVIEW_COLS.map((col) => {
                          const check = c.checks[col.key];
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
                              <span className={check === undefined ? 'text-slate-400' : check ? 'text-emerald-700' : 'text-rose-600 opacity-80'}>
                                {check === undefined ? '—' : check ? '✓' : '✗'}
                              </span>
                            </td>
                          );
                        })}
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-14 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full ${p === null ? 'bg-slate-300' : p === 100 ? 'bg-emerald-600' : p > 0 ? 'bg-amber-500' : 'bg-rose-600'}`}
                                style={{ width: `${p ?? 0}%` }}
                              />
                            </div>
                            <span className="font-mono text-[11px]">{p === null ? '—' : `${p}%`}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          {portalLoading ? (
                            <span className="text-muted">…</span>
                          ) : appCount > 0 ? (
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
                        {clientsLoading ? 'Loading clients…' : clientsError ? 'Client data could not be loaded.' : search ? 'No clients match your search.' : 'No clients found in the backend.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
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
                <label className="block font-semibold mb-1">Username *</label>
                <input
                  type="text"
                  required
                  value={newKd}
                  onChange={(e) => setNewKd(e.target.value)}
                  placeholder="client.username"
                  className="h-9 w-full rounded-xl border border-slate-200 px-3 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold mb-1">Email</label>
              <input
                type="email"
                value={newMail}
                onChange={(e) => setNewMail(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200 px-3"
              />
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