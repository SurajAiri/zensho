import { useState, useEffect } from 'react'
import { toast } from 'sonner'

import { api } from '@renderer/lib/api'
import type { ProjectDetail, RoughCutResponse, CutStatus } from '@renderer/types/api'
import { ParagraphView } from './ParagraphView'
import { SegmentView } from './SegmentView'

type EditingPanelProps = {
  project: ProjectDetail
  activeVideoId: string | null
  onSeek: (time: number) => void
  onProjectUpdated: () => void
}

type ViewMode = 'paragraph' | 'segment'

export function EditingPanel({ project, activeVideoId, onSeek, onProjectUpdated }: EditingPanelProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('paragraph')
  const [roughCutReq, setRoughCutReq] = useState<RoughCutResponse | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!activeVideoId) {
      setRoughCutReq(null)
      return
    }

    let isMounted = true
    const loadRoughCut = async () => {
      setLoading(true)
      try {
        const res = await api.getRoughCut(project.id, activeVideoId)
        if (isMounted) {
          setRoughCutReq(res)
        }
      } catch (err) {
        if (isMounted) {
          setRoughCutReq(null)
          // Don't toast 404s necessarily, just means it's not processed yet
          if (err instanceof Error && !err.message.includes('404')) {
            toast.error(err.message)
          }
        }
      } finally {
        if (isMounted) setLoading(false)
      }
    }

    void loadRoughCut()

    return () => {
      isMounted = false
    }
  }, [project.id, activeVideoId, project.videos]) // re-run if videos change (e.g. processed)

  const handleUpdateSegment = async (idx: number, updates: { text?: string; status?: CutStatus }) => {
    if (!activeVideoId) return

    try {
      const updatedSegment = await api.updateSegment(project.id, activeVideoId, idx, updates)
      
      // Optimistic update locally to prevent jumpiness
      setRoughCutReq(prev => {
        if (!prev) return prev
        const newSegments = [...prev.rough_cut.segments]
        newSegments[idx] = updatedSegment
        return {
          source: 'human', // we know it's human now
          rough_cut: {
            ...prev.rough_cut,
            segments: newSegments,
            aligned: false
          }
        }
      })
      
      onProjectUpdated() // Refresh project in background
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update segment')
    }
  }

  const handleReset = async () => {
    if (!activeVideoId) return
    if (!confirm('Are you sure you want to reset all your manual edits? This cannot be undone.')) return

    try {
      await api.resetRoughCut(project.id, activeVideoId)
      toast.success('Edits reset')
      onProjectUpdated()
      // The useEffect will catch the project change and reload the rough cut
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to reset edits')
    }
  }

  if (!activeVideoId) {
    return (
      <div className="flex h-full w-full items-center justify-center p-6 text-content-muted">
        Select a video from the Assets panel to start editing.
      </div>
    )
  }

  const video = project.videos[activeVideoId]

  return (
    <div className="flex h-full w-full flex-col bg-surface/20">
      {/* Edit Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-white/5 bg-surface/60 px-6 py-4 backdrop-blur-md">
         <div>
            <h2 className="text-lg font-bold text-content">{video.name}</h2>
            <p className="text-xs text-content-muted">
              {roughCutReq ? `Editing ${roughCutReq.source} cut` : 'No rough cut available'}
            </p>
         </div>

         <div className="flex items-center gap-4">
            {roughCutReq?.source === 'human' && (
              <button 
                onClick={handleReset}
                className="text-xs font-semibold text-danger hover:text-danger/80 transition-colors"
                title="Reset to AI rough cut"
              >
                Reset Edits
              </button>
            )}

            {/* View Toggle */}
            <div className="flex rounded-lg bg-base p-1 border border-white/5 shadow-inner">
               <button
                  onClick={() => setViewMode('paragraph')}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition-all duration-200 ${
                     viewMode === 'paragraph'
                        ? 'bg-success text-brand-darkest shadow-sm'
                        : 'text-content-muted hover:text-content'
                  }`}
               >
                  Paragraph
               </button>
               <button
                  onClick={() => setViewMode('segment')}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition-all duration-200 ${
                     viewMode === 'segment'
                        ? 'bg-success text-brand-darkest shadow-sm'
                        : 'text-content-muted hover:text-content'
                  }`}
               >
                  Segment
               </button>
            </div>
         </div>
      </div>

      {/* Editor Content Area */}
      <div className="flex-1 overflow-y-auto px-6 py-6">
         {loading ? (
            <div className="flex h-full items-center justify-center text-sm text-content-muted animate-pulse">
               Loading transcript...
            </div>
         ) : !roughCutReq ? (
            <div className="flex h-40 flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-surface/30">
               <p className="text-sm font-medium text-content">No rough cut available</p>
               <p className="mt-1 text-xs text-content-muted">Process this video from the Assets panel first.</p>
            </div>
         ) : (
            <div className="mx-auto max-w-3xl pb-20"> 
               {viewMode === 'paragraph' ? (
                  <ParagraphView 
                     segments={roughCutReq.rough_cut.segments} 
                     onSeek={onSeek}
                     onToggleStatus={(idx, newStatus) => handleUpdateSegment(idx, { status: newStatus })}
                  />
               ) : (
                  <SegmentView 
                     segments={roughCutReq.rough_cut.segments} 
                     onSeek={onSeek}
                     onToggleStatus={(idx, newStatus) => handleUpdateSegment(idx, { status: newStatus })}
                  />
               )}
            </div>
         )}
      </div>
    </div>
  )
}
