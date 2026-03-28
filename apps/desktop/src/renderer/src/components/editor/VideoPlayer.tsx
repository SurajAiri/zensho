import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { VideoAsset } from '@renderer/types/api'

export type VideoPlayerRef = {
  seek: (time: number) => void
  play: () => void
  pause: () => void
}

type VideoPlayerProps = {
  video: VideoAsset
  onTimeUpdate?: (time: number) => void
  onDurationChange?: (duration: number) => void
}

function formatTime(seconds: number): string {
  if (isNaN(seconds)) return '0:00'
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

export const VideoPlayer = forwardRef<VideoPlayerRef, VideoPlayerProps>(
  ({ video, onTimeUpdate, onDurationChange }, ref) => {
    const videoRef = useRef<HTMLVideoElement>(null)
    const [isPlaying, setIsPlaying] = useState(false)
    const [currentTime, setCurrentTime] = useState(0)
    const [duration, setDuration] = useState(0)
    const [volume, setVolume] = useState(1)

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

    const handleTimeUpdate = () => {
      if (videoRef.current) {
        const time = videoRef.current.currentTime
        setCurrentTime(time)
        onTimeUpdate?.(time)
      }
    }

    const handleLoadedMetadata = () => {
      if (videoRef.current) {
        const d = videoRef.current.duration || video.duration || 0
        setDuration(d)
        onDurationChange?.(d)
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
            onEnded={() => setIsPlaying(false)}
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
            {/* Visual background track */}
            <div className="absolute h-1.5 w-full rounded-full bg-base/50 transition-all group-hover:h-2" />
            {/* Filled track */}
            <div
              className="absolute h-1.5 rounded-full bg-brand-light transition-all group-hover:h-2"
              style={{ width: `${(currentTime / (duration || 1)) * 100}%` }}
            />
          </div>

          <div className="mt-3 flex items-center justify-between">
            <div className="flex items-center gap-4">
              <button
                onClick={togglePlay}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors focus:outline-none"
              >
                {isPlaying ? (
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zm8 0h4v16h-4z" /></svg>
                ) : (
                  <svg className="h-4 w-4 ml-1" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
                )}
              </button>

              <div className="text-xs font-mono font-medium text-white tracking-widest">
                {formatTime(currentTime)} <span className="text-content-muted">/</span> {formatTime(duration)}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <svg className="h-4 w-4 text-content-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                 <path strokeLinecap="round" strokeLinejoin="round" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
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
