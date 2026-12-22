import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Keep the React runtime reusable when only the Sift client changes.
  build: { rollupOptions: { output: { manualChunks: { react: ['react', 'react-dom/client'] } } } },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:3100' },
  },
})
