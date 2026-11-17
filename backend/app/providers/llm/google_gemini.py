from pydantic import BaseModel

from app.core.config import Settings, get_settings
from app.providers.errors import ProviderConfigurationError
from app.providers.llm.base import extraction_prompt


class GoogleGeminiProvider:
    name = "google_gemini"

    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()

    def extract(self, *, text: str, schema: type[BaseModel], instruction: str) -> BaseModel:
        settings = self._settings
        if not settings.google_gemini_eu_dpa_confirmed:
            raise ProviderConfigurationError("Google Gemini is blocked until its DPA is confirmed.")
        if (
            not settings.google_gemini_project
            or not settings.google_gemini_location
            or not settings.google_gemini_model
        ):
            raise ProviderConfigurationError(
                "Google Gemini project, location, and model must be configured."
            )
        from google import genai
        from google.genai import types

        client = genai.Client(
            vertexai=True,
            project=settings.google_gemini_project,
            location=settings.google_gemini_location,
            http_options=types.HttpOptions(timeout=settings.provider_timeout_seconds * 1000),
        )
        response = client.models.generate_content(
            model=settings.google_gemini_model,
            contents=extraction_prompt(instruction, text),
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=schema.model_json_schema(),
            ),
        )
        if not response.text:
            raise RuntimeError("Google Gemini returned no structured extraction.")
        return schema.model_validate_json(response.text)
