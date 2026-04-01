import asyncio
import os
import shutil
from datetime import datetime, timezone

from loguru import logger

from app.models import ProjectModel
from app.utils.constants import OUTPUT_DIR


class ProjectStore:
    """In-memory project store backed by JSON files on disk.

    Projects are lazily loaded: only fetched from disk when requested
    and not already in the in-memory cache.
    """

    def __init__(self, base_dir: str = OUTPUT_DIR):
        self.base_dir = base_dir
        self._projects: dict[str, ProjectModel] = {}
        self._lock = asyncio.Lock()

    def _load_from_disk(self, project_id: str) -> ProjectModel | None:
        """Try to load a single project from disk by ID."""
        project_file = os.path.join(self.base_dir, project_id, "project.json")
        if not os.path.exists(project_file):
            return None
        try:
            with open(project_file) as f:
                project = ProjectModel.model_validate_json(f.read())
            self._projects[project.id] = project
            logger.info(f"Lazy-loaded project '{project.name}' ({project.id})")
            return project
        except Exception as e:
            logger.warning(f"Failed to load project from {project_file}: {e}")
            return None

    def _delete_project_from_disk(self, project_id: str):
        """Delete project directory and all contents from disk recursively."""
        project_dir = os.path.join(self.base_dir, project_id)
        if os.path.exists(project_dir):
            try:
                # shutil.rmtree deletes the directory and everything inside it
                shutil.rmtree(project_dir)
                logger.info(f"Deleted project directory from disk: {project_dir}")
            except Exception as e:
                logger.warning(f"Failed to delete project directory {project_dir}: {e}")
        else:
            logger.warning(f"Project directory not found for deletion: {project_dir}")

    async def save(self, project: ProjectModel):
        """Persist project to disk and update in-memory cache."""
        async with self._lock:
            project.updated_at = datetime.now(timezone.utc)
            out_dir = os.path.join(self.base_dir, project.id)
            os.makedirs(out_dir, exist_ok=True)
            path = os.path.join(out_dir, "project.json")
            with open(path, "w") as f:
                f.write(project.model_dump_json(indent=2))
            self._projects[project.id] = project

    def get(self, project_id: str) -> ProjectModel | None:
        """Return project from cache, or lazy-load from disk if not cached."""
        project = self._projects.get(project_id)
        if project is not None:
            return project
        return self._load_from_disk(project_id)

    def list_all(self) -> list[ProjectModel]:
        """List all projects by scanning the output directory.

        Projects already in memory are returned from cache; others are
        loaded on the fly.
        """
        if not os.path.exists(self.base_dir):
            return []
        for entry in os.scandir(self.base_dir):
            if not entry.is_dir():
                continue
            if entry.name not in self._projects:
                project_file = os.path.join(entry.path, "project.json")
                if os.path.exists(project_file):
                    self._load_from_disk(entry.name)
        return list(self._projects.values())

    async def delete(self, project_id: str) -> bool:
        async with self._lock:
            if self._projects.pop(project_id, None) is not None:
                self._delete_project_from_disk(project_id)
                return True
        return False


store = ProjectStore()
