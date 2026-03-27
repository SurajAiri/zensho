from app.models import TranscriptModel
from app.provider.transcribe import DeepgramTranscriber


def transcribe_audio(audio_path: str) -> TranscriptModel:
    transcriber = DeepgramTranscriber()
    return transcriber.transcribe(audio_path)

    # For now, return a dummy transcript until we implement the actual transcriber


#     trans = "transcript.json"
#     with open(trans, "r") as f:
#         return TranscriptModel.model_validate_json(f.read())


# if __name__ == "__main__":
#     transcript = transcribe_audio("artifacts/video/s1-5-limitation-v1.opus")
#     print(transcript)
