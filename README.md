# FinTax — Full-Stack Next.js Platform

FinTax is an AI-assisted financial advisory, tax document collection, monthly audit check, and SKR03 bookkeeping reconciliation platform.

---

## 🏗️ Project Architecture (Full-Stack Next.js App Router)

The project is structured as a modern full-stack **Next.js (App Router)** platform:

```
Fintax/
├── docs/                                  # Clean documentation, user guides & SVG workflows
│   ├── FinTax-Portal-User-Guide.pdf
│   ├── FinTax-Portal-User-Guide-Desktop.pdf
│   ├── FinTax-Portal-User-Guide.docx
│   ├── FinTax-Portal-User-Guide.html
│   ├── PROJECT-WORKFLOW-AND-ERD.md
│   ├── PROJECT-WORKFLOW-DEMO-DIAGRAM.svg
│   └── screenshots/
│
├── public/                                # Static assets
│   ├── favicon.svg
│   ├── fintax-logo.png
│   ├── manifest.webmanifest
│   ├── sw.js
│   └── tessdata/                          # OCR models (deu, eng, ara)
│
├── src/
│   ├── app/                               # Next.js App Router (Full Stack: UI + API)
│   │   ├── admin/                         # Admin portal routes
│   │   │   ├── page.tsx                   # /admin (Admin Portal Selector)
│   │   │   ├── staff/page.tsx             # /admin/staff (Staff Login)
│   │   │   ├── super-admin/page.tsx       # /admin/super-admin (Super Admin Login)
│   │   │   └── dashboard/page.tsx         # /admin/dashboard (Accounts & Management)
│   │   │
│   │   ├── client/                        # Client portal routes
│   │   │   └── dashboard/
│   │   │       ├── page.tsx               # /client/dashboard (Monthly Tax Checklist)
│   │   │       ├── upload/page.tsx        # /client/dashboard/upload
│   │   │       └── history/page.tsx       # /client/dashboard/history
│   │   │
│   │   ├── staff/                         # Staff portal routes
│   │   │   └── dashboard/page.tsx         # /staff/dashboard (Staff review & approvals)
│   │   │
│   │   ├── login/page.tsx                 # /login (Client & Portal Login)
│   │   │
│   │   ├── portal/                        # FinTax Portal shell routes
│   │   │   ├── layout.tsx                 # Portal AppShell wrapper
│   │   │   ├── page.tsx                   # /portal (Main Dashboard)
│   │   │   ├── documents/page.tsx         # /portal/documents
│   │   │   └── clients/page.tsx           # /portal/clients
│   │   │
│   │   ├── workspace/page.tsx             # /workspace (AI Agent Canvas)
│   │   ├── workflows/page.tsx             # /workflows (Visual Builder)
│   │   ├── tasks/page.tsx                 # /tasks (Task History)
│   │   ├── knowledge/page.tsx             # /knowledge (Knowledge Base)
│   │   ├── analytics/page.tsx             # /analytics (Analytics & Metrics)
│   │   ├── settings/page.tsx              # /settings (System Preferences)
│   │   │
│   │   ├── api/                           # Full-Stack Backend API Route Handlers
│   │   │   ├── health/route.ts            # GET /api/health
│   │   │   ├── auth/                      # /api/auth (login, me, logout, password)
│   │   │   ├── clients/route.ts           # /api/clients, /api/client/home
│   │   │   ├── accounts/route.ts          # /api/accounts (CRUD, reset, assign, disable)
│   │   │   ├── audit/route.ts             # GET /api/audit
│   │   │   ├── documents/route.ts         # GET & POST /api/documents (Multipart upload)
│   │   │   ├── settings/route.ts          # /api/settings, /api/settings/preferences
│   │   │   ├── dashboard/stats/route.ts   # GET /api/dashboard/stats
│   │   │   ├── analytics/summary/route.ts # GET /api/analytics/summary
│   │   │   ├── agents/route.ts            # GET & PUT /api/agents
│   │   │   ├── tools/route.ts             # GET /api/tools
│   │   │   ├── tasks/route.ts             # /api/tasks (create, cancel, retry, events)
│   │   │   ├── workflows/route.ts         # /api/workflows (meta, validate, execute)
│   │   │   └── knowledge/route.ts         # /api/knowledge (docs CRUD)
│   │   │
│   │   ├── layout.tsx                     # Root HTML layout & fonts
│   │   ├── providers.tsx                  # QueryClient, Theme, ErrorBoundary providers
│   │   ├── page.tsx                       # Root landing page (Role-based redirect)
│   │   └── not-found.tsx                  # 404 handler
│   │
│   ├── components/                        # Reusable UI components (layout, primitives, etc.)
│   ├── features/                          # Domain features (fintax, agents, analytics, etc.)
│   ├── hooks/                             # React hooks (queries, execution stream)
│   ├── lib/                               # Shared server DB & navigation shims
│   │   ├── navigation.tsx                 # Next.js navigation adapters
│   │   └── server/db.ts                   # Full-stack database & state store
│   ├── services/                          # API client & SSE streaming
│   ├── stores/                            # Zustand stores (auth, demo documents, UI)
│   ├── styles/                            # Tailwind & CSS design system
│   ├── types/                             # TypeScript definitions
│   └── utils/                             # Formatting & utilities
│
├── .env.example                           # Environment configuration
├── .gitignore                             # Clean Next.js gitignore
├── next.config.mjs                        # Next.js configuration
├── package.json                           # Next.js full-stack dependencies & scripts
├── postcss.config.js                      # PostCSS & Tailwind (CommonJS)
├── tailwind.config.js                     # Tailwind theme & content configuration (CommonJS)
├── tsconfig.json                          # Next.js TypeScript config
├── README.md                              # Complete architecture documentation
└── PROJECT-WORKFLOW-AND-ERD.md            # Workflow specification & ERD
```

