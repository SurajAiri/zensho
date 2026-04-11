"""
DaVinci Resolve Exporter
========================
Produces an OpenTimelineIO (.otio) file and an FCP XML (.fcpxml) file that
can be imported directly into DaVinci Resolve (or any NLE that supports
OTIO / FCP XML).

Uses the **Resolved Timeline** as the single source of truth — the same
resolver that drives MP4 export and the preview player also drives this
exporter, ensuring padding, gaps, and all timeline edits are consistently
applied.

Key design goals
----------------
* Multi-FPS safety: each clip uses its *source* FPS for the source_range so
  that DaVinci Resolve picks up the exact right frames even when the clips on
  the timeline have different native frame rates.
* **Audio/Video linking**: video-track clip and audio-track clip share a
  matching ``cmx_3600.reel`` metadata key AND identical clip names so DaVinci
  Resolve treats them as linked (in sync).
* Replaced audio: if video_asset.audio_path is set, a *separate*
  ExternalReference pointing to that audio file is used for the audio clip of
  that video's segments.
* Real duration in available_range: uses VideoAssetModel.duration (from
  ffprobe, populated at model-creation time via probe()).
* FPS of the timeline itself: set to the *most common* source FPS across all
  videos in the project.
* Gap support: Resolved Timeline GAP items become ``otio.schema.Gap`` objects.
"""

import math
import os
from collections import Counter
from dataclasses import dataclass
from fractions import Fraction

import opentimelineio as otio
from loguru import logger

from app.core.export.base import BaseExporter
from app.core.export.resolver import resolve_timeline
from app.models import (
    ProjectModel,
    VideoAssetModel,
)
from app.models.resolved_timeline import TimelineItemType
from app.models.video import _ffprobe_duration
from app.utils.constants import OUTPUT_DIR


@dataclass
class DaVinciExportResult:
    otio_path: str


