import type { ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import type { FetchConfigResult } from '#interfaces/fetchсonfigs'
import { Button } from '~/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog'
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
  const columns = result?.dataType === 'array_columns' ? result.meta.columns.length : 0
  const rows = result?.dataType === 'array_columns' ? result.data.length : 0
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] min-w-0 flex-col sm:max-w-4xl">
        <DialogHeader className="shrink-0 pr-6 text-left">
          <DialogTitle className="break-words">
            {f('preview')}: {label}
          </DialogTitle>
          <DialogDescription>{f('previewHint')}</DialogDescription>
        </DialogHeader>
        <div className="flex shrink-0 items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground">
            {result?.dataType === 'array_columns' && (
              <>
                {f('sampleRows')}: {rows} · {f('columns')}: {columns}
              </>
            )}
          </span>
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
        <div className="min-h-0 min-w-0 overflow-auto">
          <FetchConfigResultCard
            result={result}
            error={error}
            isLoading={loading}
            scrollClassName="max-h-none"
          />
          {!result && !error && !loading && (
            <p className="text-sm text-muted-foreground">{f('emptyPreview')}</p>
          )}
        </div>
        <div className="shrink-0">{children}</div>
      </DialogContent>
    </Dialog>
  )
}
