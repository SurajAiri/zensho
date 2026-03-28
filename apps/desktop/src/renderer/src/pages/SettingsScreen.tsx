import { useCallback, useEffect, useMemo, useState } from 'react'

import { api } from '@renderer/lib/api'
import type { EnvStatusResponse, ModelListResponse, ProviderInfo } from '@renderer/types/api'

type SettingsScreenProps = {
  onBackToProjects: () => void
}

type SaveState = {
  loading: boolean
  message: string | null
  error: string | null
}

const initialSaveState: SaveState = {
  loading: false,
  message: null,
  error: null
}

function flattenModelOptions(modelList: ModelListResponse | null): string[] {
  if (!modelList) {
    return []
  }

  return modelList.available_models.flatMap((group) => group.models)
}

export function SettingsScreen({ onBackToProjects }: SettingsScreenProps): React.JSX.Element {
  const [providers, setProviders] = useState<ProviderInfo[]>([])
  const [modelList, setModelList] = useState<ModelListResponse | null>(null)
  const [envStatus, setEnvStatus] = useState<EnvStatusResponse | null>(null)
  const [defaultModelDraft, setDefaultModelDraft] = useState('')
  const [providerBaseUrls, setProviderBaseUrls] = useState<Record<string, string>>({})
  const [apiKeyDrafts, setApiKeyDrafts] = useState<Record<string, string>>({})
  const [state, setState] = useState<SaveState>(initialSaveState)

  const availableModelOptions = useMemo(() => flattenModelOptions(modelList), [modelList])

  const setErrorState = (message: string): void => {
    setState({ loading: false, message: null, error: message })
  }

  const setMessageState = (message: string): void => {
    setState({ loading: false, message, error: null })
  }

  const loadSettings = useCallback(async (): Promise<void> => {
    setState((prev) => ({ ...prev, loading: true, error: null }))

    try {
      const [providersResponse, modelsResponse, envResponse] = await Promise.all([
        api.listProviders(),
        api.listModels(),
        api.getEnvStatus()
      ])

      setProviders(providersResponse.providers)
      setModelList(modelsResponse)
      setEnvStatus(envResponse)
      setDefaultModelDraft(modelsResponse.default_model)
      setProviderBaseUrls(
        Object.fromEntries(
          providersResponse.providers.map((provider) => [provider.slug, provider.base_url])
        )
      )

      setState({ loading: false, message: null, error: null })
    } catch (error) {
      setErrorState(error instanceof Error ? error.message : 'Could not load settings')
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(loadSettings)
  }, [loadSettings])

  const onToggleProvider = async (provider: ProviderInfo): Promise<void> => {
    setState((prev) => ({ ...prev, loading: true, error: null, message: null }))

    try {
      await api.updateProvider(provider.slug, { enabled: !provider.enabled })
      await loadSettings()
      setMessageState(`${provider.name} ${provider.enabled ? 'disabled' : 'enabled'} successfully.`)
    } catch (error) {
      setErrorState(error instanceof Error ? error.message : 'Provider update failed')
    }
  }

  const onSaveProviderUrl = async (provider: ProviderInfo): Promise<void> => {
    if (!provider.is_custom) {
      return
    }

    const baseUrl = providerBaseUrls[provider.slug] ?? ''

    setState((prev) => ({ ...prev, loading: true, error: null, message: null }))

    try {
      await api.updateProvider(provider.slug, { base_url: baseUrl })
      await loadSettings()
      setMessageState(`Saved base URL for ${provider.name}.`)
    } catch (error) {
      setErrorState(error instanceof Error ? error.message : 'Base URL update failed')
    }
  }

  const onSaveDefaultModel = async (): Promise<void> => {
    if (!defaultModelDraft) {
      setErrorState('Choose a model first.')
      return
    }

    setState((prev) => ({ ...prev, loading: true, error: null, message: null }))

    try {
      await api.setDefaultModel(defaultModelDraft)
      await loadSettings()
      setMessageState('Default model updated.')
    } catch (error) {
      setErrorState(error instanceof Error ? error.message : 'Default model update failed')
    }
  }

  const onSaveApiKey = async (keyName: string): Promise<void> => {
    const value = (apiKeyDrafts[keyName] ?? '').trim()

    if (!value) {
      setErrorState(`${keyName}: value cannot be empty.`)
      return
    }

    setState((prev) => ({ ...prev, loading: true, error: null, message: null }))

    try {
      await api.setApiKey(keyName, value)
      setApiKeyDrafts((prev) => ({ ...prev, [keyName]: '' }))
      await loadSettings()
      setMessageState(`${keyName} saved.`)
    } catch (error) {
      setErrorState(error instanceof Error ? error.message : 'Failed to save API key')
    }
  }

  const onClearApiKey = async (keyName: string): Promise<void> => {
    setState((prev) => ({ ...prev, loading: true, error: null, message: null }))

    try {
      await api.clearApiKey(keyName)
      await loadSettings()
      setMessageState(`${keyName} cleared.`)
    } catch (error) {
      setErrorState(error instanceof Error ? error.message : 'Failed to clear API key')
    }
  }

  const onClearAllKeys = async (): Promise<void> => {
    setState((prev) => ({ ...prev, loading: true, error: null, message: null }))

    try {
      await api.clearAllApiKeys()
      setApiKeyDrafts({})
      await loadSettings()
      setMessageState('All API keys cleared.')
    } catch (error) {
      setErrorState(error instanceof Error ? error.message : 'Failed to clear all API keys')
    }
  }

  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-[var(--z-border)]/30 bg-[var(--z-bg-surface)]/75 p-6 backdrop-blur-md">
        <p className="text-xs uppercase tracking-[0.2em] text-[var(--z-text-muted)]">
          Configuration
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-[var(--z-text-primary)]">
              Settings
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-[var(--z-text-muted)]">
              Manage providers, default model, and API key storage used by your FastAPI backend.
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToProjects}
            className="rounded-lg border border-[var(--z-border)] bg-[var(--z-bg-elevated)] px-4 py-2 text-sm font-medium text-[var(--z-text-primary)] transition hover:translate-y-[-1px] hover:bg-[var(--z-bg-muted)]"
          >
            Back To Projects
          </button>
        </div>
      </header>

      {(state.error || state.message) && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            state.error
              ? 'border-[var(--z-status-danger)]/50 bg-[var(--z-status-danger)]/10 text-[var(--z-status-danger)]'
              : 'border-[var(--z-status-success)]/50 bg-[var(--z-status-success)]/10 text-[var(--z-status-success)]'
          }`}
        >
          {state.error ?? state.message}
        </div>
      )}

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rounded-2xl border border-[var(--z-border)]/30 bg-[var(--z-bg-surface)]/70 p-5 backdrop-blur-md">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-semibold text-[var(--z-text-primary)]">LLM Providers</h2>
            <button
              type="button"
              onClick={() => void loadSettings()}
              className="rounded-md border border-[var(--z-border)]/70 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--z-text-primary)] transition hover:bg-[var(--z-bg-elevated)]"
            >
              Refresh
            </button>
          </div>

          <div className="space-y-3">
            {providers.map((provider) => (
              <article
                key={provider.slug}
                className="rounded-xl border border-[var(--z-border)]/25 bg-[var(--z-bg-base)]/70 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-[var(--z-text-primary)]">
                      {provider.name}
                    </h3>
                    <p className="text-xs text-[var(--z-text-muted)]">Slug: {provider.slug}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onToggleProvider(provider)}
                    disabled={state.loading}
                    className={`rounded-md border px-3 py-1.5 text-xs font-semibold uppercase tracking-wider transition ${
                      provider.enabled
                        ? 'border-[var(--z-status-success)]/60 bg-[var(--z-status-success)]/15 text-[var(--z-status-success)]'
                        : 'border-[var(--z-border)] text-[var(--z-text-primary)] hover:bg-[var(--z-bg-elevated)]'
                    }`}
                  >
                    {provider.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap gap-2 text-xs">
                  <span
                    className={`rounded-full border px-2 py-1 ${
                      provider.has_api_key
                        ? 'border-[var(--z-status-success)]/50 text-[var(--z-status-success)]'
                        : 'border-[var(--z-status-warning)]/50 text-[var(--z-status-warning)]'
                    }`}
                  >
                    API Key: {provider.has_api_key ? 'Set' : 'Missing'}
                  </span>
                  <span className="rounded-full border border-[var(--z-border)]/60 px-2 py-1 text-[var(--z-text-muted)]">
                    Models: {provider.models.length}
                  </span>
                </div>

                {provider.is_custom && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <input
                      value={providerBaseUrls[provider.slug] ?? ''}
                      onChange={(event) =>
                        setProviderBaseUrls((prev) => ({
                          ...prev,
                          [provider.slug]: event.target.value
                        }))
                      }
                      placeholder="https://example.com/openai/v1"
                      className="min-w-0 flex-1 rounded-lg border border-[var(--z-border)]/60 bg-[var(--z-bg-base)]/80 px-3 py-2 text-sm text-[var(--z-text-primary)] outline-none transition focus:border-[var(--z-status-info)]"
                    />
                    <button
                      type="button"
                      onClick={() => void onSaveProviderUrl(provider)}
                      className="rounded-lg border border-[var(--z-border)] bg-[var(--z-bg-elevated)] px-3 py-2 text-sm font-medium text-[var(--z-text-primary)] transition hover:bg-[var(--z-bg-muted)]"
                    >
                      Save URL
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        </div>

        <div className="space-y-6">
          <div className="rounded-2xl border border-[var(--z-border)]/30 bg-[var(--z-bg-surface)]/70 p-5 backdrop-blur-md">
            <h2 className="text-xl font-semibold text-[var(--z-text-primary)]">Default Model</h2>
            <p className="mt-1 text-sm text-[var(--z-text-muted)]">
              Pick the default model used in rough-cut processing requests.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <select
                value={defaultModelDraft}
                onChange={(event) => setDefaultModelDraft(event.target.value)}
                className="min-w-[220px] flex-1 rounded-lg border border-[var(--z-border)]/60 bg-[var(--z-bg-base)]/80 px-3 py-2 text-sm text-[var(--z-text-primary)] outline-none"
              >
                {availableModelOptions.length === 0 && (
                  <option value="">No models available</option>
                )}
                {availableModelOptions.map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={state.loading || !defaultModelDraft}
                onClick={() => void onSaveDefaultModel()}
                className="rounded-lg border border-[var(--z-border)] bg-[var(--z-bg-elevated)] px-3 py-2 text-sm font-medium text-[var(--z-text-primary)] transition hover:bg-[var(--z-bg-muted)] disabled:opacity-60"
              >
                Save Model
              </button>
            </div>
            {modelList && (
              <p className="mt-3 text-xs text-[var(--z-text-muted)]">
                Current backend default: {modelList.default_model}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-[var(--z-border)]/30 bg-[var(--z-bg-surface)]/70 p-5 backdrop-blur-md">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-semibold text-[var(--z-text-primary)]">API Keys</h2>
              <button
                type="button"
                disabled={state.loading}
                onClick={() => void onClearAllKeys()}
                className="rounded-md border border-[var(--z-status-danger)]/60 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--z-status-danger)] transition hover:bg-[var(--z-status-danger)]/10"
              >
                Clear All
              </button>
            </div>

            <div className="space-y-3">
              {(envStatus?.keys ?? []).map((item) => (
                <div
                  key={item.key}
                  className="rounded-xl border border-[var(--z-border)]/25 bg-[var(--z-bg-base)]/70 p-3"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-[var(--z-text-primary)]">
                      {item.key}
                    </div>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-xs ${
                        item.is_set
                          ? 'border-[var(--z-status-success)]/60 text-[var(--z-status-success)]'
                          : 'border-[var(--z-status-warning)]/60 text-[var(--z-status-warning)]'
                      }`}
                    >
                      {item.is_set ? 'Set' : 'Missing'}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <input
                      type="password"
                      value={apiKeyDrafts[item.key] ?? ''}
                      onChange={(event) =>
                        setApiKeyDrafts((prev) => ({
                          ...prev,
                          [item.key]: event.target.value
                        }))
                      }
                      placeholder="Enter API key value"
                      className="min-w-0 flex-1 rounded-lg border border-[var(--z-border)]/60 bg-[var(--z-bg-base)]/80 px-3 py-2 text-sm text-[var(--z-text-primary)] outline-none transition focus:border-[var(--z-status-info)]"
                    />
                    <button
                      type="button"
                      onClick={() => void onSaveApiKey(item.key)}
                      disabled={state.loading}
                      className="rounded-lg border border-[var(--z-border)] bg-[var(--z-bg-elevated)] px-3 py-2 text-sm font-medium text-[var(--z-text-primary)] transition hover:bg-[var(--z-bg-muted)] disabled:opacity-60"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => void onClearApiKey(item.key)}
                      disabled={state.loading}
                      className="rounded-lg border border-[var(--z-status-danger)]/60 px-3 py-2 text-sm font-medium text-[var(--z-status-danger)] transition hover:bg-[var(--z-status-danger)]/10 disabled:opacity-60"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {envStatus && envStatus.missing.length > 0 && (
              <p className="mt-4 text-xs text-[var(--z-status-warning)]">
                Missing required keys: {envStatus.missing.join(', ')}
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
