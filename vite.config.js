import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'https://script.google.com/macros/s/AKfycbz4lCN_BXmQ52-fG2iP3u08n92cxyASuORxTrCAdQYZZne11GnntI8s4B90B1j02CsMKg/exec',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
})
