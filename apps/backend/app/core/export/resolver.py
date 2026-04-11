"""
Timeline Resolver
=================
The **single function** that produces the Resolved Timeline — the central
source of truth for all consumers (MP4 export, DaVinci export, preview
player, timeline UI).

Usage::

    from app.core.export.resolver import resolve_timeline

    # For export (only VALID clips + gaps + padding):
    resolved = resolve_timeline(project)

    # For timeline UI (show ALL segments including invalid/silence):
    resolved = resolve_timeline(project, include_non_valid=True, apply_padding=False)
"""

from loguru import logger

from app.models import ProjectModel, VideoAssetModel
from app.models.resolved_timeline import (
    ResolvedTimeline,
    ResolvedTimelineItem,
    TimelineItemType,
)
from app.models.rough_cut import CutStatus, RoughCutModel
from app.models.timeline_edit import TimelineEditModel
from app.utils.constants import EXPORT_HEAD_PAD, EXPORT_TAIL_PAD


def resolve_timeline(
    project: ProjectModel,
    include_non_valid: bool = False,
    apply_padding: bool = True,
) -> ResolvedTimeline:
    """Produce the fully resolved project timeline.

    Parameters
    ----------
    project:
        The project to resolve.
    include_non_valid:
        If True, include INVALID and SILENCE segments in the output
        (useful for timeline UI rendering).  If False, only VALID clips
        and user-inserted GAPs are emitted (useful for export / preview).
    apply_padding:
        If True, extend the first clip's start earlier and the last clip's
        end later by ``EXPORT_HEAD_PAD`` / ``EXPORT_TAIL_PAD`` seconds
        for natural breathing room.

    Returns
    -------
    ResolvedTimeline
        The flat, ordered list of timeline items ready for any consumer.
    """
    videos_in_order = project.get_enabled_videos_in_order
    if not videos_in_order:
        return ResolvedTimeline(items=[], total_duration=0.0, video_ranges={})

    items: list[ResolvedTimelineItem] = []
    video_ranges: dict[str, list[float]] = {}

    # Global segment counter for alternating colours in the UI
    global_seg_idx = 0

    for va in videos_in_order:
        cut: RoughCutModel | None = va.rough_cut_human or va.rough_cut_ai
        if cut is None:
            logger.debug(
                f"Video '{va.name}' has no rough cut; skipping in resolved timeline."
            )
            continue

        edits: TimelineEditModel | None = va.timeline_edits

        # Build the ordered list of segments we care about
        segments = cut.segments
        if not include_non_valid:
            segments = sorted(
                [s for s in segments if s.status == CutStatus.VALID],
                key=lambda s: s.start,
            )

        if not segments:
            continue

        # Collect gap edits for this video, indexed by (position, seg_idx)
        gap_before: dict[int, float] = {}  # seg_idx → total gap duration
        gap_after: dict[int, float] = {}
        if edits:
            for gap in edits.gaps:
                if gap.video_id != va.id:
                    continue
                if gap.position == "before":
                    gap_before[gap.segment_idx] = (
                        gap_before.get(gap.segment_idx, 0.0) + gap.duration
                    )
                else:
                    gap_after[gap.segment_idx] = (
                        gap_after.get(gap.segment_idx, 0.0) + gap.duration
                    )

        # Build items for this video
        video_items: list[ResolvedTimelineItem] = []
        for seg_local_idx, seg in enumerate(segments):
            seg_dur = seg.end - seg.start
            if seg_dur <= 0:
                continue

            # Insert gap BEFORE this segment (if any)
            before_dur = gap_before.get(seg_local_idx, 0.0)
            if before_dur > 0:
                video_items.append(
                    ResolvedTimelineItem(
                        type=TimelineItemType.GAP,
                        duration=before_dur,
                        timeline_start=0.0,  # will be recomputed below
                        label="Gap",
                    )
                )

            # Determine the display status for non-valid mode
            status_str = seg.status.value if isinstance(seg.status, CutStatus) else str(seg.status)

            # Create the clip item
            text_preview = (seg.text[:60] + "…") if seg.text and len(seg.text) > 60 else seg.text
            video_items.append(
                ResolvedTimelineItem(
                    type=TimelineItemType.CLIP,
                    video_id=va.id,
                    video_path=va.path,
                    audio_path=va.audio_path,
                    source_start=seg.start,
                    source_end=seg.end,
                    source_fps=va.fps,
                    duration=seg_dur,
                    timeline_start=0.0,  # will be recomputed below
                    label=text_preview,
                    segment_status=status_str,
                    segment_index=global_seg_idx,
                    video_name=va.name,
                )
            )
            global_seg_idx += 1

            # Insert gap AFTER this segment (if any)
            after_dur = gap_after.get(seg_local_idx, 0.0)
            if after_dur > 0:
                video_items.append(
                    ResolvedTimelineItem(
                        type=TimelineItemType.GAP,
                        duration=after_dur,
                        timeline_start=0.0,
                        label="Gap",
                    )
                )

        items.extend(video_items)

    if not items:
        return ResolvedTimeline(items=[], total_duration=0.0, video_ranges={})

    # --- Apply head/tail padding ---
    if apply_padding:
        _apply_padding(items, project)

    # --- Compute timeline_start for each item ---
    running = 0.0
    for item in items:
        item.timeline_start = running
        running += item.duration

    total_duration = running

    # --- Compute per-video ranges ---
    for item in items:
        if item.type == TimelineItemType.CLIP and item.video_id:
            vid = item.video_id
            start = item.timeline_start
            end = item.timeline_start + item.duration
            if vid not in video_ranges:
                video_ranges[vid] = [start, end]
            else:
                video_ranges[vid][0] = min(video_ranges[vid][0], start)
                video_ranges[vid][1] = max(video_ranges[vid][1], end)

    logger.debug(
        f"Resolved timeline: {len(items)} items, "
        f"total_duration={total_duration:.2f}s, "
        f"videos={list(video_ranges.keys())}"
    )

    return ResolvedTimeline(
        items=items,
        total_duration=total_duration,
        video_ranges=video_ranges,
    )


