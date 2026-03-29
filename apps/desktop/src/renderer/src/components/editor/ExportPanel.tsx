import { useState } from 'react'
import { toast } from 'sonner'
import { api } from '@renderer/lib/api'
import type { ProjectDetail } from '@renderer/types/api'

type ExportPanelProps = {
  project: ProjectDetail
  onProjectUpdated: () => void
}

type ExportType = 'preview' | 'final' | 'davinci'

export function ExportPanel({ project, onProjectUpdated }: ExportPanelProps) {
  const [selectedFormat, setSelectedFormat] = useState<ExportType>('final')
  const [loadingType, setLoadingType] = useState<ExportType | null>(null)

  const FORMATS = {
    final: {
      id: 'final' as ExportType,
      label: 'MP4 Video',
      description: 'High-quality MP4 export with all AI cuts applied. Ready to be published or shared directly.',
      icon: (
        <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z" />
        </svg>
      ),
      action: api.exportFinal,
      details: [
        { label: 'Video Codec', value: 'H.264 / AVC' },
        { label: 'Resolution', value: 'Match Source' },
        { label: 'Framerate', value: 'Match Source' },
        { label: 'Audio Codec', value: 'AAC (320 kbps)' },
      ]
    },
    davinci: {
      id: 'davinci' as ExportType,
      label: 'DaVinci Resolve',
      description: 'Export the project timeline. Easily import into DaVinci Resolve to add custom transitions, effects, and color grading.',
      icon: (
        <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
        </svg>
      ),
      action: api.exportDaVinci,
      details: [
        { label: 'Timeline Format', value: 'Timeline (.fcpxml / Python)' },
        { label: 'Media Handling', value: 'Links to original source' },
        { label: 'Cuts applied', value: 'Non-destructive edits' },
      ]
    },
    preview: {
      id: 'preview' as ExportType,
      label: 'Quick Preview',
      description: 'A fast, lower-resolution export. Perfect for a quick review of your cuts before the final render.',
      icon: (
        <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
        </svg>
      ),
      action: api.exportPreview,
      details: [
        { label: 'Video Codec', value: 'H.264 (Fast)' },
        { label: 'Resolution', value: '720p Mobile-optimized' },
        { label: 'Framerate', value: '30 fps' },
        { label: 'Bitrate', value: 'VBR, 1 Pass' },
      ]
    }
  }

  const handleExport = async (type: ExportType) => {
    try {
      setLoadingType(type)
      await FORMATS[type].action(project.id)
      toast.success('Export added to queue')
      onProjectUpdated() // Triggers a reload, hitting the polling loop in parent
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to start export')
    } finally {
      setLoadingType(null)
    }
  }

  const activeFormat = FORMATS[selectedFormat]
  // Fallback to empty object if project.exports is undefined to prevent crashes
  const exportsData = project.exports || {}
  const currentExportState = exportsData[selectedFormat]
  const isCurrentlyProcessing = currentExportState?.status === 'processing' || loadingType === selectedFormat

  // Generate history/download cards
  const allExports = Object.entries(exportsData).filter(([_, info]) => info.status !== 'idle')

  return (
    <div className="flex h-full w-full bg-base overflow-hidden">
      
      {/* LEFT PANE: Project Preview & History */}
      <div className="w-[320px] lg:w-[380px] shrink-0 border-r border-white/5 bg-surface/30 flex flex-col z-10">
        
        {/* Project Snapshot */}
        <div className="p-6 border-b border-white/5">
          <h2 className="text-sm tracking-wider font-semibold text-content-muted uppercase mb-4">Project Summary</h2>
          <div className="aspect-video bg-surface overflow-hidden rounded-xl border border-white/10 flex flex-col items-center justify-center relative shadow-inner">
             {/* Simple subtle visual */}
             <div className="absolute inset-0 bg-gradient-to-br from-brand-medium/20 to-transparent mix-blend-overlay"></div>
             <svg className="h-10 w-10 text-brand-medium/50 mb-3" fill="currentColor" viewBox="0 0 24 24">
               <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2zm0 2v12h16V6H4zm2 2h12v8H6V8z"/>
             </svg>
             <p className="font-semibold text-content z-10">{project.name}</p>
             <p className="text-xs text-content-muted mt-1 z-10">{project.video_orders.length} Source {project.video_orders.length === 1 ? 'Video' : 'Videos'}</p>
          </div>
        </div>

        {/* Export History / Downloads */}
        <div className="flex-1 overflow-y-auto p-6">
           <h3 className="text-sm tracking-wider font-semibold text-content-muted uppercase mb-4">Export History</h3>
           
           {allExports.length === 0 ? (
             <div className="flex flex-col items-center justify-center h-40 text-center rounded-xl border border-dashed border-white/10 bg-surface/20">
               <p className="text-sm text-content-muted">No exports yet.</p>
               <p className="text-xs text-content-muted mt-1">Select a format and start exporting.</p>
             </div>
           ) : (
             <div className="space-y-4">
               {allExports.map(([typeStr, state]) => {
                 const type = typeStr as ExportType
                 const formatInfo = FORMATS[type] || FORMATS['final'] // Fallback if unknown
                 const isProcessing = state.status === 'processing'
                 const isCompleted = state.status === 'completed'
                 const isFailed = state.status === 'failed'

                 return (
                   <div key={type} className="flex flex-col gap-3 rounded-xl border border-white/5 bg-surface/40 p-4 transition-all hover:bg-surface/60">
                     <div className="flex items-center justify-between">
                       <div className="flex items-center gap-2">
                         <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface text-brand-light shadow-sm">
                           {formatInfo.icon}
                         </div>
                         <div>
                           <p className="text-sm font-medium text-content">{formatInfo.label}</p>
                           <p className="text-[10px] text-content-muted uppercase">{state.status}</p>
                         </div>
                       </div>

                       {isProcessing && (
                          <svg className="h-4 w-4 animate-spin text-brand-light" viewBox="0 0 24 24" fill="none">
                            <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25" />
                            <path fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" className="opacity-75" />
                          </svg>
                       )}
                       {isCompleted && (
                         <div className="h-2 w-2 rounded-full bg-success"></div>
                       )}
                       {isFailed && (
                         <div className="h-2 w-2 rounded-full bg-danger"></div>
                       )}
                     </div>

                     {isCompleted && (
                       <a
                         href={`${api.baseUrl}/api/projects/${project.id}/export/${type}/download`}
                         download
                         className="flex items-center justify-center gap-2 rounded-lg bg-white/5 px-3 py-2 text-xs font-medium text-content transition-colors hover:bg-white/10 active:scale-95"
                       >
                         <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                           <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                         </svg>
                         Save to Computer
                       </a>
                     )}
                     
                     {isFailed && state.error && (
                       <div className="rounded border border-danger/20 bg-danger/10 px-2 py-1.5 text-[10px] text-danger">
                         Failed: {state.error}
                       </div>
                     )}
                   </div>
                 )
               })}
             </div>
           )}
        </div>
      </div>

      {/* RIGHT PANE: Format & Settings */}
      <div className="flex-1 flex flex-col bg-surface/10 overflow-hidden relative">
        <div className="flex-1 overflow-y-auto px-8 py-10">
          <div className="max-w-3xl mx-auto">
            
            <h1 className="text-2xl font-bold text-content tracking-tight mb-8">Export Settings</h1>

            {/* Format Selection Row */}
            <div className="mb-10">
              <h3 className="text-sm font-medium text-content-muted mb-4 uppercase tracking-wider">Select Format</h3>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
                {(Object.keys(FORMATS) as ExportType[]).map((key) => {
                  const format = FORMATS[key]
                  const isSelected = selectedFormat === key
                  
                  return (
                    <button
                      key={key}
                      onClick={() => setSelectedFormat(key)}
                      className={`relative flex flex-col items-center justify-center gap-3 rounded-2xl border p-6 transition-all duration-200 ${
                        isSelected 
                          ? 'border-brand-medium bg-brand-medium/10 text-brand-light shadow-glow cursor-default'
                          : 'border-white/5 bg-surface/30 text-content-muted hover:border-white/20 hover:bg-surface/50 cursor-pointer'
                      }`}
                    >
                      {format.icon}
                      <span className={`text-sm font-medium ${isSelected ? 'text-content' : ''}`}>
                        {format.label}
                      </span>
                      {isSelected && (
                         <div className="absolute top-3 right-3 h-2 w-2 rounded-full bg-brand-light shadow-glow" />
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Active Format Details Box */}
            <div className="rounded-2xl border border-white/5 bg-surface/30 p-8 shadow-sm">
              <div className="flex items-start gap-6 border-b border-white/5 pb-6 mb-6">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-medium/20 text-brand-light shadow-inner shrink-0">
                  {activeFormat.icon}
                </div>
                <div>
                  <h3 className="text-xl font-semibold text-content">{activeFormat.label}</h3>
                  <p className="mt-2 text-sm text-content-muted leading-relaxed">
                    {activeFormat.description}
                  </p>
                </div>
              </div>

              {/* Locked Properties */}
              <div>
                 <h4 className="text-xs font-semibold uppercase tracking-wider text-content-muted mb-4 flex items-center gap-2">
                   Configuration
                   <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                     <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                   </svg>
                 </h4>
                 <div className="grid grid-cols-2 gap-x-8 gap-y-4">
                   {activeFormat.details.map((detail, i) => (
                     <div key={i} className="flex justify-between border-b border-white/5 pb-2">
                       <span className="text-sm font-medium text-content-muted">{detail.label}</span>
                       <span className="text-sm text-content truncate ml-4" title={detail.value}>{detail.value}</span>
                     </div>
                   ))}
                 </div>
              </div>
            </div>

          </div>
        </div>

        {/* Bottom Action Footer */}
        <div className="shrink-0 border-t border-white/5 bg-surface/60 px-8 py-4 backdrop-blur-md flex items-center justify-between">
           <div className="text-sm text-content-muted">
             {isCurrentlyProcessing ? 'Export is currently running in the background...' : 'Ready to export'}
           </div>
           
           <button
              onClick={() => handleExport(selectedFormat)}
              disabled={isCurrentlyProcessing}
              className={`flex items-center gap-2 rounded-xl px-8 py-3 text-sm font-medium transition-all active:scale-[0.98] ${
                isCurrentlyProcessing
                  ? 'bg-surface border border-white/10 text-content-muted cursor-not-allowed'
                  : 'bg-brand-medium text-white shadow-glow hover:bg-brand-medium/90 hover:shadow-glow-lg'
              }`}
            >
              {isCurrentlyProcessing ? (
                <>
                  <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25" />
                    <path fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" className="opacity-75" />
                  </svg>
                  Processing...
                </>
              ) : currentExportState?.status === 'failed' ? (
                'Retry Export'
              ) : (
                <>
                  Start Export
                  <svg className="h-4 w-4 ml-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
                  </svg>
                </>
              )}
            </button>
        </div>
      </div>
    </div>
  )
}
