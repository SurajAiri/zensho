import { useEffect, useMemo, useState } from 'react'

import { api } from '@renderer/lib/api'
import { getStatusTone } from '@renderer/theme/colors'
import type { ProjectSummary } from '@renderer/types/api'

type HomeScreenProps = {
  onGoToSettings: () => void
}

const statusBadgeClasses: Record<string, string> = {
  success: 'bg-[var(--z-status-success)]/16 text-[var(--z-status-success)]',
  warning: 'bg-[var(--z-status-warning)]/16 text-[var(--z-status-warning)]',
  danger: 'bg-[var(--z-status-danger)]/16 text-[var(--z-status-danger)]',
  info: 'bg-[var(--z-status-info)]/16 text-[var(--z-status-info)]'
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
      <header className="rounded-2xl bg-[var(--z-bg-surface)]/72 p-6 shadow-[0_28px_65px_-44px_rgba(0,0,0,0.88)] backdrop-blur-md">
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
            className="rounded-lg bg-[var(--z-bg-elevated)]/95 px-4 py-2 text-sm font-medium text-[var(--z-text-primary)] shadow-[0_14px_26px_-20px_rgba(0,0,0,0.9)] transition hover:translate-y-[-1px] hover:bg-[var(--z-bg-muted)]"
          >
            Open Settings
          </button>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-[var(--z-bg-base)]/62 px-4 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
            <div className="text-xs uppercase tracking-wider text-[var(--z-text-muted)]">Total</div>
            <div className="mt-1 text-2xl font-semibold text-[var(--z-text-primary)]">
              {stats.total}
            </div>
          </div>
          <div className="rounded-xl bg-[var(--z-bg-base)]/62 px-4 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
            <div className="text-xs uppercase tracking-wider text-[var(--z-text-muted)]">
              Processing
            </div>
            <div className="mt-1 text-2xl font-semibold text-[var(--z-status-warning)]">
              {stats.processing}
            </div>
          </div>
          <div className="rounded-xl bg-[var(--z-bg-base)]/62 px-4 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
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
        <div className="rounded-2xl bg-[var(--z-bg-surface)]/68 p-5 shadow-[0_24px_60px_-42px_rgba(0,0,0,0.9)] backdrop-blur-md">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-semibold text-[var(--z-text-primary)]">
              Existing Projects
            </h2>
            <button
              type="button"
              onClick={() => void loadProjects()}
              className="rounded-md bg-[var(--z-bg-elevated)]/88 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--z-text-primary)] shadow-[0_10px_22px_-18px_rgba(0,0,0,0.9)] transition hover:bg-[var(--z-bg-muted)]"
            >
              Refresh
            </button>
          </div>

          {loading ? (
            <div className="rounded-xl bg-[var(--z-bg-base)]/68 p-6 text-sm text-[var(--z-text-muted)] shadow-[inset_0_1px_0_rgba(255,255,255,0.02)]">
              Loading projects...
            </div>
          ) : projects.length === 0 ? (
            <div className="rounded-xl bg-[var(--z-bg-base)]/60 p-6 text-sm text-[var(--z-text-muted)] shadow-[inset_0_0_0_1px_rgba(105,129,141,0.22)]">
              No projects yet. Create your first project from the panel on the right.
            </div>
          ) : (
            <div className="grid gap-3">
              {projects.map((project) => {
                const tone = getStatusTone(project.status)
                return (
                  <article
                    key={project.id}
                    className="rounded-xl bg-[var(--z-bg-base)]/72 p-4 shadow-[0_18px_36px_-30px_rgba(0,0,0,0.9)] transition duration-150 hover:translate-y-[-1px] hover:bg-[var(--z-bg-elevated)]/48"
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
                        className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${statusBadgeClasses[tone]}`}
                      >
                        {formatStatus(project.status)}
                      </span>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-3 text-xs text-[var(--z-text-muted)]">
                      <span className="rounded-md bg-[var(--z-bg-surface)]/88 px-2 py-1">
                        Videos: {project.video_count}
                      </span>
                      <span className="rounded-md bg-[var(--z-bg-surface)]/88 px-2 py-1">
                        ID: {project.id.slice(0, 8)}
                      </span>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>

        <aside className="rounded-2xl bg-[var(--z-bg-surface)]/68 p-5 shadow-[0_24px_60px_-42px_rgba(0,0,0,0.9)] backdrop-blur-md">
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
                className="w-full rounded-lg bg-[var(--z-bg-base)]/82 px-3 py-2 text-sm text-[var(--z-text-primary)] outline-none ring-0 shadow-[inset_0_0_0_1px_rgba(105,129,141,0.2)] transition focus:shadow-[inset_0_0_0_1.5px_rgba(123,168,203,0.85)]"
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
                className="w-full resize-none rounded-lg bg-[var(--z-bg-base)]/82 px-3 py-2 text-sm text-[var(--z-text-primary)] outline-none shadow-[inset_0_0_0_1px_rgba(105,129,141,0.2)] transition focus:shadow-[inset_0_0_0_1.5px_rgba(123,168,203,0.85)]"
              />
            </div>
            <button
              type="submit"
              disabled={isCreating}
              className="w-full rounded-lg bg-[var(--z-bg-elevated)]/95 px-4 py-2 text-sm font-semibold text-[var(--z-text-primary)] shadow-[0_16px_30px_-22px_rgba(0,0,0,0.88)] transition hover:translate-y-[-1px] hover:bg-[var(--z-bg-muted)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isCreating ? 'Creating...' : 'Create Project'}
            </button>
          </form>

          {error && (
            <div className="mt-4 rounded-lg bg-[var(--z-status-danger)]/12 px-3 py-2 text-sm text-[var(--z-status-danger)] shadow-[inset_0_0_0_1px_rgba(212,109,109,0.32)]">
              {error}
            </div>
          )}
        </aside>
      </section>
    </div>
  )
}
