import { app, BrowserWindow, dialog, ipcMain, protocol, shell } from 'electron'
import ffmpegPath from 'ffmpeg-static'
import ffprobePath from 'ffprobe-static'
import { spawn, ChildProcess } from 'child_process'
import http from 'http'
import net from 'net'
import fs from 'fs'
import path from 'path'
import { join } from 'path'
import icon from '../../resources/icon.png?asset'

const backendHost = '127.0.0.1'
const preferredBackendPort = Number.parseInt(process.env.BACKEND_PORT ?? '18765', 10)

// Monorepo root is 3 levels up from src/main/
const workspaceDir = path.resolve(__dirname, '..', '..', '..', '..')

let backendProcess: ChildProcess | undefined

// ---------------------------------------------------------------------------
// Splash screen
// ---------------------------------------------------------------------------

function createSplash(): BrowserWindow {
  const splash = new BrowserWindow({
    width: 400,
    height: 300,
    frame: false,
    transparent: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    backgroundColor: '#1b1b1f',
    show: true, // show immediately – the HTML is tiny
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  })

  splash.loadFile(join(__dirname, 'splash.html'))
  return splash
}

// ---------------------------------------------------------------------------
// Backend helpers
// ---------------------------------------------------------------------------

function isBackendReachable(port: number, timeoutMs = 1200): Promise<boolean> {
  return new Promise((resolve) => {
    const request = http.get(
      {
        host: backendHost,
        port,
        path: '/health',
        timeout: timeoutMs
      },
      (response) => {
        resolve(response.statusCode === 200)
      }
    )

    request.on('error', () => resolve(false))
    request.on('timeout', () => {
      request.destroy()
      resolve(false)
    })
  })
}

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer()

    server.once('error', () => {
      resolve(false)
    })

    server.once('listening', () => {
      server.close(() => resolve(true))
    })

    server.listen(port, backendHost)
  })
}

function allocateEphemeralPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer()

    server.once('error', (error) => reject(error))

    server.once('listening', () => {
      const address = server.address()

      if (typeof address !== 'object' || address === null) {
        server.close(() => reject(new Error('Unable to allocate backend port')))
        return
      }

      const { port } = address
      server.close((error) => {
        if (error) {
          reject(error)
          return
        }
        resolve(port)
      })
    })

    server.listen(0, backendHost)
  })
}

async function resolveBackendPort(): Promise<number> {
  if (Number.isFinite(preferredBackendPort) && preferredBackendPort > 0) {
    if (await isPortAvailable(preferredBackendPort)) {
      return preferredBackendPort
    }
  }

  return allocateEphemeralPort()
}

async function waitForBackendReady(port: number, timeoutMs = 30_000): Promise<boolean> {
  const start = Date.now()

  while (Date.now() - start < timeoutMs) {
    if (await isBackendReachable(port, 500)) {
      return true
    }

    await new Promise((resolve) => setTimeout(resolve, 300))
  }

  return false
}

function getPackagedBackendBinary(): string {
  const fileName = process.platform === 'win32' ? 'backend-server.exe' : 'backend-server'
  return path.join(process.resourcesPath, 'backend', 'bin', 'backend-server', fileName)
}

function getDevBackendDir(): string {
  return path.resolve(__dirname, '..', '..', '..', '..', 'apps', 'backend')
}

function resolvePythonCommand(): { command: string; prefixArgs: string[] } {
  if (process.env.PYTHON_PATH) {
    return { command: process.env.PYTHON_PATH, prefixArgs: [] }
  }

  // Check the backend-local venv first (apps/backend/.venv),
  // then fall back to a workspace-root venv.
  const backendDir = getDevBackendDir()
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(backendDir, '.venv', 'Scripts', 'python.exe'),
          path.join(workspaceDir, '.venv', 'Scripts', 'python.exe')
        ]
      : [
          path.join(backendDir, '.venv', 'bin', 'python'),
          path.join(workspaceDir, '.venv', 'bin', 'python')
        ]

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return { command: candidate, prefixArgs: [] }
    }
  }

  return process.platform === 'win32'
    ? { command: 'py', prefixArgs: ['-3'] }
    : { command: 'python3', prefixArgs: [] }
}

/**
 * Spawn the backend process on the given port.
 * Fire-and-forget — never blocks window creation.
 */
