import { forwardRef, useEffect, useImperativeHandle, useRef, useState, useMemo } from 'react'
import type { ProjectDetail, RoughCutResponse, VideoAsset } from '@renderer/types/api'
import { api } from '@renderer/lib/api'

export type VideoPlayerRef = {
  seek: (time: number) => void
  play: () => void
  pause: () => void
}

type VideoPlayerProps = {
  project?: ProjectDetail
  activeVideoId?: string | null
  video: VideoAsset
  onTimeUpdate?: (time: number) => void
  onDurationChange?: (duration: number) => void
  pendingSeek?: number | null
  onPendingSeekComplete?: () => void
  previewFinalCut?: boolean
  projectVersion?: number
  onVideoEnded?: () => void
}

function formatTime(seconds: number): string {
  if (isNaN(seconds)) return '0:00'
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

export const VideoPlayer = forwardRef<VideoPlayerRef, VideoPlayerProps>(
  ({ project, activeVideoId, video, onTimeUpdate, onDurationChange, pendingSeek, onPendingSeekComplete, previewFinalCut, projectVersion, onVideoEnded }, ref) => {
    const videoRef = useRef<HTMLVideoElement>(null)
    const [isPlaying, setIsPlaying] = useState(false)
    const [currentTime, setCurrentTime] = useState(0)
    const [duration, setDuration] = useState(0)
    const [volume, setVolume] = useState(1)
    const [roughCutReq, setRoughCutReq] = useState<RoughCutResponse | null>(null)

    useImperativeHandle(ref, () => ({
      seek: (time: number) => {
        if (videoRef.current) {
          videoRef.current.currentTime = time
        }
      },
      play: () => {
        videoRef.current?.play().catch(() => {})
      },
      pause: () => {
        videoRef.current?.pause()
      }
    }))

    // Reset state when video changes
    useEffect(() => {
      if (videoRef.current) {
        setIsPlaying(false)
        setCurrentTime(0)
        videoRef.current.load() // Force reload
      }
    }, [video.id, video.path])

    // Handle cross-video pending seeks
    useEffect(() => {
      if (
        pendingSeek !== undefined &&
        pendingSeek !== null &&
        videoRef.current &&
        videoRef.current.readyState >= 1
      ) {
        videoRef.current.currentTime = pendingSeek
        setCurrentTime(pendingSeek)
        onTimeUpdate?.(pendingSeek)
        onPendingSeekComplete?.()
      }
    }, [pendingSeek, onPendingSeekComplete, onTimeUpdate])

    // Load segment data for the progress bar
    useEffect(() => {
      if (!project || !activeVideoId) return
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
    }, [project?.id, activeVideoId, project?.videos, projectVersion])

    // Calculate segment layout
    const segments = useMemo(() => {
      if (!roughCutReq || !duration) return []
      const segs = roughCutReq.rough_cut.segments
      
      return segs.map((seg) => {
        const left = `${(seg.start / duration) * 100}%`
        const w = `${((seg.end - seg.start) / duration) * 100}%`
        let bg = 'bg-surface/50' // silence
        if (seg.status === 'valid') bg = 'bg-success/80'
        if (seg.status === 'invalid') bg = 'bg-danger/80'
        return { ...seg, left, width: w, bg }
      })
    }, [roughCutReq, duration])

    const handleTimeUpdate = () => {
      if (videoRef.current) {
        let time = videoRef.current.currentTime

        // Seamless skipping over invalid or silence segments
        if (previewFinalCut && roughCutReq) {
          const allSegments = roughCutReq.rough_cut.segments
          const skipSegment = allSegments.find(seg => time >= seg.start && time < seg.end && seg.status !== 'valid')
          if (skipSegment) {
            const nextValid = allSegments.find(seg => seg.start >= skipSegment.end && seg.status === 'valid')
            if (nextValid) {
              videoRef.current.currentTime = nextValid.start
              time = nextValid.start
            } else {
              // No more valid segments in this video — signal to advance to next video
              videoRef.current.pause()
              setIsPlaying(false)
              onVideoEnded?.()
              return
            }
          }
        }

        setCurrentTime(time)
        onTimeUpdate?.(time)
      }
    }

    const handleLoadedMetadata = () => {
      if (videoRef.current) {
        const d = videoRef.current.duration || video.duration || 0
        setDuration(d)
        onDurationChange?.(d)

        // Try to consume pending seek if available when metadata loads
        if (pendingSeek !== undefined && pendingSeek !== null) {
          videoRef.current.currentTime = pendingSeek
          setCurrentTime(pendingSeek)
          onTimeUpdate?.(pendingSeek)
          onPendingSeekComplete?.()
        }
      }
    }

    const togglePlay = () => {
      if (!videoRef.current) return
      if (isPlaying) {
        videoRef.current.pause()
      } else {
        videoRef.current.play().catch(() => {})
      }
      setIsPlaying(!isPlaying)
    }

    const handleSeekChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const time = Number(e.target.value)
      if (videoRef.current) {
        videoRef.current.currentTime = time
        setCurrentTime(time)
        onTimeUpdate?.(time)
      }
    }

    const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const vol = Number(e.target.value)
      if (videoRef.current) {
        videoRef.current.volume = vol
        setVolume(vol)
      }
    }

    const videoUrl = window.desktopApi.getVideoFileUrl(video.path)

    return (
      <div className="flex h-full w-full flex-col overflow-hidden rounded-2xl bg-black border border-white/10 shadow-elevated">
        <div className="relative flex-1 bg-[#050505]" onClick={togglePlay}>
          <video
            ref={videoRef}
            src={videoUrl}
            className="h-full w-full object-contain"
            onTimeUpdate={handleTimeUpdate}
            onLoadedMetadata={handleLoadedMetadata}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onEnded={() => {
              setIsPlaying(false)
              onVideoEnded?.()
            }}
          />
        </div>

        {/* Custom Controls */}
        <div className="flex flex-col bg-surface/90 px-4 py-3 backdrop-blur-xl">
          {/* Progress Bar */}
          <div className="group relative flex h-2 w-full cursor-pointer items-center">
            <input
              type="range"
              min={0}
              max={duration || 100}
              step="0.1"
              value={currentTime}
              onChange={handleSeekChange}
              className="absolute z-20 m-0 h-full w-full appearance-none bg-transparent opacity-0 cursor-pointer"
            />
            {/* Visual background track (with segments) */}
            <div className="absolute h-1.5 w-full rounded-full bg-base/50 transition-all group-hover:h-2 overflow-hidden shadow-inner flex">
              {segments.length > 0 ? (
                segments.map((seg, i) => (
                  <div
                    key={i}
                    className={`absolute top-0 bottom-0 border-r border-base/20 ${seg.bg}`}
                    style={{ left: seg.left, width: seg.width }}
                  />
                ))
              ) : (
                <div className="h-full w-full bg-base/50" />
              )}
            </div>
            {/* Playhead thumb without changing color of filled track */}
            <div
              className="absolute h-1.5 rounded-full bg-brand-light transition-all group-hover:h-2 drop-shadow-md z-10"
              style={{ width: `${(currentTime / (duration || 1)) * 100}%`, backgroundColor: segments.length ? 'transparent' : '' }}
            >
              {/* Playhead circle explicitly rendered at the end */}
              <div className={`absolute right-0 top-1/2 -mt-1.5 h-3 w-3 translate-x-1/2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.8)] transition-opacity ${segments.length ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`} />
              {segments.length === 0 && (
                <div className="absolute inset-0 rounded-full bg-brand-light" />
              )}
            </div>
            
            {/* Independent time-marker on top of segments if segments exist */}
            {segments.length > 0 && duration > 0 && (
              <div 
                className="absolute top-0 bottom-0 z-10 w-[2px] bg-white shadow-[0_0_8px_rgba(255,255,255,0.6)] transition-none pointer-events-none"
                style={{ left: `${(currentTime / duration) * 100}%` }}
              />
            )}
          </div>

          <div className="mt-3 flex items-center justify-between">
            <div className="flex items-center gap-4">
              <button
                onClick={togglePlay}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors focus:outline-none"
              >
                {isPlaying ? (
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M6 4h4v16H6zm8 0h4v16h-4z" />
                  </svg>
                ) : (
                  <svg className="h-4 w-4 ml-1" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                )}
              </button>

              <div className="text-xs font-mono font-medium text-white tracking-widest">
                {formatTime(currentTime)} <span className="text-content-muted">/</span>{' '}
                {formatTime(duration)}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <svg
                className="h-4 w-4 text-content-muted"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
                />
              </svg>
              <input
                type="range"
                min={0}
                max={1}
                step="0.05"
                value={volume}
                onChange={handleVolumeChange}
                className="w-20 accent-brand-light"
              />
            </div>
          </div>
        </div>
      </div>
    )
  }
)
VideoPlayer.displayName = 'VideoPlayer'
