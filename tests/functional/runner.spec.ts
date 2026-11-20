import { rejects } from 'node:assert/strict'
import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import Migration from '#models/migration'
import MigrationRun from '#models/migration_run'
import User from '#models/user'
import ErrorLog from '#models/error_log'
import EventLog from '#models/event'
import MigrationRunnerService from '#services/migration_runner_service'
import FetchConfigService from '#services/fetchсonfigs'
import SqlService from '#services/sql_service'
import { dataset } from '../helpers/datasets.js'

test.group('Migration runner', (group) => {
  let migration: Migration
  const runner = new MigrationRunnerService()
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(async () => {
    const owner = await User.create({
      email: 'owner@example.test',
      password: 'password123',
      role: 'admin',
    })
    migration = await Migration.create({
      name: 'Test',
      createdBy: owner.id,
      isActive: true,
      params: [],
      fetchConfigs: [],
      saveMappings: [],
    })
  })
  test('missing migration fails before creating a run', async ({ assert }) => {
    await rejects(() => runner.runById(-1), /Migration not found: -1/)
    assert.lengthOf(await MigrationRun.all(), 0)
  })
  test('duplicate trigger is rejected without creating another run', async ({ assert }) => {
    await MigrationRun.create({
      migrationId: migration.id,
      trigger: 'cron',
      status: 'running',
      progress: [],
      metadata: {},
    })
    await rejects(() => runner.runById(migration.id), /Migration is already running/)
    assert.lengthOf(await MigrationRun.all(), 1)
  })
  test('empty configs persist failed run, detailed error and owner notification', async ({
    assert,
  }) => {
    await rejects(() => runner.runById(migration.id, 'manual'), /Нет конфигураций/)
    const run = await MigrationRun.firstOrFail()
    assert.equal(run.status, 'failed')
    assert.equal(run.pid, process.pid)
    assert.isNotNull(run.finishedAt)
    assert.include(run.error!, 'Нет конфигураций')
    const error = await ErrorLog.firstOrFail()
    assert.equal(error.migrationRunId, run.id)
    assert.equal(error.source, 'runner')
    assert.match(error.stackHash!, /^[a-f0-9]{40}$/)
    const event = await EventLog.firstOrFail()
    assert.equal(event.userId, migration.createdBy)
    assert.equal(event.errorId, error.id)
  })
  function fakeFetch(cleanup: (fn: () => void) => void, callback?: () => Promise<void>) {
    const original = FetchConfigService.prototype.execute
    FetchConfigService.prototype.execute = async function* () {
      if (callback) await callback()
      yield {
        data: dataset('result', [{ id: 1 }]),
        meta: { params: {}, progressList: [100], suggestions: {} },
      }
    }
    cleanup(() => {
      FetchConfigService.prototype.execute = original
    })
  }
  test('successful run accumulates mapping totals and persists progress', async ({
    assert,
    cleanup,
  }) => {
    fakeFetch(cleanup)
    const original = SqlService.prototype.applySaveMappingToRows
    const calls: any[] = []
    SqlService.prototype.applySaveMappingToRows = async function (mapping, rows) {
      calls.push([mapping.id, rows])
      return rows.length
    }
    cleanup(() => {
      SqlService.prototype.applySaveMappingToRows = original
    })
    const result = await runner.run({
      id: migration.id,
      trigger: 'api',
      params: [],
      fetchConfigs: [{} as any],
      saveMappings: [{ id: 'a' }, { id: 'b' }] as any,
    })
    assert.deepEqual(result, { ok: true, summary: { a: 1, b: 1 } })
    assert.deepEqual(
      calls.map((c) => c[0]),
      ['a', 'b']
    )
    const run = await MigrationRun.firstOrFail()
    assert.equal(run.status, 'success')
    assert.deepEqual(run.progress, [100])
    assert.isNotNull(run.finishedAt)
  })
  test('canceled run stops before saving rows', async ({ assert, cleanup }) => {
    fakeFetch(cleanup, async () => {
      await MigrationRun.query().where('migrationId', migration.id).update({ status: 'canceled' })
    })
    const result = await runner.run({
      id: migration.id,
      trigger: 'api',
      params: [],
      fetchConfigs: [{} as any],
      saveMappings: [{ id: 'a' }] as any,
    })
    assert.deepEqual(result, { ok: false, cancelled: true, summary: {} })
    assert.isTrue((await MigrationRun.firstOrFail()).isCanceled())
  })
  test('mapping failure is persisted and rethrown', async ({ assert, cleanup }) => {
    fakeFetch(cleanup)
    const original = SqlService.prototype.applySaveMappingToRows
    SqlService.prototype.applySaveMappingToRows = async () => {
      throw new Error('write failed')
    }
    cleanup(() => {
      SqlService.prototype.applySaveMappingToRows = original
    })
    await rejects(
      () =>
        runner.run({
          id: migration.id,
          trigger: 'api',
          params: [],
          fetchConfigs: [{} as any],
          saveMappings: [{ id: 'a' }] as any,
        }),
      /write failed/
    )
    assert.equal((await MigrationRun.firstOrFail()).status, 'failed')
    assert.include((await ErrorLog.firstOrFail()).message!, 'write failed')
  })
})
