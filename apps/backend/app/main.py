from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import exports, projects, videos

load_dotenv()

app = FastAPI(title="Zensho — AI Video Editor Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routers
app.include_router(projects.router)
app.include_router(videos.router)
app.include_router(exports.router)


@app.get("/")
def read_root() -> dict[str, str]:
    return {
        "app": "Zensho",
        "message": "FastAPI is running behind the Electron desktop app.",
    }


@app.get("/health")
def read_health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/message")
def read_message() -> dict[str, str]:
    return {
        "title": "Hello from FastAPI",
        "description": "Electron starts this API as a child process and the renderer fetches this route.",
    }
