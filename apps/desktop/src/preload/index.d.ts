import { ElectronAPI } from '@electron-toolkit/preload'

interface DesktopApi {
  platform: NodeJS.Platform
  backendUrl: string
}

declare global {
  interface Window {
    electron: ElectronAPI
    api: unknown
    desktopApi: DesktopApi
  }
}
