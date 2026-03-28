import { ElectronAPI } from '@electron-toolkit/preload'

interface DesktopApi {
  platform: NodeJS.Platform
  backendUrl: string
  selectVideoFiles: () => Promise<string[]>
  getVideoFileUrl: (path: string) => string
}

declare global {
  interface Window {
    electron: ElectronAPI
    api: unknown
    desktopApi: DesktopApi
  }
}
