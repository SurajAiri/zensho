import { useEffect, useState, useMemo, useRef, ReactNode } from 'react'
import type { ProjectDetail, ResolvedTimeline, ResolvedTimelineItem } from '@renderer/types/api'
import { api } from '@renderer/lib/api'

type TimelineProps = {
  project: ProjectDetail
  activeVideoId: string | null
  currentTime: number
  duration: number
  onSeek: (time: number, videoId?: string) => void
  onSelectVideo: (videoId: string) => void
  previewFinalCut: boolean
  onTogglePreviewFinalCut: () => void
  projectVersion?: number
}

function formatTime(seconds: number): string {
  if (isNaN(seconds)) return '0:00'
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

// Color palette for alternating segment visuals
const VALID_COLORS = ['#4bc08a', '#3da87a', '#45b584', '#38a070']
const INVALID_COLORS = ['#d46d6d', '#c45a5a', '#cc6060', '#b85050']
const SILENCE_COLOR = '#3a4550'
const GAP_COLOR = '#2a3540'

function getSegmentColor(status: string | null, index: number | null): string {
  const i = index ?? 0
  if (status === 'valid') return VALID_COLORS[i % VALID_COLORS.length]
  if (status === 'invalid') return INVALID_COLORS[i % INVALID_COLORS.length]
  if (status === 'silence') return SILENCE_COLOR
  return SILENCE_COLOR
}

export function RoughCutTimeline({ project, activeVideoId, currentTime, onSeek, onSelectVideo, previewFinalCut, onTogglePreviewFinalCut, projectVersion }: TimelineProps) {
  const [resolvedTimeline, setResolvedTimeline] = useState<ResolvedTimeline | null>(null)
  const [waveforms, setWaveforms] = useState<Record<string, {peaks: number[], samplesPerSecond: number}>>({})
  const [zoomLevel, setZoomLevel] = useState(1.0)
  const trackContainerRef = useRef<HTMLDivElement>(null)
  const trackInnerRef = useRef<HTMLDivElement>(null)
  const zoomLevelRef = useRef(zoomLevel)

  useEffect(() => {
    zoomLevelRef.current = zoomLevel
  }, [zoomLevel])

  // Timeline video IDs (for waveform fetching)
  const timelineVideoIds = useMemo(() => {
    return project.video_orders
      .filter((id) => project.videos[id]?.status === 'completed' && project.videos[id]?.enabled !== false)
  }, [project.video_orders, project.videos])

  // 1. Fetch Resolved Timeline from API
  useEffect(() => {
    let isMounted = true
    const loadTimeline = async () => {
      try {
        const mode = previewFinalCut ? 'preview' : 'full'
        const resolved = await api.getResolvedTimeline(project.id, mode)
        if (isMounted) setResolvedTimeline(resolved)
      } catch {
        if (isMounted) setResolvedTimeline(null)
      }
    }
    void loadTimeline()
    return () => { isMounted = false }
  }, [project.id, previewFinalCut, projectVersion, timelineVideoIds.join(',')])

  // 2. Fetch Waveform data for each video
  useEffect(() => {
    let isMounted = true
    const loadWaveforms = async () => {
      const newWaveforms: Record<string, {peaks: number[], samplesPerSecond: number}> = {}
      await Promise.all(
        timelineVideoIds.map(async (videoId) => {
          try {
            const res = await api.getWaveform(project.id, videoId, 20)
            if (isMounted) newWaveforms[videoId] = { peaks: res.peaks, samplesPerSecond: res.samples_per_second }
          } catch {
            // Waveform unavailable — not critical
          }
        })
      )
      if (isMounted) setWaveforms(newWaveforms)
    }
    void loadWaveforms()
    return () => { isMounted = false }
  }, [project.id, timelineVideoIds.join(',')])

  const totalDuration = resolvedTimeline?.total_duration || 0

  // Map absolute time (from current video) to timeline position
  const getPlayheadPosition = () => {
    if (!resolvedTimeline || !activeVideoId || totalDuration === 0) return 0

    // Find the items for the active video and compute position
    let bestPosition = 0
    for (const item of resolvedTimeline.items) {
      if (item.type === 'clip' && item.video_id === activeVideoId) {
        if (item.source_start !== null && item.source_end !== null) {
          if (currentTime >= item.source_start && currentTime <= item.source_end) {
            const localOffset = currentTime - item.source_start
            bestPosition = item.timeline_start + localOffset
            break
          } else if (currentTime < item.source_start) {
            bestPosition = item.timeline_start
            break
          } else {
            // Past this clip — keep searching
            bestPosition = item.timeline_start + item.duration
          }
        }
      }
    }
    return (bestPosition / totalDuration) * 100
  }

  // 3. Zoom via Mouse Wheel
  useEffect(() => {
    const el = trackContainerRef.current
    if (!el) return

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()

        const container = trackContainerRef.current
        const inner = trackInnerRef.current
        if (!container || !inner) return

        const rect = container.getBoundingClientRect()
        const mouseX = e.clientX - rect.left
        const scrollRatio = (container.scrollLeft + mouseX) / inner.scrollWidth

        const zoomSpeed = 0.05
        const delta = e.deltaY > 0 ? -zoomSpeed : zoomSpeed
        const newZoom = Math.max(1.0, Math.min(20.0, zoomLevelRef.current * (1 + delta)))
        
        setZoomLevel(newZoom)

        requestAnimationFrame(() => {
          if (trackInnerRef.current) {
            const newTotalWidth = trackInnerRef.current.scrollWidth
            container.scrollLeft = scrollRatio * newTotalWidth - mouseX
          }
        })
      }
    }

    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const zoomIn = () => setZoomLevel((z) => Math.min(20.0, z * 1.5))
  const zoomOut = () => setZoomLevel((z) => Math.max(1.0, z / 1.5))

  // 4. Click Handling
  const handleTimelineClick = (e: React.MouseEvent, item: ResolvedTimelineItem) => {
    if (!totalDuration || item.type === 'gap') return
    
    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect()
    const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width))
    const perc = x / rect.width
    const localTime = (item.source_start ?? 0) + perc * item.duration

    if (item.video_id && item.video_id !== activeVideoId) {
      onSelectVideo(item.video_id)
    }
    onSeek(localTime, item.video_id ?? undefined)
  }

  // 5. Ruler Generator
  const renderRulerTicks = () => {
    if (!totalDuration) return null
    const basePixelsPerSec = (trackInnerRef.current?.offsetWidth || 800) / totalDuration
    let interval = 10
    if (basePixelsPerSec * zoomLevel > 20) interval = 5
    if (basePixelsPerSec * zoomLevel > 50) interval = 1
    if (basePixelsPerSec * zoomLevel < 5) interval = 30
    if (basePixelsPerSec * zoomLevel < 1) interval = 60
    if (basePixelsPerSec * zoomLevel < 0.1) interval = 300

    const ticks: ReactNode[] = []
    const numTicks = Math.floor(totalDuration / interval)
    for (let i = 0; i <= numTicks; i++) {
        const time = i * interval
        const leftPerc = (time / totalDuration) * 100
        ticks.push(
            <div key={i} className="absolute top-0 bottom-0 border-l border-white/20" style={{ left: `${leftPerc}%` }}>
                <span className="absolute left-1 top-1 text-[9px] text-content-muted/70 font-mono tracking-tighter">
                    {formatTime(time)}
                </span>
            </div>
        )
    }
    return ticks
  }


  const playheadPerc = getPlayheadPosition()

  return (
    <div className="flex h-full w-full flex-col border-t border-white/10 bg-base z-20 overflow-hidden">
      {/* Timeline Header */}
      <div className="flex shrink-0 items-center justify-between p-4 pb-2 text-[11px] font-bold uppercase tracking-wider text-content-muted border-b border-white/5 bg-surface/80">
        <div className="flex items-center gap-4">
            <span>Timeline</span>
            {activeVideoId && (
                <span className="bg-brand-medium/20 text-brand-light px-2 py-0.5 rounded-full border border-brand-medium/30">
                    {project.videos[activeVideoId]?.name}
                </span>
            )}
            <div className="h-4 w-px bg-white/10 ml-2" />
            <label className="flex items-center gap-2 cursor-pointer group select-none">
                <div className={`w-8 h-[18px] rounded-full p-[2px] transition-colors duration-200 ease-in-out ${previewFinalCut ? 'bg-success/80' : 'bg-surface/60 border border-white/10'}`}>
                    <div className={`w-[14px] h-[14px] bg-white rounded-full shadow-sm transform transition-transform duration-200 ease-in-out ${previewFinalCut ? 'translate-x-[14px]' : 'translate-x-0'}`} />
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-content-muted group-hover:text-content transition-colors">
                    Preview Final Cut
                </span>
                <input type="checkbox" className="hidden" checked={previewFinalCut} onChange={onTogglePreviewFinalCut} />
            </label>
        </div>
        
        {/* Zoom Controls */}
        <div className="flex items-center gap-2 bg-surface rounded-lg border border-white/5 p-1">
            <button onClick={zoomOut} className="w-6 h-6 flex items-center justify-center rounded hover:bg-white/10 text-content-muted hover:text-content transition-colors" title="Zoom Out (Ctrl + Scroll Down)">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" /></svg>
            </button>
            <span className="text-[10px] w-8 text-center tabular-nums">{Math.round(zoomLevel * 100)}%</span>
            <button onClick={zoomIn} className="w-6 h-6 flex items-center justify-center rounded hover:bg-white/10 text-content-muted hover:text-content transition-colors" title="Zoom In (Ctrl + Scroll Up)">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
            </button>
        </div>
      </div>

      {/* Wrapping Scrolling Area */}
      {!resolvedTimeline || resolvedTimeline.items.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs text-content-muted">No completed videos to display in timeline.</div>
      ) : (
        <div ref={trackContainerRef} className="flex-1 overflow-x-auto overflow-y-auto px-4 py-2 custom-scrollbar">
            
            {/* The scaled canvas */}
            <div 
                ref={trackInnerRef} 
                className="relative flex flex-col gap-2 transition-none"
                style={{ width: `${zoomLevel * 100}%`, minWidth: '100%' }}
            >
                {/* 1. Ruler Track (Top) */}
                <div className="relative h-6 w-full border-b border-white/10 shrink-0">
                    {renderRulerTicks()}
                    {/* Global Playhead Needle */}
                    {activeVideoId && totalDuration > 0 && (
                        <div
                            className="absolute top-0 w-[2px] bg-brand-light shadow-[0_0_8px_rgba(175,179,183,1)] z-40 transition-none pointer-events-none"
                            style={{ 
                                left: `${playheadPerc}%`,
                                bottom: '-200px'
                            }}
                        >
                            <div className="absolute -top-0 -left-[4px] w-0 h-0 border-l-[5px] border-r-[5px] border-t-[6px] border-l-transparent border-r-transparent border-t-brand-light" />
                        </div>
                    )}
                </div>

                {/* 2. Main Video Track — renders all resolved items */}
                <div className="mb-1 flex flex-col gap-1 relative z-20">
                    <div className="text-[10px] text-content-muted/70 font-medium sticky left-0 w-fit z-30 drop-shadow-md">Main Track</div>
                    <div className="relative h-[48px] w-full shrink-0 flex items-stretch rounded-md bg-transparent border border-white/5 overflow-hidden shadow-inner">
                        <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'repeating-linear-gradient(90deg, transparent, transparent 49px, #fff 49px, #fff 50px)' }} />

                        {resolvedTimeline.items.map((item, i) => {
                            const widthPerc = (item.duration / totalDuration) * 100
                            if (widthPerc <= 0) return null
                            
                            const isActive = item.type === 'clip' && item.video_id === activeVideoId
                            const color = item.type === 'gap' ? GAP_COLOR : getSegmentColor(item.segment_status, item.segment_index)
                            const isGap = item.type === 'gap'
                            const isSilence = item.segment_status === 'silence'

                            return (
                                <div
                                    key={i}
                                    onClick={(e) => handleTimelineClick(e, item)}
                                    className={`relative h-full shrink-0 cursor-pointer overflow-hidden transition-all group ${
                                        isActive ? 'shadow-[inset_0_0_0_2px_theme(colors.brand.medium)] z-10' : ''
                                    } ${isGap ? 'cursor-default' : ''}`}
                                    style={{ 
                                        width: `${widthPerc}%`,
                                        backgroundColor: color,
                                        borderRight: '1px solid rgba(13, 31, 35, 0.5)',
                                        // Silence/gap: add diagonal stripe pattern
                                        ...(isSilence || isGap ? {
                                            backgroundImage: `repeating-linear-gradient(
                                                -45deg,
                                                transparent,
                                                transparent 3px,
                                                rgba(255,255,255,0.05) 3px,
                                                rgba(255,255,255,0.05) 6px
                                            )`,
                                            backgroundBlendMode: 'overlay',
                                        } : {}),
                                    }}
                                    title={item.label || (isGap ? 'Gap' : isSilence ? 'Silence' : '')}
                                >
                                    {/* Label (only for wider clips) */}
                                    {item.type === 'clip' && item.label && widthPerc > 3 && (
                                        <div className="absolute bottom-1 left-1 right-1 text-[8px] text-white/60 truncate z-10 pointer-events-none">
                                            {item.label}
                                        </div>
                                    )}
                                    {/* Gap label */}
                                    {isGap && widthPerc > 1.5 && (
                                        <div className="absolute inset-0 flex items-center justify-center text-[9px] text-white/30 pointer-events-none font-medium">
                                            ⋯
                                        </div>
                                    )}
                                    {/* Hover brightening */}
                                    <div className="absolute inset-0 bg-white/0 group-hover:bg-white/10 transition-colors pointer-events-none" />
                                </div>
                            )
                        })}
                    </div>
                </div>

                {/* 3. Audio Waveform Track */}
                <div className="flex flex-col gap-1 relative z-10">
                    <div className="text-[10px] text-content-muted/70 font-medium sticky left-0 w-fit z-30 drop-shadow-md">Audio</div>
                    <div className="relative h-[36px] w-full shrink-0 flex items-stretch rounded-md bg-transparent border border-white/5 overflow-hidden shadow-inner">
                        <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'repeating-linear-gradient(90deg, transparent, transparent 49px, #fff 49px, #fff 50px)' }} />

                        {resolvedTimeline.items.map((item, i) => {
                            const widthPerc = (item.duration / totalDuration) * 100
                            if (widthPerc <= 0) return null
                            
                            const isActive = item.type === 'clip' && item.video_id === activeVideoId
                            const color = item.type === 'gap' ? GAP_COLOR : getSegmentColor(item.segment_status, item.segment_index)
                            const isGap = item.type === 'gap'
                            const isSilence = item.segment_status === 'silence'

                            let waveformSvg = null
                            if (item.type === 'clip' && item.video_id && waveforms[item.video_id]) {
                                const wf = waveforms[item.video_id]
                                const startIdx = Math.floor((item.source_start ?? 0) * wf.samplesPerSecond)
                                const endIdx = Math.ceil((item.source_end ?? 0) * wf.samplesPerSecond)
                                const slice = wf.peaks.slice(startIdx, endIdx)
                                
                                if (slice.length > 0) {
                                    waveformSvg = (
                                        <svg
                                            className="absolute inset-x-0 bottom-0 w-full h-[80%]"
                                            viewBox={`0 0 ${slice.length} 100`}
                                            preserveAspectRatio="none"
                                        >
                                            {slice.map((peak, idx) => {
                                                const barHeight = Math.max(1, peak * 90)
                                                const y = (100 - barHeight) / 2
                                                return (
                                                    <rect
                                                        key={idx}
                                                        x={idx}
                                                        y={y}
                                                        width={0.8}
                                                        height={barHeight}
                                                        fill="#ffffff"
                                                        opacity={isActive ? 0.9 : 0.4}
                                                    />
                                                )
                                            })}
                                        </svg>
                                    )
                                }
                            }

                            return (
                                <div
                                    key={i}
                                    onClick={(e) => handleTimelineClick(e, item)}
                                    className={`relative h-full shrink-0 cursor-pointer overflow-hidden transition-all group ${
                                        isActive ? 'z-10' : ''
                                    } ${isGap ? 'cursor-default' : ''}`}
                                    style={{ 
                                        width: `${widthPerc}%`,
                                        backgroundColor: color,
                                        borderRight: '1px solid rgba(13, 31, 35, 0.5)',
                                        filter: 'brightness(0.8)',
                                        ...(isSilence || isGap ? {
                                            backgroundImage: `repeating-linear-gradient(
                                                -45deg,
                                                transparent,
                                                transparent 3px,
                                                rgba(255,255,255,0.05) 3px,
                                                rgba(255,255,255,0.05) 6px
                                            )`,
                                            backgroundBlendMode: 'overlay',
                                        } : {}),
                                    }}
                                >
                                    {waveformSvg}
                                </div>
                            )
                        })}
                    </div>
                </div>

            </div>
        </div>
      )}
    </div>
  )
}
