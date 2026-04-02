import { useEffect, useState, useMemo, useRef, ReactNode } from 'react'
import type { ProjectDetail, RoughCutResponse, VideoAsset } from '@renderer/types/api'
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

export function Timeline({ project, activeVideoId, currentTime, onSeek, onSelectVideo, previewFinalCut, onTogglePreviewFinalCut, projectVersion }: TimelineProps) {
  const [roughCuts, setRoughCuts] = useState<Record<string, RoughCutResponse>>({})
  const [zoomLevel, setZoomLevel] = useState(1.0)
  const trackContainerRef = useRef<HTMLDivElement>(null)
  const trackInnerRef = useRef<HTMLDivElement>(null)
  const zoomLevelRef = useRef(zoomLevel)

  useEffect(() => {
    zoomLevelRef.current = zoomLevel
  }, [zoomLevel])

  // 1. Multi-Video Preparation
  const timelineVideos = useMemo(() => {
    return project.video_orders
      .filter((id) => project.videos[id]?.status === 'completed' && project.videos[id]?.enabled !== false)
      .map((id) => project.videos[id] as VideoAsset)
  }, [project.video_orders, project.videos])

  const videoValidDurations = useMemo(() => {
    const validDurs: Record<string, number> = {}
    timelineVideos.forEach((v) => {
      const rc = roughCuts[v.id]
      if (rc && previewFinalCut) {
         const validSum = rc.rough_cut.segments
            .filter(s => s.status === 'valid')
            .reduce((acc, s) => acc + (s.end - s.start), 0)
         validDurs[v.id] = validSum
      } else {
         validDurs[v.id] = v.duration || 0
      }
    })
    return validDurs
  }, [timelineVideos, roughCuts, previewFinalCut])

  const totalDuration = useMemo(() => {
    return timelineVideos.reduce((acc, v) => acc + (videoValidDurations[v.id] || 0), 0)
  }, [timelineVideos, videoValidDurations])

  const videoOffsets = useMemo(() => {
    let current = 0
    const offsets: Record<string, number> = {}
    timelineVideos.forEach((v) => {
      offsets[v.id] = current
      current += videoValidDurations[v.id] || 0
    })
    return offsets
  }, [timelineVideos, videoValidDurations])

  // Map absolute time to final cut time for the playhead
  const getMappedCurrentTime = (vid: string, absoluteTime: number) => {
      if (!previewFinalCut) return absoluteTime;
      const rc = roughCuts[vid]
      if (!rc) return absoluteTime;
      const validSegments = rc.rough_cut.segments.filter(s => s.status === 'valid')
      let mappedTime = 0;
      for (let s of validSegments) {
          if (absoluteTime < s.start) break;
          if (absoluteTime >= s.start && absoluteTime <= s.end) {
              mappedTime += (absoluteTime - s.start)
              break;
          } else {
              mappedTime += (s.end - s.start)
          }
      }
      return mappedTime;
  }

  // 2. Fetch all Rough Cuts
  useEffect(() => {
    let isMounted = true
    const loadRCs = async () => {
      try {
        const fetches = timelineVideos.map(async (v) => {
          try {
            const rc = await api.getRoughCut(project.id, v.id)
            return { id: v.id, rc }
          } catch {
            return { id: v.id, rc: null }
          }
        })
        const results = await Promise.all(fetches)
        if (!isMounted) return
        const map: Record<string, RoughCutResponse> = {}
        results.forEach((res) => {
          if (res.rc) map[res.id] = res.rc
        })
        setRoughCuts(map)
      } catch {
        // Handle error silently
      }
    }
    void loadRCs()
    return () => {
      isMounted = false
    }
  }, [project.id, timelineVideos.map(v => v.id).join(','), projectVersion])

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

        // Adjust scroll position after React updates the width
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
  const handleTimelineClick = (e: React.MouseEvent, clickedVideoId: string) => {
    if (!totalDuration) return
    
    // We get the click relative to the SPECIFIC video block
    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect()
    const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width))
    const perc = x / rect.width
    const clickedVidDuration = videoValidDurations[clickedVideoId] || 0
    const localTime = perc * clickedVidDuration

    let targetTime = localTime;
    if (previewFinalCut) {
        const rc = roughCuts[clickedVideoId]
        if (rc) {
             const validSegments = rc.rough_cut.segments.filter(s => s.status === 'valid')
             let acc = 0
             for (let s of validSegments) {
                 const segDur = s.end - s.start
                 if (localTime <= acc + segDur) {
                     targetTime = s.start + (localTime - acc)
                     break;
                 }
                 acc += segDur
             }
        }
    }

    if (clickedVideoId !== activeVideoId) {
       onSelectVideo(clickedVideoId)
    }
    onSeek(targetTime, clickedVideoId)
  }

  // 5. Ruler Generator
  const renderRulerTicks = () => {
    if (!totalDuration) return null
    // Determine tick interval based on zoom and duration to prevent overcrowding
    // min-width of the container is 100%, but spans to `zoomLevel * 100%`.
    const basePixelsPerSec = (trackInnerRef.current?.offsetWidth || 800) / totalDuration
    let interval = 10 // default 10s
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
      {timelineVideos.length === 0 ? (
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
                    {/* Global Playhead Needle (Extends down) */}
                    {activeVideoId && project.videos[activeVideoId] && (
                        <div
                            className="absolute top-0 w-[2px] bg-brand-light shadow-[0_0_8px_rgba(175,179,183,1)] z-40 transition-none pointer-events-none"
                            style={{ 
                                left: `${((videoOffsets[activeVideoId] + getMappedCurrentTime(activeVideoId, currentTime)) / totalDuration) * 100}%`,
                                bottom: '-200px' // Extends deeply into tracks below
                            }}
                        >
                            <div className="absolute -top-0 -left-[4px] w-0 h-0 border-l-[5px] border-r-[5px] border-t-[6px] border-l-transparent border-r-transparent border-t-brand-light" />
                        </div>
                    )}
                </div>

                {/* 2. Main Video Track containing all sequential blocks */}
                <div className="mb-2 flex flex-col gap-1 relative z-20">
                    <div className="text-[10px] text-content-muted/70 font-medium sticky left-0 w-fit z-30 drop-shadow-md">Main Track</div>
                    <div className="relative h-[48px] w-full shrink-0 flex items-center rounded-md bg-transparent border border-white/5 overflow-hidden shadow-inner">
                        <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'repeating-linear-gradient(90deg, transparent, transparent 49px, #fff 49px, #fff 50px)' }} />

                        {totalDuration === 0 ? (
                           <div className="absolute inset-0 flex items-center justify-center text-[10px] text-content-muted opacity-50 pointer-events-none">
                               No active timeline segments to display
                           </div>
                        ) : (
                          timelineVideos.map((video) => {
                            const vDuration = videoValidDurations[video.id] || 0 
                            
                            // Completely skip rendering this video block if we are in preview mode and it contains zero valid cuts!
                            if (previewFinalCut && vDuration === 0) return null;
                            
                            const safeDuration = vDuration || 1 // fallback to prevent 0 division on width calculation when not in preview mode
                            const widthPerc = (safeDuration / totalDuration) * 100
                            const isActive = activeVideoId === video.id
                            const rc = roughCuts[video.id]
                            const segments = rc?.rough_cut?.segments || []
                            
                            return (
                                <div 
                                    key={video.id}
                                    onClick={(e) => handleTimelineClick(e, video.id)}
                                    className={`relative h-full shrink-0 border-r border-white/10 cursor-pointer overflow-hidden transition-all group ${isActive ? 'bg-surface/80 shadow-[inset_0_0_0_2px_theme(colors.brand.medium)] z-10' : 'bg-surface/40 hover:bg-surface/60'}`}
                                    style={{ width: `${widthPerc}%` }}
                                >
                                    {/* Video Label */}
                                    <div className="absolute top-1 left-2 text-[10px] font-semibold text-white/90 truncate z-20 drop-shadow-md pointer-events-none pr-2" style={{ maxWidth: 'calc(100% - 8px)' }}>
                                        {video.name}
                                    </div>
                                    
                                    {/* Video Segments inside */}
                                    {segments.length > 0 ? (() => {
                                        let currentOffset = 0;
                                        return segments.map((seg, i) => {
                                            if (previewFinalCut && seg.status !== 'valid') return null;
                                            
                                            const sDur = seg.end - seg.start;
                                            let sLeft, sWidth;
                                            if (previewFinalCut) {
                                                 sLeft = (currentOffset / vDuration) * 100
                                                 sWidth = (sDur / vDuration) * 100
                                                 currentOffset += sDur
                                            } else {
                                                 sLeft = (seg.start / (video.duration || 1)) * 100
                                                 sWidth = (sDur / (video.duration || 1)) * 100
                                            }

                                            let bg = 'bg-surface/50' // silence
                                            if (seg.status === 'valid') bg = 'bg-success/80'
                                            if (seg.status === 'invalid') bg = 'bg-danger/80'
                                            return (
                                                <div
                                                    key={i}
                                                    className={`absolute bottom-0 top-0 border-r border-base/20 ${bg} opacity-90 group-hover:opacity-100 transition-opacity`}
                                                    style={{ left: `${sLeft}%`, width: `${sWidth}%` }}
                                                    title={seg.text}
                                                />
                                            )
                                        })
                                    })() : (
                                        <div className="absolute inset-0 flex items-center justify-center text-[10px] text-content-muted opacity-50 pointer-events-none">
                                            Awaiting Cut
                                        </div>
                                    )}
                                </div>
                            )
                        }))}
                    </div>
                </div>

            </div>
        </div>
      )}
    </div>
  )
}
