import { Alert, AlertDescription, AlertTitle } from '~/components/ui/alert'
import { Button } from '~/components/ui/button'
import { Spinner } from '~/components/ui/spinner'
import { FileWarning, Trash2, Settings } from 'lucide-react'
import { MappingEditor } from './mapping-editor'
import type { SaveMapping } from '#interfaces/save_mapping'
import { Item, ItemContent, ItemFooter } from '../ui/item'
import { useI18n } from '~/hooks/useI18nLocal'

export function SaveMappings({
  error,
  isLoading,
  fetchConfigsLength,
  resultColumns = [],
  saveMappings = [],
  onSave,
}: {
  error?: string | null
  isLoading?: boolean
  fetchConfigsLength: number
  resultColumns?: string[]
  saveMappings?: SaveMapping[]
  onSave?: (mapping: SaveMapping[]) => void
}) {
  const { t } = useI18n()
  const previewError = error ? (
    <Alert variant="destructive">
      <AlertTitle className="text-destructive">
        {t('migrations.saveMappings.error', 'Ошибка')}
      </AlertTitle>
      <AlertDescription className="text-destructive">
        <pre className="whitespace-pre-wrap break-words max-h-48 overflow-auto">{error}</pre>
      </AlertDescription>
    </Alert>
  ) : null

  return (
    <>
      {previewError}
      {isLoading && (
        <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner />
          {t('migrations.saveMappings.loading', 'Загрузка…')}
        </div>
      )}
      {fetchConfigsLength === 0 && (
        <Alert>
          <FileWarning />
          <AlertTitle>
            {t('migrations.saveMappings.datasetsNotConfiguredTitle', 'Датасеты ещё не настроены')}
          </AlertTitle>
          <AlertDescription>
            {t(
              'migrations.saveMappings.datasetsNotConfiguredDesc',
              'Чтобы настраивать соответствия, добавьте хотя бы один датасет.'
            )}
          </AlertDescription>
          <div className="col-start-2 mt-2">
            <a href="/destinations">
              <Button size="sm" variant="outline">
                {t('migrations.saveMappings.openConnectionsBtn', 'Открыть подключения')}
              </Button>
            </a>
          </div>
        </Alert>
      )}

      {fetchConfigsLength > 0 && (
        <>
          {saveMappings.map((mapping, idx) => (
            <Item key={mapping.id} variant="outline">
              <ItemContent>
                <div className="space-y-2 p-1">
                  <div className="text-sm text-muted-foreground">
                    {t('migrations.saveMappings.idPrefix', 'ID:')} {mapping.id} ·{' '}
                    {t('migrations.saveMappings.destinationPrefix', 'Приёмник:')}{' '}
                    {mapping.destinationId}
                  </div>

                  <div className="text-sm">
                    {t('migrations.mappingEditor.strategyLabel', 'Стратегия выгрузки')}:{' '}
                    {t(
                      `migrations.mappingEditor.strategies.${mapping.strategy ?? (mapping.updateOn?.length ? 'upsert' : 'insert')}`,
                      mapping.strategy ?? (mapping.updateOn?.length ? 'upsert' : 'insert')
                    )}
                  </div>
                  {(mapping.strategy === undefined ||
                    ['upsert', 'update'].includes(mapping.strategy)) && (
                    <div className="text-sm text-muted-foreground">
                      {t('migrations.mappingEditor.updateColumns', 'Поля для обновления')}:{' '}
                      {mapping.updateColumns?.join(', ') ??
                        t('migrations.mappingEditor.allColumns', 'Все поля из соответствий')}
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="font-medium">
                      {t('migrations.mappingEditor.mappingsTitle', 'Соответствия колонок')}
                    </div>
                    {mapping.savedMapping?.length ? (
                      <div className="flex flex-wrap gap-2">
                        {mapping.savedMapping.map((m: any, idx: number) => (
                          <div
                            key={idx}
                            className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs"
                            title={`${m?.tableColumn || ''} → ${m?.resultColumn || ''}`}
                          >
                            <span>{m?.tableColumn || ''}</span>
                            <span>→</span>
                            <span>{m?.resultColumn || ''}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-sm text-muted-foreground">
                        {t('migrations.mappingEditor.noMappings', 'Нет соответствий')}
                      </div>
                    )}
                  </div>

                  {(mapping.strategy === undefined ||
                    ['upsert', 'update'].includes(mapping.strategy)) && (
                    <div className="space-y-1">
                      <div className="font-medium">
                        {t('migrations.mappingEditor.updateTitle', 'Условия обновления')}
                      </div>
                      {mapping.updateOn?.length ? (
                        <div className="flex flex-wrap gap-2">
                          {mapping.updateOn.map((u: any, idx: number) => (
                            <div
                              key={idx}
                              className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs"
                              title={`${u?.tableColumn || ''} ${u?.operator || ''} ${u?.aliasColumn || ''}${u?.cond ? ` (${u?.cond})` : ''}`}
                            >
                              <span>{u?.tableColumn || ''}</span>
                              <span>{u?.operator || ''}</span>
                              <span>{u?.aliasColumn || ''}</span>
                              {idx > 0 && u?.cond && (
                                <span className="ml-1 text-muted-foreground">({u?.cond})</span>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-sm text-muted-foreground">
                          {t('migrations.mappingEditor.noConditions', 'Нет условий')}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </ItemContent>
              <ItemFooter>
                <div className="flex items-center gap-2 ml-auto">
                  <Button
                    aria-label={t('migrations.edit.buttons.delete', 'Удалить')}
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (onSave) {
                        const next = saveMappings.filter((m) => m.id !== mapping.id)
                        onSave(next)
                      }
                    }}
                  >
                    <Trash2 />
                  </Button>

                  <MappingEditor
                    config={mapping}
                    resultColumns={Array.from(
                      new Set([
                        ...resultColumns,
                        ...saveMappings.slice(0, idx).map((m) => `${m.id}.ID`),
                      ])
                    )}
                    saveBtnName={t('migrations.edit.buttons.save', 'Сохранить')}
                    onSave={(updated) => {
                      if (onSave) {
                        const next = saveMappings.map((m) => (m.id === updated.id ? updated : m))
                        onSave(next)
                      }
                    }}
                  >
                    <Button variant="outline" size="sm">
                      <Settings />
                      {t('migrations.editor.settings', 'Настроить')}
                    </Button>
                  </MappingEditor>
                </div>
              </ItemFooter>
            </Item>
          ))}
          <MappingEditor
            resultColumns={Array.from(
              new Set([...resultColumns, ...saveMappings.map((m) => `${m.id}.ID`)])
            )}
            // onCancel={() => setOpen(false)}
            onSave={(mapping) => {
              if (onSave) {
                onSave([...saveMappings, mapping])
              }
            }}
          >
            <Button variant="outline">
              {t('migrations.mappingEditor.addMapping', 'Добавить соответствие')}
            </Button>
          </MappingEditor>
        </>
      )}
    </>
  )
}
