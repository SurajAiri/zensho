import { contextBridge, webUtils } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

// Extend the Window interface so the renderer gets full type safety
export interface DesktopApi {
  platform: NodeJS.Platform
  backendUrl: string
  selectVideoFiles: () => Promise<string[]>
  getVideoFileUrl: (path: string) => string
  getPathForFile: (file: File) => string
  revealInFinder: (path: string) => void
}

declare global {
  interface Window {
    desktopApi: DesktopApi
  }
}

function resolveBackendUrl(): string {
  const cliArg = process.argv.find((value) => value.startsWith('--zensho-backend-url='))
  const fromCli = cliArg?.split('=')[1]

  if (fromCli) {
    return fromCli
  }

  return 'http://127.0.0.1:18765'
}

contextBridge.exposeInMainWorld('desktopApi', {
  platform: process.platform,
  backendUrl: resolveBackendUrl(),
  selectVideoFiles: () => electronAPI.ipcRenderer.invoke('dialog:selectVideoFiles'),
  getVideoFileUrl: (path: string) => `zensho-media://${path}`,
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  revealInFinder: (path: string) => electronAPI.ipcRenderer.invoke('dialog:revealInFinder', path)
} satisfies DesktopApi)

contextBridge.exposeInMainWorld('electron', electronAPI)
