from datetime import datetime

from pydantic import BaseModel

from app.models.rough_cut import CutStatus
from app.models.video import VideoType


class CreateProjectRequest(BaseModel):
    name: str
    description: str | None = None


class UpdateProjectRequest(BaseModel):
    name: str | None = None
    description: str | None = None


class AddVideoRequest(BaseModel):
    path: str
    order: int | None = None


class ReorderVideosRequest(BaseModel):
    video_ids: list[str]


class UpdateSegmentRequest(BaseModel):
    text: str | None = None
    status: CutStatus | None = None


class UpdateVideoRequest(BaseModel):
    enabled: bool | None = None
    type: VideoType | None = None


class BulkUpdateSegmentItem(BaseModel):
    segment_idx: int
    text: str | None = None
    status: CutStatus | None = None
    word_statuses: list[CutStatus] | None = None


class BulkUpdateSegmentsRequest(BaseModel):
    updates: list[BulkUpdateSegmentItem]


class ExportResponse(BaseModel):
    output_path: str | None = None
    message: str
    download_url: str | None = None


class VideoStatusInfo(BaseModel):
    video_id: str
    name: str
    status: str
    error_message: str | None = None
    enabled: bool = True
    queue_position: int | None = None  # 0-based position in the pending queue; None if not queued


class ExportStatusInfo(BaseModel):
    export_type: str
    status: str
    output_path: str | None = None
    download_url: str | None = None
    error: str | None = None


class ProjectStatusResponse(BaseModel):
    project_id: str
    project_name: str
    project_status: str
    videos: list[VideoStatusInfo]
    exports: list[ExportStatusInfo]
    created_at: datetime
    updated_at: datetime
