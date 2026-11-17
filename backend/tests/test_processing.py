from decimal import Decimal

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.database import Base
from app.core.security import Actor
from app.models import Client, ProcessingRun
from app.providers.llm.fake import FakeLlmProvider
from app.providers.ocr.base import OcrResult
from app.providers.ocr.fake import FakeOcrProvider
from app.schemas.documents import DocumentCategory, InvoiceExtraction
from app.services.documents import DocumentUploadService, UploadCommand
from app.services.processing import DocumentProcessingError, DocumentProcessingService
from app.storage.memory import MemoryStorage


@pytest.fixture
def processing_context(monkeypatch: pytest.MonkeyPatch):
    engine = create_engine("sqlite+pysqlite:///:memory:")
    Base.metadata.create_all(engine)
    session = Session(engine)
    session.add(Client(id="client-1", company_name="Test GmbH", drive_folder_id="drive-root"))
    session.commit()

    storage = MemoryStorage()
    actor = Actor("client-user", "client", frozenset({"client-1"}))
    command = UploadCommand(
        client_id="client-1",
        year=2026,
        month=1,
        category=DocumentCategory.PURCHASE_INVOICE,
        filename="invoice.pdf",
        media_type="application/pdf",
        content=b"synthetic pdf fixture",
    )
    document = DocumentUploadService(session, storage, Settings()).upload(command, actor)
    llm = FakeLlmProvider(
        InvoiceExtraction(
            supplier_name="Example GmbH",
            supplier_tax_id=None,
            invoice_number="INV-2026-01",
            invoice_date="2026-01-15",
            net_amount="100,00",
            vat_rate="19",
            vat_amount="19,00",
            gross_amount="119,00",
            currency="EUR",
        )
    )
    ocr = FakeOcrProvider(
        OcrResult(
            text="synthetic invoice",
            page_count=1,
            confidence=0.99,
            native_fields={},
            raw_response={"sensitive": "must not be persisted"},
        )
    )
    monkeypatch.setattr("app.services.processing.get_ocr_provider", lambda _: ocr)
    monkeypatch.setattr("app.services.processing.get_llm_provider", lambda _: llm)
    yield session, storage, document
    session.close()
    engine.dispose()


def test_processing_persists_extraction_and_keeps_raw_response_out(
    processing_context,
) -> None:
    session, storage, document = processing_context

    run = DocumentProcessingService(session, storage, Settings()).process(document.id)

    assert document.status == "ready"
    assert run.status == "completed"
    assert run.confidence == Decimal("0.9900")
    assert run.extraction["gross_amount"] == "119,00"
    assert run.validation_reasons == []
    assert "sensitive" not in str(run.extraction)
    assert len(list(session.scalars(select(ProcessingRun)))) == 1


def test_processing_failure_is_persisted_and_returned_safely(processing_context) -> None:
    session, storage, document = processing_context
    storage.delete(document.drive_file_id)

    with pytest.raises(DocumentProcessingError, match="FileNotFoundError"):
        DocumentProcessingService(session, storage, Settings()).process(document.id)

    run = session.scalar(select(ProcessingRun).where(ProcessingRun.document_id == document.id))
    assert document.status == "failed"
    assert run.status == "failed"
    assert run.error_code == "FileNotFoundError"
    assert run.validation_reasons == ["Document processing could not be completed."]
