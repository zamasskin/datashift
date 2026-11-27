import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import Editor, { useMonaco, type OnMount } from '@monaco-editor/react'
import { useTheme } from '../theme-provider'
import _ from 'lodash'
import { useI18n } from '~/hooks/useI18nLocal'

type SqlEditorProps = {
  value: string
  height?: string
  tables?: string[]
  suggestions?: Record<string, string[]>
  onChange: (val: string) => void
}

export type SqlEditorHandle = { insertText: (text: string) => void }

export const SqlEditor = forwardRef<SqlEditorHandle, SqlEditorProps>(
  function SqlEditor(props, ref) {
    const { t } = useI18n()

    const [mounted, setMounted] = useState(false)
    useEffect(() => setMounted(true), [])

    const { theme } = useTheme()
    const [editorTheme, setEditorTheme] = useState<'vs' | 'vs-dark'>('vs-dark')

    const monaco = useMonaco()
    const editorRef = useRef<Parameters<OnMount>[0] | null>(null)
    const textareaRef = useRef<HTMLTextAreaElement | null>(null)

    useImperativeHandle(ref, () => ({
      insertText(text) {
        const editor = editorRef.current
        if (editor) {
          const selection = editor.getSelection()
          if (!selection) return
          editor.executeEdits('sql-reference', [{ range: selection, text, forceMoveMarkers: true }])
          editor.focus()
          return
        }

        const textarea = textareaRef.current
        if (!textarea) return
        const start = textarea.selectionStart
        const end = textarea.selectionEnd
        props.onChange(props.value.slice(0, start) + text + props.value.slice(end))
        requestAnimationFrame(() => {
          textarea.focus()
          textarea.setSelectionRange(start + text.length, start + text.length)
        })
      },
    }))

    useEffect(() => {
      if (!monaco) return

      const tables = props.tables || []

      const provider = monaco.languages.registerCompletionItemProvider('sql', {
        triggerCharacters: [' ', '.', '(', '{'],
        provideCompletionItems(model, position) {
          const word = model.getWordUntilPosition(position)
          const lineBeforeWord = model
            .getLineContent(position.lineNumber)
            .slice(0, word.startColumn - 1)
          const referenceStart = lineBeforeWord.endsWith('{')
            ? word.startColumn - 1
            : word.startColumn
          const range = {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: word.startColumn,
            endColumn: word.endColumn,
          }
          const referenceRange = { ...range, startColumn: referenceStart }

          const params = props?.suggestions?.params || []
          const fields = _.omit(props?.suggestions, ['params'])

          const prevResultSuggestions = Object.entries(fields).flatMap(([alias, cols]) =>
            (cols || []).map((c, i) => ({
              label: `{${alias}.${c}}`,
              kind: monaco.languages.CompletionItemKind.Snippet,
              insertText: `{${alias}.${c}}`,
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              range: referenceRange,
              detail: `${t('migrations.sqlEditor.fromResult', 'Из результата')} ${alias}`,
              sortText: `0001${i}`,
            }))
          )

          const paramSuggestions = params.map((param, i) => ({
            label: `{params.${param}}`,
            kind: monaco.languages.CompletionItemKind.Snippet,
            insertText: `{params.${param}}`,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            range: referenceRange,
            detail: `${t('migrations.sqlEditor.param', 'Параметр')}`,
            sortText: `0002${i}`,
            preselect: i === 0,
          }))

          const suggestions = [
            ...paramSuggestions,
            ...prevResultSuggestions,
            {
              label: `${t('migrations.sqlEditor.templateLabel', 'SELECT * FROM ...')}`,
              kind: monaco.languages.CompletionItemKind.Snippet,
              insertText: 'SELECT * FROM ${1:table} WHERE ${2:condition};',
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              range,
              detail: `${t('migrations.sqlEditor.templateQuery', 'Шаблон запроса')}`,
              documentation: `${t('migrations.sqlEditor.templateQuickSelect', 'Быстрый шаблон SELECT')}`,
              sortText: '1',
            },
            ...['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY'].map((kw, i) => ({
              label: kw,
              kind: monaco.languages.CompletionItemKind.Keyword,
              insertText: kw,
              range,
              detail: `${t('migrations.sqlEditor.keyword', 'Ключевое слово')}`,
              sortText: `2${i}`,
            })),
            ...tables.map((tbl, i) => ({
              label: tbl,
              kind: monaco.languages.CompletionItemKind.Keyword,
              insertText: tbl,
              range,
              detail: `${t('migrations.sqlEditor.table', 'Таблица')}`,
              sortText: `3${i}`,
            })),
          ]

          return { suggestions }
        },
      })

      return () => provider.dispose()
    }, [monaco, props.suggestions, props.tables])

    useEffect(() => {
      if (!mounted) return
      const isDark =
        theme === 'dark' ||
        (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
      setEditorTheme(isDark ? 'vs-dark' : 'vs')
    }, [theme, mounted])

    return mounted ? (
      <div
        className={`rounded-md border text-sm bg-background ${props.height === '100%' ? 'h-full' : ''}`}
      >
        <Editor
          height={props.height || '300px'}
          defaultLanguage="sql"
          onMount={(editor) => {
            editorRef.current = editor
          }}
          value={props.value}
          onChange={(val) => props?.onChange(val || '')}
          theme={editorTheme}
          options={{
            minimap: { enabled: false },
            fontSize: 13,
            suggestOnTriggerCharacters: true,
            wordBasedSuggestions: 'off',
          }}
        />
      </div>
    ) : (
      <textarea
        ref={textareaRef}
        className="min-h-40 w-full rounded-md border px-3 py-2 text-sm"
        placeholder={`${t('migrations.sqlEditor.textareaPlaceholder', 'SELECT * FROM table WHERE ...')}`}
        value={props.value}
        onChange={(ev) => props?.onChange(ev.target.value)}
      />
    )
  }
)
