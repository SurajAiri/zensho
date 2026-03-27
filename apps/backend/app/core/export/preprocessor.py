"""
Word-Boundary Pre-processor
===========================
Snaps rough-cut segment boundaries to the nearest low-energy point in the
audio waveform so that cuts feel natural (not mid-syllable).

The aligner works in three passes:

1. **Waveform-aware snapping** — for each segment boundary, extract a small
   PCM window from the audio via ffmpeg, compute per-frame RMS energy, and
   snap to the minimum-energy point.  Falls back to the nearest word-end
   time when no audio is available.

2. **Adjacent segment repair** — after snapping, consecutive VALID segments
   may overlap or have micro-gaps.  Clamp overlaps so end == next_start;
   leave gaps > tolerance untouched (they are intentional silence).

3. **Idempotency** — checks ``RoughCutModel.aligned``; skips if already
   aligned.  Sets the flag after processing.

Usage::

    aligner = WordBoundaryAligner()
    video_asset = await aligner.align(video_asset)
"""

import asyncio
import math
import struct
from dataclasses import dataclass

from loguru import logger

from app.models import VideoAssetModel
from app.models.rough_cut import CutStatus, RoughCutModel, RoughCutSegment
from app.utils.constants import (
    SILENCE_ENERGY_THRESHOLD,
    WAVEFORM_ANALYSIS_WINDOW,
    WAVEFORM_SAMPLE_RATE,
    WORD_BOUNDARY_TOLERANCE,
)


@dataclass
class _WordBoundary:
    """A precise point in time where a word has just finished speaking."""

    time: float  # seconds — the word-end timestamp
    word: str  # the word that just finished (for debug logging)


