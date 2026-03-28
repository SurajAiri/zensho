import type { RoughCutSegment, CutStatus } from '@renderer/types/api'

type ParagraphViewProps = {
  segments: RoughCutSegment[]
  onSeek: (time: number) => void
  onToggleStatus: (idx: number, status: CutStatus) => void
}

export function ParagraphView({ segments, onSeek, onToggleStatus }: ParagraphViewProps) {
  
  const handleContextMenu = (e: React.MouseEvent, idx: number, currentStatus: CutStatus) => {
    e.preventDefault() // prevent normal context menu
    // Toggle valid/invalid on right click
    if (currentStatus === 'valid') {
      onToggleStatus(idx, 'invalid')
    } else if (currentStatus === 'invalid') {
      onToggleStatus(idx, 'valid')
    }
  }

  // Double click toggles as well (alternative to right click)
  const handleDoubleClick = (e: React.MouseEvent, idx: number, currentStatus: CutStatus) => {
    e.stopPropagation()
    if (currentStatus === 'valid') {
      onToggleStatus(idx, 'invalid')
    } else if (currentStatus === 'invalid') {
      onToggleStatus(idx, 'valid')
    }
  }

  return (
    <div className="leading-relaxed text-[17px] space-y-4">
      <p>
        {segments.map((segment, idx) => {
          if (segment.status === 'silence') {
            const gap = segment.end - segment.start
            return (
              <span 
                key={idx}
                onClick={() => onSeek(segment.start)}
                className="inline-flex mx-1.5 cursor-pointer items-center rounded-full bg-surface/80 px-2 py-[1px] text-[11px] font-mono tracking-tight text-content-muted border border-white/5 hover:bg-surface hover:text-content-muted/80 transition-colors align-middle"
                title={`Silence: ${gap.toFixed(1)}s`}
              >
                &lt;silence {gap.toFixed(1)}s&gt;
              </span>
            )
          }

          const isValid = segment.status === 'valid'
          
          return (
            <span
              key={idx}
              onClick={() => onSeek(segment.start)}
              onContextMenu={(e) => handleContextMenu(e, idx, segment.status)}
              onDoubleClick={(e) => handleDoubleClick(e, idx, segment.status)}
              className={`cursor-pointer mx-0.5 rounded-sm transition-colors hover:bg-white/5 relative group ${
                isValid 
                  ? 'font-bold text-white tracking-wide' 
                  : 'font-normal text-brand-medium line-through decoration-brand-medium/50'
              }`}
              title={`[${isValid ? 'Valid' : 'Invalid'}] Double-click or Right-click to toggle`}
            >
              <span className="relative z-10">{segment.text}</span>
            </span>
          )
        })}
      </p>
      
      <div className="mt-10 border-t border-white/5 pt-4 flex gap-4 text-[11px] text-content-muted">
         <span className="flex items-center gap-1.5"><strong className="text-white font-bold">Bold</strong> = Valid (will be kept)</span>
         <span className="flex items-center gap-1.5"><span className="line-through text-brand-medium">Strikethrough</span> = Invalid (will be cut)</span>
         <span className="ml-auto">Double-click or right-click to toggle</span>
      </div>
    </div>
  )
}
