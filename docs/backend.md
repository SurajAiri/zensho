# Backend Internals

The Zensho backend is designed as an autonomous service meant to gracefully handle heavy media operations locally without crashing the host application.

## Directory Layout & Domain Driven Design
```text
apps/backend/app/
├── api/             # HTTP ingress routes & API-specific models
├── config/          # Centralized environmental and dynamic user config
├── core/            # Deep business logic (Transcription, AI, Overlays)
├── models/          # Universal data objects (Pydantic standard definitions)
├── provider/        # Adapter layer for external cloud APIs
└── utils/           # Shared utility tools and constants
```

## 1. Local Persistent Store (`store.py`)
Zensho doesn't use a heavy relational database. Instead, it relies on atomic JSON serialization. 
- Project data, individual clip metadata, and exact text boundaries for rough cuts are housed in local `.json` blobs within the workspace directory.
- Relies heavily on **Pydantic** models parsing incoming `dict` inputs into strict objects for validation.

## 2. The Singleton Processing Worker (`processing_queue.py`)
Video AI runs are expensive tasks. If a user clicks "process" on 10 facecam files, running all 10 concurrently might cause rate limit bans from LLMs (429 errors) and freeze the local CPU via ffmpeg instances.

**The Queue Workflow:**
1. A video ID is pushed to the global memory queue via the `POST /process` endpoints.
2. A single `asyncio` background task acts as a continuous consumer.
3. It takes the top requested video and progresses it through a rigorous state machine (`QUEUED` -> `PREPROCESSING` -> `TRANSCRIBING` -> `ROUGH_CUTTING` -> `COMPLETED`).
4. Ensures absolutely serialized progression.

## 3. The Core Media Pipeline

When a video initiates processing:
1. **Extraction (ffmpeg)**: The audio track is isolated and downsampled.
2. **Transcription (Deepgram)**: Sends the audio to Deepgram using ultra-fast models to retrieve word-level timelines (`word_start`, `word_end`, `confidence`).
3. **Rough Cut Generation (LiteLLM)**: An intelligently crafted prompt injects the transcript into an LLM (e.g., Claude 3.5 Sonnet / GPT-4o). The LLM determines sections to `KEEP`, `CUT`, or silence.
4. **Data Reconciliation**: Maps the LLM's heuristic textual decisions back exactly to the source physical video timestamps.

## 4. OpenTimelineIO Exporters
Zensho enables non-destructive workflows using `opentimelineio`.
Instead of forcing a permanent MP4 render, the `DaVinciResolveExporter` maps the JSON segments into `otio.schema.Track` events with proper `TimeRange` clipping representing the physical media on disk. Once rendered as an `.otio` file, a user simply drag-and-drops it into DaVinci Resolve with all cuts fully editable.
