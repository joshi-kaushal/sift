import { it, expect, vi } from 'vitest'
import { createLive } from '@sift/whatsapp-adapter'
import type { Message } from '@sift/shared'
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

it('refreshes both reactions on a sent bubble from GOWS events and removes them independently', () => {
  const live = createLive('fixture')
  const notify = vi.fn()
  const stop = live.subscribe(notify, vi.fn())
  const socket = sockets.at(-1)!
  expect(new URL(socket.url).searchParams.getAll('events')).toContain('message.reaction')
  const target: Message = {
    id: 'true_123@lid_X',
    chatId: '123@lid',
    type: 'text',
    text: 'Sample',
    at: 1000,
    from: 'me',
  }
  function change(own: boolean, text: string, timestamp: number) {
    socket.events.emit(
      'message',
      Buffer.from(
        JSON.stringify({
          event: 'message.reaction',
          session: 'default',
          payload: {
            fromMe: own,
            from: '123@lid',
            to: null,
            id: String(own) + '_123@lid_R' + timestamp,
            timestamp,
            reaction: { text, messageId: own ? target.id : 'false_456@lid_X' },
          },
        }),
      ),
      false,
    )
    live.correlate([target])
  }
  try {
    change(false, '🎉', 1)
    change(true, '❤️', 2)
    expect(target).toMatchObject({ reaction: '🎉', myReaction: '❤️', canReact: true })
    change(false, '', 3)
    expect(target.reaction).toBeUndefined()
    expect(target.myReaction).toBe('❤️')
    change(true, '', 4)
    expect(target.myReaction).toBeUndefined()
    expect(notify.mock.calls).toEqual(Array(4).fill(['refresh']))
  } finally {
    stop()
  }
})
