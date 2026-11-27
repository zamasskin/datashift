import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react'
import {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetTitle,
  SheetDescription,
  SheetContent,
  SheetHeader,
  SheetFooter,
} from '~/components/ui/sheet'
import { cn } from '~/lib/utils'
import { useSidebar } from '~/components/ui/sidebar'
import { Button } from '~/components/ui/button'
import { useI18n } from '~/hooks/useI18nLocal'

const InlineContext = createContext(false)
const CancelContext = createContext<(() => void) | null>(null)
/** Reuse tool forms in the flow inspector without a modal or an overlay. */
export function InlineEditor({
  children,
  onCancel,
}: {
  children: ReactNode
  onCancel?: () => void
}) {
  return (
    <InlineContext.Provider value={true}>
      <CancelContext.Provider value={onCancel || null}>{children}</CancelContext.Provider>
    </InlineContext.Provider>
  )
}
export function EditorDrawer(props: ComponentProps<typeof Sheet>) {
  return useContext(InlineContext) ? <>{props.children}</> : <Sheet {...props} />
}
export function EditorDrawerTrigger(props: ComponentProps<typeof SheetTrigger>) {
  return useContext(InlineContext) ? null : <SheetTrigger {...props} />
}
export function EditorDrawerClose(props: ComponentProps<typeof SheetClose>) {
  const inline = useContext(InlineContext)
  const cancel = useContext(CancelContext)
  const { t } = useI18n()
  if (inline)
    return cancel ? (
      <Button type="button" variant="outline" onClick={cancel}>
        {t('migrations.flow.cancel')}
      </Button>
    ) : null
  return <SheetClose {...props} />
}
export function EditorDrawerTitle(props: ComponentProps<typeof SheetTitle>) {
  return useContext(InlineContext) ? (
    <h3 className="font-semibold">{props.children}</h3>
  ) : (
    <SheetTitle {...props} />
  )
}
export function EditorDrawerDescription(props: ComponentProps<typeof SheetDescription>) {
  return useContext(InlineContext) ? (
    <p className="text-sm text-muted-foreground">{props.children}</p>
  ) : (
    <SheetDescription {...props} />
  )
}
export function EditorDrawerContent({
  className,
  style,
  ...props
}: ComponentProps<typeof SheetContent>) {
  const inline = useContext(InlineContext)
  const { isMobile } = useSidebar()
  const [sidebarOffset, setSidebarOffset] = useState(0)

  useEffect(() => {
    if (inline) return
    // Sheets are portalled outside the sidebar provider and cannot inherit its width.
    const selector = '[data-slot="sidebar"][data-side="left"] [data-slot="sidebar-gap"]'
    const updateOffset = () =>
      setSidebarOffset(document.querySelector(selector)?.getBoundingClientRect().right ?? 0)
    const observer = new ResizeObserver(updateOffset)
    const gap = document.querySelector(selector)
    const layout = document.querySelector('[data-slot="sidebar-wrapper"]')
    if (gap) observer.observe(gap)
    if (layout) observer.observe(layout)
    window.addEventListener('resize', updateOffset)
    updateOffset()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', updateOffset)
    }
  }, [inline, isMobile])
  if (inline)
    return (
      <div
        className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
        data-slot="inline-editor"
      >
        {props.children}
      </div>
    )
  return (
    <SheetContent
      className={cn('w-full max-w-none sm:max-w-none gap-0 overflow-hidden', className)}
      style={{ ...style, width: `calc(100% - ${sidebarOffset}px)` }}
      {...props}
    />
  )
}
export function EditorDrawerHeader({ className, ...props }: ComponentProps<typeof SheetHeader>) {
  if (useContext(InlineContext)) return null
  return <SheetHeader className={cn('shrink-0 border-b p-6 pr-12', className)} {...props} />
}
export function EditorDrawerBody({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn('min-h-0 min-w-0 flex-1 overflow-auto space-y-4 p-6', className)}
      {...props}
    />
  )
}
export function EditorDrawerFooter({ className, ...props }: ComponentProps<typeof SheetFooter>) {
  return (
    <SheetFooter
      className={cn('shrink-0 flex-col-reverse sm:flex-row sm:justify-end border-t p-4', className)}
      {...props}
    />
  )
}
