import { useEffect, useState, useRef } from 'react'
import { toast } from 'sonner'
import { Panel, Group, Separator } from 'react-resizable-panels'

import { api } from '@renderer/lib/api'
import type { ProjectDetail, ProjectStatusResponse } from '@renderer/types/api'
import { AssetsPanel } from '@renderer/components/project/AssetsPanel'
import { RoughCutPanel } from '@renderer/components/rough_cut/RoughCutPanel'
import { EditorPanel } from '@renderer/components/editor/EditorPanel'
import { ExportPanel } from '@renderer/components/project/ExportPanel'
import { VideoPlayer, VideoPlayerRef } from '@renderer/components/project/VideoPlayer'
import { RoughCutTimeline } from '@renderer/components/rough_cut/RoughCutTimeline'

type ProjectEditorScreenProps = {
  projectId: string
  onBackToProjects: () => void
}

type EditorStep = 'assets' | 'rough-cut' | 'editor' | 'export' | 'settings'

export function ProjectEditorScreen({
  projectId,
  onBackToProjects
}: ProjectEditorScreenProps): React.JSX.Element {
  const [activeStep, setActiveStep] = useState<EditorStep>('assets')
  const [project, setProject] = useState<ProjectDetail | null>(null)
  const [projectStatus, setProjectStatus] = useState<ProjectStatusResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [isServerProcessing, setIsServerProcessing] = useState(false)

  // Player state
  const playerRef = useRef<VideoPlayerRef>(null)
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [pendingSeek, setPendingSeek] = useState<number | null>(null)
  const [previewFinalCut, setPreviewFinalCut] = useState(false)
  const [projectVersion, setProjectVersion] = useState(0)

  // Load project logic
  const loadProject = async (): Promise<void> => {
    try {
      const data = await api.getProject(projectId)
      setProject(data)
      setProjectVersion((v) => v + 1)

      // Poll while any video is actively queued or being processed
      const processingStates = new Set(['queued', 'pre_processing', 'transcribing', 'rough_cutting'])
      const hasProcessingVideos = Object.values(data.videos).some(
        (v) => processingStates.has(v.status)
      )
      const hasProcessingExports = Object.values(data.exports || {}).some(
        (e) => e.status === 'processing'
      )
      setIsServerProcessing(hasProcessingVideos || hasProcessingExports)

      setActiveVideoId((prev) => {
        if (!prev || !data.video_orders.includes(prev)) {
          return data.video_orders.length > 0 ? data.video_orders[0] : null
        }
        return prev
      })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load project')
      onBackToProjects()
    } finally {
      setLoading(false)
    }
  }

  // Initial load effect
  useEffect(() => {
    void loadProject()
  }, [projectId])

  // Polling logic - only runs dynamically when there is active server processing!
  useEffect(() => {
    if (!isServerProcessing) return

    let active = true
    let timer: number | undefined

    const poll = async (): Promise<void> => {
      if (!active) return
      try {
        const statusData = await api.getProjectStatus(projectId)
        if (active) {
          setProjectStatus(statusData)

          // If we have an active video that was removed, change it
          setActiveVideoId((prev) => {
            if (prev && !statusData.videos.some((v) => v.video_id === prev)) {
              return statusData.videos.length > 0 ? statusData.videos[0].video_id : null
            }
            return prev
          })

          const activeStates = new Set(['queued', 'pre_processing', 'transcribing', 'rough_cutting'])
          const stillProcessingVideos = statusData.videos.some(
            (v) => activeStates.has(v.status)
          )
          const stillProcessingExports = (statusData.exports || []).some(
            (e) => e.status === 'processing'
          )

          if (stillProcessingVideos || stillProcessingExports) {
            timer = window.setTimeout(poll, 2000)
          } else {
            setIsServerProcessing(false) // stop polling
            void loadProject() // Final data refresh to catch completed statuses!
          }
        }
      } catch {
        if (active) {
          timer = window.setTimeout(poll, 5000) // Fallback backoff
        }
      }
    }

    void poll()

    return () => {
      active = false
      if (timer) window.clearTimeout(timer)
    }
  }, [projectId, isServerProcessing])

  const handleVideoSelect = (videoId: string): void => {
    setActiveVideoId(videoId)
  }

  const handleSeek = (time: number, videoId?: string): void => {
    if (videoId && videoId !== activeVideoId) {
      setActiveVideoId(videoId)
      setPendingSeek(time)
    } else {
      if (playerRef.current) {
        playerRef.current.seek(time)
      }
    }
  }

  // Continuous playback: when current video's valid content ends, advance to next
  const handleVideoEnded = (): void => {
    if (!previewFinalCut || !project) return

    const enabledCompleted = project.video_orders
      .filter((id) => project.videos[id]?.status === 'completed' && project.videos[id]?.enabled !== false)

    const currentIdx = enabledCompleted.indexOf(activeVideoId || '')
    if (currentIdx < 0) return

    for (let i = currentIdx + 1; i < enabledCompleted.length; i++) {
      const nextVideoId = enabledCompleted[i]
      const nextVideo = project.videos[nextVideoId]
      if (!nextVideo) continue

      // Find the first valid segment in the next video to seek to
      const nextCut = nextVideo.rough_cut_human || nextVideo.rough_cut_ai
      const firstValid = nextCut?.segments?.find((s) => s.status === 'valid')
      
      if (firstValid) {
        setActiveVideoId(nextVideoId)
        setPendingSeek(firstValid.start)
        
        // Auto-play after a brief delay to allow the video element to load
        setTimeout(() => {
          playerRef.current?.play()
        }, 300)
        return // Successfully found and queued next valid video
      }
    }
  }

  if (loading || !project) {
    return (
      <div className="flex h-screen items-center justify-center bg-base text-content">
        Loading project...
      </div>
    )
  }

  return (
    <div className="flex h-screen w-full flex-col bg-base overflow-hidden font-sans">
      {/* Top Bar */}
      <header className="flex h-14 shrink-0 items-center border-b border-white/5 bg-surface/80 px-4 backdrop-blur-md">
        <button
          className="flex h-8 w-8 items-center justify-center rounded-lg text-content-muted hover:bg-white/10 hover:text-content transition-colors"
          onClick={onBackToProjects}
          title="Back to Projects"
        >
          <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
            <path
              fillRule="evenodd"
              d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z"
              clipRule="evenodd"
            />
          </svg>
        </button>
        <div className="ml-4 truncate">
          <h1 className="text-[14px] font-semibold text-content">{project.name}</h1>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Left Sidebar (Icon Nav) */}
        <aside className="flex w-14 shrink-0 flex-col items-center border-r border-white/5 bg-surface/50 py-4 backdrop-blur-md z-10">
          <nav className="flex flex-col gap-4">
            <NavIcon
              active={activeStep === 'assets'}
              onClick={() => setActiveStep('assets')}
              label="Assets"
            >
              <svg
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 002-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
                />
              </svg>
            </NavIcon>

            <NavIcon
              active={activeStep === 'rough-cut'}
              onClick={() => setActiveStep('rough-cut')}
              label="Rough Cut"
            >
              <svg
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M14.121 14.121L19 19m-7-7l7-7m-7 7l-2.879 2.879M12 12L9.121 9.121m0 5.758a3 3 0 10-4.243 4.243 3 3 0 004.243-4.243zm0-5.758a3 3 0 10-4.243-4.243 3 3 0 004.243 4.243z"
                />
              </svg>
            </NavIcon>

            <NavIcon
              active={activeStep === 'editor'}
              onClick={() => setActiveStep('editor')}
              label="Editor"
            >
              <svg
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4 6h16M4 12h16m-7 6h7"
                />
              </svg>
            </NavIcon>

            <NavIcon
              active={activeStep === 'export'}
              onClick={() => setActiveStep('export')}
              label="Export"
            >
              <svg
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
                />
              </svg>
            </NavIcon>
          </nav>
        </aside>

        {/* Center Content Area */}
        <main className="flex flex-1 flex-col overflow-hidden bg-base relative">
          <Group orientation="vertical">
            {/* Top Area */}
            <Panel defaultSize={80} minSize={30} className="flex flex-col">
              <Group orientation="horizontal">
                {/* Dynamic Content Panel */}
                <Panel defaultSize={60} minSize={30} className="flex flex-col relative z-0">
                  {activeStep === 'assets' && (
                    <AssetsPanel
                      project={project}
                      projectStatus={projectStatus}
                      onProjectUpdated={loadProject}
                      activeVideoId={activeVideoId}
                      onSelectVideo={handleVideoSelect}
                      onNavigateToEdit={(videoId) => {
                        handleVideoSelect(videoId)
                        setActiveStep('rough-cut')
                      }}
                    />
                  )}
                  {activeStep === 'rough-cut' && (
                    <RoughCutPanel
                      project={project}
                      activeVideoId={activeVideoId}
                      onSeek={handleSeek}
                      onProjectUpdated={loadProject}
                      projectVersion={projectVersion}
                    />
                  )}
                  {activeStep === 'editor' && (
                    <EditorPanel />
                  )}
                  {activeStep === 'export' && (
                    <ExportPanel project={project} onProjectUpdated={loadProject} />
                  )}
                </Panel>

                {/* Right Panel (Video Player) */}
                {(activeStep === 'rough-cut' || activeStep === 'editor' || (activeStep === 'assets' && activeVideoId)) && (
                  <>
                    <Separator className="relative flex w-[2px] items-center justify-center bg-white/5 transition-colors hover:bg-brand-light active:bg-brand-medium z-20 before:absolute before:inset-y-0 before:-inset-x-2 before:z-10" />
                    <Panel
                      defaultSize={40}
                      minSize={20}
                      className="flex flex-col shrink-0 bg-surface/30 relative z-0"
                    >
                      <div className="p-4 flex-1 h-full">
                        {activeVideoId && project.videos[activeVideoId] ? (
                          <VideoPlayer
                            ref={playerRef}
                            project={project}
                            activeVideoId={activeVideoId}
                            video={project.videos[activeVideoId]}
                            onTimeUpdate={setCurrentTime}
                            onDurationChange={setDuration}
                            pendingSeek={pendingSeek}
                            onPendingSeekComplete={() => setPendingSeek(null)}
                            previewFinalCut={previewFinalCut}
                            projectVersion={projectVersion}
                            onVideoEnded={handleVideoEnded}
                          />
                        ) : (
                          <div className="flex aspect-video w-full items-center justify-center rounded-xl bg-surface/50 border border-white/5 text-sm text-content-muted">
                            No video selected
                          </div>
                        )}
                      </div>
                    </Panel>
                  </>
                )}
              </Group>
            </Panel>

            {/* Bottom Bar: Timeline */}
            {(activeStep === 'rough-cut' || activeStep === 'assets') &&
              project.video_orders.length > 0 &&
              activeVideoId &&
              project.videos[activeVideoId] && (
                <>
                  <Separator className="relative flex h-[2px] w-full items-center justify-center bg-white/5 transition-colors hover:bg-brand-light active:bg-brand-medium z-20 before:absolute before:inset-x-0 before:-inset-y-2 before:z-10" />
                  <Panel
                    defaultSize={20}
                    minSize={10}
                    // maxSize={70}
                    className="flex flex-col relative z-0"
                  >
                    <RoughCutTimeline
                      project={project}
                      activeVideoId={activeVideoId}
                      currentTime={currentTime}
                      duration={duration}
                      onSeek={handleSeek}
                      onSelectVideo={handleVideoSelect}
                      previewFinalCut={previewFinalCut}
                      onTogglePreviewFinalCut={() => setPreviewFinalCut(!previewFinalCut)}
                      projectVersion={projectVersion}
                    />
                  </Panel>
                </>
              )}
          </Group>
        </main>
      </div>
    </div>
  )
}

function NavIcon({
  active,
  onClick,
  children,
  label
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
  label: string
}) {
  return (
    <button
      onClick={onClick}
      className={`group relative flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-200 ${
        active
          ? 'bg-brand-medium text-white shadow-glow'
          : 'text-content-muted hover:bg-white/10 hover:text-content'
      }`}
    >
      {children}

      {/* Tooltip */}
      <div className="pointer-events-none absolute left-full ml-3 opacity-0 transition-opacity group-hover:opacity-100">
        <div className="rounded-md bg-surface px-2 py-1 text-xs font-medium text-content shadow-panel border border-white/10 whitespace-nowrap">
          {label}
        </div>
      </div>
    </button>
  )
}
