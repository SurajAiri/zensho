"""
Video Exporter
==============
Produces a high-quality, full-resolution MP4 of the edited project.
This export is slower than the preview but produces broadcast-grade output.

Output spec (high quality)
--------------------------
* Video: H.264, -preset slow, -crf 18, original resolution
* Audio: AAC, 320 kbps, 48000 Hz, stereo
  - If video_asset.audio_path is set, the enhanced audio file is used
    for that video's segments instead of the original track.
* Container: MP4

Usage::

    exporter = VideoExporter()
    out_path = await exporter.export(project)
"""

from app.core.export.base import BaseExporter
from app.core.export.preview import _run_ffmpeg_export
from app.models import ProjectModel
from app.utils.constants import FINAL_CRF


class VideoExporter(BaseExporter):
    """Export a high-quality final MP4 of the project's VALID segments.

    Uses the same ffmpeg concat filtergraph as PreviewExporter but with
    significantly higher quality settings and original resolution.

    The `audio_path` on each VideoAssetModel is respected — if it points to
    an enhanced audio file that file is used as the audio source for
    segments from that video.
    """

    async def export(self, project: ProjectModel) -> str:
        return await _run_ffmpeg_export(
            project,
            out_filename="final.mp4",
            video_opts=[
                "-c:v",
                "libx264",
                "-preset",
                "slow",
                "-crf",
                str(FINAL_CRF),
            ],
            audio_opts=[
                "-c:a",
                "aac",
                "-b:a",
                "320k",
                "-ar",
                "48000",
                "-ac",
                "2",
            ],
            label="Final",
            out_dir=self.out_dir,
        )
