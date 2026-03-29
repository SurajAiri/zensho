import { useEffect, useState, useMemo, useRef } from 'react'
import type { ProjectDetail, RoughCutResponse } from '@renderer/types/api'
import { api } from '@renderer/lib/api'

type TimelineProps = {
  project: ProjectDetail
  activeVideoId: string
  currentTime: number
  duration: number
  onSeek: (time: number) => void
}

export function Timeline({ project, activeVideoId, currentTime, duration, onSeek }: TimelineProps) {
  const [roughCutReq, setRoughCutReq] = useState<RoughCutResponse | null>(null)

  const timelineRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let isMounted = true
    const loadRC = async () => {
      try {
        const rc = await api.getRoughCut(project.id, activeVideoId)
        if (isMounted) setRoughCutReq(rc)
      } catch {
        if (isMounted) setRoughCutReq(null)
      }
    }
    void loadRC()
    return () => {
      isMounted = false
    }
  }, [project.id, activeVideoId, project.videos])

  // Calculate segment layout
  const segments = useMemo(() => {
    if (!roughCutReq || !duration) return []
    return roughCutReq.rough_cut.segments.map((seg) => {
      const left = `${(seg.start / duration) * 100}%`
      const w = `${((seg.end - seg.start) / duration) * 100}%`
      let bg = 'bg-surface/50' // silence
      if (seg.status === 'valid') bg = 'bg-success/80'
      if (seg.status === 'invalid') bg = 'bg-danger/80'
      return { ...seg, left, width: w, bg }
    })
  }, [roughCutReq, duration])

  const handleTimelineClick = (e: React.MouseEvent) => {
    if (!timelineRef.current || !duration) return
    const rect = timelineRef.current.getBoundingClientRect()
    // Avoid responding to clicks on scrollbars if any (usually not an issue for thin elements)
    const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width))
    const perc = x / rect.width
    onSeek(perc * duration)
  }

  return (
    <div className="flex h-[120px] shrink-0 flex-col border-t border-white/10 bg-base p-4 z-20">
      <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-content-muted">
        <span>Timeline</span>
        <span>{activeVideoId ? project.videos[activeVideoId]?.name : ''}</span>
      </div>

      <div
        ref={timelineRef}
        className="relative mt-2 h-10 w-full cursor-pointer rounded-md bg-surface border border-white/5 overflow-hidden shadow-inner"
        onClick={handleTimelineClick}
      >
        {/* Background Grid Pattern (optional, using css-in-js gradient for simple tick marks) */}
        <div
          className="absolute inset-0 opacity-10"
          style={{
            backgroundImage:
              'repeating-linear-gradient(90deg, transparent, transparent 49px, #fff 49px, #fff 50px)'
          }}
        />

        {/* Segments */}
        {segments.map((seg, i) => (
          <div
            key={i}
            className={`absolute bottom-0 top-0 border-r border-base/20 ${seg.bg}`}
            style={{ left: seg.left, width: seg.width }}
            title={seg.text}
          />
        ))}

        {/* Unprocessed / No sections fallback */}
        {segments.length === 0 && (
          <div className="flex h-full items-center justify-center text-[10px] text-content-muted">
            {project.videos[activeVideoId]?.status === 'completed'
              ? 'Processing Rough Cut...'
              : 'Not processed yet'}
          </div>
        )}

        {/* Playhead */}
        {duration > 0 && (
          <div
            className="absolute bottom-0 top-0 z-30 w-[2px] bg-brand-light shadow-[0_0_8px_rgba(175,179,183,1)] transition-none drop-shadow-md"
            style={{ left: `${(currentTime / duration) * 100}%` }}
          >
            {/* Playhead thumb (triangle top) */}
            <div className="absolute -top-[6px] -left-[4.5px] w-0 h-0 border-l-[5.5px] border-r-[5.5px] border-t-[8px] border-l-transparent border-r-transparent border-t-brand-light" />
          </div>
        )}
      </div>
    </div>
  )
}