---

## 🚀 Getting Started

### 1. Run the Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🔑 Demo Accounts & Portals

| Role | Portal URL | Username / Email | Password |
|---|---|---|---|
| **Client** | `/login` | `clientdemo` (Advisor ID: `7`) | `client123` |
| **Staff / Admin** | `/admin/staff` or `/admin` | Provisioned in the backend | Provisioned password |

---

## FastAPI OCR-to-bookings pipeline

The Next.js app and FastAPI backend are separate. The accounting pipeline runs
in `backend/` and uses the configured `DATABASE_URL` (PostgreSQL in the
deployment environment). Database connection failures no longer switch the
application to a local SQLite database. SQLAlchemy `create_all()` creates the
new tables; this repository does not currently have an Alembic migration
history.

```mermaid
flowchart LR
  A[Accounting upload] --> B[Existing OCR service]
  B --> C[OCR JSON adapter]
  C --> D[PostgreSQL extracted_document]
  D --> E[Anthropic classification and extraction]
  E --> F[Decimal arithmetic checks]
  F --> G[Counterparty resolution and SKR03 mapping]
  G --> H{Confidence and validation}
  H -->|Needs review| I[Staff review API]
  H -->|Valid| J[ready_for_export]
  I --> J
  J --> K[DATEV batch writer]
  K --> L[Three CSVs and Drive upload]
```

### Backend setup

From the repository root, copy `backend/.env.example` to `backend/.env` and
replace its PostgreSQL connection placeholder with the non-production or
deployment DSN used by your environment. Set `JWT_SECRET` to a unique random
value of at least 32 characters (for example, generate one with
`python -c "import secrets; print(secrets.token_urlsafe(48))"`). The Anthropic
key is intentionally blank in the template. Add it as `ANTHROPIC_API_KEY`;
the pipeline uses `claude-sonnet-5-5` for extraction and mapping. Token usage
is logged, but estimated costs are not calculated. Do not commit `backend/.env`.

Install backend dependencies and load the account chart:

```powershell
cd backend
.\venv\Scripts\python.exe -m pip install -r requirements.txt
.\venv\Scripts\python.exe scripts\extract_skr03_reference.py --source "C:\path\to\SKR 03 Account Compass (1).html"
.\venv\Scripts\python.exe scripts\load_skr03_catalog.py
.\venv\Scripts\python.exe -m scripts.create_staff_user
.\venv\Scripts\python.exe -m uvicorn main:app --reload
```

The staff-user command prompts for a username, work email, display name, role,
and password. Staff and admin sign-in now use this backend account and issue a
short-lived signed token; the old browser-only demo credentials are not accepted
for protected pipeline endpoints.

Run a client's monthly Anthropic Message Batch from the backend directory:

```powershell
.\venv\Scripts\python.exe -m scripts.run_monthly_pipeline --client-id <POSTGRES_CLIENT_UUID> --year 2026 --month 2
```

