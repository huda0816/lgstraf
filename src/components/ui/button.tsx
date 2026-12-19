import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva('inline-flex min-h-11 items-center justify-center gap-2.25 rounded-lg border-0 px-4.25 type-label font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus-ring', { variants: { variant: { default: 'bg-link text-white enabled:hover:bg-button-hover', outline: 'border border-input-border bg-white text-button-outline-ink enabled:hover:bg-button-outline-hover', ghost: 'bg-transparent pl-0 text-button-ghost-ink enabled:hover:text-link' }, size: { default: '', icon: 'w-10.5 px-0' } }, defaultVariants: { variant: 'default', size: 'default' } })
function Button({ className, variant, size, asChild = false, ...props }: React.ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : 'button'
  return <Comp className={cn(buttonVariants({ variant, size, className }))} {...props} />
}
export { Button, buttonVariants }