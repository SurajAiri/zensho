"""
Global video processing queue.

A single asyncio.Queue drives all video processing. Jobs are consumed
one at a time by a single worker coroutine, providing concurrency control
and preventing the LLM / transcription server from being bombarded.

Usage
-----
From routers, call:
    await processing_queue.enqueue(project_id, video_id, model, force_type)

The queue exposes read-only helpers so the /status endpoint can overlay
live queue state onto the stored VideoStatus without mutating the model.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

from loguru import logger

if TYPE_CHECKING:
    pass


# ---------------------------------------------------------------------------
# Job definition
# ---------------------------------------------------------------------------


@dataclass
class ProcessingJob:
    """A single unit of work for the queue worker."""

    project_id: str
    video_id: str
    model: str | None = None
    force_type: str | None = None  # 'all' | 'rough_cut' | None (smart)


# ---------------------------------------------------------------------------
# Queue implementation
# ---------------------------------------------------------------------------


class ProcessingQueue:
    """
    Singleton in-memory processing queue backed by asyncio.Queue.

    One worker coroutine consumes jobs serially, giving backend control
    over concurrency.  The queue is lost on restart (by design — restart
    is safe because stored VideoStatus reflects the last completed step).
    """

    def __init__(self) -> None:
        self._queue: asyncio.Queue[ProcessingJob] = asyncio.Queue()
        # Ordered list of pending video_ids (for position reporting)
        self._pending: list[str] = []
        # The video_id currently being processed (None if idle)
        self._processing_video_id: str | None = None
        self._worker_task: asyncio.Task | None = None  # type: ignore[type-arg]

    # ------------------------------------------------------------------
    # Lifecycle
    # ------------------------------------------------------------------

    def start(self) -> None:
        """Start the background worker. Call once from FastAPI lifespan."""
        if self._worker_task is None or self._worker_task.done():
            self._worker_task = asyncio.ensure_future(self._worker())
            logger.info("ProcessingQueue worker started.")

    async def stop(self) -> None:
        """Gracefully stop the worker (used in tests / clean shutdown)."""
        if self._worker_task and not self._worker_task.done():
            self._worker_task.cancel()
            try:
                await self._worker_task
            except asyncio.CancelledError:
                pass
        logger.info("ProcessingQueue worker stopped.")

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    async def enqueue(
        self,
        project_id: str,
        video_id: str,
        model: str | None = None,
        force_type: str | None = None,
    ) -> int:
        """
        Add a video to the processing queue.

        If the same video_id is already queued (not yet processing), the
        existing entry is replaced with the new job parameters so the user
        can change force_type without creating duplicates.

        Returns the 0-based queue position of the newly enqueued job
        (0 means it will run next after the current job finishes).
        """
        job = ProcessingJob(
            project_id=project_id,
            video_id=video_id,
            model=model,
            force_type=force_type,
        )

        # Deduplicate: remove any existing pending entry for this video
        if video_id in self._pending:
            logger.debug(
                f"Re-queuing video '{video_id}' — replacing existing pending entry."
            )
            self._pending.remove(video_id)
            # Drain the internal asyncio.Queue and rebuild it without the dup.
            # This is O(n) but n is always tiny in practice.
            existing_jobs: list[ProcessingJob] = []
            while not self._queue.empty():
                try:
                    existing_jobs.append(self._queue.get_nowait())
                    self._queue.task_done()
                except asyncio.QueueEmpty:
                    break
            # Re-enqueue the remaining jobs (excluding the dup)
            for j in existing_jobs:
                if j.video_id != video_id:
                    await self._queue.put(j)

        self._pending.append(video_id)
        await self._queue.put(job)

        position = len(self._pending) - 1
        logger.info(
            f"Queued video '{video_id}' (project={project_id}) at position {position}. "
            f"Queue depth: {len(self._pending)}"
        )
        return position

    # ------------------------------------------------------------------
    # Read-only state helpers (used by /status endpoint)
    # ------------------------------------------------------------------

    def is_queued(self, video_id: str) -> bool:
        """True if the video is waiting in the queue (not yet processing)."""
        return video_id in self._pending

    def is_processing(self, video_id: str) -> bool:
        """True if the video is the one currently being processed."""
        return self._processing_video_id == video_id

    def get_queue_position(self, video_id: str) -> int | None:
        """
        Return the 0-based position of the video in the pending list,
        or None if it is not queued.
        """
        try:
            return self._pending.index(video_id)
        except ValueError:
            return None

    @property
    def queue_depth(self) -> int:
        return len(self._pending)

    @property
    def processing_video_id(self) -> str | None:
        return self._processing_video_id

    # ------------------------------------------------------------------
    # Internal worker
    # ------------------------------------------------------------------

    async def _worker(self) -> None:
        """
        Infinite consumer loop.  Runs as a background asyncio.Task.
        Processes one job at a time; if a job raises, logs the error
        and continues with the next.
        """
        logger.info("ProcessingQueue worker loop is running.")
        while True:
            job: ProcessingJob = await self._queue.get()
            self._processing_video_id = job.video_id
            # Remove from pending list (it's now being processed)
            try:
                self._pending.remove(job.video_id)
            except ValueError:
                pass  # already removed (shouldn't happen, but be safe)

            logger.info(
                f"Worker picking up video '{job.video_id}' "
                f"(project={job.project_id}, force={job.force_type})"
            )
            try:
                await self._process_job(job)
            except Exception as e:
                # Pipeline errors are already stored on the model;
                # just log here and keep the worker alive.
                logger.error(
                    f"Worker caught unhandled error for video '{job.video_id}': {e}"
                )
            finally:
                self._processing_video_id = None
                self._queue.task_done()

    async def _process_job(self, job: ProcessingJob) -> None:
        """Run the pipeline for a single job and persist the result."""
        # Import here to avoid circular imports at module load time
        from app.api.store import store
        from app.core.video.pipeline import video_rough_cut_pipeline
        from app.models.video import VideoStatus

        project = store.get(job.project_id)
        if not project:
            logger.warning(
                f"Worker: project '{job.project_id}' not found, skipping job."
            )
            return

        video = project.get_video(job.video_id)
        if not video:
            logger.warning(
                f"Worker: video '{job.video_id}' not found in project '{job.project_id}', skipping."
            )
            return

        # Apply force_type resets before running the pipeline
        if job.force_type == "all":
            video.transcript = None
            video.rough_cut_ai = None
            video.rough_cut_human = None
            video.status = VideoStatus.UNPROCESSED
        elif job.force_type == "rough_cut":
            video.rough_cut_ai = None
            video.rough_cut_human = None
            # Keep transcript; pipeline will skip to rough_cut step

        # Clear any stale error from a previous run
        video.error_message = None

        try:
            await video_rough_cut_pipeline(video, job.project_id, model=job.model)
        except Exception as e:
            # video.status and video.error_message are already set by the pipeline
            logger.error(f"Pipeline failed for video '{job.video_id}': {e}")
        finally:
            # Always persist — both success and failure states
            await store.save(project)


# ---------------------------------------------------------------------------
# Module-level singleton
# ---------------------------------------------------------------------------

processing_queue = ProcessingQueue()
