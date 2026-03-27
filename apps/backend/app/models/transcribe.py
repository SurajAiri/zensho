from enum import Enum

from pydantic import BaseModel


class TranscriptSegment(BaseModel):
    text: str
    start: float
    end: float
    words: list[str]
    word_start_times: list[float]


class TranscriptModel(BaseModel):
    transcript: str
    segments: list[TranscriptSegment]
    duration: float
    language: str = "en"
