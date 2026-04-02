# System Architecture

Zensho employs a **hybrid architecture**, leveraging the robust native desktop capabilities of Electron alongside the high-performance structural concurrency of Python's FastAPI.

## High-Level Topology

```mermaid
graph TD
    subgraph Frontend [Presentation Layer - Electron]
        R[Renderer Process <br/> React, Vite, Tailwind]
        P[Preload Script <br/> Context Bridge]
        M[Main Process <br/> Node.js, FileSystem native]
    end

    subgraph Backend [Data & Processing Layer - Python]
        F[FastAPI Server <br/> Uvicorn via HTTP 127.0.0.1:18765]
        Q[Async Processing Queue]
        S[Local Disk Store <br/> JSON, Assets]
    end

    subgraph External [External APIs]
        LLM[LLM Providers <br/> OpenAI, Anthropic]
        DG[Deepgram API <br/> Audio Transcription]
    end

    R <-->|HTTP REST| F
    R <-->|IPC Invokes| P
    P <-->|Native Dialogs/Paths| M
    M -.->|Bootstraps| F
    
    F <--> Q
    F <--> S
    Q <--> LLM
    Q <--> DG
```

## 1. Electron Shell (The Host)
The desktop application uses Electron not just to serve the React application, but to orchestrate the lifecycle of the Python environment.

### The Main Process (`apps/desktop/src/main`)
- Controls application lifecycle events (ready, quit, background).
- Uses `spawn` to initiate the compiled Python backend (or the raw source in dev).
- Handles OS-level dialogs (e.g., "Select Video File", "Reveal in Finder").
- Keeps the server port bounded `(127.0.0.1:18765)` to ensure local-only traffic.

### The Context Bridge (`apps/desktop/src/preload`)
Exposes a heavily constrained, strongly-typed `window.desktopApi` to the React codebase. This ensures the frontend cannot arbitrarily execute Node commands, preserving Electron security best practices.

## 2. Python Backend (FastAPI child process)
The backend is a strictly defined REST API. Since video processing (ffmpeg) and audio transcription are heavily CPU and IO-bound, Python was selected as the background runner to keep the React renderer completely unblocked.

See [Backend Internals](backend.md) for deep dives into this layer.

## 3. Communication Patterns

### Why HTTP over standard IPC?
Rather than serializing large data payloads (like bulk transcription JSON) through Electron's `ipcRenderer`, Zensho maps communication via standard HTTP. 

**Advantages:**
1. **Network Tab Debugging**: Standard Chrome DevTools allows inspecting API calls inside the Electron dev environment.
2. **Postman/Curl Support**: The backend can be tested entirely in isolation.
3. **Decoupling**: The UI remains completely agnostic to how the backend processes files.

### Queueing vs Fire-and-Forget
When the user clicks "Process Project", the UI makes an HTTP `POST`. Instead of holding the connection open for the whole 3–5 minutes process, the backend returns `"queued"`, assigning a sequence number. The UI then elegantly polls `GET /status` to provide real-time updates to the end user.
