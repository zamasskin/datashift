import { useState } from 'react'
import { CornerDownLeft, Database } from 'lucide-react'
import type { JsonPath } from '#interfaces/json_data'
import { formatJsonPath } from '#interfaces/json_data'
import type { DatasetEditorData } from '../registry'
import { Button } from '~/components/ui/button'
import { useI18n } from '~/hooks/useI18nLocal'

function DataNode({
  name,
  value,
  path,
  base,
  onInsert,
}: {
  name: string
  value: unknown
  path: JsonPath
  base: string
  onInsert: (code: string) => void
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [limit, setLimit] = useState(50)
  const container = value !== null && typeof value === 'object'
  const array = Array.isArray(value)
  const keys = container ? Object.keys(value) : []
  const expression = base + formatJsonPath(path).slice(4)
  const hint = array ? `Array(${value.length})` : container ? 'Object' : JSON.stringify(value)
  return (
    <div className="min-w-0">
      <div className="group flex min-h-8 items-center gap-1 rounded px-1 hover:bg-accent">
        <button
          type="button"
          className="min-w-0 flex-1 truncate text-left font-mono text-xs"
          onClick={() => setOpen(!open)}
          aria-expanded={container ? open : undefined}
          title={expression}
        >
          {container ? (open ? '▾ ' : '▸ ') : '  '}
          {name} <span className="text-muted-foreground">{hint}</span>
        </button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-6 shrink-0"
          aria-label={`${t('functions.insert')} ${expression}`}
          title={expression}
          onClick={() => onInsert(expression)}
        >
          <CornerDownLeft className="size-3" />
        </Button>
      </div>
      {container && open && (
        <div className="ml-2 border-l pl-2">
          {keys.slice(0, limit).map((key) => (
            <DataNode
              key={key}
              name={array ? `[${key}]` : key}
              value={(value as any)[key]}
              path={[...path, array ? Number(key) : key]}
              base={base}
              onInsert={onInsert}
            />
          ))}
          {keys.length > limit && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setLimit(limit + 50)}>
              {t('functions.showMore')}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

export function FunctionDataBrowser(
  props: DatasetEditorData & { onInsert: (code: string) => void }
) {
  const { t } = useI18n()
  return (
    <aside
      className="min-w-0 overflow-auto border-t bg-muted/20 lg:border-t-0 lg:border-l"
      aria-label={t('functions.previousData')}
    >
      <div className="space-y-3 border-b p-4">
        <h4 className="flex items-center gap-2 text-sm font-medium">
          <Database className="size-4" />
          {t('functions.previousData')}
        </h4>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-auto min-h-8 w-full whitespace-normal py-2 leading-snug"
          disabled={props.refreshingBlocks || !props.availableBlocks?.length}
          onClick={props.onRefreshBlocks}
        >
          {t(props.refreshingBlocks ? 'functions.loading' : 'functions.refreshBlocks')}
        </Button>
        <p className="text-xs text-muted-foreground">{t('functions.insertHint')}</p>
      </div>
      <div className="space-y-2 p-3">
        {!props.availableBlocks?.length && (
          <p className="text-xs text-muted-foreground">{t('functions.noPreviousBlocks')}</p>
        )}
        {props.availableBlocks?.map((block) => (
          <details key={block.id} className="rounded border bg-background">
            <summary className="cursor-pointer break-words px-3 py-2 text-xs font-medium">
              {block.label || block.id} · {block.id} {props.blockResults?.[block.id] ? '✓' : ''}
            </summary>
            <div className="border-t p-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="max-w-full truncate font-mono text-xs"
                onClick={() => props.onInsert(`getBlock(${JSON.stringify(block.id)})`)}
              >
                {t('functions.insertBlock')}
              </Button>
              {props.blockResults?.[block.id] ? (
                <DataNode
                  name="data"
                  value={props.blockResults[block.id].data}
                  path={[]}
                  base={`getBlock(${JSON.stringify(block.id)}).data`}
                  onInsert={props.onInsert}
                />
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={props.refreshingBlocks}
                  onClick={() => props.onLoadBlock?.(block.id)}
                >
                  {t('functions.loadData')}
                </Button>
              )}
            </div>
          </details>
        ))}
      </div>
    </aside>
  )
}
