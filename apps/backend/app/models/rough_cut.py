from enum import Enum
from typing import Any

from pydantic import BaseModel


class CutStatus(Enum):
    VALID = "valid"
    INVALID = "invalid"
    SILENCE = "silence"


class RoughCutSegment(BaseModel):
    text: str
    start: float
    end: float
    word_start_times: list[float]
    status: CutStatus


class RoughCutModel(BaseModel):
    segments: list[RoughCutSegment]
    duration: float
    aligned: bool = False  # True after WordBoundaryAligner has processed this cut
    extras: Any = None  # anything metadata or extras RoughCutEditor wants to store
