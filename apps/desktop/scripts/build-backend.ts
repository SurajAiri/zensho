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

/** Find a binary in PATH, return its full path or null. */
function findBin(name: string): string | null {
  const result = spawnSync(process.platform === 'win32' ? 'where' : 'which', [name], {
    encoding: 'utf-8'
  })
  if (result.status === 0) return result.stdout.trim().split('\n')[0].trim()
  return null
}

/** Check whether the venv's python has pip available. */
function hasPip(python: string): boolean {
  const result = spawnSync(python, ['-m', 'pip', '--version'], { encoding: 'utf-8' })
  return result.status === 0
}

function resolvePythonCommand(): PythonCommand {
  if (process.env.PYTHON_PATH) {
    return { command: process.env.PYTHON_PATH, prefixArgs: [] }
  }

  // Priority order:
  //  1. apps/backend/.venv  — the canonical backend venv with all deps
  //  2. workspace-root .venv — fallback
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(backendDir, '.venv', 'Scripts', 'python.exe'),
          path.join(repoRoot, '.venv', 'Scripts', 'python.exe')
        ]
      : [
          path.join(backendDir, '.venv', 'bin', 'python'),
          path.join(repoRoot, '.venv', 'bin', 'python')
        ]

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      console.log(`🐍 Using Python: ${candidate}`)
      return { command: candidate, prefixArgs: [] }
    }
  }

  console.warn('⚠️  No venv Python found — falling back to system Python. Deps may be missing!')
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
  const uvBin = findBin('uv')

  console.log('🧹 Cleaning previous build artifacts...')
  fs.rmSync(distDir, { recursive: true, force: true })
  fs.rmSync(buildDir, { recursive: true, force: true })

  // Install dependencies.
  // - If uv is available, use `uv pip install --active` (works with uv-managed venvs that lack pip).
  // - Otherwise fall back to the venv python's own pip.
  const pythonHasPip = hasPip(python.command)

  if (uvBin) {
    console.log(`📦 Installing Python dependencies via uv...`)
    runOrThrow(
      uvBin,
      [
        'pip',
        'install',
        '--python',
        python.command,
        '-r',
        'requirements.txt',
        '-r',
        'requirements-build.txt'
      ],
      backendDir
    )
  } else if (pythonHasPip) {
    console.log('📦 Installing Python dependencies via pip...')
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
  } else {
    throw new Error(
      'Neither uv nor pip is available. Install uv (https://docs.astral.sh/uv/) or ensure pip is in the venv.'
    )
  }

  // Path to our custom PyInstaller hooks — these teach PyInstaller how to
  // collect packages that use dynamic imports (litellm, deepgram_sdk).
  const hooksDir = path.join(backendDir, 'pyinstaller_hooks')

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
      // Point PyInstaller at our custom hooks directory so hook-litellm.py
      // and hook-deepgram.py are picked up automatically.
      '--additional-hooks-dir',
      hooksDir,
      // Explicitly collect *all* of litellm: Python files + data files (JSON,
      // templates, etc.).  litellm uses dynamic imports and reads its own data
      // files via pathlib.Path(__file__) at startup — PyInstaller misses them
      // without this flag, causing a FileNotFoundError crash.
      '--collect-all',
      'litellm',
      // deepgram_sdk also uses dynamic sub-module imports.
      '--collect-all',
      'deepgram_sdk',
      // certifi ships its own CA bundle (cacert.pem) that must be present.
      '--collect-data',
      'certifi',
      // tiktoken needs its encoding data files and extensions plugin.
      '--copy-metadata',
      'tiktoken',
      '--collect-all',
      'tiktoken',
      '--collect-all',
      'tiktoken_ext',
      // opentimelineio needs plugin_manifest.json and dynamic adapters
      '--collect-all',
      'opentimelineio',
      '--collect-all',
      'opentimelineio_plugins',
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
