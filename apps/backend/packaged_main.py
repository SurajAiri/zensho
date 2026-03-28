import os

import uvicorn

from app.api.app import app

if __name__ == "__main__":
    host = os.getenv("BACKEND_HOST", "127.0.0.1")
    port = int(os.getenv("BACKEND_PORT", "8000"))
    log_level = os.getenv("BACKEND_LOG_LEVEL", "info")

    uvicorn.run(app, host=host, port=port, log_level=log_level)
