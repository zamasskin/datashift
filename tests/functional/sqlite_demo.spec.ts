import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import ace from '@adonisjs/core/services/ace'
import app from '@adonisjs/core/services/app'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import User from '#models/user'
import DataSource from '#models/data_source'
import DataDestination from '#models/data_destination'
import Migration from '#models/migration'
import SqlService from '#services/sql_service'
import MigrationRunnerService from '#services/migration_runner_service'
import SqliteDemoService from '#services/sqlite_demo_service'
import DemoSqlite from '../../commands/demo_sqlite.js'

test.group('SQLite demo migration', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('seed and repeatable transfer preserve separate files and edited rows', async ({
    assert,
    cleanup,
  }) => {
    const directory = await mkdtemp(join(tmpdir(), 'datashift-demo-'))
    cleanup(() => rm(directory, { recursive: true, force: true }))
    const user = await User.create({
      email: 'demo@example.test',
      password: 'password123',
      role: 'admin',
    })
    const demo = new SqliteDemoService(directory)
    const { source, destination, migration } = await demo.seed(user.id)
    const sql = new SqlService()
    assert.notEqual(source.config.file, destination.config.file)
    assert.isFalse(migration.isActive)
    assert.equal(await sql.countSql('sqlite', source.config, 'SELECT * FROM products'), 5)
    assert.equal(await sql.countSql('sqlite', destination.config, 'SELECT * FROM products_copy'), 0)
    const runner = new MigrationRunnerService()
    for (let i = 0; i < 2; i++) {
      assert.isTrue((await runner.runById(migration.id, 'manual'))?.ok)
      assert.equal(
        await sql.countSql('sqlite', destination.config, 'SELECT * FROM products_copy'),
        5
      )
    }
    await sql.executeSql('sqlite', source.config, 'UPDATE products SET name = ? WHERE id = 1', [
      'Updated',
    ])
    assert.equal((await demo.seed(user.id)).migration.id, migration.id)
    assert.lengthOf(await DataSource.all(), 1)
    assert.lengthOf(await DataDestination.all(), 1)
    assert.lengthOf(await Migration.all(), 1)
    assert.isTrue((await runner.runById(migration.id, 'manual'))?.ok)
    const input = await sql.executeSql(
      'sqlite',
      source.config,
      'SELECT * FROM products ORDER BY id'
    )
    const output = await sql.executeSql(
      'sqlite',
      destination.config,
      'SELECT * FROM products_copy ORDER BY id'
    )
    assert.equal(input.rows[0].name, 'Updated')
    assert.deepEqual(output.rows, input.rows)
  })

  test('CLI command seeds and verifies for an existing user', async ({ assert, cleanup }) => {
    const user = await User.create({
      email: 'demo-cli@example.test',
      password: 'password123',
      role: 'admin',
    })
    cleanup(() =>
      rm(app.makePath('data', 'sqlite-demo', `user-${user.id}`), { recursive: true, force: true })
    )
    const command = await ace.create(DemoSqlite, [`--email=${user.email}`, '--verify'])
    await command.exec()
    assert.equal(command.exitCode, 0)
    assert.lengthOf(await Migration.all(), 1)
    const destination = await DataDestination.firstOrFail()
    assert.equal(
      await new SqlService().countSql('sqlite', destination.config, 'SELECT * FROM products_copy'),
      5
    )
  })
})
