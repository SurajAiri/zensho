"""
Timeline Edit Model
===================
User-controlled edits that augment the rough cut segments.

These edits are applied by ``resolve_timeline()`` to produce the final
``ResolvedTimeline``.  The model is designed to be extensible for future
features (B-roll overlays, speed changes, text, zoom keyframes).
"""

from typing import Literal

from pydantic import BaseModel


class GapEdit(BaseModel):
    """Insert a silence gap before or after a specific segment."""

    position: Literal["before", "after"]  # relative to segment_idx
    segment_idx: int  # index into the VALID segments list
    video_id: str  # which video the segment belongs to
    duration: float = 0.3  # gap duration in seconds


class TimelineEditModel(BaseModel):
    """All user-controlled timeline edits for a video asset."""

    gaps: list[GapEdit] = []
    # Future extensions:
    # overlays: list[OverlayEdit] = []      # B-roll, picture-in-picture
    # speed_changes: list[SpeedEdit] = []   # slow-mo, fast-forward
    # text_overlays: list[TextEdit] = []    # on-screen text/captions
    # zoom_keyframes: list[ZoomEdit] = []   # Ken Burns style zooms
