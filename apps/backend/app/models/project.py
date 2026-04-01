from datetime import datetime, timezone
from enum import Enum
from uuid import uuid4

from loguru import logger
from pydantic import BaseModel, Field

from app.models.video import VideoAssetModel


class ExportStatus(Enum):
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"


class ExportType(Enum):
    PREVIEW = "preview"
    FINAL = "final"
    DAVINCI = "davinci"


class ExportInfo(BaseModel):
    export_type: ExportType
    status: ExportStatus = ExportStatus.PROCESSING
    output_path: str | None = None
    error: str | None = None


class ProjectStatus(Enum):
    CREATED = "created"
    QUEUED = "queued"
    PROCESSING_VIDEOS = "processing_videos"
    IN_PROGRESS = "in_progress"  # project level progress, like export in progress, etc.
    COMPLETED = "completed"
    FAILED = "failed"


# ---------------------------------------------------------------------------
# Project Model
# ---------------------------------------------------------------------------


class ProjectModel(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid4()))
    name: str
    description: str | None = None
    video_orders: list[str] = []  # List of video asset IDs in the order they appear
    videos: dict[
        str, VideoAssetModel
    ] = {}  # Mapping of video asset ID to VideoAssetModel
    status: ProjectStatus = ProjectStatus.CREATED
    error_message: str | None = None  # populated when status == FAILED
    exports: dict[str, ExportInfo] = {}  # keyed by ExportType.value
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    @classmethod
    def new(cls, name: str, description: str | None = None) -> "ProjectModel":
        return cls(name=name, description=description)

    async def add_video_path(self, path: str, order: int | None = None):
        """Create a VideoAsset, probe fps/duration, and add it."""
        video = await VideoAssetModel.from_path(path)
        self.add_video(video, order)
        return video

    def add_video(self, video: VideoAssetModel, order: int | None = None):
        self.videos[video.id] = video
        if order is not None:
            self.video_orders.insert(order, video.id)
        else:
            self.video_orders.append(video.id)
        self.invalidate_exports()

    def get_video(self, video_id: str) -> VideoAssetModel | None:
        return self.videos.get(video_id)

    def remove_video(self, video_id: str) -> VideoAssetModel | None:
        video = self.videos.pop(video_id, None)
        if video is not None:
            self.video_orders = [vid for vid in self.video_orders if vid != video_id]
            self.invalidate_exports()
        return video

    def reorder_videos(self, video_ids: list[str]):
        """Replace video_orders with the given list.

        All current video IDs must appear exactly once.
        """
        current_ids = set(self.videos.keys())
        new_ids = set(video_ids)
        if len(video_ids) != len(new_ids):
            raise ValueError("Duplicate video IDs in order list")
        if new_ids != current_ids:
            missing = current_ids - new_ids
            extra = new_ids - current_ids
            parts = []
            if missing:
                parts.append(f"missing: {missing}")
            if extra:
                parts.append(f"unknown: {extra}")
            raise ValueError(f"Video order mismatch: {', '.join(parts)}")
        self.video_orders = video_ids
        self.invalidate_exports()

    def invalidate_exports(self):
        """Clear all exports and reset alignment flags.

        Called when video list, order, or rough cuts change so that the
        preprocessor re-snaps boundaries on the next export.
        """
        if self.exports:
            logger.debug("Invalidating stale exports due to project content change.")
            self.exports.clear()
        # Reset aligned flag on all rough cuts so preprocessor re-runs
        for va in self.videos.values():
            if va.rough_cut_ai is not None:
                va.rough_cut_ai.aligned = False
            if va.rough_cut_human is not None:
                va.rough_cut_human.aligned = False

    @property
    def get_videos_in_order(self) -> list[VideoAssetModel]:
        return [self.videos[vid] for vid in self.video_orders if vid in self.videos]

    @property
    def get_enabled_videos_in_order(self) -> list[VideoAssetModel]:
        return [
            self.videos[vid]
            for vid in self.video_orders
            if vid in self.videos and self.videos[vid].enabled
        ]
