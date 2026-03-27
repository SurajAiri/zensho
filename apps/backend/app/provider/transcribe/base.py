from abc import ABC, abstractmethod

from app.models import TranscriptModel


class BaseTranscriber(ABC):
    @abstractmethod
    def transcribe(self, audio_path: str) -> "TranscriptModel":
        pass

    @abstractmethod
    def _debug_transcript(self, response) -> "TranscriptModel":
        pass
