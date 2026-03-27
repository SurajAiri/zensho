"""In-memory project store.

Simple dict-backed singleton that the routers use for CRUD.
Data lives only in memory — lost on restart (fine for development).
"""

from app.models.project import ProjectModel


class ProjectStore:
    def __init__(self) -> None:
        self._projects: dict[str, ProjectModel] = {}

    async def save(self, project: ProjectModel) -> None:
        self._projects[project.id] = project

    def get(self, project_id: str) -> ProjectModel | None:
        return self._projects.get(project_id)

    def list_all(self) -> list[ProjectModel]:
        return list(self._projects.values())

    async def delete(self, project_id: str) -> bool:
        return self._projects.pop(project_id, None) is not None


# Module-level singleton
store = ProjectStore()
