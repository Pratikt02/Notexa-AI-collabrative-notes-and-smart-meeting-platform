import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '/api': {
          target: env.VITE_PROXY_TARGET || 'http://127.0.0.1:4000',
          ws: true,
        },
      },
    },
    // Render serves the app from the domain root. Override this at build time
    // only when deploying under a sub-path (for example, GitHub Pages).
    base: env.VITE_BASE_PATH || '/',
  }
})
