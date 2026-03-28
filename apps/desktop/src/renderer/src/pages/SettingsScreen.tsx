import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import { api } from '@renderer/lib/api'
import type { EnvStatusResponse, ModelListResponse, ProviderInfo } from '@renderer/types/api'

type SettingsScreenProps = {
  onBackToProjects: () => void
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
  const [loading, setLoading] = useState(false)

  const availableModelOptions = useMemo(() => flattenModelOptions(modelList), [modelList])

  const loadSettings = useCallback(async (): Promise<void> => {
    setLoading(true)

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
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load settings')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(loadSettings)
  }, [loadSettings])

  const onToggleProvider = async (provider: ProviderInfo): Promise<void> => {
    setLoading(true)

    try {
      await api.updateProvider(provider.slug, { enabled: !provider.enabled })
      await loadSettings()
      toast.success(`${provider.name} ${provider.enabled ? 'disabled' : 'enabled'} successfully.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Provider update failed')
    } finally {
      setLoading(false)
    }
  }

  const onSaveProviderUrl = async (provider: ProviderInfo): Promise<void> => {
    if (!provider.is_custom) {
      return
    }

    const baseUrl = providerBaseUrls[provider.slug] ?? ''
    setLoading(true)

    try {
      await api.updateProvider(provider.slug, { base_url: baseUrl })
      await loadSettings()
      toast.success(`Saved base URL for ${provider.name}.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Base URL update failed')
    } finally {
      setLoading(false)
    }
  }

  const onSaveDefaultModel = async (): Promise<void> => {
    if (!defaultModelDraft) {
      toast.error('Choose a model first.')
      return
    }

    setLoading(true)

    try {
      await api.setDefaultModel(defaultModelDraft)
      await loadSettings()
      toast.success('Default model updated.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Default model update failed')
    } finally {
      setLoading(false)
    }
  }

  const onSaveApiKey = async (keyName: string): Promise<void> => {
    const value = (apiKeyDrafts[keyName] ?? '').trim()

    if (!value) {
      toast.error(`${keyName}: value cannot be empty.`)
      return
    }

    setLoading(true)

    try {
      await api.setApiKey(keyName, value)
      setApiKeyDrafts((prev) => ({ ...prev, [keyName]: '' }))
      await loadSettings()
      toast.success(`${keyName} saved.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save API key')
    } finally {
      setLoading(false)
    }
  }

  const onClearApiKey = async (keyName: string): Promise<void> => {
    setLoading(true)

    try {
      await api.clearApiKey(keyName)
      await loadSettings()
      toast.success(`${keyName} cleared.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to clear API key')
    } finally {
      setLoading(false)
    }
  }

  const onClearAllKeys = async (): Promise<void> => {
    setLoading(true)

    try {
      await api.clearAllApiKeys()
      setApiKeyDrafts({})
      await loadSettings()
      toast.success('All API keys cleared.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to clear all API keys')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-8">
      <header className="rounded-3xl bg-surface/50 p-6 shadow-elevated border border-white/5 backdrop-blur-xl">
        <p className="text-[11px] font-bold uppercase tracking-widest text-content-muted/80">
          Configuration
        </p>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-content">
              Settings
            </h1>
            <p className="mt-1.5 max-w-2xl text-[15px] text-content-muted">
              Manage providers, default models, and API keys for your AI processing pipeline.
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToProjects}
            className="rounded-xl bg-elevated/70 px-4 py-2.5 text-[14px] font-semibold text-content shadow-sm transition-colors duration-200 hover:bg-muted border border-white/10"
          >
            ← Back To Projects
          </button>
        </div>
      </header>

      <section className="grid grid-cols-1 gap-8 xl:grid-cols-2">
        <div className="space-y-6">
          <div className="rounded-3xl bg-surface/50 p-6 shadow-panel border border-white/5 backdrop-blur-md">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xl font-bold text-content">LLM Providers</h2>
              <button
                type="button"
                onClick={() => void loadSettings()}
                className="rounded-lg bg-base px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-content transition-colors hover:bg-muted border border-white/5"
              >
                Refresh
              </button>
            </div>

            <div className="space-y-4">
              {providers.map((provider) => (
                <article
                  key={provider.slug}
                  className="rounded-2xl bg-base border border-white/5 p-5 shadow-sm transition-colors hover:border-white/10"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-[16px] font-bold text-content">
                        {provider.name}
                      </h3>
                      <p className="text-[12px] text-content-muted/80 font-mono mt-0.5">{provider.slug}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onToggleProvider(provider)}
                      disabled={loading}
                      className={`rounded-lg px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider transition-colors ${
                        provider.enabled
                          ? 'bg-success/15 text-success hover:bg-success/25'
                          : 'bg-surface text-content-muted hover:bg-muted hover:text-content'
                      }`}
                    >
                      {provider.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2 text-[12px] font-medium">
                    <span
                      className={`rounded-lg px-2.5 py-1 ${
                        provider.has_api_key
                          ? 'bg-success/10 text-success'
                          : 'bg-warning/10 text-warning'
                      }`}
                    >
                      API Key: {provider.has_api_key ? 'Set' : 'Missing'}
                    </span>
                    <span className="rounded-lg bg-surface px-2.5 py-1 text-content-muted">
                      Models: {provider.models.length}
                    </span>
                  </div>

                  {provider.is_custom && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      <input
                        value={providerBaseUrls[provider.slug] ?? ''}
                        onChange={(event) =>
                          setProviderBaseUrls((prev) => ({
                            ...prev,
                            [provider.slug]: event.target.value
                          }))
                        }
                        placeholder="https://example.com/openai/v1"
                        className="min-w-0 flex-1 rounded-xl bg-surface border border-white/5 px-4 py-2.5 text-[14px] text-content outline-none transition-all focus:border-brand-medium/60 focus:ring-4 focus:ring-brand-medium/10"
                      />
                      <button
                        type="button"
                        onClick={() => void onSaveProviderUrl(provider)}
                        className="rounded-xl bg-content px-4 py-2.5 text-[13px] font-bold text-base transition-colors hover:bg-brand-medium border border-transparent"
                      >
                        Save URL
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-8">
          <div className="rounded-3xl bg-surface/50 p-6 shadow-panel border border-white/5 backdrop-blur-md">
            <h2 className="text-xl font-bold text-content">Default Model</h2>
            <p className="mt-1.5 text-[14px] text-content-muted">
              Select the default AI model used by the pipeline to analyze videos.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <select
                value={defaultModelDraft}
                onChange={(event) => setDefaultModelDraft(event.target.value)}
                className="min-w-[220px] flex-1 appearance-none rounded-xl bg-base border border-white/5 px-4 py-3 text-[14px] font-medium text-content outline-none transition-all focus:border-brand-medium/60 focus:ring-4 focus:ring-brand-medium/10"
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
                disabled={loading || !defaultModelDraft}
                onClick={() => void onSaveDefaultModel()}
                className="rounded-xl bg-content px-5 py-3 text-[14px] font-bold text-base transition-colors hover:bg-brand-medium disabled:opacity-50"
              >
                Set Default
              </button>
            </div>
            {modelList && (
              <p className="mt-4 rounded-lg bg-base/50 px-3 py-2 text-[12px] font-medium text-content-muted border border-white/5 inline-flex">
                <span className="opacity-70 mr-2">Current Active:</span> <span className="text-content">{modelList.default_model}</span>
              </p>
            )}
          </div>

          <div className="rounded-3xl bg-surface/50 p-6 shadow-panel border border-white/5 backdrop-blur-md">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-content">API Keys</h2>
              <button
                type="button"
                disabled={loading}
                onClick={() => void onClearAllKeys()}
                className="rounded-lg bg-danger/10 border border-danger/20 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-danger transition-colors hover:bg-danger/20"
              >
                Clear All
              </button>
            </div>

            <div className="space-y-4">
              {(envStatus?.keys ?? []).map((item) => (
                <div
                  key={item.key}
                  className="rounded-2xl bg-base border border-white/5 p-4 shadow-sm"
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="text-[14px] font-bold font-mono text-content">
                      {item.key}
                    </div>
                    <span
                      className={`rounded-lg px-2 py-0.5 text-[11px] font-bold uppercase tracking-widest ${
                        item.is_set
                          ? 'bg-success/15 text-success'
                          : 'bg-warning/15 text-warning'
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
                      placeholder="Enter secret key..."
                      className="min-w-0 flex-1 rounded-xl bg-surface border border-white/5 px-4 py-2.5 text-[14px] text-content outline-none transition-all focus:border-brand-medium/60 focus:ring-4 focus:ring-brand-medium/10"
                    />
                    <button
                      type="button"
                      onClick={() => void onSaveApiKey(item.key)}
                      disabled={loading}
                      className="rounded-xl bg-elevated/90 px-4 py-2.5 text-[13px] font-bold text-content transition-colors hover:bg-muted border border-white/5 disabled:opacity-50"
                    >
                      Save
                    </button>
                    {item.is_set && (
                      <button
                        type="button"
                        onClick={() => void onClearApiKey(item.key)}
                        disabled={loading}
                        className="rounded-xl bg-danger/10 px-4 py-2.5 text-[13px] font-bold text-danger transition-colors hover:bg-danger/20 border border-danger/20 disabled:opacity-50"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {envStatus && envStatus.missing.length > 0 && (
              <div className="mt-5 rounded-xl border border-warning/30 bg-warning/10 p-4">
                <p className="text-[13px] font-medium text-warning flex items-start gap-2">
                  <span className="font-bold shrink-0">Required:</span> 
                  <span>{envStatus.missing.join(', ')}</span>
                </p>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
