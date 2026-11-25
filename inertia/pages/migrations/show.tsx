import type Migration from '#models/migration'
import { Head, Link, router, usePage } from '@inertiajs/react'
import { useEffect, useState } from 'react'
import { ArrowRight, CircleStop, Play, Settings } from 'lucide-react'
import { toast } from 'sonner'
import { RootLayout } from '~/components/root-layout'
import { Button } from '~/components/ui/button'
import { Badge } from '~/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card'
import { Progress } from '~/components/ui/progress'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '~/components/ui/table'
import { MigrationActivity } from '~/components/migrations/activity'
import { useI18n } from '~/hooks/useI18nLocal'

type Run = {
  id: number
  status: 'pending' | 'running' | 'success' | 'failed' | 'canceled'
  trigger: string
  createdAt: string
  finishedAt: string | null
  progress: number[]
  error: string | null
  metadata: { rowsRead?: number; saveSummary?: Record<string, number> } | null
  errorLogs?: { id: number; message: string | null }[]
}
type Props = {
  migration: Migration
  runs: { data: Run[]; meta: { currentPage: number; lastPage: number; total: number } }
  currentRuns: Run[]
  latestRun: Run | null
  latestError: {
    id: number
    migrationRunId: number | null
    message: string | null
    occurredAt: string | null
  } | null
  scheduleInfo: { enabled: boolean; nextRunAt: string | null }
  dataSources: { id: number; name: string }[]
  dataDestinations: { id: number; name: string }[]
}

