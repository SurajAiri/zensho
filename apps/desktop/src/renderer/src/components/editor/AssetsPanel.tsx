import type { ProjectDetail, ProjectStatusResponse } from '@renderer/types/api'
import { api } from '@renderer/lib/api'
import { getStatusTone } from '@renderer/theme/colors'
import { toast } from 'sonner'
import { useState } from 'react'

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
  return status
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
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
      await api.processProject(project.id)
      toast.success('Started processing videos')
      onProjectUpdated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to start processing')
    } finally {
      setIsProcessing(false)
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
      <div className="mb-6 flex items-center justify-between">
        <h2 className="text-xl font-bold text-content">Project Assets</h2>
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
          <button
            onClick={handleAddVideo}
            className="rounded-lg bg-brand-medium px-4 py-2 text-sm font-medium text-white shadow-glow hover:bg-brand-medium/90 transition-colors"
          >
            + Add Video
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        {project.video_orders.length === 0 ? (
          <div className="flex h-40 items-center justify-center rounded-2xl border border-dashed border-white/10 bg-surface/30">
            <p className="text-sm text-content-muted">No videos added yet.</p>
          </div>
        ) : (
          project.video_orders.map((videoId, index) => {
            const video = project.videos[videoId]
            // Check live status if available
            const liveVideoInfo = projectStatus?.videos.find((v) => v.video_id === videoId)
            const statusStr = liveVideoInfo?.status || video.status
            const tone = getStatusTone(statusStr)
            const isActive = activeVideoId === videoId

            return (
              <div
                key={videoId}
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
                  onNavigateToEdit?.(videoId)
                }}
                className={`group relative flex items-center gap-4 rounded-2xl border p-3 transition-all cursor-pointer ${
                  dragOverIndex === index ? 'border-brand-medium border-2 scale-[1.02]' : ''
                } ${
                  isActive && dragOverIndex !== index
                    ? 'bg-elevated/50 border-brand-medium shadow-panel'
                    : 'bg-surface/40 hover:bg-surface border-white/5 hover:border-white/10'
                } ${draggedItemIndex === index ? 'opacity-50 scale-95' : ''}`}
              >
                {/* Order Controls */}
                <div className="flex flex-col gap-1 px-1">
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
                  <span className="text-[10px] text-content-muted font-medium uppercase">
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
                  <h3 className="truncate text-[14px] font-semibold text-content">{video.name}</h3>
                  <div className="mt-1 flex items-center gap-2">
                    <span
                      className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[9px] uppercase tracking-wider font-bold ${statusBadgeClasses[tone]}`}
                    >
                      {formatStatus(statusStr)}
                    </span>
                    {video.duration ? (
                      <span className="text-[11px] text-content-muted">
                        {Math.round(video.duration)}s
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Actions */}
                <div className="px-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={(e) => handleRemoveVideo(videoId, e)}
                    className="flex h-8 w-8 items-center justify-center rounded-md bg-danger/10 text-danger hover:bg-danger/20 transition-colors"
                    title="Remove Video"
                  >
                    <svg
                      className="h-4 w-4"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                      />
                    </svg>
                  </button>
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
