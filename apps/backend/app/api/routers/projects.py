from fastapi import APIRouter, BackgroundTasks, HTTPException
from loguru import logger

from app.api.schemas import (
    CreateProjectRequest,
    ExportStatusInfo,
    ProjectStatusResponse,
    UpdateProjectRequest,
    VideoStatusInfo,
)
from app.api.store import store
from app.core.video.pipeline import video_rough_cut_pipeline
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
    projects = store.list_all()
    return [
        {
            "id": p.id,
            "name": p.name,
            "description": p.description,
            "status": p.status.value,
            "video_count": len(p.videos),
            "created_at": p.created_at,
            "updated_at": p.updated_at,
        }
        for p in projects
    ]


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


@router.get("/{project_id}/status")
async def get_project_status(project_id: str) -> ProjectStatusResponse:
    """Return live status of project, all videos, and initiated exports.

    For videos the status is read directly from each VideoAssetModel.
    For exports only initiated exports are shown (not-yet-triggered exports
    are omitted). Completed exports include a download URL.
    """
    project = store.get(project_id)
    if not project:
        raise HTTPException(404, "Project not found")

    video_statuses = [
        VideoStatusInfo(
            video_id=va.id,
            name=va.name,
            status=va.status.value,
            error_message=va.error_message,
            enabled=va.enabled,
        )
        for va in project.get_videos_in_order
    ]

    export_statuses = []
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

    def _compute_project_status(p: ProjectModel) -> str:
        # 1. Processing exports take precedence
        if any(e.status == ExportStatus.PROCESSING for e in p.exports.values()):
            return ProjectStatus.IN_PROGRESS.value
            
        videos = p.get_enabled_videos_in_order
        if not videos:
            # Fall back to saved status if there are no enabled videos
            return p.status.value if p.status in (ProjectStatus.CREATED, ProjectStatus.QUEUED) else ProjectStatus.CREATED.value

        statuses = [v.status for v in videos]
        if any(s == VideoStatus.FAILED for s in statuses):
            return ProjectStatus.FAILED.value
        if any(s in (VideoStatus.PREPROCESSING, VideoStatus.TRANSCRIBING, VideoStatus.ROUGH_CUTTING) for s in statuses):
            return ProjectStatus.PROCESSING_VIDEOS.value
        if any(s == VideoStatus.QUEUED for s in statuses):
            return ProjectStatus.QUEUED.value
        if all(s == VideoStatus.COMPLETED for s in statuses):
            return ProjectStatus.COMPLETED.value
            
        return p.status.value

    current_status = _compute_project_status(project)

    return ProjectStatusResponse(
        project_id=project.id,
        project_name=project.name,
        project_status=current_status,
        videos=video_statuses,
        exports=export_statuses,
        created_at=project.created_at,
        updated_at=project.updated_at,
    )


# --------------------------------------------------------------------------- #
# Process all videos in the project
# --------------------------------------------------------------------------- #


async def _process_all_videos_task(project_id: str, model: str | None = None, force_type: str | None = None):
    project = store.get(project_id)
    if not project:
        return
    project.status = ProjectStatus.PROCESSING_VIDEOS
    project.error_message = None
    await store.save(project)

    failed_count = 0
    processed_count = 0

    for video in project.get_enabled_videos_in_order:
        if force_type == "all":
            video.transcript = None
            video.rough_cut_ai = None
            video.rough_cut_human = None
            video.status = VideoStatus.QUEUED
        elif force_type == "rough_cut":
            video.rough_cut_ai = None
            video.rough_cut_human = None

        if video.status != VideoStatus.COMPLETED or force_type:
            try:
                await video_rough_cut_pipeline(video, project_id, model=model)
                processed_count += 1
            except Exception as e:
                logger.error(f"Processing failed for video {video.id}: {e}")
                failed_count += 1
            finally:
                await store.save(project)

    if failed_count > 0 and processed_count == 0:
        project.status = ProjectStatus.FAILED
        project.error_message = f"{failed_count} video(s) failed to process"
    elif failed_count > 0:
        project.status = ProjectStatus.COMPLETED
        project.error_message = (
            f"{failed_count} video(s) failed, {processed_count} succeeded"
        )
    else:
        project.status = ProjectStatus.COMPLETED
        project.error_message = None
    await store.save(project)


@router.post("/{project_id}/process", status_code=202)
async def process_project(
    project_id: str, bg: BackgroundTasks, model: str | None = None, force_type: str | None = None
):
    project = store.get(project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    if not project.videos:
        raise HTTPException(400, "Project has no videos to process")
    bg.add_task(_process_all_videos_task, project_id, model, force_type)
    return {"message": "Processing started for all unprocessed videos"}
