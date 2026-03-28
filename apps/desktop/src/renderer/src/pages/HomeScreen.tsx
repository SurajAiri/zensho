import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { api } from '@renderer/lib/api'
import { getStatusTone } from '@renderer/theme/colors'
import type { ProjectSummary } from '@renderer/types/api'

type HomeScreenProps = {
  onGoToSettings: () => void
  onOpenProject: (projectId: string) => void
}

const statusBadgeClasses: Record<string, string> = {
  success: 'bg-success/15 text-success',
  warning: 'bg-warning/15 text-warning',
  danger: 'bg-danger/15 text-danger',
  info: 'bg-info/15 text-info'
}

function formatStatus(status: string): string {
  return status
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

export function HomeScreen({ onGoToSettings, onOpenProject }: HomeScreenProps): React.JSX.Element {
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [isCreating, setIsCreating] = useState(false)
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')

  const loadProjects = async (): Promise<void> => {
    setLoading(true)

    try {
      const response = await api.listProjects()
      setProjects(response)
    } catch (fetchError) {
      toast.error(fetchError instanceof Error ? fetchError.message : 'Could not load projects')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadProjects()
  }, [])

  useEffect(() => {
    if (!isCreateDialogOpen) {
      return
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !isCreating) {
        setIsCreateDialogOpen(false)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [isCreateDialogOpen, isCreating])

  const onCreateProject = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()

    if (!name.trim()) {
      toast.error('Project name is required.')
      return
    }

    setIsCreating(true)

    try {
      await api.createProject({
        name: name.trim(),
        description: description.trim() ? description.trim() : null
      })
      toast.success('Project created successfully!')
      setName('')
      setDescription('')
      setIsCreateDialogOpen(false)
      await loadProjects()
    } catch (createError) {
      toast.error(createError instanceof Error ? createError.message : 'Project creation failed')
    } finally {
      setIsCreating(false)
    }
  }

  return (
    <div className="space-y-6">
      <header className="rounded-3xl bg-surface/50 p-6 shadow-elevated border border-white/5 backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-content">
              Projects
            </h1>
            <p className="mt-1.5 text-[15px] text-content-muted">
              Keep it simple: create a project or open an existing one.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void loadProjects()}
              className="rounded-xl bg-elevated/70 px-4 py-2.5 text-[13px] font-semibold text-content transition-colors duration-200 hover:bg-muted shadow-sm border border-white/10"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={onGoToSettings}
              className="rounded-xl bg-elevated/70 px-4 py-2.5 text-[13px] font-semibold text-content transition-colors duration-200 hover:bg-muted shadow-sm border border-white/10"
            >
              Settings
            </button>
          </div>
        </div>
      </header>

      <section className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        <button
          type="button"
          onClick={() => {
            setIsCreateDialogOpen(true)
          }}
          className="group relative flex h-[160px] flex-col justify-center items-center overflow-hidden rounded-3xl bg-surface/40 p-5 text-center shadow-panel border border-brand-medium/20 text-content transition-all duration-300 hover:-translate-y-1 hover:bg-brand-medium/10 hover:shadow-elevated hover:border-brand-medium/40"
        >
          <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-base/80 text-3xl font-light text-content shadow-sm transition-transform duration-300 group-hover:scale-110 group-hover:bg-base">
            +
          </span>
          <h2 className="text-[16px] font-semibold text-content">New Project</h2>
          <p className="mt-1 text-[13px] text-content-muted">Start fresh</p>
        </button>

        {loading ? (
          <article className="col-span-1 flex h-[160px] items-center justify-center rounded-3xl bg-surface/30 border border-white/5 p-5 text-[14px] text-content-muted shadow-panel backdrop-blur-md">
            Loading your projects...
          </article>
        ) : projects.length === 0 ? (
          <article className="col-span-1 md:col-span-2 flex h-[160px] items-center justify-center rounded-3xl bg-surface/30 border border-white/5 p-5 text-[14px] text-content-muted shadow-panel backdrop-blur-md">
            No projects yet. Create your first one to get started.
          </article>
        ) : (
          projects.map((project, index) => {
            const tone = getStatusTone(project.status)
            return (
              <article
                key={project.id}
                onClick={() => onOpenProject(project.id)}
                style={{ animationDelay: `${index * 50}ms` }}
                className="group relative flex h-[160px] cursor-pointer flex-col rounded-3xl bg-surface/60 p-5 shadow-panel border border-white/5 transition-all duration-300 hover:-translate-y-1 hover:bg-surface hover:shadow-elevated hover:border-white/10 fade-in-up"
              >
                <div className="flex items-start justify-between gap-3">
                  <h3 className="line-clamp-1 text-[17px] font-bold text-content">
                    {project.name}
                  </h3>
                  <span
                    className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[10px] uppercase tracking-wider font-bold ${statusBadgeClasses[tone]}`}
                  >
                    {formatStatus(project.status)}
                  </span>
                </div>
                <p className="mt-2 line-clamp-2 text-[14px] text-content-muted leading-relaxed flex-1">
                  {project.description || 'No description provided.'}
                </p>
                <div className="mt-auto pt-4 flex flex-wrap items-center gap-2">
                  <span className="rounded-lg bg-base/80 px-2.5 py-1 text-[12px] font-medium text-content-muted shadow-sm border border-white/5">
                    Videos: <span className="text-content">{project.video_count}</span>
                  </span>
                  <span className="rounded-lg bg-base/80 px-2.5 py-1 text-[12px] font-mono text-content-muted/80 shadow-sm border border-white/5">
                    {project.id.slice(0, 8)}
                  </span>
                </div>
              </article>
            )
          })
        )}
      </section>

      {isCreateDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4 backdrop-blur-sm transition-opacity duration-300"
          onClick={() => {
            if (!isCreating) {
              setIsCreateDialogOpen(false)
            }
          }}
        >
          <div
            className="w-full max-w-md scale-100 rounded-[2rem] bg-surface/95 p-8 shadow-2xl border border-white/10 backdrop-blur-xl transition-transform duration-300"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-6 flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-content">Create Project</h2>
                <p className="mt-1 text-sm text-content-muted">Give your new workspace a name.</p>
              </div>
            </div>

            <form className="space-y-5" onSubmit={(event) => void onCreateProject(event)}>
              <div className="space-y-1.5">
                <label className="px-1 text-[12px] font-bold uppercase tracking-wider text-content-muted">
                  Project Title
                </label>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="E.g. Summer Vlog"
                  autoFocus
                  className="w-full rounded-2xl bg-base border border-white/10 px-4 py-3.5 text-[15px] font-medium text-content outline-none transition-all focus:border-brand-medium/60 focus:ring-4 focus:ring-brand-medium/10"
                />
              </div>
              <div className="space-y-1.5">
                <label className="px-1 text-[12px] font-bold uppercase tracking-wider text-content-muted">
                  Description <span className="opacity-60 font-normal">(Optional)</span>
                </label>
                <textarea
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  rows={3}
                  placeholder="What is this project about?"
                  className="w-full resize-none rounded-2xl bg-base border border-white/10 px-4 py-3.5 text-[15px] text-content outline-none transition-all focus:border-brand-medium/60 focus:ring-4 focus:ring-brand-medium/10"
                />
              </div>
              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setIsCreateDialogOpen(false)}
                  disabled={isCreating}
                  className="rounded-xl px-4 py-2.5 text-[14px] font-semibold text-content-muted transition-colors hover:bg-base hover:text-content disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="rounded-xl bg-content px-6 py-2.5 text-[14px] font-bold text-base transition-all hover:-translate-y-0.5 hover:shadow-glow disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-none"
                >
                  {isCreating ? 'Creating...' : 'Create now'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
