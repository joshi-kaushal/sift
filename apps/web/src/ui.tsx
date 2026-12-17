import { type ComponentProps, type ReactNode } from 'react'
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
}: {
  title: string
  children: ReactNode
  onClose: () => void
  onBack?: () => void
}) {
  return (
    <Dialog.Root open onOpenChange={onClose}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-10 bg-black/40" />
        <Dialog.Content aria-describedby={undefined} className="modal">
          <div className="flex items-center justify-between mb-4">
            {onBack && (
              <Button aria-label="Back to settings" className="-ml-2 mr-1" onClick={onBack}>
                <ArrowLeft size={20} />
              </Button>
            )}
            <Dialog.Title className="font-semibold text-lg mr-auto">{title}</Dialog.Title>
            <Button aria-label="Close" onClick={onClose}>
              <X />
            </Button>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
