export type ProjectSummary = {
  id: string
  name: string
  description: string | null
  status: string
  video_count: number
}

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
