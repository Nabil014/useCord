import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { readdirSync, readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'

/** The background blur's engine is served from /mediapipe/wasm, copied from its package. */
function mediapipe(): Plugin {
  const dir = new URL('node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url)
  const files = readdirSync(dir)
  return {
    name: 'mediapipe',
    configureServer(server) {
      server.middlewares.use('/mediapipe/wasm', (req, res, next) => {
        const file = files.find((f) => req.url?.split('?')[0] === '/' + f)
        if (!file) return next()
        res.setHeader('Content-Type', file.endsWith('.wasm') ? 'application/wasm' : 'text/javascript')
        res.end(readFileSync(new URL(file, dir)))
      })
    },
    generateBundle() {
      for (const file of files) this.emitFile({ type: 'asset', fileName: 'mediapipe/wasm/' + file, source: readFileSync(new URL(file, dir)) })
    },
  }
}

/** The whiteboard's fonts, which would otherwise come from a CDN, copied from its package to /excalidraw/fonts. */
function excalidraw(): Plugin {
  const dir = new URL('node_modules/@excalidraw/excalidraw/dist/prod/fonts/', import.meta.url)
  const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.woff2')).map((f) => f.replaceAll('\\', '/'))
  return {
    name: 'excalidraw',
    configureServer(server) {
      server.middlewares.use('/excalidraw/fonts', (req, res, next) => {
        const file = files.find((f) => req.url?.split('?')[0] === '/' + f)
        if (!file) return next()
        res.setHeader('Content-Type', 'font/woff2')
        res.end(readFileSync(new URL(file, dir)))
      })
    },
    generateBundle() {
      for (const file of files) this.emitFile({ type: 'asset', fileName: 'excalidraw/fonts/' + file, source: readFileSync(new URL(file, dir)) })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwind(), mediapipe(), excalidraw()],
  build: { chunkSizeWarningLimit: 1200 },
  server: { proxy: { '/api': 'http://127.0.0.1:3000', '/transcripcion': 'http://127.0.0.1:3000', '/ws': { target: 'ws://127.0.0.1:3000', ws: true } } },
})
