import { app, BrowserWindow } from 'electron'
import { spawn, ChildProcess } from 'child_process'
import fs from 'fs'
import path from 'path'
import { join } from 'path'

const backendHost = '127.0.0.1'
const backendPort = '8000'

// Monorepo root is 3 levels up from src/main/
const workspaceDir = path.resolve(__dirname, '..', '..', '..', '..')

let backendProcess: ChildProcess | undefined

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

function startBackend(): void {
  if (backendProcess) return

  const sharedEnv: NodeJS.ProcessEnv = {
    ...process.env,
    PYTHONUNBUFFERED: '1',
    BACKEND_HOST: backendHost,
    BACKEND_PORT: backendPort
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
    backendProcess = spawn(
      python.command,
      [
        ...python.prefixArgs,
        '-m',
        'uvicorn',
        'app.main:app',
        '--host',
        backendHost,
        '--port',
        backendPort,
        '--reload'
      ],
      {
        cwd: backendDir,
        env: sharedEnv,
        windowsHide: true
      }
    )
  }

  backendProcess.stdout?.on('data', (chunk: Buffer) => {
    process.stdout.write(`[backend] ${chunk}`)
  })

  backendProcess.stderr?.on('data', (chunk: Buffer) => {
    process.stderr.write(`[backend] ${chunk}`)
  })

  backendProcess.on('exit', (code) => {
    console.log(`[backend] Exited with code ${code ?? 'unknown'}`)
    backendProcess = undefined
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

function createWindow(): void {
  const win = new BrowserWindow({
    width: 980,
    height: 700,
    minWidth: 760,
    minHeight: 520,
    backgroundColor: '#f3efe6',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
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

app.whenReady().then(() => {
  startBackend()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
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
