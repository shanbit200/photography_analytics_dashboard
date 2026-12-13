import os
from pathlib import Path

from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parents[2]
load_dotenv(ROOT_DIR / ".env")


def _bool(name: str, default: bool) -> bool:
    val = os.getenv(name)
    if val is None or val == "":
        return default
    return val.strip().lower() in {"1", "true", "yes", "on"}


def _database_url() -> str:
    url = os.getenv("DATABASE_URL", "").strip()
    if not url:
        return f"sqlite:///{ROOT_DIR / 'local.db'}"
    # Heroku / Neon / Supabase hand out postgres:// URLs; SQLAlchemy needs a driver name.
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


class Settings:
    secret_key: str = os.getenv("SECRET_KEY", "dev-secret-change-me")
    google_client_id: str = os.getenv("GOOGLE_CLIENT_ID", "")
    google_client_secret: str = os.getenv("GOOGLE_CLIENT_SECRET", "")
    base_url: str = os.getenv("BASE_URL", "http://localhost:8000").rstrip("/")
    frontend_url: str = os.getenv("FRONTEND_URL", "").rstrip("/")
    database_url: str = _database_url()
    image_size: int = int(os.getenv("IMAGE_SIZE", "1024"))
    # AI Analytics. AI_PROVIDER picks the service: "openai" (default) or "anthropic".
    ai_provider: str = os.getenv("AI_PROVIDER", "openai").strip().lower()
    openai_api_key: str = os.getenv("OPENAI_API_KEY", "")
    openai_model: str = os.getenv("OPENAI_MODEL", "gpt-6-luna")
    anthropic_api_key: str = os.getenv("ANTHROPIC_API_KEY", "")
    anthropic_model: str = os.getenv("ANTHROPIC_MODEL", "claude-haiku-5-5")
    ai_image_detail: str = os.getenv("AI_IMAGE_DETAIL", "auto")  # OpenAI: low | high | auto
    ai_max_per_run: int = int(os.getenv("AI_MAX_PER_RUN", "500"))

    @property
    def ai_configured(self) -> bool:
        return bool(self.anthropic_api_key if self.ai_provider == "anthropic" else self.openai_api_key)

    @property
    def ai_model(self) -> str:
        return self.anthropic_model if self.ai_provider == "anthropic" else self.openai_model

    @property
    def google_configured(self) -> bool:
        return bool(self.google_client_id and self.google_client_secret)

    @property
    def demo_mode(self) -> bool:
        return _bool("DEMO_MODE", not self.google_configured)

    @property
    def redirect_uri(self) -> str:
        return f"{self.base_url}/auth/callback"

    @property
    def secure_cookies(self) -> bool:
        return self.base_url.startswith("https://")


settings = Settings()
