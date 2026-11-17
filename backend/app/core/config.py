from decimal import Decimal
from functools import lru_cache

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_env: str = "development"
    database_url: str | None = None
    jwt_secret_key: SecretStr | None = None
    jwt_issuer: str = "fintax-portal"
    jwt_audience: str = "fintax-backend"

    max_upload_bytes: int = Field(default=20 * 1024 * 1024, gt=0)
    provider_timeout_seconds: int = Field(default=60, gt=0, le=600)
    provider_max_retries: int = Field(default=2, ge=0, le=10)
    google_drive_id: str | None = None
    google_service_account_file: str | None = None
    drive_accounting_folder: str = "01_FiBu"
    drive_payroll_folder: str = "02_LoBu"
    drive_correspondence_folder: str = "00_Schriftverkehr"
    drive_formation_folder: str = "00_Schriftverkehr"
    drive_export_folder: str = "FiBO"

    ocr_provider: str = "azure_document_intelligence"
    azure_document_intelligence_endpoint: str | None = None
    azure_document_intelligence_key: SecretStr | None = None
    azure_document_intelligence_eu_dpa_confirmed: bool = False
    azure_invoice_model: str | None = None
    azure_bank_statement_model: str | None = None
    azure_ocr_price_per_page: Decimal | None = None

    llm_provider: str = "none"
    azure_openai_endpoint: str | None = None
    azure_openai_api_key: SecretStr | None = None
    azure_openai_deployment: str | None = None
    azure_openai_eu_dpa_confirmed: bool = False
    google_gemini_project: str | None = None
    google_gemini_location: str | None = None
    google_gemini_model: str | None = None
    google_gemini_eu_dpa_confirmed: bool = False
    azure_openai_input_price_per_1k_tokens: Decimal | None = None
    azure_openai_output_price_per_1k_tokens: Decimal | None = None
    google_gemini_input_price_per_1k_tokens: Decimal | None = None
    google_gemini_output_price_per_1k_tokens: Decimal | None = None
    outgoing_invoices_enabled: bool = False
    auto_accept_confidence_threshold: Decimal = Field(default=Decimal("0.95"), ge=0, le=1)
    invoice_rounding_tolerance: Decimal = Field(default=Decimal("0.01"), ge=0)
    allowed_skr03_accounts: list[str] = Field(default_factory=list)
    tax_key_map_json: str | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()
