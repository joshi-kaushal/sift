import { Check, CheckCheck, Clock3, CircleAlert, Play } from 'lucide-react'
import type { Delivery } from '@sift/shared'

const marks = {
  pending: [Clock3, 'Pending'],
  sent: [Check, 'Sent'],
  delivered: [CheckCheck, 'Delivered'],
  read: [CheckCheck, 'Read'],
  played: [Play, 'Played'],
  failed: [CircleAlert, 'Failed'],
} as const
export function DeliveryMark({ value }: { value?: Delivery }) {
  if (!value) return null
  const [Icon, label] = marks[value]
  return (
    <span className={'receipt ' + value} role="img" aria-label={label} title={label}>
      <Icon size={16} strokeWidth={2.3} aria-hidden="true" />
    </span>
  )
}
