import os

from fastapi import APIRouter, BackgroundTasks, HTTPException
from fastapi.responses import FileResponse
from loguru import logger

from app.api.schemas import ExportResponse
from app.api.store import store
from app.core.export import (
    DaVinciResolveExporter,
    PreviewExporter,
    VideoExporter,
)
from app.core.export.preprocessor import align_project
from app.models import ExportInfo, ExportStatus, ExportType

router = APIRouter(prefix="/api/projects/{project_id}/export", tags=["export"])


async def _preprocess(project):
    """Snap segment boundaries to word edges before any export."""
    for video in project.get_enabled_videos_in_order:
        await align_project(video)


async def _run_export_task(project_id: str, export_type: ExportType, exporter):
    """Background task: run an export and update the project metadata."""
    project = store.get(project_id)
    if not project:
        return
    try:
        await _preprocess(project)
        path = await exporter.export(project)
        project.exports[export_type.value] = ExportInfo(
            export_type=export_type,
            status=ExportStatus.COMPLETED,
            output_path=path,
        )
    except Exception as e:
        logger.error(f"{export_type.value} export failed for {project_id}: {e}")
        project.exports[export_type.value] = ExportInfo(
            export_type=export_type,
            status=ExportStatus.FAILED,
            error=str(e),
        )
    await store.save(project)


def _check_existing_export(project, export_type: ExportType) -> ExportResponse | None:
    """If export already exists, return status/download info instead of re-running."""
    info = project.exports.get(export_type.value)
    if info is None:
        return None

    if info.status == ExportStatus.PROCESSING:
        return ExportResponse(
            message=f"{export_type.value} export is already processing",
        )
    if info.status == ExportStatus.COMPLETED and info.output_path:
        return ExportResponse(
            output_path=info.output_path,
            message=f"{export_type.value} export already completed",
            download_url=f"/api/projects/{project.id}/export/{export_type.value}/download",
        )
    # FAILED — allow retry
    return None


@router.post("/preview", status_code=202)
async def export_preview(project_id: str, bg: BackgroundTasks) -> ExportResponse:
    project = store.get(project_id)
    if not project:
        raise HTTPException(404, "Project not found")

    existing = _check_existing_export(project, ExportType.PREVIEW)
    if existing:
        return existing

    project.exports[ExportType.PREVIEW.value] = ExportInfo(
        export_type=ExportType.PREVIEW,
        status=ExportStatus.PROCESSING,
    )
    await store.save(project)
    bg.add_task(_run_export_task, project_id, ExportType.PREVIEW, PreviewExporter())
    return ExportResponse(message="Preview export started")


@router.post("/final", status_code=202)
async def export_final(project_id: str, bg: BackgroundTasks) -> ExportResponse:
    project = store.get(project_id)
    if not project:
        raise HTTPException(404, "Project not found")

    existing = _check_existing_export(project, ExportType.FINAL)
    if existing:
        return existing

    project.exports[ExportType.FINAL.value] = ExportInfo(
        export_type=ExportType.FINAL,
        status=ExportStatus.PROCESSING,
    )
    await store.save(project)
    bg.add_task(_run_export_task, project_id, ExportType.FINAL, VideoExporter())
    return ExportResponse(message="Final export started")


@router.post("/davinci", status_code=202)
async def export_davinci(project_id: str, bg: BackgroundTasks) -> ExportResponse:
    project = store.get(project_id)
    if not project:
        raise HTTPException(404, "Project not found")

    existing = _check_existing_export(project, ExportType.DAVINCI)
    if existing:
        return existing

    project.exports[ExportType.DAVINCI.value] = ExportInfo(
        export_type=ExportType.DAVINCI,
        status=ExportStatus.PROCESSING,
    )
    await store.save(project)
    bg.add_task(
        _run_export_task,
        project_id,
        ExportType.DAVINCI,
        DaVinciResolveExporter(),
    )
    return ExportResponse(message="DaVinci Resolve export started")


@router.get("/{export_type}/download")
async def download_export(project_id: str, export_type: str):
    project = store.get(project_id)
    if not project:
        raise HTTPException(404, "Project not found")

    info = project.exports.get(export_type)
    if not info:
        raise HTTPException(404, "Export not found or not initiated")

    if info.status == ExportStatus.PROCESSING:
        raise HTTPException(409, "Export is still processing")
    if info.status == ExportStatus.FAILED:
        raise HTTPException(500, f"Export failed: {info.error}")

    if not info.output_path or not os.path.exists(info.output_path):
        raise HTTPException(404, "Export file not found on disk")

    return FileResponse(
        info.output_path,
        filename=os.path.basename(info.output_path),
        media_type="application/octet-stream",
    )
