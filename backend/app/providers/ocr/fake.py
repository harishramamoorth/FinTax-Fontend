from app.providers.ocr.base import OcrResult
from app.schemas.documents import DocumentCategory


class FakeOcrProvider:
    name = "fake"

    def __init__(self, result: OcrResult | None = None) -> None:
        self.result = result or OcrResult(
            text="",
            page_count=0,
            confidence=None,
            native_fields={},
            raw_response={},
        )

    def analyze(self, content: bytes, category: DocumentCategory) -> OcrResult:
        if not content:
            raise ValueError("OCR cannot analyze an empty document.")
        return self.result
