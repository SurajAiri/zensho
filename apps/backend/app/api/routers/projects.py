from fastapi import APIRouter, HTTPException
from loguru import logger

from app.api.processing_queue import processing_queue
from app.api.schemas import (
    CreateProjectRequest,
    ExportStatusInfo,
    ProjectStatusResponse,
    UpdateProjectRequest,
    VideoStatusInfo,
)
from app.api.store import store
from app.core.export.resolver import resolve_timeline
from app.models import (
    ExportStatus,
    ProjectModel,
    ProjectStatus,
)
from app.models.video import VideoStatus

router = APIRouter(prefix="/api/projects", tags=["projects"])


# --------------------------------------------------------------------------- #
# CRUD
# --------------------------------------------------------------------------- #


@router.post("", status_code=201)
async def create_project(req: CreateProjectRequest):
    project = ProjectModel(name=req.name, description=req.description)
    await store.save(project)
    return project


@router.get("")
async def list_projects():
    """List all projects with live-computed status.

    The ``status`` field reflects the real-time state:
      - ``processing_videos``  — one or more videos are queued/being processed
      - ``failed_assets``      — no active processing but some enabled videos
                                 have failed (display-only, not a stored status)
      - (stored ProjectStatus) — otherwise
    """
    projects = store.list_all()
    result = []
    for p in projects:
        all_video_ids = list(p.videos.keys())

        # Count videos that are active in the queue right now
        active_count = sum(
            1
            for vid in all_video_ids
            if processing_queue.is_queued(vid) or processing_queue.is_processing(vid)
        )

        # Count enabled videos that have failed and are NOT being reprocessed
        failed_count = sum(
            1
            for v in p.get_enabled_videos_in_order
            if v.status == VideoStatus.FAILED
            and not processing_queue.is_queued(v.id)
            and not processing_queue.is_processing(v.id)
        )

        # Compute the display status (priority order)
        if active_count > 0:
            display_status = ProjectStatus.PROCESSING_VIDEOS.value
        elif failed_count > 0:
            display_status = "failed_assets"  # display-only sentinel
        else:
            display_status = p.status.value

        result.append(
            {
                "id": p.id,
                "name": p.name,
                "description": p.description,
                "status": display_status,
                "video_count": len(p.videos),
                "processing_count": active_count,
                "failed_count": failed_count,
                "created_at": p.created_at,
                "updated_at": p.updated_at,
            }
        )
    return result


