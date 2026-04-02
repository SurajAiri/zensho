from app.utils.constants import IS_DEV
from app.utils.constants import APP_VERSION
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from loguru import logger

from app.api.routers import exports, projects, videos
from app.api.routers.config_router import router as config_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Load workspace .env (same file the CLI uses)
    from app.config.env import load_env

    load_env()

    # Initialize config (creates default config.json if missing)
    from app.config.config import AppConfigManager

    manager = AppConfigManager()
    logger.info(
        f"Config loaded: default_model={manager.config.default_model}, "
        f"providers={[p.slug for p in manager.config.llm_providers if p.enabled]}"
    )

    # Start the global processing queue worker
    from app.api.processing_queue import processing_queue

    processing_queue.start()

    yield

    # Graceful shutdown
    await processing_queue.stop()


app = FastAPI(
    title="Zensho",
    description="API for AI-powered video editing — rough cut, human review, and export.",
    version="0.3.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(projects.router)
app.include_router(videos.router)
app.include_router(exports.router)
app.include_router(config_router)


@app.get("/health")
async def health():
    return {"status": "ok", "version": APP_VERSION, "is_dev": IS_DEV}


@app.get("/")
def read_root() -> dict[str, str]:
    return {
        "app": "Zensho",
        "message": "FastAPI is running behind the Electron desktop app.",
    }


@app.get("/api/message")
def read_message() -> dict[str, str]:
    return {
        "title": "Hello from FastAPI",
        "description": "Electron starts this API as a child process and the renderer fetches this route.",
    }
