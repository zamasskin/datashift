import { useEffect, useState } from 'react'
import { DashboardAreaChart } from '~/components/charts/area-chart'
import { useI18n } from '~/hooks/useI18nLocal'
export function MigrationActivity({
  migrationId,
  refreshKey,
}: {
  migrationId: number
  refreshKey: string
}) {
  const { t } = useI18n()
  const metrics = useMigrationMetrics(migrationId, refreshKey)
  return (
    <DashboardAreaChart
      title={t('migrations.edit.metrics.title')}
      hint={t('migrations.edit.metrics.hint')}
      badge={t('migrations.edit.metrics.badge')}
      dataRuns={metrics.runs}
      dataErrors={metrics.errors}
      dataSuccess={metrics.runsSuccess}
      dataCanceled={metrics.runsCanceled}
    />
  )
}
function useMigrationMetrics(migrationId: number, refreshKey: string) {
  const [runs, setRuns] = useState<Array<{ date: string; value: number }>>([])
  const [errors, setErrors] = useState<Array<{ date: string; value: number }>>([])
  const [runsSuccess, setRunsSuccess] = useState<Array<{ date: string; value: number }>>([])
  const [runsCanceled, setRunsCanceled] = useState<Array<{ date: string; value: number }>>([])
  useEffect(() => {
    let aborted = false
    ;(async () => {
      try {
        const res = await fetch(`/metrics/migration/${migrationId}?days=30`, {
          credentials: 'same-origin',
          headers: { 'accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        })
        if (!res.ok) return
        const json = await res.json()
        const runsRaw = json?.series?.migrationRuns
        const errorsRaw = json?.series?.errors
        const runsSuccessRaw = json?.series?.runsSuccess
        const runsCanceledRaw = json?.series?.runsCanceled
        const toPoints = (raw: any): Array<{ date: string; value: number }> =>
          Array.isArray(raw)
            ? raw
            : Object.entries(raw ?? {}).map(([date, value]) => ({
                date,
                value: Number(value) || 0,
              }))
        if (!aborted) {
          setRuns(toPoints(runsRaw))
          setErrors(toPoints(errorsRaw))
          setRunsSuccess(toPoints(runsSuccessRaw))
          setRunsCanceled(toPoints(runsCanceledRaw))
        }
      } catch {}
    })()
    return () => {
      aborted = true
    }
  }, [migrationId, refreshKey])
  return { runs, errors, runsSuccess, runsCanceled }
}
