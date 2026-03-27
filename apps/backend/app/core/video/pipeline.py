# Rough Cut Pipeline
# 1. extract audio from video (done)
# 2. transcribe audio to get transcript with timestamps (done)
# 3. use transcript to generate rough cut segments with LLM (done)
# 4. format segments, (done)
# - if continuous segment and same status merge them into one,
# - if empty segment, ignore it
# 5. (optional) human review of rough cut segments [not in pipeline]
# 6. Pre-Export Processing: aligns the words ending with audio waveform to cut,
#  so that we can cut at word boundaries instead of cutting in the middle of a word [not in pipeline] # noqa: E501

import os

from loguru import logger
from ordered_enum import OrderedEnum

from app.core.audio import extract_audio, transcribe_audio
from app.core.rough_cut_ai import ScriptRoughCutEditor
from app.models import VideoAssetModel, VideoStatus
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


async def video_rough_cut_pipeline(video_asset: VideoAssetModel, project_id: str):
    outdir = f"{OUTPUT_DIR}/{project_id}"
    os.makedirs(
        outdir,
        exist_ok=True,
    )
    video_status: RoughCutPipelineStatus = _calculate_progress(video_asset)
    logger.info(
        f"Rough cut pipeline status for video '{video_asset.id}': {video_status}"
    )

    if (
        video_status == RoughCutPipelineStatus.NOT_STARTED
        or video_asset.transcript is None
    ):
        # 1. extract audio from video (for transcription only — audio_path
        #    on the model is reserved for user-supplied enhanced audio)
        video_asset.status = VideoStatus.PREPROCESSING
        audio_path = await extract_audio(video_asset.path, out_dir=outdir)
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
            video_asset.transcript, video_type=video_asset.type
        )
        video_asset.rough_cut_ai = rough_cut
        logger.debug(
            f"Generated rough cut for video '{video_asset.id}' "
            f"with {len(rough_cut.segments)} segments"
        )
    video_asset.status = VideoStatus.COMPLETED
    logger.info(f"Rough cut pipeline completed for video '{video_asset.id}'")
