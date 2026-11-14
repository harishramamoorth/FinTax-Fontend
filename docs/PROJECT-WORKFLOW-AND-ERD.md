# FinTax Project — Workflows, Use Cases, and Conceptual ERD

**Status:** Review draft · updated 2026-11-06  
**Basis:** Current frontend implementation in `Front end/FinTax-AI-Agent-frontend`. This describes observed behavior, not a confirmed final business specification.

Visuals: [team-requested production target](./PROJECT-WORKFLOW-DIAGRAM.svg) · [current browser-demo flow](./PROJECT-WORKFLOW-DEMO-DIAGRAM.svg).

## 1. Scope and implementation notes

The frontend contains two related but distinct areas:

1. **FinTax client/staff/admin workspaces** — monthly document collection and review, including a browser-based demo workflow.
2. **AI-agent task and workflow capabilities** — API clients and UI components for defining workflows, running tasks, and viewing execution events. These are separate from the monthly tax-document approval flow.

The FinTax role-based demo authenticates against demo accounts in the browser. Client uploads are processed locally, and demo records/files are persisted in browser storage (IndexedDB). The frontend also contains `/api` client calls for a separate backend-backed portal and agent features; that backend's implementation and database schema are not present in this workspace. Therefore, the ERDs below are **conceptual models inferred from frontend types and state**, not a verified production database schema.

## 2. FinTax monthly document workflow

```mermaid
flowchart TD
    A[Client signs in] --> B{Privacy consent accepted?}
    B -- No --> C[Show privacy notice]
    C -- Accept --> D[Open client workspace]
    C -- Decline --> A
    B -- Yes --> D
    D --> E[Choose monthly period and document area]
    E --> F[Select or capture documents]
    F --> G{File valid and within size limit?}
    G -- No --> H[Show upload error; client selects another file]
    H --> F
    G -- Yes --> I[Save original in browser IndexedDB]
    I --> J[Local validation, OCR/text reading, classification and field extraction]
    J --> K[Client reviews category, extracted fields and warnings]
    K --> L{Client saves reviewed document?}
    L -- No --> K
    L -- Yes --> M[Update monthly checklist and document history]
    M --> N{Required checklist complete and all documents ready?}
    N -- No --> E
    N -- Yes --> O[Client confirms and submits month]
    O --> P[Month becomes submitted and client editing is locked]
    P --> Q[Staff opens review]
    Q --> R[Run deterministic month checks]
    R --> S{Any unresolved error-level findings?}
    S -- Yes --> T[Staff corrects/reviews findings or requests information]
    T --> U[Month becomes changes requested]
    U --> V[Client responds, replaces/uploads documents or updates checklist]
    V --> O
    S -- No --> W[Staff approves month]
    W --> X[Month becomes completed]
    X --> Y[Download review report and/or placeholder accounting CSV]
```

### Current rules represented in the frontend

- The monthly checklist requires bank statements, purchase invoices, sales invoices, receipts, cash-book records, and payroll documents. Tax-office correspondence is optional.
- A required item can be marked **not applicable** if the client enters a reason.
- Submission is blocked while required checklist items are missing, documents are still processing, extracted documents have not been saved by the client, or document processing requires action.
- Submitted, in-review, and completed periods are read-only to the client. A staff request returns the month to `changes_requested`; the client can then update and resubmit.
- Staff analysis checks for missing checklist items, dates outside the selected month, invoice arithmetic mismatches, low OCR confidence, possible duplicates, upcoming correspondence deadlines, and (where data exists) bank balance continuity.
- Approval is blocked while an error-level finding remains. Warnings are review prompts, not automatic blockers.
- The “Agenda” CSV is explicitly a placeholder export, not a live accounting-system integration.

## 2.1 Team-requested production target and acceptance criteria

The target below incorporates the team feedback. It is a specification, not a claim that the current browser demo already provides the integrations. A client identity is scoped to one company; a production multi-company selector and access enforcement must be backed by the authenticated server identity.

