from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models import AuditLog, Document, ProcessingRun, new_id
from app.pipeline.runner import DocumentPipeline
from app.providers.factory import get_llm_provider, get_ocr_provider
from app.schemas.documents import DocumentCategory, DocumentStatus
from app.storage.base import FileStorage


class DocumentNotFoundError(Exception):
    pass


class DocumentProcessingConflictError(Exception):
    pass


class DocumentProcessingError(Exception):
    pass


class DocumentProcessingService:
    def __init__(self, session: Session, storage: FileStorage, settings: Settings) -> None:
        self._session = session
        self._storage = storage
        self._settings = settings

    def process(self, document_id: str) -> ProcessingRun:
        document = self._session.scalar(
            select(Document).where(Document.id == document_id).with_for_update()
        )
        if document is None:
            raise DocumentNotFoundError("Document was not found.")
        if document.status not in {
            DocumentStatus.QUEUED.value,
            DocumentStatus.NEEDS_REVIEW.value,
            DocumentStatus.FAILED.value,
        }:
            raise DocumentProcessingConflictError(
                f"Document cannot be processed from status '{document.status}'."
            )

        run_id = new_id()
        run = ProcessingRun(
            id=run_id,
            document_id=document.id,
            status="processing",
            ocr_provider=self._settings.ocr_provider,
            llm_provider=self._settings.llm_provider,
        )
        document.status = DocumentStatus.PROCESSING.value
        self._session.add(run)
        self._session.commit()

        try:
            pipeline = DocumentPipeline(
                ocr_provider=get_ocr_provider(self._settings),
                llm_provider=get_llm_provider(self._settings),
                settings=self._settings,
            )
            result = pipeline.process(
                content=self._storage.read(document.drive_file_id),
                category=DocumentCategory(document.category),
                year=document.year,
                month=document.month,
            )
            run.status = "completed"
            run.extraction_source = result.extraction_source
            run.confidence = result.validation.confidence
            run.page_count = result.ocr.page_count
            run.extraction = result.extraction.model_dump(mode="json")
            run.validation_reasons = list(result.validation.reasons)
            run.completed_at = datetime.now(UTC)
            document.status = result.validation.status
            self._session.add(
                AuditLog(
                    actor_id=document.uploaded_by,
                    action="document.processed",
                    target_type="document",
                    target_id=document.id,
                    details={"run_id": run_id, "status": result.validation.status},
                )
            )
            self._session.commit()
        except Exception as error:
            self._session.rollback()
            document = self._session.get(Document, document_id)
            run = self._session.get(ProcessingRun, run_id)
            if document is None or run is None:
                raise
            error_code = type(error).__name__
            document.status = DocumentStatus.FAILED.value
            run.status = "failed"
            run.error_code = error_code
            run.validation_reasons = ["Document processing could not be completed."]
            run.completed_at = datetime.now(UTC)
            self._session.add(
                AuditLog(
                    actor_id=document.uploaded_by,
                    action="document.processing_failed",
                    target_type="document",
                    target_id=document.id,
                    details={"run_id": run_id, "error_code": error_code},
                )
            )
            self._session.commit()
            raise DocumentProcessingError(f"Document processing failed ({error_code}).") from None

        self._session.refresh(run)
        return run
