import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true,
    port: 5174,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://localhost:7001',
        changeOrigin: true
      },
      '/hubs': {
        target: 'http://localhost:7001',
        changeOrigin: true,
        ws: true
      }
    }
  }
})