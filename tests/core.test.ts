import { describe, it, expect } from 'vitest'
import { randomUUID } from 'node:crypto'
import { mergeMessages, messageSchema, sendSchema, type Message } from '@sift/shared'

const now = () => Date.UTC(2026, 11, 15, 12)
const chatId = '123@lid'
const message: Message = { id: 'z', at: now(), type: 'text', chatId, text: 'Hello', from: 'me' }

describe('contracts', () => {
  it('keeps opaque ids and validates payloads', () => {
    expect(messageSchema.parse(message)).toEqual(message)
    expect(messageSchema.safeParse({ ...message, chatId: 123 }).success).toBe(false)
    expect(sendSchema.safeParse({ chatId, operationId: randomUUID(), text: '  ' }).success).toBe(
      false,
    )
  })
  it('merges overlap and preserves repeated texts and stable timestamp ties', () => {
    const previous = { ...message, at: now() - 1, id: 'previous' }
    const next = { ...message, id: 'a' }
    expect(mergeMessages([message, previous], [next, message])).toEqual([previous, next, message])
  })
})
