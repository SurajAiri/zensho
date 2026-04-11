import type {
  CutStatus,
  EnvStatusResponse,
  ModelListResponse,
  ProjectDetail,
  ProjectStatusResponse,
  ProjectSummary,
  ProviderListResponse,
  ResolvedTimeline,
  RoughCutResponse,
  RoughCutSegment,
  TimelineEditModel,
  VideoAsset,
  WaveformResponse
} from '@renderer/types/api'

const BASE_URL = window.desktopApi?.backendUrl ?? 'http://127.0.0.1:18765'

async function parseError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as any
    if (data.detail) {
      if (typeof data.detail === 'string') return data.detail
      if (Array.isArray(data.detail))
        return data.detail.map((d: any) => `${d.loc?.join('.')}: ${d.msg}`).join(', ')
      return JSON.stringify(data.detail)
    }
    return data.message ?? `Request failed with status ${response.status}`
  } catch {
    return `Request failed with status ${response.status}`
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {})
    },
    ...options
  })

  if (!response.ok) {
    throw new Error(await parseError(response))
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}

export const api = {
  baseUrl: BASE_URL,
  health: (): Promise<{ status: string; version: string; is_dev: boolean }> => request('/health'),

  listProjects: (): Promise<ProjectSummary[]> => request('/api/projects'),
  getProject: (projectId: string): Promise<ProjectDetail> => request(`/api/projects/${projectId}`),
  createProject: (payload: {
    name: string
    description?: string | null
  }): Promise<ProjectSummary> =>
    request('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  updateProject: (
    projectId: string,
    payload: { name?: string; description?: string | null }
  ): Promise<ProjectDetail> =>
    request(`/api/projects/${projectId}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),

  deleteProject: (projectId: string): Promise<void> =>
    request(`/api/projects/${projectId}`, { method: 'DELETE' }),

  getProjectStatus: (projectId: string): Promise<ProjectStatusResponse> =>
    request(`/api/projects/${projectId}/status`),

  processProject: (
    projectId: string,
    model?: string,
    force_type?: string
  ): Promise<{ message: string }> => {
    const url = new URL(`${BASE_URL}/api/projects/${projectId}/process`)
    if (model) url.searchParams.append('model', model)
    if (force_type) url.searchParams.append('force_type', force_type)
    return request(url.pathname + url.search, { method: 'POST' })
  },

  addVideo: (projectId: string, payload: { path: string; order?: number }): Promise<VideoAsset> =>
    request(`/api/projects/${projectId}/videos`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  removeVideo: (projectId: string, videoId: string): Promise<void> =>
    request(`/api/projects/${projectId}/videos/${videoId}`, { method: 'DELETE' }),

  updateVideo: (
    projectId: string,
    videoId: string,
    payload: { enabled?: boolean; type?: 'facecam' | 'screencast' }
  ): Promise<VideoAsset> =>
    request(`/api/projects/${projectId}/videos/${videoId}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),

  reorderVideos: (projectId: string, videoIds: string[]): Promise<{ video_orders: string[] }> =>
    request(`/api/projects/${projectId}/videos/order`, {
      method: 'PUT',
      body: JSON.stringify({ video_ids: videoIds })
    }),

  processVideo: (
    projectId: string,
    videoId: string,
    model?: string,
    force_type?: string
  ): Promise<{ message: string; status: string; video_id: string }> => {
    const url = new URL(`${BASE_URL}/api/projects/${projectId}/videos/${videoId}/process`)
    if (model) url.searchParams.append('model', model)
    if (force_type) url.searchParams.append('force_type', force_type)
    return request(url.pathname + url.search, { method: 'POST' })
  },

  getRoughCut: (projectId: string, videoId: string): Promise<RoughCutResponse> =>
    request(`/api/projects/${projectId}/videos/${videoId}/rough-cut`),

  updateSegment: (
    projectId: string,
    videoId: string,
    segmentIdx: number,
    payload: { text?: string; status?: CutStatus }
  ): Promise<RoughCutSegment> =>
    request(`/api/projects/${projectId}/videos/${videoId}/segments/${segmentIdx}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),

  bulkUpdateSegments: (
    projectId: string,
    videoId: string,
    payload: {
      updates: {
        segment_idx: number
        text?: string
        status?: CutStatus
        word_statuses?: CutStatus[]
      }[]
    }
  ): Promise<{ message: string; count: number }> =>
    request(`/api/projects/${projectId}/videos/${videoId}/segments/bulk`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),

  resetRoughCut: (projectId: string, videoId: string): Promise<{ message: string }> =>
    request(`/api/projects/${projectId}/videos/${videoId}/rough-cut/reset`, { method: 'POST' }),

  exportPreview: (projectId: string): Promise<{ message: string }> =>
    request(`/api/projects/${projectId}/export/preview`, { method: 'POST' }),

  exportFinal: (projectId: string): Promise<{ message: string }> =>
    request(`/api/projects/${projectId}/export/final`, { method: 'POST' }),

  exportDaVinci: (projectId: string): Promise<{ message: string }> =>
    request(`/api/projects/${projectId}/export/davinci`, { method: 'POST' }),

  // --- Resolved Timeline ---
  getResolvedTimeline: (projectId: string, mode: 'preview' | 'full' = 'preview'): Promise<ResolvedTimeline> =>
    request(`/api/projects/${projectId}/resolved-timeline?mode=${mode}`),

  // --- Waveform ---
  getWaveform: (projectId: string, videoId: string, samplesPerSecond: number = 20): Promise<WaveformResponse> =>
    request(`/api/projects/${projectId}/videos/${videoId}/waveform?samples_per_second=${samplesPerSecond}`),

  // --- Timeline Edits ---
  getTimelineEdits: (projectId: string, videoId: string): Promise<TimelineEditModel> =>
    request(`/api/projects/${projectId}/videos/${videoId}/timeline-edits`),

  updateTimelineEdits: (projectId: string, videoId: string, edits: TimelineEditModel): Promise<TimelineEditModel> =>
    request(`/api/projects/${projectId}/videos/${videoId}/timeline-edits`, {
      method: 'PUT',
      body: JSON.stringify(edits)
    }),

  listProviders: (): Promise<ProviderListResponse> => request('/api/config/providers'),
  listModels: (): Promise<ModelListResponse> => request('/api/config/models'),
  getEnvStatus: (): Promise<EnvStatusResponse> => request('/api/config/env/status'),

  updateProvider: (
    slug: string,
    payload: {
      enabled?: boolean
      base_url?: string
    }
  ): Promise<{ message: string }> =>
    request(`/api/config/providers/${slug}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),

  setDefaultModel: (model: string): Promise<{ message: string }> =>
    request('/api/config/default-model', {
      method: 'PUT',
      body: JSON.stringify({ model })
    }),

  setApiKey: (key: string, value: string): Promise<{ message: string }> =>
    request(`/api/config/env/${key}`, {
      method: 'PUT',
      body: JSON.stringify({ value })
    }),

  clearApiKey: (key: string): Promise<{ message: string }> =>
    request(`/api/config/env/${key}`, {
      method: 'DELETE'
    }),

  clearAllApiKeys: (): Promise<{ message: string }> =>
    request('/api/config/env', {
      method: 'DELETE'
    })
}
