from app.core.config import Settings, get_settings
from app.providers.errors import ProviderConfigurationError
from app.providers.ocr.base import OcrResult
from app.schemas.documents import DocumentCategory


class AzureDocumentIntelligenceProvider:
    name = "azure_document_intelligence"

    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()

    def analyze(self, content: bytes, category: DocumentCategory) -> OcrResult:
        settings = self._settings
        if not settings.azure_document_intelligence_eu_dpa_confirmed:
            raise ProviderConfigurationError(
                "Azure Document Intelligence is blocked until its DPA is confirmed."
            )
        if (
            not settings.azure_document_intelligence_endpoint
            or not settings.azure_document_intelligence_key
        ):
            raise ProviderConfigurationError(
                "Azure Document Intelligence endpoint and key must be configured."
            )
        model_id = (
            settings.azure_invoice_model
            if category is DocumentCategory.PURCHASE_INVOICE
            else settings.azure_bank_statement_model
        )
        if not model_id:
            raise ProviderConfigurationError(
                "The Azure Document Intelligence model ID must be configured."
            )
        from azure.ai.documentintelligence import DocumentIntelligenceClient
        from azure.core.credentials import AzureKeyCredential

        client = DocumentIntelligenceClient(
            endpoint=settings.azure_document_intelligence_endpoint,
            credential=AzureKeyCredential(
                settings.azure_document_intelligence_key.get_secret_value()
            ),
        )
        result = client.begin_analyze_document(model_id, body=content).result()
        raw_response = result.as_dict()
        pages = raw_response.get("pages", [])
        confidences = [
            word["confidence"]
            for page in pages
            for word in page.get("words", [])
            if isinstance(word.get("confidence"), (int, float))
        ]
        native_fields = {}
        documents = raw_response.get("documents", [])
        if documents:
            native_fields = documents[0].get("fields", {})
        return OcrResult(
            text=raw_response.get("content", ""),
            page_count=len(pages),
            confidence=sum(confidences) / len(confidences) if confidences else None,
            native_fields=native_fields,
            raw_response=raw_response,
        )