```mermaid
flowchart TD
    subgraph ADMIN["Admin panel"]
        A[Create client and staff accounts]
        A --> B[Assign access and permissions]
        B --> C[Configure Drive, processing, SKR03 and Agenda mapping]
    end
    subgraph CLIENT["Client panel"]
        D[Sign in and select company, year and month]
        D --> E[Upload in one of four areas]
        E --> F{File valid?}
        F -- No --> G[Correct file and retry]
        G --> E
        F -- Yes --> H{Upload area}
        H --> I[Formation documents]
        H --> J[Payroll]
        H --> K[Correspondence and other]
        H --> L[Accounting: invoices and bank statements]
    end
    C -. setup .-> D
    I --> M[Drive storage-only]
    J --> M
    K --> M
    L --> N[Save financial originals to client Drive folder]
    subgraph SYSTEM["Server and AI processing"]
        N --> O[Idempotent sync and queue]
        O --> P[Extract financial data and propose SKR03 entries]
        P --> Q[Validate and match invoice payments once]
    end
    subgraph STAFF["Staff panel"]
        Q --> R[Compare original with proposed entries]
        R --> S{Ready to approve?}
        S -- No --> T[Correct entries or request documents]
        T --> R
        S -- Yes --> U[Approve accounting entries]
        U --> V[Generate configured Agenda-compatible CSV]
        V --> W[Save versioned CSV to client SKR03 Drive folder]
        W --> X[Staff imports into Agenda; client views if permitted]
    end
```

### Acceptance checklist

| # | Acceptance criterion | Current frontend status |
|---|---|---|
| 1 | Client selects company and reporting year/month, then uploads into all four sections. | Period selection and four areas exist; demo login fixes the client company. Production company selection is not connected. |
| 2 | Originals appear in the correct Google Drive folders. | Not implemented. Files are stored in browser IndexedDB; folder values are local metadata, not Drive paths. |
| 3 | Formation, payroll, correspondence and other documents remain storage-only. | Not implemented. The demo currently performs local OCR on uploads across areas. |
| 4 | Financial invoices and bank statements synchronize and process automatically. | Not implemented. Local OCR is available; there is no server/Drive synchronization pipeline. |
| 5 | Staff compare originals, correct entries and resolve warnings. | Partial demo support: staff review/correction exists, but it does not compare a Drive original or operate on a production ledger. |
| 6 | Matched invoice payments do not duplicate income or expenses. | Not implemented. There is no transaction matching or posting ledger. |
| 7 | Approved CSVs appear in the correct customer's SKR03 folder. | Not implemented. The demo downloads a placeholder CSV and does not write to Drive. |
| 8 | Retrying sync or processing creates no duplicate entries. | Not implemented. There is no durable production idempotency mechanism. |
| 9 | Clients cannot access another client's files. | Demo selectors scope client views; production API/storage authorization and isolation are not present in this frontend workspace. |
| 10 | A representative export imports in the actual Agenda configuration. | Not implemented. The export is a placeholder and no Agenda test configuration is available. |

### Production integration blockers

- Add an authenticated backend with server-side client/period authorization, durable document records, audit history, and idempotency keys.
- Configure Google Drive credentials and confirm the authoritative per-client folder IDs/naming and retention policy.
- Implement financial-only processing and bank/invoice matching with accounting-approved duplicate rules.
- Obtain the target customer's Agenda SKR03 import specification and a safe test configuration; validate a representative CSV before enabling production exports.

Until these dependencies are implemented and acceptance-tested, the production target must not be presented as a completed live integration.

### State transitions

```mermaid
stateDiagram-v2
    [*] --> Open
    Open --> Submitted: client submits after readiness checks
    Submitted --> InReview: staff starts review
    Submitted --> ChangesRequested: staff returns directly
    InReview --> ChangesRequested: staff requests changes
    InReview --> Completed: staff approves with no error findings
    ChangesRequested --> Submitted: client resolves request and resubmits
```

Document processing/review status is separate from the monthly period status. Document statuses include `processing`, `review`, `approved`, `password_required`, `action_required`, `needs_information`, and `rejected`.

## 3. AI-agent task and workflow lifecycle

```mermaid
flowchart LR
    A[User enters task prompt] --> B[Choose default pipeline or saved workflow]
    B --> C[Optionally allow web search]
    C --> D[POST task to backend API]
    D --> E[Queued/running task]
    E --> F[Agent and tool events stream to execution view]
    F --> G{Task terminal state}
    G -- Completed --> H[Show result, validation and sources]
    G -- Failed --> I[Show error and execution log]
    G -- Cancelled --> J[Show cancellation state]
    E --> K[User may cancel]
    K --> J
```