class DaVinciResolveExporter(BaseExporter):
    """Export a ProjectModel as an OTIO + FCP XML DaVinci Resolve project."""

    async def export(self, project: ProjectModel) -> str:  # noqa: C901
        """Build the OTIO timeline and write both .otio and .fcpxml to disk.

        Returns the path to the .otio file (primary artefact).
        """
        videos_in_order = project.get_enabled_videos_in_order
        if not videos_in_order:
            raise ValueError("Project has no videos; nothing to export.")

        # ------------------------------------------------------------------ #
        # 1. Ensure all VideoAssets have fps + duration (probe if missing)   #
        # ------------------------------------------------------------------ #
        await self._ensure_probed(videos_in_order)

        # ------------------------------------------------------------------ #
        # 2. Choose timeline FPS = most common source FPS (rational form)    #
        # ------------------------------------------------------------------ #
        timeline_fps_float, timeline_num, timeline_den = self._pick_timeline_fps(
            videos_in_order
        )
        logger.info(
            f"DaVinci export: timeline FPS = {timeline_fps_float:.4f} "
            f"({timeline_num}/{timeline_den})"
        )

        # ------------------------------------------------------------------ #
        # 3. Resolve the timeline                                             #
        # ------------------------------------------------------------------ #
        resolved = resolve_timeline(project, include_non_valid=False, apply_padding=True)

        if not resolved.items:
            raise ValueError(
                "No VALID segments found across the project. "
                "Run the rough-cut pipeline first."
            )

        # ------------------------------------------------------------------ #
        # 4. Build OTIO timeline                                              #
        # ------------------------------------------------------------------ #
        timeline = otio.schema.Timeline(name=f"Zensho — {project.name}")
        timeline.global_start_time = otio.opentime.RationalTime(0, timeline_fps_float)

        video_track = otio.schema.Track(name="Video", kind=otio.schema.TrackKind.Video)
        audio_track = otio.schema.Track(name="Audio", kind=otio.schema.TrackKind.Audio)

        # Per-video media references (video reference reused for audio unless
        # audio_path is set)
        video_refs: dict[str, otio.schema.ExternalReference] = {}
        audio_refs: dict[str, otio.schema.ExternalReference] = {}

        for va in videos_in_order:
            source_fps = va.fps or 24.0
            duration_s = va.duration or 0.0

            vid_ref = otio.schema.ExternalReference(
                target_url=_abs_url(va.path),
                available_range=otio.opentime.TimeRange(
                    start_time=otio.opentime.RationalTime(0, source_fps),
                    duration=otio.opentime.from_seconds(duration_s).rescaled_to(
                        source_fps
                    ),
                ),
            )
            video_refs[va.id] = vid_ref

            if va.audio_path:
                # Use the replaced/enhanced audio file
                audio_dur = await _ffprobe_duration(va.audio_path)
                aud_ref = otio.schema.ExternalReference(
                    target_url=_abs_url(va.audio_path),
                    available_range=otio.opentime.TimeRange(
                        start_time=otio.opentime.RationalTime(0, source_fps),
                        duration=otio.opentime.from_seconds(audio_dur).rescaled_to(
                            source_fps
                        ),
                    ),
                )
                audio_refs[va.id] = aud_ref
            else:
                # Share the same reference → DaVinci treats A/V as linked
                audio_refs[va.id] = vid_ref

        # ------------------------------------------------------------------ #
        # 5. Build clips from resolved timeline items                        #
        # ------------------------------------------------------------------ #
        clip_counter = 0
        for item in resolved.items:
            if item.type == TimelineItemType.GAP:
                # Insert an OTIO Gap on both tracks
                gap_dur_rt = otio.opentime.from_seconds(item.duration).rescaled_to(
                    timeline_fps_float
                )
                gap_range = otio.opentime.TimeRange(
                    start_time=otio.opentime.RationalTime(0, timeline_fps_float),
                    duration=gap_dur_rt,
                )
                video_track.append(otio.schema.Gap(source_range=gap_range))
                audio_track.append(otio.schema.Gap(source_range=gap_range))
                continue

            if item.type != TimelineItemType.CLIP or item.video_id is None:
                continue

            vid_ref = video_refs.get(item.video_id)
            aud_ref = audio_refs.get(item.video_id)
            if vid_ref is None or aud_ref is None:
                continue

            source_fps = item.source_fps or 24.0

            # Convert start/end to frame-aligned RationalTime values.
            # Round start DOWN (floor) and end UP (ceil) to whole frames so
            # we never drop a partial frame — eliminates sub-frame gaps.
            start_frames = int(item.source_start * source_fps)
            end_frames = int(math.ceil(item.source_end * source_fps))
            # Ensure at least 1 frame duration
            if end_frames <= start_frames:
                end_frames = start_frames + 1

            start_rt = otio.opentime.RationalTime(start_frames, source_fps)
            duration_rt = otio.opentime.RationalTime(
                end_frames - start_frames, source_fps
            )
            source_range = otio.opentime.TimeRange(
                start_time=start_rt, duration=duration_rt
            )

            # Generate a reel name for A/V linking
            reel_name = f"{item.video_name or 'clip'}_{clip_counter:04d}"
            clip_label = f"{item.video_name}  {item.source_start:.2f}s–{item.source_end:.2f}s"

            # --- Linking metadata ---
            # cmx_3600.reel must match on both video and audio clips for
            # DaVinci Resolve to recognize them as linked media.
            link_metadata = {
                "cmx_3600": {"reel": reel_name},
            }

            vid_clip = otio.schema.Clip(
                name=clip_label,
                media_reference=vid_ref,
                source_range=source_range,
                metadata=link_metadata,
            )
            aud_clip = otio.schema.Clip(
                name=clip_label,  # Same name (no [audio] suffix) for linking
                media_reference=aud_ref,
                source_range=source_range,
                metadata=link_metadata,
            )

            video_track.append(vid_clip)
            audio_track.append(aud_clip)
            clip_counter += 1

        timeline.tracks.extend([video_track, audio_track])

        # ------------------------------------------------------------------ #
        # 6. Write output files                                               #
        # ------------------------------------------------------------------ #
        out_dir = self.out_dir or os.path.join(OUTPUT_DIR, project.id)
        os.makedirs(out_dir, exist_ok=True)

        otio_path = os.path.join(out_dir, f"{project.name}.otio")
        otio.adapters.write_to_file(timeline, otio_path)

        # Also generate FCP XML for better DaVinci compatibility
        fcpxml_path = os.path.join(out_dir, f"{project.name}.fcpxml")
        try:
            otio.adapters.write_to_file(timeline, fcpxml_path)
            logger.info(f"   FCPXML → {fcpxml_path}")
        except Exception as e:
            logger.warning(f"FCPXML export failed (non-critical): {e}")

        logger.info(f"✅ DaVinci export complete:\n   OTIO → {otio_path}")
        return otio_path

    # ---------------------------------------------------------------------- #
    # Helpers                                                                  #
    # ---------------------------------------------------------------------- #

    async def _ensure_probed(self, videos: list[VideoAssetModel]) -> None:
        """Run ffprobe on any VideoAsset that is missing fps or duration."""
        import asyncio

        tasks = [va.probe() for va in videos if va.fps is None or va.duration is None]
        if tasks:
            logger.debug(f"Probing {len(tasks)} un-probed video asset(s)…")
            await asyncio.gather(*tasks)

    def _pick_timeline_fps(
        self, videos: list[VideoAssetModel]
    ) -> tuple[float, int, int]:
        """Return (float_fps, numerator, denominator) for the timeline.

        Strategy: pick the FPS that appears most often across all source clips.
        Ties are broken by choosing the higher FPS (fewer dropped-frame issues).
        The fraction is derived by rounding the float to a Fraction with a
        bounded denominator so we get clean frame counts.
        """
        fps_floats = [va.fps for va in videos if va.fps is not None]
        if not fps_floats:
            return 24.0, 24, 1

        # Count occurrences, pick most common
        counter: Counter = Counter(fps_floats)
        most_common_fps = sorted(counter.keys(), key=lambda f: (-counter[f], -f))[0]

        # Try to use the stored rational form from the first matching asset
        for va in videos:
            if va.fps == most_common_fps and va.fps_numerator and va.fps_denominator:
                return most_common_fps, va.fps_numerator, va.fps_denominator

        # Fallback: derive rational from float
        frac = Fraction(most_common_fps).limit_denominator(1001)
        return most_common_fps, frac.numerator, frac.denominator


# --------------------------------------------------------------------------- #
# Utility                                                                       #
# --------------------------------------------------------------------------- #


def _abs_url(path: str) -> str:
    """Return an absolute file:// URL for the given path."""
    return "file://" + os.path.abspath(path)
