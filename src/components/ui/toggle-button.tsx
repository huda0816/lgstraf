import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const toggleVariants = cva('focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus-ring', {
  variants: {
    variant: {
      segmented: 'flex min-h-9.25 flex-1 items-center justify-center gap-2 rounded-md border-0 bg-transparent type-label font-semibold text-toggle-ink aria-pressed:bg-white aria-pressed:text-toggle-active-ink aria-pressed:shadow-segment',
      mode: 'group flex min-w-0 items-center gap-2.5 rounded-panel border border-mode-border bg-white p-3 text-left text-mode-ink aria-pressed:border-mode-active-border aria-pressed:bg-selection-bg',
      compact: 'flex min-h-7.75 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md border-0 bg-transparent px-2.5 type-caption font-semibold text-toggle-ink aria-pressed:bg-compact-active-bg aria-pressed:text-compact-active-ink',
    },
  },
  defaultVariants: { variant: 'segmented' },
})

export function ToggleButton({ className, variant, type = 'button', ...props }: ComponentProps<'button'> & VariantProps<typeof toggleVariants>) {
  return <button type={type} className={cn(toggleVariants({ variant }), className)} {...props} />
}