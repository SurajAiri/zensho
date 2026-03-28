"""
File-based lock to prevent concurrent CLI sessions on the same project.

Uses fcntl.flock (POSIX) so the OS automatically releases the lock if the
process crashes — no stale-lock cleanup needed.
"""

import fcntl
import json
import os
import time

from loguru import logger


class ProjectLock:
    """Exclusive file lock scoped to a project directory."""

    def __init__(self, directory: str):
        self.lock_path = os.path.join(directory, ".ai-video-editor.lock")
        self._fd = None

    def acquire(self):
        self._fd = open(self.lock_path, "w")
        try:
            fcntl.flock(self._fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except (BlockingIOError, OSError):
            self._fd.close()
            self._fd = None
            raise RuntimeError(
                "Another CLI instance is already processing this directory.\n"
                f"Lock file: {self.lock_path}\n"
                "If you believe this is stale, delete the lock file and retry."
            )
        info = {"pid": os.getpid(), "started_at": time.time()}
        self._fd.write(json.dumps(info))
        self._fd.flush()
        logger.debug(f"Acquired project lock: {self.lock_path}")

    def release(self):
        if self._fd:
            try:
                fcntl.flock(self._fd, fcntl.LOCK_UN)
                self._fd.close()
            except OSError:
                pass
            try:
                os.unlink(self.lock_path)
            except OSError:
                pass
            self._fd = None
            logger.debug(f"Released project lock: {self.lock_path}")

    def __enter__(self):
        self.acquire()
        return self

    def __exit__(self, *args):
        self.release()
