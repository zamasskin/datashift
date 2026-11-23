import { useEffect, useMemo, useState } from 'react'
import { DataSourceSelect } from '~/components/datasource/data-source-select'
import { Button } from '~/components/ui/button'
import {
  EditorDrawer,
  EditorDrawerClose,
  EditorDrawerContent,
  EditorDrawerBody,
  EditorDrawerDescription,
  EditorDrawerFooter,
  EditorDrawerHeader,
  EditorDrawerTitle,
  EditorDrawerTrigger,
} from '~/components/migrations/editor-drawer'
import { SqlEditor } from '~/components/migrations/sql-editor'
import { Spinner } from '~/components/ui/spinner'
import { usePage } from '@inertiajs/react'
import DataSource from '#models/data_source'
import { SqlConfig } from '#interfaces/sql_config'
import { useI18n } from '~/hooks/useI18nLocal'

export type SqlEditorProps = {
  isLoading?: boolean
  config?: SqlConfig
  suggestions?: Record<string, string[]>
  children?: React.ReactNode
  saveBtnName?: string
  onSave?: (config: SqlConfig) => void
  onOpenChange?: (open: boolean) => void
  onCloseAutoFocus?: (event: Event) => void
  open?: boolean
}

export function SqlDataset(props: SqlEditorProps) {
  const { t } = useI18n()
  const { csrfToken, dataSources } = usePage().props as any
  const [sourceId, setSourceId] = useState(0)
  const [query, setQuery] = useState(props?.config?.params?.query || '')
  const [isLoading, setIsLoading] = useState(false)
  const [tables, setTables] = useState<string[]>([])
  const [open, setOpen] = useState(false)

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
    <EditorDrawer open={props.open ?? open} onOpenChange={props.onOpenChange || setOpen}>
      {props.children && <EditorDrawerTrigger asChild>{props.children}</EditorDrawerTrigger>}
      <EditorDrawerContent onCloseAutoFocus={props.onCloseAutoFocus}>
        <EditorDrawerHeader>
          <EditorDrawerTitle>{String(t('datasets.sql.name', 'Sql запрос'))}</EditorDrawerTitle>
          <EditorDrawerDescription>
            {t(
              'migrations.editor.description',
              'Настройте инструмент и примените изменения. Затем сохраните миграцию.'
            )}
          </EditorDrawerDescription>
        </EditorDrawerHeader>
        <EditorDrawerBody>
          <DataSourceSelect value={sourceId} onChange={setSourceId} />

          <div className="relative">
            <SqlEditor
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
        </EditorDrawerBody>

        <EditorDrawerFooter>
          <EditorDrawerClose asChild>
            <Button variant="outline">{String(t('datasets.sql.closeBtnName', 'Закрыть'))}</Button>
          </EditorDrawerClose>
          <Button type="submit" onClick={handleSave}>
            {props.saveBtnName || String(t('datasets.sql.saveBtnName', 'Добавить'))}
          </Button>
        </EditorDrawerFooter>
      </EditorDrawerContent>
    </EditorDrawer>
  )
}

function getDefaultSourceId(dataSources: DataSource[], selectSourceId?: number) {
  const sourcesId: number[] = dataSources.map((source: DataSource) => source.id)
  if (selectSourceId && sourcesId.includes(selectSourceId)) {
    return selectSourceId
  }

  return sourcesId[0] || 0
}
