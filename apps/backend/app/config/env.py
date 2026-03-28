"""
Environment & API key management (unified for CLI and API).

Handles the working directory, .env file loading, and API key
set / clear / status operations. This is the single source of truth
for env management — both CLI and FastAPI import from here.
"""

import os

from dotenv import dotenv_values, load_dotenv, set_key, unset_key

from app.utils.constants import (
    CACHE_DIR_PATH,
    ENV_FILE_PATH,
    WORKING_DIR,
)


def ensure_working_dir() -> None:
    """Create WORKING_DIR and its subdirectories if they don't exist."""
    WORKING_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_DIR_PATH.mkdir(parents=True, exist_ok=True)


def load_env() -> None:
    """Load the workspace .env file into ``os.environ``.

    Creates the working directory structure first so subsequent code
    can always rely on its presence.
    """
    ensure_working_dir()
    if ENV_FILE_PATH.exists():
        load_dotenv(ENV_FILE_PATH)


def set_api_key(name: str, value: str) -> None:
    """Write or update an API key in the workspace .env file."""
    ensure_working_dir()
    # set_key creates the file if it doesn't exist
    set_key(str(ENV_FILE_PATH), name, value)
    # Also inject into the current process so the pipeline can use it immediately
    os.environ[name] = value


def clear_api_key(name: str) -> None:
    """Remove an API key from the workspace .env file."""
    if not ENV_FILE_PATH.exists():
        return
    unset_key(str(ENV_FILE_PATH), name)
    # Also remove from current process
    os.environ.pop(name, None)


def clear_all_api_keys() -> None:
    """Remove all API keys from the workspace .env file."""
    if not ENV_FILE_PATH.exists():
        return
    # Read existing keys before clearing so we can remove from os.environ
    existing = dotenv_values(ENV_FILE_PATH)
    for key in existing:
        os.environ.pop(key, None)
    open(str(ENV_FILE_PATH), "w").close()


def get_existing_keys() -> list[str]:
    """Returns list of API keys that are currently set in the workspace .env file."""
    values = dotenv_values(ENV_FILE_PATH) if ENV_FILE_PATH.exists() else {}
    return [key for key in values if os.getenv(key)]
