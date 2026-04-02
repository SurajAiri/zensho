import type { ProjectDetail, ProjectStatusResponse, AvailableModelGroup } from '@renderer/types/api'
import { api } from '@renderer/lib/api'
import { getStatusTone } from '@renderer/theme/colors'
import { toast } from 'sonner'
import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'

type AssetsPanelProps = {
  project: ProjectDetail
  projectStatus: ProjectStatusResponse | null
  activeVideoId: string | null
  onSelectVideo: (videoId: string) => void
  onNavigateToEdit?: (videoId: string) => void
  onProjectUpdated: () => void
}

const statusBadgeClasses: Record<string, string> = {
  success: 'bg-success/15 text-success',
  warning: 'bg-warning/15 text-warning',
  danger: 'bg-danger/15 text-danger',
  info: 'bg-info/15 text-info'
}

function formatStatus(status: string): string {
  switch (status) {
    case 'unprocessed':
      return 'Unprocessed'
    case 'queued':
      return 'Queued'
    case 'pre_processing':
      return 'Pre Processing'
    case 'transcribing':
      return 'Transcribing'
    case 'rough_cutting':
      return 'Rough Cutting'
    case 'completed':
      return 'Completed'
    case 'failed':
      return 'Failed'
    default:
      return status
        .split('_')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ')
  }
}

