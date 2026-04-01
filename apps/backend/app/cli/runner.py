"""
CLI pipeline runner.

Handles video discovery, project creation/loading, pipeline execution,
and export orchestration — all scoped to a single directory.

NOTE: This module is a thin CLI wrapper. The actual video processing logic
lives in ``core.video.pipeline.video_rough_cut_pipeline`` — this module
simply calls it and handles CLI-specific concerns (progress display,
project save after each video, etc.).
"""

import os
import sys
import time

from loguru import logger

from app.core.export import (
    DaVinciResolveExporter,
    PreviewExporter,
    VideoExporter,
    align_project,
    export_project_visualization,
)
from app.core.video.pipeline import video_rough_cut_pipeline
from app.models import (
    ExportInfo,
    ExportStatus,
    ExportType,
    ProjectModel,
    ProjectStatus,
    VideoAssetModel,
    VideoStatus,
)
from app.models.rough_cut import CutStatus
from app.utils.constants import CACHE_DIR_PATH

VIDEO_EXTENSIONS = {
    ".mp4",
    ".mov",
    ".avi",
    ".mkv",
    ".webm",
    ".mxf",
    ".mts",
    ".m4v",
}

PROJECT_FILE = "project.json"


# --------------------------------------------------------------------------- #
# Project I/O                                                                  #
# --------------------------------------------------------------------------- #


def discover_videos(directory: str) -> list[str]:
    """Return absolute paths of video files in *directory*, sorted by name."""
    videos = []
    for entry in os.scandir(directory):
        if entry.is_file():
            ext = os.path.splitext(entry.name)[1].lower()
            if ext in VIDEO_EXTENSIONS:
                videos.append(os.path.abspath(entry.path))
    return sorted(videos, key=lambda p: os.path.basename(p).lower())


def load_project(directory: str) -> ProjectModel | None:
    """Load project.json from *directory*; returns ``None`` if missing."""
    path = os.path.join(directory, PROJECT_FILE)
    if not os.path.exists(path):
        return None
    try:
        with open(path) as f:
            return ProjectModel.model_validate_json(f.read())
    except Exception as e:
        logger.warning(f"Failed to load {PROJECT_FILE}: {e}")
        return None


def save_project(project: ProjectModel, directory: str):
    """Persist project state to *directory*/project.json."""
    path = os.path.join(directory, PROJECT_FILE)
    with open(path, "w") as f:
        f.write(project.model_dump_json(indent=2))


# --------------------------------------------------------------------------- #
# Process command                                                              #
# --------------------------------------------------------------------------- #


