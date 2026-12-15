import express from 'express'
import {
  chatsSchema,
  chatSchema,
  connectionSchema,
  messageSchema,
  pageSchema,
  querySchema,
  readSchema,
  sendSchema,
} from '@sift/shared'
import { type WhatsAppAdapter, ConflictingSend, MissingResource } from '@sift/whatsapp-adapter'

export function createApp(adapter: WhatsAppAdapter) {
  const app = express()
  app.disable('x-powered-by')
  app.use(
    '/api',
    (_req, res, next) => {
      res.set('Cache-Control', 'no-store')
      next()
    },
    express.json({ limit: '32kb' }),
  )
  app.get('/api/health', (_req, res) => {
    res.json(connectionSchema.parse({ status: 'ready', mode: 'mock' }))
  })
  app.get('/api/chats', async (_req, res) => {
    res.json(chatsSchema.parse(await adapter.chats()))
  })
  app.get('/api/chats/:id/messages', async (req, res) => {
    const q = querySchema.safeParse(req.query)
    if (!q.success) {
      res.sendStatus(400)
      return
    }
    res.json(pageSchema.parse(await adapter.history(req.params.id, q.data.limit, q.data.before)))
  })
  app.post('/api/messages/text', async (req, res) => {
    const input = sendSchema.safeParse(req.body)
    if (!input.success) {
      res.sendStatus(400)
      return
    }
    res.json(messageSchema.parse(await adapter.send(input.data)))
  })
  app.post('/api/chats/:id/read', async (req, res) => {
    const input = readSchema.safeParse(req.body)
    if (!input.success) {
      res.sendStatus(400)
      return
    }
    res.json(chatSchema.parse(await adapter.read(req.params.id, input.data.ids)))
  })
  const errors: express.ErrorRequestHandler = (error: unknown, _req, res, next) => {
    if (res.headersSent) {
      next(error)
      return
    }
    if (error instanceof MissingResource) res.sendStatus(404)
    else if (error instanceof ConflictingSend) res.sendStatus(409)
    else if (error instanceof SyntaxError || error instanceof URIError) res.sendStatus(400)
    else if (error && typeof error === 'object' && 'status' in error && error.status === 413)
      res.sendStatus(413)
    else res.sendStatus(500)
  }
  app.use(errors)
  return app
}
