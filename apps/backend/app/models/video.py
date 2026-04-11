import asyncio
import json
import re
from enum import Enum
from uuid import uuid4

from loguru import logger
from pydantic import BaseModel, Field, field_validator

from app.models.rough_cut import RoughCutModel
from app.models.timeline_edit import TimelineEditModel
from app.models.transcribe import TranscriptModel


class VideoStatus(Enum):
    UNPROCESSED = "unprocessed"  # Never been through the pipeline
    QUEUED = "queued"            # Sitting in the global processing queue
    PREPROCESSING = "pre_processing"
    TRANSCRIBING = "transcribing"
    ROUGH_CUTTING = "rough_cutting"
    COMPLETED = "completed"
    FAILED = "failed"


class VideoType(Enum):
    FACECAM = "facecam"
    SCREENCAST = "screencast"


# --------------------------------------------------------------------------- #
# Video type auto-detection from filename                                      #
# --------------------------------------------------------------------------- #

# Matches "fc" or "sc" surrounded by separators (- . _) or at string boundaries
_FC_PATTERN = re.compile(r"(?:^|[._-])fc(?:[._-]|$)", re.IGNORECASE)
_SC_PATTERN = re.compile(r"(?:^|[._-])sc(?:[._-]|$)", re.IGNORECASE)


def detect_video_type(filename: str) -> VideoType:
    """Detect video type from filename conventions.

    Looks for ``fc`` (facecam) or ``sc`` (screencast) as a token
    separated by dashes, dots, or underscores.  Case insensitive.

    Examples::

        "intro-fc-v1.mp4"   → FACECAM
        "demo.SC.final.mp4" → SCREENCAST
        "my_sc_video.mov"   → SCREENCAST
        "plain_video.mp4"   → FACECAM  (default)
    """
    if _SC_PATTERN.search(filename):
        return VideoType.SCREENCAST
    # Default is FACECAM (also matches explicit -fc- markers)
    return VideoType.FACECAM


class VideoAssetModel(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid4()))
    name: str
    path: str
    audio_path: str | None = None  # null meaning use original video on export
    enabled: bool = True

    @field_validator("status", mode="before", check_fields=False)
    @classmethod
    def _migrate_status(cls, v: str | VideoStatus) -> str | VideoStatus:
        """Migrate legacy status values from older saved project files."""
        if isinstance(v, str):
            # Old 'processing' -> new 'pre_processing'
            if v == "processing":
                return "pre_processing"
            # Old default 'queued' (meaning unprocessed) -> 'unprocessed'
            # NOTE: Only migrate if the video has no transcript/rough_cut data;
            # we can't know that here, so we map conservatively.
            # Any video that is truly queued in the live queue will be
            # overridden by the queue overlay at the API layer.
            if v == "queued":
                return "unprocessed"
        return v

    # --- Media metadata (populated by probe()) ---
    fps: float | None = None  # frames per second as a float, e.g. 23.976
    fps_numerator: int | None = None  # exact rational numerator, e.g. 24000
    fps_denominator: int | None = None  # exact rational denominator, e.g. 1001
    duration: float | None = None  # total video duration in seconds
    type: VideoType = VideoType.FACECAM

    status: VideoStatus = VideoStatus.UNPROCESSED
    error_message: str | None = None  # populated when status == FAILED
    transcript: TranscriptModel | None = None
    rough_cut_ai: RoughCutModel | None = None
    rough_cut_human: RoughCutModel | None = (
        None  # Optional field to store human-edited rough cut results
    )
    timeline_edits: TimelineEditModel | None = (
        None  # Optional user-controlled edits (gaps, etc.) that augment the rough cut
    )

    @classmethod
    def new(cls, path: str) -> "VideoAssetModel":
        """Create a VideoAssetModel from a path. Metadata fields start as None;
        call ``await VideoAssetModel.probe(asset)`` or
        ``await project.add_video_path(path)``
        to populate fps/duration immediately."""
        name = path.rsplit("/", 1)[-1]
        video_type = detect_video_type(name)
        return cls(name=name, path=path, type=video_type)

    # why this extra?
    @classmethod
    async def from_path(cls, path: str) -> "VideoAssetModel":
        """Create a VideoAssetModel and immediately probe fps + duration via ffprobe."""
        asset = cls.new(path)
        await asset.probe()
        return asset

    async def probe(self) -> None:
        """Run ffprobe on self.path and populate fps / duration fields in-place."""
        fps_num, fps_den, fps_float = await _ffprobe_fps(self.path)
        duration = await _ffprobe_duration(self.path)
        self.fps_numerator = fps_num
        self.fps_denominator = fps_den
        self.fps = fps_float
        self.duration = duration
        logger.debug(
            f"Probed '{self.name}': fps={fps_float:.4f} "
            f"({fps_num}/{fps_den}), duration={duration:.3f}s"
        )


# ---------------------------------------------------------------------------
# Private ffprobe helpers (module-level so they can be tested independently)
# ---------------------------------------------------------------------------


async def _ffprobe_fps(video_path: str) -> tuple[int, int, float]:
    """Return (numerator, denominator, float_fps) for the first video stream."""
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=r_frame_rate",
        "-of",
        "json",
        video_path,
    ]
    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await proc.communicate()
        if proc.returncode != 0:
            raise RuntimeError(f"ffprobe error: {stderr.decode()}")
        data = json.loads(stdout)
        rate_str = data["streams"][0]["r_frame_rate"]
        num, den = map(int, rate_str.split("/"))
        return num, den, num / den
    except Exception as e:
        logger.warning(
            f"⚠️  Could not read FPS for '{video_path}': {e} — falling back to 24/1"
        )
        return 24, 1, 24.0


async def _ffprobe_duration(video_path: str) -> float:
    """Return the duration in seconds of the given video file."""
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "json",
        video_path,
    ]
    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await proc.communicate()
        if proc.returncode != 0:
            raise RuntimeError(f"ffprobe error: {stderr.decode()}")
        data = json.loads(stdout)
        return float(data["format"]["duration"])
    except Exception as e:
        logger.warning(
            f"⚠️  Could not read duration for '{video_path}': {e} — returning 0.0"
        )
        return 0.0
