import { useEffect, useMemo, useRef, useState } from 'react'
import { DataSourceSelect } from '~/components/datasource/data-source-select'
import { Button } from '~/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '~/components/ui/dialog'
import { SqlEditor, type SqlEditorHandle } from '../sql-editor'
import { Spinner } from '~/components/ui/spinner'
import { usePage } from '@inertiajs/react'
import DataSource from '#models/data_source'
import { SqlConfig } from '#interfaces/sql_config'
import { useI18n } from '~/hooks/useI18nLocal'
import { ChevronRight, Database, RefreshCw } from 'lucide-react'

export type SqlEditorProps = {
  isLoading?: boolean
  config?: SqlConfig
  suggestions?: Record<string, string[]>
  children?: React.ReactNode
  saveBtnName?: string
  onSave?: (config: SqlConfig) => void
  onOpenChange?: (open: boolean) => void
  open?: boolean
  onRefreshPrevious?: () => void
}

export function SqlDataset(props: SqlEditorProps) {
  const { t } = useI18n()
  const { csrfToken, dataSources } = usePage().props as any
  const [sourceId, setSourceId] = useState(0)
  const [query, setQuery] = useState(props?.config?.params?.query || '')
  const [isLoading, setIsLoading] = useState(false)
  const [tables, setTables] = useState<string[]>([])
  const [open, setOpen] = useState(false)
  const editorRef = useRef<SqlEditorHandle>(null)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})

  const previousBlocks = useMemo(
    () => Object.entries(props.suggestions || {}).filter(([, fields]) => Array.isArray(fields)),
    [props.suggestions]
  )

  const isShowLoading = useMemo(() => props.isLoading || isLoading, [props.isLoading, isLoading])

  const onSelectSourceId = async (value: number) => {
    setSourceId(value)
    // TODO: Подгрузить таблицы из источника данных
    if (!value) {
      setTables([])
      return
    }
    try {
      setIsLoading(true)
      const res = await fetch('/sql/tables', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(csrfToken ? { 'X-CSRF-TOKEN': csrfToken } : {}),
        },
        body: JSON.stringify({ dataSourceId: value /*, schema: 'public' для Postgres */ }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err?.error || `HTTP ${res.status}`)
      }
      const data = await res.json()
      setTables(Array.isArray(data?.tables) ? data.tables : [])
    } catch (e) {
      console.error('Не удалось загрузить таблицы', e)
      setTables([])
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    onSelectSourceId(sourceId)
  }, [sourceId])

  useEffect(() => {
    setQuery(props?.config?.params?.query || '')
  }, [props?.config?.params?.query])

  useEffect(() => {
    setSourceId(getDefaultSourceId(dataSources, props?.config?.params?.sourceId))
  }, [props?.config?.params?.sourceId])

  const handleSave = async () => {
    if (props.onSave) {
      if (props?.config) {
        props.onSave({ ...props?.config, params: { query, sourceId } })
      } else {
        setQuery('')
        props.onSave({ type: 'sql', id: Date.now().toString(36), params: { query, sourceId } })
      }
    }
    if (props?.onOpenChange) props.onOpenChange(false)
    setOpen(false)
  }

  return (
    <Dialog open={props.open || open} onOpenChange={props.onOpenChange || setOpen}>
      <DialogTrigger asChild>{props.children}</DialogTrigger>
      <DialogContent className="w-[95vw] max-w-5xl max-h-[85vh] overflow-y-auto p-4">
        <DialogHeader>
          <DialogTitle>{String(t('datasets.sql.name', 'Sql запрос'))}</DialogTitle>
          <DialogDescription></DialogDescription>
        </DialogHeader>

        <DataSourceSelect value={sourceId} onChange={setSourceId} />

        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="relative min-w-0">
            <SqlEditor
              ref={editorRef}
              value={query}
              onChange={setQuery}
              tables={tables}
              suggestions={props.suggestions}
            />

            {isShowLoading && (
              <div className="absolute bottom-4 right-2">
                <Spinner className="text-muted-foreground" />
              </div>
            )}
          </div>

          <aside className="rounded-md border bg-muted/20 p-3 md:max-h-[300px] md:overflow-y-auto">
            <div className="flex items-center gap-2 font-medium">
              <Database className="size-4" />
              {t('datasets.sql.previousBlocks', 'Данные предыдущих блоков')}
            </div>
            {props.onRefreshPrevious && (
              <Button
                type="button"
                variant="outline"
                className="mt-3 w-full"
                disabled={isShowLoading}
                onClick={props.onRefreshPrevious}
              >
                <RefreshCw className="size-4" />
                {t('datasets.sql.refreshPrevious', 'Обновить данные предыдущих блоков')}
              </Button>
            )}
            <p className="my-3 text-sm text-muted-foreground">
              {t(
                'datasets.sql.insertHint',
                'Раскройте блок и нажмите стрелку у поля, чтобы вставить обращение в запрос.'
              )}
            </p>
            <div className="space-y-2">
              {previousBlocks.map(([alias, fields]) => (
                <div key={alias} className="rounded-md border bg-background">
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium"
                    onClick={() => setExpanded((old) => ({ ...old, [alias]: !old[alias] }))}
                  >
                    <ChevronRight
                      className={`size-4 transition-transform ${expanded[alias] ? 'rotate-90' : ''}`}
                    />
                    <span className="truncate">{alias}</span>
                  </button>
                  {expanded[alias] && (
                    <div className="border-t p-1">
                      {fields.length ? (
                        fields.map((field) => (
                          <button
                            key={field}
                            type="button"
                            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted"
                            title={`{${alias}.${field}}`}
                            onClick={() => editorRef.current?.insertText(`{${alias}.${field}}`)}
                          >
                            <span aria-hidden="true">→</span>
                            <span className="truncate">{field}</span>
                          </button>
                        ))
                      ) : (
                        <p className="px-2 py-1 text-sm text-muted-foreground">
                          {t('datasets.sql.noFields', 'Нет полей')}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ))}
              {!previousBlocks.length && (
                <p className="text-sm text-muted-foreground">
                  {t('datasets.sql.noPreviousBlocks', 'Нет данных предыдущих блоков')}
                </p>
              )}
            </div>
          </aside>
        </div>

        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{String(t('datasets.sql.closeBtnName', 'Закрыть'))}</Button>
          </DialogClose>
          <Button type="submit" onClick={handleSave}>
            {props.saveBtnName || String(t('datasets.sql.saveBtnName', 'Добавить'))}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function getDefaultSourceId(dataSources: DataSource[], selectSourceId?: number) {
  const sourcesId: number[] = dataSources.map((source: DataSource) => source.id)
  if (selectSourceId && sourcesId.includes(selectSourceId)) {
    return selectSourceId
  }

  return sourcesId[0] || 0
}
