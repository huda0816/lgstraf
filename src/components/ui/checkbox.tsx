import * as CheckboxPrimitive from '@radix-ui/react-checkbox'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ComponentProps } from 'react'

export function Checkbox({ className, ...props }: ComponentProps<typeof CheckboxPrimitive.Root>) {
  return <CheckboxPrimitive.Root className={cn('grid size-4 shrink-0 place-items-center rounded border border-checkbox-border bg-white p-0 text-white data-[state=checked]:border-switch-on data-[state=checked]:bg-switch-on focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus-ring', className)} {...props}><CheckboxPrimitive.Indicator><Check size={14} strokeWidth={3} /></CheckboxPrimitive.Indicator></CheckboxPrimitive.Root>
}