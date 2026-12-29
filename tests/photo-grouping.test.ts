import { expect, it } from 'vitest'
import { conversationRows, photoGroup } from '../apps/web/src/ConversationRows'
import type { Message } from '@sift/shared'
const photo = (i: number): Extract<Message, { type: 'attachment' }> => ({
  chatId: 'test',
  id: String(i),
  type: 'attachment',
  text: 'Photo',
  from: 'them',
  at: 1000 * i,
  canViewPhoto: true,
})
it('separates days, authors, unread boundaries and unavailable media', () => {
  const four = [1, 2, 3, 4].map(photo)
  expect(conversationRows(four, false)).toEqual([{ start: 0, end: 4 }])
  expect(conversationRows(four, false, '3')).toEqual([
    { start: 0, end: 2 },
    { start: 2, end: 4 },
  ])
  expect(conversationRows(four, true)).toHaveLength(4)
  const group = four.map((m, i) => ({ ...m, memberId: i < 3 ? '12@lid' : '14@lid' }))
  expect(conversationRows(group, true)).toEqual([
    { start: 0, end: 3 },
    { start: 3, end: 4 },
  ])
  const last = photo(2)
  for (const other of [
    { ...last, from: 'me' as const },
    photo(62),
    photo(87000),
    { ...last, viewOnce: true as const },
    { ...last, deleted: true as const },
    { ...last, sticker: true as const },
  ])
    expect(conversationRows([photo(1), other], false)).toHaveLength(2)
  expect(photoGroup(four, false, '3', '2').map((m) => m.id)).toEqual(['1', '2'])
  expect(photoGroup(four, false, '3', '3').map((m) => m.id)).toEqual(['3', '4'])
  expect(
    photoGroup(
      [photo(1), { ...photo(2), file: { name: 'a.jpg', mime: 'image/jpeg', size: 10 } }, photo(3)],
      false,
      undefined,
      '1',
    ).map((m) => m.id),
  ).toEqual(['1', '3'])
  expect(photoGroup(four, false, undefined, 'missing')).toEqual([])
})
