import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import Migration from '#models/migration'
import CronSchedule from '#models/cron_schedule'
import User from '#models/user'
import { HttpClient } from '../helpers/http.js'
import CreateCronSchedules from '../../database/migrations/1795351000000_create_cron_schedules.js'
import { jsonConsume } from '../../app/helpers/json_column.js'

test.group('Cron jobs', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  test('CRUD supports several schedules per migration, validates config and cascades deletion', async ({
    assert,
  }) => {
    const user = await User.create({ email: 'jobs@example.test', password: 'password123' })
    const migration = await Migration.create({
      name: 'Import',
      createdBy: user.id,
      isActive: true,
      fetchConfigs: [],
      saveMappings: [],
      params: [],
    })
    const client = new HttpClient()
    assert.equal((await client.request('/cron')).status, 302)
    await client.login(user.email)
    const payload = {
      name: 'Morning',
      migrationId: migration.id,
      isActive: true,
      config: { type: 'time', time: '09:00', days: ['mo'] },
    }
    assert.equal((await client.request('/cron', 'POST', payload)).status, 302)
    assert.equal(
      (
        await client.request('/cron', 'POST', {
          ...payload,
          name: 'Evening',
          config: { ...payload.config, time: '18:00' },
        })
      ).status,
      302
    )
    const page = await client.request(`/cron?migrationId=${migration.id}`)
    assert.equal(page.data.component, 'cron/index')
    assert.lengthOf(page.data.props.schedules, 2)
    assert.equal(page.data.props.selectedMigrationId, migration.id)
    assert.equal(page.data.props.schedules[0].migration.name, 'Import')
    const first = await CronSchedule.firstOrFail()
    assert.equal(
      (await client.request(`/cron/${first.id}`, 'PUT', { ...payload, isActive: false })).status,
      303
    )
    await first.refresh()
    assert.isFalse(Boolean(first.isActive))
    for (const config of [
      null,
      { type: 'interval', count: 0, units: 'm' },
      { type: 'interval', count: 1.5, units: 's' },
      { type: 'time', time: '25:00', days: ['mo'] },
      { type: 'interval-time', timeUnits: -1, timeStart: '00:00', timeEnd: '01:00', days: [] },
      { type: 'time', time: '12:00', days: ['bad'] },
    ]) {
      const result = await client.request('/cron', 'POST', { ...payload, config })
      assert.equal(result.status, 422, JSON.stringify(config))
      assert.isNotEmpty(result.data.props.errors)
    }
    const missing = await client.request('/cron', 'POST', { ...payload, migrationId: 999999 })
    assert.equal(missing.status, 422)
    assert.isNotEmpty(missing.data.props.errors)
    assert.lengthOf(await CronSchedule.all(), 2)
    assert.equal((await client.request(`/cron/${first.id}`, 'DELETE')).status, 303)
    assert.lengthOf(await CronSchedule.all(), 1)
    await client.request('/migrations', 'DELETE', { ids: [migration.id] })
    assert.lengthOf(await CronSchedule.all(), 0)
  })
  test('schema migration preserves legacy schedules including disabled migrations', async ({
    assert,
  }) => {
    await db.connection().schema.dropTable('cron_schedules')
    const user = await User.create({ email: 'legacy-cron@example.test', password: 'password123' })
    const config = { type: 'interval', count: 3, units: 'h' }
    const migration = await Migration.create({
      name: 'Legacy',
      createdBy: user.id,
      isActive: false,
      cronExpression: config as any,
      fetchConfigs: [],
      saveMappings: [],
    })
    await Migration.create({
      name: 'No cron',
      createdBy: user.id,
      isActive: true,
      cronExpression: null,
      fetchConfigs: [],
      saveMappings: [],
    })
    await new CreateCronSchedules(db.connection(), 'cron').execUp()
    const jobs = await CronSchedule.all()
    assert.lengthOf(jobs, 1)
    assert.equal(jobs[0].migrationId, migration.id)
    assert.deepEqual(jobs[0].config, config)
    jobs[0].config = { type: 'time', time: '13:00', days: [] }
    await jobs[0].save()
    await new CreateCronSchedules(db.connection(), 'cron').execDown()
    const row = await db.from('migrations').where('id', migration.id).firstOrFail()
    assert.deepEqual(jsonConsume(row.cron_expression), jobs[0].config)
  })
})
