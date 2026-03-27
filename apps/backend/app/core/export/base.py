from abc import ABC, abstractmethod

from app.models import ProjectModel


class BaseExporter(ABC):
    def __init__(self, out_dir: str | None = None):
        self.out_dir = out_dir

    @abstractmethod
    async def export(self, project: ProjectModel) -> str:
        """Export the project and return the primary output file path."""
        pass
