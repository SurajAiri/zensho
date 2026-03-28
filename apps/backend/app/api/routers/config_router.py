"""
Config management API router.

Provides endpoints for:
- Listing/enabling LLM providers and models
- Setting the default model
- API key management (set, get status, clear, clear all)

API keys are never exposed via the API — only boolean is_set status.
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.config.config import AppConfigManager

router = APIRouter(prefix="/api/config", tags=["config"])


# --------------------------------------------------------------------------- #
# Response schemas
# --------------------------------------------------------------------------- #


class ProviderInfo(BaseModel):
    slug: str
    name: str
    enabled: bool
    has_api_key: bool
    is_custom: bool
    base_url: str
    models: list[str]


class ProviderListResponse(BaseModel):
    providers: list[ProviderInfo]
    default_model: str


class ModelListResponse(BaseModel):
    default_model: str
    available_models: list[dict]  # [{provider, slug, models: [...]}]


class UpdateProviderRequest(BaseModel):
    enabled: bool | None = None
    base_url: str | None = None


class SetDefaultModelRequest(BaseModel):
    model: str


class SetApiKeyRequest(BaseModel):
    value: str


class EnvKeyStatus(BaseModel):
    key: str
    is_set: bool


class EnvStatusResponse(BaseModel):
    keys: list[EnvKeyStatus]
    missing: list[str]


# --------------------------------------------------------------------------- #
# Provider endpoints
# --------------------------------------------------------------------------- #


@router.get("/providers")
async def list_providers() -> ProviderListResponse:
    """List all configured LLM providers with their status."""
    manager = AppConfigManager()
    if not manager.config:
        raise HTTPException(500, "Config not initialized")

    providers = [
        ProviderInfo(
            slug=p.slug,
            name=p.name,
            enabled=p.enabled,
            has_api_key=p.has_api_key,
            is_custom=p.is_custom,
            base_url=p.base_url if p.is_custom else "",
            models=p.models,
        )
        for p in manager.config.llm_providers
    ]
    return ProviderListResponse(
        providers=providers,
        default_model=manager.config.default_model,
    )


@router.put("/providers/{slug}")
async def update_provider(slug: str, req: UpdateProviderRequest):
    """Enable/disable a provider or update its base_url."""
    manager = AppConfigManager()
    provider = manager.get_provider_by_slug(slug)
    if not provider:
        raise HTTPException(404, f"Provider '{slug}' not found")

    if req.enabled is not None:
        provider.enabled = req.enabled
    if req.base_url is not None and provider.is_custom:
        provider.base_url = req.base_url

    manager.save_config()
    return {
        "slug": provider.slug,
        "name": provider.name,
        "enabled": provider.enabled,
        "message": f"Provider '{provider.name}' updated",
    }


# --------------------------------------------------------------------------- #
# Model endpoints
# --------------------------------------------------------------------------- #


@router.get("/models")
async def list_models() -> ModelListResponse:
    """List available models from all enabled providers."""
    manager = AppConfigManager()
    if not manager.config:
        raise HTTPException(500, "Config not initialized")

    available = []
    for p in manager.config.llm_providers:
        if p.enabled and p.models:
            available.append(
                {
                    "provider": p.name,
                    "slug": p.slug,
                    "models": p.models,
                }
            )

    return ModelListResponse(
        default_model=manager.config.default_model,
        available_models=available,
    )


@router.put("/default-model")
async def set_default_model(req: SetDefaultModelRequest):
    """Set the default LLM model."""
    manager = AppConfigManager()
    if not manager.config:
        raise HTTPException(500, "Config not initialized")

    # Validate the model exists in an enabled provider
    provider = manager.get_enabled_provider_for_model(req.model)
    if not provider:
        slug = req.model.split("/")[0] if "/" in req.model else req.model
        available = [p.slug for p in manager.config.llm_providers if p.enabled]
        raise HTTPException(
            400,
            f"Model '{req.model}' not found in any enabled provider. "
            f"Provider slug '{slug}' is either not configured or not enabled. "
            f"Enabled providers: {available}",
        )

    manager.config.default_model = req.model
    manager.save_config()
    return {
        "default_model": req.model,
        "provider": provider.name,
        "message": f"Default model set to '{req.model}'",
    }


# --------------------------------------------------------------------------- #
# API key / env management endpoints
# --------------------------------------------------------------------------- #


@router.get("/env/status")
async def get_env_status() -> EnvStatusResponse:
    """Return which required API keys are set vs missing.

    API key values are NEVER exposed — only boolean is_set status.
    """
    manager = AppConfigManager()
    configured = manager.get_configured_keys()
    missing = manager.get_missing_api_keys()

    keys = [EnvKeyStatus(key=key, is_set=is_set) for key, is_set in configured.items()]
    return EnvStatusResponse(keys=keys, missing=missing)


@router.put("/env/{key_name}")
async def set_env_key(key_name: str, req: SetApiKeyRequest):
    """Set an API key in the workspace .env file.

    The key is also injected into the current process environment
    so it takes effect immediately without a restart.
    """
    from app.config.env import set_api_key

    if not req.value or not req.value.strip():
        raise HTTPException(400, "API key value cannot be empty")

    set_api_key(key_name, req.value.strip())
    return {
        "key": key_name,
        "is_set": True,
        "message": f"API key '{key_name}' saved successfully",
    }


@router.delete("/env/{key_name}")
async def clear_env_key(key_name: str):
    """Remove an API key from the workspace .env file."""
    from app.config.env import clear_api_key

    clear_api_key(key_name)
    return {
        "key": key_name,
        "is_set": False,
        "message": f"API key '{key_name}' cleared",
    }


@router.delete("/env")
async def clear_all_env_keys():
    """Remove ALL API keys from the workspace .env file."""
    from app.config.env import clear_all_api_keys

    clear_all_api_keys()
    return {
        "message": "All API keys cleared",
    }
