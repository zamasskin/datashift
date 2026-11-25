import { useState } from 'react'
import { asTable, formatJsonPath, isRows, valueAtPath, type JsonPath } from '#interfaces/json_data'
import type { FetchConfigResult } from '#interfaces/fetchсonfigs'
import { Button } from '~/components/ui/button'
import { useI18n } from '~/hooks/useI18nLocal'

function JsonNode({
  name,
  value,
  path,
  selected,
  onSelect,
}: {
  name: string
  value: unknown
  path: JsonPath
  selected?: JsonPath
  onSelect: (path: JsonPath) => void
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(path.length === 0)
  const [limit, setLimit] = useState(50)
  const container = value !== null && typeof value === 'object'
  const array = Array.isArray(value)
  const keys = container ? Object.keys(value) : []
  const active = JSON.stringify(path) === JSON.stringify(selected)
  return (
    <div className="min-w-0">
      <div className={`flex min-h-8 items-center gap-2 rounded px-1 ${active ? 'bg-accent' : ''}`}>
        {container ? (
          <button
            type="button"
            className="min-w-0 truncate text-left font-mono text-xs"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            title={formatJsonPath(path)}
          >
            {open ? '▾' : '▸'} {name} {array ? `[${value.length}]` : `{${keys.length}}`}
          </button>
        ) : (
          <span className="truncate font-mono text-xs" title={JSON.stringify(value)}>
            {name}: {JSON.stringify(value)}
          </span>
        )}
        {isRows(value) && (
          <Button
            type="button"
            size="sm"
            variant={active ? 'secondary' : 'ghost'}
            aria-label={`${t('functions.chooseArray')} ${formatJsonPath(path)}`}
            onClick={() => onSelect(path)}
          >
            {active ? t('functions.selected') : t('functions.chooseArray')}
          </Button>
        )}
      </div>
      {container && open && (
        <div className="ml-3 border-l pl-2">
          {keys.slice(0, limit).map((key) => {
            const part = array ? Number(key) : key
            return (
              <JsonNode
                key={key}
                name={array ? `[${key}]` : key}
                value={(value as any)[key]}
                path={[...path, part]}
                selected={selected}
                onSelect={onSelect}
              />
            )
          })}
          {keys.length > limit && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setLimit(limit + 50)}>
              {t('functions.showMore')}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

export function JsonArrayPicker({
  result,
  path,
  onChange,
  onLoad,
  loading,
}: {
  result?: FetchConfigResult
  path?: JsonPath
  onChange: (path: JsonPath) => void
  onLoad?: () => void
  loading?: boolean
}) {
  const { t } = useI18n()
  const [expanded, setExpanded] = useState(false)
  if (!result)
    return (
      <Button type="button" variant="outline" size="sm" disabled={loading} onClick={onLoad}>
        {t(loading ? 'functions.loading' : 'functions.loadData')}
      </Button>
    )
  const rootIsRows = isRows(result.data)
  const chosen = path ?? (rootIsRows ? [] : undefined)
  const valid = chosen !== undefined && isRows(valueAtPath(result.data, chosen))
  let columns: string[] = []
  if (valid) columns = asTable(result, chosen).meta.columns
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-center gap-2 text-xs">
        <code className="break-all">
          {chosen ? formatJsonPath(chosen) : t('functions.chooseArrayHint')}
        </code>
        <Button type="button" size="sm" variant="ghost" onClick={() => setExpanded(!expanded)}>
          {t(expanded ? 'functions.hideTree' : 'functions.changePath')}
        </Button>
      </div>
      {chosen && !valid && (
        <p role="alert" className="text-xs text-destructive">
          {t('functions.invalidArrayPath')}
        </p>
      )}
      {valid && (
        <p className="break-words text-xs text-muted-foreground">
          {t('functions.columns')}: {columns.join(', ') || '—'}
        </p>
      )}
      {(expanded || chosen === undefined || !valid) && (
        <div
          className="max-h-72 overflow-auto rounded border p-2"
          aria-label={t('functions.jsonTree')}
        >
          <JsonNode
            name="data"
            value={result.data}
            path={[]}
            selected={chosen}
            onSelect={(next) => {
              onChange(next)
              setExpanded(false)
            }}
          />
          <p className="mt-2 text-xs text-muted-foreground">{t('functions.arrayHint')}</p>
        </div>
      )}
    </div>
  )
}
