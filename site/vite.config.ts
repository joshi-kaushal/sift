import { readFileSync } from 'node:fs'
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
    {
      name: 'emit-deploy-agents-md',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'deploy/agents.md',
          source: readFileSync(path('./deploy/agents.md'), 'utf8'),
        })
      },
      configureServer(server) {
        server.middlewares.use('/deploy/agents.md', (_req, res) => {
          res.setHeader('Content-Type', 'text/markdown; charset=utf-8')
          res.end(readFileSync(path('./deploy/agents.md'), 'utf8'))
        })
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
