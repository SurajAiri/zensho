import { useEffect, useState } from 'react'

import { api } from '@renderer/lib/api'
import { HomeScreen } from '@renderer/pages/HomeScreen'
import { SettingsScreen } from '@renderer/pages/SettingsScreen'

type ScreenName = 'projects' | 'settings'
type HealthStatus = 'checking' | 'healthy' | 'offline'

function App(): React.JSX.Element {
  const [activeScreen, setActiveScreen] = useState<ScreenName>('projects')
  const [healthStatus, setHealthStatus] = useState<HealthStatus>('checking')

  useEffect(() => {
    let active = true

    const checkHealth = async (): Promise<void> => {
      try {
        await api.health()
        if (active) {
          setHealthStatus('healthy')
        }
      } catch {
        if (active) {
          setHealthStatus('offline')
        }
      }
    }

    void checkHealth()
    return () => {
      active = false
    }
  }, [])

  return (
    <main className="relative flex min-h-screen w-full overflow-hidden bg-[var(--z-bg-base)] text-[var(--z-text-primary)]">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-24 -top-32 h-80 w-80 rounded-full bg-[var(--z-brand-medium)]/15 blur-3xl" />
        <div className="absolute -bottom-24 right-0 h-96 w-96 rounded-full bg-[var(--z-brand-dark)]/35 blur-3xl" />
      </div>

      <aside className="relative z-10 flex w-full max-w-[260px] flex-col border-r border-[var(--z-border)]/35 bg-[var(--z-bg-surface)]/55 p-5 backdrop-blur-xl">
        <div>
          <p className="text-xs uppercase tracking-[0.28em] text-[var(--z-text-muted)]">Zensho</p>
          <h1 className="mt-2 text-2xl font-semibold">Desktop Editor</h1>
          <p className="mt-1 text-sm text-[var(--z-text-muted)]">Automatic rough cut workflow</p>
        </div>

        <nav className="mt-8 grid gap-2">
          <button
            type="button"
            onClick={() => setActiveScreen('projects')}
            className={`rounded-xl border px-4 py-3 text-left text-sm font-semibold transition ${
              activeScreen === 'projects'
                ? 'border-[var(--z-border)] bg-[var(--z-bg-elevated)] text-[var(--z-text-primary)]'
                : 'border-transparent text-[var(--z-text-muted)] hover:border-[var(--z-border)]/40 hover:bg-[var(--z-bg-elevated)]/40'
            }`}
          >
            Projects
          </button>
          <button
            type="button"
            onClick={() => setActiveScreen('settings')}
            className={`rounded-xl border px-4 py-3 text-left text-sm font-semibold transition ${
              activeScreen === 'settings'
                ? 'border-[var(--z-border)] bg-[var(--z-bg-elevated)] text-[var(--z-text-primary)]'
                : 'border-transparent text-[var(--z-text-muted)] hover:border-[var(--z-border)]/40 hover:bg-[var(--z-bg-elevated)]/40'
            }`}
          >
            Settings
          </button>
        </nav>

        <div className="mt-auto rounded-xl border border-[var(--z-border)]/35 bg-[var(--z-bg-base)]/60 p-3 text-xs text-[var(--z-text-muted)]">
          <div className="mb-2 font-semibold uppercase tracking-wider">Backend</div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-block h-2.5 w-2.5 rounded-full ${
                healthStatus === 'healthy'
                  ? 'bg-[var(--z-status-success)]'
                  : healthStatus === 'offline'
                    ? 'bg-[var(--z-status-danger)]'
                    : 'animate-pulse bg-[var(--z-status-warning)]'
              }`}
            />
            <span>
              {healthStatus === 'healthy'
                ? 'Connected'
                : healthStatus === 'offline'
                  ? 'Offline'
                  : 'Checking...'}
            </span>
          </div>
          <div className="mt-2 break-all text-[11px] text-[var(--z-text-muted)]/90">
            {api.baseUrl}
          </div>
        </div>
      </aside>

      <section className="relative z-10 h-screen flex-1 overflow-y-auto px-5 py-6 md:px-8">
        {activeScreen === 'projects' ? (
          <HomeScreen onGoToSettings={() => setActiveScreen('settings')} />
        ) : (
          <SettingsScreen onBackToProjects={() => setActiveScreen('projects')} />
        )}
      </section>
    </main>
  )
}

export default App
