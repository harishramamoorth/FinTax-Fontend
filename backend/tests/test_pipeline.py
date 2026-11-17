from decimal import Decimal

from app.core.config import Settings
from app.pipeline.runner import DocumentPipeline, invoice_from_native_fields
from app.providers.llm.fake import FakeLlmProvider
from app.providers.ocr.base import OcrResult
from app.providers.ocr.fake import FakeOcrProvider
from app.schemas.documents import DocumentCategory, InvoiceExtraction


def test_no_llm_invoice_uses_native_ocr_fields() -> None:
    native_fields = {
        "VendorName": {"valueString": "Example GmbH", "confidence": 0.99},
        "InvoiceId": {"valueString": "INV-26-01"},
        "InvoiceDate": {"valueDate": "2026-01-15"},
        "SubTotal": {"valueCurrency": {"amount": 100.0}},
        "TotalTax": {"valueCurrency": {"amount": 19.0}},
        "InvoiceTotal": {"valueCurrency": {"amount": 119.0, "currencyCode": "EUR"}},
    }
    extraction = invoice_from_native_fields(native_fields)
    assert extraction.supplier_name == "Example GmbH"
    assert extraction.invoice_number == "INV-26-01"
    assert extraction.net_amount == "100.0"
    assert extraction.currency == "EUR"


def test_pipeline_sends_low_confidence_entry_to_staff() -> None:
    ocr = FakeOcrProvider(
        OcrResult(
            text="Invoice INV-26-01",
            page_count=1,
            confidence=0.8,
            native_fields={},
            raw_response={},
        )
    )
    llm = FakeLlmProvider(
        InvoiceExtraction(
            supplier_name="Example GmbH",
            supplier_tax_id=None,
            invoice_number="INV-26-01",
            invoice_date="2026-01-15",
            net_amount="100.00",
            vat_rate="19",
            vat_amount="19.00",
            gross_amount="119.00",
            currency="EUR",
        )
    )
    result = DocumentPipeline(
        ocr_provider=ocr,
        llm_provider=llm,
        settings=Settings(),
    ).process(
        content=b"synthetic fixture",
        category=DocumentCategory.PURCHASE_INVOICE,
        year=2026,
        month=1,
    )

    assert result.validation.status == "needs_review"
    assert result.validation.confidence == Decimal("0.8")
    assert result.extraction_source == "fake"


def test_pipeline_rejects_storage_only_categories() -> None:
    pipeline = DocumentPipeline(
        ocr_provider=FakeOcrProvider(),
        llm_provider=None,
        settings=Settings(),
    )
    try:
        pipeline.process(
            content=b"synthetic fixture",
            category=DocumentCategory.PAYROLL,
            year=2026,
            month=1,
        )
    except ValueError as error:
        assert "storage-only" in str(error)
    else:
        raise AssertionError("Storage-only documents must not enter the OCR pipeline.")
