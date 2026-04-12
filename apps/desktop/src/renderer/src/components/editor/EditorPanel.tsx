import React from 'react'

export function EditorPanel() {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center p-6 bg-surface/20">
      <div className="flex h-40 flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-surface/30 px-8 py-6 text-center">
        <svg
          className="mx-auto h-8 w-8 text-content-muted mb-4"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M4 6h16M4 12h16m-7 6h7"
          />
        </svg>
        <h2 className="text-lg font-semibold text-content">Advanced Timeline Editor</h2>
        <p className="mt-2 text-sm text-content-muted max-w-sm">
          A traditional multi-track editor for valid sections will be available here soon. Adding B-Rolls, Video Speed, Text, and more.
        </p>
      </div>
    </div>
  )
}
