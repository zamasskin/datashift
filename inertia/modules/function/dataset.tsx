import { useEffect, useMemo, useRef, useState } from 'react'
import Editor, { useMonaco } from '@monaco-editor/react'
import type { editor as MonacoEditor } from 'monaco-editor'
import { Braces, Code2, RefreshCw } from 'lucide-react'
import { functionEditorCode, type FunctionConfig } from '#interfaces/function_config'
import type { DatasetEditorData } from '../registry'
import { FunctionDataBrowser } from './data-browser'
import { Button } from '~/components/ui/button'
import { useTheme } from '~/components/theme-provider'
import { useI18n } from '~/hooks/useI18nLocal'
import {
  EditorDrawer,
  EditorDrawerContent,
  EditorDrawerHeader,
  EditorDrawerTitle,
  EditorDrawerBody,
  EditorDrawerFooter,
  EditorDrawerClose,
} from '~/components/migrations/editor-drawer'

// Bound inference work independently of the size of the preview payload.
function previewType(value: unknown, budget: { remaining: number }, depth = 0): string {
  if (--budget.remaining < 0 || depth > 12) return 'unknown'
  if (value === null) return 'null'
  if (Array.isArray(value)) {
    const types = [
      ...new Set(value.slice(0, 20).map((item) => previewType(item, budget, depth + 1))),
    ]
    return `Array<${types.join(' | ') || 'Record<string, unknown>'}>`
  }
  if (typeof value === 'object')
    return `{ ${Object.entries(value)
      .slice(0, 100)
      .map(([key, item]) => `${JSON.stringify(key)}: ${previewType(item, budget, depth + 1)}`)
      .join('; ')} }`
  return ['string', 'number', 'boolean'].includes(typeof value) ? typeof value : 'unknown'
}

