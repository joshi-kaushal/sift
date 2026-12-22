import { chatsSchema, chatSchema, pageSchema, messageSchema, type Send } from '@sift/shared'
export class Rejected extends Error {}
async function request<T>(path: string, schema: { parse: (value: unknown) => T }, body?: unknown) {
  const res = await fetch('/api/' + path, {
    signal: AbortSignal.timeout(12000),
    ...(body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {}),
  })
  if (!res.ok) {
    if (res.status >= 400 && res.status < 500) throw new Rejected()
    throw new Error()
  }
  return schema.parse(await res.json())
}
export const api = {
  chats: () => request('chats', chatsSchema),
  history: (id: string, before?: string) =>
    request(
      'chats/' +
        encodeURIComponent(id) +
        '/messages?limit=6' +
        (before ? '&before=' + encodeURIComponent(before) : ''),
      pageSchema,
    ),
  send: (input: Send) => request('messages/text', messageSchema, input),
  read: (id: string, ids: string[]) =>
    request('chats/' + encodeURIComponent(id) + '/read', chatSchema, { ids }),
}
const shortDate = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short' })
const shortTime = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' })
export function dayLabel(at: number) {
  const day = new Date(at)
  const now = new Date()
  if (day.toDateString() === now.toDateString()) return 'Today'
  now.setDate(now.getDate() - 1)
  if (day.toDateString() === now.toDateString()) return 'Yesterday'
  return shortDate.format(day)
}
export const time = (at: number) => shortTime.format(at).toLowerCase()
