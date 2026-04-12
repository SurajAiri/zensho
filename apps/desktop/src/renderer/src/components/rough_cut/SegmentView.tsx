import type { RoughCutSegment, CutStatus } from '@renderer/types/api'

type SegmentViewProps = {
  segments: RoughCutSegment[]
  onSeek: (time: number) => void
  onToggleStatus: (idx: number, status: CutStatus) => void
}

function formatTime(seconds: number): string {
  if (!seconds || isNaN(seconds)) return '0:00'
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

export function SegmentView({ segments, onSeek, onToggleStatus }: SegmentViewProps) {
  
  return (
    <div className="flex flex-col gap-2.5">
      {segments.map((segment, idx) => {
        if (segment.status === 'silence') {
          const gap = segment.end - segment.start
          return (
            <div 
              key={idx}
              onClick={() => onSeek(segment.start)}
              className="flex h-8 cursor-pointer items-center justify-center rounded-xl bg-surface/30 border border-white/5 text-xs text-content-muted font-mono hover:bg-surface/50 transition-colors"
              title="Click to seek"
            >
               &lt;silence {gap.toFixed(1)}s&gt;
            </div>
          )
        }

        const isValid = segment.status === 'valid'

        return (
          <div
            key={idx}
            className={`group relative flex cursor-pointer rounded-xl border p-3.5 transition-all duration-200 fade-in-up ${
              isValid 
                ? 'bg-success/20 border-success/30 hover:border-success/50 hover:bg-success/25' 
                : 'bg-danger/15 border-danger/20 hover:border-danger/40 hover:bg-danger/20'
            }`}
            style={{ animationDelay: `${Math.min(idx * 20, 300)}ms` }}
            onClick={(e) => {
              // Only seek if clicking the text area, not the toggle button
              // Wait, let's make the whole card a toggle area but provide a specific seek button,
              // or let's make click seek, and a specific button toggle.
              // Actually, mockups show specific color blocks. Let's make click toggle status,
              // and a small play button for seek.
              const isButton = (e.target as HTMLElement).closest('button')
              if (!isButton) {
                onToggleStatus(idx, isValid ? 'invalid' : 'valid')
              }
            }}
          >
             {/* Text Content */}
             <div className="flex-1 pr-12">
                <p className={`text-[15px] ${isValid ? 'text-white font-medium' : 'text-danger/80 line-through'}`}>
                  {segment.text}
                </p>
                <div className="mt-2 flex items-center gap-2 text-[10px] font-mono tracking-wider text-content-muted">
                    <span>{formatTime(segment.start)}</span>
                    <span className="opacity-50">—</span>
                    <span>{formatTime(segment.end)}</span>
                </div>
             </div>

             {/* Actions */}
             <div className="absolute right-3 top-3 flex flex-col gap-2 opacity-50 group-hover:opacity-100 transition-opacity">
                <button
                  onClick={(e) => { e.stopPropagation(); onSeek(segment.start); }}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-base/50 text-content-muted hover:bg-base hover:text-content border border-white/5 transition-colors"
                  title="Play segment"
                >
                  <svg className="h-3.5 w-3.5 ml-0.5" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
                </button>
             </div>
          </div>
        )
      })}
    </div>
  )
}
