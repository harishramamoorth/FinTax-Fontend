from dataclasses import dataclass
from typing import Any, Protocol

from app.schemas.documents import DocumentCategory


@dataclass(frozen=True)
class OcrResult:
    text: str
    page_count: int
    confidence: float | None
    native_fields: dict[str, Any]
    raw_response: dict[str, Any]


class OcrProvider(Protocol):
    name: str

    def analyze(self, content: bytes, category: DocumentCategory) -> OcrResult: ...
