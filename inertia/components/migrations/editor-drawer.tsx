import type { ComponentProps } from 'react'
import { SheetContent, SheetHeader, SheetFooter } from '~/components/ui/sheet'
import { cn } from '~/lib/utils'

export {
  Sheet as EditorDrawer,
  SheetTrigger as EditorDrawerTrigger,
  SheetClose as EditorDrawerClose,
  SheetTitle as EditorDrawerTitle,
  SheetDescription as EditorDrawerDescription,
} from '~/components/ui/sheet'

export function EditorDrawerContent({ className, ...props }: ComponentProps<typeof SheetContent>) {
  return (
    <SheetContent
      className={cn('w-full sm:max-w-3xl gap-0 overflow-hidden', className)}
      {...props}
    />
  )
}

export function EditorDrawerHeader({ className, ...props }: ComponentProps<typeof SheetHeader>) {
  return <SheetHeader className={cn('shrink-0 border-b p-6 pr-12', className)} {...props} />
}

export function EditorDrawerBody({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('min-h-0 flex-1 overflow-auto space-y-4 p-6', className)} {...props} />
}

export function EditorDrawerFooter({ className, ...props }: ComponentProps<typeof SheetFooter>) {
  return (
    <SheetFooter
      className={cn('shrink-0 flex-col-reverse sm:flex-row sm:justify-end border-t p-4', className)}
      {...props}
    />
  )
}
