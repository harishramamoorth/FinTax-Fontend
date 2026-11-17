from pydantic import BaseModel

from app.core.config import Settings, get_settings
from app.providers.errors import ProviderConfigurationError
from app.providers.llm.base import extraction_prompt


class AzureOpenAIProvider:
    name = "azure_openai"

    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()

    def extract(self, *, text: str, schema: type[BaseModel], instruction: str) -> BaseModel:
        settings = self._settings
        if not settings.azure_openai_eu_dpa_confirmed:
            raise ProviderConfigurationError("Azure OpenAI is blocked until its DPA is confirmed.")
        if not settings.azure_openai_endpoint or not settings.azure_openai_api_key:
            raise ProviderConfigurationError(
                "Azure OpenAI endpoint and API key must be configured."
            )
        if not settings.azure_openai_deployment:
            raise ProviderConfigurationError("AZURE_OPENAI_DEPLOYMENT must be configured.")
        from openai import OpenAI

        client = OpenAI(
            api_key=settings.azure_openai_api_key.get_secret_value(),
            base_url=settings.azure_openai_endpoint,
            timeout=settings.provider_timeout_seconds,
            max_retries=settings.provider_max_retries,
        )
        response = client.responses.parse(
            model=settings.azure_openai_deployment,
            input=extraction_prompt(instruction, text),
            text_format=schema,
        )
        if response.output_parsed is None:
            raise RuntimeError("Azure OpenAI returned no structured extraction.")
        return response.output_parsed
