# Development & Contribution Guide

This guide will walk you through compiling Zensho from source, running standard development checks, and submitting high-quality code.

## Prerequisites

Ensure you have the following toolchains installed globally:

- **Node.js**: v18 or newer.
- **pnpm**: v8 or newer (`npm i -g pnpm`).
- **Python**: v3.11+.
- **uv**: Zensho uses astral's `uv` for blistering fast Python resolving/locking. (`curl -LsSf https://astral.sh/uv/install.sh | sh`).

Ensure that your global OS has `ffmpeg` installed if you plan on executing processing logic locally.

## Local Development Loop

1. **Clone & Install workspace scripts**

   ```bash
   git clone <repo_url>
   cd zensho
   pnpm install
   cd apps/backend
   uv sync
   ```

2. **Boot the Workspace**
   ```bash
   pnpm dev
   ```
   _What happens here?_
   - `vite` will spin up and watch the react components in `/apps/desktop/src/renderer`.
   - `electron` will spawn, loading the vite server.
   - The electron `main` module will detect `isDev` and spawn `/apps/backend/app/dev_main.py` utilizing the `.venv` created via dependencies.

## Formatting and Type Safety

We enforce a rigorous strictness policy to ensure Zensho remains robust during heavy concurrent usage.

### Frontend

- Employs **TypeScript** (`strict: true`).
- Standardised with ESLint (`pnpm lint`) and Prettier (`pnpm format`).

### Backend (Python)

- Employs strict type hints.
- Code is formatted and rigorously linted instantly via **Ruff** (configuration handled natively within `pyproject.toml` and `ruff.toml`).

## Creating a Production Release Build

A Zensho application must be packaged correctly to hide the Python terminal and embed it directly into an `.dmg` or `.exe` wrapper.

**The Workflow:**
When you compile Zensho, the `scripts/build-backend.ts` process targets `packaged_main.py` using **PyInstaller**, creating a single self-contained executable. Electron-Builder then ingests both the Vite-built React files and this native executable to formulate an installer.

**To compile for your current OS:**
```bash
# make sure packages are installed first
pnpm i
cd apps/backend && uv sync
cd ../..
```
```bash
# macOS
pnpm run build:desktop:mac

# Windows
pnpm run build:desktop:win
```

_Note: Compiling cross-platform (building for Windows ON a Mac) for the Python executable layer often requires CI VMs rather than simple local cross-compilation._
