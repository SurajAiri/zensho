import Versions from './components/Versions'
import electronLogo from './assets/electron.svg'
import { useState } from 'react'

type EndpointResult = {
  endpoint: '/health' | '/api/message'
  ok: boolean
  status?: number
  body?: unknown
  error?: string
}

function App(): React.JSX.Element {
  const [isTesting, setIsTesting] = useState(false)
  const [results, setResults] = useState<EndpointResult[]>([])

  const ipcHandle = (): void => window.electron.ipcRenderer.send('ping')

  const runBackendTest = async (): Promise<void> => {
    setIsTesting(true)
    setResults([])

    const baseUrl = window.desktopApi?.backendUrl ?? 'http://127.0.0.1:18765'
    const endpoints: Array<EndpointResult['endpoint']> = ['/health', '/api/message']
    const nextResults: EndpointResult[] = []

    for (const endpoint of endpoints) {
      try {
        const response = await fetch(`${baseUrl}${endpoint}`)
        let payload: unknown = null

        try {
          payload = await response.json()
        } catch {
          payload = await response.text()
        }

        nextResults.push({
          endpoint,
          ok: response.ok,
          status: response.status,
          body: payload
        })
      } catch (error) {
        nextResults.push({
          endpoint,
          ok: false,
          error: error instanceof Error ? error.message : String(error)
        })
      }
    }

    setResults(nextResults)
    setIsTesting(false)
  }

  const allHealthy = results.length > 0 && results.every((result) => result.ok)

  return (
    <>
      <img alt="logo" className="logo" src={electronLogo} />
      <div className="creator">Powered by electron-vite</div>
      <div className="text">
        Build an Electron app with <span className="react">React</span>
        &nbsp;and <span className="ts">TypeScript</span>
      </div>
      <p className="tip">
        Please try pressing <code>F12</code> to open the devTool
      </p>
      <div className="actions">
        <div className="action">
          <a href="https://electron-vite.org/" target="_blank" rel="noreferrer">
            Documentation
          </a>
        </div>
        <div className="action">
          <a target="_blank" rel="noreferrer" onClick={ipcHandle}>
            Send IPC
          </a>
        </div>
        <div className="action">
          <button type="button" onClick={runBackendTest} disabled={isTesting}>
            {isTesting ? 'Testing backend...' : 'Test Backend'}
          </button>
        </div>
      </div>
      {results.length > 0 && (
        <div className="backend-status" role="status" aria-live="polite">
          <div className={`backend-summary ${allHealthy ? 'ok' : 'fail'}`}>
            {allHealthy
              ? 'Backend is reachable from desktop app.'
              : 'One or more backend checks failed.'}
          </div>
          <ul>
            {results.map((result) => (
              <li key={result.endpoint} className={result.ok ? 'ok' : 'fail'}>
                <strong>{result.endpoint}</strong>
                <span>
                  {result.ok
                    ? ` OK (${result.status})`
                    : ` Failed${result.status ? ` (${result.status})` : ''}`}
                </span>
                {result.error ? (
                  <pre>{result.error}</pre>
                ) : (
                  <pre>{JSON.stringify(result.body, null, 2)}</pre>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Versions></Versions>
    </>
  )
}

export default App
