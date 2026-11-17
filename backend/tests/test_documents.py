import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.database import Base
from app.core.security import Actor
from app.models import Client, Document
from app.schemas.documents import DocumentCategory
from app.services.documents import (
    ClientAccessError,
    DocumentUploadService,
    DuplicateDocumentError,
    UploadCommand,
    drive_path_parts,
)
from app.storage.memory import MemoryStorage


def test_drive_path_uses_zero_padded_month() -> None:
    settings = Settings()
    assert drive_path_parts(DocumentCategory.BANK_STATEMENT, 2026, 1, settings) == (
        "01_FiBu",
        "2026",
        "01",
    )
    assert drive_path_parts(DocumentCategory.PAYROLL, 2026, 12, settings) == (
        "02_LoBu",
        "2026",
        "12",
    )


def test_memory_storage_keeps_exact_original_bytes() -> None:
    storage = MemoryStorage()
    content = b"\x00original document\r\n"

    stored = storage.store(
        client_folder_id="client-root",
        path_parts=("01_FiBu", "2026", "06"),
        filename="statement.pdf",
        media_type="application/pdf",
        content=content,
    )

    path, saved_content, media_type = storage.files[stored.file_id]
    assert path == "01_FiBu/2026/06/statement.pdf"
    assert saved_content == content
    assert media_type == "application/pdf"


def test_upload_command_keeps_category_and_period() -> None:
    command = UploadCommand(
        client_id="client-1",
        year=2026,
        month=6,
        category=DocumentCategory.PURCHASE_INVOICE,
        filename="invoice.pdf",
        media_type="application/pdf",
        content=b"pdf-content",
    )
    assert command.month == 6
    assert command.category is DocumentCategory.PURCHASE_INVOICE
    assert Actor("user-1", "client", frozenset({"client-1"})).client_ids == {"client-1"}


@pytest.fixture
def db_session():
    engine = create_engine("sqlite+pysqlite:///:memory:")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        session.add(Client(id="client-1", company_name="Test GmbH", drive_folder_id="drive-root"))
        session.commit()
        yield session


def command(category: DocumentCategory = DocumentCategory.PURCHASE_INVOICE) -> UploadCommand:
    return UploadCommand(
        client_id="client-1",
        year=2026,
        month=6,
        category=category,
        filename="invoice.pdf",
        media_type="application/pdf",
        content=b"synthetic pdf fixture",
    )


def test_upload_stores_financial_original_in_month_folder(db_session: Session) -> None:
    storage = MemoryStorage()
    actor = Actor("client-user", "client", frozenset({"client-1"}))
    document = DocumentUploadService(db_session, storage, Settings()).upload(command(), actor)

    assert document.status == "queued"
    assert document.drive_path == "01_FiBu/2026/06/invoice.pdf"
    assert len(storage.files) == 1
    assert db_session.scalar(select(Document).where(Document.id == document.id)) is not None


def test_upload_deduplicates_content_per_client_before_drive_write(db_session: Session) -> None:
    storage = MemoryStorage()
    service = DocumentUploadService(db_session, storage, Settings())
    actor = Actor("client-user", "client", frozenset({"client-1"}))
    service.upload(command(), actor)

    with pytest.raises(DuplicateDocumentError):
        service.upload(command(), actor)

    assert len(storage.files) == 1
    assert len(list(db_session.scalars(select(Document)))) == 1


def test_non_phase_document_is_stored_only(db_session: Session) -> None:
    storage = MemoryStorage()
    actor = Actor("client-user", "client", frozenset({"client-1"}))
    document = DocumentUploadService(db_session, storage, Settings()).upload(
        command(DocumentCategory.PAYROLL), actor
    )

    assert document.status == "stored_only"
    assert document.drive_path == "02_LoBu/2026/06/invoice.pdf"
    assert len(storage.files) == 1


def test_upload_rejects_cross_client_access_before_storage(db_session: Session) -> None:
    storage = MemoryStorage()
    actor = Actor("unassigned-user", "client", frozenset())

    with pytest.raises(ClientAccessError):
        DocumentUploadService(db_session, storage, Settings()).upload(command(), actor)

    assert storage.files == {}


def test_upload_rejects_unsupported_file_type_before_storage(db_session: Session) -> None:
    storage = MemoryStorage()
    unsupported = command()
    unsupported = UploadCommand(
        client_id=unsupported.client_id,
        year=unsupported.year,
        month=unsupported.month,
        category=unsupported.category,
        filename="invoice.exe",
        media_type="application/octet-stream",
        content=unsupported.content,
    )

    with pytest.raises(ValueError, match="Unsupported file type"):
        DocumentUploadService(db_session, storage, Settings()).upload(
            unsupported,
            Actor("client-user", "client", frozenset({"client-1"})),
        )

    assert storage.files == {}