The command submits classification and extraction batches, polls their persisted
status, retries invalid structured output once, then maps extracted documents.
Schedule it with Windows Task Scheduler or the deployment scheduler after
setting the Anthropic key. A timed-out process leaves
batch state in PostgreSQL; resume it with
`.\venv\Scripts\python.exe -m scripts.run_monthly_pipeline --resume-run-id <RUN_UUID>`.
The staff API also exposes batch submission and polling.

The reference-only account scorer uses the 14 Compass postings and 6 quiz
accounts. Supply one prediction file per model (`<model>.json`) with a `cases`
array keyed by `case_id`:

```powershell
.\venv\Scripts\python.exe -m eval.run --models claude-model-a,claude-model-b --predictions-dir eval\predictions
```

It scores known account sides only; it does not call models or claim extraction,
tax-code, per-document-type, or cost-per-page accuracy.

The extraction script writes versioned JSON to `backend/data/skr03/`. The
database loader is repeatable and inserts/updates the `skr03_account` rows.
`backend/.env.example` is a template; do not copy it over an existing local
`.env` without preserving its PostgreSQL and Drive settings.

### Pipeline endpoints

All pipeline, booking-review, client accounting-settings, account-override,
and export endpoints require a signed staff/admin/advisor/manager bearer token.

| Endpoint | Purpose |
|---|---|
| `POST /api/auth/staff-login` | Authenticate a provisioned staff/admin account and issue a signed token |
| `POST /api/pipeline/ocr-sync` | Backfill OCR JSON records that match Accounting `drive_files` rows |
| `POST /api/pipeline/monthly-batches` | Submit a classification batch for one client and month |
| `GET /api/pipeline/monthly-batches/{run_id}` | Poll a batch; classification completion chains to extraction |
| `GET /api/pipeline/documents` | Inspect document pipeline status |
| `POST /api/pipeline/documents/{id}/process` | Classify and structurally extract OCR text |
| `POST /api/pipeline/documents/{id}/map` | Resolve counterparties and produce validated booking rows |
| `GET /api/bookings?status=needs_review&client_id=&year=&month=` | Staff review queue |
| `PATCH /api/bookings/{id}` | Correct accounts, tax code, or booking text; writes an audit row |
| `POST /api/bookings/{id}/approve` | Move a validated booking to `ready_for_export` |
| `PUT /api/clients/{id}/accounting-settings` | Configure legal form, accounting basis, bank account, VAT map, and DATEV settings |
| `PUT /api/clients/{id}/account-overrides/{account_nr}` | Set a client-specific account label or disable an account |
| `POST /api/exports` | Create the three-file delta batch when verified schemas are installed |

Accounting uploads persist an `extracted_document` linked to the SQL
`drive_files` UUID and retain the upload year/month. Payroll, formation, and
correspondence remain stored documents; automatic per-upload CSV generation is
disabled. The old `/api/accounting/upload` endpoint returns `410 Gone`.

### DATEV gate and current limitations

The exporter is schema-driven, but each file definition in
`backend/data/datev/` has `verified: false`. Export is disabled by default and
will return `503` until official DATEV schemas are verified, completed in those
three config files, the client's consultant/client numbers and fiscal-year
start are configured, and the client's BU-key map is confirmed. This is
intentional: the supplied text is not sufficient evidence for DATEV/Agenda
compatibility. No files are represented as import-ready.

The client-specific chart and Compass examples are teaching/reference data,
not a replacement for the pilot client's authoritative Agenda chart. OCR
records are linked by the adapter; OCR internals are unchanged. Uploads with
multiple distinct invoice/receipt references are routed to manual review, but
automatic PDF page splitting and logical-document grouping are not implemented.
The evaluation scorer covers only the supplied reference accounts; no sample
invoice/bank-statement scans or complete labeled gold set were provided, so a
meaningful end-to-end 95% accuracy result cannot yet be reported.

Focused, isolated tests:

```powershell
cd backend
$env:DATABASE_URL = "sqlite://"
.\venv\Scripts\python.exe -m unittest tests.test_accounting_pipeline tests.test_datev_batch_exporter tests.test_pipeline_routes tests.test_monthly_batches tests.test_eval -v
```

These unit tests use an in-memory SQLite fixture to avoid writing to a shared
PostgreSQL database; the model DDL is also compiled against the PostgreSQL
dialect. The application itself uses its configured PostgreSQL URL and does
not silently fall back to SQLite.
