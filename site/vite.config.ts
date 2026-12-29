import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const path = (file: string) => fileURLToPath(new URL(file, import.meta.url))
const umamiId = process.env.VITE_UMAMI_WEBSITE_ID?.trim()
const umamiDomains = process.env.VITE_UMAMI_DOMAINS?.trim() || 'sift.kshl.link'
if (umamiId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(umamiId)) {
  throw Error('Invalid VITE_UMAMI_WEBSITE_ID')
}
if (umamiId && !/^[a-z0-9.-]+(?:,[a-z0-9.-]+)*$/i.test(umamiDomains)) {
  throw Error('Invalid VITE_UMAMI_DOMAINS')
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'optional-umami-analytics',
      apply: 'build',
      transformIndexHtml(html, ctx) {
        if (!umamiId || (ctx.path !== '/index.html' && ctx.path !== '/deploy/index.html')) {
          return html
        }
        return html.replace(
          '</head>',
          `    <script defer src="https://cloud.umami.is/script.js" data-website-id="${umamiId}" data-domains="${umamiDomains}"></script>\n  </head>`,
        )
      },
    },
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
