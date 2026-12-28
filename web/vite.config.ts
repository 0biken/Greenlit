import react from '@vitejs/plugin-react'
import { msw } from 'msw/vite'
import { defineConfig } from 'vite'
import { publicHtml } from './scripts/public-html.ts'

const API = process.env.API_ORIGIN ?? 'http://localhost:8000'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  // The mock worker is served in development only; builds never ship it.
  plugins: [react(), publicHtml(), ...(command === 'serve' ? [msw({ mode: 'worker-only' })] : [])],
  build: {
    rolldownOptions: {
      output: {
        // Split stable vendor libraries out of the app shell for faster loads from Lagos/London (M9-04).
        codeSplitting: {
          groups: [
            { name: 'vendor-three', test: /[\\/]node_modules[\\/]three[\\/]/, priority: 30 },
            {
              name: 'vendor-react',
              test: /[\\/]node_modules[\\/](react|react-dom|react-router)[\\/]/,
              priority: 20,
            },
            { name: 'vendor-query', test: /[\\/]node_modules[\\/]@tanstack[\\/]/, priority: 15 },
            {
              name: 'vendor-ui',
              test: /[\\/]node_modules[\\/](@radix-ui|lucide-react|vaul)[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
  server: {
    // Same origin as the API in development, so session and CSRF cookies just work.
    proxy: {
      '/api': { target: API, changeOrigin: false },
      '/_allauth': { target: API, changeOrigin: false },
      // Local stand-in for the storage bucket (uploads and downloads in development).
      '/files': { target: API, changeOrigin: false },
      // Django admin and its static files, as web/vercel.json proxies them in production.
      '/admin': { target: API, changeOrigin: false },
      '/static': { target: API, changeOrigin: false },
    },
  },
}))