class WordBoundaryAligner:
    """Snaps RoughCutSegment boundaries to low-energy points in the audio.

    This prevents the audio from being sliced mid-syllable which produces
    audible clicks / jarring cuts.  The approach:

    1. Build a flat list of *word-end* times from the transcript.
    2. For every segment boundary (start and end) in the active RoughCutModel,
       find the closest word-end time within ``tolerance`` seconds as a
       *candidate*.
    3. If audio is available, extract a small PCM window around the candidate
       and snap to the frame with minimum RMS energy — this is the natural
       pause between words.
    4. After snapping, repair adjacent VALID segments so they don't overlap
       or leave micro-gaps.
    """

    def __init__(self, tolerance: float = WORD_BOUNDARY_TOLERANCE):
        self.tolerance = tolerance

    async def align(self, video_asset: VideoAssetModel) -> VideoAssetModel:
        """Snap segment boundaries in-place and return the mutated asset."""
        # Choose the cut we want to operate on — human edit takes priority.
        cut: RoughCutModel | None = (
            video_asset.rough_cut_human or video_asset.rough_cut_ai
        )
        if cut is None:
            logger.warning(
                f"VideoAsset '{video_asset.name}' has no rough cut yet; skipping alignment."
            )
            return video_asset

        # Idempotency guard — don't double-snap.
        if cut.aligned:
            logger.debug(
                f"VideoAsset '{video_asset.name}' is already aligned; skipping."
            )
            return video_asset

        if video_asset.transcript is None:
            logger.warning(
                f"VideoAsset '{video_asset.name}' has no transcript; cannot align to word "
                "boundaries. Skipping."
            )
            return video_asset

        # --- Build list of word-end boundaries ---
        boundaries = self._build_word_boundaries(video_asset)
        if not boundaries:
            logger.warning(
                f"No word boundaries found for '{video_asset.name}'; skipping."
            )
            return video_asset

        logger.debug(
            f"Aligning '{video_asset.name}': {len(boundaries)} word boundaries, "
            f"tolerance={self.tolerance}s"
        )

        # --- Determine audio source ---
        audio_source = video_asset.audio_path or video_asset.path

        # --- Pass 1: find word-boundary candidates for each segment edge ---
        # Map each VALID segment start/end → nearest word-boundary time
        snap_candidates: dict[float, float] = {}  # segment_time → word_boundary_time
        for seg in cut.segments:
            if seg.status != CutStatus.VALID:
                continue
            for t in (seg.start, seg.end):
                if t not in snap_candidates:
                    wb_time = self._nearest_word_boundary(t, boundaries)
                    if wb_time is not None:
                        snap_candidates[t] = wb_time

        # --- Pass 2: build energy cache for the word-boundary candidates ---
        unique_wb_times = list(set(snap_candidates.values()))
        energy_cache = await self._build_energy_cache(audio_source, unique_wb_times)

        # --- Pass 3: snap each VALID segment's start and end ---
        snapped_start = 0
        snapped_end = 0
        for seg in cut.segments:
            if seg.status != CutStatus.VALID:
                continue

            new_start = self._snap_with_energy(seg.start, snap_candidates, energy_cache)
            new_end = self._snap_with_energy(seg.end, snap_candidates, energy_cache)

            # Safety: ensure start < end after snapping
            if new_start >= new_end:
                logger.debug(
                    f"  Snap would invert segment [{seg.start:.3f}, {seg.end:.3f}] "
                    f"→ [{new_start:.3f}, {new_end:.3f}]; keeping original."
                )
                continue

            if new_start != seg.start:
                snapped_start += 1
                logger.debug(
                    f"  Segment start {seg.start:.3f}s → {new_start:.3f}s "
                    f"(delta={new_start - seg.start:+.3f}s)"
                )
            if new_end != seg.end:
                snapped_end += 1
                logger.debug(
                    f"  Segment end   {seg.end:.3f}s → {new_end:.3f}s "
                    f"(delta={new_end - seg.end:+.3f}s)"
                )

            seg.start = new_start
            seg.end = new_end

        # --- Repair adjacent VALID segments (no overlaps / micro-gaps) ---
        self._repair_adjacent_segments(cut)

        # Mark as aligned so we don't process again
        cut.aligned = True

        logger.info(
            f"WordBoundaryAligner: '{video_asset.name}' — "
            f"snapped {snapped_start} start(s) and {snapped_end} end(s)"
        )
        return video_asset

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    def _build_word_boundaries(
        self, video_asset: VideoAssetModel
    ) -> list[_WordBoundary]:
        """Build a sorted list of word-boundary times from the transcript.

        Includes both word-start and word-end times so that segment starts
        can snap to the beginning of a word and segment ends can snap to
        the end of a word.
        """
        transcript = video_asset.transcript
        if transcript is None:
            return []

        boundaries: list[_WordBoundary] = []

        for seg in transcript.segments:
            words = seg.words
            start_times = seg.word_start_times

            if not words or not start_times:
                continue

            for word_idx, (word, word_start) in enumerate(zip(words, start_times)):
                # Word-start boundary — good snap point for segment starts
                boundaries.append(_WordBoundary(time=word_start, word=f">{word}"))

                # Word-end = start of the next word in this segment,
                # or the segment's `end` for the last word.
                if word_idx + 1 < len(start_times):
                    word_end = start_times[word_idx + 1]
                else:
                    word_end = seg.end

                # Word-end boundary — good snap point for segment ends
                boundaries.append(_WordBoundary(time=word_end, word=f"{word}<"))

        # Sort chronologically (usually already sorted but be safe)
        boundaries.sort(key=lambda b: b.time)
        return boundaries

    def _nearest_word_boundary(
        self, t: float, boundaries: list[_WordBoundary]
    ) -> float | None:
        """Find the nearest word-end boundary within tolerance.

        Returns None if none found.
        Uses binary search for efficiency, then checks neighbours.
        """
        import bisect

        # boundaries is sorted by .time — use bisect to find insertion point
        times = [b.time for b in boundaries]
        idx = bisect.bisect_left(times, t)

        best_dist = float("inf")
        best_time = t

        # Check the boundary at idx and idx-1 (the two closest)
        for candidate_idx in (idx - 1, idx, idx + 1):
            if 0 <= candidate_idx < len(boundaries):
                dist = abs(boundaries[candidate_idx].time - t)
                if dist < best_dist:
                    best_dist = dist
                    best_time = boundaries[candidate_idx].time

        if best_dist > self.tolerance:
            return None
        return best_time

    def _snap_with_energy(
        self,
        t: float,
        snap_candidates: dict[float, float],
        energy_cache: dict[float, float | None] | None,
    ) -> float:
        """Snap segment edge *t* to the best cut point.

        1. Look up the pre-computed word-boundary candidate for *t*.
        2. If energy data is available for that candidate, snap to the
           minimum-energy point instead.
        3. Fall back to the word boundary or original time.
        """
        candidate = snap_candidates.get(t)
        if candidate is None:
            return t  # No word boundary within tolerance

        # Try waveform-based refinement
        if energy_cache and candidate in energy_cache:
            min_energy_time = energy_cache[candidate]
            if min_energy_time is not None:
                logger.debug(
                    f"  Waveform snap: boundary {candidate:.3f}s "
                    f"→ min-energy at {min_energy_time:.3f}s"
                )
                return min_energy_time

        return candidate

    async def _build_energy_cache(
        self,
        audio_path: str,
        candidate_times: list[float],
    ) -> dict[float, float | None] | None:
        """For each candidate time, find the minimum-energy point nearby.

        Returns a dict mapping candidate_time → best_snap_time, or None if
        audio extraction fails.
        """
        if not candidate_times:
            return None

        # Run energy analysis concurrently for all candidates
        results = await asyncio.gather(
            *(self._find_min_energy_point(audio_path, t) for t in candidate_times)
        )

        cache: dict[float, float | None] = {}
        for t, min_e_time in zip(candidate_times, results):
            cache[t] = min_e_time

        return cache if cache else None

    async def _find_min_energy_point(
        self, audio_path: str, center_time: float
    ) -> float | None:
        """Extract a small PCM window around *center_time* and return the
        time of minimum RMS energy.

        Uses ffmpeg to extract raw s16le PCM samples for a window of
        ±WAVEFORM_ANALYSIS_WINDOW seconds around the center.
        """
        window = WAVEFORM_ANALYSIS_WINDOW
        start = max(0.0, center_time - window)
        duration = window * 2

        cmd = [
            "ffmpeg",
            "-v",
            "error",
            "-ss",
            f"{start:.6f}",
            "-t",
            f"{duration:.6f}",
            "-i",
            audio_path,
            "-ac",
            "1",  # mono
            "-ar",
            str(WAVEFORM_SAMPLE_RATE),
            "-f",
            "s16le",  # raw 16-bit signed little-endian
            "-acodec",
            "pcm_s16le",
            "pipe:1",
        ]

        try:
            proc = await asyncio.create_subprocess_exec(
                *cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            stdout, stderr = await proc.communicate()
            if proc.returncode != 0 or not stdout:
                return None

            # Parse s16le samples
            n_samples = len(stdout) // 2
            if n_samples == 0:
                return None

            samples = struct.unpack(f"<{n_samples}h", stdout[: n_samples * 2])

            # Compute RMS energy in small frames (e.g., 5ms frames)
            frame_size = max(1, int(WAVEFORM_SAMPLE_RATE * 0.005))
            min_rms = float("inf")
            min_rms_frame = 0

            for i in range(0, n_samples - frame_size + 1, frame_size):
                frame = samples[i : i + frame_size]
                rms = math.sqrt(sum(s * s for s in frame) / len(frame)) / 32768.0
                if rms < min_rms:
                    min_rms = rms
                    min_rms_frame = i

            # Convert frame index back to absolute time
            min_time = start + (min_rms_frame / WAVEFORM_SAMPLE_RATE)

            # Only snap if the minimum is low enough (actual silence/pause)
            if min_rms <= SILENCE_ENERGY_THRESHOLD:
                return min_time

            # Energy didn't drop enough — no good snap point found
            return None

        except Exception as e:
            logger.debug(f"Waveform analysis failed at {center_time:.3f}s: {e}")
            return None

    def _repair_adjacent_segments(self, cut: RoughCutModel) -> None:
        """Fix overlaps and micro-gaps between consecutive VALID segments.

        After snapping, adjacent segments may overlap (end > next_start) or
        have tiny gaps.  This pass:
        - Clamps overlaps: set earlier segment's end = later segment's start
          (always defer to the later segment to avoid cutting into its first word)
        - Leaves intentional gaps (silence between segments) untouched
        - Removes SILENCE segments that now overlap with VALID segments
        """
        valid_segments = [s for s in cut.segments if s.status == CutStatus.VALID]
        if len(valid_segments) < 2:
            return

        # Sort by start time
        valid_segments.sort(key=lambda s: s.start)

        for i in range(len(valid_segments) - 1):
            curr = valid_segments[i]
            nxt = valid_segments[i + 1]

            if curr.end > nxt.start:
                # Overlap — clamp the earlier segment's end to the later's start
                # This preserves the beginning of each segment (where the word starts)
                logger.debug(
                    f"  Repair overlap: "
                    f"[{curr.start:.3f}, {curr.end:.3f}] ↔ "
                    f"[{nxt.start:.3f}, {nxt.end:.3f}] "
                    f"→ clamping to {nxt.start:.3f}s"
                )
                curr.end = nxt.start

        # Remove SILENCE/INVALID segments that now overlap with VALID segments
        # and ensure no segment has start >= end
        valid_ranges = [(s.start, s.end) for s in valid_segments]
        to_remove = []
        for seg in cut.segments:
            # Remove zero-duration or inverted segments
            if seg.start >= seg.end:
                to_remove.append(seg)
                continue
            if seg.status in (CutStatus.SILENCE, CutStatus.INVALID):
                # Check if this segment overlaps with any VALID segment
                for vs, ve in valid_ranges:
                    if seg.start < ve and seg.end > vs:
                        to_remove.append(seg)
                        break

        for seg in to_remove:
            if seg in cut.segments:
                cut.segments.remove(seg)


async def align_project(video_asset: VideoAssetModel, **kwargs) -> VideoAssetModel:
    """Convenience function: create aligner and run it on a single VideoAsset."""
    return await WordBoundaryAligner(**kwargs).align(video_asset)
