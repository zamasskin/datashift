import { useEffect, useMemo, useRef, useState } from 'react'
import { PlusIcon, TrashIcon } from 'lucide-react'
import { Button } from '~/components/ui/button'
import { Item, ItemContent } from '~/components/ui/item'
import { Field, FieldLabel } from '~/components/ui/field'
import { Autocomplete } from '~/components/ui/autocomplete'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select'
import { ScrollArea } from '~/components/ui/scroll-area'
import {
  EditorDrawer,
  EditorDrawerClose,
  EditorDrawerContent,
  EditorDrawerBody,
  EditorDrawerDescription,
  EditorDrawerHeader,
  EditorDrawerFooter,
  EditorDrawerTitle,
  EditorDrawerTrigger,
} from '~/components/migrations/editor-drawer'
import { MergeConfig, MergeOn } from '#interfaces/merge_config'
import { FetchConfigMeta } from '#interfaces/fetchсonfigs'
import _ from 'lodash'
import { useI18n } from '~/hooks/useI18nLocal'
import type { DatasetEditorData } from '../registry'
import { JsonArrayPicker } from '~/components/migrations/json-array-picker'
import { asTable, isRows, valueAtPath, type JsonPath } from '#interfaces/json_data'

export type MergeDatasetProps = DatasetEditorData & {
  children?: React.ReactNode
  saveBtnName?: string
  datasetLabels?: Record<string, string>
  config?: MergeConfig
  suggestions?: FetchConfigMeta['suggestions']
  isLoading?: boolean
  onSave?: (config: MergeConfig) => void
  onOpenChange?: (open: boolean) => void
  onCloseAutoFocus?: (event: Event) => void
  open?: boolean
}

