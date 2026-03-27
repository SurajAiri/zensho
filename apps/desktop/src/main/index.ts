import { app, BrowserWindow } from 'electron'
import { spawn, ChildProcess } from 'child_process'
import http from 'http'
import net from 'net'
import fs from 'fs'
import path from 'path'
import { join } from 'path'

const backendHost = '127.0.0.1'
const preferredBackendPort = Number.parseInt(process.env.BACKEND_PORT ?? '18765', 10)

// Monorepo root is 3 levels up from src/main/
const workspaceDir = path.resolve(__dirname, '..', '..', '..', '..')

let backendProcess: ChildProcess | undefined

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
    if (await isBackendReachable(preferredBackendPort)) {
      return preferredBackendPort
    }

    if (await isPortAvailable(preferredBackendPort)) {
      return preferredBackendPort
    }
  }

  return allocateEphemeralPort()
}

async function waitForBackendReady(port: number, timeoutMs = 8000): Promise<boolean> {
  const start = Date.now()

  while (Date.now() - start < timeoutMs) {
    if (await isBackendReachable(port, 500)) {
      return true
    }

    await new Promise((resolve) => setTimeout(resolve, 200))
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

  const localPython =
    process.platform === 'win32'
      ? path.join(workspaceDir, '.venv', 'Scripts', 'python.exe')
      : path.join(workspaceDir, '.venv', 'bin', 'python')

  if (fs.existsSync(localPython)) {
    return { command: localPython, prefixArgs: [] }
  }

  return process.platform === 'win32'
    ? { command: 'py', prefixArgs: ['-3'] }
    : { command: 'python3', prefixArgs: [] }
}

async function startBackend(): Promise<string> {
  const selectedPort = await resolveBackendPort()
  const backendUrl = `http://${backendHost}:${selectedPort}`

  if (backendProcess) return backendUrl

  if (await isBackendReachable(selectedPort)) {
    console.log(`[backend] Reusing existing backend at ${backendUrl}`)
    return backendUrl
  }

  const sharedEnv: NodeJS.ProcessEnv = {
    ...process.env,
    PYTHONUNBUFFERED: '1',
    BACKEND_HOST: backendHost,
    BACKEND_PORT: String(selectedPort)
  }

  if (app.isPackaged) {
    const binary = getPackagedBackendBinary()

    if (!fs.existsSync(binary)) {
      console.error(`[backend] Binary not found: ${binary}`)
      return backendUrl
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
      return backendUrl
    }

    const python = resolvePythonCommand()
    // Use packaged_main.py to avoid uvicorn --reload process trees in Electron.
    backendProcess = spawn(python.command, [...python.prefixArgs, 'packaged_main.py'], {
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

  if (!(await waitForBackendReady(selectedPort))) {
    console.error(`[backend] Startup timed out at ${backendUrl}`)
  }

  return backendUrl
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

function createWindow(backendUrl: string): void {
  const win = new BrowserWindow({
    width: 980,
    height: 700,
    minWidth: 760,
    minHeight: 520,
    backgroundColor: '#f3efe6',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      additionalArguments: [`--zensho-backend-url=${backendUrl}`],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false // required for preload to use Node APIs
    }
  })

  // electron-vite sets ELECTRON_RENDERER_URL in dev
  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  const backendUrl = await startBackend()
  createWindow(backendUrl)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow(backendUrl)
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
