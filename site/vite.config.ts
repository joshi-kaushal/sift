import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const path = (file: string) => fileURLToPath(new URL(file, import.meta.url))
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'static-demo-policy',
      apply: 'build',
      transformIndexHtml(html, ctx) {
        if (ctx.path !== '/demo/index.html') return html
        return html.replace(
          '<head>',
          `<head>
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; manifest-src 'self'; img-src 'self' data: blob:; media-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'">`,
        )
      },
    },
  ],
  resolve: { alias: { '@sift/shared': path('../packages/shared/src/index.ts') } },
  build: {
    rollupOptions: {
      input: {
        home: path('./index.html'),
        demo: path('./demo/index.html'),
        deploy: path('./deploy/index.html'),
      },
    },
  },
})