export function MergeDataset(props: MergeDatasetProps) {
  const { t } = useI18n()
  const operators = ['=', '!=', '<', '<=', '>', '>='] as const
  const conds = ['and', 'or'] as const

  const datasets = useMemo(
    () => Object.keys(_.omit(props.suggestions, ['params'])),
    [props.suggestions]
  )

  const datasetTitleMap = useMemo(() => {
    const ids = Object.keys(_.omit(props.suggestions, ['params']))
    return Object.fromEntries(
      ids.map((id) => [id, props.datasetLabels?.[id] ? `${props.datasetLabels[id]} · ${id}` : id])
    )
  }, [props.suggestions])

  const [open, setOpen] = useState(false)
  const initialConfig = props.config
  const [datasetLeftId, setDatasetLeftId] = useState(initialConfig?.params?.datasetLeftId || '')
  const [datasetRightId, setDatasetRightId] = useState(initialConfig?.params?.datasetRightId || '')
  const [leftArrayPath, setLeftArrayPath] = useState<JsonPath | undefined>(
    initialConfig?.params.leftArrayPath
  )
  const [rightArrayPath, setRightArrayPath] = useState<JsonPath | undefined>(
    initialConfig?.params.rightArrayPath
  )
  useEffect(() => {
    setLeftArrayPath(initialConfig?.params.leftArrayPath)
    setRightArrayPath(initialConfig?.params.rightArrayPath)
  }, [initialConfig])
  const [rules, setRules] = useState<MergeOn[]>(
    initialConfig?.params?.on?.length ? initialConfig.params.on : []
  )

  useEffect(() => {
    setDatasetLeftId(initialConfig?.params?.datasetLeftId || '')
  }, [initialConfig?.params?.datasetLeftId])

  useEffect(() => {
    setDatasetRightId(initialConfig?.params?.datasetRightId || '')
  }, [initialConfig?.params?.datasetRightId])

  useEffect(() => {
    setRules(initialConfig?.params?.on?.length ? initialConfig.params.on : [])
  }, [initialConfig?.params?.on])

  const bottomRef = useRef<HTMLDivElement | null>(null)
  const previousRuleCount = useRef(rules.length)
  useEffect(() => {
    if (rules.length > previousRuleCount.current)
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    previousRuleCount.current = rules.length
  }, [rules.length])

  const handleSave = () => {
    if (props.onSave) {
      const params = {
        datasetLeftId: datasetLeftId.trim(),
        datasetRightId: datasetRightId.trim(),
        leftArrayPath,
        rightArrayPath,
        on: rules.map((r) => ({
          tableColumn: r.tableColumn.trim(),
          aliasColumn: r.aliasColumn.trim(),
          operator: r.operator,
          cond: r.cond,
        })),
      }

      if (props.config) {
        props.onSave({
          ...props.config,
          params,
        })
      } else {
        setDatasetLeftId('')
        setDatasetRightId('')
        setRules([])
        props.onSave({ type: 'merge', id: Date.now().toString(36), params })
      }
    }

    if (props?.onOpenChange) props.onOpenChange(false)
    setOpen(false)
  }

  const suggestionsCombined = useMemo(() => {
    const columns = (id: string, path?: JsonPath) => {
      const result = props.blockResults?.[id]
      if (!result) return path === undefined ? props.suggestions?.[id] || [] : []
      try {
        return asTable(result, path).meta.columns
      } catch {
        return []
      }
    }
    const left = columns(datasetLeftId, leftArrayPath).map((c) => `${datasetLeftId}.${c}`)
    const right = columns(datasetRightId, rightArrayPath).map((c) => `${datasetRightId}.${c}`)
    const merged = [...left, ...right].filter((s) => s && !s.startsWith('.'))
    return Array.from(new Set(merged))
  }, [
    props.suggestions,
    props.blockResults,
    datasetLeftId,
    datasetRightId,
    leftArrayPath,
    rightArrayPath,
  ])
  const inputValid = (id: string, path?: JsonPath) => {
    if (!id) return false
    const result = props.blockResults?.[id]
    if (result) return isRows(valueAtPath(result.data, path || []))
    return (
      path !== undefined ||
      props.availableBlocks?.find((block) => block.id === id)?.type !== 'function'
    )
  }
  const columnMissing = (id: string, path: JsonPath | undefined, ref: string) => {
    const result = props.blockResults?.[id]
    if (!result || !inputValid(id, path) || !ref.trim()) return false
    const columns = asTable(result, path).meta.columns
    return !columns.some((column) => ref.trim() === column || ref.trim() === `${id}.${column}`)
  }
  const missingColumns = rules.some(
    (rule) =>
      columnMissing(datasetLeftId, leftArrayPath, rule.tableColumn) ||
      columnMissing(datasetRightId, rightArrayPath, rule.aliasColumn)
  )

  return (
    <EditorDrawer open={props.open ?? open} onOpenChange={props.onOpenChange || setOpen}>
      {props.children && <EditorDrawerTrigger asChild>{props.children}</EditorDrawerTrigger>}
      <EditorDrawerContent onCloseAutoFocus={props.onCloseAutoFocus}>
        <EditorDrawerHeader>
          <EditorDrawerTitle>{String(t('datasets.merge.name', 'Объединение'))}</EditorDrawerTitle>
          <EditorDrawerDescription>
            {String(
              t(
                'datasets.merge.description',
                'Укажите датасеты, которые нужно объединить по заданным правилам соответствия полей.'
              )
            )}
          </EditorDrawerDescription>
        </EditorDrawerHeader>
        <EditorDrawerBody>
          <div className="space-y-4">
            {/* Выбор датасетов */}
            <Item variant="outline">
              <ItemContent>
                <div className="grid md:grid-cols-2 gap-2">
                  <Field>
                    <FieldLabel>
                      {String(t('datasets.merge.card.leftDatasetLabel', 'Левый датасет'))}
                    </FieldLabel>
                    <Select
                      value={datasetLeftId}
                      onValueChange={(id) => {
                        setDatasetLeftId(id)
                        setLeftArrayPath(undefined)
                        setRules((old) => old.map((rule) => ({ ...rule, tableColumn: '' })))
                      }}
                    >
                      <SelectTrigger
                        className="min-w-40 h-8"
                        title={String(t('datasets.merge.card.leftDatasetLabel', 'Левый датасет'))}
                      >
                        <SelectValue
                          placeholder={String(
                            t('datasets.merge.selectPlaceholder', 'Выберите датасет')
                          )}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {datasets.length > 0 ? (
                          datasets.map((s) => (
                            <SelectItem key={s} value={s}>
                              {datasetTitleMap[s] || s}
                            </SelectItem>
                          ))
                        ) : (
                          <SelectItem value="__no_datasets__" disabled>
                            {String(t('datasets.merge.noOptions', 'Нет вариантов'))}
                          </SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                    {datasetLeftId && props.onLoadBlock && (
                      <JsonArrayPicker
                        key={datasetLeftId}
                        result={props.blockResults?.[datasetLeftId]}
                        path={leftArrayPath}
                        loading={props.refreshingBlocks}
                        onLoad={() => props.onLoadBlock?.(datasetLeftId)}
                        onChange={(path) => {
                          setLeftArrayPath(path)
                          setRules((old) => old.map((rule) => ({ ...rule, tableColumn: '' })))
                        }}
                      />
                    )}
                  </Field>

                  <Field>
                    <FieldLabel>
                      {String(t('datasets.merge.card.rightDatasetLabel', 'Правый датасет'))}
                    </FieldLabel>
                    <Select
                      value={datasetRightId}
                      onValueChange={(id) => {
                        setDatasetRightId(id)
                        setRightArrayPath(undefined)
                        setRules((old) => old.map((rule) => ({ ...rule, aliasColumn: '' })))
                      }}
                    >
                      <SelectTrigger
                        className="min-w-40 h-8"
                        title={String(t('datasets.merge.card.rightDatasetLabel', 'Правый датасет'))}
                      >
                        <SelectValue
                          placeholder={String(
                            t('datasets.merge.selectPlaceholder', 'Выберите датасет')
                          )}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {datasets.length > 0 ? (
                          datasets.map((s) => (
                            <SelectItem key={s} value={s}>
                              {datasetTitleMap[s] || s}
                            </SelectItem>
                          ))
                        ) : (
                          <SelectItem value="__no_datasets__" disabled>
                            {String(t('datasets.merge.noOptions', 'Нет вариантов'))}
                          </SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                    {datasetRightId && props.onLoadBlock && (
                      <JsonArrayPicker
                        key={datasetRightId}
                        result={props.blockResults?.[datasetRightId]}
                        path={rightArrayPath}
                        loading={props.refreshingBlocks}
                        onLoad={() => props.onLoadBlock?.(datasetRightId)}
                        onChange={(path) => {
                          setRightArrayPath(path)
                          setRules((old) => old.map((rule) => ({ ...rule, aliasColumn: '' })))
                        }}
                      />
                    )}
                  </Field>
                </div>
              </ItemContent>
            </Item>

            {/* Правила соответствия полей */}
            {missingColumns && (
              <p role="alert" className="text-sm text-destructive">
                {t('functions.columnsChanged')}
              </p>
            )}
            <div className="space-y-2">
              <ScrollArea className="max-h-72 max-w-full overflow-scroll">
                <div className="space-y-2">
                  {rules.map((rule, idx) => (
                    <Item key={idx} variant="outline">
                      <ItemContent>
                        <div className="grid md:grid-cols-[1fr_min-content_1fr_min-content] gap-2 items-center">
                          <Autocomplete
                            suggestions={suggestionsCombined}
                            value={rule.tableColumn}
                            onValueChange={(value) => {
                              const next = [...rules]
                              next[idx] = { ...next[idx], tableColumn: value }
                              setRules(next)
                            }}
                            placeholder={String(
                              t(
                                'datasets.merge.leftFieldPlaceholder',
                                'поле слева (например: users.id)'
                              )
                            )}
                          />

                          <Select
                            value={rule.operator}
                            onValueChange={(v) => {
                              const next = [...rules]
                              next[idx] = {
                                ...next[idx],
                                operator: v as (typeof operators)[number],
                              }
                              setRules(next)
                            }}
                          >
                            <SelectTrigger
                              className="min-w-24 h-8"
                              title={String(t('datasets.merge.operatorLabel', 'Оператор'))}
                            >
                              <SelectValue
                                placeholder={String(
                                  t('datasets.merge.operatorPlaceholder', 'оператор')
                                )}
                              />
                            </SelectTrigger>
                            <SelectContent>
                              {operators.map((op) => (
                                <SelectItem key={op} value={op}>
                                  {op}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>

                          <Autocomplete
                            suggestions={suggestionsCombined}
                            value={rule.aliasColumn}
                            onValueChange={(value) => {
                              const next = [...rules]
                              next[idx] = { ...next[idx], aliasColumn: value }
                              setRules(next)
                            }}
                            placeholder={String(
                              t(
                                'datasets.merge.rightFieldPlaceholder',
                                'поле справа (например: orders.user_id)'
                              )
                            )}
                          />

                          <div className="flex items-center gap-2">
                            <Select
                              value={rule.cond || 'and'}
                              onValueChange={(v) => {
                                const next = [...rules]
                                next[idx] = {
                                  ...next[idx],
                                  cond: v as (typeof conds)[number],
                                }
                                setRules(next)
                              }}
                            >
                              <SelectTrigger
                                className="min-w-24 h-8"
                                title={String(t('datasets.merge.condLabel', 'Условие'))}
                              >
                                <SelectValue placeholder="and/or" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="and">AND</SelectItem>
                                <SelectItem value="or">OR</SelectItem>
                              </SelectContent>
                            </Select>

                            <Button
                              variant="ghost"
                              size="icon"
                              title={String(t('datasets.merge.deleteRuleTitle', 'Удалить правило'))}
                              onClick={() => {
                                const next = rules.filter((_, i) => i !== idx)
                                setRules(next)
                              }}
                            >
                              <TrashIcon />
                            </Button>
                          </div>
                        </div>
                      </ItemContent>
                    </Item>
                  ))}

                  <div ref={bottomRef} />
                </div>
              </ScrollArea>

              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setRules([...rules, { tableColumn: '', aliasColumn: '', operator: '=' }])
                }}
              >
                <PlusIcon /> {String(t('datasets.merge.addRuleBtnName', 'Добавить правило'))}
              </Button>
            </div>
          </div>
        </EditorDrawerBody>
        <EditorDrawerFooter>
          <EditorDrawerClose asChild>
            <Button variant="outline">{String(t('datasets.merge.closeBtnName', 'Закрыть'))}</Button>
          </EditorDrawerClose>
          <Button
            onClick={handleSave}
            disabled={
              !inputValid(datasetLeftId, leftArrayPath) ||
              !inputValid(datasetRightId, rightArrayPath)
            }
          >
            {props.saveBtnName || String(t('datasets.merge.saveBtnName', 'Сохранить'))}
          </Button>
        </EditorDrawerFooter>
      </EditorDrawerContent>
    </EditorDrawer>
  )
}
