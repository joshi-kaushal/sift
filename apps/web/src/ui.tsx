import { useLayoutEffect, useState, type ComponentProps, type ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { ArrowLeft, X } from 'lucide-react'
import { cva } from 'class-variance-authority'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

// Local shadcn/ui button variants, with the dialog built on Radix's focus management.
const variants = cva(
  'inline-flex shrink-0 items-center justify-center rounded-full transition-colors disabled:cursor-default disabled:opacity-45',
  {
    variants: {
      variant: {
        ghost: 'size-10 text-[var(--muted)] hover:bg-[var(--shade)] hover:text-[var(--ink)]',
        default: 'size-11 bg-[var(--action)] text-white enabled:hover:brightness-95',
      },
    },
  },
)
export function Button({
  className,
  variant = 'ghost',
  ...props
}: ComponentProps<'button'> & { variant?: 'ghost' | 'default' }) {
  return (
    <button type="button" className={twMerge(clsx(variants({ variant }), className))} {...props} />
  )
}

export function Modal({
  title,
  children,
  onClose,
  onBack,
  anchor,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  onBack?: () => void
  anchor?: HTMLElement
}) {
  const [box, panel] = useState<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    if (!anchor || !box) return
    function position() {
      if (!box || !anchor) return
      const rect = anchor.getBoundingClientRect()
      const gap = 8
      const left = Math.max(
        gap,
        Math.min(rect.right - box.offsetWidth, innerWidth - box.offsetWidth - gap),
      )
      const top =
        rect.bottom + gap + box.offsetHeight <= innerHeight
          ? rect.bottom + gap
          : rect.top - box.offsetHeight - gap
      box.style.left = left + 'px'
      box.style.top = Math.max(gap, Math.min(top, innerHeight - box.offsetHeight - gap)) + 'px'
    }
    position()
    const resize = new ResizeObserver(position)
    resize.observe(box)
    resize.observe(anchor)
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    return () => {
      resize.disconnect()
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
    }
  }, [anchor, box])
  return (
    <Dialog.Root key={anchor ? 'popover' : 'modal'} open modal={!anchor} onOpenChange={onClose}>
      <Dialog.Portal>
        {!anchor && <Dialog.Overlay className="fixed inset-0 z-10 bg-black/40" />}
        <Dialog.Content
          ref={panel}
          aria-describedby={undefined}
          className={anchor ? 'action-popover' : 'modal'}
          onOpenAutoFocus={(event) => {
            if (!anchor) return
            event.preventDefault()
            if (event.target instanceof HTMLElement)
              event.target
                .querySelector<HTMLElement>('button:not([data-dismiss]):enabled')
                ?.focus({ preventScroll: true })
          }}
          onEscapeKeyDown={() => anchor?.focus({ preventScroll: true })}
          onKeyDown={(event) => {
            if (!anchor || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key))
              return
            const actions = Array.from(
              event.currentTarget.querySelectorAll<HTMLElement>(
                'button:not([data-dismiss]):enabled',
              ),
            )
            if (!actions.length) return
            event.preventDefault()
            const step = event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 1
            actions[
              (actions.indexOf(event.target as HTMLElement) + step + actions.length) %
                actions.length
            ].focus()
          }}
        >
          <div className={anchor ? 'popover-heading' : 'flex items-center justify-between mb-4'}>
            {onBack && (
              <Button aria-label="Back to settings" className="-ml-2 mr-1" onClick={onBack}>
                <ArrowLeft size={20} />
              </Button>
            )}
            <Dialog.Title className="font-semibold text-lg mr-auto">{title}</Dialog.Title>
            <Button data-dismiss="" aria-label="Close" onClick={onClose}>
              <X />
            </Button>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
