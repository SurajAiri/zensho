"""
Resolved Timeline Model
=======================
The single source of truth for what the final timeline looks like.

Every consumer — MP4 export, DaVinci export, preview player, timeline UI —
reads from this model instead of independently interpreting raw rough cut
segments.  The ``resolve_timeline()`` function in ``app.core.export.resolver``
produces instances of this model.
"""

from enum import Enum

from pydantic import BaseModel


class TimelineItemType(str, Enum):
    """What kind of item this is in the resolved timeline."""

    CLIP = "clip"  # A playable video/audio segment
    GAP = "gap"  # Silence / breathing room / user-inserted gap


class ResolvedTimelineItem(BaseModel):
    """A single item (clip or gap) in the resolved timeline."""

    type: TimelineItemType

    # --- CLIP fields (None for GAPs) ---
    video_id: str | None = None  # which source video asset
    video_path: str | None = None  # absolute path to video file
    audio_path: str | None = None  # audio override path (None → use video)
    source_start: float | None = None  # start time in the SOURCE file (seconds)
    source_end: float | None = None  # end time in the SOURCE file (seconds)
    source_fps: float | None = None  # source video FPS

    # --- Common fields ---
    duration: float  # how long this item takes in the final timeline
    timeline_start: float  # absolute position in the resolved timeline

    # --- Metadata (for UI rendering) ---
    label: str | None = None  # e.g. segment text preview
    segment_status: str | None = None  # "valid" / "invalid" / "silence"
    segment_index: int | None = None  # original segment index for identification
    video_name: str | None = None  # source video name for display


class ResolvedTimeline(BaseModel):
    """The fully resolved project timeline — ready for any consumer."""

    items: list[ResolvedTimelineItem]
    total_duration: float
    # Per-video breakdown: video_id → [timeline_start, timeline_end]
    video_ranges: dict[str, list[float]] = {}