def _apply_padding(
    items: list[ResolvedTimelineItem],
    project: ProjectModel,
) -> None:
    """Extend the first clip's start and last clip's end for natural breathing room.

    Modifies items in place.  Only applies to CLIP items.
    """
    # Find first and last CLIP items
    first_clip: ResolvedTimelineItem | None = None
    last_clip: ResolvedTimelineItem | None = None
    for item in items:
        if item.type == TimelineItemType.CLIP:
            if first_clip is None:
                first_clip = item
            last_clip = item

    if first_clip is None or last_clip is None:
        return

    # Head padding: extend first clip's source_start earlier
    if first_clip.source_start is not None and EXPORT_HEAD_PAD > 0:
        new_start = max(0.0, first_clip.source_start - EXPORT_HEAD_PAD)
        added = first_clip.source_start - new_start
        if added > 0:
            first_clip.source_start = new_start
            first_clip.duration += added

    # Tail padding: extend last clip's source_end later
    if last_clip.source_end is not None and EXPORT_TAIL_PAD > 0:
        # Find the source video's total duration to clamp
        max_duration = _get_video_duration(last_clip.video_id, project)
        new_end = min(max_duration, last_clip.source_end + EXPORT_TAIL_PAD)
        added = new_end - last_clip.source_end
        if added > 0:
            last_clip.source_end = new_end
            last_clip.duration += added


def _get_video_duration(video_id: str | None, project: ProjectModel) -> float:
    """Get the total duration of a video asset, with fallback."""
    if video_id is None:
        return float("inf")
    va = project.videos.get(video_id)
    if va is None or va.duration is None:
        return float("inf")
    return va.duration
