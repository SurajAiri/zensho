import asyncio
import os
import pathlib


async def extract_audio(video_path: str, out_dir: str = "/tmp/ai-video-editor/") -> str:
    os.makedirs(out_dir, exist_ok=True)
    file_name = pathlib.Path(video_path).stem + ".opus"
    audio_path = str(pathlib.Path(out_dir) / file_name)

    process = await asyncio.create_subprocess_exec(
        "ffmpeg",
        "-i",
        video_path,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-c:a",
        "libopus",
        "-b:a",
        "32k",
        audio_path,
        "-y",
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )

    stdout, stderr = await process.communicate()

    if process.returncode != 0:
        raise RuntimeError(f"FFmpeg failed: {stderr.decode()}")

    return audio_path
