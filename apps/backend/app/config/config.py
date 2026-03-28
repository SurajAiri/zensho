from loguru import logger
from pydantic import BaseModel

from app.config.default_llm_platforms import default_llm_configs
from app.config.env import get_existing_keys
from app.models import LlmProviderConfig
from app.utils.constants import CONFIG_FILE_PATH


class AppConfig(BaseModel):
    llm_providers: list[LlmProviderConfig] = []
    transcriber_provider: str = "deepgram"  # or "whisper", etc.
    default_model: str = "groq/qwen/qwen3-32b"

    @property
    def required_api_keys(self) -> list[str]:
        """Get a list of required API keys based on enabled providers."""
        api_keys = [
            "DEEPGRAM_API_KEY"
        ]  # for now only deepgram is supported transcriber & KEY is mandatory

        for provider in self.llm_providers:
            if provider.enabled:
                api_keys.append(provider.api_key_env_var)
        return list(dict.fromkeys(api_keys))  # deduplicate preserving order


class LitellmModelParams(BaseModel):
    model: str
    api_key: str
    base_url: str | None = None


class AppConfigManager:
    """Singleton manager for application configuration.

    Handles loading, saving, and querying the config.json file.
    The config is lazily created with sensible defaults on first access.
    """

    _instance = None
    config: AppConfig | None = None

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
        return cls._instance

    def __init__(self):
        if self.config is None:
            self._initialize_config()

    def _ensure_directory(self):
        """Ensure the directory for the config file exists."""
        config_dir = CONFIG_FILE_PATH.parent
        if not config_dir.exists():
            config_dir.mkdir(parents=True, exist_ok=True)
            logger.debug(f"Created config directory at {config_dir}")

    def _create_default_config(self) -> AppConfig:
        """Create and persist a default config file, then return the config."""
        default_config = AppConfig()
        default_config.llm_providers = default_llm_configs

        self._ensure_directory()
        with open(CONFIG_FILE_PATH, "w") as f:
            f.write(default_config.model_dump_json(indent=2))
        logger.debug(f"Created default config at {CONFIG_FILE_PATH}")
        return default_config

    def _initialize_config(self):
        """Load config from disk, creating defaults if the file doesn't exist."""
        if not CONFIG_FILE_PATH.exists():
            logger.info("Config file not found. Creating default config.")
            self.config = self._create_default_config()
        else:
            try:
                with open(CONFIG_FILE_PATH, "r") as f:
                    config_data = f.read()
                    self.config = AppConfig.model_validate_json(config_data)
                    logger.debug(f"Loaded config from {CONFIG_FILE_PATH}")
                    self._migrate_config()
            except Exception as e:
                logger.warning(f"Failed to load config: {e}. Recreating defaults.")
                self.config = self._create_default_config()

    def _migrate_config(self):
        """Merge new default providers into existing config.

        When we add new providers in code (e.g. OpenAI, Anthropic), existing
        config.json files won't have them. This merges them in without
        overwriting user's existing provider settings.
        """
        if not self.config:
            return

        existing_slugs = {p.slug for p in self.config.llm_providers}
        added = []
        for default_provider in default_llm_configs:
            if default_provider.slug not in existing_slugs:
                self.config.llm_providers.append(default_provider)
                added.append(default_provider.slug)

        # Also update existing providers that are missing the models field
        for provider in self.config.llm_providers:
            if not provider.models:
                default = next(
                    (d for d in default_llm_configs if d.slug == provider.slug),
                    None,
                )
                if default and default.models:
                    provider.models = default.models
                    if provider.slug not in added:
                        added.append(f"{provider.slug}(models)")

        # Ensure the provider for default_model is enabled
        default_slug = self.config.default_model.split("/")[0]
        for provider in self.config.llm_providers:
            if provider.slug == default_slug and not provider.enabled:
                provider.enabled = True
                added.append(f"{provider.slug}(auto-enabled)")

        if added:
            logger.info(f"Config migrated: added/updated providers: {added}")
            self.save_config()

    def reload_config(self):
        """Force reload config from disk."""
        logger.debug("Reloading config...")
        self.config = None
        self._initialize_config()

    def save_config(self):
        """Persist current config to disk."""
        if not self.config:
            raise ValueError("AppConfig not initialized.")
        self._ensure_directory()
        with open(CONFIG_FILE_PATH, "w") as f:
            f.write(self.config.model_dump_json(indent=2))
        logger.debug(f"Saved config to {CONFIG_FILE_PATH}")

    def get_provider_by_slug(self, slug: str) -> LlmProviderConfig | None:
        """Find a provider config by its slug."""
        if not self.config:
            return None
        return next(
            (p for p in self.config.llm_providers if p.slug == slug),
            None,
        )

    def get_enabled_provider_for_model(self, model: str) -> LlmProviderConfig | None:
        """Find the enabled provider for a given model string.

        The model string is expected in litellm format: 'provider_slug/model_id'
        e.g. 'groq/qwen/qwen3-32b' → provider slug is 'groq'
        """
        if not self.config:
            return None

        # Extract provider slug from model string (first segment before /)
        slug = model.split("/")[0] if "/" in model else model

        return next(
            (p for p in self.config.llm_providers if p.slug == slug and p.enabled),
            None,
        )

    def get_llm_params_litellm(self, model: str | None = None) -> LitellmModelParams:
        """Get the parameters needed to call litellm for a given model.

        Args:
            model: Full model string in litellm format (e.g. 'groq/qwen/qwen3-32b').
                   If None, uses the config's default_model.

        Returns:
            LitellmModelParams with model, api_key, and optional base_url.

        Raises:
            ValueError: If the provider is not found or not enabled.
        """
        if not self.config:
            raise ValueError("AppConfig not initialized.")

        model = model or self.config.default_model
        provider = self.get_enabled_provider_for_model(model)

        if not provider:
            slug = model.split("/")[0] if "/" in model else model
            available = [p.slug for p in self.config.llm_providers if p.enabled]
            raise ValueError(
                f"LLM provider '{slug}' not found or not enabled. "
                f"Available enabled providers: {available}"
            )

        params = LitellmModelParams(
            model=model,
            api_key=provider.api_key,
        )
        if provider.is_custom:
            params.base_url = provider.base_url
        return params

    def get_missing_api_keys(self) -> list[str]:
        """Check for missing API keys based on enabled providers."""
        if not self.config:
            raise ValueError("AppConfig not initialized.")
        required_keys = self.config.required_api_keys
        existing_keys = get_existing_keys()
        return [key for key in required_keys if key not in existing_keys]

    def get_configured_keys(self) -> dict[str, bool]:
        """Get the status of configured API keys (set or missing)."""
        if not self.config:
            raise ValueError("AppConfig not initialized.")
        required_keys = self.config.required_api_keys
        existing_keys = get_existing_keys()
        return {key: key in existing_keys for key in required_keys}