async def process_directory(
    directory: str, force: bool = False, model: str | None = None
):
    """Discover videos, create/load project, and run the full pipeline."""
    directory = os.path.abspath(directory)

    if not os.path.isdir(directory):
        logger.error(f"Directory does not exist: {directory}")
        sys.exit(1)

    # ---- 1. Discover videos ------------------------------------------------
    video_paths = discover_videos(directory)
    if not video_paths:
        logger.error(f"No video files found in: {directory}")
        logger.info(f"Supported formats: {', '.join(sorted(VIDEO_EXTENSIONS))}")
        sys.exit(1)

    logger.info(f"Directory: {directory}")
    logger.info(f"Found {len(video_paths)} video(s):")
    for i, vp in enumerate(video_paths, 1):
        logger.info(f"  {i}. {os.path.basename(vp)}")

    # ---- 2. Load or create project -----------------------------------------
    project = load_project(directory) if not force else None

    if project:
        logger.info(f"Loaded existing project: {project.name} (id: {project.id})")

        # Add any newly discovered videos
        existing_paths = {v.path for v in project.videos.values()}
        new_paths = [p for p in video_paths if p not in existing_paths]
        if new_paths:
            logger.info(f"Found {len(new_paths)} new video(s)")
            for path in new_paths:
                video = await project.add_video_path(path)
                logger.info(f"  + Added: {video.name}")

        # Remove videos whose source files no longer exist on disk
        current_disk_paths = set(video_paths)
        for vid, v in list(project.videos.items()):
            if v.path not in current_disk_paths:
                logger.info(f"  - Removed (file missing): {v.name}")
                project.remove_video(vid)  # Also invalidates exports

        # Ensure order matches current sorted filenames
        path_to_id = {v.path: vid for vid, v in project.videos.items()}
        ordered_ids = [path_to_id[vp] for vp in video_paths if vp in path_to_id]
        project.video_orders = ordered_ids
    else:
        project_name = os.path.basename(directory)
        project = ProjectModel.new(name=project_name)
        logger.info(f"Created new project: {project_name}")
        for path in video_paths:
            video = await project.add_video_path(path)
            logger.info(f"  + Added: {video.name}")

    save_project(project, directory)

    # ---- 3. Run pipeline per video -----------------------------------------
    cache_dir = str(CACHE_DIR_PATH)
    os.makedirs(cache_dir, exist_ok=True)

    videos = project.get_enabled_videos_in_order
    total = len(videos)
    processed = 0
    skipped = 0
    failed = 0
    start_time = time.time()

    for idx, video in enumerate(videos, 1):
        # Skip already completed (unless forcing)
        if video.status == VideoStatus.COMPLETED and not force:
            logger.info(f"[{idx}/{total}] Skipping '{video.name}' (already processed)")
            skipped += 1
            continue

        # Reset failed videos for retry
        if video.status == VideoStatus.FAILED and not force:
            logger.info(f"[{idx}/{total}] Retrying previously failed '{video.name}'...")

        logger.info(f"[{idx}/{total}] Processing '{video.name}'...")
        video_start = time.time()

        try:
            await video_rough_cut_pipeline(video, cache_dir=cache_dir, model=model)
            elapsed = time.time() - video_start
            processed += 1
            logger.info(f"[{idx}/{total}] Completed '{video.name}' ({elapsed:.1f}s)")
        except Exception as e:
            elapsed = time.time() - video_start
            failed += 1
            logger.error(f"[{idx}/{total}] FAILED '{video.name}' ({elapsed:.1f}s): {e}")
            # video.status and video.error_message already set by pipeline

        # Save after each video so progress survives crashes
        save_project(project, directory)

    # Determine final project status
    if failed > 0 and processed == 0:
        project.status = ProjectStatus.FAILED
        project.error_message = f"{failed} video(s) failed to process"
    elif failed > 0:
        project.status = ProjectStatus.COMPLETED  # partial success
        project.error_message = f"{failed} video(s) failed, {processed} succeeded"
    else:
        project.status = ProjectStatus.COMPLETED
        project.error_message = None

    save_project(project, directory)

    total_time = time.time() - start_time
    logger.info("")
    logger.info("Processing complete!")
    logger.info(
        f"  Processed: {processed} | Skipped: {skipped} | "
        f"Failed: {failed} | Total: {total}"
    )
    logger.info(f"  Time: {total_time:.1f}s")
    logger.info(f"  Project saved: {os.path.join(directory, PROJECT_FILE)}")


# --------------------------------------------------------------------------- #
# Export command                                                               #
# --------------------------------------------------------------------------- #


async def export_project(directory: str, export_format: str, force: bool = False):
    """Export the project in the given format."""
    directory = os.path.abspath(directory)

    project = load_project(directory)
    if project is None:
        logger.error(f"No project found in: {directory}")
        logger.info("Run 'process' first to create and process a project.")
        sys.exit(1)

    # Check all videos are processed
    unprocessed = [
        v for v in project.get_enabled_videos_in_order if v.status != VideoStatus.COMPLETED
    ]
    if unprocessed:
        for v in unprocessed:
            status_info = v.status.value
            if v.status == VideoStatus.FAILED and v.error_message:
                status_info += f" ({v.error_message})"
            logger.warning(f"  Not ready: {v.name} [{status_info}]")
        logger.error("Some videos are not yet processed. Run 'process' first.")
        sys.exit(1)

    export_type = ExportType(export_format)

    # Check for existing export
    if not force:
        info = project.exports.get(export_type.value)
        if info and info.status == ExportStatus.COMPLETED and info.output_path:
            if os.path.exists(info.output_path):
                logger.info(f"Export already exists: {info.output_path}")
                logger.info("Use --force to re-export.")
                return

    # Pre-process: align word boundaries
    logger.info("Pre-processing: aligning word boundaries...")
    for video in project.get_enabled_videos_in_order:
        await align_project(video)

    # Select exporter — output goes to the user's directory
    exporters = {
        ExportType.PREVIEW: lambda: PreviewExporter(out_dir=directory),
        ExportType.FINAL: lambda: VideoExporter(out_dir=directory),
        ExportType.DAVINCI: lambda: DaVinciResolveExporter(out_dir=directory),
    }

    exporter = exporters[export_type]()
    logger.info(f"Starting {export_format} export...")
    start_time = time.time()

    try:
        output_path = await exporter.export(project)
        elapsed = time.time() - start_time

        project.exports[export_type.value] = ExportInfo(
            export_type=export_type,
            status=ExportStatus.COMPLETED,
            output_path=output_path,
        )
        save_project(project, directory)

        logger.info(f"Export complete! ({elapsed:.1f}s)")
        logger.info(f"  Output: {output_path}")

        # Also generate rough cut visualization
        try:
            viz_path = export_project_visualization(
                project.get_enabled_videos_in_order, directory, project.name
            )
            logger.info(f"  Visualization: {viz_path}")
        except Exception as viz_err:
            logger.warning(f"Could not generate visualization: {viz_err}")
    except Exception as e:
        project.exports[export_type.value] = ExportInfo(
            export_type=export_type,
            status=ExportStatus.FAILED,
            error=str(e),
        )
        save_project(project, directory)
        logger.error(f"Export failed: {e}")
        sys.exit(1)


