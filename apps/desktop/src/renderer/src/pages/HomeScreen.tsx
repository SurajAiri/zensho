import { useEffect, useMemo, useState } from 'react'

import { api } from '@renderer/lib/api'
import { getStatusTone } from '@renderer/theme/colors'
import type { ProjectSummary } from '@renderer/types/api'

type HomeScreenProps = {
  onGoToSettings: () => void
}

const statusBadgeClasses: Record<string, string> = {
  success:
    'border-[var(--z-status-success)]/50 bg-[var(--z-status-success)]/15 text-[var(--z-status-success)]',
  warning:
    'border-[var(--z-status-warning)]/50 bg-[var(--z-status-warning)]/15 text-[var(--z-status-warning)]',
  danger:
    'border-[var(--z-status-danger)]/50 bg-[var(--z-status-danger)]/15 text-[var(--z-status-danger)]',
  info: 'border-[var(--z-status-info)]/50 bg-[var(--z-status-info)]/15 text-[var(--z-status-info)]'
}

function formatStatus(status: string): string {
  return status
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

export function HomeScreen({ onGoToSettings }: HomeScreenProps): React.JSX.Element {
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')

  const stats = useMemo(() => {
    const processing = projects.filter((project) =>
      ['queued', 'processing_videos', 'in_progress'].includes(project.status)
    ).length

    return {
      total: projects.length,
      done: projects.filter((project) => project.status === 'completed').length,
      processing
    }
  }, [projects])

  const loadProjects = async (): Promise<void> => {
    setLoading(true)
    setError(null)

    try {
      const response = await api.listProjects()
      setProjects(response)
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : 'Could not load projects')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadProjects()
  }, [])

  const onCreateProject = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()

    if (!name.trim()) {
      setError('Project name is required.')
      return
    }

    setIsCreating(true)
    setError(null)

    try {
      await api.createProject({
        name: name.trim(),
        description: description.trim() ? description.trim() : null
      })
      setName('')
      setDescription('')
      await loadProjects()
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Project creation failed')
    } finally {
      setIsCreating(false)
    }
  }

  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-[var(--z-border)]/30 bg-[var(--z-bg-surface)]/75 p-6 backdrop-blur-md">
        <p className="text-xs uppercase tracking-[0.2em] text-[var(--z-text-muted)]">Workspace</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-[var(--z-text-primary)]">
              Rough Cut Projects
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-[var(--z-text-muted)]">
              Create and manage editing projects, then process videos with your FastAPI pipeline.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToSettings}
            className="rounded-lg border border-[var(--z-border)] bg-[var(--z-bg-elevated)] px-4 py-2 text-sm font-medium text-[var(--z-text-primary)] transition hover:translate-y-[-1px] hover:bg-[var(--z-bg-muted)]"
          >
            Open Settings
          </button>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--z-border)]/30 bg-[var(--z-bg-base)]/60 px-4 py-3">
            <div className="text-xs uppercase tracking-wider text-[var(--z-text-muted)]">Total</div>
            <div className="mt-1 text-2xl font-semibold text-[var(--z-text-primary)]">
              {stats.total}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--z-border)]/30 bg-[var(--z-bg-base)]/60 px-4 py-3">
            <div className="text-xs uppercase tracking-wider text-[var(--z-text-muted)]">
              Processing
            </div>
            <div className="mt-1 text-2xl font-semibold text-[var(--z-status-warning)]">
              {stats.processing}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--z-border)]/30 bg-[var(--z-bg-base)]/60 px-4 py-3">
            <div className="text-xs uppercase tracking-wider text-[var(--z-text-muted)]">
              Completed
            </div>
            <div className="mt-1 text-2xl font-semibold text-[var(--z-status-success)]">
              {stats.done}
            </div>
          </div>
        </div>
      </header>

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,2fr),minmax(0,1fr)]">
        <div className="rounded-2xl border border-[var(--z-border)]/30 bg-[var(--z-bg-surface)]/70 p-5 backdrop-blur-md">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-semibold text-[var(--z-text-primary)]">
              Existing Projects
            </h2>
            <button
              type="button"
              onClick={() => void loadProjects()}
              className="rounded-md border border-[var(--z-border)]/70 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--z-text-primary)] transition hover:bg-[var(--z-bg-elevated)]"
            >
              Refresh
            </button>
          </div>

          {loading ? (
            <div className="rounded-xl border border-[var(--z-border)]/25 bg-[var(--z-bg-base)]/70 p-6 text-sm text-[var(--z-text-muted)]">
              Loading projects...
            </div>
          ) : projects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--z-border)]/40 bg-[var(--z-bg-base)]/60 p-6 text-sm text-[var(--z-text-muted)]">
              No projects yet. Create your first project from the panel on the right.
            </div>
          ) : (
            <div className="grid gap-3">
              {projects.map((project) => {
                const tone = getStatusTone(project.status)
                return (
                  <article
                    key={project.id}
                    className="rounded-xl border border-[var(--z-border)]/30 bg-[var(--z-bg-base)]/70 p-4 transition duration-150 hover:border-[var(--z-border)] hover:bg-[var(--z-bg-elevated)]/45"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-semibold text-[var(--z-text-primary)]">
                          {project.name}
                        </h3>
                        <p className="mt-1 text-sm text-[var(--z-text-muted)]">
                          {project.description || 'No project description yet.'}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${statusBadgeClasses[tone]}`}
                      >
                        {formatStatus(project.status)}
                      </span>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-3 text-xs text-[var(--z-text-muted)]">
                      <span className="rounded-md bg-[var(--z-bg-surface)] px-2 py-1">
                        Videos: {project.video_count}
                      </span>
                      <span className="rounded-md bg-[var(--z-bg-surface)] px-2 py-1">
                        ID: {project.id.slice(0, 8)}
                      </span>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>

        <aside className="rounded-2xl border border-[var(--z-border)]/30 bg-[var(--z-bg-surface)]/70 p-5 backdrop-blur-md">
          <h2 className="text-xl font-semibold text-[var(--z-text-primary)]">Create New Project</h2>
          <p className="mt-1 text-sm text-[var(--z-text-muted)]">
            Start a new project and add videos from the next steps.
          </p>

          <form className="mt-4 space-y-3" onSubmit={(event) => void onCreateProject(event)}>
            <div className="space-y-1">
              <label className="text-xs font-semibold uppercase tracking-wider text-[var(--z-text-muted)]">
                Title
              </label>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Podcast Episode 12"
                className="w-full rounded-lg border border-[var(--z-border)]/60 bg-[var(--z-bg-base)]/80 px-3 py-2 text-sm text-[var(--z-text-primary)] outline-none ring-0 transition focus:border-[var(--z-status-info)]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold uppercase tracking-wider text-[var(--z-text-muted)]">
                Description
              </label>
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={4}
                placeholder="Short project summary and editorial objective"
                className="w-full resize-none rounded-lg border border-[var(--z-border)]/60 bg-[var(--z-bg-base)]/80 px-3 py-2 text-sm text-[var(--z-text-primary)] outline-none transition focus:border-[var(--z-status-info)]"
              />
            </div>
            <button
              type="submit"
              disabled={isCreating}
              className="w-full rounded-lg border border-[var(--z-border)] bg-[var(--z-bg-elevated)] px-4 py-2 text-sm font-semibold text-[var(--z-text-primary)] transition hover:translate-y-[-1px] hover:bg-[var(--z-bg-muted)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isCreating ? 'Creating...' : 'Create Project'}
            </button>
          </form>

          {error && (
            <div className="mt-4 rounded-lg border border-[var(--z-status-danger)]/50 bg-[var(--z-status-danger)]/10 px-3 py-2 text-sm text-[var(--z-status-danger)]">
              {error}
            </div>
          )}
        </aside>
      </section>
    </div>
  )
}
