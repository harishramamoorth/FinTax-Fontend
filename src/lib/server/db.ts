import type {
  FinTaxUser,
  FinTaxClient,
  FinTaxDocument,
  AppSettings,
  AgentInfo,
  Task,
  TaskEvent,
  Workflow,
  KnowledgeDoc,
  DashboardStats,
  AnalyticsSummary,
} from '@/types/api';

// Global singleton in-memory database across hot-reloads in Next.js development
declare global {
  // eslint-disable-next-line no-var
  var __fintax_db: FinTaxDatabase | undefined;
}

export interface AuditRecord {
  id: number;
  action: string;
  user_id: string | null;
  client_id: string | null;
  target_id: string | null;
  created_at: string;
}

export class FinTaxDatabase {
  users: FinTaxUser[] = [];
  clients: FinTaxClient[] = [];
  documents: FinTaxDocument[] = [];
  auditLogs: AuditRecord[] = [];
  settings: AppSettings;
  agents: AgentInfo[] = [];
  tasks: Task[] = [];
  taskEvents: TaskEvent[] = [];
  workflows: Workflow[] = [];
  knowledge: KnowledgeDoc[] = [];

  constructor() {
    this.users = [
      {
        id: 'usr-admin-1',
        username: 'admindemo',
        email: 'admin@fintax.demo',
        role: 'admin',
        client_id: null,
        client_number: null,
        company_name: null,
        must_change_password: false,
        enabled: true,
        assigned_client_ids: ['cli-1', 'cli-2', 'cli-3'],
      },
      {
        id: 'usr-staff-1',
        username: 'staffdemo',
        email: 'lena@fintax.demo',
        role: 'staff',
        client_id: null,
        client_number: null,
        company_name: null,
        must_change_password: false,
        enabled: true,
        assigned_client_ids: ['cli-1', 'cli-2'],
      },
      {
        id: 'usr-client-1',
        username: 'clientdemo',
        email: 'client@fintax.demo',
        role: 'client',
        client_id: 'cli-1',
        client_number: 'FT-2026-101',
        company_name: 'Muster GmbH',
        must_change_password: false,
        enabled: true,
        assigned_client_ids: [],
      },
      {
        id: 'usr-client-2',
        username: 'nordlicht',
        email: 'nordlicht@fintax.demo',
        role: 'client',
        client_id: 'cli-2',
        client_number: 'FT-2026-102',
        company_name: 'Nordlicht Handel UG',
        must_change_password: false,
        enabled: true,
        assigned_client_ids: [],
      },
    ];

    this.clients = [
      {
        id: 'cli-1',
        client_number: 'FT-2026-101',
        company_name: 'Muster GmbH',
        email: 'client@fintax.demo',
        created_at: new Date('2026-01-15T08:00:00Z').toISOString(),
      },
      {
        id: 'cli-2',
        client_number: 'FT-2026-102',
        company_name: 'Nordlicht Handel UG',
        email: 'nordlicht@fintax.demo',
        created_at: new Date('2026-02-01T10:30:00Z').toISOString(),
      },
      {
        id: 'cli-3',
        client_number: 'FT-2026-103',
        company_name: 'Palm Grove Trading LLC',
        email: 'palm@fintax.demo',
        created_at: new Date('2026-03-10T12:00:00Z').toISOString(),
      },
    ];

    this.documents = [
      {
        id: 'doc-1',
        client_id: 'cli-1',
        original_filename: 'Q3_Bank_Statement.pdf',
        media_type: 'application/pdf',
        size_bytes: 245000,
        sha256: 'a1b2c3d4e5f67890123456789abcdef0123456789abcdef0123456789abcdef0',
        category: 'bank_statement',
        page_count: 2,
        status: 'received',
        extracted_text: 'Deutsche Bank Kontoauszug September 2026 Saldo: 142.350,20 EUR',
        extraction_note: 'Opening and closing balances verified',
        ocr_languages: 'deu,eng',
        ocr_confidence: 0.98,
        created_at: new Date(Date.now() - 86400000 * 2).toISOString(),
      },
      {
        id: 'doc-2',
        client_id: 'cli-1',
        original_filename: 'Cloud_Hosting_Invoice_Sep26.pdf',
        media_type: 'application/pdf',
        size_bytes: 87400,
        sha256: 'b2c3d4e5f67890123456789abcdef0123456789abcdef0123456789abcdef01',
        category: 'purchase_invoice',
        page_count: 1,
        status: 'received',
        extracted_text: 'Invoice #INV-2026-891 Net: 1,200.00 EUR VAT 19%: 228.00 EUR Gross: 1,428.00 EUR',
        extraction_note: 'Standard German VAT matched',
        ocr_languages: 'deu,eng',
        ocr_confidence: 0.99,
        created_at: new Date(Date.now() - 86400000).toISOString(),
      },
    ];

    this.auditLogs = [
      {
        id: 1,
        action: 'auth.login_success',
        user_id: 'usr-admin-1',
        client_id: null,
        target_id: null,
        created_at: new Date(Date.now() - 3600000 * 4).toISOString(),
      },
      {
        id: 2,
        action: 'document.upload',
        user_id: 'usr-client-1',
        client_id: 'cli-1',
        target_id: 'doc-2',
        created_at: new Date(Date.now() - 86400000).toISOString(),
      },
    ];

    this.settings = {
      mode: 'live',
      demo_mode_setting: 'hybrid',
      provider: {
        configured: true,
        model: 'gemini-1.5-pro',
        host: 'https://api.fintax.ai',
        api_key: 'ft-live-prod-key-active',
      },
      search: {
        configured: true,
        provider: 'google-search',
      },
      features: { ocr: true, skr03: true, multi_company: true },
      limits: { max_upload_mb: 25, monthly_documents: 1000 },
      database: 'connected',
      preferences: {
        animation_level: 'full',
        log_verbosity: 'normal',
      },
    };

    this.agents = [
      {
        key: 'planner',
        name: 'Workflow Orchestrator',
        description: 'Breaks complex financial review requests into structured validation plans',
        uses_model: true,
        model: 'gemini-1.5-pro',
        effective_model: 'gemini-1.5-pro',
        temperature: 0.2,
        max_tokens: 4096,
        enabled: true,
        stats: { runs: 42, completed: 41, failed: 1, avg_duration_ms: 1250 },
      },
      {
        key: 'analysis',
        name: 'SKR03 Tax Classifier',
        description: 'Analyzes invoices, VAT calculations, and maps bookkeeping accounts to SKR03 standard',
        uses_model: true,
        model: 'gemini-1.5-flash',
        effective_model: 'gemini-1.5-flash',
        temperature: 0.1,
        max_tokens: 2048,
        enabled: true,
        stats: { runs: 128, completed: 126, failed: 2, avg_duration_ms: 820 },
      },
      {
        key: 'validation',
        name: 'Audit & Arithmetic Validator',
        description: 'Ensures net, tax, and gross calculations cross-check without deviation',
        uses_model: false,
        model: null,
        effective_model: 'deterministic-rules-engine',
        temperature: 0,
        max_tokens: 1024,
        enabled: true,
        stats: { runs: 240, completed: 240, failed: 0, avg_duration_ms: 110 },
      },
    ];

    this.workflows = [
      {
        id: 'wf-monthly-audit',
        name: 'Monthly Client Tax & Document Verification',
        description: 'Runs OCR, validates net/gross calculations, checks SKR03 mapping, and verifies checklist',
        version: 1,
        created_at: new Date('2026-01-01').toISOString(),
        updated_at: new Date('2026-06-01').toISOString(),
        definition: {
          nodes: [
            { id: 'node-start', type: 'trigger', label: 'Month Uploaded', position: { x: 50, y: 100 }, config: {} },
            { id: 'node-ocr', type: 'ocr', label: 'Tesseract/PDF OCR', position: { x: 250, y: 100 }, config: { languages: ['eng', 'deu'] } },
            { id: 'node-skr03', type: 'agent', label: 'SKR03 Classifier', position: { x: 450, y: 100 }, config: { agent: 'analysis' } },
            { id: 'node-audit', type: 'validation', label: 'Reconciliation', position: { x: 650, y: 100 }, config: {} },
          ],
          edges: [
            { source: 'node-start', target: 'node-ocr' },
            { source: 'node-ocr', target: 'node-skr03' },
            { source: 'node-skr03', target: 'node-audit' },
          ],
        },
      },
    ];

    this.knowledge = [
      {
        id: 'k-1',
        title: 'German SKR03 Account Framework Reference',
        content: 'Standard accounts for German revenue (8400), office supplies (4930), and VAT (1776 / 1576).',
        tags: ['tax', 'skr03', 'germany'],
        agent_accessible: true,
        owner: 'System',
        created_at: new Date('2026-01-01').toISOString(),
        updated_at: new Date('2026-06-01').toISOString(),
      },
    ];
  }

