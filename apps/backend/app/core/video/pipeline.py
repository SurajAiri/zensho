# Rough Cut Pipeline
# 1. extract audio from video (done)
# 2. transcribe audio to get transcript with timestamps (done)
# 3. use transcript to generate rough cut segments with LLM (done)
# 4. format segments, (done)
#    - if continuous segment and same status merge them into one,
#    - if empty segment, ignore it
# 5. (optional) human review of rough cut segments [not in pipeline]
# 6. Pre-Export Processing: aligns the words ending with audio waveform to cut,
#  so that we can cut at word boundaries instead of cutting in the middle of a word [not in pipeline] # noqa: E501

import os

from loguru import logger
from ordered_enum import OrderedEnum

from app.core.audio import extract_audio, transcribe_audio
from app.core.rough_cut import ScriptRoughCutEditor
from app.models import VideoAssetModel, VideoStatus
from app.models.rough_cut import CutStatus
from app.utils.constants import OUTPUT_DIR


class RoughCutPipelineStatus(OrderedEnum):
    NOT_STARTED = 0
    # AUDIO_EXTRACTED = "audio_extracted"
    TRANSCRIPT_GENERATED = 1
    ROUGH_CUT_GENERATED = 2
    COMPLETED = 3


def _calculate_progress(video_asset: VideoAssetModel) -> RoughCutPipelineStatus:
    if video_asset.rough_cut_ai is not None:
        return RoughCutPipelineStatus.COMPLETED
    if video_asset.transcript is not None:
        return RoughCutPipelineStatus.TRANSCRIPT_GENERATED
    return RoughCutPipelineStatus.NOT_STARTED


async def video_rough_cut_pipeline(
    video_asset: VideoAssetModel,
    project_id: str | None = None,
    cache_dir: str | None = None,
    model: str | None = None,
) -> None:
    """Run the full rough-cut pipeline for a single video.

    Steps: extract audio → transcribe → LLM rough cut.

    This is the **single source of truth** for the video processing pipeline.
    Both CLI and FastAPI call this function.

    Args:
        video_asset: The video to process (mutated in-place).
        project_id: Optional project ID for organizing output files.
        cache_dir: Directory for intermediate files (audio extractions).
                   Defaults to OUTPUT_DIR/<project_id> or OUTPUT_DIR.
        model: Optional LLM model override (litellm format, e.g.
               'groq/llama-3.3-70b-versatile'). If None, uses config default.
    """
    # Determine output directory for intermediate files
    if cache_dir is None:
        if project_id:
            cache_dir = os.path.join(OUTPUT_DIR, project_id)
        else:
            cache_dir = OUTPUT_DIR
    os.makedirs(cache_dir, exist_ok=True)

    # Clear any previous error state
    video_asset.error_message = None

    video_status = _calculate_progress(video_asset)
    logger.info(
        f"Rough cut pipeline status for video '{video_asset.id}': {video_status}"
    )

    try:
        if (
            video_status == RoughCutPipelineStatus.NOT_STARTED
            or video_asset.transcript is None
        ):
            # 1. extract audio from video (for transcription only — audio_path
            #    on the model is reserved for user-supplied enhanced audio)
            video_asset.status = VideoStatus.PREPROCESSING
            audio_path = await extract_audio(video_asset.path, out_dir=cache_dir)
            logger.debug(
                f"Extracted audio for video '{video_asset.id}' saved to: {audio_path}"
            )

            # 2. transcribe audio to get transcript with timestamps
            video_asset.status = VideoStatus.TRANSCRIBING
            transcript = transcribe_audio(audio_path)
            video_asset.transcript = transcript
            logger.debug(
                f"Generated transcript for video '{video_asset.id}' "
                f"with {len(transcript.segments)} segments"
            )

        if video_status <= RoughCutPipelineStatus.TRANSCRIPT_GENERATED:
            # 3. use transcript to generate rough cut segments with LLM
            video_asset.status = VideoStatus.ROUGH_CUTTING
            rough_cut_editor = ScriptRoughCutEditor()
            rough_cut = await rough_cut_editor.edit(
                video_asset.transcript, video_type=video_asset.type, model=model
            )
            video_asset.rough_cut_ai = rough_cut
            logger.debug(
                f"Generated rough cut for video '{video_asset.id}' "
                f"with {len(rough_cut.segments)} segments"
            )

        video_asset.status = VideoStatus.COMPLETED
        logger.info(f"Rough cut pipeline completed for video '{video_asset.id}'")

    except Exception as e:
        video_asset.status = VideoStatus.FAILED
        video_asset.error_message = str(e)
        logger.error(f"Rough cut pipeline FAILED for video '{video_asset.id}': {e}")
        raise  # Re-raise so callers can handle (CLI logs, API saves state)


def get_pipeline_summary(video_asset: VideoAssetModel) -> dict:
    """Return a summary dict useful for status display."""
    cut = video_asset.rough_cut_human or video_asset.rough_cut_ai
    valid_segments = 0
    total_segments = 0
    if cut:
        total_segments = len(cut.segments)
        valid_segments = sum(1 for s in cut.segments if s.status == CutStatus.VALID)

    return {
        "video_id": video_asset.id,
        "name": video_asset.name,
        "status": video_asset.status.value,
        "error_message": video_asset.error_message,
        "duration": video_asset.duration,
        "valid_segments": valid_segments,
        "total_segments": total_segments,
    }
