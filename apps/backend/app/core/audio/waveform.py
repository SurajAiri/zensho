"""
Audio Waveform Generator
========================
Generates a downsampled waveform peaks array from a video or audio file.
The peaks are cached to disk so repeated requests are instant.

Usage::

    peaks = await generate_waveform_peaks("/path/to/video.mp4", samples_per_second=20)
    # peaks is a list of floats in [0, 1], representing 20 peaks per second
"""

import asyncio
import hashlib
import json
import math
import os
import struct

from loguru import logger

from app.utils.constants import CACHE_DIR_PATH


WAVEFORM_CACHE_DIR = CACHE_DIR_PATH / "waveforms"


async def generate_waveform_peaks(
    path: str,
    samples_per_second: int = 20,
) -> list[float]:
    """Generate a high-resolution waveform peaks array from an audio or video file.

    Parameters
    ----------
    path:
        Absolute path to the audio or video file.
    samples_per_second:
        Number of peaks to produce for every second of audio (default 20, e.g. 50ms buckets).

    Returns
    -------
    list[float]
        Normalized RMS energy values in [0.0, 1.0], one per peak.
    """
    # --- Check cache ---
    cache_key = _cache_key(path, samples_per_second)
    cached = _read_cache(cache_key)
    if cached is not None:
        logger.debug(f"Waveform cache hit for '{path}' ({samples_per_second} peaks/sec)")
        return cached

    logger.debug(f"Generating waveform for '{path}' ({samples_per_second} peaks/sec)…")

    # --- Extract raw PCM via ffmpeg ---
    # Use 8000 Hz mono for fast extraction — sufficient for waveform visualization
    sample_rate = 8000
    cmd = [
        "ffmpeg",
        "-v", "error",
        "-i", path,
        "-ac", "1",           # mono
        "-ar", str(sample_rate),
        "-f", "s16le",        # raw 16-bit signed little-endian
        "-acodec", "pcm_s16le",
        "pipe:1",
    ]

    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await proc.communicate()

        if proc.returncode != 0 or not stdout:
            logger.warning(f"Waveform extraction failed for '{path}': {stderr.decode()}")
            return [0.0] * num_peaks

        # Parse s16le samples
        n_samples = len(stdout) // 2
        if n_samples == 0:
            return []

        samples = struct.unpack(f"<{n_samples}h", stdout[:n_samples * 2])

    except Exception as e:
        logger.warning(f"Waveform extraction error for '{path}': {e}")
        return []

    # --- Downsample into buckets ---
    # Fixed resolution: bucket_size in samples
    bucket_size = max(1, int(sample_rate / samples_per_second))
    num_peaks = math.ceil(n_samples / bucket_size)
    peaks: list[float] = []

    for i in range(num_peaks):
        start = i * bucket_size
        end = min(start + bucket_size, n_samples)
        if start >= n_samples:
            peaks.append(0.0)
            continue

        bucket = samples[start:end]
        # RMS energy for this bucket
        rms = math.sqrt(sum(s * s for s in bucket) / len(bucket)) / 32768.0
        peaks.append(rms)

    # Normalize to [0, 1] based on the maximum peak
    max_peak = max(peaks) if peaks else 1.0
    if max_peak > 0:
        peaks = [p / max_peak for p in peaks]

    # --- Cache result ---
    _write_cache(cache_key, peaks)

    logger.debug(f"Waveform generated: {len(peaks)} peaks, max_raw={max_peak:.4f}")
    return peaks


# --------------------------------------------------------------------------- #
# Cache helpers                                                                 #
# --------------------------------------------------------------------------- #


def _cache_key(path: str, samples_per_second: int) -> str:
    """Generate a stable cache key from the file path and resolution."""
    # Use file path + modification time + resolution for cache invalidation
    try:
        mtime = os.path.getmtime(path)
    except OSError:
        mtime = 0

    raw = f"{os.path.abspath(path)}:{mtime}:{samples_per_second}"
    return hashlib.sha256(raw.encode()).hexdigest()[:16]


def _read_cache(key: str) -> list[float] | None:
    """Read cached peaks from disk."""
    cache_path = WAVEFORM_CACHE_DIR / f"{key}.json"
    if not cache_path.exists():
        return None
    try:
        with open(cache_path) as f:
            return json.load(f)
    except Exception:
        return None


def _write_cache(key: str, peaks: list[float]) -> None:
    """Write peaks to disk cache."""
    try:
        WAVEFORM_CACHE_DIR.mkdir(parents=True, exist_ok=True)
        cache_path = WAVEFORM_CACHE_DIR / f"{key}.json"
        with open(cache_path, "w") as f:
            json.dump(peaks, f)
    except Exception as e:
        logger.debug(f"Failed to cache waveform: {e}")
