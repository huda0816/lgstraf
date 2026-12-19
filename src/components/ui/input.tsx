import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn('block h-11 w-full rounded-control border border-input-border bg-white px-3 type-body-sm text-input-ink placeholder:text-placeholder focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus-ring', className)} {...props} />
}