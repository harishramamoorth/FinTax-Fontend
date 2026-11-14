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
| **Staff** | `/admin/staff` | `staffdemo` / `lena@fintax.demo` | `staff123` |
| **Admin** | `/admin` | `admindemo` / `admin@fintax.demo` | `admin123` |
