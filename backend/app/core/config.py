"""Server configuration. No credentials are sent to the browser."""

from functools import lru_cache
from pathlib import Path
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=("../.env", ".env"), extra="ignore")
    database_url: str = "postgresql://localhost/quickclinic"
    db_schema: str = "public"
    jwt_secret: str = ""
    node_env: str = "development"
    frontend_url: str = "http://localhost:3000"
    backend_public_url: str = "http://localhost:4000"
    redis_url: str = ""
    cron_secret: str = ""
    internal_api_secret: str = ""
    super_admin_code: str = ""
    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""
    resend_api_key: str = ""
    resend_from: str = "onboarding@resend.dev"
    supabase_url: str = ""
    supabase_secret_key: str = ""
    supabase_document_bucket: str = "quick-clinic-medical-documents"
    supabase_avatar_bucket: str = "quick-clinic-avatars"
    openrouteservice_api_key: str = ""
    document_storage_backend: str = "supabase"
    document_storage_dir: Path = Path("./data/medical-documents")
    git_commit: str = "unknown"

    # Logging: "json" (default in production) or "text".
    log_format: str = ""
    log_level: str = "INFO"

    # Relationship-based authorization: "local" (in-process engine) or "spicedb".
    authz_backend: str = "local"
    spicedb_endpoint: str = ""
    spicedb_token: str = ""
    spicedb_insecure: bool = False

    # Database connection pooling (safe for free-tier Neon / Supabase session pooler)
    db_pool_size: int = 5
    db_max_overflow: int = 5
    db_pool_timeout: float = 15.0
    db_pool_recycle: int = 1800

    # Application business timezone
    clinic_timezone: str = "Asia/Kolkata"

    # AI & Model Providers
    google_api_key: str = ""
    gemini_api_key: str = ""
    groq_api_key: str = ""
    ai_free_tier_confirmed: bool = False
    ai_prompt_guard_model: str = "meta-llama/llama-prompt-guard-2-86m"
    ai_prompt_guard_fallback: str = "meta-llama/llama-prompt-guard-2-22m"
    ai_safeguard_model: str = "openai/gpt-oss-safeguard-20b"
    ai_embedding_model: str = "gemini-embedding-001"
    ai_easy_model: str = "gemini-3.5-flash-lite"
    ai_easy_fallback: str = "gemini-3.1-flash-lite"
    ai_medium_model: str = "gemini-3.8-flash"
    ai_medium_fallback: str = "gemini-3.6-flash"
    ai_groq_easy_model: str = "openai/gpt-oss-20b"
    ai_complex_model: str = "openai/gpt-oss-120b"
    ai_judge_model: str = "gemini-3.5-flash-lite"
    ai_guard_timeout: float = Field(3.5, gt=0, le=20)
    ai_embedding_timeout: float = Field(5, gt=0, le=30)
    ai_generation_timeout: float = Field(10, gt=0, le=60)
    ai_generation_max_tokens: int = Field(320, ge=64, le=2048)
    ai_canonical_memo_ttl: float = Field(21600, ge=0)
    ai_breaker_failures: int = Field(3, ge=1)
    ai_breaker_seconds: float = Field(30, gt=0)
    ai_prompt_guard_limits: tuple[int, int, int, int] = (30, 14400, 15000, 500000)
    ai_safeguard_limits: tuple[int, int, int, int] = (3, 1000, 2000, 200000)
    ai_groq_chat_limits: tuple[int, int, int, int] = (30, 1000, 8000, 200000)
    ai_gemini_limits: tuple[int, int, int, int] = (5, 20, 20000, 200000)
    ai_input_max_chars: int = Field(4000, ge=1, le=6000)
    ai_input_max_turns: int = Field(6, ge=1, le=10)
    ai_safety_escalation_floor: float = Field(0.55, ge=0, le=1)
    ai_injection_threshold: float = Field(0.85, ge=0, le=1)
    ai_route_embeddings_path: Path = Path(__file__).resolve().parents[1] / "features/ai_agent/routing/route_embeddings.json"
    ai_domain_lower: float = Field(0.45, ge=0, le=1)
    ai_domain_upper: float = Field(0.68, ge=0, le=1)
    ai_cache_global_threshold: float = Field(0.93, ge=0, le=1)
    ai_cache_private_threshold: float = Field(0.94, ge=0, le=1)
    ai_cache_global_ttl: int = Field(86400, ge=1)
    ai_cache_private_ttl: int = Field(3600, ge=1)
    ai_online_eval_sample: float = Field(0.05, ge=0, le=0.1)
    ai_user_turns_per_minute: int = Field(12, ge=1, le=120)
    ai_user_turns_per_day: int = Field(300, ge=1, le=10000)

    @property
    def gemini_key(self) -> str:
        """GEMINI_API_KEY, falling back to the legacy GOOGLE_API_KEY name."""
        return (self.gemini_api_key or self.google_api_key).strip()

    cohere_api_key: str = ""

    # LangChain & LangSmith
    langsmith_tracing: str = ""
    langsmith_endpoint: str = ""
    langsmith_api_key: str = ""
    langsmith_project: str = ""
    langchain_tracing_v2: str = ""
    langchain_api_key: str = ""
    langchain_project: str = ""
    langchain_endpoint: str = ""

    # LangGraph Checkpointing
    langgraph_database_url: str = ""

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip().rstrip("/") for origin in self.frontend_url.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
