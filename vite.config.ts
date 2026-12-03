import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import type { ProxyOptions } from 'vite'

export default defineConfig(({ mode }) => {
  const backendDir = fileURLToPath(new URL('../accesspath-backend/', import.meta.url))
  const env = loadEnv(mode, backendDir, ['AI_ANALYZE_TOKEN'])
  const token = env.AI_ANALYZE_TOKEN?.trim()
  const backendPort = process.env.ACCESSPATH_BACKEND_PORT
  const backend = `http://127.0.0.1:${backendPort && /^\d{1,5}$/.test(backendPort) ? backendPort : '3000'}`
  const proxy: Record<string, ProxyOptions> = token ? {
    '/api': {
      target: backend,
      changeOrigin: true,
      headers: { Authorization: `Bearer ${token}` },
    },
  } : {}

  return {
    plugins: [react()],
    server: { host: '127.0.0.1', proxy },
    preview: { host: '127.0.0.1', proxy },
  }
})
