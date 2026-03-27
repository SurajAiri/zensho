import os

from deepgram import DeepgramClient
from deepgram.listen.v1.media.types import MediaTranscribeResponse
from pydantic import TypeAdapter

from app.models.transcribe import TranscriptModel, TranscriptSegment

from .base import BaseTranscriber


class DeepgramTranscriber(BaseTranscriber):
    def __init__(self, api_key: str | None = None, model_name: str = "nova-3"):
        if api_key is None:
            api_key = os.getenv("DEEPGRAM_API_KEY")
        if api_key is None:
            raise ValueError(
                "Deepgram API key must be provided either as an argument "
                "or in the environment variable 'DEEPGRAM_API_KEY'"
            )

        self.client = DeepgramClient(api_key=api_key)
        self.model_name = model_name

    def transcribe(self, audio_path: str) -> TranscriptModel:
        with open(audio_path, "rb") as audio_file:
            response = self.client.listen.v1.media.transcribe_file(
                request=audio_file.read(), model=self.model_name
            )
            return self._format_transcript(response)

    def _format_transcript(self, response: MediaTranscribeResponse) -> TranscriptModel:
        inp = response.results.channels[0].alternatives[0]
        segments: list[TranscriptSegment] = []

        temp_start = 0.0
        prev_end = 0.0
        temp_words: list = []
        word_start_times: list = []

        for word in inp.words:
            if prev_end != word.start:
                temp = TranscriptSegment(
                    text=" ".join(temp_words),
                    start=temp_start,
                    end=prev_end,
                    words=temp_words,
                    word_start_times=word_start_times,
                )
                if len(temp_words) > 0:
                    segments.append(temp)

                # reset temp variables
                temp_start = word.start
                temp_words = [word.word]
                word_start_times = [word.start]

            else:
                temp_words.append(word.word)
                word_start_times.append(word.start)
            prev_end = word.end
        segments.append(
            TranscriptSegment(
                text=" ".join(temp_words),
                start=temp_start,
                end=prev_end,
                words=temp_words,
                word_start_times=word_start_times,
            )
        )
        return TranscriptModel(
            transcript=inp.transcript,
            segments=segments,
            duration=response.metadata.duration,
            language="en",
        )

    # todo: remove this function, only for debugging purposes
    def _debug_transcript(self, response) -> TranscriptModel:
        with open(response, "r") as f:
            import json

            data = json.load(f)
            adapter = TypeAdapter(MediaTranscribeResponse)
            response = adapter.validate_python(data)
            return self._format_transcript(response)
