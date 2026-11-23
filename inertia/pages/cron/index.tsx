import { Head, Link, router, usePage } from '@inertiajs/react'
import { useState } from 'react'
import { Plus, Pencil, Trash, AlarmClock } from 'lucide-react'
import type { CronConfig } from '#interfaces/cron_config'
import { RootLayout } from '~/components/root-layout'
import { CronExpressionEditor } from '~/components/migrations/cron-expression-editor'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { Switch } from '~/components/ui/switch'
import { Card, CardHeader, CardTitle, CardContent } from '~/components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '~/components/ui/dialog'
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '~/components/ui/select'
import { useI18n } from '~/hooks/useI18nLocal'
import { toast } from 'sonner'

type Migration = { id: number; name: string; isActive: boolean }
type Schedule = {
  id: number
  name: string
  migrationId: number
  isActive: boolean
  config: CronConfig
  migration: Migration
}

export default function CronPage({
  schedules,
  migrations,
  selectedMigrationId,
}: {
  schedules: Schedule[]
  migrations: Migration[]
  selectedMigrationId: number | null
}) {
  const { t } = useI18n()
  const { props } = usePage<{ csrfToken?: string }>()
  const [filter, setFilter] = useState(selectedMigrationId ? String(selectedMigrationId) : 'all')
  const [draft, setDraft] = useState<{
    id?: number
    name: string
    migrationId: string
    isActive: boolean
    config: CronConfig | null
  } | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const options = {
    preserveScroll: true,
    headers: { 'X-CSRF-TOKEN': props.csrfToken || '' },
    onError: (values: Record<string, string>) => {
      setErrors(values)
      toast.error(t('cron.failed', 'Не удалось сохранить задание'))
    },
    onFinish: () => setBusy(false),
  }
  const save = () => {
    if (!draft) return
    setBusy(true)
    setErrors({})
    const data = { ...draft, migrationId: Number(draft.migrationId) }
    const callbacks = {
      ...options,
      onSuccess: () => {
        setDraft(null)
        toast.success(t('cron.saved', 'Задание сохранено'))
      },
    }
    if (draft.id) router.put(`/cron/${draft.id}`, data, callbacks)
    else router.post('/cron', data, callbacks)
  }
  const visible = schedules.filter((job) => filter === 'all' || String(job.migrationId) === filter)
  return (
    <>
      <Head title="Cron" />
      <div className="px-4 lg:px-6 space-y-6">
        <div className="flex flex-wrap justify-between items-center gap-4">
          <div>
            <h1 className="text-2xl font-semibold">{t('cron.title', 'Cron-задания')}</h1>
            <p className="text-sm text-muted-foreground">
              {t(
                'cron.description',
                'Добавляйте несколько расписаний для каждой миграции. Время — по часовому поясу сервера.'
              )}
            </p>
          </div>
          <Button
            disabled={!migrations.length || busy}
            onClick={() => {
              setErrors({})
              setDraft({
                name: '',
                migrationId: filter !== 'all' ? filter : String(migrations[0]?.id || ''),
                isActive: true,
                config: { type: 'interval', count: 1, units: 'h' },
              })
            }}
          >
            <Plus />
            {t('cron.add', 'Добавить задание')}
          </Button>
        </div>
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger
            className="w-full sm:w-80"
            aria-label={t('cron.filter', 'Фильтр по миграции')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('cron.all', 'Все миграции')}</SelectItem>
            {migrations.map((m) => (
              <SelectItem key={m.id} value={String(m.id)}>
                {m.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {!migrations.length && (
          <p>
            {t('cron.noMigrations', 'Сначала создайте миграцию.')}{' '}
            <Link className="underline" href="/migrations">
              {t('cron.migrations', 'Миграции')}
            </Link>
          </p>
        )}
        {!visible.length && (
          <p className="text-muted-foreground">{t('cron.empty', 'Cron-заданий пока нет.')}</p>
        )}
        <div className="grid gap-4 xl:grid-cols-2">
          {visible.map((job) => (
            <Card key={job.id}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <AlarmClock className="size-5" />
                  {job.name}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <Link className="underline" href={`/migrations/${job.migrationId}`}>
                  {job.migration.name}
                </Link>
                {!job.migration.isActive && (
                  <p className="text-sm text-muted-foreground">
                    {t('cron.paused', 'Миграция выключена — задание приостановлено.')}
                  </p>
                )}
                <p className="text-sm font-mono break-words">
                  {job.config.type === 'interval'
                    ? `${t('cron.every', 'Каждые')} ${job.config.count} ${t(`migrations.cronEditor.units.${job.config.units}`, job.config.units)}`
                    : job.config.type === 'time'
                      ? `${job.config.time} · ${job.config.days.map((day) => t(`migrations.cronEditor.day.${day}`, day)).join(', ') || t('cron.daily', 'Ежедневно')}`
                      : `${job.config.timeStart}–${job.config.timeEnd} / ${job.config.timeUnits} ${t('cron.minutes', 'мин.')} · ${job.config.days.map((day) => t(`migrations.cronEditor.day.${day}`, day)).join(', ') || t('cron.daily', 'Ежедневно')}`}
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <Switch
                    checked={Boolean(job.isActive)}
                    disabled={busy}
                    aria-label={t('cron.active', 'Задание включено')}
                    onCheckedChange={(isActive) => {
                      setBusy(true)
                      router.put(
                        `/cron/${job.id}`,
                        {
                          name: job.name,
                          migrationId: job.migrationId,
                          config: job.config,
                          isActive,
                        },
                        options
                      )
                    }}
                  />
                  <span className="text-sm">
                    {job.isActive ? t('cron.enabled', 'Включено') : t('cron.disabled', 'Выключено')}
                  </span>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setErrors({})
                      setDraft({
                        ...job,
                        migrationId: String(job.migrationId),
                        isActive: Boolean(job.isActive),
                      })
                    }}
                  >
                    <Pencil />
                    {t('cron.edit', 'Изменить')}
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={busy}
                    aria-label={t('cron.delete', 'Удалить задание')}
                    onClick={() => {
                      if (confirm(t('cron.confirmDelete', 'Удалить задание?'))) {
                        setBusy(true)
                        router.delete(`/cron/${job.id}`, options)
                      }
                    }}
                  >
                    <Trash />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
        <Dialog
          open={!!draft}
          onOpenChange={(open) => {
            if (!open && !busy) setDraft(null)
          }}
        >
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {draft?.id ? t('cron.edit', 'Изменить') : t('cron.add', 'Добавить задание')}
              </DialogTitle>
            </DialogHeader>
            {draft && (
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault()
                  save()
                }}
              >
                <div className="space-y-2">
                  <Label htmlFor="cron-name">{t('cron.name', 'Название')}</Label>
                  <Input
                    id="cron-name"
                    required
                    maxLength={128}
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>{t('cron.migration', 'Миграция')}</Label>
                  <Select
                    value={draft.migrationId}
                    onValueChange={(migrationId) => setDraft({ ...draft, migrationId })}
                  >
                    <SelectTrigger aria-label={t('cron.migration', 'Миграция')}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {migrations.map((m) => (
                        <SelectItem key={m.id} value={String(m.id)}>
                          {m.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <CronExpressionEditor
                  key={draft.id || 'new'}
                  config={draft.config}
                  onChange={(config) => setDraft({ ...draft, config })}
                />
                {!draft.config && (
                  <p className="text-sm text-destructive">
                    {t('cron.required', 'Выберите расписание задания.')}
                  </p>
                )}
                <div className="flex gap-2 items-center">
                  <Switch
                    id="cron-active"
                    checked={draft.isActive}
                    onCheckedChange={(isActive) => setDraft({ ...draft, isActive })}
                  />
                  <Label htmlFor="cron-active">{t('cron.active', 'Задание включено')}</Label>
                </div>
                {Object.entries(errors).map(([field, message]) => (
                  <p key={field} role="alert" className="text-sm text-destructive">
                    {field}: {message}
                  </p>
                ))}
                <div className="flex gap-2 justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => setDraft(null)}
                  >
                    {t('cron.cancel', 'Отмена')}
                  </Button>
                  <Button type="submit" disabled={busy || !draft.config || !draft.migrationId}>
                    {t('cron.save', 'Сохранить')}
                  </Button>
                </div>
              </form>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </>
  )
}
CronPage.layout = (page: React.ReactNode) => <RootLayout>{page}</RootLayout>