The workflow builder supports arranging agent nodes and edges, configuring nodes, validating the graph, saving/updating a workflow, and executing it with a prompt. The API types include planner, research, execution, analysis, validation, and response agents, but the exact runtime behavior is controlled by the backend and is not verifiable from this frontend alone.

## 4. Use cases

| Actor | Use case | Expected outcome |
|---|---|---|
| Client | Sign in and accept privacy notice | Access own client workspace |
| Client | Upload or capture accounting, payroll, formation, or correspondence documents | Document is categorized and locally processed; original remains in browser storage in the demo |
| Client | Review OCR text/fields, correct data, and save | Client-approved extraction is attached to the selected period |
| Client | Complete checklist, explain non-applicable items, and submit a month | Period is queued for staff review and becomes read-only |
| Client | Respond to a staff request or upload a replacement | Requested information is sent back for review; period can be resubmitted |
| Staff | View assigned clients and submitted periods | Work queue reflects staff-visible clients and period states |
| Staff | Start a review and inspect deterministic findings | Findings, evidence, and suggested actions are available |
| Staff | Correct/review a finding or request client information | Finding is resolved or the period returns to the client with a follow-up |
| Staff | Approve a clean period | Period is marked completed; report and placeholder CSV may be downloaded |
| Admin | Manage demo profiles, role assignments, workspace settings, and export settings | Demo workspace configuration is updated |
| Agent user | Build, validate, save, and execute an agent workflow | A reusable workflow definition can be run as a task |
| Agent user | Submit a task, monitor events, cancel, and inspect results | Task ends as completed, failed, or cancelled with an execution record |

## 5. Conceptual ERD — FinTax operations

The diagram normalizes fields that are currently embedded in frontend objects for readability. `StaffAssignment` is the conceptual join represented in part by assigned staff IDs.

```mermaid
erDiagram
    USER ||--o{ STAFF_ASSIGNMENT : receives
    CLIENT ||--o{ STAFF_ASSIGNMENT : has
    CLIENT ||--o{ MONTHLY_PERIOD : owns
    MONTHLY_PERIOD ||--o{ CHECKLIST_ITEM : contains
    MONTHLY_PERIOD ||--o{ DOCUMENT : includes
    CLIENT ||--o{ DOCUMENT : uploads
    DOCUMENT ||--o| STORED_FILE : has
    DOCUMENT ||--o| OCR_EXTRACTION : produces
    OCR_EXTRACTION ||--o{ EXTRACTED_FIELD : contains
    MONTHLY_PERIOD ||--o| MONTH_ANALYSIS : analyzed_by
    MONTH_ANALYSIS ||--o{ FINDING : reports
    FINDING }o--o{ DOCUMENT : references
    MONTHLY_PERIOD ||--o{ TIMELINE_EVENT : records
    USER ||--o{ TIMELINE_EVENT : performs
    USER ||--o{ AUDIT_ENTRY : performs
    DOCUMENT ||--o{ AUDIT_ENTRY : affects
    MONTHLY_PERIOD ||--o{ AUDIT_ENTRY : affects
    CLIENT ||--o{ FOLLOW_UP_TASK : has
    DOCUMENT o|--o{ FOLLOW_UP_TASK : concerns

    USER {
        string id
        string name
        string email
        enum role
        boolean active
    }
    STAFF_ASSIGNMENT {
        string user_id
        string client_id
    }
    CLIENT {
        string id
        string company_name
        string country
        string currency
    }
    MONTHLY_PERIOD {
        string id
        string client_id
        int year
        int month
        enum status
        datetime submitted_at
        datetime completed_at
    }
    CHECKLIST_ITEM {
        string key
        string label
        boolean required
        enum state
        string not_applicable_reason
    }
    DOCUMENT {
        string id
        string client_id
        string period_id
        string category
        string file_name
        enum status
        decimal confidence
        datetime uploaded_at
    }
    STORED_FILE {
        string document_id
        blob original
        string mime_type
        int size_bytes
    }
    OCR_EXTRACTION {
        string document_id
        string engine
        string language
        string text
        decimal confidence
    }
    EXTRACTED_FIELD {
        string document_id
        string name
        string value
        decimal confidence
    }
    MONTH_ANALYSIS {
        string period_id
        datetime analyzed_at
    }
    FINDING {
        string id
        enum severity
        string title
        string evidence
        string recommended_solution
        enum suggested_action
    }
    TIMELINE_EVENT {
        string id
        string period_id
        string actor
        string action
        datetime at
    }
    AUDIT_ENTRY {
        string id
        string actor
        string role
        string action
        string target_id
        datetime at
    }
    FOLLOW_UP_TASK {
        string id
        string client_id
        string document_id
        string title
        string owner
        date due_date
        enum status
    }
```

