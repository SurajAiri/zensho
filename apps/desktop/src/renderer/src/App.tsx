import { useEffect, useState } from 'react'
import { Toaster } from 'sonner'

import logoSrc from '../../../resources/logo.png'

import { api } from '@renderer/lib/api'
import { HomeScreen } from '@renderer/pages/HomeScreen'
import { SettingsScreen } from '@renderer/pages/SettingsScreen'
import { ProjectEditorScreen } from '@renderer/pages/ProjectEditorScreen'

type ScreenName = 'projects' | 'settings' | 'project-edit'
type HealthStatus = 'checking' | 'healthy' | 'offline'

interface BackendInfo {
  status: string
  version: string
  is_dev: boolean
}

function App(): React.JSX.Element {
  const [activeScreen, setActiveScreen] = useState<ScreenName>('projects')
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null)
  const [healthStatus, setHealthStatus] = useState<HealthStatus>('checking')
  const [backendInfo, setBackendInfo] = useState<BackendInfo>()

  useEffect(() => {
    let active = true
    let timer: number | undefined

    const poll = async (): Promise<void> => {
      if (!active) return

      try {
        const health = await api.health()
        setBackendInfo(health)
        if (active) {
          setHealthStatus('healthy')
          timer = window.setTimeout(poll, 10000)
        }
      } catch {
        if (active) {
          setHealthStatus('offline')
          timer = window.setTimeout(poll, 2000)
        }
      }
    }

    const onWindowFocus = (): void => {
      if (timer !== undefined) window.clearTimeout(timer)
      void poll()
    }

    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'visible') {
        if (timer !== undefined) window.clearTimeout(timer)
        void poll()
      }
    }

    void poll()
    window.addEventListener('focus', onWindowFocus)
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      active = false
      if (timer !== undefined) {
        window.clearTimeout(timer)
      }
      window.removeEventListener('focus', onWindowFocus)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [])

  if (healthStatus !== 'healthy') {
    return (
      <main className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-base text-content font-sans">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute left-1/2 top-1/2 h-[500px] w-[500px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-medium/10 blur-[100px]" />
        </div>

        <div className="relative z-10 flex flex-col items-center justify-center fade-in-up">
          <div className="flex h-24 w-24 items-center justify-center rounded-3xl bg-surface/50 border border-white/10 shadow-2xl backdrop-blur-xl mb-6">
            <img src={logoSrc} alt="Zensho Logo" className="h-[80%] w-[80%] object-contain" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-content">Zensho</h1>
          <p className="mt-2 text-sm text-content-muted">
            {healthStatus === 'checking'
              ? 'Starting AI Engine...'
              : 'Waiting for backend to be ready...'}
          </p>
          <div className="mt-8 flex gap-2">
            <div
              className="h-2 w-2 rounded-full bg-brand-medium animate-bounce"
              style={{ animationDelay: '0ms' }}
            />
            <div
              className="h-2 w-2 rounded-full bg-brand-medium animate-bounce"
              style={{ animationDelay: '150ms' }}
            />
            <div
              className="h-2 w-2 rounded-full bg-brand-medium animate-bounce"
              style={{ animationDelay: '300ms' }}
            />
          </div>
        </div>
      </main>
    )
  }

  if (activeScreen === 'project-edit' && activeProjectId) {
    return (
      <main className="relative flex min-h-screen w-full overflow-hidden bg-base text-content font-sans">
        <Toaster
          theme="dark"
          position="bottom-right"
          toastOptions={{
            className:
              'border-white/10 bg-surface/90 text-content shadow-elevated backdrop-blur-2xl'
          }}
        />
        <ProjectEditorScreen
          projectId={activeProjectId}
          onBackToProjects={() => {
            setActiveProjectId(null)
            setActiveScreen('projects')
          }}
        />
      </main>
    )
  }

  return (
    <main className="relative flex min-h-screen w-full overflow-hidden bg-base text-content font-sans">
      <Toaster
        theme="dark"
        position="bottom-right"
        toastOptions={{
          className: 'border-white/10 bg-surface/90 text-content shadow-elevated backdrop-blur-2xl'
        }}
      />
      {/* Background Ambience */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-32 -top-40 h-[500px] w-[500px] rounded-full bg-brand-medium/10 blur-[80px]" />
        <div className="absolute -bottom-32 -right-10 h-[600px] w-[600px] rounded-full bg-brand-dark/20 blur-[100px]" />
      </div>

      <aside className="relative z-10 flex w-full max-w-[260px] flex-col bg-surface/40 border-r border-white/5 p-6 shadow-2xl backdrop-blur-2xl">
        <div className="px-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-content-muted/80">
            Zensho
          </p>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-content">AI Video Editor</h1>
          <p className="mt-1.5 text-[13px] text-content-muted">Automatic rough cut workflow</p>
        </div>

        <nav className="mt-10 grid gap-2">
          <button
            type="button"
            onClick={() => setActiveScreen('projects')}
            className={`rounded-xl px-4 py-3 text-left text-[14px] font-medium transition-all duration-300 ${
              activeScreen === 'projects'
                ? 'bg-elevated/70 text-content shadow-panel border border-white/10 translate-x-1'
                : 'text-content-muted hover:bg-elevated/30 hover:text-content border border-transparent'
            }`}
          >
            Projects
          </button>
          <button
            type="button"
            onClick={() => setActiveScreen('settings')}
            className={`rounded-xl px-4 py-3 text-left text-[14px] font-medium transition-all duration-300 ${
              activeScreen === 'settings'
                ? 'bg-elevated/70 text-content shadow-panel border border-white/10 translate-x-1'
                : 'text-content-muted hover:bg-elevated/30 hover:text-content border border-transparent'
            }`}
          >
            Settings
          </button>
        </nav>

        <div className="mt-auto rounded-2xl bg-base/60 border border-white/5 p-4 shadow-panel backdrop-blur-md">
          <div className="mb-3 text-[10px] font-bold uppercase tracking-widest text-content-muted/70">
            Backend {backendInfo?.version}
          </div>
          <div className="flex items-center gap-3">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-40"></span>
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-success" />
            </span>
            <span className="text-sm font-medium text-content/90">
              Connected {backendInfo?.is_dev ? 'DEV' : ''}
            </span>
          </div>
          <div
            className="mt-2 truncate text-[11px] font-mono text-content-muted/50"
            title={api.baseUrl}
          >
            {api.baseUrl}
          </div>
        </div>
      </aside>

      <section className="relative z-10 h-screen flex-1 overflow-y-auto px-8 py-8 md:px-12 fade-in-up">
        {activeScreen === 'projects' ? (
          <HomeScreen
            onGoToSettings={() => setActiveScreen('settings')}
            onOpenProject={(id) => {
              setActiveProjectId(id)
              setActiveScreen('project-edit')
            }}
          />
        ) : (
          <SettingsScreen onBackToProjects={() => setActiveScreen('projects')} />
        )}
      </section>
    </main>
  )
}

export default App
