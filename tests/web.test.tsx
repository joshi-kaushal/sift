// @vitest-environment jsdom
import { it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { mockAdapter } from '@sift/whatsapp-adapter'
import { App } from '../apps/web/src/App'
import { api } from '../apps/web/src/api'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
it('opens Personal even with a busy group, filters by name and shows no guessed count', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.spyOn(api, 'chats').mockResolvedValue(await mockAdapter().chats())
  render(<App />)
  await screen.findByText('Maya Chen')
  expect(screen.queryByText('Coffee Club')).toBeNull()
  expect(screen.getByText('Maya Chen').closest('button')?.querySelector('.count')).toBeNull()
  fireEvent.click(screen.getByText('Groups'))
  expect(screen.getByText('300')).toBeTruthy()
  fireEvent.change(screen.getByPlaceholderText('Search chats'), { target: { value: 'studio' } })
  expect(screen.getByText('Print Studio')).toBeTruthy()
  expect(screen.queryByText('Coffee Club')).toBeNull()
})
it('recovers from a failed list request', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.spyOn(api, 'chats').mockRejectedValueOnce(new Error()).mockResolvedValue([])
  render(<App />)
  fireEvent.click(await screen.findByText('Retry'))
  expect(await screen.findByText('No matching chats')).toBeTruthy()
})
