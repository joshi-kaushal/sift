import type { Page } from '@sift/shared'

export class Rejected extends Error {}
export type HistoryLoader = (id: string, before?: string) => Promise<Page>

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
