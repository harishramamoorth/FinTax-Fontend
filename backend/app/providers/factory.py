from app.core.config import Settings, get_settings
from app.providers.errors import ProviderConfigurationError
from app.providers.llm.azure_openai import AzureOpenAIProvider
from app.providers.llm.base import LlmProvider
from app.providers.llm.google_gemini import GoogleGeminiProvider
from app.providers.ocr.azure_document_intelligence import AzureDocumentIntelligenceProvider
from app.providers.ocr.base import OcrProvider


def get_ocr_provider(settings: Settings | None = None) -> OcrProvider:
    config = settings or get_settings()
    if config.ocr_provider == "azure_document_intelligence":
        return AzureDocumentIntelligenceProvider(config)
    raise ProviderConfigurationError(f"Unsupported OCR provider: {config.ocr_provider}")


def get_llm_provider(settings: Settings | None = None) -> LlmProvider | None:
    config = settings or get_settings()
    if config.llm_provider == "none":
        return None
    if config.llm_provider == "azure_openai":
        return AzureOpenAIProvider(config)
    if config.llm_provider == "google_gemini":
        return GoogleGeminiProvider(config)
    raise ProviderConfigurationError(f"Unsupported LLM provider: {config.llm_provider}")
