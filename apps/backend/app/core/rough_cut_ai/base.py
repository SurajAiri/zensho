from abc import ABC, abstractmethod

from app.models.rough_cut import RoughCutModel
from app.models.transcribe import TranscriptModel
from app.models.video import VideoType


class BaseFinalCutEditor(ABC):
    @abstractmethod
    async def edit(
        self,
        transcript: TranscriptModel,
        video_type: VideoType = VideoType.FACECAM,
    ) -> RoughCutModel:
        # use encoder to encode the transcript then get the prompt and then use llm to get the response and then parse the response to get the final cut model # noqa: E501
        pass

    @abstractmethod
    def get_prompt(
        self,
        transcript: TranscriptModel,
        video_type: VideoType = VideoType.FACECAM,
    ) -> str:
        # this method will be used to get the prompt for the llm based on the transcript and the encoding of the transcript # noqa: E501
        pass

    @abstractmethod
    def _encode(self, transcript: TranscriptModel) -> str:
        # this method will be used to encode the transcript into a format that can be fed into the llm for better understanding of the transcript and to help the llm identify the bad takes and fillers more accurately # noqa: E501
        pass
