// ---------------------------------------------------------------------------
// Project
// ---------------------------------------------------------------------------

export type ProjectSummary = {
  id: string
  name: string
  description: string | null
  status: string
  video_count: number
  processing_count: number
  failed_count: number
  created_at: string
  updated_at: string
}

export type ProjectDetail = {
  id: string
  name: string
  description: string | null
  status: string
  error_message: string | null
  video_orders: string[]
  videos: Record<string, VideoAsset>
  exports: Record<string, ExportInfo>
}

// ---------------------------------------------------------------------------
// Video
// ---------------------------------------------------------------------------

export type VideoStatus =
  | 'unprocessed'
  | 'queued'
  | 'pre_processing'
  | 'transcribing'
  | 'rough_cutting'
  | 'completed'
  | 'failed'

export type VideoType = 'facecam' | 'screencast'

export type VideoAsset = {
  id: string
  name: string
  path: string
  audio_path: string | null
  fps: number | null
  fps_numerator: number | null
  fps_denominator: number | null
  duration: number | null
  type: VideoType
  status: VideoStatus
  error_message: string | null
  enabled: boolean
  transcript: TranscriptModel | null
  rough_cut_ai: RoughCutModel | null
  rough_cut_human: RoughCutModel | null
}

// ---------------------------------------------------------------------------
// Transcript
// ---------------------------------------------------------------------------

export type TranscriptSegment = {
  text: string
  start: number
  end: number
  words: string[]
  word_start_times: number[]
}

export type TranscriptModel = {
  transcript: string
  segments: TranscriptSegment[]
  duration: number
  language: string
}

// ---------------------------------------------------------------------------
// Rough Cut
// ---------------------------------------------------------------------------

export type CutStatus = 'valid' | 'invalid' | 'silence'

export type RoughCutSegment = {
  text: string
  start: number
  end: number
  word_start_times: number[]
  status: CutStatus
}

export type RoughCutModel = {
  segments: RoughCutSegment[]
  duration: number
  aligned: boolean
  extras: unknown
}

export type RoughCutResponse = {
  source: 'ai' | 'human'
  rough_cut: RoughCutModel
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

export type ExportInfo = {
  export_type: string
  status: string
  output_path: string | null
  error: string | null
}

// ---------------------------------------------------------------------------
// Status Polling
// ---------------------------------------------------------------------------

export type VideoStatusInfo = {
  video_id: string
  name: string
  status: string
  error_message: string | null
  enabled: boolean
  queue_position: number | null
}

export type ExportStatusInfo = {
  export_type: string
  status: string
  output_path: string | null
  download_url: string | null
  error: string | null
}

export type ProjectStatusResponse = {
  project_id: string
  project_name: string
  project_status: string
  videos: VideoStatusInfo[]
  exports: ExportStatusInfo[]
  created_at: string
  updated_at: string
}

// ---------------------------------------------------------------------------
// Config (existing)
// ---------------------------------------------------------------------------

export type ProviderInfo = {
  slug: string
  name: string
  enabled: boolean
  has_api_key: boolean
  is_custom: boolean
  base_url: string
  models: string[]
}

export type ProviderListResponse = {
  providers: ProviderInfo[]
  default_model: string
}

export type AvailableModelGroup = {
  provider: string
  slug: string
  models: string[]
}

export type ModelListResponse = {
  default_model: string
  available_models: AvailableModelGroup[]
}

export type EnvKeyStatus = {
  key: string
  is_set: boolean
}

export type EnvStatusResponse = {
  keys: EnvKeyStatus[]
  missing: string[]
}

export type ApiMessage = {
  message?: string
  detail?: string
}

// ---------------------------------------------------------------------------
// Resolved Timeline
// ---------------------------------------------------------------------------

export type TimelineItemType = 'clip' | 'gap'

export type ResolvedTimelineItem = {
  type: TimelineItemType
  video_id: string | null
  video_path: string | null
  audio_path: string | null
  source_start: number | null
  source_end: number | null
  source_fps: number | null
  duration: number
  timeline_start: number
  label: string | null
  segment_status: string | null
  segment_index: number | null
  video_name: string | null
}

export type ResolvedTimeline = {
  items: ResolvedTimelineItem[]
  total_duration: number
  video_ranges: Record<string, [number, number]>
}

// ---------------------------------------------------------------------------
// Timeline Edits
// ---------------------------------------------------------------------------

export type GapEdit = {
  position: 'before' | 'after'
  segment_idx: number
  video_id: string
  duration: number
}

export type TimelineEditModel = {
  gaps: GapEdit[]
}

// ---------------------------------------------------------------------------
// Waveform
// ---------------------------------------------------------------------------

export type WaveformResponse = {
  peaks: number[]
  samples_per_second: number
}
