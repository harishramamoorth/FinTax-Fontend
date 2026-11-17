from decimal import Decimal

from app.core.config import Settings
from app.pipeline.validation import (
    is_valid_iban,
    parse_document_date,
    parse_money,
    validate_bank_statement,
    validate_invoice,
)
from app.schemas.documents import BankStatementExtraction, InvoiceExtraction


def test_parse_german_money_without_float_rounding() -> None:
    assert parse_money("1.234,56 EUR") == Decimal("1234.56")
    assert parse_money("1.234 EUR") == Decimal("1234")
    assert parse_money("1.234.567,89 EUR") == Decimal("1234567.89")
    assert parse_money("−1.234,56 EUR") == Decimal("-1234.56")
    assert parse_money("(1.234,56 EUR)") == Decimal("-1234.56")
    assert parse_money("19.00") == Decimal("19.00")
    assert parse_money("1.23.4") is None
    assert parse_money("1-2") is None


def test_parse_iso_and_german_dates() -> None:
    assert parse_document_date("2026-01-15").isoformat() == "2026-01-15"
    assert parse_document_date("15.01.2026").isoformat() == "2026-01-15"
    assert parse_document_date("not a date") is None


def test_invoice_validation_flags_missing_fields_and_amount_mismatch() -> None:
    result = validate_invoice(
        InvoiceExtraction(
            supplier_name=None,
            supplier_tax_id=None,
            invoice_number=None,
            invoice_date="2026-01-15",
            net_amount="100,00",
            vat_rate="19",
            vat_amount="19,00",
            gross_amount="120,00",
            currency="EUR",
        ),
        year=2026,
        month=1,
        confidence=Decimal("0.99"),
        settings=Settings(),
    )
    assert result.status == "needs_review"
    assert "Supplier was not identified." in result.reasons
    assert "Net plus VAT does not equal gross within the configured tolerance." in result.reasons


def test_invoice_validation_flags_missing_currency() -> None:
    result = validate_invoice(
        InvoiceExtraction(
            supplier_name="Example GmbH",
            supplier_tax_id=None,
            invoice_number="INV-1",
            invoice_date="2026-01-15",
            net_amount="100,00",
            vat_rate="19",
            vat_amount="19,00",
            gross_amount="119,00",
            currency=None,
        ),
        year=2026,
        month=1,
        confidence=Decimal("0.99"),
        settings=Settings(),
    )
    assert result.status == "needs_review"
    assert "Invoice currency is missing or invalid." in result.reasons


def test_valid_bank_statement_reconciles_using_decimal_amounts() -> None:
    result = validate_bank_statement(
        BankStatementExtraction(
            account_holder=None,
            iban="DE89370400440532013000",
            period_start="2026-01-01",
            period_end="2026-01-31",
            opening_balance="1.000,00",
            closing_balance="900,00",
            currency="EUR",
            transactions=[
                {
                    "booking_date": "2026-01-10",
                    "value_date": None,
                    "counterparty": "Supplier GmbH",
                    "iban": None,
                    "reference": "INV-1",
                    "amount": "-100,00",
                    "currency": "EUR",
                }
            ],
        ),
        year=2026,
        month=1,
        confidence=Decimal("0.99"),
        settings=Settings(),
    )
    assert is_valid_iban("DE89370400440532013000")
    assert result.status == "ready"
    assert result.reasons == ()


def test_bank_statement_flags_unreconciled_balance_and_bad_iban() -> None:
    result = validate_bank_statement(
        BankStatementExtraction(
            account_holder=None,
            iban="DE00370400440532013000",
            period_start="2026-01-01",
            period_end="2026-01-31",
            opening_balance="100",
            closing_balance="120",
            currency="EUR",
            transactions=[],
        ),
        year=2026,
        month=1,
        confidence=Decimal("0.99"),
        settings=Settings(),
    )
    assert result.status == "needs_review"
    assert "Statement IBAN is missing or invalid." in result.reasons
    assert (
        "Opening balance plus transactions does not reconcile to closing balance." in result.reasons
    )
