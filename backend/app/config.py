from pydantic_settings import BaseSettings
from functools import lru_cache

class Settings(BaseSettings):
    OPENROUTER_API_KEY: str
    DATABASE_URL: str
    LLM_MODEL: str = "deepseek/deepseek-v4.1-flash"
    EMBEDDING_MODEL: str = "all-MiniLM-L6-v2"

    class Config:
        env_file = ".env"

@lru_cache()
def get_settings():
    return Settings()

settings = get_settings()