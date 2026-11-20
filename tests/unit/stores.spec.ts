import { test } from '@japa/runner'
import { useNotifications } from '../../inertia/store/notifications.js'
import { useMigrationRuns } from '../../inertia/store/migrations.js'

test('notification store deduplicates, prepends, patches, removes and clears', ({
  assert,
  cleanup,
}) => {
  cleanup(() => useNotifications.getState().clear())
  const store = useNotifications.getState()
  store.setItems([
    { id: 1, message: 'old' },
    { id: 1, message: 'new' },
  ])
  assert.deepEqual(useNotifications.getState().items, [{ id: 1, message: 'new' }])
  store.addItem({ id: 1, message: 'ignored' })
  store.addItem({ id: 2, message: 'second' })
  store.updateItem(1, { muted: true })
  store.updateItem(99, { muted: true })
  assert.deepEqual(useNotifications.getState().items, [
    { id: 2, message: 'second' },
    { id: 1, message: 'new', muted: true },
  ])
  store.removeItem(1)
  assert.deepEqual(
    useNotifications.getState().items.map((x) => x.id),
    [2]
  )
  store.clear()
  assert.deepEqual(useNotifications.getState().items, [])
})
test('migration store updates running jobs and removes terminal jobs', ({ assert, cleanup }) => {
  cleanup(() => useMigrationRuns.getState().setRunnings([]))
  const store = useMigrationRuns.getState()
  store.setRunnings([])
  store.changeRunning({ id: 1, status: 'running', progress: [0] } as any)
  store.changeRunning({ id: 2, status: 'running' } as any)
  const previous = useMigrationRuns.getState().runnings
  store.changeRunning({ id: 1, status: 'running', progress: [50] } as any)
  assert.deepEqual(useMigrationRuns.getState().runnings[0].progress, [50])
  assert.deepEqual(previous[0].progress, [0])
  for (const status of ['success', 'failed', 'canceled']) {
    store.changeRunning({ id: 1, status } as any)
    assert.deepEqual(
      useMigrationRuns.getState().runnings.map((x) => x.id),
      [2]
    )
  }
})