@router.get("/{project_id}")
async def get_project(project_id: str):
    project = store.get(project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    return project


@router.put("/{project_id}")
async def update_project(project_id: str, req: UpdateProjectRequest):
    project = store.get(project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    if req.name is not None:
        project.name = req.name
    if req.description is not None:
        project.description = req.description
    await store.save(project)
    return project


@router.delete("/{project_id}", status_code=204)
async def delete_project(project_id: str):
    deleted = await store.delete(project_id)
    if not deleted:
        raise HTTPException(404, "Project not found")


# --------------------------------------------------------------------------- #
# Status polling
# --------------------------------------------------------------------------- #


def _resolve_video_status(video_id: str, stored_status: VideoStatus) -> tuple[str, int | None]:
    """
    Return the (display_status, queue_position) for a video, overlaying
    live queue state over the stored VideoStatus.

    Priority:
      1. Currently being processed by the worker → use stored status (it
         will be PREPROCESSING / TRANSCRIBING / ROUGH_CUTTING).
      2. Waiting in the queue (pending) → "queued" + position.
      3. Otherwise → stored status value as-is.
    """
    if processing_queue.is_processing(video_id):
        # The worker is actively processing this video; show its real status
        return stored_status.value, None

    position = processing_queue.get_queue_position(video_id)
    if position is not None:
        # Sitting in queue, waiting for the worker
        return "queued", position

    # Not in queue — show the persisted status
    return stored_status.value, None


@router.get("/{project_id}/status")
async def get_project_status(project_id: str) -> ProjectStatusResponse:
    """Return live status of project, all videos, and initiated exports.

    For videos the status is overlaid with live queue state:
      - If a video is in the global processing queue → status = "queued"
      - If a video is being actively processed → real pipeline status
      - Otherwise → stored VideoStatus from the model

    For exports only initiated exports are shown. Completed exports
    include a download URL.
    """
    project = store.get(project_id)
    if not project:
        raise HTTPException(404, "Project not found")

    video_statuses: list[VideoStatusInfo] = []
    for va in project.get_videos_in_order:
        display_status, queue_position = _resolve_video_status(va.id, va.status)
        video_statuses.append(
            VideoStatusInfo(
                video_id=va.id,
                name=va.name,
                status=display_status,
                error_message=va.error_message,
                enabled=va.enabled,
                queue_position=queue_position,
            )
        )

    export_statuses: list[ExportStatusInfo] = []
    for key, info in project.exports.items():
        entry = ExportStatusInfo(
            export_type=info.export_type.value,
            status=info.status.value,
            output_path=info.output_path,
            error=info.error,
        )
        if info.status == ExportStatus.COMPLETED and info.output_path:
            entry.download_url = (
                f"/api/projects/{project_id}/export/{info.export_type.value}/download"
            )
        export_statuses.append(entry)

    current_status = _compute_project_status(project, video_statuses)

    return ProjectStatusResponse(
        project_id=project.id,
        project_name=project.name,
        project_status=current_status,
        videos=video_statuses,
        exports=export_statuses,
        created_at=project.created_at,
        updated_at=project.updated_at,
    )


def _compute_project_status(
    p: ProjectModel, video_statuses: list[VideoStatusInfo]
) -> str:
    """
    Compute the overall project status from live video statuses.

    Uses the already-resolved VideoStatusInfo list (with queue overlay
    applied) rather than querying queue state again.
    """
    # 1. Export in progress takes precedence
    if any(e.status == ExportStatus.PROCESSING for e in p.exports.values()):
        return ProjectStatus.IN_PROGRESS.value

    enabled_statuses = [vs.status for vs in video_statuses if vs.enabled]

    if not enabled_statuses:
        # No enabled videos — fall back to saved project status
        if p.status in (ProjectStatus.CREATED, ProjectStatus.QUEUED):
            return p.status.value
        return ProjectStatus.CREATED.value

    # Active processing states (ordered by priority)
    active_states = {
        VideoStatus.PREPROCESSING.value,
        VideoStatus.TRANSCRIBING.value,
        VideoStatus.ROUGH_CUTTING.value,
    }

    if any(s in active_states for s in enabled_statuses):
        return ProjectStatus.PROCESSING_VIDEOS.value

    if any(s == VideoStatus.QUEUED.value for s in enabled_statuses):
        return ProjectStatus.QUEUED.value

    if any(s == VideoStatus.FAILED.value for s in enabled_statuses):
        return ProjectStatus.FAILED.value

    if all(s == VideoStatus.COMPLETED.value for s in enabled_statuses):
        return ProjectStatus.COMPLETED.value

    # Mixed: some unprocessed, some completed — treat as created/in-progress
    return p.status.value


# --------------------------------------------------------------------------- #
# Process all enabled videos in the project
# --------------------------------------------------------------------------- #


@router.post("/{project_id}/process", status_code=202)
async def process_project(
    project_id: str,
    model: str | None = None,
    force_type: str | None = None,
):
    """
    Enqueue all enabled videos in the project for processing.

    Videos that are already queued or currently processing are
    re-queued (replacing their existing queue entry) so that the
    new force_type / model settings take effect.

    Only **enabled** videos are enqueued. Disabled videos are skipped.
    """
    project = store.get(project_id)
    if not project:
        raise HTTPException(404, "Project not found")

    enabled_videos = project.get_enabled_videos_in_order
    if not enabled_videos:
        raise HTTPException(400, "Project has no enabled videos to process")

    # Normalise force_type
    effective_force_type = None if force_type in (None, "normal") else force_type

    queued_ids: list[str] = []
    for video in enabled_videos:
        queue_position = await processing_queue.enqueue(
            project_id=project_id,
            video_id=video.id,
            model=model,
            force_type=effective_force_type,
        )
        queued_ids.append(video.id)
        logger.info(
            f"Enqueued video '{video.id}' (project={project_id}) "
            f"at queue position {queue_position}"
        )

    return {
        "message": f"Queued {len(queued_ids)} video(s) for processing",
        "queued_video_ids": queued_ids,
        "queue_depth": processing_queue.queue_depth,
    }


# --------------------------------------------------------------------------- #
# Resolved Timeline                                                            #
# --------------------------------------------------------------------------- #


@router.get("/{project_id}/resolved-timeline")
async def get_resolved_timeline(project_id: str, mode: str = "preview"):
    """Return the Resolved Timeline — the single source of truth.

    ``mode`` controls what gets included:
      - ``preview``  — only VALID clips + gaps + padding (for preview player / export)
      - ``full``     — ALL segments including invalid/silence (for timeline UI)
    """
    project = store.get(project_id)
    if not project:
        raise HTTPException(404, "Project not found")

    include_non_valid = mode == "full"
    apply_padding = mode != "full"  # don't pad in full/UI mode

    resolved = resolve_timeline(
        project,
        include_non_valid=include_non_valid,
        apply_padding=apply_padding,
    )
    return resolved


# --------------------------------------------------------------------------- #
# Timeline Edits CRUD                                                          #
# --------------------------------------------------------------------------- #


@router.get("/{project_id}/videos/{video_id}/timeline-edits")
async def get_timeline_edits(project_id: str, video_id: str):
    """Read timeline edits for a specific video."""
    project = store.get(project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    video = project.get_video(video_id)
    if not video:
        raise HTTPException(404, "Video not found")

    from app.models.timeline_edit import TimelineEditModel

    return video.timeline_edits or TimelineEditModel()


@router.put("/{project_id}/videos/{video_id}/timeline-edits")
async def update_timeline_edits(project_id: str, video_id: str, edits: dict):
    """Save timeline edits for a specific video."""
    project = store.get(project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    video = project.get_video(video_id)
    if not video:
        raise HTTPException(404, "Video not found")

    from app.models.timeline_edit import TimelineEditModel

    video.timeline_edits = TimelineEditModel(**edits)
    project.invalidate_exports()
    await store.save(project)
    return video.timeline_edits
