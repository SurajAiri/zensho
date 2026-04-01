"""
Preview Exporter
================
Produces a low-quality, fast-to-encode MP4 preview of the edited project.

The preview uses an ffmpeg concat filtergraph which handles:
- Multiple input files with different codecs / FPS
- Segment trimming (trim + atrim filters)
- Re-encoding to a common output spec

Output spec (fast preview)
--------------------------
* Video: H.264, -preset ultrafast, -crf 35, scaled to 720p height (width auto)
* Audio: AAC, 128 kbps, 44100 Hz, stereo
* Container: MP4

Usage::

    exporter = PreviewExporter()
    out_path = await exporter.export(project)
"""

import asyncio
import os

from loguru import logger

from app.core.export.base import BaseExporter
from app.models import ProjectModel, VideoAssetModel
from app.models.rough_cut import CutStatus, RoughCutSegment
from app.utils.constants import OUTPUT_DIR, PREVIEW_CRF, PREVIEW_SCALE


class PreviewExporter(BaseExporter):
    """Export a fast, low-quality preview MP4 of the project's VALID segments."""

    async def export(self, project: ProjectModel) -> str:
        return await _run_ffmpeg_export(
            project,
            out_filename="preview.mp4",
            video_opts=[
                "-vf",
                f"scale=-2:{PREVIEW_SCALE}",
                "-c:v",
                "libx264",
                "-preset",
                "ultrafast",
                "-crf",
                str(PREVIEW_CRF),
            ],
            audio_opts=[
                "-c:a",
                "aac",
                "-b:a",
                "128k",
                "-ar",
                "44100",
                "-ac",
                "2",
            ],
            label="Preview",
            out_dir=self.out_dir,
        )


# --------------------------------------------------------------------------- #
# Shared ffmpeg implementation                                                  #
# --------------------------------------------------------------------------- #


async def _run_ffmpeg_export(
    project: ProjectModel,
    out_filename: str,
    video_opts: list[str],
    audio_opts: list[str],
    label: str = "Export",
    out_dir: str | None = None,
) -> str:
    """Build and run an ffmpeg concat-filter command.

    Strategy
    --------
    We use ffmpeg's `-filter_complex` concat approach:
    1. Each *valid* segment becomes a `trim` (video) + `atrim` (audio) pair
       for its input file.
    2. All trimmed stream pairs are fed into a single `concat` filter.
    3. The joined stream is encoded to the output spec.

    This avoids the concat demuxer's restriction of needing identical codecs
    and works seamlessly across multiple input files with different FPS.
    """
    videos_in_order = project.get_enabled_videos_in_order

    # Collect (VideoAsset, segment) pairs in timeline order
    valid_segs: list[tuple[VideoAssetModel, RoughCutSegment]] = []
    for va in videos_in_order:
        cut = va.rough_cut_human or va.rough_cut_ai
        if cut is None:
            logger.warning(f"'{va.name}' has no rough cut; skipping.")
            continue
        valid = sorted(
            [s for s in cut.segments if s.status == CutStatus.VALID],
            key=lambda s: s.start,
        )
        valid_segs.extend((va, s) for s in valid)

    if not valid_segs:
        raise ValueError(
            "No VALID segments found in the project. Run the rough-cut pipeline first."
        )

    # ------------------------------------------------------------------ #
    # Build ffmpeg input list and filter_complex string                   #
    # ------------------------------------------------------------------ #

    # Deduplicate input paths and track which ffmpeg input index each maps to.
    # For audio: use audio_path if set, otherwise the video file.
    input_path_to_idx: dict[str, int] = {}
    input_paths: list[str] = []

    def _get_or_add_input(path: str) -> int:
        abspath = os.path.abspath(path)
        if abspath not in input_path_to_idx:
            input_path_to_idx[abspath] = len(input_paths)
            input_paths.append(abspath)
        return input_path_to_idx[abspath]

    filter_parts: list[str] = []
    v_labels: list[str] = []
    a_labels: list[str] = []

    for seg_idx, (va, seg) in enumerate(valid_segs):
        vid_input_idx = _get_or_add_input(va.path)
        aud_input_idx = _get_or_add_input(va.audio_path if va.audio_path else va.path)

        v_label = f"v{seg_idx}"
        a_label = f"a{seg_idx}"

        # Video trim
        filter_parts.append(
            f"[{vid_input_idx}:v]"
            f"trim=start={seg.start:.6f}:end={seg.end:.6f},"
            f"setpts=PTS-STARTPTS"
            f"[{v_label}]"
        )
        # Audio trim
        filter_parts.append(
            f"[{aud_input_idx}:a]"
            f"atrim=start={seg.start:.6f}:end={seg.end:.6f},"
            f"asetpts=PTS-STARTPTS"
            f"[{a_label}]"
        )

        v_labels.append(f"[{v_label}]")
        a_labels.append(f"[{a_label}]")

    n = len(valid_segs)
    # concat expects interleaved inputs: [v0][a0][v1][a1]...[vN][aN]
    concat_inputs = "".join(v + a for v, a in zip(v_labels, a_labels))
    filter_parts.append(f"{concat_inputs}concat=n={n}:v=1:a=1[outv][outa]")
    filter_complex = ";".join(filter_parts)

    # ------------------------------------------------------------------ #
    # Assemble ffmpeg command                                             #
    # ------------------------------------------------------------------ #
    if out_dir is None:
        out_dir = os.path.join(OUTPUT_DIR, project.id)
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, out_filename)

    cmd: list[str] = ["ffmpeg", "-y"]
    for p in input_paths:
        cmd += ["-i", p]

    cmd += [
        "-filter_complex",
        filter_complex,
        "-map",
        "[outv]",
        "-map",
        "[outa]",
    ]
    cmd += video_opts
    cmd += audio_opts
    cmd.append(out_path)

    logger.info(f"🎬 Starting {label} export → {out_path}")
    logger.debug(f"ffmpeg command: {' '.join(cmd)}")

    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    stdout, stderr = await proc.communicate()

    if proc.returncode != 0:
        raise RuntimeError(
            f"ffmpeg {label} export failed (code {proc.returncode}):\n"
            + stderr.decode()
        )

    logger.info(f"✅ {label} export complete → {out_path}")
    return out_path
