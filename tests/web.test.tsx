// @vitest-environment jsdom
import { it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import type { Chat } from '@sift/shared'
import { ChatFilters, filterChats } from '../apps/web/src/ChatList'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const sample: Chat[] = [
  { id: '1@lid', name: 'Maya Chen', kind: 'personal', avatar: null, last: null },
  {
    id: '2@lid',
    name: 'Print Studio',
    kind: 'personal',
    avatar: null,
    newInSift: 2,
    last: null,
  },
  { id: '10@g.us', name: 'Coffee Club', kind: 'group', avatar: null, newInSift: 5, last: null },
]

it('filters chats by scope and name and counts unmuted inbox arrivals per scope', () => {
  const choose = vi.fn()
  render(<ChatFilters active="Personal" choose={choose} chats={sample} />)
  expect(
    screen.getByRole('button', { name: 'Personal' }).querySelector('.tab-count')?.textContent,
  ).toBe('1')
  expect(
    screen.getByRole('button', { name: 'Groups' }).querySelector('.tab-count')?.textContent,
  ).toBe('1')
  fireEvent.click(screen.getByRole('button', { name: 'Groups' }))
  expect(choose).toHaveBeenCalledWith('Groups')
  expect(filterChats(sample, 'Personal', '').map((c) => c.name)).toEqual([
    'Maya Chen',
    'Print Studio',
  ])
  expect(filterChats(sample, 'Personal', 'studio').map((c) => c.name)).toEqual(['Print Studio'])
  expect(filterChats(sample, 'Groups', '').map((c) => c.name)).toEqual(['Coffee Club'])
})

it('excludes muted and archived chats from fallback tab counts', () => {
  const quiet: Chat[] = [
    {
      ...sample[1],
      preferences: { pinned: false, muted: true, archived: false },
    },
    {
      ...sample[2],
      preferences: { pinned: false, muted: false, archived: true },
    },
  ]
  render(<ChatFilters active="Personal" choose={vi.fn()} chats={[sample[0], ...quiet]} />)
  expect(screen.getByRole('button', { name: 'Personal' }).querySelector('.tab-count')).toBeNull()
  expect(screen.getByRole('button', { name: 'Groups' }).querySelector('.tab-count')).toBeNull()
})
