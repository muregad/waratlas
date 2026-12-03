from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql://waratlas:waratlas_dev_pw@localhost:5433/waratlas"
    redis_url: str = "redis://localhost:6380/0"
    martin_url: str = "http://localhost:3001"
    cors_origins: list[str] = ["*"]
    cache_ttl_seconds: int = 300


settings = Settings()