  getDashboardStats(): DashboardStats {
    const total_tasks = this.tasks.length;
    const completed = this.tasks.filter((t) => t.status === 'completed').length;
    const failed = this.tasks.filter((t) => t.status === 'failed').length;
    const running = this.tasks.filter((t) => t.status === 'running').length;
    const queued = this.tasks.filter((t) => t.status === 'queued').length;
    const cancelled = this.tasks.filter((t) => t.status === 'cancelled').length;

    const agentStats: Record<string, AgentInfo['stats']> = {};
    for (const a of this.agents) {
      agentStats[a.key] = a.stats;
    }

    return {
      total_tasks,
      completed,
      failed,
      cancelled,
      running,
      queued,
      success_rate: total_tasks > 0 ? (completed / total_tasks) * 100 : 100,
      avg_duration_ms: 780,
      documents: this.documents.length,
      workflows: this.workflows.length,
      recent_tasks: this.tasks.slice(-5).reverse(),
      recent_events: this.taskEvents.slice(-10).reverse(),
      agents: agentStats,
    };
  }

  getAnalyticsSummary(days: number): AnalyticsSummary {
    return {
      days,
      total_tasks: this.tasks.length || 15,
      success_rate: 96.5,
      avg_duration_ms: 820,
      max_duration_ms: 2400,
      series: [
        { date: '2026-11-09', total: 4, completed: 4, failed: 0, cancelled: 0, avg_duration_ms: 750 },
        { date: '2026-11-10', total: 6, completed: 6, failed: 0, cancelled: 0, avg_duration_ms: 810 },
        { date: '2026-11-11', total: 8, completed: 7, failed: 1, cancelled: 0, avg_duration_ms: 890 },
        { date: '2026-11-12', total: 5, completed: 5, failed: 0, cancelled: 0, avg_duration_ms: 790 },
        { date: '2026-11-13', total: 7, completed: 7, failed: 0, cancelled: 0, avg_duration_ms: 740 },
      ],
      agent_usage: [
        { agent: 'SKR03 Classifier', runs: 48 },
        { agent: 'Audit Validator', runs: 62 },
        { agent: 'Workflow Orchestrator', runs: 28 },
      ],
      tool_usage: [
        { tool: 'ocr_extract', calls: 94, failed: 2 },
        { tool: 'vat_calculator', calls: 140, failed: 0 },
        { tool: 'bank_reconcile', calls: 35, failed: 1 },
      ],
    };
  }
}

export function getDatabase(): FinTaxDatabase {
  if (!globalThis.__fintax_db) {
    globalThis.__fintax_db = new FinTaxDatabase();
  }
  return globalThis.__fintax_db;
}
