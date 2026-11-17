import re
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

from app.core.config import Settings
from app.schemas.documents import BankStatementExtraction, InvoiceExtraction


@dataclass(frozen=True)
class ValidationOutcome:
    confidence: Decimal | None
    status: str
    reasons: tuple[str, ...]


def parse_money(value: str | None) -> Decimal | None:
    if value is None:
        return None
    value = value.strip()
    if value.count("(") != value.count(")") or value.count("(") > 1:
        return None
    if value.count("(") and value.index("(") > value.index(")"):
        return None
    if value.count("("):
        open_position, close_position = value.index("("), value.index(")")
        if re.search(r"\d", value[:open_position]) or re.search(r"\d", value[close_position + 1 :]):
            return None
    minus_positions = [index for index, char in enumerate(value) if char in {"-", "−"}]
    if len(minus_positions) > 1:
        return None
    if minus_positions:
        sign_position = minus_positions[0]
        if re.search(r"\d", value[:sign_position]) and re.search(r"\d", value[sign_position + 1 :]):
            return None
    negative = bool(minus_positions or value.count("("))
    normalized = re.sub(r"[^\d,.]", "", value)
    if not normalized:
        return None
    comma = normalized.rfind(",")
    dot = normalized.rfind(".")
    if comma >= 0 and dot >= 0:
        decimal_separator = "," if comma > dot else "."
        grouping_separator = "." if decimal_separator == "," else ","
        integer, fraction = normalized.rsplit(decimal_separator, 1)
        integer_groups = integer.split(grouping_separator)
        if (
            not fraction.isdigit()
            or not integer_groups[0].lstrip("-").isdigit()
            or any(len(group) != 3 or not group.isdigit() for group in integer_groups[1:])
        ):
            return None
        normalized = "".join(integer_groups) + "." + fraction
    elif comma >= 0:
        if normalized.count(",") > 1:
            groups = normalized.split(",")
            if not groups[0].lstrip("-").isdigit() or any(
                len(group) != 3 or not group.isdigit() for group in groups[1:]
            ):
                return None
            normalized = "".join(groups)
        else:
            normalized = normalized.replace(",", ".")
    elif dot >= 0:
        if normalized.count(".") > 1:
            groups = normalized.split(".")
            if not groups[0].lstrip("-").isdigit() or any(
                len(group) != 3 or not group.isdigit() for group in groups[1:]
            ):
                return None
            normalized = "".join(groups)
        elif len(normalized.rsplit(".", 1)[1]) == 3:
            integer, fraction = normalized.split(".", 1)
            if integer.lstrip("-").isdigit() and fraction.isdigit():
                normalized = integer + fraction
    try:
        amount = Decimal(normalized)
        return -amount if negative else amount
    except InvalidOperation:
        return None


def parse_document_date(value: str | None) -> date | None:
    if not value:
        return None
    for pattern in ("%Y-%m-%d", "%d.%m.%Y", "%d/%m/%Y"):
        try:
            parsed = (
                date.fromisoformat(value)
                if pattern == "%Y-%m-%d"
                else datetime.strptime(value, pattern).date()
            )
            return parsed
        except ValueError:
            continue
    return None


def validate_invoice(
    extraction: InvoiceExtraction,
    *,
    year: int,
    month: int,
    confidence: Decimal | None,
    settings: Settings,
) -> ValidationOutcome:
    reasons: list[str] = []
    if not extraction.supplier_name or not extraction.supplier_name.strip():
        reasons.append("Supplier was not identified.")
    if not extraction.invoice_number or not extraction.invoice_number.strip():
        reasons.append("Invoice number is missing.")
    if not extraction.currency or not re.fullmatch(r"[A-Za-z]{3}", extraction.currency):
        reasons.append("Invoice currency is missing or invalid.")
    document_date = parse_document_date(extraction.invoice_date)
    if document_date is None:
        reasons.append("Invoice date is missing or invalid.")
    elif (document_date.year, document_date.month) != (year, month):
        reasons.append("Invoice date does not match the selected reporting month.")

    net = parse_money(extraction.net_amount)
    vat = parse_money(extraction.vat_amount)
    gross = parse_money(extraction.gross_amount)
    if net is None or vat is None or gross is None:
        reasons.append("Net, VAT, and gross amounts must all be present and valid.")
    elif abs(net + vat - gross) > settings.invoice_rounding_tolerance:
        reasons.append("Net plus VAT does not equal gross within the configured tolerance.")

    if extraction.vat_rate is not None and extraction.vat_rate not in {"0", "7", "19"}:
        reasons.append("VAT rate is outside the configured supported rates (0, 7, 19).")
    if confidence is None:
        reasons.append("A document confidence score is unavailable.")
    elif confidence < settings.auto_accept_confidence_threshold:
        reasons.append(
            "Document confidence is below the configured automatic acceptance threshold."
        )
    return ValidationOutcome(
        confidence=confidence,
        status="ready" if not reasons else "needs_review",
        reasons=tuple(reasons),
    )


