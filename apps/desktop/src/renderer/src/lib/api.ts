import type {
  EnvStatusResponse,
  ModelListResponse,
  ProjectSummary,
  ProviderListResponse
} from '@renderer/types/api'

const BASE_URL = window.desktopApi?.backendUrl ?? 'http://127.0.0.1:18765'

async function parseError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { detail?: string; message?: string }
    return data.detail ?? data.message ?? `Request failed with status ${response.status}`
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
  health: (): Promise<{ status: string }> => request('/health'),

  listProjects: (): Promise<ProjectSummary[]> => request('/api/projects'),
  createProject: (payload: {
    name: string
    description?: string | null
  }): Promise<ProjectSummary> =>
    request('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload)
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
