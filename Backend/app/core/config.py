from functools import lru_cache
from typing import List, Optional

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str = Field(
        default="postgresql+asyncpg://postgres:postgres@localhost:55432/convo",
        alias="DATABASE_URL",
    )
    openai_api_key: str | None = Field(default=None, alias="OPENAI_API_KEY")
    allowed_origins: str = Field(default="http://localhost:3000", alias="ALLOWED_ORIGINS")
    # Phase 8 Feature Flag: Enable embeddings/pgvector (default OFF)
    # When disabled, the app runs without pgvector and won't create embedded_chunks table
    enable_embeddings: bool = Field(default=False, alias="ENABLE_EMBEDDINGS")
    hold_ttl_minutes: int = Field(default=5, alias="HOLD_TTL_MINUTES")
    working_hours_start: str = Field(default="09:00", alias="WORKING_HOURS_START")
    working_hours_end: str = Field(default="17:00", alias="WORKING_HOURS_END")
    # Default Monday-Saturday (0 = Monday, 6 = Sunday)
    working_days: str = Field(default="0,1,2,3,4,5", alias="WORKING_DAYS")
    default_shop_name: str = Field(default="Your Shop Name", alias="DEFAULT_SHOP_NAME")
    auto_seed_default_shop: bool = Field(default=True, alias="AUTO_SEED_DEFAULT_SHOP")
    chat_timezone: str = Field(default="America/Phoenix", alias="CHAT_TIMEZONE")
    resend_api_key: str | None = Field(default=None, alias="RESEND_API_KEY")
    resend_from: str | None = Field(default=None, alias="RESEND_FROM")
    public_api_base: str = Field(default="http://localhost:8000", alias="PUBLIC_API_BASE")
    cloudinary_cloud_name: str | None = Field(default=None, alias="CLOUDINARY_CLOUD_NAME")
    cloudinary_upload_preset: str | None = Field(default=None, alias="CLOUDINARY_UPLOAD_PRESET")
    cloudinary_api_key: str | None = Field(default=None, alias="CLOUDINARY_API_KEY")
    twilio_account_sid: str | None = Field(default=None, alias="TWILIO_ACCOUNT_SID")
    twilio_auth_token: str | None = Field(default=None, alias="TWILIO_AUTH_TOKEN")
    twilio_from_number: str | None = Field(default=None, alias="TWILIO_FROM_NUMBER")
    twilio_whatsapp_number: str | None = Field(default=None, alias="TWILIO_WHATSAPP_NUMBER")
    twilio_verify_signature: bool = Field(default=True, alias="TWILIO_VERIFY_SIGNATURE")
    # Google Maps API
    google_maps_api_key: str | None = Field(default=None, alias="GOOGLE_MAPS_API_KEY")
    # ChatGPT Custom GPT Public Booking API Key
    public_booking_api_key: Optional[str] = Field(
        default=None,
        alias="PUBLIC_BOOKING_API_KEY",
        description="API key for ChatGPT Custom GPT public booking endpoints"
    )
    # Employee Portal Signed JWT Secret (HS256)
    employee_jwt_secret: Optional[str] = Field(
        default=None,
        alias="EMPLOYEE_JWT_SECRET",
        description="HMAC signing secret for employee portal JWTs"
    )
    # Clerk Authentication (Clerk.com)
    clerk_secret_key: str | None = Field(default=None, alias="CLERK_SECRET_KEY")
    clerk_publishable_key: str | None = Field(default=None, alias="CLERK_PUBLISHABLE_KEY")
    clerk_frontend_api: str | None = Field(default=None, alias="CLERK_FRONTEND_API")
    clerk_jwks_ttl_seconds: int = Field(
        default=3600,
        alias="CLERK_JWKS_TTL_SECONDS",
        description="TTL in seconds for cached Clerk JWKS public keys",
    )
    clerk_jwks_refresh_cooldown_seconds: int = Field(
        default=30,
        alias="CLERK_JWKS_REFRESH_COOLDOWN_SECONDS",
        description="Minimum cooldown in seconds between forced JWKS refreshes",
    )

    model_config = SettingsConfigDict(env_file=(".env", "Backend/.env", "backend/.env"), extra="ignore")

    @property
    def allowed_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]

    @property
    def working_days_list(self) -> List[int]:
        raw_days = [int(day) for day in self.working_days.split(",") if day.strip()]
        # If user supplied 1-7 (Mon-Sun), normalize to Python weekday() 0-6 (Mon-Sun)
        if raw_days and min(raw_days) >= 1 and max(raw_days) <= 7 and 0 not in raw_days:
            return sorted({(day - 1) % 7 for day in raw_days})
        return raw_days


@lru_cache
def get_settings() -> Settings:
    return Settings()
