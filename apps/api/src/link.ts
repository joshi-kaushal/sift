import { allowedReactions } from './emoji.js'
import express from 'express'
import { createHash, randomBytes } from 'node:crypto'
import type { fileOwner, publicOwner } from './owner.js'
export { fileOwner } from './owner.js'
import {
  fileLimit,
  contactChoice,
  loginSchema,
  trustLifetime,
  revokeBrowser,
  phoneLinkSchema,
  phoneCodeSchema,
  type Message,
  personalQuery,
  searchQuery,
  searchMessages,
  replySchema,
  groupId,
  groupQuery,
  inboxScope,
  organizeRequest,
  messageAction,
  messageOptions,
  pictureQuery,
  photoQuery,
  reactionQuery,
  readChange,
  notificationRequest,
  viewedSchema,
} from '@sift/shared'
import { pictureUrl, thumbnail } from './pictures.js'
import { prepareUpload } from '@sift/whatsapp-adapter'
import { createPush, type PushProvider } from './push.js'
import type { Contacts, Device, Inbox, Live, PhotoLoader } from '@sift/whatsapp-adapter'

const localOrigin = 'http://localhost:3120'
function privateHost(origin?: string) {
  if (!origin) return
  // Allow one canonical Tailscale machine name. Never infer it from proxy headers.
  const label = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?'
  if (!new RegExp(`^https://${label}\\.${label}\\.ts\\.net(?::8443)?$`).test(origin))
    throw Error('Invalid Sift private HTTPS origin')
  return new URL(origin).host
}
function sessionKey(origin: string, token?: string) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return ''
  return createHash('sha256').update(origin).update(token).digest('hex')
}
const ttl = 8 * 60 * 60 * 1000

