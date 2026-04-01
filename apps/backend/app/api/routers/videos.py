import os

from fastapi import APIRouter, BackgroundTasks, HTTPException
from loguru import logger

from app.api.schemas import (
    AddVideoRequest,
    BulkUpdateSegmentsRequest,
    ReorderVideosRequest,
    UpdateSegmentRequest,
    UpdateVideoRequest,
)
from app.api.store import store
from app.core.video.pipeline import video_rough_cut_pipeline
from app.models.rough_cut import CutStatus, RoughCutSegment
from app.models.video import VideoType

router = APIRouter(prefix="/api/projects/{project_id}/videos", tags=["videos"])


# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #


def _get_project_or_404(project_id: str):
    project = store.get(project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    return project


def _get_video_or_404(project_id: str, video_id: str):
    project = _get_project_or_404(project_id)
    video = project.get_video(video_id)
    if not video:
        raise HTTPException(404, "Video not found")
    return project, video


# --------------------------------------------------------------------------- #
# Video CRUD & ordering  (fixed paths FIRST to avoid /{video_id} conflicts)
# --------------------------------------------------------------------------- #


@router.post("", status_code=201)
async def add_video(project_id: str, req: AddVideoRequest):
    project = _get_project_or_404(project_id)
    if not os.path.exists(req.path):
        raise HTTPException(400, f"Video file not found: {req.path}")
    video = await project.add_video_path(req.path, req.order)
    await store.save(project)
    return video


@router.put("/order")
async def reorder_videos(project_id: str, req: ReorderVideosRequest):
    project = _get_project_or_404(project_id)
    try:
        project.reorder_videos(req.video_ids)
    except ValueError as e:
        raise HTTPException(400, str(e))
    await store.save(project)
    return {"video_orders": project.video_orders}


# --------------------------------------------------------------------------- #
# Parameterised paths
# --------------------------------------------------------------------------- #


@router.get("/{video_id}")
async def get_video(project_id: str, video_id: str):
    _, video = _get_video_or_404(project_id, video_id)
    return video


@router.delete("/{video_id}", status_code=204)
async def remove_video(project_id: str, video_id: str):
    project = _get_project_or_404(project_id)
    removed = project.remove_video(video_id)
    if not removed:
        raise HTTPException(404, "Video not found")
    await store.save(project)


@router.put("/{video_id}")
@router.patch("/{video_id}")
async def update_video(project_id: str, video_id: str, req: UpdateVideoRequest):
    project, video = _get_video_or_404(project_id, video_id)
    if req.enabled is not None:
        video.enabled = req.enabled
        project.invalidate_exports()
    if req.type is not None:
        video.type = req.type
        project.invalidate_exports()
    await store.save(project)
    return video


# --------------------------------------------------------------------------- #
# Video processing (background)
# --------------------------------------------------------------------------- #


async def _process_video_task(project_id: str, video_id: str, model: str | None = None):
    project = store.get(project_id)
    if not project:
        return
    video = project.get_video(video_id)
    if not video:
        return
    try:
        await video_rough_cut_pipeline(video, project_id, model=model)
    except Exception as e:
        # video.status and video.error_message already set by pipeline
        logger.error(f"Processing failed for video {video_id}: {e}")
    finally:
        # Always save — both success and failure states need to be persisted
        await store.save(project)


@router.post("/{video_id}/process", status_code=202)
async def process_video(
    project_id: str,
    video_id: str,
    bg: BackgroundTasks,
    video_type: VideoType | None = None,
    model: str | None = None,
    force_type: str | None = None,
):
    project, video = _get_video_or_404(project_id, video_id)
    if video_type is not None:
        video.type = video_type
        
    if force_type == "all":
        video.transcript = None
        video.rough_cut_ai = None
        video.rough_cut_human = None
        video.status = VideoStatus.QUEUED
    elif force_type == "rough_cut":
        video.rough_cut_ai = None
        video.rough_cut_human = None

    bg.add_task(_process_video_task, project_id, video_id, model)
    await store.save(project)
    return {
        "message": "Processing started",
        "video_id": video_id,
        "status": video.status.value,
    }


# --------------------------------------------------------------------------- #
# Rough cut — read / edit / reset
# --------------------------------------------------------------------------- #


@router.get("/{video_id}/rough-cut")
async def get_rough_cut(project_id: str, video_id: str):
    _, video = _get_video_or_404(project_id, video_id)
    cut = video.rough_cut_human or video.rough_cut_ai
    if not cut:
        raise HTTPException(404, "No rough cut available. Process the video first.")
    return {
        "source": "human" if video.rough_cut_human else "ai",
        "rough_cut": cut,
    }


@router.put("/{video_id}/segments/bulk")
async def bulk_update_segments(
    project_id: str, video_id: str, req: BulkUpdateSegmentsRequest
):
    """Bulk edit segments' text, status, or word_statuses.
    
    On the first edit the AI rough cut is deep-copied into ``rough_cut_human``
    so the original AI result is never lost.
    """
    project, video = _get_video_or_404(project_id, video_id)

    if not video.rough_cut_ai:
        raise HTTPException(400, "No AI rough cut available. Process the video first.")

    # Lazily create the human copy
    if video.rough_cut_human is None:
        video.rough_cut_human = video.rough_cut_ai.model_copy(deep=True)
        
    # We will build a flat list of words with their current targeted statuses
    class WordMeta:
        def __init__(self, word: str, start: float, status: CutStatus):
            self.word = word
            self.start = start
            self.status = status

    # 1. First, apply updates conceptually to the segments
    for update in req.updates:
        if update.segment_idx < 0 or update.segment_idx >= len(video.rough_cut_human.segments):
            raise HTTPException(
                400,
                f"Segment index {update.segment_idx} out of range "
                f"(0–{len(video.rough_cut_human.segments) - 1})",
            )
            
        segment = video.rough_cut_human.segments[update.segment_idx]
        
        # Simple text update
        if update.text is not None:
            segment.text = update.text
            
        # Status update (applied to whole segment)
        if update.status is not None:
            segment.status = update.status
            
            # If word_statuses wasn't explicitly provided, sync them conceptually
            if update.word_statuses is None:
                # We assume all words take the new segment status
                pass # handled below during flattening
                
        # Word-level statuses
        if update.word_statuses is not None:
            words = segment.text.split()
            if len(update.word_statuses) != len(words):
                raise HTTPException(
                    400,
                    f"Segment {update.segment_idx} has {len(words)} words, "
                    f"but received {len(update.word_statuses)} word_statuses.",
                )
            # Store the word statuses on the segment temporarily for the flattening pass
            setattr(segment, "_temp_word_statuses", update.word_statuses)

    # 2. Flatten into words with explicit statuses
    flat_words = []
    for segment in video.rough_cut_human.segments:
        if segment.status == CutStatus.SILENCE:
            flat_words.append(segment) # Keep silences as whole objects
            continue
            
        words = segment.text.split()
        temp_statuses = getattr(segment, "_temp_word_statuses", None)
        
        # If words length doesn't perfectly match word_start_times (shouldn't happen),
        # safely zip them
        for i, word in enumerate(words):
            start = segment.word_start_times[i] if i < len(segment.word_start_times) else segment.start
            status = temp_statuses[i] if temp_statuses else segment.status
            flat_words.append(WordMeta(word, start, status))

    # 3. Re-group into segments
    new_segments = []
    current_buffer = []
    current_status = None
    
    def _flush():
        if not current_buffer:
            return
        new_segments.append(
            RoughCutSegment(
                text=" ".join(w.word for w in current_buffer),
                start=current_buffer[0].start,
                # For end time, we approximate or use the segment's actual logic, 
                # but without lookahead we just use start + len for simplicity,
                # actually it's better to capture the last word's end if we had it.
                # Since we don't have word_end_times, we just use the original segment's end
                # if it's the last part. Wait, the video player only needs 'start' for jumping.
                end=current_buffer[-1].start + 0.1,  # fallback end time
                word_start_times=[w.start for w in current_buffer],
                status=current_status,
            )
        )
        
    for item in flat_words:
        if isinstance(item, RoughCutSegment): # It's a silence gap
            _flush()
            current_buffer = []
            new_segments.append(item)
            current_status = None
        else:
            if not current_buffer:
                current_status = item.status
            elif item.status != current_status:
                _flush()
                current_buffer = []
                current_status = item.status
                
            current_buffer.append(item)
            
    _flush()
    
    # Optional: Fix up the 'end' times of the new segments to perfectly match the next segment's start
    # minus a small margin, so duration logic works if needed.
    for i in range(len(new_segments) - 1):
        if hasattr(new_segments[i], "end"):
            new_segments[i].end = new_segments[i+1].start

    video.rough_cut_human.segments = new_segments

    # Reset alignment so preprocessor re-snaps boundaries on next export
    video.rough_cut_human.aligned = False
    project.invalidate_exports()
    await store.save(project)
    
    return {"message": "Segments processed and regrouped successfully"}


@router.put("/{video_id}/segments/{segment_idx}")
async def update_segment(
    project_id: str, video_id: str, segment_idx: int, req: UpdateSegmentRequest
):
    """Edit a segment's text or status.

    On the first edit the AI rough cut is deep-copied into ``rough_cut_human``
    so the original AI result is never lost.
    """
    project, video = _get_video_or_404(project_id, video_id)

    if not video.rough_cut_ai:
        raise HTTPException(400, "No AI rough cut available. Process the video first.")

    # Lazily create the human copy
    if video.rough_cut_human is None:
        video.rough_cut_human = video.rough_cut_ai.model_copy(deep=True)

    if segment_idx < 0 or segment_idx >= len(video.rough_cut_human.segments):
        raise HTTPException(
            400,
            f"Segment index {segment_idx} out of range "
            f"(0–{len(video.rough_cut_human.segments) - 1})",
        )

    segment = video.rough_cut_human.segments[segment_idx]
    if req.text is not None:
        segment.text = req.text
    if req.status is not None:
        segment.status = req.status

    # Reset alignment so preprocessor re-snaps boundaries on next export
    video.rough_cut_human.aligned = False
    project.invalidate_exports()
    await store.save(project)
    return segment


@router.post("/{video_id}/rough-cut/reset")
async def reset_human_edits(project_id: str, video_id: str):
    """Clear ``rough_cut_human`` so export falls back to the original AI cut."""
    project, video = _get_video_or_404(project_id, video_id)
    if video.rough_cut_human is None:
        return {"message": "No human edits to reset"}
    video.rough_cut_human = None
    # Reset alignment on AI cut so preprocessor re-snaps on next export
    if video.rough_cut_ai is not None:
        video.rough_cut_ai.aligned = False
    project.invalidate_exports()
    await store.save(project)
    return {"message": "Human edits reset successfully"}
