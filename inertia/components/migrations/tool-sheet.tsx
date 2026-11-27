import { useEffect, useState, type ComponentProps } from 'react'
import {
  SheetContent as BaseSheetContent,
  SheetHeader as BaseSheetHeader,
  SheetFooter as BaseSheetFooter,
} from '~/components/ui/sheet'
import { cn } from '~/lib/utils'

export {
  Sheet,
  SheetClose,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '~/components/ui/sheet'

export function SheetContent({
  className,
  style,
  ...props
}: ComponentProps<typeof BaseSheetContent>) {
  const [sidebarOffset, setSidebarOffset] = useState(0)

  useEffect(() => {
    // The sheet is portalled outside the layout, so measure the sidebar's actual
    // space rather than relying on CSS variables inherited from its provider.
    const sidebarGap = document.querySelector(
      '[data-slot="sidebar"][data-side="left"] [data-slot="sidebar-gap"]'
    )
    if (!sidebarGap) return

    const updateOffset = () => setSidebarOffset(sidebarGap.getBoundingClientRect().right)
    const observer = new ResizeObserver(updateOffset)
    observer.observe(sidebarGap)
    window.addEventListener('resize', updateOffset)
    updateOffset()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', updateOffset)
    }
  }, [])

  return (
    <BaseSheetContent
      side="right"
      className={cn('w-full max-w-none sm:max-w-none gap-0 overflow-hidden', className)}
      style={{ ...style, width: `calc(100% - ${sidebarOffset}px)` }}
      {...props}
    />
  )
}

export function SheetHeader({ className, ...props }: ComponentProps<typeof BaseSheetHeader>) {
  return <BaseSheetHeader className={cn('shrink-0 border-b p-4 pr-12', className)} {...props} />
}

export function SheetBody({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div className={cn('min-h-0 flex-1 space-y-4 overflow-y-auto p-4', className)} {...props} />
  )
}

export function SheetFooter({ className, ...props }: ComponentProps<typeof BaseSheetFooter>) {
  return (
    <BaseSheetFooter
      className={cn('shrink-0 border-t flex-col sm:flex-row sm:justify-end', className)}
      {...props}
    />
  )
}
