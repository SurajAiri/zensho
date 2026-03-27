"""Pydantic request / response schemas for the API layer."""

from pydantic import BaseModel

from app.models.rough_cut import CutStatus


# --------------------------------------------------------------------------- #
# Project requests
# --------------------------------------------------------------------------- #


class CreateProjectRequest(BaseModel):
    name: str
    description: str | None = None


class UpdateProjectRequest(BaseModel):
    name: str | None = None
    description: str | None = None


# --------------------------------------------------------------------------- #
# Video requests
# --------------------------------------------------------------------------- #


class AddVideoRequest(BaseModel):
    path: str
    order: int | None = None


class ReorderVideosRequest(BaseModel):
    video_ids: list[str]


class UpdateSegmentRequest(BaseModel):
    text: str | None = None
    status: CutStatus | None = None


# --------------------------------------------------------------------------- #
# Status / response schemas
# --------------------------------------------------------------------------- #


class VideoStatusInfo(BaseModel):
    video_id: str
    name: str
    status: str


class ExportStatusInfo(BaseModel):
    export_type: str
    status: str
    output_path: str | None = None
    error: str | None = None
    download_url: str | None = None


class ProjectStatusResponse(BaseModel):
    project_id: str
    project_name: str
    project_status: str
    videos: list[VideoStatusInfo] = []
    exports: list[ExportStatusInfo] = []


class ExportResponse(BaseModel):
    message: str
    output_path: str | None = None
    download_url: str | None = None
