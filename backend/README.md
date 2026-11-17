# FinTax backend

This is the separate FastAPI service for the FinTax portal. It uses PostgreSQL
for document metadata, processing results, and audit history. Uploaded originals
are written to Google Drive and are not stored in PostgreSQL.

## Current status

- Implemented: API skeleton, JWT validation boundary, PostgreSQL models and
  migration, upload metadata, per-client SHA-256 deduplication, Google Drive
  storage, OCR/extraction processing, validation, and processing-result
  persistence.
- Upload folders use
  `<client>/<document-family>/<year>/<MM>/...`, with zero-padded month names
  (`01` through `12`). The default family names match the frontend's FiBu,
  LoBu, and correspondence conventions.
- Incoming purchase invoices and bank statements are queued after upload,
  fetched from Drive, passed through the configured OCR/extraction pipeline,
  validated, and saved as extraction drafts. Other document types are stored
  only. Outgoing invoices remain storage-only unless explicitly enabled in
  backend settings.
- Processing runs in FastAPI background tasks, so a process restart can leave
  a document queued. Staff can retry queued, failed, or review-needed documents
  through the API. A durable worker/queue is required before production
  deployment.
- Provider raw responses are not persisted; only the structured extraction,
  confidence, page count, and validation reasons are stored. Restricted raw
  response retention and re-scoring remain unimplemented.
- Staff correction/review actions, SKR03 proposal rules, monthly approval, and
  Agenda CSV export are not implemented yet. Extraction readiness is not
  accounting approval.
- The upload and storage tests use an in-memory fake. Live Drive access is
  intentionally unverified until the service-account access and client folder
  IDs are supplied.
- The Agenda CSV format is a placeholder until the import specification/sample
  is supplied. Export must not be approved for production before Agenda import
  validation.
- The January–June 2026 ZIP is treated as real client material and has not been
  opened, processed, or copied into the repository.

## Local setup

Python 3.11+ and PostgreSQL are required. From this directory:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e ".[dev]"
Copy-Item .env.example .env
```

Set `DATABASE_URL` and `JWT_SECRET_KEY` in `.env`, then create the database and
apply migrations:

```powershell
alembic upgrade head
uvicorn app.main:app --reload
```

The health endpoint is `GET /api/v1/health`. Interactive API documentation is
available at `/docs`.

Authentication accepts a signed HS256 bearer token with `sub`, `role`,
`client_ids`, `iss`, `aud`, and `exp` claims. The existing portal's production
auth integration is pending its user/role contract; access is denied when
authentication is not configured.

## Drive configuration

Configure `GOOGLE_DRIVE_ID` and `GOOGLE_SERVICE_ACCOUNT_FILE`. The service
account must already have access to the shared Drive. Store each client's Drive
root folder ID in the `clients.drive_folder_id` field. Do not commit credentials
or real client documents. Drive credentials, client folder IDs, and a safe test
Drive are not yet available, so only fake-storage tests can currently pass.

## Upload API

`POST /api/v1/documents` accepts multipart fields `file`, `client_id`, `year`,
`month`, and `category`. The category values follow the frontend document
types, including `purchase_invoice` and `bank_statement`. A `client` token may
upload only for a client ID in its `client_ids` claim; staff/admin auth and
client assignment integration will be wired to the portal's production auth
contract when supplied.

Each upload is hashed before storage. Repeated content for the same client is
rejected with HTTP 409. Originals are uploaded as new Drive files; they are not
silently overwritten. Financial-document uploads start an in-process background
task. `GET /api/v1/documents/{id}` returns status, and
`GET /api/v1/documents/{id}/processing` returns the latest extraction run.
Assigned staff/admin can retry a queued, failed, or review-needed document with
`POST /api/v1/documents/{id}/process`.
The backend accepts the frontend's PDF, common image, spreadsheet, CSV, TXT,
and DOCX types; unsupported extensions/MIME types are rejected.

## Pending inputs

- Google Workspace service-account credentials, shared Drive ID, and existing
  per-client Drive folder IDs/mapping rules (supply secrets locally only).
- Production portal auth token claims and staff-to-client assignment source.
- Agenda import sample/spec and successful test-import confirmation.
- Azure/LLM credentials and confirmed DPAs; use fakes until approved.
- Labelled documents with verified postings before pilot accuracy claims.
- Accountant-approved bank/invoice matching and posting treatment.