# --------------------------------------------------------------------------- #
# Run command (process + export)                                               #
# --------------------------------------------------------------------------- #


async def run_project(
    directory: str,
    export_format: str = "davinci",
    force: bool = False,
    model: str | None = None,
):
    """One-step command: process all videos then export.

    Intelligently skips already-completed work:
    - Videos already processed are not re-processed (unless --force)
    - If the export is already fresh and output file exists, it is not re-exported
    - If videos changed (added/removed/reordered) or rough cuts changed,
      exports are automatically invalidated and will be re-generated
    """
    # Step 1: Process all videos (handles new/deleted files, skips completed)
    await process_directory(directory, force=force, model=model)

    # Step 2: Export (skips if already fresh)
    await export_project(directory, export_format=export_format, force=force)


# --------------------------------------------------------------------------- #
# Status command                                                               #
# --------------------------------------------------------------------------- #


def show_status(directory: str):
    """Display project status for a directory."""
    directory = os.path.abspath(directory)

    project = load_project(directory)
    if project is None:
        print(f"No project found in: {directory}")
        return

    print(f"\n{'=' * 60}")
    print(f"  Project: {project.name}")
    print(f"  ID:      {project.id}")
    print(f"  Status:  {project.status.value}")
    if project.error_message:
        print(f"  Error:   {project.error_message}")
    print(f"  Videos:  {len(project.videos)}")
    print(f"{'=' * 60}")

    for idx, video in enumerate(project.get_videos_in_order, 1):
        status_icon = {
            VideoStatus.QUEUED: "o",
            VideoStatus.PREPROCESSING: "~",
            VideoStatus.TRANSCRIBING: "~",
            VideoStatus.ROUGH_CUTTING: "~",
            VideoStatus.COMPLETED: "*",
            VideoStatus.FAILED: "x",
        }.get(video.status, "?")

        segments_info = ""
        cut = video.rough_cut_human or video.rough_cut_ai
        if cut:
            valid = sum(1 for s in cut.segments if s.status == CutStatus.VALID)
            total_segs = len(cut.segments)
            segments_info = f" | {valid}/{total_segs} valid segments"

        duration_info = f" | {video.duration:.1f}s" if video.duration else ""
        error_info = ""
        if video.status == VideoStatus.FAILED and video.error_message:
            error_info = f" | Error: {video.error_message[:80]}"

        print(
            f"  {idx}. [{status_icon}] {video.name} "
            f"[{video.status.value}]{duration_info}{segments_info}{error_info}"
        )

    if project.exports:
        print("\n  Exports:")
        for key, info in project.exports.items():
            status_sym = {
                ExportStatus.PROCESSING: "~",
                ExportStatus.COMPLETED: "*",
                ExportStatus.FAILED: "x",
            }.get(info.status, "?")
            path_info = f" -> {info.output_path}" if info.output_path else ""
            error_info = f" | Error: {info.error}" if info.error else ""
            print(f"    [{status_sym}] {key}{path_info}{error_info}")

    print()
