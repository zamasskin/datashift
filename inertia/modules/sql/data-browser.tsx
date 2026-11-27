import { useState } from 'react'
import { CornerDownLeft, Database } from 'lucide-react'
import type { FetchConfigResult } from '#interfaces/fetchсonfigs'
import type { DatasetEditorData } from '../registry'
import { Button } from '~/components/ui/button'
import { useI18n } from '~/hooks/useI18nLocal'

function SqlDataNode({
  name,
  value,
  path,
  onInsert,
}: {
  name: string
  value: unknown
  path: string
  onInsert: (reference: string) => void
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [limit, setLimit] = useState(50)
  const container = value !== null && typeof value === 'object'
  const keys = container ? Object.keys(value) : []
  const hint = Array.isArray(value)
    ? `Array(${value.length})`
    : container
      ? 'Object'
      : JSON.stringify(value)

  return (
    <div className="min-w-0">
      <div className="group flex min-h-8 items-center gap-1 rounded px-1 hover:bg-accent">
        <button
          type="button"
          className="min-w-0 flex-1 truncate text-left font-mono text-xs"
          onClick={() => setOpen(!open)}
          aria-expanded={container ? open : undefined}
          title={`{${path}}`}
        >
          {container ? (open ? '▾ ' : '▸ ') : '  '}
          {name} <span className="text-muted-foreground">{hint}</span>
        </button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-6 shrink-0"
          aria-label={`${t('datasets.sql.insert', 'Вставить')} {${path}}`}
          title={`{${path}}`}
          onClick={() => onInsert(`{${path}}`)}
        >
          <CornerDownLeft className="size-3" />
        </Button>
      </div>
      {container && open && (
        <div className="ml-2 border-l pl-2">
          {keys.slice(0, limit).map((key) => (
            <SqlDataNode
              key={key}
              name={Array.isArray(value) ? `[${key}]` : key}
              value={(value as Record<string, unknown>)[key]}
              path={`${path}.${key}`}
              onInsert={onInsert}
            />
          ))}
          {keys.length > limit && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setLimit(limit + 50)}>
              {t('datasets.sql.showMore', 'Показать ещё')}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

function sqlSource(result: FetchConfigResult): unknown {
  if (result.dataType === 'json') return { data: result.data }
  if (result.dataType === 'array_columns') {
    const columns: Record<string, unknown[]> = {}
    for (const row of result.data) {
      for (const key of Object.keys(row)) columns[key] ||= []
    }
    for (const row of result.data) {
      for (const key of Object.keys(columns)) columns[key].push(row[key])
    }
    return columns
  }
  return result.data
}

export function SqlDataBrowser(
  props: DatasetEditorData & { onInsert: (reference: string) => void }
) {
  const { t } = useI18n()
  return (
    <aside
      className="min-w-0 overflow-auto border-t bg-muted/20 lg:border-t-0 lg:border-l"
      aria-label={t('datasets.sql.previousData', 'Данные предыдущих блоков')}
    >
      <div className="space-y-3 border-b p-4">
        <h4 className="flex items-center gap-2 text-sm font-medium">
          <Database className="size-4" />
          {t('datasets.sql.previousData', 'Данные предыдущих блоков')}
        </h4>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-auto min-h-8 w-full whitespace-normal py-2 leading-snug"
          disabled={props.refreshingBlocks || !props.availableBlocks?.length}
          onClick={props.onRefreshBlocks}
        >
          {t(
            props.refreshingBlocks ? 'datasets.sql.loading' : 'datasets.sql.refreshBlocks',
            props.refreshingBlocks ? 'Загрузка…' : 'Обновить данные предыдущих блоков'
          )}
        </Button>
        <p className="text-xs text-muted-foreground">
          {t(
            'datasets.sql.insertHint',
            'Раскройте блок и его данные. Нажмите стрелку у поля, чтобы вставить обращение в запрос.'
          )}
        </p>
      </div>
      <div className="space-y-2 p-3">
        {!props.availableBlocks?.length && (
          <p className="text-xs text-muted-foreground">
            {t(
              'datasets.sql.noPreviousBlocks',
              'Это первый блок. Результаты появятся после добавления предыдущих шагов.'
            )}
          </p>
        )}
        {props.availableBlocks?.map((block) => {
          const result = props.blockResults?.[block.id]
          return (
            <details key={block.id} className="rounded border bg-background">
              <summary className="cursor-pointer break-words px-3 py-2 text-xs font-medium">
                {block.label || block.id} · {block.id} {result ? '✓' : ''}
              </summary>
              <div className="border-t p-2">
                {result ? (
                  <SqlDataNode
                    name="data"
                    value={sqlSource(result)}
                    path={block.id}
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
                    {t('datasets.sql.loadData', 'Получить данные блока')}
                  </Button>
                )}
              </div>
            </details>
          )
        })}
      </div>
    </aside>
  )
}