function spawnBackend(port: number): void {
  if (backendProcess) return

  const getBinaryPathDir = (binPath: string | null) => {
    if (!binPath) return ''
    const resolvedPath = app.isPackaged ? binPath.replace('app.asar', 'app.asar.unpacked') : binPath
    return path.dirname(resolvedPath)
  }

  const ffmpegDir = getBinaryPathDir(ffmpegPath)
  const ffprobeDir = getBinaryPathDir(ffprobePath?.path)
  const combinedDir = ffmpegDir === ffprobeDir ? ffmpegDir : `${ffmpegDir}${path.delimiter}${ffprobeDir}`

  const sharedEnv: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: combinedDir ? `${combinedDir}${path.delimiter}${process.env.PATH || ''}` : process.env.PATH,
    PYTHONUNBUFFERED: '1',
    BACKEND_HOST: backendHost,
    BACKEND_PORT: String(port)
  }

  if (app.isPackaged) {
    const binary = getPackagedBackendBinary()

    if (!fs.existsSync(binary)) {
      console.error(`[backend] Binary not found: ${binary}`)
      return
    }

    backendProcess = spawn(binary, [], {
      cwd: path.dirname(binary),
      env: sharedEnv,
      windowsHide: true
    })
  } else {
    const backendDir = getDevBackendDir()

    if (!fs.existsSync(backendDir)) {
      console.error(`[backend] Directory not found: ${backendDir}`)
      return
    }

    const python = resolvePythonCommand()
    backendProcess = spawn(python.command, [...python.prefixArgs, 'dev_main.py'], {
      cwd: backendDir,
      env: sharedEnv,
      windowsHide: true
    })
  }

  backendProcess.stdout?.on('data', (chunk: Buffer) => {
    process.stdout.write(`[backend] ${chunk}`)
  })

  backendProcess.stderr?.on('data', (chunk: Buffer) => {
    process.stderr.write(`[backend] ${chunk}`)
  })

  backendProcess.on('error', (error) => {
    console.error(`[backend] Failed to start: ${error.message}`)
  })

  backendProcess.on('exit', (code) => {
    console.log(`[backend] Exited with code ${code ?? 'unknown'}`)
    backendProcess = undefined
  })

  void waitForBackendReady(port).then((ready) => {
    if (!ready) {
      console.error(`[backend] Startup timed out at http://${backendHost}:${port}`)
    }
  })
}

function stopBackend(): void {
  if (!backendProcess?.pid) return

  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(backendProcess.pid), '/t', '/f'], {
      windowsHide: true
    })
  } else {
    backendProcess.kill('SIGTERM')
  }

  backendProcess = undefined
}

// ---------------------------------------------------------------------------
// Main window
// ---------------------------------------------------------------------------

function createWindow(backendUrl: string, splash: BrowserWindow): void {
  const win = new BrowserWindow({
    show: false,
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 768,
    backgroundColor: '#1b1b1f',
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      additionalArguments: [`--zensho-backend-url=${backendUrl}`],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  // Once the main window is ready, swap it in and close the splash.
  win.on('ready-to-show', () => {
    if (!splash.isDestroyed()) {
      splash.close()
    }
    win.maximize()
    win.show()
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------

let currentBackendUrl = ''

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'zensho-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      bypassCSP: true,
      stream: true,
      corsEnabled: true
    }
  }
])

app.whenReady().then(async () => {
  // 1. Show splash screen immediately — no awaits before this.
  const splash = createSplash()

  // 2. Resolve port (fast) then create the main window.
  const port = await resolveBackendPort()
  currentBackendUrl = `http://${backendHost}:${port}`

  // Register protocol for local media
  protocol.registerFileProtocol('zensho-media', (request, callback) => {
    let filePath = request.url.slice('zensho-media://'.length)
    if (process.platform === 'win32' && filePath.startsWith('/')) {
      filePath = filePath.slice(1) // remove leading slash on Windows
    }
    filePath = decodeURIComponent(filePath)
    callback({ path: filePath })
  })

  // Register IPC handler for file selection
  ipcMain.handle('dialog:selectVideoFiles', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: 'Select Video Assets',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Videos', extensions: ['mp4', 'mov', 'avi', 'mkv', 'webm'] }]
    })
    if (canceled) return []
    return filePaths
  })

  ipcMain.handle('dialog:revealInFinder', (_, filePath: string) => {
    shell.showItemInFolder(filePath)
  })

  createWindow(currentBackendUrl, splash)

  // 3. Start backend in the background.
  spawnBackend(port)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow(currentBackendUrl, createSplash())
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  stopBackend()
})
