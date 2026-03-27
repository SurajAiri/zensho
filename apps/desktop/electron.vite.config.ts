import { resolve } from 'path'
import { copyFileSync, mkdirSync } from 'fs'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import type { Plugin } from 'vite'

/**
 * Tiny Vite plugin that copies the splash screen HTML into the main
 * process output directory so it's available at runtime.
 */
function copySplashPlugin(): Plugin {
  return {
    name: 'copy-splash-html',
    writeBundle(options): void {
      const outDir = options.dir ?? resolve('out/main')
      const src = resolve('src/main/splash.html')
      mkdirSync(outDir, { recursive: true })
      copyFileSync(src, resolve(outDir, 'splash.html'))
    }
  }
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin(), copySplashPlugin()]
  },
  preload: {
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src')
      }
    },
    plugins: [react(), tailwindcss()]
  }
})