export function AssetsPanel({
  project,
  projectStatus,
  activeVideoId,
  onSelectVideo,
  onNavigateToEdit,
  onProjectUpdated
}: AssetsPanelProps) {
  const [isProcessing, setIsProcessing] = useState(false)
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const [draggedItemIndex, setDraggedItemIndex] = useState<number | null>(null)
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null)

  const [selectedModel, setSelectedModel] = useState<string | null>(null)
  const [draftModel, setDraftModel] = useState<string | null>(null)
  const [availableModels, setAvailableModels] = useState<AvailableModelGroup[]>([])
  const [isModelDialogOpen, setIsModelDialogOpen] = useState(false)

  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null)
  const [isHeaderMenuOpen, setIsHeaderMenuOpen] = useState(false)

  const [reprocessTarget, setReprocessTarget] = useState<
    { type: 'project' } | { type: 'video'; id: string } | null
  >(null)
  const [forceType, setForceType] = useState<string>('rough_cut')

  useEffect(() => {
    api
      .listModels()
      .then((res) => {
        setSelectedModel((current) => current || res.default_model)
        setAvailableModels(res.available_models)
      })
      .catch(console.error)
  }, [])

  useEffect(() => {
    const handleClickOutside = () => {
      setOpenDropdownId(null)
      setIsHeaderMenuOpen(false)
    }
    window.addEventListener('click', handleClickOutside)
    return () => window.removeEventListener('click', handleClickOutside)
  }, [])

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault()
    if (e.dataTransfer.types.includes('Files')) {
      setIsDraggingFile(true)
    }
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    if (e.dataTransfer.types.includes('Files')) {
      setIsDraggingFile(true)
    }
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    const rect = e.currentTarget.getBoundingClientRect()
    if (
      e.clientX <= rect.left ||
      e.clientX >= rect.right ||
      e.clientY <= rect.top ||
      e.clientY >= rect.bottom
    ) {
      setIsDraggingFile(false)
    }
  }

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    setIsDraggingFile(false)

    if (e.dataTransfer.types.includes('Files')) {
      const paths: string[] = []
      for (let i = 0; i < e.dataTransfer.files.length; i++) {
        const file = e.dataTransfer.files[i]
        const filePath = window.desktopApi.getPathForFile(file)
        if (filePath) {
          paths.push(filePath)
        }
      }

      if (paths.length > 0) {
        try {
          // Add them sequentially
          for (const path of paths) {
            await api.addVideo(project.id, { path })
          }
          toast.success(`Added ${paths.length} video(s)`)
          onProjectUpdated()
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'Failed to add video')
        }
      } else if (e.dataTransfer.files.length > 0) {
        toast.error('Could not determine file paths. Please use "Add Video" button.')
      }
    }
  }

  const handleCardDragStart = (e: React.DragEvent, index: number) => {
    e.dataTransfer.setData('sourceIndex', index.toString())
    e.dataTransfer.effectAllowed = 'move'
    setDraggedItemIndex(index)
  }

  const handleCardDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault()
    if (draggedItemIndex !== null && draggedItemIndex !== index) {
      setDragOverIndex(index)
    }
  }

  const handleCardDrop = async (e: React.DragEvent, dropIndex: number) => {
    e.preventDefault()
    e.stopPropagation() // Prevent bubbling up to the file drop handler
    setDragOverIndex(null)
    setDraggedItemIndex(null)

    const sourceIndexStr = e.dataTransfer.getData('sourceIndex')
    if (!sourceIndexStr) return // Might be a file

    const sourceIndex = parseInt(sourceIndexStr, 10)
    if (isNaN(sourceIndex) || sourceIndex === dropIndex) return

    const newOrder = [...project.video_orders]
    const [movedItem] = newOrder.splice(sourceIndex, 1)
    newOrder.splice(dropIndex, 0, movedItem)

    await updateOrder(newOrder)
  }

  const handleAddVideo = async () => {
    try {
      const paths = await window.desktopApi.selectVideoFiles()
      if (paths && paths.length > 0) {
        // Add them sequentially
        for (const path of paths) {
          await api.addVideo(project.id, { path })
        }
        toast.success(`Added ${paths.length} video(s)`)
        onProjectUpdated()
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add video')
    }
  }

  const handleProcessAll = async () => {
    setIsProcessing(true)
    try {
      await api.processProject(project.id, selectedModel || undefined)
      toast.success('Started processing unprocessed videos')
      onProjectUpdated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to start processing')
    } finally {
      setIsProcessing(false)
    }
  }

  const handleForceProcessAll = (e: React.MouseEvent) => {
    e.stopPropagation()
    setIsHeaderMenuOpen(false)
    setReprocessTarget({ type: 'project' })
  }

  const handleProcessVideo = (videoId: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setReprocessTarget({ type: 'video', id: videoId })
  }

  const confirmProcess = async () => {
    if (!reprocessTarget) return
    setIsProcessing(true)
    const ft = forceType === 'normal' ? undefined : forceType
    try {
      if (reprocessTarget.type === 'project') {
        await api.processProject(project.id, selectedModel || undefined, ft)
        toast.success('Started processing videos')
      } else {
        await api.processVideo(project.id, reprocessTarget.id, selectedModel || undefined, ft)
        toast.success('Started processing video')
      }
      onProjectUpdated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to start processing')
    } finally {
      setIsProcessing(false)
      setReprocessTarget(null)
    }
  }

  const handleToggleEnable = async (videoId: string, enabled: boolean, e: React.MouseEvent) => {
    e.stopPropagation()
    try {
      await api.updateVideo(project.id, videoId, { enabled })
      toast.success(enabled ? 'Video enabled' : 'Video disabled')
      onProjectUpdated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to enable/disable video')
    }
  }

  const handleRemoveVideo = async (videoId: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!confirm('Are you sure you want to remove this video?')) return

    try {
      await api.removeVideo(project.id, videoId)
      toast.success('Video removed')
      onProjectUpdated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to remove video')
    }
  }

  const handleMoveUp = async (idx: number, e: React.MouseEvent) => {
    e.stopPropagation()
    if (idx === 0) return
    const newOrder = [...project.video_orders]
    const temp = newOrder[idx]
    newOrder[idx] = newOrder[idx - 1]
    newOrder[idx - 1] = temp
    await updateOrder(newOrder)
  }

  const handleMoveDown = async (idx: number, e: React.MouseEvent) => {
    e.stopPropagation()
    if (idx === project.video_orders.length - 1) return
    const newOrder = [...project.video_orders]
    const temp = newOrder[idx]
    newOrder[idx] = newOrder[idx + 1]
    newOrder[idx + 1] = temp
    await updateOrder(newOrder)
  }

  const updateOrder = async (newOrder: string[]) => {
    try {
      await api.reorderVideos(project.id, newOrder)
      onProjectUpdated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to reorder')
    }
  }

  const handleSortByName = async () => {
    if (project.video_orders.length <= 1) return
    const newOrder = [...project.video_orders].sort((a, b) => {
      const nameA = project.videos[a]?.name || ''
      const nameB = project.videos[b]?.name || ''
      return nameA.localeCompare(nameB)
    })

    const hasChanged = newOrder.some((id, index) => id !== project.video_orders[index])
    if (!hasChanged) {
      toast.info('Already sorted by name')
      return
    }

    try {
      await api.reorderVideos(project.id, newOrder)
      toast.success('Sorted by name')
      onProjectUpdated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to sort')
    }
  }

  const hasProcessedVideo = project.video_orders.some((id) => {
    const status =
      projectStatus?.videos.find((v) => v.video_id === id)?.status || project.videos[id]?.status
    return status === 'completed' || status === 'failed'
  })

  return (
    <div
      className={`flex h-full w-full flex-col overflow-y-auto overflow-x-hidden p-6 transition-colors ${
        isDraggingFile ? 'bg-brand-medium/5 border-2 border-dashed border-brand-medium/50' : ''
      }`}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="mb-6 flex items-center justify-between z-30 relative">
        <div className="flex flex-col">
          <h2 className="text-xl font-bold text-content">Project Assets</h2>
          {selectedModel && (
            <button
              onClick={() => {
                setDraftModel(selectedModel)
                setIsModelDialogOpen(true)
              }}
              className="text-[12px] font-mono font-medium text-brand-medium/90 mt-1 flex items-center gap-1.5 opacity-80 bg-brand-medium/5 w-fit px-2 py-0.5 rounded-full border border-brand-medium/20 text-content-muted cursor-pointer hover:opacity-100 transition-opacity"
            >
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M13 10V3L4 14h7v7l9-11h-7z"
                />
              </svg>
              {selectedModel}
            </button>
          )}
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleSortByName}
            disabled={project.video_orders.length <= 1}
            className="rounded-lg bg-surface px-4 py-2 text-sm font-medium text-content border border-white/10 hover:bg-white/5 transition-colors disabled:opacity-50"
            title="Sort sequentially by name"
          >
            Sort (A-Z)
          </button>

          <button
            onClick={handleProcessAll}
            disabled={isProcessing || project.video_orders.length === 0}
            className="rounded-lg bg-surface px-4 py-2 text-sm font-medium text-content border border-white/10 hover:bg-white/5 transition-colors disabled:opacity-50"
          >
            Process All
          </button>

          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setIsHeaderMenuOpen(!isHeaderMenuOpen)}
              disabled={!hasProcessedVideo}
              className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface border border-white/10 hover:bg-white/5 disabled:opacity-50 text-content-muted hover:text-content transition-colors"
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
            {isHeaderMenuOpen && (
              <div className="absolute right-0 top-full mt-1 w-48 rounded-xl bg-surface/95 shadow-elevated border border-white/10 overflow-hidden z-[100] backdrop-blur-xl fade-in-up">
                <button
                  onClick={() => {
                    setIsHeaderMenuOpen(false)
                    setDraftModel(selectedModel)
                    setIsModelDialogOpen(true)
                  }}
                  className="w-full text-left px-4 py-2.5 text-[13px] font-medium text-content hover:bg-white/10 transition-colors"
                >
                  Change LLM Model
                </button>
                <button
                  onClick={handleForceProcessAll}
                  className="w-full text-left px-4 py-2.5 text-[13px] font-medium text-content hover:bg-white/10 transition-colors"
                >
                  Force Reprocess All
                </button>
              </div>
            )}
          </div>

          <button
            onClick={handleAddVideo}
            className="rounded-lg bg-brand-medium px-4 py-2 text-sm font-medium text-white shadow-glow hover:bg-brand-medium/90 transition-colors"
          >
            + Add Video
          </button>
        </div>
      </div>

      {/* Processing banner — shown when any video is queued or in-pipeline */}
      {(() => {
        if (!projectStatus) return null
        const activeStates = new Set(['queued', 'pre_processing', 'transcribing', 'rough_cutting'])
        const activeVideos = projectStatus.videos.filter((v) => activeStates.has(v.status))
        if (activeVideos.length === 0) return null
        const processingNow = activeVideos.filter((v) => v.status !== 'queued')
        const queuedOnly = activeVideos.filter((v) => v.status === 'queued')
        return (
          <div className="mb-4 flex items-center gap-3 rounded-2xl bg-warning/8 border border-warning/20 px-4 py-3">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-warning opacity-50" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-warning" />
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-semibold text-warning">
                {processingNow.length > 0
                  ? `Processing ${processingNow.length} video${processingNow.length > 1 ? 's' : ''}…`
                  : `${queuedOnly.length} video${queuedOnly.length > 1 ? 's' : ''} queued`}
              </p>
              {queuedOnly.length > 0 && processingNow.length > 0 && (
                <p className="text-[11px] text-warning/70 mt-0.5">
                  {queuedOnly.length} more in queue
                </p>
              )}
            </div>
            <span className="text-[11px] font-mono text-warning/60 shrink-0">
              {activeVideos.length} / {projectStatus.videos.length}
            </span>
          </div>
        )
      })()}

      <div className="flex flex-col gap-3 relative z-10">
        {project.video_orders.length === 0 ? (
          <div className="flex h-40 items-center justify-center rounded-2xl border border-dashed border-white/10 bg-surface/30">
            <p className="text-sm text-content-muted">No videos added yet.</p>
          </div>
        ) : (
          project.video_orders.map((videoId, index) => {
            const video = project.videos[videoId]
            // Live status from polling (has queue overlay from backend)
            const liveVideoInfo = projectStatus?.videos.find((v) => v.video_id === videoId)
            // Prefer live status (reflects queue state), fall back to stored status
            const statusStr = liveVideoInfo?.status ?? video.status
            const queuePosition = liveVideoInfo?.queue_position ?? null
            const tone = getStatusTone(statusStr)
            const isActive = activeVideoId === videoId
            // A video is "unprocessed" if it's never gone through the pipeline
            const isUnprocessed = statusStr === 'unprocessed'
            // A video that can be re-processed (has prior results)
            const isReprocessable =
              statusStr === 'completed' || statusStr === 'failed'

            return (
              <div
                key={videoId}
                style={{ zIndex: openDropdownId === videoId ? 50 : 1 }}
                draggable
                onDragStart={(e) => handleCardDragStart(e, index)}
                onDragOver={(e) => handleCardDragOver(e, index)}
                onDrop={(e) => handleCardDrop(e, index)}
                onDragEnd={() => {
                  setDragOverIndex(null)
                  setDraggedItemIndex(null)
                }}
                onClick={() => onSelectVideo(videoId)}
                onDoubleClick={(e) => {
                  e.stopPropagation()
                  if (video.enabled === false) {
                    toast.info('Video is disabled.')
                    return
                  }
                  if (statusStr !== 'completed') {
                    toast.info('Video must be processed to edit.')
                    return
                  }
                  onNavigateToEdit?.(videoId)
                }}
                className={`group relative flex items-center gap-2 rounded-2xl border p-3 transition-all cursor-pointer ${
                  dragOverIndex === index ? 'border-brand-medium border-2 scale-[1.02]' : ''
                } ${
                  isActive && dragOverIndex !== index
                    ? 'bg-elevated/50 border-brand-medium shadow-panel'
                    : 'bg-surface/40 hover:bg-surface border-white/5 hover:border-white/10'
                } ${draggedItemIndex === index ? 'opacity-50 scale-95' : ''}`}
              >
                <div
                  className={`flex flex-1 items-center gap-4 min-w-0 ${video.enabled === false ? 'opacity-75 grayscale-[0.5]' : ''}`}
                >
                  {/* Order Controls */}
                  <div className="flex flex-col gap-1 px-1 relative z-20">
                    <button
                      onClick={(e) => handleMoveUp(index, e)}
                      disabled={index === 0}
                      className="text-content-muted hover:text-content disabled:opacity-20"
                    >
                      <svg
                        className="h-4 w-4"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
                      </svg>
                    </button>
                    <button
                      onClick={(e) => handleMoveDown(index, e)}
                      disabled={index === project.video_orders.length - 1}
                      className="text-content-muted hover:text-content disabled:opacity-20"
                    >
                      <svg
                        className="h-4 w-4"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                      </svg>
                    </button>
                  </div>

                  {/* Thumbnail placeholder */}
                  <div className="relative flex h-16 w-24 shrink-0 items-center justify-center rounded-lg bg-base overflow-hidden border border-white/10">
                    <span className="text-[10px] text-content-muted font-medium uppercase relative z-10">
                      {video.type}
                    </span>
                    <video
                      src={window.desktopApi.getVideoFileUrl(video.path)}
                      className="absolute inset-0 h-full w-full object-cover opacity-40 mix-blend-screen"
                      preload="metadata"
                    />
                  </div>

                  {/* Info */}
                  <div className="flex flex-1 flex-col justify-center min-w-0">
                    <h3 className="truncate text-[14px] font-semibold text-content">
                      {video.name}
                    </h3>
                    <div className="mt-1 flex items-center gap-2">
                      <span
                        className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[9px] uppercase tracking-wider font-bold ${statusBadgeClasses[tone]}`}
                      >
                        {formatStatus(statusStr)}
                        {queuePosition !== null && (
                          <span className="ml-1 opacity-70">#{queuePosition + 1}</span>
                        )}
                      </span>
                      {video.enabled === false && (
                        <span className="inline-flex shrink-0 items-center rounded-full bg-content-muted/20 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-content-muted">
                          Disabled
                        </span>
                      )}
                      {video.duration ? (
                        <span className="text-[11px] text-content-muted">
                          {Math.round(video.duration)}s
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                {/* Actions (Three-dot menu) */}
                <div className="px-2 relative z-20" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => setOpenDropdownId(openDropdownId === videoId ? null : videoId)}
                    className="p-1 -ml-1 text-content-muted hover:text-content hover:bg-white/10 rounded-lg transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100"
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
                  {openDropdownId === videoId && (
                    <div className="absolute right-0 top-full mt-1 w-44 rounded-xl bg-surface/95 shadow-elevated border border-white/10 overflow-hidden z-[100] backdrop-blur-xl fade-in-up">
                      <button
                        onClick={(e) => {
                          setOpenDropdownId(null)
                          handleToggleEnable(videoId, video.enabled === false ? true : false, e)
                        }}
                        className="w-full text-left px-4 py-2.5 text-[13px] font-medium text-content hover:bg-white/10 transition-colors"
                      >
                        {video.enabled !== false ? 'Disable Video' : 'Enable Video'}
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          setOpenDropdownId(null)
                          window.desktopApi.revealInFinder(video.path)
                        }}
                        className="w-full text-left px-4 py-2.5 text-[13px] font-medium text-content hover:bg-white/10 transition-colors"
                      >
                        Reveal in Finder
                      </button>
                      <button
                        onClick={async (e) => {
                          e.stopPropagation()
                          setOpenDropdownId(null)
                          try {
                            const newType = video.type === 'facecam' ? 'screencast' : 'facecam'
                            await api.updateVideo(project.id, videoId, { type: newType })
                            toast.success(`Video type changed to ${newType}`)
                            onProjectUpdated()
                          } catch (err) {
                            toast.error('Failed to change video type')
                          }
                        }}
                        className="w-full text-left px-4 py-2.5 text-[13px] font-medium text-content hover:bg-white/10 transition-colors"
                      >
                        Set to {video.type === 'facecam' ? 'Screencast' : 'Facecam'}
                      </button>
                      {isUnprocessed || statusStr === 'failed' ? (
                        // Never processed or previously failed — offer initial processing
                        <button
                          onClick={async (e) => {
                            setOpenDropdownId(null)
                            e.stopPropagation()
                            if (video.enabled === false) {
                              toast.success('Automatically enabling video')
                              await api.updateVideo(project.id, videoId, { enabled: true })
                            }
                            setIsProcessing(true)
                            try {
                              await api.processVideo(
                                project.id,
                                videoId,
                                selectedModel || undefined
                              )
                              // Start polling so the queued status is reflected
                              onProjectUpdated()
                              toast.success('Video added to processing queue')
                            } catch (err) {
                              toast.error(
                                err instanceof Error ? err.message : 'Failed to queue video'
                              )
                            } finally {
                              setIsProcessing(false)
                            }
                          }}
                          className="w-full text-left px-4 py-2.5 text-[13px] font-medium text-content hover:bg-white/10 transition-colors"
                        >
                          Process Video
                        </button>
                      ) : isReprocessable ? (
                        // Already completed (or will be) — offer force reprocess dialog
                        <button
                          onClick={async (e) => {
                            setOpenDropdownId(null)
                            if (video.enabled === false) {
                              toast.success('Automatically enabling video')
                              await api.updateVideo(project.id, videoId, { enabled: true })
                            }
                            handleProcessVideo(videoId, e)
                          }}
                          className="w-full text-left px-4 py-2.5 text-[13px] font-medium text-content hover:bg-white/10 transition-colors"
                        >
                          Force Reprocess
                        </button>
                      ) : null}
                      <button
                        onClick={(e) => {
                          setOpenDropdownId(null)
                          handleRemoveVideo(videoId, e)
                        }}
                        className="w-full text-left px-4 py-2.5 text-[13px] font-medium text-danger hover:bg-danger/10 transition-colors"
                      >
                        Remove Video
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* Reprocess Dialog - Using Portal to be above everything including Timeline video player */}
      {reprocessTarget &&
        createPortal(
          <div
            className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/60 px-4 backdrop-blur-sm"
            onClick={() => !isProcessing && setReprocessTarget(null)}
          >
            <div
              className="w-full max-w-lg rounded-[2rem] bg-surface/95 p-8 shadow-2xl border border-white/10"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-xl font-bold text-content mb-4">
                {reprocessTarget.type === 'project' ? 'Process All Videos' : 'Process Video'}
              </h3>
              <div className="space-y-3 mb-6">
                <label className="flex items-center gap-4 p-4 rounded-2xl border border-white/10 hover:bg-white/5 cursor-pointer transition-colors has-[:checked]:border-brand-medium/50 has-[:checked]:bg-brand-medium/5">
                  <input
                    type="radio"
                    checked={forceType === 'normal'}
                    onChange={() => setForceType('normal')}
                    className="accent-brand-medium w-4 h-4"
                  />
                  <div className="flex flex-col">
                    <span className="text-[15px] font-semibold text-content">Smart Process</span>
                    <span className="text-[13px] text-content-muted">
                      Skip parts already completed
                    </span>
                  </div>
                </label>
                <label className="flex items-center gap-4 p-4 rounded-2xl border border-white/10 hover:bg-white/5 cursor-pointer transition-colors has-[:checked]:border-brand-medium/50 has-[:checked]:bg-brand-medium/5">
                  <input
                    type="radio"
                    checked={forceType === 'rough_cut'}
                    onChange={() => setForceType('rough_cut')}
                    className="accent-brand-medium w-4 h-4"
                  />
                  <div className="flex flex-col">
                    <span className="text-[15px] font-semibold text-content">
                      Force AI Rough Cut
                    </span>
                    <span className="text-[13px] text-content-muted">
                      Re-run LLM editor but keep transcripts
                    </span>
                  </div>
                </label>
                <label className="flex items-center gap-4 p-4 rounded-2xl border border-white/10 hover:bg-white/5 cursor-pointer transition-colors has-[:checked]:border-brand-medium/50 has-[:checked]:bg-brand-medium/5">
                  <input
                    type="radio"
                    checked={forceType === 'all'}
                    onChange={() => setForceType('all')}
                    className="accent-brand-medium w-4 h-4"
                  />
                  <div className="flex flex-col">
                    <span className="text-[15px] font-semibold text-content">
                      Force Everything (From Scratch)
                    </span>
                    <span className="text-[13px] text-content-muted">
                      Re-extract audio and transcripts
                    </span>
                  </div>
                </label>
              </div>
              <div className="flex justify-end gap-3">
                <button
                  disabled={isProcessing}
                  onClick={() => setReprocessTarget(null)}
                  className="px-5 py-2.5 rounded-xl text-sm font-semibold text-content-muted hover:bg-base hover:text-content transition-colors"
                >
                  Cancel
                </button>
                <button
                  disabled={isProcessing}
                  onClick={confirmProcess}
                  className="rounded-xl bg-brand-medium px-6 py-2.5 text-sm font-bold text-white hover:bg-brand-medium/90 transition-all hover:shadow-glow disabled:opacity-50"
                >
                  {isProcessing ? 'Processing...' : 'Start Processing'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      {/* LLM Model Selection Dialog */}
      {isModelDialogOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/60 px-4 backdrop-blur-sm"
            onClick={() => setIsModelDialogOpen(false)}
          >
            <div
              className="w-full max-w-lg rounded-[2rem] bg-surface/95 p-8 shadow-2xl border border-white/10"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-xl font-bold text-content mb-2">Change LLM Model</h3>
              <p className="text-sm text-content-muted mb-6">
                Select a language model to power the AI Rough Cut process for this project.
              </p>

              <div className="space-y-4 max-h-[40vh] overflow-y-auto custom-scrollbar mb-6 pr-2">
                {availableModels.map((group) => (
                  <div key={group.provider} className="space-y-2">
                    <h4 className="text-[11px] font-bold uppercase tracking-wider text-content-muted/70 pl-2">
                      {group.provider}
                    </h4>
                    <div className="grid grid-cols-2 gap-2">
                      {group.models.map((m) => (
                        <label
                          key={m}
                          className="flex items-center gap-3 p-3 rounded-xl border border-white/5 hover:bg-white/5 cursor-pointer transition-colors has-[:checked]:border-brand-medium/50 has-[:checked]:bg-brand-medium/10"
                        >
                          <input
                            type="radio"
                            name="llm-model"
                            checked={draftModel === m}
                            onChange={() => setDraftModel(m)}
                            className="accent-brand-medium w-4 h-4 shrink-0"
                          />
                          <span className="text-sm font-medium text-content break-words min-w-0">
                            {m}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-3">
                <button
                  onClick={() => setIsModelDialogOpen(false)}
                  className="px-5 py-2.5 rounded-xl text-sm font-semibold text-content-muted hover:bg-base hover:text-content transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    if (draftModel) setSelectedModel(draftModel)
                    setIsModelDialogOpen(false)
                  }}
                  className="rounded-xl bg-brand-medium px-6 py-2.5 text-sm font-bold text-white hover:bg-brand-medium/90 transition-all hover:shadow-glow"
                >
                  Save
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}
