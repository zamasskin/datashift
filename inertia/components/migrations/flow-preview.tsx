import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, GripHorizontal, RefreshCw } from 'lucide-react'
import type { FetchConfigResult } from '#interfaces/fetchсonfigs'
import { Button } from '~/components/ui/button'
import { FetchConfigResultCard } from './fetch_config_result_card'
import { useI18n } from '~/hooks/useI18nLocal'

export function FlowPreview({
  label,
  result,
  error,
  loading,
  canRefresh,
  onRefresh,
  open,
  onOpenChange,
  children,
}: {
  label?: string
  result?: FetchConfigResult
  error?: string
  loading: boolean
  canRefresh: boolean
  onRefresh: () => void
  open: boolean
  onOpenChange: (open: boolean) => void
  children?: ReactNode
}) {
  const { t } = useI18n()
  const f = (key: string) => t(`migrations.flow.${key}`)
  const panelId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const [limit, setLimit] = useState(640)
  const drag = useRef<{ y: number; height: number } | null>(null)
  const [height, setHeight] = useState(240)
  const maxHeight = () =>
    Math.max(
      140,
      Math.min(
        640,
        (panelRef.current?.parentElement?.clientHeight || 600) -
          236 -
          (headerRef.current?.clientHeight || 64) -
          16
      )
    )
  useEffect(() => {
    if (!open || !panelRef.current?.parentElement) return
    const measure = () => {
      const max = maxHeight()
      setLimit(max)
      setHeight((old) => Math.min(old, max))
    }
    const observer = new ResizeObserver(measure)
    observer.observe(panelRef.current.parentElement)
    if (headerRef.current) observer.observe(headerRef.current)
    measure()
    return () => observer.disconnect()
  }, [open])
  const resize = (value: number) => setHeight(Math.max(140, Math.min(maxHeight(), value)))
  const columns = result?.dataType === 'array_columns' ? result.meta.columns.length : 0
  const rows = result?.dataType === 'array_columns' ? result.data.length : 0
  return (
    <div ref={panelRef} className="min-w-0 shrink-0 overflow-hidden rounded-xl border bg-card">
      {open && (
        <div
          role="separator"
          aria-label={f('resizePreview')}
          aria-orientation="horizontal"
          aria-controls={panelId}
          aria-valuemin={140}
          aria-valuemax={limit}
          aria-valuenow={height}
          tabIndex={0}
          className="flex h-4 touch-none cursor-row-resize items-center justify-center border-b text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            drag.current = { y: event.clientY, height }
            event.preventDefault()
          }}
          onPointerMove={(event) => {
            if (drag.current) resize(drag.current.height + drag.current.y - event.clientY)
          }}
          onPointerUp={(event) => {
            drag.current = null
            event.currentTarget.releasePointerCapture(event.pointerId)
          }}
          onPointerCancel={() => {
            drag.current = null
          }}
          onKeyDown={(event) => {
            if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
              event.preventDefault()
              resize(
                event.key === 'Home'
                  ? 140
                  : event.key === 'End'
                    ? maxHeight()
                    : height + (event.key === 'ArrowUp' ? 32 : -32)
              )
            }
          }}
        >
          <GripHorizontal className="size-4" />
        </div>
      )}
      <div ref={headerRef} className="flex items-center gap-2 px-4">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => onOpenChange(!open)}
          className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 py-4 text-left text-sm focus-visible:outline-2 focus-visible:outline-ring"
        >
          {open ? (
            <ChevronDown className="size-4 shrink-0" />
          ) : (
            <ChevronUp className="size-4 shrink-0" />
          )}
          <span className="font-medium">{f('preview')}</span>
          <span className="truncate text-muted-foreground">{label || f('emptyPreview')}</span>
          {result?.dataType === 'array_columns' && (
            <span className="text-xs text-muted-foreground">
              {f('sampleRows')}: {rows} · {f('columns')}: {columns}
            </span>
          )}
          {error && (
            <span className="text-xs text-destructive">
              {t('migrations.fetchConfigCard.error')}
            </span>
          )}
        </button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={f('refresh')}
          disabled={!canRefresh || loading}
          onClick={onRefresh}
        >
          <RefreshCw className={loading ? 'animate-spin' : ''} />
        </Button>
      </div>
      {open && (
        <div id={panelId} className="min-w-0 overflow-auto border-t p-4" style={{ height }}>
          <p className="mb-3 text-xs text-muted-foreground">{f('previewHint')}</p>
          <FetchConfigResultCard
            result={result}
            error={error}
            isLoading={loading}
            scrollClassName="max-h-none"
          />
          {!result && !error && !loading && (
            <p className="text-sm text-muted-foreground">{f('emptyPreview')}</p>
          )}
          {children}
        </div>
      )}
    </div>
  )
}
