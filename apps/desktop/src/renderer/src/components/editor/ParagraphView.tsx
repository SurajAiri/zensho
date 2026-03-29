import { useState, useEffect, useMemo, useRef } from 'react'
import type { RoughCutSegment, CutStatus } from '@renderer/types/api'

type ParagraphViewProps = {
  segments: RoughCutSegment[]
  onSeek: (time: number) => void
  onWordUpdates: (updates: { segmentIdx: number; wordIdx: number; status: CutStatus }[]) => void
  onWordEdit?: (segmentIdx: number, wordIdx: number, newText: string) => void
}

type WordItem = {
  text: string
  start: number
  globalIndex: number
  segmentIdx: number
  wordIdxInSegment: number
  status: CutStatus
  isSilence: boolean
  gap?: number
}

export function ParagraphView({ segments, onSeek, onWordUpdates, onWordEdit }: ParagraphViewProps) {
  const [selectionStartIdx, setSelectionStartIdx] = useState<number | null>(null)
  const [selectionEndIdx, setSelectionEndIdx] = useState<number | null>(null)
  const [menuCoords, setMenuCoords] = useState<{ top: number; left: number } | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [editingWordIdx, setEditingWordIdx] = useState<number | null>(null)
  const [editValue, setEditValue] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)

  const words = useMemo(() => {
    let gIdx = 0
    const list: WordItem[] = []
    
    segments.forEach((seg, sIdx) => {
      if (seg.status === 'silence') {
        list.push({
          text: '<silence>',
          start: seg.start,
          globalIndex: gIdx++,
          segmentIdx: sIdx,
          wordIdxInSegment: 0,
          status: 'silence',
          isSilence: true,
          gap: seg.end - seg.start
        })
      } else {
        const tokens = seg.text.split(' ')
        tokens.forEach((token, wIdx) => {
          list.push({
            text: token,
            start: seg.word_start_times[wIdx] ?? seg.start,
            globalIndex: gIdx++,
            segmentIdx: sIdx,
            wordIdxInSegment: wIdx,
            status: seg.status,
            isSilence: false
          })
        })
      }
    })
    
    return list
  }, [segments])

  // Clear selection on Escape or click outside
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectionStartIdx(null)
        setSelectionEndIdx(null)
      }
    }
    
    const handleMouseDown = (e: MouseEvent) => {
      // Only cancel if a selection is active and the user clicks completely outside of any interactive editor elements
      if (selectionStartIdx !== null) {
        const target = e.target as HTMLElement
        // Prevent cancelling if clicking inside the menu itself or on another word
        if (!target.closest('#selection-menu') && !target.closest('[data-word-idx]')) {
          setSelectionStartIdx(null)
          setSelectionEndIdx(null)
        }
      }
    }
    
    const handleMouseUpGlobal = () => setIsDragging(false)

    window.addEventListener('keydown', handleKeyDown)
    document.addEventListener('mousedown', handleMouseDown)
    window.addEventListener('mouseup', handleMouseUpGlobal)
    
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('mousedown', handleMouseDown)
      window.removeEventListener('mouseup', handleMouseUpGlobal)
    }
  }, [selectionStartIdx])

  // Compute exact XY coordinates for the selection menu
  useEffect(() => {
    if (selectionStartIdx !== null && selectionEndIdx !== null && containerRef.current) {
      const minIdx = Math.min(selectionStartIdx, selectionEndIdx)
      const maxIdx = Math.max(selectionStartIdx, selectionEndIdx)
      
      const firstWord = containerRef.current.querySelector(`[data-word-idx="${minIdx}"]`)
      const lastWord = containerRef.current.querySelector(`[data-word-idx="${maxIdx}"]`)
      
      if (firstWord && lastWord) {
        const containerRect = containerRef.current.getBoundingClientRect()
        const firstRect = firstWord.getBoundingClientRect()
        const lastRect = lastWord.getBoundingClientRect()
        
        // Position below the line of the last selected word
        const top = lastRect.bottom - containerRect.top + 8 
        
        // Center the menu horizontally relative to the first & last word's midpoint, ensuring it doesn't overflow
        const midX = ((firstRect.left + lastRect.right) / 2) - containerRect.left
        const left = Math.max(10, Math.min(midX, containerRect.width - 150)) // fallback centering
        
        setMenuCoords({ top, left })
        return
      }
    }
    setMenuCoords(null)
  }, [selectionStartIdx, selectionEndIdx, words])

  const handleContextMenu = (e: React.MouseEvent, word: WordItem) => {
    e.preventDefault() // prevent normal context menu
    if (word.isSilence) return
    
    const newStatus: CutStatus = word.status === 'valid' ? 'invalid' : 'valid'
    
    // Find all valid words in this segment and toggle them all together!
    const segmentWords = words.filter(w => w.segmentIdx === word.segmentIdx && !w.isSilence)
    const updates = segmentWords.map(w => ({
      segmentIdx: w.segmentIdx,
      wordIdx: w.wordIdxInSegment,
      status: newStatus
    }))
    
    if (updates.length > 0) {
      onWordUpdates(updates)
    }
  }

  const handleDoubleClick = (e: React.MouseEvent, word: WordItem) => {
    e.stopPropagation()
    if (word.isSilence) return
    
    // Enable editing mode for this specific word
    setEditingWordIdx(word.globalIndex)
    setEditValue(word.text)
    
    setSelectionStartIdx(null)
    setSelectionEndIdx(null)
    setIsDragging(false)
  }

  const submitEdit = (word: WordItem) => {
    if (editValue.trim() && editValue !== word.text && onWordEdit) {
      onWordEdit(word.segmentIdx, word.wordIdxInSegment, editValue.trim())
    }
    setEditingWordIdx(null)
  }

  const handleMouseDown = (word: WordItem) => {
    if (word.isSilence) {
      onSeek(word.start)
      return
    }

    // Cancel existing selection if we start a new drag
    if (selectionStartIdx !== null && selectionEndIdx !== null) {
      setSelectionStartIdx(word.globalIndex)
      setSelectionEndIdx(null)
      setIsDragging(true)
      onSeek(word.start)
      return
    }

    // Legacy fallback: complete a two-click selection if pending
    if (selectionStartIdx !== null && selectionEndIdx === null && selectionStartIdx !== word.globalIndex) {
      setSelectionEndIdx(word.globalIndex)
      return
    }

    // Begin fresh selection
    setSelectionStartIdx(word.globalIndex)
    setSelectionEndIdx(null)
    setIsDragging(true)
    onSeek(word.start)
  }

  const handleMouseEnter = (word: WordItem) => {
    if (isDragging && selectionStartIdx !== null && !word.isSilence) {
      setSelectionEndIdx(word.globalIndex)
    }
  }

  const handleBulkUpdate = (newStatus: CutStatus) => {
    if (selectionStartIdx === null || selectionEndIdx === null) return

    const start = Math.min(selectionStartIdx, selectionEndIdx)
    const end = Math.max(selectionStartIdx, selectionEndIdx)

    const updates: { segmentIdx: number; wordIdx: number; status: CutStatus }[] = []
    
    for (let i = start; i <= end; i++) {
      const w = words[i]
      if (w && !w.isSilence && w.status !== newStatus) {
        updates.push({ segmentIdx: w.segmentIdx, wordIdx: w.wordIdxInSegment, status: newStatus })
      }
    }

    if (updates.length > 0) {
      onWordUpdates(updates)
    }

    // Reset selection
    setSelectionStartIdx(null)
    setSelectionEndIdx(null)
  }

  const isSelected = (idx: number) => {
    if (selectionStartIdx !== null && selectionEndIdx !== null) {
      const min = Math.min(selectionStartIdx, selectionEndIdx)
      const max = Math.max(selectionStartIdx, selectionEndIdx)
      return idx >= min && idx <= max
    }
    return idx === selectionStartIdx
  }

  return (
    <div ref={containerRef} className="leading-relaxed text-[17px] space-y-4 relative select-none">
      <p>
        {words.map((word) => {
          if (word.isSilence) {
            const inSelection = isSelected(word.globalIndex)
            return (
              <span 
                key={word.globalIndex}
                data-word-idx={word.globalIndex}
                onMouseDown={() => handleMouseDown(word)}
                onMouseEnter={() => handleMouseEnter(word)}
                className={`inline-flex mx-1.5 cursor-pointer items-center rounded-full px-2 py-[1px] text-[11px] font-mono tracking-tight border align-middle transition-colors ${
                  inSelection 
                    ? 'bg-brand-medium/30 border-brand-light text-brand-light' 
                    : 'bg-surface/80 text-content-muted border-white/5 hover:bg-surface hover:text-content-muted/80'
                }`}
                title={`Silence: ${word.gap?.toFixed(1) || 0}s`}
              >
                &lt;silence {word.gap?.toFixed(1) || 0}s&gt;
              </span>
            )
          }

          const isValid = word.status === 'valid'
          const inSelection = isSelected(word.globalIndex)
          const isFirstClick = word.globalIndex === selectionStartIdx && selectionEndIdx === null
          
          let edgeClasses = ""
          if (inSelection) {
            const min = Math.min(selectionStartIdx!, selectionEndIdx!)
            const max = Math.max(selectionStartIdx!, selectionEndIdx!)
            if (word.globalIndex === min) edgeClasses += "rounded-l-md "
            if (word.globalIndex === max) edgeClasses += "rounded-r-md "
          }
          
          return (
            <span
              key={word.globalIndex}
              data-word-idx={word.globalIndex}
              onMouseDown={() => handleMouseDown(word)}
              onMouseEnter={() => handleMouseEnter(word)}
              onContextMenu={(e) => handleContextMenu(e, word)}
              onDoubleClick={(e) => handleDoubleClick(e, word)}
              className={`cursor-pointer transition-colors relative group py-0.5 ${
                inSelection
                  ? `bg-brand-medium/40 text-white ${edgeClasses}` 
                  : isValid 
                    ? 'font-bold text-white tracking-wide hover:bg-white/5 rounded-sm' 
                    : 'font-normal text-brand-medium line-through decoration-brand-medium/50 hover:bg-white/5 rounded-sm'
              } ${isFirstClick ? 'ring-2 ring-brand-light animate-pulse rounded-sm' : ''}`}
              title={
                inSelection 
                  ? 'Selected' 
                  : `[${isValid ? 'Valid' : 'Invalid'}] Double-click to Edit text. Right-click to toggle Whole Segment.`
              }
            >
              {editingWordIdx === word.globalIndex ? (
                <input
                  autoFocus
                  size={Math.max(editValue.length, 2)}
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value.replace(/\s+/g, ''))} // Deny spaces
                  onBlur={() => submitEdit(word)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') submitEdit(word)
                    if (e.key === 'Escape') setEditingWordIdx(null)
                  }}
                  className="bg-brand-medium/20 text-white font-mono tracking-tight border-b-2 border-brand-light/70 px-0.5 py-0 text-center focus:outline-none focus:ring-0 z-50 inline-block relative min-w-[30px]"
                />
              ) : (
                <span className="relative z-10 pointer-events-none">{word.text}</span>
              )}
              {" "}
            </span>
          )
        })}
      </p>

      {/* Floating Action Menu for Selection */}
      {selectionStartIdx !== null && selectionEndIdx !== null && menuCoords && (
        <div 
          id="selection-menu"
          className="absolute z-50 animate-in fade-in zoom-in-95 duration-200 shadow-2xl"
          style={{ top: menuCoords.top, left: menuCoords.left, transform: 'translateX(-50%)' }}
        >
           <div className="flex items-center gap-1.5 bg-surface border border-white/10 rounded-xl p-1.5 backdrop-blur-xl">
              <button 
                 onClick={() => handleBulkUpdate('valid')}
                 className="flex items-center gap-1.5 text-xs font-bold text-success hover:bg-success/10 px-3 py-1.5 rounded-lg transition-colors"
                 title="Keep Selected Status"
              >
                 <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                 </svg> Keep
              </button>
              <button 
                 onClick={() => handleBulkUpdate('invalid')}
                 className="flex items-center gap-1.5 text-xs font-bold text-danger hover:bg-danger/10 px-3 py-1.5 rounded-lg transition-colors"
                 title="Cut Selected Status"
              >
                 <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
                 </svg> Cut
              </button>
              <div className="w-px h-4 bg-white/10 mx-0.5"></div>
              <button 
                 onClick={() => {
                    setSelectionStartIdx(null)
                    setSelectionEndIdx(null)
                 }}
                 className="p-1.5 text-content-muted hover:bg-white/10 hover:text-white rounded-lg transition-colors"
                 title="Cancel Selection (Esc)"
              >
                 <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                 </svg>
              </button>
           </div>
        </div>
      )}
      
      <div className="mt-10 border-t border-white/5 pt-4 flex gap-4 text-[11px] text-content-muted">
         <span className="flex items-center gap-1.5"><strong className="text-white font-bold">Bold</strong> = Valid (will be kept)</span>
         <span className="flex items-center gap-1.5"><span className="line-through text-brand-medium">Strikethrough</span> = Invalid (will be cut)</span>
         <span className="ml-auto">Click twice to select range. Esc to cancel.</span>
      </div>
    </div>
  )
}
