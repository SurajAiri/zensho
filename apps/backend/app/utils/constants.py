from pathlib import Path

APP_NAME = "ai-video-editor"
APP_VERSION = "0.2.1"

# CLI working directory — all CLI state lives here
CLI_WORKING_DIR = Path.home() / ".ai-video-editor"
CLI_CACHE_DIR = CLI_WORKING_DIR / "cache"
CLI_ENV_FILE = CLI_WORKING_DIR / ".env"

REQUIRED_API_KEYS = ["DEEPGRAM_API_KEY", "GROQ_API_KEY"]

ROUGH_CUT_SILENCE_THRESHOLD = 0.3  # seconds
OUTPUT_DIR = "artifacts/output"

# Pre-processing / export
WORD_BOUNDARY_TOLERANCE = 0.5  # seconds — max distance to snap a cut to a word boundary
PREVIEW_SCALE = 720  # height in pixels for low-quality preview export
PREVIEW_CRF = 35  # ffmpeg CRF for preview (lower = better quality, higher = faster)
FINAL_CRF = 18  # ffmpeg CRF for final high-quality export

# Waveform analysis (for WordBoundaryAligner)
WAVEFORM_ANALYSIS_WINDOW = (
    0.15  # seconds — window around candidate boundary for energy scan
)
WAVEFORM_SAMPLE_RATE = (
    16000  # Hz — sample rate for PCM extraction (low = fast, sufficient for energy)
)
SILENCE_ENERGY_THRESHOLD = 0.02  # RMS below this is considered silence (normalised 0–1)
