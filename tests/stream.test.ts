import { it, expect, vi } from 'vitest'
import { createLive } from '@sift/whatsapp-adapter'
import { EventEmitter } from 'node:events'

const sockets = vi.hoisted(
  () => [] as { url: string; options: { followRedirects: boolean }; events: EventEmitter }[],
)
vi.mock('ws', async () => {
  const { EventEmitter } = await import('node:events')
  return {
    default: class Socket extends EventEmitter {
      constructor(url: string, options: { followRedirects: boolean }) {
        super()
        sockets.push({ url, options, events: this })
      }
      ping() {}
      terminate() {
        this.emit('close')
      }
    },
  }
})

it('requires a gateway pong after upgrade and discards rejected sockets without reporting readiness', () => {
  const notify = vi.fn()
  const closed = vi.fn()
  const live = createLive('synthetic+key')
  const first = live.subscribe(notify, closed)
  const socket = sockets[0]
  expect(new URL(socket.url).searchParams.get('x-api-key')).toBe('synthetic+key')
  expect(socket.options.followRedirects).toBe(false)
  socket.events.emit('open')
  socket.events.emit('close', 1008)
  expect(closed).toHaveBeenCalledOnce()
  expect(notify).not.toHaveBeenCalled()
  first()
  const stop = live.subscribe(notify, closed)
  const next = sockets[1].events
  next.emit('open')
  next.emit('pong')
  next.emit('pong')
  expect(notify).toHaveBeenCalledExactlyOnceWith('ready')
  next.emit(
    'message',
    Buffer.from(
      JSON.stringify({
        event: 'message.any',
        session: 'default',
        payload: { from: '123@lid', body: 'fixture' },
      }),
    ),
    false,
  )
  expect(notify.mock.calls).toEqual([['ready'], ['refresh']])
  stop()
})
