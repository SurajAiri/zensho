import os

from loguru import logger
from pydantic import BaseModel, Field


class LlmProviderConfig(BaseModel):
    name: str
    slug: str
    api_key_env_var: str  # this will be mapped in .env file for api key
    headers: dict = Field(default_factory=dict)
    adapter: str = Field(default="openai")
    enabled: bool = Field(default=False)
    base_url: str = ""  # not required for litellm supported providers but required for custom providers
    is_custom: bool = Field(
        default=False
    )  # whether to consider base url or not (default False for litellm supported providers like groq, gemini etc. and True for custom providers)
    models: list[str] = Field(
        default_factory=list
    )  # available model IDs for this provider (litellm format)

    @property
    def api_key(self) -> str:
        """Get the API key from environment variable."""
        api_key = os.getenv(self.api_key_env_var)
        if not api_key:
            raise ValueError(
                f"API key for {self.name} not found."
                f" Please set the environment variable: {self.api_key_env_var}"
            )
        return api_key

    @property
    def has_api_key(self) -> bool:
        """Check if the API key is set in the environment."""
        return bool(os.getenv(self.api_key_env_var))
