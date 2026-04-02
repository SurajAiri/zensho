import { useEffect, useRef, useState } from 'react'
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

/** Human-readable label for every project display status. */
function formatProjectStatus(status: string): string {
  switch (status) {
    case 'created':
      return 'Created'
    case 'queued':
      return 'Queued'
    case 'processing_videos':
      return 'Processing'
    case 'in_progress':
      return 'In Progress'
    case 'completed':
      return 'Completed'
    case 'failed':
      return 'Failed'
    case 'failed_assets':
      return 'Asset Failed'
    default:
      return status
        .split('_')
        .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
        .join(' ')
  }
}

/** True when a project status means we should keep polling. */
function isActiveStatus(status: string): boolean {
  return status === 'processing_videos' || status === 'queued' || status === 'in_progress'
}

export function HomeScreen({ onGoToSettings, onOpenProject }: HomeScreenProps): React.JSX.Element {
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [dialogMode, setDialogMode] = useState<'create' | 'edit'>('create')
  const [editProjectId, setEditProjectId] = useState<string | null>(null)
  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')

  // Whether any project is actively processing (drives auto-poll)
  const [hasActiveProcessing, setHasActiveProcessing] = useState(false)
  const pollingTimerRef = useRef<number | undefined>(undefined)
  const isPollingActiveRef = useRef(false)

  const refreshProjects = async (showLoading = false): Promise<void> => {
    if (showLoading) setLoading(true)
    try {
      const response = await api.listProjects()
      const sorted = response.sort(
        (a, b) => new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime()
      )
      setProjects(sorted)

      // Drive polling based on whether any project needs it
      const anyActive = sorted.some((p) => isActiveStatus(p.status))
      setHasActiveProcessing(anyActive)
    } catch (fetchError) {
      toast.error(fetchError instanceof Error ? fetchError.message : 'Could not load projects')
    } finally {
      if (showLoading) setLoading(false)
    }
  }

  // Initial load
  useEffect(() => {
    void refreshProjects(true)
  }, [])

  // Auto-poll while any project is actively processing
  useEffect(() => {
    if (!hasActiveProcessing) {
      // Clear any existing timer if nothing is processing
      if (pollingTimerRef.current !== undefined) {
        window.clearTimeout(pollingTimerRef.current)
        pollingTimerRef.current = undefined
      }
      isPollingActiveRef.current = false
      return
    }

    if (isPollingActiveRef.current) return // already running
    isPollingActiveRef.current = true

    const poll = (): void => {
      pollingTimerRef.current = window.setTimeout(async () => {
        await refreshProjects(false)
        // Schedule next tick only if still active
        if (isPollingActiveRef.current) {
          poll()
        }
      }, 3000)
    }

    poll()

    return () => {
      isPollingActiveRef.current = false
      if (pollingTimerRef.current !== undefined) {
        window.clearTimeout(pollingTimerRef.current)
        pollingTimerRef.current = undefined
      }
    }
  }, [hasActiveProcessing])

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (): void => setOpenDropdownId(null)
    window.addEventListener('click', handleClickOutside)
    return () => window.removeEventListener('click', handleClickOutside)
  }, [])

  // ESC closes dialog
  useEffect(() => {
    if (!isDialogOpen) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !isSaving) setIsDialogOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isDialogOpen, isSaving])

  const handleEditClick = (project: ProjectSummary): void => {
    setDialogMode('edit')
    setEditProjectId(project.id)
    setName(project.name)
    setDescription(project.description || '')
    setIsDialogOpen(true)
  }

  const handleDeleteProject = async (projectId: string): Promise<void> => {
    if (!confirm('Are you sure you want to delete this project? This action cannot be undone.'))
      return
    try {
      await api.deleteProject(projectId)
      toast.success('Project deleted successfully')
      await refreshProjects(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to delete project')
    }
  }

  const onSaveProject = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()

    if (!name.trim()) {
      toast.error('Project name is required.')
      return
    }

    setIsSaving(true)
    try {
      if (dialogMode === 'create') {
        await api.createProject({
          name: name.trim(),
          description: description.trim() ? description.trim() : null
        })
        toast.success('Project created successfully!')
      } else if (dialogMode === 'edit' && editProjectId) {
        await api.updateProject(editProjectId, {
          name: name.trim(),
          description: description.trim() ? description.trim() : null
        })
        toast.success('Project updated successfully!')
      }
      setName('')
      setDescription('')
      setIsDialogOpen(false)
      await refreshProjects(false)
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : 'Project save failed')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <header className="rounded-3xl bg-surface/50 p-6 shadow-elevated border border-white/5 backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-content">Projects</h1>
            <p className="mt-1.5 text-[15px] text-content-muted">
              Keep it simple: create a project or open an existing one.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {/* Global processing indicator */}
            {hasActiveProcessing && (
              <div className="flex items-center gap-2 rounded-xl bg-warning/10 border border-warning/20 px-3 py-2">
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-warning opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-warning" />
                </span>
                <span className="text-[12px] font-semibold text-warning">Processing</span>
              </div>
            )}
            <button
              type="button"
              onClick={() => void refreshProjects(true)}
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
        {/* New Project card */}
        <button
          type="button"
          onClick={() => {
            setDialogMode('create')
            setName('')
            setDescription('')
            setEditProjectId(null)
            setIsDialogOpen(true)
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
            const isProcessing = project.status === 'processing_videos'
            const hasFailed = project.status === 'failed_assets' || project.failed_count > 0

            return (
              <article
                key={project.id}
                onClick={() => onOpenProject(project.id)}
                style={{ animationDelay: `${index * 50}ms` }}
                className={`group relative flex h-[160px] cursor-pointer flex-col rounded-3xl bg-surface/60 p-5 shadow-panel border transition-all duration-300 hover:-translate-y-1 hover:bg-surface hover:shadow-elevated fade-in-up ${
                  isProcessing
                    ? 'border-warning/20 hover:border-warning/30'
                    : 'border-white/5 hover:border-white/10'
                }`}
              >
                {/* Subtle processing glow on the card */}
                {isProcessing && (
                  <div className="pointer-events-none absolute inset-0 rounded-3xl bg-warning/[0.03]" />
                )}

                <div className="flex items-start justify-between gap-3 relative">
                  <h3 className="line-clamp-1 text-[17px] font-bold text-content flex-1">
                    {project.name}
                  </h3>
                  <div className="flex items-center gap-2 shrink-0">
                    {/* Status badge */}
                    <div className="flex items-center gap-1.5">
                      {isProcessing && (
                        <span className="relative flex h-2 w-2 shrink-0">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-warning opacity-60" />
                          <span className="relative inline-flex h-2 w-2 rounded-full bg-warning" />
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] uppercase tracking-wider font-bold ${statusBadgeClasses[tone]}`}
                      >
                        {formatProjectStatus(project.status)}
                      </span>
                    </div>

                    {/* Three-dot menu */}
                    <div className="relative" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() =>
                          setOpenDropdownId(openDropdownId === project.id ? null : project.id)
                        }
                        className="p-1 -ml-1 text-content-muted hover:text-content hover:bg-white/10 rounded-lg transition-colors"
                      >
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z"
                          />
                        </svg>
                      </button>
                      {openDropdownId === project.id && (
                        <div className="absolute right-0 top-full mt-1 w-36 rounded-xl bg-surface/95 shadow-elevated border border-white/10 overflow-hidden z-[100] backdrop-blur-xl fade-in-up">
                          <button
                            onClick={() => {
                              setOpenDropdownId(null)
                              handleEditClick(project)
                            }}
                            className="w-full text-left px-4 py-2.5 text-[13px] font-medium text-content hover:bg-white/10 transition-colors"
                          >
                            Edit Project
                          </button>
                          <button
                            onClick={() => {
                              setOpenDropdownId(null)
                              void handleDeleteProject(project.id)
                            }}
                            className="w-full text-left px-4 py-2.5 text-[13px] font-medium text-danger hover:bg-danger/10 transition-colors"
                          >
                            Delete Project
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <p className="mt-2 line-clamp-2 text-[14px] text-content-muted leading-relaxed flex-1">
                  {project.description || 'No description provided.'}
                </p>

                <div className="mt-auto pt-4 flex flex-wrap items-center gap-2">
                  <span className="rounded-lg bg-base/80 px-2.5 py-1 text-[12px] font-medium text-content-muted shadow-sm border border-white/5">
                    Videos: <span className="text-content">{project.video_count}</span>
                  </span>
                  {/* Processing count chip */}
                  {project.processing_count > 0 && (
                    <span className="rounded-lg bg-warning/10 border border-warning/20 px-2.5 py-1 text-[12px] font-medium text-warning">
                      {project.processing_count} processing
                    </span>
                  )}
                  {/* Failed count chip (only when not currently processing) */}
                  {!isProcessing && hasFailed && project.failed_count > 0 && (
                    <span className="rounded-lg bg-danger/10 border border-danger/20 px-2.5 py-1 text-[12px] font-medium text-danger">
                      {project.failed_count} failed
                    </span>
                  )}
                  <span className="rounded-lg bg-base/80 px-2.5 py-1 text-[12px] font-mono text-content-muted/80 shadow-sm border border-white/5">
                    {project.id.slice(0, 8)}
                  </span>
                </div>
              </article>
            )
          })
        )}
      </section>

      {/* Create / Edit dialog */}
      {isDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4 backdrop-blur-sm transition-opacity duration-300"
          onClick={() => {
            if (!isSaving) setIsDialogOpen(false)
          }}
        >
          <div
            className="w-full max-w-md scale-100 rounded-[2rem] bg-surface/95 p-8 shadow-2xl border border-white/10 backdrop-blur-xl transition-transform duration-300"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-6 flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-content">
                  {dialogMode === 'create' ? 'Create Project' : 'Edit Project'}
                </h2>
                <p className="mt-1 text-sm text-content-muted">
                  {dialogMode === 'create'
                    ? 'Give your new workspace a name.'
                    : 'Update your project details.'}
                </p>
              </div>
            </div>

            <form className="space-y-5" onSubmit={(event) => void onSaveProject(event)}>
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
                  onClick={() => setIsDialogOpen(false)}
                  disabled={isSaving}
                  className="rounded-xl px-4 py-2.5 text-[14px] font-semibold text-content-muted transition-colors hover:bg-base hover:text-content disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="rounded-xl bg-content px-6 py-2.5 text-[14px] font-bold text-base transition-all hover:-translate-y-0.5 hover:shadow-glow disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-none"
                >
                  {isSaving ? 'Saving...' : dialogMode === 'create' ? 'Create now' : 'Save changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
