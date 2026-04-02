<div align="center">
  <h1 style="display: flex; align-items: center; justify-content: center; gap: 10px;">
    <img src="apps/desktop/resources/logo.png" height="80" alt="Zensho Logo" />
    <span>Zensho</span>
  </h1>
  <p><strong>The Next-Generation AI-Powered Desktop Video Editor</strong></p>
  <p>Automate your rough cuts, empower your human review, and export seamlessly.</p>
</div>

<hr />

## Overview

Zensho is a professional-grade, privacy-first desktop application designed to bridge the gap between artificial intelligence and traditional video editing workflows. It automatically generates "rough cuts" by transcribing your video, analyzing the text via Large Language Models (LLMs), and making intelligent editorial decisions—allowing you to focus strictly on creative refinement.

Built as an **Electron app** with a robust **Python/FastAPI native backend**, Zensho delivers the high performance of a local native application while retaining full control over your media.

### Interface Highlights

|                              Projects & Assets                               |                           Video Editor (Segment View)                           |
| :--------------------------------------------------------------------------: | :-----------------------------------------------------------------------------: |
| <img src="screenshots/project-assets.png" alt="Project Assets" width="400"/> | <img src="screenshots/editor-segment-view.png" alt="Segment View" width="400"/> |

|                            Video Editor (Paragraph View)                            |                            Export Pipeline                            |
| :---------------------------------------------------------------------------------: | :-------------------------------------------------------------------: |
| <img src="screenshots/editor-paragraph-view.png" alt="Paragraph View" width="400"/> | <img src="screenshots/export.png" alt="Export pipeline" width="400"/> |

---

## Core Features

- **AI-Driven Rough Cutting**: Upload screencasts or facecams videos. Zensho uses Deepgram for hyper-fast transcription and LiteLLM to intelligently slice silences, stutters, and rambling.
- **Granular Human Review**: Review the AI's decisions in an intuitive text-based interface. Edit the transcript, split segments, and restore trimmed clips effortlessly.
- **OpenTimelineIO Integration**: Do not abandon your professional pipeline. Zensho exports strictly compliant `.otio` timelines ready for import into **DaVinci Resolve** or Adobe Premiere Pro.
- **Bring Your Own Keys (BYOK)**: Connect your own provider APIs (OpenAI, Deepgram, Anthropic). No proprietary subscriptions or middleman logging. Everything runs on your hardware or talks directly to the foundation models.
- **Cross-Platform Native Experience**: Fast, responsive, and beautifully styled with Tailwind CSS, utilizing native desktop dialogs and native file system interactions.

---

## Tech Stack

Zensho leverages a modern, dual-environment architecture:

**Frontend (Presentation Layer)**

- [Electron](https://www.electronjs.org/) - Desktop application wrapper.
- [React](https://react.dev/) + [Vite](https://vitejs.dev/) - Lightning-fast UI rendering.
- [Tailwind CSS](https://tailwindcss.com/) - Utility-first styling for a sleek dark mode.

**Backend (Processing Layer)**

- [Python 3.11+](https://www.python.org/) + [FastAPI](https://fastapi.tiangolo.com/) - High-performance local REST API.
- [Deepgram SDK](https://deepgram.com/) - Sub-second audio transcription.
- [LiteLLM](https://github.com/BerriAI/litellm) - Universal LLM router
- [OpenTimelineIO](https://opentimelineio.readthedocs.io/) - Industry-standard non-linear editing (NLE) interchange.

---

## Deep-Dive Documentation

Whether you are looking to contribute, understand the internal mechanics, or troubleshoot, refer to our comprehensive technical documentation:

1. **[Overall Architecture](docs/architecture.md)**: Understand the IPC bridge, main-to-renderer communication, and how the FastAPI server is bootstrapped.
2. **[Backend Internals](docs/backend.md)**: Dive into the event loop, the local JSON store, and the queued asynchronous video processing engine.
3. **[API Reference](docs/api.md)**: Detailed JSON payloads and REST routes utilized by the React application.
4. **[Development & Contribution Guide](docs/development.md)**: Step-by-step instructions for installing dependencies, running the dev suite, and building release binaries.

---

## Getting Started (Quick Dev Setup)

If you wish to spin up Zensho locally from source:

```bash
# 1. Clone the repository
git clone https://github.com/your-org/zensho.git
cd zensho

# 2. Install workspace dependencies
pnpm install
cd apps/backend && uv sync && cd ../..

# 3. Start the application (Frontend + Backend sequentially)
pnpm dev
```

_(Requires Node.js 18+ and Python 3.11+. See the [Development Guide](docs/development.md) for full requirements)._
