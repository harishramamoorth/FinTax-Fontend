import type { DemoRoleAssignment } from '@/stores/demoDocumentsStore';

export type TodoRhythm = 'm' | 'q' | 'j';
export type TodoLegalForm = 'eu' | 'kg';
export type TodoStatus = 'o' | 'b' | 'e'; // Open, In progress, Done

export type TodoSectionId = 'sec_lohn' | 'sec_lfa' | 'sec_fibu' | 'sec_jahr';

export interface ClientTodoConfig {
  lohn: boolean;
  fibu_enabled: boolean;
  lfa: TodoRhythm;
  fibu: TodoRhythm;
  annual_enabled: boolean;
  rf: TodoLegalForm;
  start: string; // YYYY-MM
}

export interface TodoClientInfo {
  key: string;
  kd: string;
  name: string;
  status: 'aktiv' | 'archiv';
  configured: boolean;
  cfg: ClientTodoConfig;
}

export interface TodoPeriod {
  id: string;
  lbl: string;
  ov: boolean;
}

export interface TodoTaskDef {
  id: string;
  label: string;
}

export interface TodoSectionDef {
  id: TodoSectionId;
  title: string;
  color: string;
  periods: TodoPeriod[];
  tasks: TodoTaskDef[];
}

export interface OpenTodoItem {
  clientKey: string;
  kd: string;
  clientName: string;
  sec: TodoSectionId;
  secTitle: string;
  pid: string;
  plbl: string;
  taskId: string;
  task: string;
  due: Date;
  status: TodoStatus;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function emptyConfig(now: Date = new Date()): ClientTodoConfig {
  return {
    lohn: false,
    fibu_enabled: false,
    lfa: 'm',
    fibu: 'm',
    annual_enabled: false,
    rf: 'eu',
    start: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
  };
}

const listeners = new Set<() => void>();
let currentConfigMap: Record<string, ClientTodoConfig> = {};
let currentStatusMap: Record<string, Record<string, Record<string, TodoStatus>>> = {};

export function subscribeTodosStore(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyTodosStore() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  });
}

export function loadTodoConfigMap(): Record<string, ClientTodoConfig> {
  return currentConfigMap;
}

export function saveTodoConfigMap(map: Record<string, ClientTodoConfig>) {
  currentConfigMap = map;
  notifyTodosStore();
}

export function loadTodoStatusMap(): Record<string, Record<string, Record<string, TodoStatus>>> {
  return currentStatusMap;
}

export function saveTodoStatusMap(map: Record<string, Record<string, Record<string, TodoStatus>>>) {
  currentStatusMap = map;
  notifyTodosStore();
}

export function buildTodoClients(
  roleAssignments: DemoRoleAssignment[],
  cfgMap: Record<string, ClientTodoConfig>,
): TodoClientInfo[] {
  return roleAssignments
    .filter((client) => client.role === 'client' && client.active !== false)
    .map((client) => {
      const clientFolder = String(
        (client as DemoRoleAssignment & { client_folder?: string; clientFolder?: string }).client_folder
          || (client as DemoRoleAssignment & { clientFolder?: string }).clientFolder
          || client.id,
      );
      const configuration = cfgMap[clientFolder];
      return {
        key: clientFolder,
        kd: clientFolder,
        name: client.name,
        status: 'aktiv' as const,
        configured: Boolean(configuration),
        cfg: configuration ? { ...configuration } : emptyConfig(),
      };
    });
}

export function periodEnd(pid: string): Date {
  if (/^\d{4}-\d{2}$/.test(pid)) {
    const [y, m] = pid.split('-').map(Number);
    return new Date(y, m, 0, 23, 59, 59);
  }
  if (/^Q\d-\d{4}$/.test(pid)) {
    const q = Number(pid[1]);
    const y = Number(pid.slice(3));
    return new Date(y, q * 3, 0, 23, 59, 59);
  }
  const y = Number(pid) || new Date().getFullYear();
  return new Date(y, 11, 31, 23, 59, 59);
}

/**
 * Default deadline rules (to be confirmed by FinTax):
 * - Payroll tasks (sec_lohn): last day of the payroll month.
 * - Payroll tax return (sec_lfa) & Bookkeeping posting / VAT return (sec_fibu):
 *   10th of the month after the period (no permanent extension).
 * - Annual returns (sec_jahr): 31 July of the following year (internal target).
 */
export function deadlineOf(sec: TodoSectionId, pid: string): Date {
  const e = periodEnd(pid);
  if (sec === 'sec_lohn') {
    return new Date(e.getFullYear(), e.getMonth(), e.getDate(), 23, 59, 59);
  }
  if (sec === 'sec_jahr') {
    return new Date(e.getFullYear() + 1, 6, 31, 23, 59, 59);
  }
  return new Date(e.getFullYear(), e.getMonth() + 1, 10, 23, 59, 59);
}

