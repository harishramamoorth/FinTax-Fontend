import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.providers.errors import ProviderConfigurationError
from app.providers.factory import get_llm_provider
from app.providers.llm.fake import FakeLlmProvider
from app.providers.ocr.azure_document_intelligence import AzureDocumentIntelligenceProvider
from app.providers.ocr.base import OcrResult
from app.providers.ocr.fake import FakeOcrProvider
from app.schemas.documents import DocumentCategory, InvoiceExtraction


def test_fake_ocr_returns_normalized_result_without_network() -> None:
    expected = OcrResult(
        text="Invoice 24",
        page_count=1,
        confidence=0.8,
        native_fields={},
        raw_response={},
    )
    result = FakeOcrProvider(expected).analyze(b"fixture", DocumentCategory.PURCHASE_INVOICE)
    assert result == expected


def test_azure_ocr_requires_dpa_before_any_provider_call() -> None:
    provider = AzureDocumentIntelligenceProvider(
        Settings(azure_document_intelligence_eu_dpa_confirmed=False)
    )
    with pytest.raises(ProviderConfigurationError, match="DPA is confirmed"):
        provider.analyze(b"synthetic fixture", DocumentCategory.PURCHASE_INVOICE)


def test_llm_factory_supports_no_llm_baseline() -> None:
    assert get_llm_provider(Settings(llm_provider="none")) is None


def test_invoice_schema_requires_explicit_nulls_for_missing_fields() -> None:
    incomplete = {"supplier_name": None}
    with pytest.raises(ValidationError):
        InvoiceExtraction.model_validate(incomplete)


def test_fake_llm_validates_to_requested_schema() -> None:
    result = InvoiceExtraction(
        supplier_name=None,
        supplier_tax_id=None,
        invoice_number="INV-1",
        invoice_date=None,
        net_amount=None,
        vat_rate=None,
        vat_amount=None,
        gross_amount=None,
        currency="EUR",
    )
    provider = FakeLlmProvider(result)
    extracted = provider.extract(
        text="Invoice INV-1",
        schema=InvoiceExtraction,
        instruction="Extract invoice details",
    )
    assert isinstance(extracted, InvoiceExtraction)
    assert extracted.invoice_number == "INV-1"
