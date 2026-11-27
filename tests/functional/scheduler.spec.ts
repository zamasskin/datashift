import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime, Settings } from 'luxon'
import CronSchedulerService from '#services/cron_scheduler_service'
import MigrationRunnerService from '#services/migration_runner_service'
import Migration from '#models/migration'
import MigrationRun from '#models/migration_run'
import User from '#models/user'
import CronSchedule from '#models/cron_schedule'

test.group('Scheduler', (group) => {
  let scheduler: CronSchedulerService
  let job: CronSchedule
  let migration: Migration
  let timers: { fn: () => Promise<void>; ms: number; kind: string }[]
  let runs: any[]
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(async () => {
    scheduler = new CronSchedulerService()
    timers = []
    runs = []
    const owner = await User.create({ email: 'cron@example.test', password: 'password123' })
    migration = await Migration.create({
      name: 'Cron',
      createdBy: owner.id,
      isActive: true,
      params: [],
      fetchConfigs: [],
      saveMappings: [],
    })
    job = await CronSchedule.create({
      name: 'Job',
      migrationId: migration.id,
      isActive: true,
      config: { type: 'interval', count: 2, units: 'm' },
    })
    const original = {
      setInterval,
      setTimeout,
      clearInterval,
      clearTimeout,
      run: MigrationRunnerService.prototype.runById,
      now: Settings.now,
      zone: Settings.defaultZone,
    }
    globalThis.setInterval = ((fn: any, ms: number) => {
      const timer = { fn, ms, kind: 'interval' }
      timers.push(timer)
      return timer
    }) as any
    globalThis.setTimeout = ((fn: any, ms: number, ...args: any[]) => {
      if (!new Error().stack?.includes('cron_scheduler_service'))
        return original.setTimeout(fn, ms, ...args)
      const timer = { fn, ms, kind: 'timeout' }
      timers.push(timer)
      return timer
    }) as any
    globalThis.clearInterval = ((timer: any) => {
      if (!timer?.fn) original.clearInterval(timer)
    }) as any
    globalThis.clearTimeout = ((timer: any) => {
      if (!timer?.fn) original.clearTimeout(timer)
    }) as any
    MigrationRunnerService.prototype.runById = async (id, trigger) => {
      runs.push([id, trigger])
      return { ok: true, summary: {} }
    }
    Settings.now = () => Date.parse('2026-11-20T12:00:00Z')
    Settings.defaultZone = 'UTC'
    return async () => {
      await scheduler.stop()
      Object.assign(globalThis, {
        setInterval: original.setInterval,
        setTimeout: original.setTimeout,
        clearInterval: original.clearInterval,
        clearTimeout: original.clearTimeout,
      })
      MigrationRunnerService.prototype.runById = original.run
      Settings.now = original.now
      Settings.defaultZone = original.zone
    }
  })
  test('overview next run follows actual interval phase and disappears when disabled', async ({
    assert,
  }) => {
    await scheduler.start()
    assert.equal(scheduler.getNextRunAt(job.id)?.toISO(), '2026-11-20T12:02:00.000Z')
    Settings.now = () => Date.parse('2026-11-20T12:03:00Z')
    assert.equal(scheduler.getNextRunAt(job.id)?.toISO(), '2026-11-20T12:04:00.000Z')
    job.isActive = false
    await job.save()
    await new Promise((resolve) => setTimeout(resolve, 30))
    assert.isNull(scheduler.getNextRunAt(job.id))
  })
  test('start is idempotent and schedules active migrations', async ({ assert }) => {
    await scheduler.start()
    await scheduler.start()
    assert.lengthOf(timers, 1)
    assert.equal(timers[0].ms, 120_000)
    await timers[0].fn()
    assert.deepEqual(runs, [[migration.id, 'cron']])
  })
  test('running cron jobs skip the next tick', async ({ assert }) => {
    await scheduler.start()
    await MigrationRun.create({
      migrationId: migration.id,
      status: 'running',
      trigger: 'cron',
      progress: [],
      metadata: {},
    })
    await timers[0].fn()
    assert.deepEqual(runs, [])
  })
  test('stop cancels only running cron jobs and allows restart', async ({ assert }) => {
    await scheduler.start()
    const cron = await MigrationRun.create({
      migrationId: migration.id,
      status: 'running',
      trigger: 'cron',
      progress: [],
      metadata: {},
    })
    const manual = await MigrationRun.create({
      migrationId: migration.id,
      status: 'running',
      trigger: 'manual',
      progress: [],
      metadata: {},
    })
    await scheduler.stop()
    await scheduler.stop()
    await cron.refresh()
    await manual.refresh()
    assert.equal(cron.status, 'canceled')
    assert.equal(manual.status, 'running')
    await scheduler.start()
    assert.lengthOf(timers, 2)
  })
  test('oversized intervals chain bounded timeouts before executing', async ({ assert }) => {
    job.config = { type: 'interval', count: 1000, units: 'h' }
    await job.save()
    await scheduler.start()
    assert.equal(timers[0].ms, 2_147_483_647)
    await timers[0].fn()
    assert.deepEqual(runs, [])
    assert.equal(timers[1].ms, 3_600_000_000 - 2_147_483_647)
    await timers[1].fn()
    assert.lengthOf(runs, 1)
    assert.equal(timers[2].ms, 2_147_483_647)
  })
  for (const [start, end, allowed] of [
    ['11:00', '13:00', true],
    ['13:00', '14:00', false],
    ['23:00', '02:00', false],
    ['12:00', '12:00', true],
  ] as const) {
    test(`time window ${start}-${end}`, async ({ assert }) => {
      job.config = {
        type: 'interval-time',
        timeUnits: 5,
        timeStart: start,
        timeEnd: end,
        days: ['fr'],
      }
      await job.save()
      await scheduler.start()
      await timers[0].fn()
      assert.lengthOf(runs, allowed ? 1 : 0)
    })
  }
  test('daily time schedules next allowed day and repeats once', async ({ assert }) => {
    job.config = { type: 'time', time: '11:00', days: ['mo'] }
    await job.save()
    await scheduler.start()
    assert.equal(timers[0].ms, DateTime.fromISO('2026-11-23T11:00:00Z').toMillis() - Settings.now())
    await timers[0].fn()
    assert.lengthOf(runs, 1)
    assert.lengthOf(timers, 2)
  })
  test('already running timed job schedules exactly one next occurrence', async ({ assert }) => {
    job.config = { type: 'time', time: '13:00', days: ['fr'] }
    await job.save()
    await scheduler.start()
    await MigrationRun.create({
      migrationId: migration.id,
      status: 'running',
      trigger: 'cron',
      progress: [],
      metadata: {},
    })
    await timers[0].fn()
    assert.deepEqual(runs, [])
    assert.lengthOf(timers, 2)
  })
  test('unchanged config preserves timer and disabled migration cancels it', async ({ assert }) => {
    await scheduler.start()
    migration.name = 'Renamed'
    await migration.save()
    assert.lengthOf(timers, 1)
    migration.isActive = false
    await migration.save()
    assert.equal(scheduler['timers'].size, 0)
    migration.isActive = true
    await migration.save()
    assert.lengthOf(timers, 2)
    await migration.delete()
    assert.equal(scheduler['timers'].size, 0)
  })
  test('multiple schedules run independently and updates only replace their own timer', async ({
    assert,
  }) => {
    const second = await CronSchedule.create({
      name: 'Second',
      migrationId: migration.id,
      isActive: true,
      config: { type: 'interval', count: 5, units: 'm' },
    })
    await scheduler.start()
    assert.equal(scheduler['timers'].size, 2)
    const firstTimer = scheduler['timers'].get(job.id)
    await Promise.all([timers[0].fn(), timers[1].fn()])
    assert.lengthOf(runs, 1)
    second.config = { type: 'interval', count: 10, units: 'm' }
    await second.save()
    assert.strictEqual(scheduler['timers'].get(job.id), firstTimer)
    await second.delete()
    assert.equal(scheduler['timers'].size, 1)
  })
  test('disabled job cancels a pending callback and cannot recreate its timer', async ({
    assert,
  }) => {
    job.config = { type: 'time', time: '13:00', days: [] }
    await job.save()
    await scheduler.start()
    const pending = timers[0]
    job.isActive = false
    await job.save()
    await pending.fn()
    assert.lengthOf(runs, 0)
    assert.equal(scheduler['timers'].size, 0)
  })
})
