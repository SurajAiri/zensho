import os
from pathlib import Path

ZENSHO_ENV_MODE = os.environ.get("ZENSHO_ENV_MODE", "PROD")
print(f"Running in {ZENSHO_ENV_MODE} mode")
IS_DEV = (
    ZENSHO_ENV_MODE == "DEV"
)  # whether we're in development mode (enables extra logging, etc.)

APP_NAME = "Zensho"
APP_VERSION = "0.2.5"

# Unified working directory — all app state lives here (both CLI and API)
WORKING_DIR = Path("artifacts/workspace") if IS_DEV else Path.home() / ".zensho"
# WORKING_DIR = Path.home() / ".zensho"
CACHE_DIR_PATH = WORKING_DIR / "cache"
ENV_FILE_PATH = WORKING_DIR / ".env"
CONFIG_FILE_PATH = WORKING_DIR / "config.json"
OUTPUT_DIR = str(WORKING_DIR / "output")  # used by API store, pipeline, exporters

# Backward-compatible aliases for CLI code
CLI_WORKING_DIR = WORKING_DIR
CLI_CACHE_DIR = CACHE_DIR_PATH
CLI_ENV_FILE = ENV_FILE_PATH

ROUGH_CUT_SILENCE_THRESHOLD = 0.3  # seconds

# Pre-processing / export
WORD_BOUNDARY_TOLERANCE = 0.5  # seconds — max distance to snap a cut to a word boundary
PREVIEW_SCALE = 720  # height in pixels for low-quality preview export
PREVIEW_CRF = 35  # ffmpeg CRF for preview (lower = better quality, higher = faster)
FINAL_CRF = 18  # ffmpeg CRF for final high-quality export

# Export padding (natural breathing room at start/end of exported video)
EXPORT_HEAD_PAD = 0.15  # seconds of extra content before the first word
EXPORT_TAIL_PAD = 0.15  # seconds of extra content after the last word

# Waveform analysis (for WordBoundaryAligner)
WAVEFORM_ANALYSIS_WINDOW = (
    0.15  # seconds — window around candidate boundary for energy scan
)
WAVEFORM_SAMPLE_RATE = (
    16000  # Hz — sample rate for PCM extraction (low = fast, sufficient for energy)
)
SILENCE_ENERGY_THRESHOLD = 0.02  # RMS below this is considered silence (normalised 0–1)
