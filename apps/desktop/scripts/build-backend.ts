import { spawnSync, SpawnSyncReturns } from 'child_process'
import fs from 'fs'
import path from 'path'

// tsx runs in CJS-compatible mode, so __dirname is available
const repoRoot = path.resolve(__dirname, '..', '..', '..')
const backendDir = path.join(repoRoot, 'apps', 'backend')
const distDir = path.join(backendDir, 'dist')
const buildDir = path.join(backendDir, 'build')
const entrypoint = path.join(backendDir, 'packaged_main.py')
const binaryBaseName = 'backend-server'

interface PythonCommand {
  command: string
  prefixArgs: string[]
}

function resolvePythonCommand(): PythonCommand {
  if (process.env.PYTHON_PATH) {
    return { command: process.env.PYTHON_PATH, prefixArgs: [] }
  }

  const localPython =
    process.platform === 'win32'
      ? path.join(repoRoot, '.venv', 'Scripts', 'python.exe')
      : path.join(repoRoot, '.venv', 'bin', 'python')

  if (fs.existsSync(localPython)) {
    return { command: localPython, prefixArgs: [] }
  }

  return process.platform === 'win32'
    ? { command: 'py', prefixArgs: ['-3'] }
    : { command: 'python3', prefixArgs: [] }
}

function runOrThrow(command: string, args: string[], cwd: string): void {
  const result: SpawnSyncReturns<Buffer> = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    env: process.env
  })

  if (result.error) throw result.error

  if (result.status !== 0) {
    throw new Error(
      `Command failed (exit ${result.status ?? 'unknown'}): ${command} ${args.join(' ')}`
    )
  }
}

function main(): void {
  const python = resolvePythonCommand()

  console.log('🧹 Cleaning previous build artifacts...')
  fs.rmSync(distDir, { recursive: true, force: true })
  fs.rmSync(buildDir, { recursive: true, force: true })

  console.log('📦 Installing Python dependencies...')
  runOrThrow(
    python.command,
    [
      ...python.prefixArgs,
      '-m',
      'pip',
      'install',
      '-r',
      'requirements.txt',
      '-r',
      'requirements-build.txt'
    ],
    backendDir
  )

  console.log('🔨 Bundling backend with PyInstaller...')
  runOrThrow(
    python.command,
    [
      ...python.prefixArgs,
      '-m',
      'PyInstaller',
      '--noconfirm',
      '--clean',
      '--onedir',
      '--name',
      binaryBaseName,
      '--distpath',
      distDir,
      '--workpath',
      buildDir,
      '--specpath',
      buildDir,
      entrypoint
    ],
    backendDir
  )

  const expectedBinary =
    process.platform === 'win32'
      ? path.join(distDir, binaryBaseName, `${binaryBaseName}.exe`)
      : path.join(distDir, binaryBaseName, binaryBaseName)

  if (!fs.existsSync(expectedBinary)) {
    throw new Error(`Backend binary not found after build: ${expectedBinary}`)
  }

  console.log(`✅ Backend binary ready: ${expectedBinary}`)
}

try {
  main()
} catch (error) {
  console.error('❌', error instanceof Error ? error.message : error)
  process.exit(1)
}
