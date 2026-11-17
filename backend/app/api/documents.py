from typing import Annotated

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
    status,
)
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import create_session_factory, get_db
from app.core.security import Actor, get_current_actor
from app.models import AuditLog, Document, ProcessingRun
from app.schemas.documents import DocumentCategory, DocumentRead, DocumentStatus, ProcessingRunRead
from app.services.documents import (
    ClientAccessError,
    ClientNotFoundError,
    DocumentUploadService,
    DuplicateDocumentError,
    UploadCommand,
)
from app.services.processing import (
    DocumentProcessingService,
)
from app.storage.google_drive import GoogleDriveStorage

router = APIRouter(prefix="/documents", tags=["documents"])


def get_storage() -> GoogleDriveStorage:
    return GoogleDriveStorage()


def process_document_task(document_id: str) -> None:
    with create_session_factory()() as session:
        DocumentProcessingService(session, GoogleDriveStorage(), get_settings()).process(
            document_id
        )


def get_accessible_document(session: Session, document_id: str, actor: Actor) -> Document:
    document = session.get(Document, document_id)
    if document is None:
        raise HTTPException(status_code=404, detail="Document was not found.")
    if actor.role != "admin" and document.client_id not in actor.client_ids:
        raise HTTPException(
            status_code=403, detail="The authenticated user cannot access this client."
        )
    return document


@router.post("", response_model=DocumentRead, status_code=status.HTTP_201_CREATED)
async def upload_document(
    background_tasks: BackgroundTasks,
    file: Annotated[UploadFile, File()],
    client_id: Annotated[str, Form()],
    year: Annotated[int, Form(ge=2000, le=2100)],
    month: Annotated[int, Form(ge=1, le=12)],
    category: Annotated[DocumentCategory, Form()],
    actor: Annotated[Actor, Depends(get_current_actor)],
    session: Annotated[Session, Depends(get_db)],
    storage: Annotated[GoogleDriveStorage, Depends(get_storage)],
) -> Document:
    content = await file.read(get_settings().max_upload_bytes + 1)
    if len(content) > get_settings().max_upload_bytes:
        raise HTTPException(
            status_code=413,
            detail="Uploaded file exceeds the configured size limit.",
        )
    command = UploadCommand(
        client_id=client_id,
        year=year,
        month=month,
        category=category,
        filename=file.filename or "",
        media_type=file.content_type or "application/octet-stream",
        content=content,
    )
    try:
        document = DocumentUploadService(session, storage, get_settings()).upload(command, actor)
        if document.status == DocumentStatus.QUEUED.value:
            background_tasks.add_task(process_document_task, document.id)
        return document
    except DuplicateDocumentError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    except ClientAccessError as error:
        raise HTTPException(status_code=403, detail=str(error)) from error
    except ClientNotFoundError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@router.get("/{document_id}", response_model=DocumentRead)
def read_document(
    document_id: str,
    actor: Annotated[Actor, Depends(get_current_actor)],
    session: Annotated[Session, Depends(get_db)],
) -> Document:
    return get_accessible_document(session, document_id, actor)


@router.get("/{document_id}/processing", response_model=ProcessingRunRead)
def read_processing_result(
    document_id: str,
    actor: Annotated[Actor, Depends(get_current_actor)],
    session: Annotated[Session, Depends(get_db)],
) -> ProcessingRun:
    get_accessible_document(session, document_id, actor)
    run = session.scalar(
        select(ProcessingRun)
        .where(ProcessingRun.document_id == document_id)
        .order_by(ProcessingRun.started_at.desc(), ProcessingRun.id.desc())
        .limit(1)
    )
    if run is None:
        raise HTTPException(status_code=404, detail="No processing result is available.")
    return run


@router.post(
    "/{document_id}/process",
    response_model=DocumentRead,
    status_code=status.HTTP_202_ACCEPTED,
)
def retry_document_processing(
    document_id: str,
    background_tasks: BackgroundTasks,
    actor: Annotated[Actor, Depends(get_current_actor)],
    session: Annotated[Session, Depends(get_db)],
) -> Document:
    if actor.role not in {"staff", "admin"}:
        raise HTTPException(status_code=403, detail="Staff access is required.")
    document = get_accessible_document(session, document_id, actor)
    if document.status not in {
        DocumentStatus.QUEUED.value,
        DocumentStatus.NEEDS_REVIEW.value,
        DocumentStatus.FAILED.value,
    }:
        raise HTTPException(
            status_code=409,
            detail=f"Document cannot be reprocessed from status '{document.status}'.",
        )
    document.status = DocumentStatus.QUEUED.value
    session.add(
        AuditLog(
            actor_id=actor.subject,
            action="document.reprocessing_requested",
            target_type="document",
            target_id=document.id,
            details={},
        )
    )
    session.commit()
    session.refresh(document)
    background_tasks.add_task(process_document_task, document.id)
    return document
