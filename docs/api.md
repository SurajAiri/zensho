# REST API Reference

Zensho's backend serves a `localhost` FastAPI layer. Below are the core API mechanics representing communication from the UI.<br>
**Note:**_This might not have all Api keys, rather run backend and check the api docs by fastapi_

```bash
# run backend for dev
uv run apps/backend/main.py
# then open http://localhost:8000/docs in your browser
```

## 📁 1. Project Management

### `POST /api/projects`

**Description:** Initialize a new project directory.
**Payload:**

```json
{
  "name": "My New Vlog",
  "description": "Explaining the architecture to YouTube"
}
```

**Response (201 Created):** Full `ProjectModel` JSON.

### `GET /api/projects/{project_id}/status`

**Description:** Heartbeat polling endpoint. Translates pending internal background queue states into a singular unified snapshot.
**Response (200 OK):**

```json
{
  "project_id": "uuid-1234",
  "project_status": "processing_videos",
  "videos": [
    { "video_id": "vid-1", "status": "transcribing", "queue_position": null },
    { "video_id": "vid-2", "status": "queued", "queue_position": 1 }
  ],
  "exports": []
}
```

## 🎥 2. Asset & Media Processing

### `POST /api/projects/{project_id}/videos`

**Description:** Binds a physical file path to the project assets list.
**Payload:**

```json
{ "path": "/Users/name/Movies/facecam-03.mp4", "order": 0 }
```

### `POST /api/projects/{project_id}/videos/{video_id}/process`

**Description:** Pushes the video to the end of the global LLM/Processing Queue.
**Payload:**

```json
{
  "force_type": "all",
  "enable_if_disabled": true
}
```

### `PUT /api/projects/{project_id}/videos/{video_id}/segments/bulk`

**Description:** Commit human editorial reviews to the timeline. Takes an array of text segments and statuses (Keep, Cut, Silence) and applies destructive text/timeline grouping over the AI copy.
**Payload (Partial):**

```json
{
  "updates": [
    { "segment_idx": 0, "status": "KEEP", "text": "Welcome to the video." },
    { "segment_idx": 1, "status": "CUT", "text": "Uhh.." }
  ]
}
```

## 🎞 3. Render Pipeline

### `POST /api/projects/{project_id}/export/davinci`

**Description:** Initiates an `.otio` export. Returns immediately while dispatching a `FastAPI.BackgroundTasks` processor.
**Response (202 Accepted):** `{"message": "DaVinci Resolve export started"}`

### `GET /api/projects/{project_id}/export/{export_type}/download`

**Description:** Downloads fully built physical timeline or MP4 binaries from completed background jobs. Triggers `FileResponse`.

## ⚙️ 4. Local App Configuration

### `GET /api/config/env/status`

**Description:** Safely validates if API keys exist without leaking values to the frontend browser-inspector sandbox.
**Response:**

```json
{
  "keys": [
    { "key": "OPENAI_API_KEY", "is_set": true },
    { "key": "DEEPGRAM_API_KEY", "is_set": false }
  ],
  "missing": ["DEEPGRAM_API_KEY"]
}
```
