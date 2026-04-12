import { useState, useEffect, useRef } from 'react'
import { toast } from 'sonner'

import { api } from '@renderer/lib/api'
import type { ProjectDetail, RoughCutResponse, CutStatus } from '@renderer/types/api'
import { ParagraphView } from './ParagraphView'
import { SegmentView } from './SegmentView'

type RoughCutPanelProps = {
  project: ProjectDetail
  activeVideoId: string | null
  onSeek: (time: number) => void
  onProjectUpdated: () => void
  projectVersion?: number
}

type ViewMode = 'paragraph' | 'segment'

export function RoughCutPanel({ project, activeVideoId, onSeek, onProjectUpdated, projectVersion }: RoughCutPanelProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('paragraph')
  const [roughCutReq, setRoughCutReq] = useState<RoughCutResponse | null>(null)
  const [loading, setLoading] = useState(false)

  const prevVideoIdRef = useRef<string | null>(activeVideoId)

  useEffect(() => {
    if (!activeVideoId) {
      setRoughCutReq(null)
      return
    }

    // Force clear old data if we switched to a different video entirely
    // This allows the full loading screen to render cleanly for the new video
    if (activeVideoId !== prevVideoIdRef.current) {
      setRoughCutReq(null)
      prevVideoIdRef.current = activeVideoId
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
  }, [project.id, activeVideoId, project.videos, projectVersion]) // re-run if videos change (e.g. processed)

  const handleUpdateSegment = async (idx: number, updates: { text?: string; status?: CutStatus }) => {
    if (!activeVideoId) return

    try {
      const updatedSegment = await api.updateSegment(project.id, activeVideoId, idx, updates)
      
      // Optimistic update locally
      setRoughCutReq(prev => {
        if (!prev) return prev
        const newSegments = [...prev.rough_cut.segments]
        newSegments[idx] = updatedSegment
        return {
          source: 'human',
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

  const handleEditWordText = async (segmentIdx: number, wordIdx: number, newText: string) => {
    if (!activeVideoId || !roughCutReq) return
    const segment = roughCutReq.rough_cut.segments[segmentIdx]
    if (!segment || segment.status === 'silence') return

    const tokens = segment.text.split(' ')
    if (wordIdx < 0 || wordIdx >= tokens.length) return
    
    // Only proceed if actually changed
    if (tokens[wordIdx] === newText) return

    tokens[wordIdx] = newText
    const newSegmentText = tokens.join(' ')

    try {
      // Optimistic update
      setRoughCutReq(prev => {
        if (!prev) return prev
        const newSegments = [...prev.rough_cut.segments]
        newSegments[segmentIdx] = { ...newSegments[segmentIdx], text: newSegmentText }
        return {
          source: 'human',
          rough_cut: {
            ...prev.rough_cut,
            segments: newSegments,
            aligned: false
          }
        }
      })

      await api.updateSegment(project.id, activeVideoId, segmentIdx, { text: newSegmentText })
      onProjectUpdated() // Refresh project in background
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to edit word')
      onProjectUpdated() // Revert UI
    }
  }

  const handleBulkWordUpdates = async (wordUpdates: { segmentIdx: number; wordIdx: number; status: CutStatus }[]) => {
    if (!activeVideoId || wordUpdates.length === 0 || !roughCutReq) return

    try {
      const oldSegs = roughCutReq.rough_cut.segments

      // 1. Map modified segments
      const modifiedSegments: Record<number, CutStatus[]> = {}
      for (const u of wordUpdates) {
        if (!modifiedSegments[u.segmentIdx]) {
          const seg = oldSegs[u.segmentIdx]
          modifiedSegments[u.segmentIdx] = seg.text.split(' ').map(() => seg.status)
        }
        modifiedSegments[u.segmentIdx][u.wordIdx] = u.status
      }
      
      const apiUpdates = Object.entries(modifiedSegments).map(([sIdx, statuses]) => ({
        segment_idx: Number(sIdx),
        word_statuses: statuses
      }))

      // Optimistic update
      setRoughCutReq(prev => {
        if (!prev) return prev
        const currentSegs = prev.rough_cut.segments

        // 2. Flatten conceptually
        type FlatWord = { text: string; start: number; status: CutStatus }
        const flat: (FlatWord | import('@renderer/types/api').RoughCutSegment)[] = []
        
        currentSegs.forEach((seg, sIdx) => {
          if (seg.status === 'silence') {
            flat.push(seg)
            return
          }
          const tokens = seg.text.split(' ')
          const statuses = modifiedSegments[sIdx] || tokens.map(() => seg.status)
          for (let i = 0; i < tokens.length; i++) {
            flat.push({
              text: tokens[i],
              start: seg.word_start_times[i] ?? seg.start,
              status: statuses[i]
            })
          }
        })

        // 3. Regroup segments
        const rebuilt: import('@renderer/types/api').RoughCutSegment[] = []
        let buf: FlatWord[] = []
        let currStatus: CutStatus | null = null

        const flush = () => {
          if (!buf.length || currStatus === null) return
          rebuilt.push({
            text: buf.map(w => w.text).join(' '),
            start: buf[0].start,
            end: buf[buf.length - 1].start + 0.1,
            word_start_times: buf.map(w => w.start),
            status: currStatus
          })
        }

        for (const item of flat) {
          if ('end' in item && item.status === 'silence') {
            flush()
            buf = []
            rebuilt.push(item)
            currStatus = null
          } else {
            const w = item as FlatWord
            if (!buf.length) {
              currStatus = w.status
              buf.push(w)
            } else if (w.status !== currStatus) {
              flush()
              buf = [w]
              currStatus = w.status
            } else {
              buf.push(w)
            }
          }
        }
        flush()

        for (let i = 0; i < rebuilt.length - 1; i++) {
          rebuilt[i].end = rebuilt[i + 1].start
        }

        return {
          source: 'human',
          rough_cut: {
            ...prev.rough_cut,
            segments: rebuilt,
            aligned: false
          }
        }
      })

      // Backend call
      await api.bulkUpdateSegments(project.id, activeVideoId, { updates: apiUpdates })
      onProjectUpdated() // Refresh project in background
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to mass-update words')
      onProjectUpdated()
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
            <div className="flex items-center gap-2">
               <h2 className="text-lg font-bold text-content">{video.name}</h2>
               {video.enabled === false && (
                  <span className="inline-flex shrink-0 items-center rounded-full bg-content-muted/20 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-content-muted">
                    Disabled
                  </span>
               )}
            </div>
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
         {loading && !roughCutReq ? (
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
                     onWordUpdates={handleBulkWordUpdates}
                     onWordEdit={handleEditWordText}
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