export function genPerioden(start: string, rhythm: TodoRhythm, now: Date = new Date()): TodoPeriod[] {
  const out: TodoPeriod[] = [];
  const [rawSy, rawSm] = (start || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`).split('-').map(Number);
  const sy = Number.isFinite(rawSy) && rawSy > 2000 ? rawSy : now.getFullYear();
  const sm = Number.isFinite(rawSm) && rawSm >= 1 && rawSm <= 12 ? rawSm : 1;
  const Y = now.getFullYear();
  const M = now.getMonth() + 1;

  if (rhythm === 'm') {
    let y = sy;
    let m = sm;
    let guard = 0;
    while ((y < Y || (y === Y && m <= M)) && guard < 48) {
      out.push({
        id: `${y}-${String(m).padStart(2, '0')}`,
        lbl: `${MONTH_NAMES[m - 1]} ${y}`,
        ov: y < Y || (y === Y && m < M),
      });
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
      guard += 1;
    }
  } else if (rhythm === 'q') {
    let y = sy;
    let q = Math.ceil(sm / 3);
    const nq = Math.ceil(M / 3);
    let guard = 0;
    while ((y < Y || (y === Y && q <= nq)) && guard < 20) {
      out.push({
        id: `Q${q}-${y}`,
        lbl: `Q${q}/${y}`,
        ov: y < Y || (y === Y && q < nq),
      });
      q += 1;
      if (q > 4) {
        q = 1;
        y += 1;
      }
      guard += 1;
    }
  } else {
    for (let y = sy; y <= Y; y += 1) {
      out.push({
        id: String(y),
        lbl: `Year ${y}`,
        ov: y < Y,
      });
    }
  }

  return out.reverse();
}

export function todoSections(cfg: ClientTodoConfig, now: Date = new Date()): TodoSectionDef[] {
  const out: TodoSectionDef[] = [];
  if (cfg.lohn) {
    out.push({
      id: 'sec_lohn',
      title: 'Payroll – Monthly Tasks',
      color: '#7C3AED',
      periods: genPerioden(cfg.start, 'm', now),
      tasks: [
        { id: 'l1', label: 'Create payroll' },
        { id: 'l2', label: 'Send to client' },
        { id: 'l3', label: 'Client approval' },
        { id: 'l4', label: 'Send DEÜV' },
        { id: 'l5', label: 'Payroll to bookkeeping' },
        { id: 'l6', label: 'Close month' },
      ],
    });
    out.push({
      id: 'sec_lfa',
      title: 'Payroll – Tax Office',
      color: '#7C3AED',
      periods: genPerioden(cfg.start, cfg.lfa, now),
      tasks: [{ id: 'lfa', label: 'Payroll tax return' }],
    });
  }

  if (cfg.fibu_enabled) {
    out.push({
      id: 'sec_fibu',
      title: 'Bookkeeping',
      color: '#2B5FA8',
      periods: genPerioden(cfg.start, cfg.fibu, now),
      tasks: [
        { id: 'f1', label: 'Post bookkeeping' },
        { id: 'f2', label: 'Send VAT return' },
      ],
    });
  }

  if (cfg.annual_enabled) {
    const annualTasks: TodoTaskDef[] =
      cfg.rf === 'kg'
        ? [
            { id: 'j0', label: 'Annual accounts' },
            { id: 'j1', label: 'VAT return' },
            { id: 'j2', label: 'Trade tax return' },
            { id: 'j3', label: 'Corporate tax return' },
          ]
        : [
            { id: 'j1', label: 'VAT return' },
            { id: 'j2', label: 'Trade tax return' },
            { id: 'j4', label: 'Income tax return' },
          ];

    out.push({
      id: 'sec_jahr',
      title: 'Annual Returns',
      color: '#B45309',
      periods: genPerioden(cfg.start, 'j', now),
      tasks: annualTasks,
    });
  }

  return out;
}

export function getTodoStatus(
  statusMap: Record<string, Record<string, Record<string, TodoStatus>>>,
  clientKey: string,
  pid: string,
  taskId: string,
): TodoStatus {
  return statusMap[clientKey]?.[pid]?.[taskId] || 'o';
}

export function computeOpenTodos(
  clients: TodoClientInfo[],
  statusMap: Record<string, Record<string, Record<string, TodoStatus>>>,
  now: Date = new Date(),
): OpenTodoItem[] {
  const out: OpenTodoItem[] = [];
  clients
    .filter((c) => c.status === 'aktiv' && c.configured)
    .forEach((c) => {
      todoSections(c.cfg, now).forEach((sec) => {
        sec.periods.forEach((p) => {
          sec.tasks.forEach((t) => {
            const st = getTodoStatus(statusMap, c.key, p.id, t.id);
            if (st !== 'e') {
              out.push({
                clientKey: c.key,
                kd: c.kd,
                clientName: c.name,
                sec: sec.id,
                secTitle: sec.title,
                pid: p.id,
                plbl: p.lbl,
                taskId: t.id,
                task: t.label,
                due: deadlineOf(sec.id, p.id),
                status: st,
              });
            }
          });
        });
      });
    });
  return out;
}

export function daysUntilDeadline(due: Date, now: Date = new Date()): number {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDue = new Date(due.getFullYear(), due.getMonth(), due.getDate()).getTime();
  return Math.round((startOfDue - startOfToday) / 86_400_000);
}

export function computeOverdueTodoCount(roleAssignments: DemoRoleAssignment[], now: Date = new Date()): number {
  const clients = buildTodoClients(roleAssignments, currentConfigMap);
  const all = computeOpenTodos(clients, currentStatusMap, now);
  return all.filter((item) => daysUntilDeadline(item.due, now) < 0).length;
}
