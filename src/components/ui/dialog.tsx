import * as DialogPrimitive from '@radix-ui/react-dialog'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export const Dialog = DialogPrimitive.Root
export const DialogPortal = DialogPrimitive.Portal
export function DialogOverlay({ className, ...props }: ComponentProps<typeof DialogPrimitive.Overlay>) {
  return <DialogPrimitive.Overlay className={cn('fixed inset-0 z-10 bg-overlay', className)} {...props} />
}
export function DialogContent({ className, ...props }: ComponentProps<typeof DialogPrimitive.Content>) {
  return <DialogPrimitive.Content className={cn('fixed left-1/2 top-1/2 z-11 max-h-[90vh] w-[min(90vw,410px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-white p-7.5 shadow-dialog', className)} {...props} />
}
export function DialogTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn("mb-2 mt-4.5 font-display-compact type-dialog font-normal", className)} {...props} />
}
export function DialogDescription({ className, ...props }: ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn('type-body-sm leading-copy text-dialog-copy', className)} {...props} />
}