export function FunctionDataset(
  props: DatasetEditorData & {
    config?: FunctionConfig
    open?: boolean
    onOpenChange?: (open: boolean) => void
    onSave?: (config: FunctionConfig) => void
    saveBtnName?: string
  }
) {
  const { t } = useI18n()
  const { theme } = useTheme()
  const monaco = useMonaco()
  const [code, setCode] = useState(() => functionEditorCode(props.config))
  const [mounted, setMounted] = useState(false)
  const [problems, setProblems] = useState(0)
  const editor = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null)
  useEffect(() => setMounted(true), [])
  useEffect(() => setCode(functionEditorCode(props.config)), [props.config])

  const declarations = useMemo(() => {
    const entries = (props.availableBlocks || []).map((block) => {
      const result = props.blockResults?.[block.id]
      return { ...block, dataType: result ? previewType(result.data, { remaining: 1000 }) : 'any' }
    })
    return [
      `declare const params: { ${(props.paramTypes || []).map((p) => `${JSON.stringify(p.key)}: ${p.type === 'date' ? 'string' : p.type}`).join('; ')} };`,
      `declare const datasets: { ${entries.map((b) => `${JSON.stringify(b.id)}: ${b.dataType}`).join('; ')} };`,
      `interface DatashiftBlocks { ${entries.map((b) => `${JSON.stringify(b.id)}: { id: ${JSON.stringify(b.id)}; label: string; type: ${JSON.stringify(b.type)}; data: ${b.dataType} }`).join('; ')} }`,
      'declare function getBlock<K extends keyof DatashiftBlocks>(id: K): DatashiftBlocks[K];',
      'type DatashiftModule<T> = T extends { default: infer D } ? D : T;',
      ...(props.functionModules || []).map((name) =>
        props.functionTypedModules?.includes(name)
          ? `declare function loadModule(name: ${JSON.stringify(name)}): Promise<DatashiftModule<typeof import(${JSON.stringify(name)})>>;`
          : `declare function loadModule(name: ${JSON.stringify(name)}): Promise<any>;`
      ),
      props.functionModules?.length ? '' : 'declare function loadModule(name: never): never;',
    ].join('\n')
  }, [
    props.availableBlocks,
    props.blockResults,
    props.paramTypes,
    props.functionModules,
    props.functionTypedModules,
  ])

  useEffect(() => {
    if (!monaco) return
    const defaults = monaco.languages.typescript.javascriptDefaults
    const previousCompiler = defaults.getCompilerOptions()
    const previousDiagnostics = defaults.getDiagnosticsOptions()
    defaults.setCompilerOptions({
      ...previousCompiler,
      allowJs: true,
      checkJs: true,
      allowNonTsExtensions: true,
      target: monaco.languages.typescript.ScriptTarget.ESNext,
      module: monaco.languages.typescript.ModuleKind.ESNext,
      moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
      allowSyntheticDefaultImports: true,
      esModuleInterop: true,
      noEmit: true,
      strictNullChecks: true,
    })
    defaults.setDiagnosticsOptions({
      noSyntaxValidation: false,
      noSemanticValidation: false,
      noSuggestionDiagnostics: false,
    })
    return () => {
      defaults.setCompilerOptions(previousCompiler)
      defaults.setDiagnosticsOptions(previousDiagnostics)
    }
  }, [monaco])

  useEffect(() => {
    if (!monaco) return
    const types = monaco.languages.typescript.javascriptDefaults.addExtraLib(
      declarations,
      `file:///datashift-function-${props.config?.id}.d.ts`
    )
    const packages = (props.functionLibraries || []).map((lib) =>
      monaco.languages.typescript.javascriptDefaults.addExtraLib(lib.content, lib.path)
    )
    const provider = monaco.languages.registerCompletionItemProvider('javascript', {
      triggerCharacters: ['"', "'"],
      provideCompletionItems(model, position) {
        if (model !== editor.current?.getModel()) return { suggestions: [] }
        const before = model.getValueInRange({
          startLineNumber: position.lineNumber,
          startColumn: 1,
          endLineNumber: position.lineNumber,
          endColumn: position.column,
        })
        const match = before.match(/(?:getBlock\(\s*|datasets\[\s*)(["'])([^"']*)$/)
        if (!match) return { suggestions: [] }
        return {
          suggestions: (props.availableBlocks || []).map((block) => ({
            label: block.id,
            detail: `${block.label || block.id} · ${block.type}`,
            insertText: block.id.replaceAll('\\', '\\\\').replaceAll(match[1], `\\${match[1]}`),
            kind: monaco.languages.CompletionItemKind.Value,
            range: {
              startLineNumber: position.lineNumber,
              endLineNumber: position.lineNumber,
              startColumn: position.column - match[2].length,
              endColumn: position.column,
            },
          })),
        }
      },
    })
    return () => {
      types.dispose()
      packages.forEach((lib) => lib.dispose())
      provider.dispose()
    }
  }, [monaco, declarations, props.availableBlocks, props.config?.id, props.functionLibraries])

  useEffect(() => {
    if (!monaco) return
    const listener = monaco.editor.onDidChangeMarkers(() => {
      const uri = editor.current?.getModel()?.uri
      if (uri)
        setProblems(
          monaco.editor
            .getModelMarkers({ resource: uri })
            .filter((marker) => marker.severity >= monaco.MarkerSeverity.Warning).length
        )
    })
    return () => listener.dispose()
  }, [monaco])

  const insert = (text: string) => {
    const current = editor.current
    const selection = current?.getSelection()
    if (!current || !selection) return
    current.pushUndoStop()
    current.executeEdits('datashift-insert', [{ range: selection, text, forceMoveMarkers: true }])
    current.pushUndoStop()
    current.focus()
  }
  const save = () => {
    props.onSave?.({
      ...props.config,
      type: 'function',
      id: props.config?.id || crypto.randomUUID(),
      params: { code, entrypoint: 'main' },
    })
    props.onOpenChange?.(false)
  }
  return (
    <EditorDrawer open={props.open} onOpenChange={props.onOpenChange}>
      <EditorDrawerContent>
        <EditorDrawerHeader>
          <EditorDrawerTitle>{t('functions.name')}</EditorDrawerTitle>
        </EditorDrawerHeader>
        <EditorDrawerBody className="flex flex-col gap-0 space-y-0 overflow-auto p-0 lg:overflow-hidden">
          <div className="shrink-0 border-b px-5 py-3 text-sm text-muted-foreground">
            {t('functions.description')}
          </div>
          <div className="grid min-h-[440px] flex-1 grid-cols-1 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="flex min-h-[440px] min-w-0 flex-col lg:min-h-0">
              <div className="flex shrink-0 items-center justify-between gap-3 border-b bg-muted/20 px-4 py-2">
                <span className="flex items-center gap-2 font-mono text-xs">
                  <Code2 className="size-4 text-muted-foreground" />
                  main.js
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => editor.current?.getAction('editor.action.formatDocument')?.run()}
                  >
                    <Braces className="size-4" />
                    {t('functions.format')}
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-8"
                    title={t('functions.refreshBlocks')}
                    aria-label={t('functions.refresh')}
                    disabled={props.refreshingBlocks || !props.availableBlocks?.length}
                    onClick={props.onRefreshBlocks}
                  >
                    <RefreshCw
                      className={`size-4 ${props.refreshingBlocks ? 'animate-spin' : ''}`}
                    />
                  </Button>
                </div>
              </div>
              <div
                className="min-h-[340px] flex-1 overflow-hidden"
                aria-label={t('functions.code')}
              >
                {mounted ? (
                  <Editor
                    height="100%"
                    path={`file:///datashift-function-${props.config?.id}.js`}
                    defaultLanguage="javascript"
                    value={code}
                    onChange={(value) => setCode(value || '')}
                    onMount={(instance) => {
                      editor.current = instance
                    }}
                    theme={theme === 'light' ? 'vs' : 'vs-dark'}
                    options={{
                      minimap: { enabled: false },
                      fontSize: 13,
                      lineHeight: 21,
                      padding: { top: 16 },
                      scrollBeyondLastLine: false,
                      wordBasedSuggestions: 'off',
                      automaticLayout: true,
                      tabSize: 2,
                      insertSpaces: true,
                      quickSuggestions: { other: true, strings: true, comments: false },
                      suggestOnTriggerCharacters: true,
                      parameterHints: { enabled: true },
                      suggest: { showWords: false, preview: true },
                      bracketPairColorization: { enabled: true },
                      guides: { bracketPairs: true },
                      formatOnPaste: true,
                    }}
                  />
                ) : (
                  <textarea
                    className="h-full min-h-80 w-full p-4 font-mono text-sm"
                    aria-label={t('functions.code')}
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                  />
                )}
              </div>
              <div className="flex shrink-0 items-center justify-between border-t bg-muted/20 px-4 py-1.5 text-xs text-muted-foreground">
                <span>
                  {problems} {t('functions.problems')}
                </span>
                <span>JavaScript · Ctrl+Space</span>
              </div>
            </div>
            <FunctionDataBrowser {...props} onInsert={insert} />
          </div>
          <div className="shrink-0 space-y-1 border-t px-5 py-3 text-xs text-muted-foreground">
            <p>
              {t('functions.modules')}: {props.functionModules?.join(', ') || '—'} ·{' '}
              <code>await loadModule("moment")</code>
            </p>
            <p>{t('functions.sampleHint')}</p>
          </div>
        </EditorDrawerBody>
        <EditorDrawerFooter>
          <EditorDrawerClose asChild>
            <Button type="button" variant="outline">
              {t('migrations.flow.cancel')}
            </Button>
          </EditorDrawerClose>
          <Button type="button" onClick={save} disabled={!code.trim()}>
            {props.saveBtnName || t('migrations.workflow.apply')}
          </Button>
        </EditorDrawerFooter>
      </EditorDrawerContent>
    </EditorDrawer>
  )
}