def is_valid_iban(value: str | None) -> bool:
    if not value:
        return False
    compact = re.sub(r"\s+", "", value).upper()
    if not re.fullmatch(r"[A-Z]{2}\d{2}[A-Z0-9]{11,30}", compact):
        return False
    rearranged = compact[4:] + compact[:4]
    numeric = "".join(str(ord(char) - 55) if char.isalpha() else char for char in rearranged)
    remainder = 0
    for digit in numeric:
        remainder = (remainder * 10 + int(digit)) % 97
    return remainder == 1


def validate_bank_statement(
    extraction: BankStatementExtraction,
    *,
    year: int,
    month: int,
    confidence: Decimal | None,
    settings: Settings,
) -> ValidationOutcome:
    reasons: list[str] = []
    if not extraction.currency or not re.fullmatch(r"[A-Za-z]{3}", extraction.currency):
        reasons.append("Statement currency is missing or invalid.")
    if not is_valid_iban(extraction.iban):
        reasons.append("Statement IBAN is missing or invalid.")
    start = parse_document_date(extraction.period_start)
    end = parse_document_date(extraction.period_end)
    if start is None or end is None or start > end:
        reasons.append("Statement period is missing or invalid.")
    elif any((item.year, item.month) != (year, month) for item in (start, end)):
        reasons.append("Statement period does not match the selected reporting month.")

    opening = parse_money(extraction.opening_balance)
    closing = parse_money(extraction.closing_balance)
    transaction_amounts = [
        parse_money(transaction.amount) for transaction in extraction.transactions
    ]
    if opening is None or closing is None or any(amount is None for amount in transaction_amounts):
        reasons.append("Opening balance, closing balance, and transaction amounts are required.")
    elif (
        abs(opening + sum(transaction_amounts, Decimal("0")) - closing)
        > settings.invoice_rounding_tolerance
    ):
        reasons.append("Opening balance plus transactions does not reconcile to closing balance.")

    seen_transactions: set[tuple[str | None, Decimal | None, str | None]] = set()
    for transaction in extraction.transactions:
        if (
            not transaction.currency
            or not re.fullmatch(r"[A-Za-z]{3}", transaction.currency)
            or (
                extraction.currency is not None
                and transaction.currency.upper() != extraction.currency.upper()
            )
        ):
            reasons.append("A transaction currency is missing or differs from the statement.")
        transaction_date = parse_document_date(transaction.booking_date)
        if transaction_date is None or (
            transaction_date.year,
            transaction_date.month,
        ) != (year, month):
            reasons.append("A transaction date is invalid or outside the selected reporting month.")
        fingerprint = (
            transaction.booking_date,
            parse_money(transaction.amount),
            transaction.reference,
        )
        if fingerprint in seen_transactions:
            reasons.append("Duplicate bank transactions were detected.")
        seen_transactions.add(fingerprint)
    if confidence is None:
        reasons.append("A document confidence score is unavailable.")
    elif confidence < settings.auto_accept_confidence_threshold:
        reasons.append(
            "Document confidence is below the configured automatic acceptance threshold."
        )
    return ValidationOutcome(
        confidence=confidence,
        status="ready" if not reasons else "needs_review",
        reasons=tuple(dict.fromkeys(reasons)),
    )
