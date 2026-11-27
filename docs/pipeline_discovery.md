# DATEV/SKR03 Pipeline Discovery

## Scope and evidence

This note records the backend state found before implementing the requested
OCR-to-bookings pipeline. The backend is under `backend/`; it is separate from
the browser-only monthly workflow and Next.js mock APIs documented elsewhere.
The supplied SKR03 Compass and DATEV export specification are input references,
not evidence that the current backend already implements their requirements.

## Existing database schema

SQLAlchemy models are registered in `backend/app/models.py`. `Base.metadata`
is currently created with `create_all()` from `backend/app/database.py` and
`backend/main.py`; there is no checked-in Alembic configuration or migrations
directory.

### `drive_files`

| Column | Meaning |
|---|---|
| `id` | UUID primary key |
| `client_folder` | Drive/client folder key |
| `category` | Upload category |
| `year`, `month` | Period supplied by the upload request; month may be null for CSVs |
| `is_csv` | Whether the row represents a CSV |
| `filename`, `mime_type`, `size_bytes` | Original file metadata |
| `drive_file_id` | Unique local/Google Drive file reference |
| `drive_folder_id` | Local/Google Drive folder reference |
| `uploaded_by`, `uploaded_at` | Uploader and timestamp |
| `is_deleted` | Soft-delete flag |
| `warning`, `document_type` | Upload validation warning and user-selected type |

There is **no document-processing status, OCR JSON, client UUID foreign key,
booking, or export batch** in this table.

### `client_accounts`

`id`, `username`, `password_hash`, `company_name`, `email`, `advisor_id`,
`advisor_firm`, `client_folder`, `country`, `currency`, `created_at`, and
`is_active`. `client_folder` is unique and is the current join key from uploads
to a client account.

## Upload and OCR record linkage

`POST /api/files/upload` in `backend/app/api.py` accepts `client_folder`,
`category`, `file`, `is_csv`, optional `year` and `month`, `uploaded_by`, and
`document_type`.

- If authenticated as a client, the server replaces the submitted folder with
  the token's `client_folder`; otherwise the submitted folder is validated.
- `year` and `month` default to the current date in the configured timezone.
  For a normal document, the stored `DriveFile` row has the resolved year/month.
- The Drive path is
  `clientauth/<client_folder>/<year>/<category>/<MM>/`; CSV uploads use
  `00_CSV` instead of the normal month folder.
- The original is first written under `backend/storage/<category>/<client_folder>`
  and a `DriveFile` row is committed. A FastAPI background task then attempts
  Google Drive synchronization and updates the row's Drive IDs.
- OCR is invoked synchronously after the file row is saved. The returned OCR
  record is **not stored in SQL and has no foreign key to `DriveFile`**.

`backend/app/services/paddle_ocr_service.py` persists OCR records in
`backend/storage/paddle_ocr_records.json` and source files in
`backend/storage/files/`. OCR record fields include `id`, `filename`,
`client_folder`, `category`, `document_type`, `uploaded_at`, `size_bytes`,
`ocr_engine`, `ocr_confidence`, `status`, `warning`,
`required_fields_status`, `lines_count`, `raw_text`, `lines`, `entities`,
`skr03_account`, `skr03_contra`, and `file_url`. Records are matched for
replacement by OCR ID or by `(filename, client_folder)`, not by SQL document ID.
They do not currently contain year/month. OCR status strings are
`Needs Re-upload / Unreadable`, `Needs Re-upload / Missing Required Fields`,
and `Completed & Verified`; these are quality/extraction outcomes, not booking
pipeline states.

For scanned images, native PaddleOCR is optional. PDF processing uses
`pypdf` text extraction; the service's PDF line boxes are explicitly simulated.
OCR data is therefore not guaranteed to be produced by PaddleOCR, despite the
engine label used in records.

## Existing accounting/export path

The upload route schedules `auto_process_accounting_pdf` for qualifying
Accounting documents and `auto_process_single_csv_document` for qualifying
Formation, Payroll, and Correspondence documents. These run after OCR but are
not durable jobs.

The accounting task reads the uploaded bytes, calls
`extract_accounting_data`, validates/sanitizes bookings, creates the three
DATEV-like CSVs, and attempts to upload them to Drive. Its current output path
is a machine-specific absolute Windows path, with a per-document subfolder.
The non-accounting task extracts text heuristically and writes a single CSV.

There is also `POST /api/accounting/upload` in
`backend/app/routers/accounting.py`. It accepts a caller-provided `client_id`,
`period`, and `legal_form`, then immediately extracts and exports files. The
current exporter is `backend/app/services/accounting/datev_exporter.py`; it
merges/deduplicates using CSV files on disk, writes UTF-8-with-BOM semicolon
files, and removes previous files with the same type. It does not record export
batches or exported booking rows in SQL.

Current extraction supports Gemini/OpenAI REST calls or a deterministic
fallback. `backend/app/services/accounting/skr03_validator.py` uses floats and
a hard-coded partial set of accounts/flags; it repairs some invalid choices
instead of rejecting the model response for retry/review. There is no Anthropic
SDK configuration, model-call log, tool-schema response validation, or batch
API integration.

## Configuration and tests

`backend/app/config.py` uses `pydantic-settings` and environment configuration
for the database, timezone, upload size, Drive credentials, and Drive root.
`backend/app/database.py` prefers PostgreSQL when its connection probe succeeds
and otherwise falls back to local SQLite. Startup uses `create_all`; no
migrations exist in the repository.

Backend tests are in `backend/tests/`. There is no `backend/tests/fixtures/`
directory and no synthetic accounting evaluation set. Existing tests exercise
client/file endpoints and OCR behavior, but not a persisted booking/review/
export lifecycle.

## Supplied reference data

The supplied `SKR 03 Account Compass (1).html` contains a JSON-compatible
`DATA` array with 1,813 account rows. Parsing it locally confirms flag counts:
none 1,088; F 278; R 216; AM 104; AV 66; S 48; S/AV 7; S/AM 3; V 3.
It also contains `KEY`, English labels, class/group descriptions, 14 standard
posting examples, and six quiz cases. The chart footer describes it as a
teaching aid derived from the Agenda printout and says the current Agenda chart
and client account master remain authoritative.

The supplied DATEV text specifies a three-file export per batch, but official
DATEV header values, exact column definitions, and the customer's BU-key setup
still need independent verification before representing the files as
Agenda-importable.

## Required implementation changes identified

1. Add SQL-backed extracted-document and booking lifecycles; preserve a durable
   link from each extraction to the existing `DriveFile` record.
2. Resolve and persist year/month from `DriveFile`, rather than trying to infer
   it from the OCR JSON record.
3. Keep payroll, formation, and correspondence out of accounting conversion,
   as required by the requested Phase 1; stop the current automatic
   non-accounting CSV generation.
4. Replace per-upload DATEV generation with an idempotent batch export that
   marks rows exported only after all three artifacts are safely stored.
5. Add migrations, a complete SKR03 catalog and per-client overrides,
   decimal-safe validations, review/audit APIs, and configuration for
   DATEV/Agenda-specific client settings.
6. Verify official DATEV format documentation and obtain/confirm the pilot
   client's consultant number, client number, fiscal-year start, BU-key map,
   and import target before enabling production exports.
