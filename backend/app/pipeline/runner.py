from dataclasses import dataclass
from decimal import Decimal

from pydantic import BaseModel

from app.core.config import Settings
from app.pipeline.validation import ValidationOutcome, validate_bank_statement, validate_invoice
from app.providers.llm.base import LlmProvider
from app.providers.ocr.base import OcrProvider, OcrResult
from app.schemas.documents import (
    BankStatementExtraction,
    DocumentCategory,
    InvoiceExtraction,
)


@dataclass(frozen=True)
class ProcessingResult:
    ocr: OcrResult
    extraction: InvoiceExtraction | BankStatementExtraction
    validation: ValidationOutcome
    extraction_source: str


def _native_value(fields: dict, *names: str) -> str | None:
    normalized_fields = {key.casefold().replace("_", ""): value for key, value in fields.items()}
    for name in names:
        field = normalized_fields.get(name.casefold().replace("_", ""))
        if not isinstance(field, dict):
            continue
        value = next(
            (
                field[key]
                for key in ("valueString", "valueDate", "valueNumber", "valueInteger")
                if field.get(key) is not None
            ),
            None,
        )
        currency = field.get("valueCurrency")
        if value is None and isinstance(currency, dict):
            value = currency.get("amount")
        if value is not None:
            return str(value)
    return None


def invoice_from_native_fields(fields: dict) -> InvoiceExtraction:
    currency_field = fields.get("InvoiceTotal")
    currency = None
    if isinstance(currency_field, dict) and isinstance(currency_field.get("valueCurrency"), dict):
        currency = currency_field["valueCurrency"].get("currencyCode")
    return InvoiceExtraction(
        supplier_name=_native_value(fields, "VendorName", "SupplierName"),
        supplier_tax_id=_native_value(fields, "VendorTaxId", "SupplierTaxId"),
        invoice_number=_native_value(fields, "InvoiceId", "InvoiceNumber"),
        invoice_date=_native_value(fields, "InvoiceDate"),
        net_amount=_native_value(fields, "SubTotal", "NetAmount"),
        vat_rate=_native_value(fields, "TaxRate"),
        vat_amount=_native_value(fields, "TotalTax", "VatAmount"),
        gross_amount=_native_value(fields, "InvoiceTotal", "TotalAmount"),
        currency=currency,
    )


class DocumentPipeline:
    def __init__(
        self,
        *,
        ocr_provider: OcrProvider,
        llm_provider: LlmProvider | None,
        settings: Settings,
    ) -> None:
        self._ocr = ocr_provider
        self._llm = llm_provider
        self._settings = settings

    def process(
        self,
        *,
        content: bytes,
        category: DocumentCategory,
        year: int,
        month: int,
    ) -> ProcessingResult:
        if category not in {
            DocumentCategory.PURCHASE_INVOICE,
            DocumentCategory.BANK_STATEMENT,
        } and not (
            category is DocumentCategory.SALES_INVOICE and self._settings.outgoing_invoices_enabled
        ):
            raise ValueError(f"Document category '{category.value}' is storage-only.")

        ocr_result = self._ocr.analyze(content, category)
        confidence = (
            Decimal(str(ocr_result.confidence)) if ocr_result.confidence is not None else None
        )
        if category in {
            DocumentCategory.PURCHASE_INVOICE,
            DocumentCategory.SALES_INVOICE,
        }:
            extraction = (
                self._llm.extract(
                    text=ocr_result.text,
                    schema=InvoiceExtraction,
                    instruction="Extract the invoice header fields and totals.",
                )
                if self._llm is not None
                else invoice_from_native_fields(ocr_result.native_fields)
            )
            validation = validate_invoice(
                extraction,
                year=year,
                month=month,
                confidence=confidence,
                settings=self._settings,
            )
        else:
            extraction = (
                self._llm.extract(
                    text=ocr_result.text,
                    schema=BankStatementExtraction,
                    instruction=(
                        "Extract the bank statement period, account identity, opening and "
                        "closing balance, and every transaction."
                    ),
                )
                if self._llm is not None
                else BankStatementExtraction(
                    account_holder=None,
                    iban=_native_value(ocr_result.native_fields, "IBAN"),
                    period_start=_native_value(ocr_result.native_fields, "PeriodStart"),
                    period_end=_native_value(ocr_result.native_fields, "PeriodEnd"),
                    opening_balance=_native_value(ocr_result.native_fields, "OpeningBalance"),
                    closing_balance=_native_value(ocr_result.native_fields, "ClosingBalance"),
                    currency=None,
                    transactions=[],
                )
            )
            validation = validate_bank_statement(
                extraction,
                year=year,
                month=month,
                confidence=confidence,
                settings=self._settings,
            )
        return ProcessingResult(
            ocr=ocr_result,
            extraction=extraction,
            validation=validation,
            extraction_source=self._llm.name if self._llm is not None else "ocr_rules",
        )


def validate_account_suggestions(
    payload: BaseModel,
    allowed_accounts: set[str],
) -> tuple[str, ...]:
    """Reject model-suggested SKR03 accounts that are not in the configured allow-list."""
    account_values = [getattr(payload, name, None) for name in ("account", "counter_account")]
    invalid = [
        value for value in account_values if value is not None and value not in allowed_accounts
    ]
    return tuple(
        f"Suggested account '{value}' is not in the configured SKR03 allow-list."
        for value in invalid
    )
