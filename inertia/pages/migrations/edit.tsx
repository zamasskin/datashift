import type Migration from '#models/migration'
import type { FetchConfig, FetchConfigMeta, FetchConfigResult } from '#interfaces/fetchсonfigs'
import type { SaveMapping } from '#interfaces/save_mapping'
import { flowAncestors, flowDependencies, flowDependents } from '#interfaces/fetch_flow'
import { Head, Link, router, usePage } from '@inertiajs/react'
import {
  ArrowLeft,
  Maximize2,
  ArrowRight,
  GitMerge,
  Plus,
  Save,
  Settings2,
  SlidersHorizontal,
  Upload,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { RootLayout } from '~/components/root-layout'
import { Button } from '~/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { Switch } from '~/components/ui/switch'
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '~/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '~/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu'
import { ParamsEditor } from '~/components/migrations/params-editor'
import { FlowPreview } from '~/components/migrations/flow-preview'
import { MappingEditor } from '~/components/migrations/mapping-editor'
import {
  InlineEditor,
  EditorDrawer,
  EditorDrawerContent,
  EditorDrawerHeader,
  EditorDrawerTitle,
  EditorDrawerDescription,
} from '~/components/migrations/editor-drawer'
import { FlowCanvas, type FlowNodeAction } from '~/components/migrations/flow-canvas'
import { datasetModules } from '~/modules/registry'
import { useI18n } from '~/hooks/useI18nLocal'

type Preview = { key: string; result?: FetchConfigResult; meta?: FetchConfigMeta; error?: string }
const MigrationEdit = ({ migration }: { migration: Migration }) => {
  const { props } = usePage<{
    csrfToken?: string
    dataSources: { id: number; name: string }[]
    dataDestinations: { id: number; name: string }[]
  }>()
  const { t } = useI18n()
  const f = (key: string) => t(`migrations.flow.${key}`)
  const [name, setName] = useState(migration.name)
  const [isActive, setIsActive] = useState(migration.isActive)
  const [fetchConfigs, setFetchConfigs] = useState<FetchConfig[]>(migration.fetchConfigs || [])
  const [saveMappings, setSaveMappings] = useState<SaveMapping[]>(migration.saveMappings || [])
  const [params, setParams] = useState(migration.params || [])
  const [selected, setSelected] = useState(migration.fetchConfigs?.at(-1)?.id || '')
  const [draft, setDraft] = useState<FetchConfig | null>(null)
  const [draftMapping, setDraftMapping] = useState<SaveMapping | null>(null)
  const [label, setLabel] = useState('')
  const [inputDatasetId, setInputDatasetId] = useState('')
  const [revision, setRevision] = useState(0)
  const [paramsOpen, setParamsOpen] = useState(false)
  const [diagramOpen, setDiagramOpen] = useState(false)
  const [editorOpen, setEditorOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(true)
  const [deleteId, setDeleteId] = useState('')
  const [saveLoading, setSaveLoading] = useState(false)
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({})
  const [previews, setPreviews] = useState<Record<string, Preview>>({})
  const [loadingId, setLoadingId] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [pages, setPages] = useState<Record<string, number>>({})
  const selectionBeforeDrawer = useRef(selected)
  const snapshot = JSON.stringify({ name, isActive, fetchConfigs, saveMappings, params })
  const [savedSnapshot, setSavedSnapshot] = useState(snapshot)
  const dirty = snapshot !== savedSnapshot
  const dataKey = JSON.stringify({ fetchConfigs, params, pages })
  const keyFor = (id: string) =>
    JSON.stringify({
      configs: flowAncestors(fetchConfigs, id).map(({ label: _label, ...item }) => item),
      params,
      pages: flowAncestors(fetchConfigs, id).map((item) => pages[item.id] || 1),
    })
  const validPreview = (id: string) => (previews[id]?.key === keyFor(id) ? previews[id] : undefined)
  const output = fetchConfigs.at(-1)
  const config = draft || fetchConfigs.find((item) => item.id === selected)
  const mapping = draftMapping || saveMappings.find((item) => `destination:${item.id}` === selected)
  const selectedIndex = config ? fetchConfigs.findIndex((item) => item.id === config.id) : -1
  const previewId = draft ? '' : mapping ? output?.id || '' : config?.id || ''
  const preview = validPreview(previewId)
  const finalPreview = output ? validPreview(output.id) : undefined
  const availableConfigs = draft
    ? fetchConfigs
    : selectedIndex >= 0
      ? fetchConfigs.slice(0, selectedIndex)
      : fetchConfigs
  const knownSuggestions = Object.assign(
    {},
    ...Object.keys(previews).map((id) => validPreview(id)?.meta?.suggestions || {})
  )
  const suggestions: Record<string, string[]> = { params: params.map((param) => param.key) }
  for (const item of availableConfigs) {
    const cached = validPreview(item.id)
    const fromMeta = knownSuggestions[item.id]
    suggestions[item.id] =
      cached?.result?.dataType === 'array_columns' ? cached.result.meta.columns : fromMeta || []
  }
  const resultColumns =
    finalPreview?.result?.dataType === 'array_columns' ? finalPreview.result.meta.columns : []
  const mappingIndex = mapping ? saveMappings.findIndex((item) => item.id === mapping.id) : -1
  const mappingColumns = [
    ...resultColumns,
    ...saveMappings
      .slice(0, mappingIndex < 0 ? saveMappings.length : mappingIndex)
      .map((item) => `${item.id}.ID`),
  ]
  const issues: Record<string, string[]> = {}
  for (const [index, item] of fetchConfigs.entries()) {
    const messages: string[] = []
    for (const parent of flowDependencies(item)) {
      if (!fetchConfigs.slice(0, index).some((candidate) => candidate.id === parent))
        messages.push(`${f('missingInput')}: ${parent}`)
    }
    if ('sourceId' in item.params) {
      const sourceId = item.params.sourceId
      if (!props.dataSources?.some((source) => source.id === sourceId))
        messages.push(f('missingSource'))
      if (item.type === 'sql' && !item.params.query.trim()) messages.push(f('queryRequired'))
      if (item.type === 'sql_builder' && !item.params.table) messages.push(f('tableRequired'))
    }
    if (
      item.type === 'merge' &&
      (!item.params.datasetLeftId || !item.params.datasetRightId || !item.params.on.length)
    )
      messages.push(f('mergeRequired'))
    if (item.type === 'modification' && !item.params.datasetId) messages.push(f('inputRequired'))
    const cached = validPreview(item.id)
    if (cached?.error) messages.push(cached.error)
    issues[item.id] = messages
  }
  for (const [index, item] of saveMappings.entries()) {
    const messages: string[] = []
    if (!output) messages.push(f('inputRequired'))
    if (!props.dataDestinations?.some((destination) => destination.id === item.destinationId))
      messages.push(f('missingDestination'))
    if (!item.table || !item.savedMapping.length) messages.push(f('mappingRequired'))
    if (finalPreview?.result?.dataType === 'array_columns') {
      const columns = new Set([
        ...resultColumns,
        ...saveMappings.slice(0, index).map((previous) => `${previous.id}.ID`),
      ])
      if (item.savedMapping.some((field) => !columns.has(field.resultColumn)))
        messages.push(f('mappingColumnsChanged'))
    }
    issues[`destination:${item.id}`] = messages
  }
  const issueCount = Object.values(issues).filter((messages) => messages.length > 0).length

  useEffect(() => {
    setLoadingId('')
    if (!previewId) return
    const controller = new AbortController()
    const index = fetchConfigs.findIndex((item) => item.id === previewId)
    if (index < 0) return
    if (validPreview(previewId) && refresh === 0) return
    const requestKey = keyFor(previewId)
    setLoadingId(previewId)
    const previewPages = Object.fromEntries(
      fetchConfigs.map((item) => [item.id, pages[item.id] || 1])
    )
    ;(async () => {
      try {
        const response = await fetch('/migrations/fetch-config-test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': props.csrfToken || '' },
          body: JSON.stringify({
            fetchConfigs: flowAncestors(fetchConfigs, previewId),
            params,
            pages: previewPages,
          }),
          signal: controller.signal,
        })
        const json = await response.json()
        if (controller.signal.aborted) return
        setPreviews((old) => ({
          ...old,
          [previewId]: {
            key: requestKey,
            result: json.error || !response.ok ? undefined : json.data,
            meta: json.meta,
            error: json.error || (!response.ok ? response.statusText : undefined),
          },
        }))
      } catch (error) {
        if (!controller.signal.aborted)
          setPreviews((old) => ({
            ...old,
            [previewId]: {
              key: requestKey,
              error: error instanceof Error ? error.message : f('previewFailed'),
            },
          }))
      } finally {
        if (!controller.signal.aborted) setLoadingId('')
      }
    })()
    return () => controller.abort()
  }, [dataKey, previewId, refresh])

  const select = (id: string) => {
    setPreviewOpen(true)
    setDraft(null)
    setDraftMapping(null)
    setSelected(id)
    setLabel(fetchConfigs.find((item) => item.id === id)?.label || '')
    setInputDatasetId(fetchConfigs.find((item) => item.id === id)?.inputDatasetId || '')
    setRevision((old) => old + 1)
  }
  useEffect(() => {
    setLabel(config?.label || '')
    setInputDatasetId(config?.inputDatasetId || '')
  }, [selected])
  const closeEditor = () => {
    setEditorOpen(false)
    select(selectionBeforeDrawer.current)
  }
  const configure = (id: string) => {
    setDiagramOpen(false)
    selectionBeforeDrawer.current = id
    select(id)
    setEditorOpen(true)
  }
  const nextId = (prefix: string) => {
    let index = 1
    const ids = new Set([
      ...fetchConfigs.map((item) => item.id),
      ...saveMappings.map((item) => item.id),
    ])
    while (ids.has(`${prefix}_${index}`)) index++
    return `${prefix}_${index}`
  }
  const add = (type: FetchConfig['type'], afterId?: string) => {
    selectionBeforeDrawer.current = selected
    const parent = afterId || (config?.id && !draft ? config.id : output?.id || '')
    const sourceId = props.dataSources?.[0]?.id || 0
    let next: FetchConfig
    if (type === 'sql') next = { type, id: nextId('data'), params: { sourceId, query: '' } }
    else if (type === 'sql_builder')
      next = { type, id: nextId('data'), params: { sourceId, table: '' } }
    else if (type === 'merge')
      next = {
        type,
        id: nextId('merge'),
        params: { datasetLeftId: parent, datasetRightId: '', on: [] },
      }
    else next = { type, id: nextId('transform'), params: { datasetId: parent } }
    if (afterId && (type === 'sql' || type === 'sql_builder'))
      next = { ...next, inputDatasetId: afterId }
    setInputDatasetId(afterId || '')
    setDraft(next)
    setDraftMapping(null)
    setSelected('')
    setLabel('')
    setRevision((old) => old + 1)
    setEditorOpen(true)
  }
  const apply = (next: FetchConfig) => {
    const applied: FetchConfig = {
      ...next,
      label: label.trim() || undefined,
      ...(next.type === 'sql' || next.type === 'sql_builder'
        ? { inputDatasetId: inputDatasetId || undefined }
        : {}),
    }
    if (draft) {
      setFetchConfigs((old) => {
        // Independent new inputs keep the current result selected for exports.
        if (
          (next.type === 'sql' || next.type === 'sql_builder') &&
          old.length &&
          !applied.inputDatasetId &&
          !flowDependencies(applied).includes(old.at(-1)!.id)
        )
          return [...old.slice(0, -1), applied, old.at(-1)!]
        return [...old, applied]
      })
    } else setFetchConfigs((old) => old.map((item) => (item.id === next.id ? applied : item)))
    setDraft(null)
    setEditorOpen(false)
    setSelected(next.id)
    setRevision((old) => old + 1)
  }
  const addDestination = () => {
    selectionBeforeDrawer.current = selected
    setEditorOpen(true)
    setDraft(null)
    setSelected('')
    setDraftMapping({
      id: nextId('save'),
      destinationId: props.dataDestinations?.[0]?.id || 0,
      table: '',
      savedMapping: [],
      strategy: 'insert',
      updateOn: [],
    })
    setRevision((old) => old + 1)
  }
  const applyMapping = (next: SaveMapping) => {
    setSaveMappings((old) =>
      old.some((item) => item.id === next.id)
        ? old.map((item) => (item.id === next.id ? next : item))
        : [...old, next]
    )
    setDraftMapping(null)
    setEditorOpen(false)
    setSelected(`destination:${next.id}`)
    setRevision((old) => old + 1)
  }
  const remove = () => {
    const ids = new Set([
      deleteId,
      ...flowDependents(fetchConfigs, deleteId).map((item) => item.id),
    ])
    setFetchConfigs((old) => old.filter((item) => !ids.has(item.id)))
    setDeleteId('')
    select('')
  }
  const onSave = (returnToOverview = false) => {
    setSaveLoading(true)
    setSaveErrors({})
    router.put(
      `/migrations/${migration.id}`,
      { name, isActive, fetchConfigs, saveMappings, params },
      {
        preserveScroll: true,
        onError: (errors) => {
          setSaveErrors(
            Object.fromEntries(Object.entries(errors).map(([key, value]) => [key, String(value)]))
          )
          toast.error(t('migrations.edit.toast.saveFailed'))
        },
        onSuccess: () => {
          setSavedSnapshot(snapshot)
          toast.success(t('migrations.edit.toast.saved'))
          if (returnToOverview) router.visit(`/migrations/${migration.id}`)
        },
        onFinish: () => setSaveLoading(false),
      }
    )
  }
  const nodeAction = (id: string, action: FlowNodeAction) => {
    setDiagramOpen(false)
    if (action === 'delete') {
      if (id.startsWith('destination:')) {
        setSaveMappings((old) => old.filter((item) => `destination:${item.id}` !== id))
        if (selected === id) select('')
      } else setDeleteId(id)
    } else if (action === 'output') {
      const item = fetchConfigs.find((candidate) => candidate.id === id)
      if (item && !flowDependents(fetchConfigs, id).length) {
        setFetchConfigs((old) => [...old.filter((candidate) => candidate.id !== id), item])
        select(id)
      }
    } else add(action, id)
  }
  const module = config && datasetModules.find((item) => item.type === config.type)
  const title = config?.label || config?.id || mapping?.table || mapping?.id || f('settings')
  return (
    <>
      <Head title={t('migrations.edit.title')} />
      <div className="min-w-0 px-4 lg:px-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button asChild variant="ghost">
            <Link href={`/migrations/${migration.id}`}>
              <ArrowLeft />
              {t('migrations.overview.back')}
            </Link>
          </Button>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setParamsOpen(true)}>
              <Settings2 />
              {f('params')} {params.length > 0 && `(${params.length})`}
            </Button>
            <Button variant="outline" disabled={saveLoading} onClick={() => onSave()}>
              <Save />
              {t('migrations.workflow.saveMigration')}
            </Button>
            <Button disabled={saveLoading} onClick={() => onSave(true)}>
              {t('migrations.overview.saveAndView')}
              <ArrowRight />
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-5">
          <div className="w-full max-w-md space-y-2">
            <Label htmlFor="name">{t('migrations.edit.labels.name')}</Label>
            <Input id="name" value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="flex items-center gap-2 pb-2">
            <Switch id="migration-active" checked={isActive} onCheckedChange={setIsActive} />
            <Label htmlFor="migration-active">{t('migrations.edit.labels.active')}</Label>
          </div>
          <p role="status" className="pb-2 text-sm text-muted-foreground">
            {t(`migrations.workflow.${dirty ? 'unsaved' : 'saved'}`)}
          </p>
        </div>
        {Object.entries(saveErrors).map(([key, message]) => (
          <p role="alert" key={key} className="text-sm text-destructive">
            {key}: {message}
          </p>
        ))}
        <div className="flex flex-wrap gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" data-flow-add>
                <Plus />
                {f('addData')}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {datasetModules
                .filter((item) => ['sql', 'sql_builder'].includes(item.type))
                .map((item) => (
                  <DropdownMenuItem key={item.type} onSelect={() => add(item.type)}>
                    {t(item.labelKey, item.label)}
                  </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" disabled={!fetchConfigs.length} onClick={() => add('merge')}>
            <GitMerge />
            {f('merge')}
          </Button>
          <Button
            variant="outline"
            disabled={!fetchConfigs.length}
            onClick={() => add('modification')}
          >
            <SlidersHorizontal />
            {f('transform')}
          </Button>
          <Button variant="outline" disabled={!output} onClick={addDestination}>
            <Upload />
            {f('addDestination')}
          </Button>
        </div>
        <div
          data-slot="flow-workspace"
          className="flex h-[max(34rem,calc(100dvh-18rem))] min-w-0 flex-col gap-4"
        >
          <Card className="min-h-[220px] min-w-0 flex-1 gap-3 overflow-hidden">
            <CardHeader className="shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>{f('title')}</CardTitle>
                <Button variant="ghost" size="sm" onClick={() => setDiagramOpen(true)}>
                  <Maximize2 className="size-4" />
                  {f('expand')}
                </Button>
              </div>
              <CardDescription>{f('drawerHint')}</CardDescription>
            </CardHeader>
            <CardContent className="flex min-h-0 flex-1 flex-col">
              <FlowCanvas
                className="min-h-0 flex-1 max-h-none"
                configs={fetchConfigs}
                mappings={saveMappings}
                selected={selected}
                onSelect={select}
                onConfigure={configure}
                onAction={nodeAction}
                sources={props.dataSources || []}
                destinations={props.dataDestinations || []}
                issues={issues}
              />
              {issueCount > 0 && (
                <p className="mt-2 shrink-0 text-sm text-destructive">
                  {f('issues')}: {issueCount}
                </p>
              )}
            </CardContent>
          </Card>
          <FlowPreview
            label={fetchConfigs.find((item) => item.id === previewId)?.label || previewId}
            result={preview?.result}
            error={preview?.error}
            loading={!!previewId && loadingId === previewId}
            canRefresh={!!previewId}
            onRefresh={() => setRefresh((old) => old + 1)}
            open={previewOpen}
            onOpenChange={setPreviewOpen}
          >
            {config && (config.type === 'sql' || config.type === 'sql_builder') && !draft && (
              <div className="flex items-center gap-3">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={(pages[config.id] || 1) <= 1 || loadingId === previewId}
                  onClick={() =>
                    setPages((old) => ({ ...old, [config.id]: (old[config.id] || 1) - 1 }))
                  }
                >
                  {f('previous')}
                </Button>
                <span className="text-sm">{pages[config.id] || 1}</span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={
                    !preview?.result?.count ||
                    (pages[config.id] || 1) >= preview.result.count ||
                    loadingId === previewId
                  }
                  onClick={() =>
                    setPages((old) => ({ ...old, [config.id]: (old[config.id] || 1) + 1 }))
                  }
                >
                  {f('next')}
                </Button>
              </div>
            )}
          </FlowPreview>
        </div>
        <p className="text-xs text-muted-foreground">{f('applyHint')}</p>
      </div>
      <EditorDrawer
        open={editorOpen}
        onOpenChange={(open) => {
          if (!open) closeEditor()
        }}
      >
        <EditorDrawerContent
          className="sm:max-w-[720px]"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            ;(
              document.querySelector<HTMLButtonElement>('button[aria-pressed="true"]') ||
              document.querySelector<HTMLButtonElement>('button[data-flow-add]')
            )?.focus()
          }}
        >
          <EditorDrawerHeader>
            <EditorDrawerTitle>{title}</EditorDrawerTitle>
            <EditorDrawerDescription>
              {draft || draftMapping
                ? f('newBlock')
                : module
                  ? t(module.labelKey, module.label)
                  : f('destination')}
            </EditorDrawerDescription>
          </EditorDrawerHeader>
          {config && (
            <>
              <div className="shrink-0 space-y-3 p-5 border-b">
                <Label htmlFor="dataset-label">{f('label')}</Label>
                <Input
                  id="dataset-label"
                  maxLength={64}
                  value={label}
                  onChange={(event) => setLabel(event.target.value)}
                  placeholder={config.id}
                />
                <p className="text-xs text-muted-foreground">ID: {config.id}</p>
                {(config.type === 'sql' || config.type === 'sql_builder') && (
                  <div className="space-y-2">
                    <Label htmlFor="query-input">{f('runAfter')}</Label>
                    <Select
                      value={inputDatasetId || '__independent__'}
                      onValueChange={(value) =>
                        setInputDatasetId(value === '__independent__' ? '' : value)
                      }
                    >
                      <SelectTrigger id="query-input">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__independent__">{f('independentQuery')}</SelectItem>
                        {availableConfigs.map((item) => (
                          <SelectItem key={item.id} value={item.id}>
                            {item.label || item.id}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {inputDatasetId && (
                      <p className="break-words text-xs text-muted-foreground">
                        {f('queryAfterHint')} <code>{`{${inputDatasetId}.id}`}</code>
                      </p>
                    )}
                  </div>
                )}

                {issues[config.id]?.map((message, index) => (
                  <p key={index} className="break-words text-sm text-destructive">
                    {message}
                  </p>
                ))}
              </div>
              <InlineEditor onCancel={closeEditor} key={`${config.id}:${revision}`}>
                {module?.renderEditor({
                  config,
                  suggestions,
                  datasetLabels: Object.fromEntries(
                    fetchConfigs.map((item) => [item.id, item.label || item.id])
                  ),
                  isLoading: loadingId === previewId,
                  open: true,
                  onOpenChange: () => {},
                  onSave: apply,
                  saveBtnName: t('migrations.workflow.apply'),
                })}
              </InlineEditor>
            </>
          )}
          {mapping && (
            <>
              <div className="p-5 border-b space-y-2">
                <p className="text-sm text-muted-foreground">
                  {f('exportFrom')}: {output?.label || output?.id}
                </p>
                {issues[`destination:${mapping.id}`]?.map((message, index) => (
                  <p key={index} className="text-sm text-destructive">
                    {message}
                  </p>
                ))}
              </div>
              <InlineEditor onCancel={closeEditor} key={`${mapping.id}:${revision}`}>
                <MappingEditor
                  config={mapping}
                  resultColumns={mappingColumns}
                  onSave={applyMapping}
                  onCancel={closeEditor}
                  saveBtnName={t('migrations.workflow.apply')}
                />
              </InlineEditor>
            </>
          )}
        </EditorDrawerContent>
      </EditorDrawer>
      <Dialog open={diagramOpen} onOpenChange={setDiagramOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-none sm:max-w-[calc(100vw-4rem)]">
          <DialogHeader>
            <DialogTitle>{f('title')}</DialogTitle>
          </DialogHeader>
          <FlowCanvas
            configs={fetchConfigs}
            mappings={saveMappings}
            selected={selected}
            onSelect={(id) => {
              select(id)
              setDiagramOpen(false)
            }}
            onConfigure={configure}
            onAction={nodeAction}
            sources={props.dataSources || []}
            destinations={props.dataDestinations || []}
            issues={issues}
          />
        </DialogContent>
      </Dialog>
      <Dialog open={paramsOpen} onOpenChange={setParamsOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{f('params')}</DialogTitle>
          </DialogHeader>
          <ParamsEditor params={params} onChange={setParams} />
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!deleteId}
        onOpenChange={(open) => {
          if (!open) setDeleteId('')
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{f('deleteTitle')}</DialogTitle>
          </DialogHeader>
          <p className="text-sm">{f('deleteHint')}</p>
          <ul className="space-y-1 text-sm">
            {[
              fetchConfigs.find((item) => item.id === deleteId),
              ...flowDependents(fetchConfigs, deleteId),
            ]
              .filter(Boolean)
              .map((item) => (
                <li key={item!.id}>{item!.label || item!.id}</li>
              ))}
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId('')}>
              {f('cancel')}
            </Button>
            <Button variant="destructive" onClick={remove}>
              {f('confirmDelete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
MigrationEdit.layout = (page: React.ReactNode) => <RootLayout>{page}</RootLayout>
export default MigrationEdit
