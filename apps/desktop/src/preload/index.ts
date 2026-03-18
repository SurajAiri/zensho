import { contextBridge } from 'electron'

// Extend the Window interface so the renderer gets full type safety
export interface DesktopApi {
  platform: NodeJS.Platform
  backendUrl: string
}

declare global {
  interface Window {
    desktopApi: DesktopApi
  }
}

contextBridge.exposeInMainWorld('desktopApi', {
  platform: process.platform,
  backendUrl: 'http://127.0.0.1:8000'
} satisfies DesktopApi)