function MigrationOverview({
  migration,
  runs,
  currentRuns,
  latestRun,
  latestError,
  scheduleInfo,
  dataSources,
  dataDestinations,
}: Props) {
  const { props } = usePage<{ csrfToken?: string }>()
  const { t, locale } = useI18n()
  const o = (key: string) => t(`migrations.overview.${key}`)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const reload = () =>
    router.reload({
      only: ['migration', 'runs', 'currentRuns', 'latestRun', 'latestError', 'scheduleInfo'],
    })
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) reload()
    }, 5000)
    return () => clearInterval(timer)
  }, [migration.id])
  const date = (value?: string | null) =>
    value ? new Date(value).toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-US') : '—'
  const duration = (run: Run) => {
    const seconds = Math.max(
      0,
      Math.round(
        ((run.finishedAt ? Date.parse(run.finishedAt) : Date.now()) - Date.parse(run.createdAt)) /
          1000
      )
    )
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  }
  const action = async (endpoint: string, body: Record<string, unknown>) => {
    if (busy) return
    setBusy(true)
    setActionError('')
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'X-CSRF-TOKEN': props.csrfToken || '',
        },
        body: JSON.stringify(body),
      })
      if (!response.ok) throw new Error(o('actionFailed'))
      toast.success(o(endpoint.endsWith('stop') ? 'stopped' : 'started'))
      reload()
    } catch (error) {
      const message = error instanceof Error ? error.message : o('actionFailed')
      setActionError(message)
      toast.error(message)
    } finally {
      setBusy(false)
    }
  }
  const configured = migration.fetchConfigs?.length > 0 && migration.saveMappings?.length > 0
  const status = currentRuns.length ? 'running' : latestRun?.status || 'never'
  const statusBadge = (value: string) => (
    <Badge
      variant={value === 'failed' ? 'destructive' : value === 'running' ? 'default' : 'secondary'}
    >
      {o(`status.${value}`)}
    </Badge>
  )
  const sourceIds = (migration.fetchConfigs || []).flatMap((config) =>
    'sourceId' in config.params ? [config.params.sourceId] : []
  )
  const sources = [
    ...new Set(
      sourceIds.map((id) => dataSources.find((source) => source.id === id)?.name || `#${id}`)
    ),
  ]
  const refreshKey = `${latestRun?.id}:${latestRun?.status}:${runs.meta.total}:${latestError?.id}`

  return (
    <>
      <Head title={`${migration.name} · ${o('title')}`} />
      <div className="min-w-0 px-4 lg:px-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <h1 className="break-words text-2xl font-semibold">{migration.name}</h1>
            <div className="flex flex-wrap items-center gap-2">
              {statusBadge(status)}
              <span className="text-sm text-muted-foreground">
                {o(migration.isActive ? 'enabled' : 'disabled')}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href={`/migrations/${migration.id}/edit`}>
                <Settings />
                {o('configure')}
              </Link>
            </Button>
            {currentRuns.length === 0 && (
              <Button
                disabled={busy || !configured}
                onClick={() => action('/migrations/run-by-id', { id: migration.id })}
              >
                <Play />
                {o('run')}
              </Button>
            )}
          </div>
        </div>
        {actionError && (
          <p role="alert" className="text-sm text-destructive">
            {actionError}
          </p>
        )}
        {!configured && (
          <Card>
            <CardHeader>
              <CardTitle>{o('incomplete')}</CardTitle>
              <CardDescription>{o('incompleteHint')}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild>
                <Link href={`/migrations/${migration.id}/edit`}>{o('configure')}</Link>
              </Button>
            </CardContent>
          </Card>
        )}
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardDescription>{o('lastRun')}</CardDescription>
              <CardTitle className="text-base">
                {latestRun ? date(latestRun.createdAt) : o('noRuns')}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              {latestRun ? `${o('duration')}: ${duration(latestRun)}` : o('runHint')}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardDescription>{o('nextRun')}</CardDescription>
              <CardTitle className="text-base">
                {scheduleInfo.nextRunAt
                  ? date(scheduleInfo.nextRunAt)
                  : o(scheduleInfo.enabled ? 'schedulerPending' : 'noSchedule')}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Link className="text-sm underline" href={`/cron?migrationId=${migration.id}`}>
                {o('schedule')}
              </Link>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardDescription>{o('rowsRead')}</CardDescription>
              <CardTitle>{latestRun?.metadata?.rowsRead ?? '—'}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">{o('lastRunCount')}</CardContent>
          </Card>
        </div>
        {currentRuns.map((run) => (
          <Card key={run.id}>
            <CardHeader>
              <CardTitle>
                {o('currentRun')} #{run.id}
              </CardTitle>
              <CardDescription>
                {o(`trigger.${run.trigger}`)} · {date(run.createdAt)} · {duration(run)}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {run.progress.length ? (
                run.progress.map((percent, index) => (
                  <div className="flex items-center gap-3" key={index}>
                    <Progress
                      aria-label={`${o('progress')} ${index + 1}`}
                      value={percent}
                      className="h-2"
                    />
                    <span className="text-sm">{Math.round(percent)}%</span>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">{o('preparing')}</p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm">
                  {o('rowsRead')}: {run.metadata?.rowsRead ?? '—'}
                </p>
                <Button
                  variant="destructive"
                  disabled={busy}
                  onClick={() =>
                    action('/migrations/stop', { migrationId: migration.id, trigger: run.trigger })
                  }
                >
                  <CircleStop />
                  {o('stop')}
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
        {latestError && (
          <Card className="border-destructive/50">
            <CardHeader>
              <CardTitle>
                {o('latestError')}
                {latestError.migrationRunId ? ` · #${latestError.migrationRunId}` : ''}
              </CardTitle>
              <CardDescription>{date(latestError.occurredAt)}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="whitespace-pre-wrap break-words text-sm text-destructive">
                {latestError.message}
              </p>
              <Link className="text-sm underline" href={`/errors/${latestError.id}`}>
                {o('errorDetails')}
              </Link>
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader>
            <CardTitle>{o('history')}</CardTitle>
            <CardDescription>{o('historyHint')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {runs.data.length ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{o('runId')}</TableHead>
                    <TableHead>{o('time')}</TableHead>
                    <TableHead>{o('duration')}</TableHead>
                    <TableHead>{o('result')}</TableHead>
                    <TableHead>{o('rowsRead')}</TableHead>
                    <TableHead>{o('details')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {runs.data.map((run) => (
                    <TableRow key={run.id}>
                      <TableCell>#{run.id}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {date(run.createdAt)}
                        <span className="block text-xs text-muted-foreground">
                          {o(`trigger.${run.trigger}`)}
                        </span>
                      </TableCell>
                      <TableCell>{duration(run)}</TableCell>
                      <TableCell>{statusBadge(run.status)}</TableCell>
                      <TableCell>{run.metadata?.rowsRead ?? '—'}</TableCell>
                      <TableCell className="whitespace-normal min-w-40 max-w-sm">
                        <details>
                          <summary className="cursor-pointer text-sm underline">
                            {o('details')}
                          </summary>
                          <div className="space-y-2 py-3 text-sm break-words">
                            <p>
                              {o('finished')}: {date(run.finishedAt)}
                            </p>
                            {run.metadata?.saveSummary && (
                              <div>
                                {o('written')}
                                {Object.entries(run.metadata.saveSummary).map(([id, count]) => (
                                  <p key={id}>
                                    {id}: {count}
                                  </p>
                                ))}
                              </div>
                            )}
                            {run.error && (
                              <p className="whitespace-pre-wrap text-destructive">{run.error}</p>
                            )}
                            {run.errorLogs?.map((error) => (
                              <Link
                                key={error.id}
                                className="block underline"
                                href={`/errors/${error.id}`}
                              >
                                {o('errorDetails')} #{error.id}
                              </Link>
                            ))}
                          </div>
                        </details>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="text-sm text-muted-foreground">{o('noRuns')}</p>
            )}
            {runs.meta.lastPage > 1 && (
              <nav
                aria-label={o('history')}
                className="flex flex-wrap items-center justify-between gap-3"
              >
                <Button asChild variant="outline" disabled={runs.meta.currentPage <= 1}>
                  <Link href={`?page=${Math.max(1, runs.meta.currentPage - 1)}`} preserveScroll>
                    {o('previous')}
                  </Link>
                </Button>
                <span className="text-sm">
                  {runs.meta.currentPage} / {runs.meta.lastPage}
                </span>
                <Button
                  asChild
                  variant="outline"
                  disabled={runs.meta.currentPage >= runs.meta.lastPage}
                >
                  <Link
                    href={`?page=${Math.min(runs.meta.lastPage, runs.meta.currentPage + 1)}`}
                    preserveScroll
                  >
                    {o('next')}
                  </Link>
                </Button>
              </nav>
            )}
          </CardContent>
        </Card>
        <MigrationActivity migrationId={migration.id} refreshKey={refreshKey} />
        <Card>
          <CardHeader>
            <CardTitle>{o('pipeline')}</CardTitle>
            <CardDescription>{o('savedConfig')}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="min-w-0 rounded-lg border p-4">
                <p className="mb-2 font-medium">{o('sources')}</p>
                <p className="break-words text-sm text-muted-foreground">
                  {sources.join(', ') || o('paramsOnly')}
                </p>
              </div>
              <div className="min-w-0 rounded-lg border p-4">
                <p className="mb-2 flex items-center gap-2 font-medium">
                  <ArrowRight className="size-4 shrink-0" />
                  {o('datasets')}
                </p>
                <ol className="list-inside list-decimal space-y-1 text-sm text-muted-foreground">
                  {migration.fetchConfigs.map((config) => (
                    <li className="break-words" key={config.id}>
                      {config.label || config.id} ·{' '}
                      {config.type === 'function'
                        ? t('functions.name')
                        : t(
                            `migrations.edit.datasetMenu.${{ sql: 'sql', sql_builder: 'sqlBuilder', merge: 'merge', modification: 'modification' }[config.type]}`
                          )}
                    </li>
                  ))}
                </ol>
              </div>
              <div className="min-w-0 rounded-lg border p-4">
                <p className="mb-2 font-medium">{o('destinations')}</p>
                <ul className="space-y-1 text-sm text-muted-foreground">
                  {migration.saveMappings.map((mapping) => (
                    <li className="break-words" key={mapping.id}>
                      {dataDestinations.find(
                        (destination) => destination.id === mapping.destinationId
                      )?.name || `#${mapping.destinationId}`}{' '}
                      → {mapping.table}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </CardContent>
        </Card>
        <p className="text-xs text-muted-foreground">{o('refreshHint')}</p>
      </div>
    </>
  )
}
MigrationOverview.layout = (page: React.ReactNode) => <RootLayout>{page}</RootLayout>
export default MigrationOverview
