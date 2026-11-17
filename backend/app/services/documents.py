import hashlib
import re
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.security import Actor
from app.models import AuditLog, Client, Document, new_id
from app.schemas.documents import DocumentCategory, DocumentStatus
from app.storage.base import FileStorage

SAFE_FILENAME = re.compile(r"[^A-Za-z0-9._ -]+")
ALLOWED_UPLOAD_EXTENSIONS = {
    "pdf",
    "jpg",
    "jpeg",
    "png",
    "webp",
    "heic",
    "tif",
    "tiff",
    "bmp",
    "xlsx",
    "xls",
    "csv",
    "txt",
    "docx",
}
ALLOWED_UPLOAD_MEDIA_TYPES = {
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/heic",
    "image/tiff",
    "image/bmp",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-excel",
    "text/csv",
    "text/plain",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


class DuplicateDocumentError(Exception):
    pass


class ClientAccessError(Exception):
    pass


class ClientNotFoundError(Exception):
    pass


@dataclass(frozen=True)
class UploadCommand:
    client_id: str
    year: int
    month: int
    category: DocumentCategory
    filename: str
    media_type: str
    content: bytes


def family_for_category(category: DocumentCategory, settings: Settings) -> str:
    if category in {
        DocumentCategory.BANK_STATEMENT,
        DocumentCategory.PURCHASE_INVOICE,
        DocumentCategory.SALES_INVOICE,
        DocumentCategory.RECEIPT,
        DocumentCategory.CASH_BOOK,
    }:
        return settings.drive_accounting_folder
    if category in {
        DocumentCategory.PAYROLL,
        DocumentCategory.TIMESHEET,
        DocumentCategory.SICK_NOTE,
        DocumentCategory.EMPLOYEE_RECORD,
    }:
        return settings.drive_payroll_folder
    if category in {
        DocumentCategory.COMPANY_FORMATION,
        DocumentCategory.COMMERCIAL_REGISTER,
        DocumentCategory.IDENTITY_DOCUMENT,
    }:
        return settings.drive_formation_folder
    return settings.drive_correspondence_folder


def should_process(category: DocumentCategory, settings: Settings) -> bool:
    return category in {DocumentCategory.PURCHASE_INVOICE, DocumentCategory.BANK_STATEMENT} or (
        category is DocumentCategory.SALES_INVOICE and settings.outgoing_invoices_enabled
    )


def drive_path_parts(
    category: DocumentCategory,
    year: int,
    month: int,
    settings: Settings,
) -> tuple[str, str, str]:
    if not 2000 <= year <= 2100:
        raise ValueError("Year must be between 2000 and 2100.")
    if not 1 <= month <= 12:
        raise ValueError("Month must be between 1 and 12.")
    return family_for_category(category, settings), str(year), f"{month:02d}"


class DocumentUploadService:
    def __init__(self, session: Session, storage: FileStorage, settings: Settings) -> None:
        self._session = session
        self._storage = storage
        self._settings = settings

    def upload(self, command: UploadCommand, actor: Actor) -> Document:
        if actor.role != "admin" and command.client_id not in actor.client_ids:
            raise ClientAccessError("The authenticated user cannot access this client.")
        client = self._session.scalar(
            select(Client).where(Client.id == command.client_id, Client.active.is_(True))
        )
        if client is None:
            raise ClientNotFoundError("Client was not found or is inactive.")
        if len(command.content) > self._settings.max_upload_bytes:
            raise ValueError(
                f"File exceeds the {self._settings.max_upload_bytes}-byte upload limit."
            )
        if not command.content:
            raise ValueError("Empty files cannot be uploaded.")

        extension = (
            command.filename.rsplit(".", 1)[-1].casefold() if "." in command.filename else ""
        )
        media_type = command.media_type.partition(";")[0].strip().casefold()
        if (
            extension not in ALLOWED_UPLOAD_EXTENSIONS
            and media_type not in ALLOWED_UPLOAD_MEDIA_TYPES
        ):
            raise ValueError("Unsupported file type.")

        sha256 = hashlib.sha256(command.content).hexdigest()
        duplicate = self._session.scalar(
            select(Document).where(Document.client_id == client.id, Document.sha256 == sha256)
        )
        if duplicate is not None:
            raise DuplicateDocumentError(f"Document already exists as {duplicate.id}.")

        filename = SAFE_FILENAME.sub("_", command.filename).strip(" .")
        if not filename:
            raise ValueError("Filename must contain at least one safe character.")
        path_parts = drive_path_parts(command.category, command.year, command.month, self._settings)
        stored = self._storage.store(
            client_folder_id=client.drive_folder_id,
            path_parts=path_parts,
            filename=filename,
            media_type=command.media_type or "application/octet-stream",
            content=command.content,
        )
        document_id = new_id()
        document = Document(
            id=document_id,
            client_id=client.id,
            category=command.category.value,
            year=command.year,
            month=command.month,
            original_filename=filename,
            media_type=command.media_type or "application/octet-stream",
            size_bytes=len(command.content),
            sha256=sha256,
            drive_file_id=stored.file_id,
            drive_path=stored.path,
            status=(
                DocumentStatus.QUEUED.value
                if should_process(command.category, self._settings)
                else DocumentStatus.STORED_ONLY.value
            ),
            uploaded_by=actor.subject,
        )
        self._session.add(document)
        self._session.add(
            AuditLog(
                actor_id=actor.subject,
                action="document.uploaded",
                target_type="document",
                target_id=document_id,
                details={"category": command.category.value, "sha256": sha256},
            )
        )
        try:
            self._session.commit()
        except IntegrityError as error:
            self._session.rollback()
            self._storage.delete(stored.file_id)
            raise DuplicateDocumentError(
                "A document with this content was uploaded concurrently."
            ) from error
        except Exception:
            self._session.rollback()
            self._storage.delete(stored.file_id)
            raise
        self._session.refresh(document)
        return document