## 6. Conceptual ERD — Agent workflows

```mermaid
erDiagram
    WORKFLOW ||--o{ WORKFLOW_NODE : contains
    WORKFLOW ||--o{ WORKFLOW_EDGE : connects
    WORKFLOW o|--o{ TASK : selected_for
    TASK ||--o{ TASK_EVENT : emits
    TASK ||--o| TASK_RESULT : produces
    TASK_EVENT }o--o| AGENT : reports
    TASK_EVENT }o--o| TOOL : invokes
    KNOWLEDGE_DOCUMENT ||--o{ KNOWLEDGE_TAG : tagged_with

    WORKFLOW {
        string id
        string name
        string description
        int version
    }
    WORKFLOW_NODE {
        string id
        string type
        string label
        json config
    }
    WORKFLOW_EDGE {
        string source_node_id
        string target_node_id
    }
    TASK {
        string id
        string prompt
        string workflow_id
        enum status
        enum mode
        datetime created_at
        datetime completed_at
    }
    TASK_EVENT {
        int id
        int sequence
        string event_type
        string agent
        string tool
        datetime created_at
    }
    TASK_RESULT {
        string task_id
        string result
        json result_data
    }
    AGENT {
        string key
        string name
        boolean enabled
    }
    TOOL {
        string name
        string description
        boolean side_effects
    }
    KNOWLEDGE_DOCUMENT {
        string id
        string title
        string content
        boolean agent_accessible
    }
    KNOWLEDGE_TAG {
        string document_id
        string tag
    }
```

## 7. Items to confirm with stakeholders

1. Is monthly accounting document collection and approval the primary release workflow, or should the AI-agent workflow be part of the same product journey?
2. Which users may approve a month, and should approval be limited to the assigned staff member or also available to admins?
3. Should every required checklist category apply to every client, country, and accounting period? Who is allowed to mark an item not applicable?
4. On a request for changes, can clients edit all documents in that month, or only the document/checklist items called out by staff?
5. What are the authoritative production rules for document retention, privacy consent, OCR processing location, and access/audit history?
6. Which accounting/export system is the target for the placeholder CSV, and what format/field mapping is required?
7. Should a replacement preserve the original document as history, replace it, or create a version linked to the same logical document?
8. For agent tasks, which node types, tools, web-search permissions, and approval gates are required in production?

## 8. Frontend source map

- Routing and role-based workspaces: `Front end/FinTax-AI-Agent-frontend/src/app/App.tsx`
- Demo authentication: `Front end/FinTax-AI-Agent-frontend/src/features/fintax/shared/demoAuth.ts`
- Monthly/document data shapes: `Front end/FinTax-AI-Agent-frontend/src/features/fintax/shared/storage/models.ts`
- Monthly checklist and period rules: `Front end/FinTax-AI-Agent-frontend/src/features/fintax/shared/storage/periods.ts`
- Month findings: `Front end/FinTax-AI-Agent-frontend/src/features/fintax/shared/storage/analyzeMonth.ts`
- Client upload and submission flow: `Front end/FinTax-AI-Agent-frontend/src/features/fintax/client/ClientWorkspace.tsx`
- Staff review and approval flow: `Front end/FinTax-AI-Agent-frontend/src/features/fintax/shared/MonthSubmissionsPanel.tsx`
- Demo persistence: `Front end/FinTax-AI-Agent-frontend/src/features/fintax/shared/storage/database.ts`
- Agent task and workflow API types: `Front end/FinTax-AI-Agent-frontend/src/types/api.ts`
- Agent task submission: `Front end/FinTax-AI-Agent-frontend/src/features/agents/TaskInputPanel.tsx`
- Workflow builder: `Front end/FinTax-AI-Agent-frontend/src/features/workflows/WorkflowBuilderPage.tsx`