export function createLinkApp(
  device: Device,
  owner: ReturnType<typeof fileOwner | typeof publicOwner>,
  clock = Date.now,
  inbox?: Inbox,
  live?: Live,
  directory?: Contacts,
  clientBuild?: string,
  privateOrigin?: string,
  provider?: PushProvider,
) {
  const hosted = 'origin' in owner ? owner : undefined
  if (hosted && privateOrigin) throw Error('Choose one Sift origin')
  const trusted = hosted?.browsers
  const remote = privateHost(privateOrigin)
  const publicHost = hosted && new URL(hosted.origin).host
  const cookie = hosted ? '__Host-sift' : 'sift_test_session'
  const flags = {
    path: hosted ? '/' : '/api/link',
    secure: true,
    httpOnly: true,
    sameSite: 'strict',
  } as const
  const app = express()
  app.disable('x-powered-by')
  app.disable('etag')
  app.use((_req, res, next) => {
    res.set({
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; img-src 'self' blob:; media-src blob:; style-src 'self' 'unsafe-inline'",
    })
    next()
  })
  app.get('/api/health', (_req, res) => {
    res.json({ mode: 'pairing' })
  })
  const signedIn = new Map<string, number>()
  const listed = new Map<string, Set<string>>()
  const contacts = new Map<string, Set<string>>()
  const pictures = new Map<string, Map<string, string>>()
  const photos = new Map<string, Map<string, PhotoLoader>>()
  type Grant = { react: boolean; quote: boolean; actions: ReturnType<typeof messageOptions> }
  const messageTargets = new Map<string, Map<string, Grant>>()
  const opened = new Map<string, Set<string>>()
  function openSession(id: string, until: number) {
    signedIn.set(id, until)
    listed.set(id, new Set())
    contacts.set(id, new Set())
    pictures.set(id, new Map())
    photos.set(id, new Map())
    messageTargets.set(id, new Map())
    opened.set(id, new Set())
  }
  // Restored logins still have to list and open chats to obtain fresh grants.
  for (const entry of trusted?.active(clock()) ?? []) openSession(entry.hash, entry.expiresAt)
  function registerTarget(session: string, chatId: string, message: Message) {
    const targets = messageTargets.get(session)
    if (!targets || message.chatId !== chatId || !opened.get(session)?.has(chatId)) return
    const key = chatId + '/' + message.id
    targets.delete(key)
    if (message.canReact || message.canQuote)
      targets.set(key, {
        react: !!message.canReact,
        quote: !!message.canQuote,
        actions: messageOptions(message),
      })
    if (targets.size > 2048) targets.delete(targets.keys().next().value!)
  }
  const streams = new Map<string, Set<express.Response>>()
  const activeSession = (id: string) => (signedIn.get(id) ?? 0) > clock()
  const push =
    provider && live && inbox
      ? createPush(
          provider,
          device,
          inbox,
          live,
          activeSession,
          (id) => !!streams.get(id)?.size,
          clock,
        )
      : undefined
  function revoke(id: string) {
    signedIn.delete(id)
    push?.revoke(id)
    listed.delete(id)
    contacts.delete(id)
    pictures.delete(id)
    photos.delete(id)
    messageTargets.delete(id)
    opened.delete(id)
    for (const stream of streams.get(id) ?? []) stream.end()
    streams.delete(id)
  }
  let attempts: number[] = []
  let verifying = false
  app.use((req, res, next) => {
    if (hosted) {
      if (req.headers.host !== publicHost) return void res.sendStatus(403)
      res.locals.origin = hosted.origin
    } else if (req.headers.host === 'localhost:3120') res.locals.origin = localOrigin
    else if (remote && req.headers.host === remote) res.locals.origin = privateOrigin
    else {
      res.sendStatus(403)
      return
    }
    next()
  })
  const routes = express.Router()
  routes.use(
    (req, res, next) => {
      const origin = res.locals.origin
      if (
        req.get('X-Sift') !== 'pairing' ||
        (req.get('origin') !== undefined && req.get('origin') !== origin) ||
        (req.get('sec-fetch-site') && req.get('sec-fetch-site') !== 'same-origin') ||
        (req.method !== 'GET' &&
          (req.get('origin') !== origin ||
            !req.is(req.path === '/attachment' ? 'multipart/form-data' : 'application/json')))
      ) {
        res.sendStatus(403)
        return
      }
      for (const [id, until] of signedIn) if (until <= clock()) revoke(id)
      const token = req.headers.cookie
        ?.split(/;\s*/)
        .find((x) => x.startsWith(cookie + '='))
        ?.slice(cookie.length + 1)
      res.locals.id = sessionKey(origin, token)
      next()
    },
    express.json({ limit: '32kb' }),
  )
  routes.get('/owner', async (_req, res) => {
    if (clientBuild) res.set('X-Sift-Build', clientBuild)
    const setup = await owner.setup()
    if (setup && res.locals.origin !== localOrigin) return void res.sendStatus(403)
    const id = res.locals.id
    res.json({
      setup,
      signedIn: activeSession(id),
      ...(hosted && { totp: true }),
      ...(activeSession(id) &&
        trusted?.active(clock()).some((entry) => entry.hash === id) && { trusted: true }),
    })
  })
  routes.post('/login', async (req, res) => {
    attempts = attempts.filter((at) => at > clock() - 60000)
    if (verifying || attempts.length >= 5) {
      res.sendStatus(429)
      return
    }
    const parsed = loginSchema.safeParse(req.body)
    if (!parsed.success || (parsed.data.trust && !hosted)) {
      res.sendStatus(400)
      return
    }
    attempts.push(clock())
    verifying = true
    try {
      if (res.locals.origin !== localOrigin && (parsed.data.code || (await owner.setup())))
        return void res.sendStatus(403)
      const { passphrase, otp, code, trust } = parsed.data
      const accepted =
        'origin' in owner
          ? code === undefined && (await owner.authenticate(passphrase, otp, clock()))
          : otp === undefined && (await owner.authenticate(passphrase, code))
      if (!accepted) {
        res.sendStatus(401)
        return
      }
      attempts = []
      const token = randomBytes(32).toString('hex')
      const id = sessionKey(res.locals.origin, token)
      const now = clock()
      const maxAge = trust ? trustLifetime : ttl
      const expiresAt = now + maxAge
      const evicted = trusted?.replace(
        res.locals.id,
        now,
        trust ? { hash: id, expiresAt } : undefined,
      )
      if (evicted) revoke(evicted)
      revoke(res.locals.id)
      openSession(id, expiresAt)
      res.cookie(cookie, token, { ...flags, maxAge }).json({ ok: true })
    } finally {
      verifying = false
    }
  })
  routes.use((_req, res, next) => {
    if (!signedIn.has(res.locals.id)) {
      res.sendStatus(401)
      return
    }
    next()
  })
  if (trusted) {
    const browsers = (current: string) =>
      trusted
        .active(clock())
        .map(({ hash, id, expiresAt }) => ({ id, expiresAt, current: current === hash }))
    routes.get('/browsers', (_req, res) => {
      res.json(browsers(res.locals.id))
    })
    routes.post('/browsers/revoke', (req, res) => {
      const input = revokeBrowser.safeParse(req.body)
      if (!input.success) return void res.sendStatus(400)
      const target = trusted.active(clock()).find((entry) => entry.id === input.data.id)
      if (!target || target.hash === res.locals.id) return void res.sendStatus(409)
      trusted.replace(target.hash, clock())
      revoke(target.hash)
      res.json(browsers(res.locals.id))
    })
  }
  routes.post('/signout', (_req, res) => {
    trusted?.replace(res.locals.id, clock())
    revoke(res.locals.id)
    res.clearCookie(cookie, flags).json({ ok: true })
  })
  routes.get('/notifications', (_req, res) => {
    res.json(
      push?.status(res.locals.id) ?? {
        personal: false,
        group: false,
        preview: false,
        failed: false,
        publicKey: null,
      },
    )
  })
  routes.post('/notifications', async (req, res) => {
    const parsed = notificationRequest.safeParse(req.body)
    if (!parsed.success) return void res.sendStatus(400)
    if (!push) return void res.sendStatus(503)
    if ((parsed.data.personal || parsed.data.group) && (await device.status()) !== 'connected')
      return void res.sendStatus(409)
    if (res.destroyed || !activeSession(res.locals.id)) return void res.sendStatus(403)
    const updated = push.save(res.locals.id, parsed.data)
    if (!updated) return void res.sendStatus(400)
    res.json(updated)
  })
  routes.get('/session', async (_req, res) => {
    if (clientBuild) res.set('X-Sift-Build', clientBuild)
    const state = await device.status()
    if (!activeSession(res.locals.id)) return void res.sendStatus(401)
    if (state === 'connected') live?.trackArrivals()
    res.json({ state, reads: state === 'connected' ? live?.preferences.reads : undefined })
  })
  if (live) {
    routes.post('/reads', async (req, res) => {
      const change = readChange.safeParse(req.body)
      if (!change.success) return void res.sendStatus(400)
      if ((await device.status()) !== 'connected') return void res.sendStatus(409)
      if (res.destroyed || (signedIn.get(res.locals.id) ?? 0) <= clock())
        return void res.sendStatus(403)
      res.json(live.preferences.setRead(change.data))
    })
  }
  if (inbox) {
    const respond = async (res: express.Response, load: () => Promise<unknown>) => {
      if ((await device.status()) !== 'connected') {
        res.sendStatus(409)
        return
      }
      const result = await load()
      if ((signedIn.get(res.locals.id) ?? 0) <= clock()) {
        res.sendStatus(401)
        return
      }
      res.json(result)
    }
    if (directory) {
      routes.get('/contacts', async (req, res) => {
        const offset = req.query.offset ?? '0'
        if (typeof offset !== 'string' || !/^\d{1,7}$/.test(offset)) {
          res.sendStatus(400)
          return
        }
        await respond(res, async () => {
          const page = await directory.page(Number(offset))
          const allowed = contacts.get(res.locals.id)
          for (const contact of page.contacts) allowed?.add(contact.id)
          return page
        })
      })
      routes.post('/contact', async (req, res) => {
        const choice = contactChoice.safeParse(req.body)
        if (!choice.success) {
          res.sendStatus(400)
          return
        }
        const session = res.locals.id
        const chats = listed.get(session)
        if (!chats || !contacts.get(session)?.has(choice.data.id)) {
          res.sendStatus(403)
          return
        }
        await respond(res, async () => {
          const id = await directory.resolve(choice.data.id, chats)
          // As with overview rows, opening history still gates the first send.
          chats.add(id)
          return { id, preferences: live?.preferences.get(id) }
        })
      })
    }
    routes.get('/personal', async (req, res) => {
      const offset = req.query.offset ?? '0'
      const scope = inboxScope.safeParse(req.query.scope ?? 'Personal')
      if (req.query.archived !== undefined && req.query.archived !== 'true') {
        res.sendStatus(400)
        return
      }
      if (!scope.success || typeof offset !== 'string' || !/^\d{1,7}$/.test(offset)) {
        res.sendStatus(400)
        return
      }
      await respond(res, async () => {
        const page = await inbox.overview(
          Number(offset),
          scope.data,
          (id, raw) => {
            const urls = pictures.get(res.locals.id)
            const url = pictureUrl(raw)
            if (url) urls?.set(id, url)
            else urls?.delete(id)
            return !!url
          },
          live?.preferences,
          req.query.archived === 'true',
        )
        for (const chat of page.chats) {
          listed.get(res.locals.id)?.add(chat.id)
          live?.overview(chat)
        }
        return { ...page, counts: live?.unreadChats() }
      })
    })
    routes.post('/picture', async (req, res) => {
      const parsed = pictureQuery.safeParse(req.body)
      const urls = pictures.get(res.locals.id)
      const url = parsed.success ? urls?.get(parsed.data.chatId) : undefined
      if (!url || !parsed.success) {
        res.sendStatus(404)
        return
      }
      const result = await thumbnail(url).catch(() => undefined)
      if (
        !result ||
        (signedIn.get(res.locals.id) ?? 0) <= clock() ||
        urls?.get(parsed.data.chatId) !== url
      ) {
        res.sendStatus(404)
        return
      }
      res.type(result.type).send(result.bytes)
    })
    // Search has no opening, read, media or message-action side effects.
    routes.post('/search', async (req, res) => {
      const parsed = searchQuery.safeParse(req.body)
      if (!parsed.success) return void res.sendStatus(400)
      const { term, pages } = parsed.data
      if (pages.some(({ chatId }) => !listed.get(res.locals.id)?.has(chatId)))
        return void res.sendStatus(403)
      await respond(res, () =>
        Promise.all(
          pages.map(async (query) => {
            const page = await inbox
              .history(query, groupId.safeParse(query.chatId).success)
              .catch(() => null)
            return page && searchMessages(page, term)
          }),
        ),
      )
    })
    // Keep chat identifiers out of browser URLs and access logs.
    routes.post('/history', async (req, res) => {
      const parsed = personalQuery.safeParse(req.body)
      if (!parsed.success) {
        res.sendStatus(400)
        return
      }
      const group = groupId.safeParse(parsed.data.chatId).success
      if (group && !listed.get(res.locals.id)?.has(parsed.data.chatId)) {
        res.sendStatus(403)
        return
      }
      await respond(res, async () => {
        const { chatId } = parsed.data
        const grants = photos.get(res.locals.id)
        // Capture before fetching so arrivals during the request stay new.
        const arrivals = parsed.data.before ? undefined : live?.arrivals(chatId)
        const page = await inbox.history(
          parsed.data,
          group,
          listed.get(res.locals.id)?.has(chatId)
            ? (id, load) => {
                if (!grants || !listed.get(res.locals.id)?.has(chatId)) return
                const key = chatId + '/' + id
                grants.delete(key)
                if (load) grants.set(key, load)
                if (grants.size > 512) grants.delete(grants.keys().next().value!)
              }
            : undefined,
        )
        if (!parsed.data.before && listed.get(res.locals.id)?.has(parsed.data.chatId))
          opened.get(res.locals.id)?.add(parsed.data.chatId)
        live?.correlate(page.messages)
        for (const message of page.messages) registerTarget(res.locals.id, chatId, message)
        return { ...page, arrivals }
      })
    })
    routes.post(['/photo', '/file'], async (req, res) => {
      const parsed = photoQuery.safeParse(req.body)
      if (!parsed.success) {
        res.sendStatus(400)
        return
      }
      const { chatId, messageId } = parsed.data
      const session = res.locals.id
      const key = chatId + '/' + messageId
      const load = photos.get(session)?.get(key)
      const allowed = () =>
        !res.destroyed &&
        (signedIn.get(session) ?? 0) > clock() &&
        opened.get(session)?.has(chatId) === true &&
        photos.get(session)?.has(key) === true &&
        !live?.deleted(messageId)
      if (!load || !allowed()) {
        res.sendStatus(403)
        return
      }
      if ((await device.status()) !== 'connected' || !allowed()) {
        res.sendStatus(409)
        return
      }
      const result = await load(allowed).catch(() => undefined)
      if (!result || !allowed() || !!result.name !== (req.path === '/file')) {
        res.sendStatus(404)
        return
      }
      if (result.name) res.set('Content-Disposition', 'attachment')
      res.type(result.type).send(result.bytes)
    })
    if (live) {
      routes.post('/organize', async (req, res) => {
        const parsed = organizeRequest.safeParse(req.body)
        if (!parsed.success) {
          res.sendStatus(400)
          return
        }
        const session = res.locals.id
        const allowed = () =>
          !res.destroyed &&
          (signedIn.get(session) ?? 0) > clock() &&
          listed.get(session)?.has(parsed.data.chatId)
        if (!allowed()) {
          res.sendStatus(403)
          return
        }
        if ((await device.status()) !== 'connected' || !allowed()) {
          res.sendStatus(409)
          return
        }
        const preferences = live.preferences.change(parsed.data)
        if (!preferences) {
          res.sendStatus(422)
          return
        }
        res.json({ preferences, counts: live.unreadChats() })
      })
      routes.post('/group', async (req, res) => {
        const parsed = groupQuery.safeParse(req.body)
        if (!parsed.success) {
          res.sendStatus(400)
          return
        }
        const { chatId } = parsed.data
        if (!listed.get(res.locals.id)?.has(chatId) || !opened.get(res.locals.id)?.has(chatId)) {
          res.sendStatus(403)
          return
        }
        await respond(res, () => live.group(chatId))
      })
      // Refresh posting rights at dispatch. The picker is never authority to tag a member.
      const eligible = async (chatId: string, mentions?: string[]) => {
        if (!groupId.safeParse(chatId).success) return !mentions
        const info = await live.group(chatId).catch(() => undefined)
        return (
          !!info?.canPost &&
          (!mentions ||
            mentions.every((id) => info.members.some((member) => member.id === id && !member.me)))
        )
      }
      routes.post('/action', async (req, res) => {
        const parsed = messageAction.safeParse(req.body)
        if (!parsed.success) {
          res.sendStatus(400)
          return
        }
        const input = parsed.data
        const { chatId, messageId } = input
        const session = res.locals.id
        const destination = input.action === 'forward' ? input.destination : chatId
        const allowed = () =>
          !res.destroyed &&
          (signedIn.get(session) ?? 0) > clock() &&
          opened.get(session)?.has(chatId) === true &&
          messageTargets.get(session)?.get(chatId + '/' + messageId)?.actions[input.action] ===
            true &&
          listed.get(session)?.has(destination) === true
        if (
          !allowed() ||
          live.deleted(messageId) ||
          (input.action === 'forward' && chatId === destination)
        ) {
          res.sendStatus(403)
          return
        }
        if ((await device.status()) !== 'connected' || !allowed()) {
          res.sendStatus(409)
          return
        }
        if (input.action === 'forward') {
          // Check the destination without granting any new history, media or read permissions.
          await inbox.history({ chatId: destination }, groupId.safeParse(destination).success)
        }
        if (
          !allowed() ||
          !(await eligible(destination)) ||
          !allowed() ||
          !(await live.act(input, allowed))
        ) {
          res.sendStatus(409)
          return
        }
        if (!allowed()) {
          res.sendStatus(401)
          return
        }
        res.json({ ok: true })
        for (const active of streams.values())
          for (const stream of active) {
            if (!stream.destroyed && !stream.writableEnded && !stream.write('refresh\n'))
              stream.end()
          }
      })
      routes.post('/reaction', async (req, res) => {
        const parsed = reactionQuery.safeParse(req.body)
        if (!parsed.success || !allowedReactions.has(parsed.data.reaction)) {
          res.sendStatus(400)
          return
        }
        const { chatId, messageId } = parsed.data
        const session = res.locals.id
        const allowed = () =>
          !res.destroyed &&
          (signedIn.get(session) ?? 0) > clock() &&
          opened.get(session)?.has(chatId) === true &&
          messageTargets.get(session)?.get(chatId + '/' + messageId)?.react === true &&
          !live.deleted(messageId)
        if (!allowed()) {
          res.sendStatus(403)
          return
        }
        if ((await device.status()) !== 'connected' || !allowed()) {
          res.sendStatus(409)
          return
        }
        if (groupId.safeParse(chatId).success) {
          const info = await live.group(chatId).catch(() => undefined)
          if (!info?.members.some((member) => member.me) || !allowed()) {
            res.sendStatus(409)
            return
          }
        }
        if (!(await live.react(parsed.data, allowed))) {
          res.sendStatus(409)
          return
        }
        res.json({ ok: true })
      })
      routes.post('/viewed', async (req, res) => {
        const parsed = viewedSchema.safeParse(req.body)
        if (!parsed.success) {
          res.sendStatus(400)
          return
        }
        const input = parsed.data
        const allowed = () =>
          !res.destroyed &&
          (signedIn.get(res.locals.id) ?? 0) > clock() &&
          opened.get(res.locals.id)?.has(input.chatId) === true
        if (!allowed()) {
          res.sendStatus(403)
          return
        }
        if ((await device.status()) !== 'connected') {
          res.sendStatus(409)
          return
        }
        // Recheck the newest page before marking anything. Never extend a captured set.
        const fresh = await inbox.history(
          { chatId: input.chatId },
          groupId.safeParse(input.chatId).success,
        )
        if (!allowed()) {
          res.sendStatus(403)
          return
        }
        const result = await live.viewed(input, fresh.messages)
        if (!result) {
          res.sendStatus(409)
          return
        }
        res.json(result)
      })
      let uploading = false
      routes.post(
        '/attachment',
        (_req, res, next) => {
          // Bound memory before parsing. Only the authenticated upload route accepts multipart.
          if (uploading) {
            res.sendStatus(429)
            return
          }
          uploading = true
          const release = () => {
            uploading = false
          }
          res.once('close', release)
          next()
        },
        express.raw({ type: 'multipart/form-data', limit: fileLimit + 16384, inflate: false }),
        async (req, res) => {
          const type = req.get('content-type')
          if (!type || !Buffer.isBuffer(req.body)) {
            res.sendStatus(400)
            return
          }
          const form = await new Response(new Uint8Array(req.body), {
            headers: { 'Content-Type': type },
          })
            .formData()
            .catch(() => null)
          const meta = form?.get('meta')
          const file = form?.get('file')
          if (
            !form ||
            [...form.keys()].length !== 2 ||
            typeof meta !== 'string' ||
            meta.length > 8192 ||
            !(file instanceof Blob)
          ) {
            res.sendStatus(400)
            return
          }
          const input = await prepareUpload(JSON.parse(meta), file)
          if (!input) {
            res.sendStatus(422)
            return
          }
          const allowed = canSend(res, input)
          if (!allowed()) {
            res.sendStatus(403)
            return
          }
          if ((await device.status()) !== 'connected' || !allowed()) {
            res.sendStatus(409)
            return
          }
          if (!(await eligible(input.chatId)) || !allowed()) {
            res.sendStatus(409)
            return
          }
          const result = await live.send(input, allowed)
          if (!allowed() || !result) {
            res.sendStatus(502)
            return
          }
          registerTarget(res.locals.id, input.chatId, result)
          res.json(result)
        },
      )
      function canSend(
        res: express.Response,
        { chatId, replyTo }: { chatId: string; replyTo?: string },
      ) {
        return () =>
          !res.destroyed &&
          (signedIn.get(res.locals.id) ?? 0) > clock() &&
          listed.get(res.locals.id)?.has(chatId) === true &&
          opened.get(res.locals.id)?.has(chatId) === true &&
          (replyTo === undefined ||
            (!live?.deleted(replyTo) &&
              messageTargets.get(res.locals.id)?.get(chatId + '/' + replyTo)?.quote === true))
      }
      routes.post('/text', async (req, res) => {
        const parsed = replySchema.safeParse(req.body)
        if (!parsed.success) {
          res.sendStatus(400)
          return
        }
        const allowed = canSend(res, parsed.data)
        if (!allowed()) {
          res.sendStatus(403)
          return
        }
        if ((await device.status()) !== 'connected') {
          res.sendStatus(409)
          return
        }
        if (
          !allowed() ||
          !(await eligible(parsed.data.chatId, parsed.data.mentions)) ||
          !allowed()
        ) {
          res.sendStatus(409)
          return
        }
        const result = await live.send(parsed.data, allowed)
        if (!allowed() || !result) {
          res.sendStatus(502)
          return
        }
        registerTarget(res.locals.id, parsed.data.chatId, result)
        res.json(result)
      })
      routes.get('/changes', (req, res) => {
        const id = res.locals.id
        const active = streams.get(id) ?? new Set<express.Response>()
        if (active.size >= 4) {
          res.sendStatus(429)
          return
        }
        active.add(res)
        streams.set(id, active)
        res.type('text/plain').flushHeaders()
        function signal(value: string) {
          if (res.writableEnded || res.destroyed) return
          if ((signedIn.get(id) ?? 0) <= clock() || !res.write(value + '\n')) res.end()
        }
        const heartbeat = setInterval(() => signal('ping'), 15000)
        const stop = live.subscribe(signal, () => res.end(), req.query.groups === 'true')
        res.once('close', () => {
          clearInterval(heartbeat)
          active.delete(res)
          stop()
        })
      })
    }
  }
  routes.post('/start', async (req, res) => {
    if (req.body?.spareAccount !== true) {
      res.sendStatus(400)
      return
    }
    await device.start()
    res.json({ ok: true })
  })
  // Limit requests across all owner sessions without keeping phone numbers.
  let codeAttempts: number[] = []
  routes.post('/phone-code', async (req, res) => {
    const input = phoneLinkSchema.safeParse(req.body)
    if (!input.success) {
      res.sendStatus(400)
      return
    }
    if (!device.phoneCode) {
      res.sendStatus(501)
      return
    }
    const now = clock()
    codeAttempts = codeAttempts.filter((time) => now - time < 15 * 60_000)
    if (codeAttempts.length >= 3 || codeAttempts.some((time) => now - time < 60_000)) {
      res.sendStatus(429)
      return
    }
    codeAttempts.push(now)
    const code = await device.phoneCode(input.data.phoneNumber)
    if (code === null) {
      codeAttempts = codeAttempts.filter((time) => time !== now)
      res.sendStatus(409)
      return
    }
    if ((signedIn.get(res.locals.id) ?? 0) <= clock()) {
      res.sendStatus(401)
      return
    }
    res.json(phoneCodeSchema.parse({ code }))
  })
  routes.get('/qr', async (_req, res) => {
    const qr = await device.qr()
    if (!signedIn.has(res.locals.id) || signedIn.get(res.locals.id)! <= clock()) {
      res.sendStatus(401)
      return
    }
    if (!qr) {
      res.sendStatus(409)
      return
    }
    res.type('image/png').send(Buffer.from(qr))
  })
  routes.post('/unlink', async (req, res) => {
    if (req.body?.confirm !== 'unlink') {
      res.sendStatus(400)
      return
    }
    if (verifying) return void res.sendStatus(409)
    // Serialize with login and end access even if the gateway loses its response.
    verifying = true
    try {
      trusted?.clear()
      for (const id of signedIn.keys()) revoke(id)
      res.clearCookie(cookie, flags)
      await device.unlink()
      live?.reset()
      res.json({ ok: true })
    } finally {
      verifying = false
    }
  })
  app.use('/api/link', routes)
  app.use('/api', (_req, res) => {
    res.sendStatus(404)
  })
  const errors: express.ErrorRequestHandler = (error: unknown, _req, res, next) => {
    if (res.headersSent) {
      next(error)
      return
    }
    res.sendStatus(
      error instanceof SyntaxError
        ? 400
        : error instanceof Error && 'type' in error && error.type === 'entity.too.large'
          ? 413
          : 502,
    )
  }
  app.use(errors)
  return app
}
