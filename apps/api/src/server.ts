import { fileURLToPath } from 'node:url'
import express from 'express'
import { mockAdapter } from '@sift/whatsapp-adapter'
import { createApp } from './app.js'

const app = createApp(mockAdapter())
const port = Number(process.env.PORT ?? 3100)
const host = process.env.SIFT_CONTAINER === 'true' ? '0.0.0.0' : '127.0.0.1'
app.use(express.static(fileURLToPath(new URL('../../web/dist/', import.meta.url))))
app.listen(port, host, () => console.log('Sift mock listening on port ' + port))
