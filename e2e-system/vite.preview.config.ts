import { defineConfig } from 'vite'

/**
 * Serves the production build for the end-to-end system tests, with the API on the same origin as it is deployed (the web
 * application calls `/api` and `/hubs` on its own host). Test code only: the deployed image is served by nginx (nginx.conf).
 */
const api = process.env['E2E_API_URL'] ?? 'http://localhost:5180'

export default defineConfig({
  preview: {
    port: 4174,
    strictPort: true,
    proxy: {
      '/api': { target: api, changeOrigin: false },
      '/hubs': { target: api, changeOrigin: false, ws: true },
    },
  },
})
