import { rejects } from 'node:assert/strict'
import { test } from '@japa/runner'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import testUtils from '@adonisjs/core/services/test_utils'
import SqlService from '#services/sql_service'
import DataSource from '#models/data_source'
import DataDestination from '#models/data_destination'
import User from '#models/user'
import SqlConfigService from '#services/sql_config_service'
import SqlBuilderConfigService from '#services/sql_builder_config_service'
import FetchConfigService from '#services/fetchсonfigs'
import { collect } from '../helpers/datasets.js'

test.group('SQL database integration', (group) => {
  let dir: string
  let source: DataSource
  let destination: DataDestination
  const sql = new SqlService()
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.setup(async () => {
    dir = await mkdtemp(join(tmpdir(), 'datashift-sql-'))
    const user = await User.create({
      email: 'sql@example.test',
      password: 'password123',
      role: 'admin',
    })
    source = await DataSource.create({
      name: 'test',
      type: 'sqlite',
      config: { file: join(dir, 'source.db') },
      userId: user.id,
    })
    destination = await DataDestination.create({
      name: 'target',
      type: source.type,
      config: source.config,
      userId: user.id,
    })
    await sql.executeSql(
      'sqlite',
      source.config,
      'CREATE TABLE items (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, amount INTEGER)'
    )
    for (const [name, amount] of [
      ["O'Reilly", 10],
      ['Beta', 20],
      ['Gamma', 30],
    ]) {
      await sql.executeSql(
        'sqlite',
        source.config,
        'INSERT INTO items (name, amount) VALUES (?, ?)',
        [name, amount] as any
      )
    }
    return () => rm(dir, { recursive: true, force: true })
  })

  test('executes bound parameters, normalizes semicolons and paginates', async ({ assert }) => {
    const result = await sql.executeSql(
      'sqlite',
      source.config,
      ' SELECT id, name FROM items ORDER BY id; ',
      [],
      1,
      1
    )
    assert.deepEqual(result, { rows: [{ id: 2, name: 'Beta' }], columns: ['id', 'name'] })
    assert.deepEqual(
      (
        await sql.executeSql('sqlite', source.config, 'SELECT name FROM items WHERE name=?', [
          "O'Reilly",
        ])
      ).rows,
      [{ name: "O'Reilly" }]
    )
    assert.equal(
      await sql.countSql('sqlite', source.config, 'SELECT * FROM items WHERE amount > ?;', ['10']),
      2
    )
    assert.equal(
      await sql.countSql('sqlite', source.config, 'SELECT * FROM items WHERE amount > 100'),
      0
    )
  })
  test('SQL failures propagate and allow subsequent queries', async ({ assert }) => {
    await rejects(
      () => sql.executeSql('sqlite', source.config, 'SELECT * FROM missing'),
      /no such table/
    )
    assert.equal(await sql.countSql('sqlite', source.config, 'SELECT * FROM items'), 3)
  })
  test('save mapping inserts, exposes ID and updates existing rows', async ({ assert }) => {
    const mapping = {
      id: 'save',
      destinationId: destination.id,
      table: 'items',
      savedMapping: [
        { tableColumn: 'name', resultColumn: 'label' },
        { tableColumn: 'amount', resultColumn: 'value' },
      ],
      updateOn: [{ tableColumn: 'id', aliasColumn: 'id', operator: '=' }],
    }
    const rows: Record<string, any>[] = [
      { id: 1, label: 'Updated', value: 11 },
      { id: 99, label: "New's", value: 42 },
    ]
    assert.equal(await sql.applySaveMappingToRows(mapping, rows), 2)
    assert.isUndefined(rows[0]['save.ID'])
    assert.equal(rows[1]['save.ID'], 4)
    assert.deepEqual(
      (
        await sql.executeSql(
          'sqlite',
          source.config,
          'SELECT * FROM items WHERE id IN (1, 4) ORDER BY id'
        )
      ).rows,
      [
        { id: 1, name: 'Updated', amount: 11 },
        { id: 4, name: "New's", amount: 42 },
      ]
    )
  })
  test('selected update columns preserve other fields while inserts use all mappings', async ({
    assert,
  }) => {
    const mapping = {
      destinationId: destination.id,
      table: 'items',
      strategy: 'upsert',
      savedMapping: [
        { tableColumn: 'name', resultColumn: 'label' },
        { tableColumn: 'amount', resultColumn: 'value' },
      ],
      updateColumns: ['amount'],
      updateOn: [{ tableColumn: 'id', aliasColumn: 'id', operator: '=' }],
    }
    const rows = [
      { id: 1, label: 'Ignored', value: 99 },
      { id: 99, label: 'New', value: 42 },
    ]
    assert.equal(await sql.applySaveMappingToRows(mapping, rows), 2)
    // Unchanged values must still match, without inserting a duplicate.
    assert.equal(await sql.applySaveMappingToRows(mapping, [rows[0]]), 1)
    assert.deepEqual(
      (await sql.executeSql('sqlite', source.config, 'SELECT * FROM items ORDER BY id')).rows,
      [
        { id: 1, name: "O'Reilly", amount: 99 },
        { id: 2, name: 'Beta', amount: 20 },
        { id: 3, name: 'Gamma', amount: 30 },
        { id: 4, name: 'New', amount: 42 },
      ]
    )
  })
  test('update only skips missing records; insert only ignores conditions', async ({ assert }) => {
    const mapping = {
      destinationId: destination.id,
      table: 'items',
      strategy: 'update',
      savedMapping: [{ tableColumn: 'name', resultColumn: 'name' }],
      updateOn: [{ tableColumn: 'id', aliasColumn: 'id', operator: '=' }],
    }
    const rows = [
      { id: 1, name: 'Updated' },
      { id: 99, name: 'Skipped' },
    ]
    assert.equal(await sql.applySaveMappingToRows(mapping, rows), 1)
    assert.equal(await sql.countSql('sqlite', source.config, 'SELECT * FROM items'), 3)
    assert.equal(await sql.applySaveMappingToRows({ ...mapping, strategy: 'insert' }, rows), 2)
    assert.equal(await sql.countSql('sqlite', source.config, 'SELECT * FROM items'), 5)
  })
  test('replace removes previous records, including for an empty result', async ({ assert }) => {
    const mapping = {
      destinationId: destination.id,
      table: 'items',
      strategy: 'replace',
      savedMapping: [{ tableColumn: 'name', resultColumn: 'name' }],
    }
    assert.equal(await sql.applySaveMappingToRows(mapping, [{ name: 'Replacement' }]), 1)
    assert.deepEqual(
      (await sql.executeSql('sqlite', source.config, 'SELECT name FROM items')).rows,
      [{ name: 'Replacement' }]
    )
    assert.equal(await sql.applySaveMappingToRows(mapping, []), 0)
    assert.equal(await sql.countSql('sqlite', source.config, 'SELECT * FROM items'), 0)
  })
  test('invalid strategies, conditions and field selections fail before writing', async ({
    assert,
  }) => {
    const mapping = {
      destinationId: destination.id,
      table: 'items',
      strategy: 'upsert',
      savedMapping: [{ tableColumn: 'name', resultColumn: 'name' }],
      updateOn: [{ tableColumn: 'id', aliasColumn: 'id', operator: '=' }],
    }
    for (const invalid of [
      { strategy: 'unknown' },
      { updateColumns: [] },
      { updateColumns: ['missing'] },
      { updateColumns: 'name' },
      { updateOn: [] },
      { strategy: 'update', updateOn: [] },
    ]) {
      await rejects(() =>
        sql.applySaveMappingToRows({ ...mapping, ...invalid }, [{ id: 1, name: 'Bad' }])
      )
    }
    assert.equal(await sql.countSql('sqlite', source.config, 'SELECT * FROM items'), 3)
  })
  test('save mapping without update rules always inserts and empty rows save zero', async ({
    assert,
  }) => {
    const mapping = {
      id: 'save',
      destinationId: destination.id,
      table: 'items',
      savedMapping: [{ tableColumn: 'name', resultColumn: 'name' }],
    }
    assert.equal(await sql.applySaveMappingToRows(mapping, []), 0)
    assert.equal(await sql.applySaveMappingToRows(mapping, [{ name: 'A' }, { name: 'A' }]), 2)
    assert.equal(await sql.countSql('sqlite', source.config, 'SELECT * FROM items'), 5)
  })
  test('save mapping SQL errors propagate', async () => {
    await rejects(
      () =>
        sql.applySaveMappingToRows(
          {
            destinationId: destination.id,
            table: 'missing',
            savedMapping: [{ tableColumn: 'name', resultColumn: 'name' }],
          },
          [{ name: 'A' }]
        ),
      /no such table/
    )
  })
  for (const kind of ['sql', 'sql_builder'] as const) {
    function config(extra = {}) {
      return {
        id: 'query',
        type: kind,
        params:
          kind === 'sql'
            ? { sourceId: source.id, query: 'SELECT * FROM items ORDER BY id' }
            : { sourceId: source.id, table: 'items', orders: [{ id: 'asc' }] },
        ...extra,
      } as any
    }
    const service = () =>
      kind === 'sql' ? new SqlConfigService(2) : new SqlBuilderConfigService(2)
    test(`${kind} streams all pages with progress`, async ({ assert }) => {
      const result = await collect(service().execute(config(), []))
      assert.deepEqual(
        result.map((r) => [r.data.length, r.progress, r.count]),
        [
          [2, 50, 2],
          [1, 100, 2],
        ]
      )
      assert.deepEqual(result[1].data, [{ id: 3, name: 'Gamma', amount: 30 }])
    })
    test(`${kind} explicit page returns correct offset`, async ({ assert }) => {
      const result = await collect(service().execute(config({ page: 2 }), []))
      assert.lengthOf(result, 1)
      if (result[0].dataType !== 'array_columns') throw new Error('Expected tabular result')
      assert.equal(result[0].data[0].id, 3)
      assert.isUndefined(result[0].progress)
    })
    test(`${kind} yields empty result with zero pages`, async ({ assert }) => {
      await sql.executeSql('sqlite', source.config, 'DELETE FROM items')
      const result = await collect(service().execute(config(), []))
      assert.lengthOf(result, 1)
      assert.deepEqual(result[0].data, [])
      assert.equal(result[0].count, 0)
    })
    test(`${kind} rejects missing datasource`, async () => {
      const cfg = config()
      cfg.params.sourceId = -1
      await rejects(() => collect(service().execute(cfg, [])), /DataSource not found: -1/)
    })
  }
  test('SQL builder filters, joins, groups, having, ordering and source placeholders', async ({
    assert,
  }) => {
    const result = await collect(
      new SqlBuilderConfigService().execute(
        {
          id: 'built',
          type: 'sql_builder',
          params: {
            sourceId: source.id,
            table: 'items',
            alias: 'i',
            selects: ['i.id', 'SUM(j.amount) AS total'],
            joins: [
              {
                type: 'inner',
                table: 'items',
                alias: 'j',
                on: [{ tableColumn: 'id', aliasColumn: 'id', operator: '=' }],
              },
            ],
            where: {
              fields: [
                { key: 'i.id', op: 'in', values: ['{params.ids}'] },
                { key: 'i.name', op: '!=', value: "O'Reilly" },
              ],
              $or: { 'i.amount': 20, 'i.id': 3 },
            },
            group: ['i.id'],
            hawing: { fields: [{ key: 'total', op: '>=', value: 20 }] },
            orders: [{ total: 'desc' }],
          },
        },
        [{ dataType: 'params', data: { ids: [1, 2, 3, null] } }]
      )
    )
    assert.deepEqual(result[0].data, [
      { id: 3, total: 30 },
      { id: 2, total: 20 },
    ])
  })
  test('pipeline processes each SQL page with its own parent dataset', async ({ assert }) => {
    const results = await collect(
      new FetchConfigService(2).execute(
        [
          {
            id: 'query',
            type: 'sql',
            params: { sourceId: source.id, query: 'SELECT * FROM items ORDER BY id' },
          },
          {
            id: 'final',
            type: 'modification',
            params: {
              datasetId: 'query',
              newColumns: [
                { name: 'double', value: { type: 'expression', value: 'column.amount * 2' } },
              ],
            },
          },
        ],
        []
      )
    )
    assert.deepEqual(
      results.map((r) => r.data.data.map((row: any) => row.double)),
      [[20, 40], [60]]
    )
    assert.deepEqual(
      results.map((r) => r.meta.progressList),
      [[50], [100]]
    )
  })
})
