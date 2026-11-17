from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class DocumentCategory(StrEnum):
    PURCHASE_INVOICE = "purchase_invoice"
    BANK_STATEMENT = "bank_statement"
    SALES_INVOICE = "sales_invoice"
    RECEIPT = "receipt"
    CASH_BOOK = "cash_book"
    PAYROLL = "payroll"
    TIMESHEET = "timesheet"
    SICK_NOTE = "sick_note"
    EMPLOYEE_RECORD = "employee_record"
    COMPANY_FORMATION = "company_formation"
    COMMERCIAL_REGISTER = "commercial_register"
    CONTRACT = "contract"
    CORRESPONDENCE = "correspondence"
    OTHER_CORRESPONDENCE = "other_correspondence"
    IDENTITY_DOCUMENT = "identity_document"
    OTHER = "other"


class DocumentStatus(StrEnum):
    STORED_ONLY = "stored_only"
    QUEUED = "queued"
    PROCESSING = "processing"
    READY = "ready"
    NEEDS_REVIEW = "needs_review"
    FAILED = "failed"


class DocumentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    client_id: str
    category: DocumentCategory
    year: int
    month: int
    original_filename: str
    media_type: str
    size_bytes: int
    sha256: str
    drive_path: str
    status: DocumentStatus
    created_at: datetime


class ProcessingRunRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    document_id: str
    status: str
    ocr_provider: str
    llm_provider: str
    extraction_source: str | None
    confidence: Decimal | None
    page_count: int | None
    extraction: dict[str, Any] | None
    validation_reasons: list[str]
    error_code: str | None
    started_at: datetime
    completed_at: datetime | None


class InvoiceExtraction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    supplier_name: str | None
    supplier_tax_id: str | None
    invoice_number: str | None
    invoice_date: str | None
    net_amount: str | None
    vat_rate: str | None
    vat_amount: str | None
    gross_amount: str | None
    currency: str | None = Field(min_length=3, max_length=3)


class BankTransactionExtraction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    booking_date: str | None
    value_date: str | None
    counterparty: str | None
    iban: str | None
    reference: str | None
    amount: str | None
    currency: str | None = Field(min_length=3, max_length=3)


class BankStatementExtraction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    account_holder: str | None
    iban: str | None
    period_start: str | None
    period_end: str | None
    opening_balance: str | None
    closing_balance: str | None
    currency: str | None = Field(min_length=3, max_length=3)
    transactions: list[BankTransactionExtraction]
