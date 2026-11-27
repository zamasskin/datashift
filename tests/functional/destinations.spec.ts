import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import app from '@adonisjs/core/services/app'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rejects } from 'node:assert/strict'
import User from '#models/user'
import DataSource from '#models/data_source'
import DataDestination from '#models/data_destination'
import SqlService from '#services/sql_service'
import { HttpClient } from '../helpers/http.js'
import SplitDestinations from '../../database/migrations/1795350000000_split_data_destinations.js'
import { jsonConsume } from '../../app/helpers/json_column.js'

test.group('Separate sources and destinations', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('CRUD and schema lookup use independent entities; writes go to destination', async ({
    assert,
    cleanup,
  }) => {
    const dir = await mkdtemp(join(tmpdir(), 'datashift-destination-'))
    cleanup(() => rm(dir, { recursive: true, force: true }))
    const user = await User.create({
      email: 'dest@example.test',
      password: 'password123',
      role: 'admin',
    })
    const client = new HttpClient()
    await client.login(user.email)
    const source = await DataSource.create({
      id: 100,
      name: 'Read',
      type: 'sqlite',
      config: { file: join(dir, 'source.db') },
      userId: user.id,
    })
    const sql = new SqlService()
    await sql.executeSql('sqlite', source.config, 'CREATE TABLE input (name TEXT)')
    assert.equal(
      (
        await client.request('/destinations', 'POST', {
          name: 'Write',
          type: 'sqlite',
          config: { file: join(dir, 'target.db') },
        })
      ).status,
      302
    )
    const destination = await DataDestination.firstOrFail()
    // Same numeric ID must never cause a lookup in the wrong table.
    destination.id = source.id
    await db.from('data_destinations').update({ id: source.id })
    await sql.executeSql('sqlite', destination.config, 'CREATE TABLE output (name TEXT)')
    const page = await client.request('/destinations')
    assert.equal(page.data.component, 'destinations/index')
    assert.lengthOf(page.data.props.dataDestinations, 1)
    const tables = await client.request('/destinations/sql/tables', 'POST', {
      dataDestinationId: destination.id,
    })
    assert.deepEqual(tables.data.tables, ['output'])
    const columns = await client.request('/destinations/sql/columns', 'POST', {
      dataDestinationId: destination.id,
      table: 'output',
    })
    assert.include(JSON.stringify(columns.data), 'name')
    const sourceTables = await client.request('/sql/tables', 'POST', { dataSourceId: source.id })
    assert.deepEqual(sourceTables.data.tables, ['input'])
    assert.equal(
      await sql.applySaveMappingToRows(
        {
          destinationId: destination.id,
          table: 'output',
          savedMapping: [{ tableColumn: 'name', resultColumn: 'name' }],
        },
        [{ name: 'saved' }]
      ),
      1
    )
    assert.equal(await sql.countSql('sqlite', destination.config, 'SELECT * FROM output'), 1)
    assert.equal(
      (
        await client.request('/destinations', 'PUT', {
          id: destination.id,
          name: 'Updated target',
          type: 'sqlite',
          config: destination.config,
        })
      ).status,
      303
    )
    await source.refresh()
    assert.equal(source.name, 'Read')
    const invalid = await client.request('/destinations', 'POST', { name: 'x', type: 'invalid' })
    assert.isNotEmpty(invalid.data.props.errors)
    assert.lengthOf(await DataDestination.all(), 1)
    assert.equal(
      (await client.request('/destinations', 'DELETE', { ids: [destination.id] })).status,
      303
    )
    assert.isNotNull(await DataSource.find(source.id))
    await rejects(
      () =>
        sql.applySaveMappingToRows(
          {
            destinationId: source.id,
            table: 'input',
            savedMapping: [{ tableColumn: 'name', resultColumn: 'name' }],
          },
          [{ name: 'must fail' }]
        ),
      /DataDestination not found/
    )
  })

  test('deleting a source preserves a SQLite file still used by a destination', async ({
    assert,
    cleanup,
  }) => {
    const dir = await mkdtemp(app.makePath('data', 'datashift-shared-'))
    cleanup(() => rm(dir, { recursive: true, force: true }))
    const user = await User.create({
      email: 'shared@example.test',
      password: 'password123',
      role: 'admin',
    })
    const config = { file: join(dir, 'shared.db') }
    const source = await DataSource.create({
      name: 'Source',
      type: 'sqlite',
      config,
      userId: user.id,
    })
    const destination = await DataDestination.create({
      name: 'Destination',
      type: 'sqlite',
      config,
      userId: user.id,
    })
    const sql = new SqlService()
    await sql.executeSql('sqlite', config, 'CREATE TABLE retained (id INTEGER)')
    const client = new HttpClient()
    await client.login(user.email)
    await client.request('/sources', 'DELETE', { ids: [source.id] })
    assert.isNotNull(await DataDestination.find(destination.id))
    assert.equal(await sql.countSql('sqlite', config, 'SELECT * FROM retained'), 0)
  })

  test('migration preserves legacy IDs, credentials and read config; rollback preserves edited targets', async ({
    assert,
  }) => {
    // DDL and data changes are rolled back by the surrounding SQLite transaction.
    await db.connection().schema.dropTable('data_destinations')
    const user = await User.create({
      email: 'legacy@example.test',
      password: 'password123',
      role: 'admin',
    })
    const source = await DataSource.create({
      name: 'Legacy',
      type: 'mysql',
      config: { host: 'localhost', password: 'secret' },
      userId: user.id,
    })
    const fetchConfigs = [
      { id: 'read', type: 'sql', params: { sourceId: source.id, query: 'SELECT 1' } },
    ]
    const [id] = await db.table('migrations').insert({
      name: 'Legacy task',
      created_by: user.id,
      fetch_configs: JSON.stringify(fetchConfigs),
      save_mappings: JSON.stringify([
        { id: 'write', sourceId: source.id, table: 'items', savedMapping: [], updateOn: [] },
      ]),
    })
    await new SplitDestinations(db.connection(), 'split').execUp()
    const target = await DataDestination.findOrFail(source.id)
    assert.deepEqual(target.config, source.config)
    let row = await db.from('migrations').where('id', id).firstOrFail()
    assert.deepEqual(jsonConsume(row.fetch_configs), fetchConfigs)
    assert.equal(jsonConsume(row.save_mappings)[0].destinationId, source.id)
    assert.notProperty(jsonConsume(row.save_mappings)[0], 'sourceId')
    target.config = { host: 'new-host', password: 'changed' }
    await target.save()
    await new SplitDestinations(db.connection(), 'split').execDown()
    row = await db.from('migrations').where('id', id).firstOrFail()
    const restored = await DataSource.findOrFail(jsonConsume(row.save_mappings)[0].sourceId)
    assert.deepEqual(restored.config, target.config)
    await source.refresh()
    assert.equal(source.config.password, 'secret')
  })
})
