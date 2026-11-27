import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import User from '#models/user'
import Migration from '#models/migration'
import { DateTime } from 'luxon'
import DataSource from '#models/data_source'
import MigrationRun from '#models/migration_run'
import ErrorLog from '#models/error_log'
import EventLog from '#models/event'
import SqlService from '#services/sql_service'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import File from '#models/file'
import app from '@adonisjs/core/services/app'
import { access } from 'node:fs/promises'
import { rejects } from 'node:assert/strict'
import { HttpClient } from '../helpers/http.js'

test.group('HTTP application', (group) => {
  let client: HttpClient
  let admin: User
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(async () => {
    client = new HttpClient()
    admin = await User.create({
      email: 'admin@example.test',
      password: 'password123',
      role: 'admin',
    })
  })
  test('login renders and password never appears in shared user data', async ({ assert }) => {
    const login = await client.request('/login')
    assert.equal(login.status, 200)
    assert.equal(login.data.component, 'login')
    assert.isString(login.data.props.csrfToken)
    await client.login(admin.email)
    const home = await client.request('/')
    assert.equal(home.status, 200)
    assert.equal(home.data.props.user.email, admin.email)
    assert.notProperty(home.data.props.user, 'password')
  })
  for (const body of [
    {},
    { email: 'admin@example.test' },
    { email: 'admin@example.test', password: 'wrong' },
  ]) {
    test(`invalid login ${JSON.stringify(body)}`, async ({ assert }) => {
      await client.request('/login')
      const result = await client.request('/login', 'POST', body)
      assert.equal(result.status, 422)
      assert.isString(result.data.props.errors.login)
      const home = await client.request('/')
      assert.equal(home.status, 302)
      assert.equal(home.headers.get('location'), '/login')
    })
  }
  test('CSRF protection rejects a POST with no token', async ({ assert }) => {
    await client.request('/login')
    const result = await client.request(
      '/login',
      'POST',
      { email: admin.email, password: 'password123' },
      { csrf: false }
    )
    assert.equal(result.status, 302)
    assert.equal((await client.request('/')).headers.get('location'), '/login')
  })
  for (const path of [
    '/',
    '/sources',
    '/datasets',
    '/migrations',
    '/settings',
    '/profile',
    '/errors',
    '/search',
    '/metrics/dashboard',
    '/stream',
  ]) {
    test(`guest is redirected from ${path}`, async ({ assert }) => {
      const result = await client.request(path)
      assert.equal(result.status, 302)
      assert.equal(result.headers.get('location'), '/login')
    })
  }
  for (const [path, component] of [
    ['/', 'home'],
    ['/sources', 'sources/index'],
    ['/datasets', 'datasets/index'],
    ['/migrations', 'migrations/home'],
    ['/settings', 'admin/settings'],
    ['/profile', 'profile'],
    ['/errors', 'errors/index'],
    ['/terms', 'public/terms'],
    ['/privacy', 'public/privacy'],
  ]) {
    test(`authenticated page ${path}`, async ({ assert }) => {
      await client.login(admin.email)
      const result = await client.request(path)
      assert.equal(result.status, 200)
      assert.equal(result.data.component, component)
    })
  }
  test('logout clears authentication and login rejects an authenticated guest', async ({
    assert,
  }) => {
    await client.login(admin.email)
    assert.equal((await client.request('/login')).headers.get('location'), '/')
    assert.equal((await client.request('/logout', 'POST')).headers.get('location'), '/login')
    assert.equal((await client.request('/')).headers.get('location'), '/login')
  })
  test('regular users cannot manage users', async ({ assert }) => {
    const user = await User.create({
      email: 'regular@example.test',
      password: 'password123',
      role: 'user',
    })
    await client.login(user.email)
    for (const [path, method, body] of [
      ['/users', 'POST', { email: 'new@example.test', password: 'password123' }],
      [`/users/${admin.id}`, 'PUT', { role: 'user' }],
      ['/users', 'DELETE', { id: admin.id }],
    ] as const) {
      assert.equal((await client.request(path, method, body)).status, 403)
    }
    await admin.refresh()
    assert.equal(admin.role, 'admin')
    assert.lengthOf(await User.all(), 2)
  })
  test('admin creates, updates and deletes users', async ({ assert }) => {
    await client.login(admin.email)
    assert.equal(
      (
        await client.request('/users', 'POST', {
          email: 'new@example.test',
          password: 'password123',
          fullName: ' New ',
        })
      ).status,
      302
    )
    const user = await User.findByOrFail('email', 'new@example.test')
    assert.equal(user.fullName, 'New')
    assert.equal(user.role, 'user')
    assert.notEqual(user.password, 'password123')
    assert.equal(
      (await client.request(`/users/${user.id}`, 'PUT', { fullName: 'Updated', role: 'admin' }))
        .status,
      303
    )
    await user.refresh()
    assert.equal(user.role, 'admin')
    assert.equal((await client.request('/users', 'DELETE', { id: user.id })).status, 303)
    assert.isNull(await User.find(user.id))
  })
  test('user deletion validates id and missing user', async ({ assert }) => {
    await client.login(admin.email)
    assert.equal((await client.request('/users', 'DELETE', {})).status, 400)
    assert.equal((await client.request('/users', 'DELETE', { id: 99999 })).status, 404)
  })
  test('search handles empty input and finds case insensitive names', async ({ assert }) => {
    await client.login(admin.email)
    assert.deepEqual((await client.request('/search?q=')).data, {
      migrations: [],
      dataSources: [],
      errors: [],
    })
    const m = await Migration.create({
      name: 'Customer Import',
      createdBy: admin.id,
      isActive: true,
    })
    await DataSource.create({ name: 'CUSTOMER DB', type: 'mysql', config: {}, userId: admin.id })
    const result = await client.request('/search?q=customer&limit=1')
    assert.equal(result.data.migrations[0].id, m.id)
    assert.lengthOf(result.data.dataSources, 1)
  })
  test('metrics return bounded daily series and handle invalid migration id', async ({
    assert,
  }) => {
    await client.login(admin.email)
    const result = await client.request('/metrics/dashboard?days=1')
    assert.equal(result.status, 200)
    assert.equal(result.data.range.days, 7)
    assert.lengthOf(result.data.series.migrationRuns, 7)
    assert.isTrue(result.data.series.migrationRuns.every((x: any) => x.value === 0))
    const invalid = await client.request('/metrics/migration/invalid?days=100')
    assert.equal(invalid.data.range.days, 90)
    assert.deepEqual(invalid.data.series.migrationRuns, {})
  })
  test('SQL endpoints reject absent sources and required table', async ({ assert }) => {
    await client.login(admin.email)
    assert.equal((await client.request('/sql/tables', 'POST', { dataSourceId: -1 })).status, 404)
    assert.equal((await client.request('/sql/columns', 'POST', { dataSourceId: -1 })).status, 422)
    assert.equal(
      (await client.request('/sql/columns', 'POST', { dataSourceId: -1, table: 'x' })).status,
      404
    )
    assert.equal(
      (await client.request('/datasets/test-sql', 'POST', { dataSourceId: -1, sql: 'SELECT 1' }))
        .status,
      404
    )
  })
  test('setup is forbidden once users exist', async ({ assert }) => {
    await client.request('/login')
    assert.equal(
      (
        await client.request('/setup', 'POST', {
          email: 'other@example.test',
          password: 'password123',
        })
      ).status,
      403
    )
    assert.lengthOf(await User.all(), 1)
  })
  test('first-user setup creates and authenticates admin', async ({ assert }) => {
    await admin.delete()
    assert.equal((await client.request('/login')).headers.get('location'), '/setup')
    const page = await client.request('/setup')
    assert.equal(page.data.component, 'setup/index')
    const result = await client.request('/setup', 'POST', {
      email: 'first@example.test',
      password: 'password123',
    })
    assert.equal(result.status, 302)
    const user = await User.findByOrFail('email', 'first@example.test')
    assert.equal(user.role, 'admin')
    assert.equal((await client.request('/')).data.props.user.id, user.id)
  })
  test('locale changes persist supported locale and fall back for unknown code', async ({
    assert,
  }) => {
    await client.request('/login')
    assert.equal((await client.request('/settings/locale', 'POST', { code: 'en' })).status, 302)
    assert.equal((await client.request('/login')).data.props.locale, 'en')
    await client.request('/settings/locale', 'POST', { code: 'unknown' })
    assert.isString((await client.request('/login')).data.props.locale)
  })
  test('migration overview scopes and paginates history, errors and live runs', async ({
    assert,
  }) => {
    await client.login(admin.email)
    const create = await client.request('/migrations', 'POST', { name: 'Overview fixture' })
    const migration = await Migration.firstOrFail()
    assert.equal(create.headers.get('location'), `/migrations/${migration.id}/edit`)
    const other = await Migration.create({
      name: 'Other migration',
      createdBy: admin.id,
      isActive: false,
      fetchConfigs: [],
      saveMappings: [],
      params: [],
    })
    await MigrationRun.create({
      migrationId: other.id,
      trigger: 'manual',
      status: 'failed',
      progress: [],
      error: 'Other error',
      metadata: {},
    })
    for (let i = 0; i < 11; i++)
      await MigrationRun.create({
        migrationId: migration.id,
        trigger: 'manual',
        status: 'success',
        progress: [100],
        metadata: { rowsRead: i },
        finishedAt: DateTime.now(),
      })
    const live = await MigrationRun.create({
      migrationId: migration.id,
      trigger: 'manual',
      status: 'running',
      progress: [25],
      metadata: { rowsRead: 3 },
    })
    const error = await ErrorLog.create({
      uuid: randomUUID(),
      migrationId: migration.id,
      migrationRunId: live.id,
      severity: 'error',
      message: 'Scoped error',
      status: 'open',
      occurredAt: DateTime.now(),
    })
    const overview = await client.request(`/migrations/${migration.id}`)
    assert.equal(overview.data.component, 'migrations/show')
    const props = overview.data.props
    assert.lengthOf(props.runs.data, 10)
    assert.equal(props.runs.meta.total, 12)
    assert.equal(props.latestRun.id, live.id)
    assert.equal(props.currentRuns[0].progress[0], 25)
    assert.equal(props.latestError.id, error.id)
    assert.equal(props.runs.data[0].errorLogs[0].id, error.id)
    assert.isFalse(props.scheduleInfo.enabled)
    const older = await client.request(`/migrations/${migration.id}?page=2`)
    assert.lengthOf(older.data.props.runs.data, 2)
    assert.equal(older.data.props.latestRun.id, live.id)
    assert.isTrue(older.data.props.runs.data.every((run: any) => run.migrationId === migration.id))
    const edit = await client.request(`/migrations/${migration.id}/edit`)
    assert.equal(edit.data.component, 'migrations/edit')
    assert.isArray(edit.data.props.dataSources)
    assert.equal((await client.request('/migrations/9999999')).status, 404)
  })
  test('dataset display labels persist without changing stable dependency ids', async ({
    assert,
  }) => {
    await client.login(admin.email)
    await client.request('/migrations', 'POST', { name: 'Labels fixture' })
    const migration = await Migration.firstOrFail()
    await client.request(`/migrations/${migration.id}`, 'PUT', {
      name: migration.name,
      isActive: false,
      params: [],
      saveMappings: [],
      fetchConfigs: [
        {
          id: 'products',
          label: 'Товары',
          type: 'sql',
          params: { sourceId: 1, query: 'SELECT 1' },
        },
        {
          id: 'lookup',
          type: 'sql',
          inputDatasetId: 'products',
          params: { sourceId: 1, query: 'SELECT 1' },
        },
      ],
    })
    await migration.refresh()
    assert.equal(migration.fetchConfigs[0].label, 'Товары')
    assert.equal(migration.fetchConfigs[0].id, 'products')
    assert.equal(migration.fetchConfigs[1].inputDatasetId, 'products')
  })
  test('migration CRUD persists configuration and rejects invalid ids', async ({ assert }) => {
    await client.login(admin.email)
    assert.equal((await client.request('/migrations', 'POST', {})).status, 422)
    assert.equal((await client.request('/migrations', 'POST', { name: 'Import' })).status, 302)
    const migration = await Migration.firstOrFail()
    assert.equal(migration.createdBy, admin.id)
    assert.equal(
      (await client.request(`/migrations/${migration.id}`)).data.component,
      'migrations/show'
    )
    const config = {
      name: 'Updated import',
      isActive: false,
      fetchConfigs: [],
      saveMappings: [],
      params: [],
    }
    assert.equal((await client.request(`/migrations/${migration.id}`, 'PUT', config)).status, 303)
    await migration.refresh()
    assert.equal(migration.name, 'Updated import')
    assert.isNull(migration.cronExpression)
    const mapping = {
      id: 'save',
      destinationId: 1,
      table: 'items',
      strategy: 'upsert',
      savedMapping: [{ tableColumn: 'name', resultColumn: 'name' }],
      updateOn: [{ tableColumn: 'id', aliasColumn: 'id', operator: '=' }],
      updateColumns: ['name'],
    }
    assert.equal(
      (
        await client.request(`/migrations/${migration.id}`, 'PUT', {
          ...config,
          saveMappings: [mapping],
        })
      ).status,
      303
    )
    await migration.refresh()
    assert.deepEqual(migration.saveMappings, [mapping])
    for (const invalid of [
      { strategy: 'invalid' },
      { updateColumns: [] },
      { updateColumns: ['missing'] },
      { updateOn: [] },
    ]) {
      const result = await client.request(`/migrations/${migration.id}`, 'PUT', {
        ...config,
        saveMappings: [{ ...mapping, ...invalid }],
      })
      assert.isNotEmpty(result.data.props.errors)
      await migration.refresh()
      assert.deepEqual(migration.saveMappings, [mapping])
    }
    assert.equal((await client.request('/migrations/invalid', 'PUT', config)).status, 404)
    assert.equal((await client.request('/migrations/999999', 'PUT', config)).status, 404)
    assert.equal((await client.request('/migrations', 'DELETE', { ids: [999999] })).status, 422)
    assert.equal(
      (await client.request('/migrations', 'DELETE', { ids: [migration.id, migration.id] })).status,
      303
    )
    assert.isNull(await Migration.find(migration.id))
  })
  test('migration preview evaluates parameters and reports validation errors', async ({
    assert,
  }) => {
    await client.login(admin.email)
    const preview = await client.request('/migrations/fetch-config-test', 'POST', {
      fetchConfigs: [],
      params: [{ key: 'zero', type: 'number', value: 0 }],
    })
    assert.deepEqual(preview.data, [{ dataType: 'params', data: { zero: 0 } }])
    const invalid = await client.request('/migrations/fetch-config-test', 'POST', {
      fetchConfigs: [{ type: 'invalid' }],
      params: [],
    })
    assert.property(invalid.data, 'error')
  })
  test('function configuration and indexed JSON paths survive save and preview', async ({
    assert,
  }) => {
    await client.login(admin.email)
    await client.request('/migrations', 'POST', { name: 'Function fixture' })
    const migration = await Migration.firstOrFail()
    const fetchConfigs = [
      {
        id: 'first',
        type: 'function',
        label: 'First block',
        params: {
          code: `export async function main() { return { groups: [{ '': [{ id: 1 }] }] }; }`,
          entrypoint: 'main',
        },
      },
      {
        id: 'second',
        type: 'function',
        params: {
          code: `return { data: [{ id: getBlock('first').data.groups[0][''][0].id, name: getBlock('first').label }] };`,
        },
      },
      {
        id: 'joined',
        type: 'merge',
        params: {
          datasetLeftId: 'first',
          datasetRightId: 'second',
          leftArrayPath: ['groups', 0, ''],
          rightArrayPath: [],
          on: [{ tableColumn: 'id', aliasColumn: 'id', operator: '=' }],
        },
      },
    ]
    const saved = await client.request(`/migrations/${migration.id}`, 'PUT', {
      name: migration.name,
      isActive: false,
      params: [],
      saveMappings: [],
      fetchConfigs,
    })
    assert.equal(saved.status, 303, JSON.stringify(saved.data))
    await migration.refresh()
    assert.deepEqual(migration.fetchConfigs, fetchConfigs)
    const preview = await client.request('/migrations/fetch-config-test', 'POST', {
      fetchConfigs,
      params: [],
      includeResults: true,
    })
    assert.notProperty(preview.data, 'error')
    assert.deepEqual(preview.data.data.data, [
      { 'first.id': 1, 'second.id': 1, 'second.name': 'First block' },
    ])
    assert.equal(preview.data.results.first.block.label, 'First block')
    assert.deepEqual(Object.keys(preview.data.results), ['first', 'second', 'joined'])
    const broken = await client.request('/migrations/fetch-config-test', 'POST', {
      fetchConfigs: [{ id: 'f', type: 'function', params: { code: 'return {};' } }],
      params: [],
    })
    assert.include(broken.data.error, 'Function f:')
    const invalidPath = await client.request('/migrations/fetch-config-test', 'POST', {
      fetchConfigs: [
        ...fetchConfigs.slice(0, 2),
        { ...fetchConfigs[2], params: { ...fetchConfigs[2].params, leftArrayPath: [-1] } },
      ],
      params: [],
    })
    assert.property(invalidPath.data, 'error')
    const edit = await client.request(`/migrations/${migration.id}/edit`)
    assert.include(edit.data.props.functionModules, 'moment')
  })
  test('stop migration affects only selected trigger and reports absent runs', async ({
    assert,
  }) => {
    await client.login(admin.email)
    assert.equal((await client.request('/migrations/stop', 'POST', {})).status, 400)
    assert.equal(
      (await client.request('/migrations/stop', 'POST', { migrationId: 999 })).status,
      404
    )
    const migration = await Migration.create({ name: 'Stop', createdBy: admin.id })
    const run = await MigrationRun.create({
      migrationId: migration.id,
      status: 'running',
      trigger: 'manual',
      progress: [],
      metadata: {},
    })
    assert.equal(
      (
        await client.request('/migrations/stop', 'POST', {
          migrationId: migration.id,
          trigger: 'cron',
        })
      ).status,
      404
    )
    const stopped = await client.request('/migrations/stop', 'POST', { migrationId: migration.id })
    assert.isTrue(stopped.data.stopped)
    await run.refresh()
    assert.equal(run.status, 'canceled')
  })
  test('profile updates name and email without exposing password', async ({ assert }) => {
    await client.login(admin.email)
    assert.equal(
      (
        await client.request('/profile', 'PUT', {
          email: 'changed@example.test',
          fullName: ' Changed ',
        })
      ).status,
      303
    )
    await admin.refresh()
    assert.equal(admin.email, 'changed@example.test')
    assert.equal(admin.fullName, 'Changed')
    assert.notProperty((await client.request('/profile')).data.props.user, 'password')
    assert.equal((await client.request('/profile/avatar', 'POST', {})).status, 400)
  })
  test('admin refuses duplicate email and invalid user payloads', async ({ assert }) => {
    await client.login(admin.email)
    const result = await client.request('/users', 'POST', {
      email: admin.email,
      password: 'password123',
    })
    assert.property(result.data.props.errors, 'email')
    const invalid = await client.request('/users', 'POST', { email: 'invalid', password: 'short' })
    assert.equal(invalid.status, 422)
    assert.property(invalid.data.props, 'errors')
    assert.lengthOf(await User.all(), 1)
  })
  test('init token protects admin creation and makes it idempotent', async ({
    assert,
    cleanup,
  }) => {
    const previous = process.env.INIT_TOKEN
    process.env.INIT_TOKEN = 'test-init-secret'
    cleanup(() => {
      if (previous === undefined) delete process.env.INIT_TOKEN
      else process.env.INIT_TOKEN = previous
    })
    await client.request('/login')
    assert.equal((await client.request('/init/admin', 'POST', { token: 'wrong' })).status, 403)
    const body = { token: 'test-init-secret', email: 'init@example.test', password: 'password123' }
    assert.isTrue((await client.request('/init/admin', 'POST', body)).data.created)
    assert.isFalse((await client.request('/init/admin', 'POST', body)).data.created)
    assert.equal((await User.findByOrFail('email', body.email)).role, 'admin')
    assert.equal(
      (await client.request('/init/admin', 'POST', { token: 'test-init-secret', email: 'invalid' }))
        .status,
      422
    )
  })
  test('error details, filters and legacy endpoints', async ({ assert }) => {
    await client.login(admin.email)
    const error = await ErrorLog.create({
      uuid: randomUUID(),
      message: 'Test failure',
      severity: 'warning',
      status: 'open',
      context: { source: 'test' },
    })
    const result = await client.request(`/errors/${error.id}`)
    assert.equal(result.data.props.error.message, 'Test failure')
    assert.deepEqual(result.data.props.error.context, { source: 'test' })
    const filtered = await client.request('/errors?severity=warning&status=open&perPage=1')
    assert.equal(filtered.data.props.errors.data[0].id, error.id)
    for (const path of ['/errors/mark-read', '/errors/mute'])
      assert.deepEqual((await client.request(path, 'POST', {})).data, { updated: 0 })
    assert.equal((await client.request('/errors/latest')).data[0].id, error.id)
  })
  test('notifications can only be muted by their owner', async ({ assert }) => {
    await client.login(admin.email)
    const other = await User.create({ email: 'other@example.test', password: 'password123' })
    const own = await EventLog.create({
      userId: admin.id,
      type: 'notify',
      message: 'own',
      muted: false,
    })
    const foreign = await EventLog.create({
      userId: other.id,
      type: 'notify',
      message: 'foreign',
      muted: false,
    })
    assert.equal((await client.request('/events/mute', 'POST', {})).status, 400)
    assert.equal((await client.request('/events/mute', 'POST', { id: foreign.id })).data.updated, 0)
    assert.equal((await client.request('/events/mute', 'POST', { id: own.id })).data.updated, 1)
    await foreign.refresh()
    assert.isFalse(Boolean(foreign.muted))
    await EventLog.create({ userId: admin.id, type: 'notify', message: 'another', muted: false })
    assert.equal((await client.request('/events/clear', 'POST')).data.updated, 1)
  })
  test('SQLite source CRUD, schema endpoints and dataset query', async ({ assert, cleanup }) => {
    const dir = await mkdtemp(join(tmpdir(), 'datashift-http-'))
    cleanup(() => rm(dir, { recursive: true, force: true }))
    await client.login(admin.email)
    const config = { file: join(dir, 'source.db') }
    assert.equal(
      (await client.request('/sources', 'POST', { name: 'SQLite test', type: 'sqlite', config }))
        .status,
      302
    )
    const source = await DataSource.firstOrFail()
    const sql = new SqlService()
    await sql.executeSql('sqlite', config, 'CREATE TABLE sample (id INTEGER, name TEXT)')
    const tables = await client.request('/sql/tables', 'POST', { dataSourceId: source.id })
    assert.include(JSON.stringify(tables.data), 'sample')
    const columns = await client.request('/sql/columns', 'POST', {
      dataSourceId: source.id,
      table: ['sample'],
    })
    assert.include(JSON.stringify(columns.data), 'name')
    const query = await client.request('/datasets/test-sql', 'POST', {
      dataSourceId: source.id,
      sql: 'SELECT 1 AS id',
    })
    assert.deepEqual(query.data.rows, [{ id: 1 }])
    await sql.executeSql('sqlite', config, "INSERT INTO sample VALUES (1, 'One')")
    const preview = await client.request('/migrations/fetch-config-test', 'POST', {
      fetchConfigs: [
        { type: 'sql', id: 'raw', params: { sourceId: source.id, query: 'SELECT id FROM sample' } },
        {
          type: 'sql_builder',
          id: 'built',
          params: { sourceId: source.id, table: 'sample', selects: ['id', 'name'] },
        },
        {
          type: 'merge',
          id: 'joined',
          params: {
            datasetLeftId: 'raw',
            datasetRightId: 'built',
            on: [{ tableColumn: 'id', aliasColumn: 'id', operator: '=' }],
          },
        },
        {
          type: 'modification',
          id: 'final',
          params: {
            datasetId: 'joined',
            newColumns: [
              {
                name: 'total',
                value: { type: 'expression', value: 'params.amount + column["raw.id"]' },
              },
            ],
          },
        },
      ],
      params: [
        { key: 'amount', type: 'number', value: 2 },
        { key: 'label', type: 'string', value: 'test' },
        { key: 'flag', type: 'boolean', value: false },
        { key: 'day', type: 'date', value: { type: 'exact', date: '2026-01-01' } },
      ],
      pages: { raw: 1, built: 1, final: 1 },
    })
    assert.deepEqual(preview.data.data.data, [
      { 'raw.id': 1, 'built.id': 1, 'built.name': 'One', 'total': 3 },
    ])
    assert.equal(
      (
        await client.request('/sources', 'PUT', {
          id: source.id,
          name: 'Renamed source',
          type: 'sqlite',
          config,
        })
      ).status,
      303
    )
    await source.refresh()
    assert.equal(source.name, 'Renamed source')
    assert.equal((await client.request('/sources', 'DELETE', { ids: [source.id] })).status, 303)
    assert.isNull(await DataSource.find(source.id))
  })
  test('avatar upload rejects non-images and replaces previous file', async ({
    assert,
    cleanup,
  }) => {
    await client.login(admin.email)
    const files: string[] = []
    cleanup(async () => {
      for (const file of files) await rm(file, { force: true })
    })
    const invalid = new FormData()
    invalid.append('avatar', new Blob(['plain text'], { type: 'text/plain' }), 'invalid.txt')
    assert.equal((await client.request('/profile/avatar', 'POST', invalid)).status, 422)
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1cAAAAASUVORK5CYII=',
      'base64'
    )
    for (let i = 0; i < 2; i++) {
      const form = new FormData()
      form.append('avatar', new Blob([png], { type: 'image/png' }), 'avatar.png')
      assert.equal((await client.request('/profile/avatar', 'POST', form)).status, 302)
      await admin.refresh()
      const file = await File.findOrFail(admin.fileId!)
      files.push(app.publicPath(file.storageKey))
      await access(files.at(-1)!)
    }
    assert.lengthOf(await File.all(), 1)
    await rejects(() => access(files[0]), /ENOENT/)
  })
})
