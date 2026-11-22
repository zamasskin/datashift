import { test } from '@japa/runner'
import { rejects } from 'node:assert/strict'
import testUtils from '@adonisjs/core/services/test_utils'
import DataDestination from '#models/data_destination'
import SqlService from '#services/sql_service'

/** Driver contracts: no network, assert emitted SQL, values and cleanup. */
test.group('External SQL driver contracts', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  function fixture(type: string, queryResult?: any, fail = false) {
    const calls: { method: string; args: any[] }[] = []
    const record =
      (method: string, result: any) =>
      async (...args: any[]) => {
        calls.push({ method, args })
        if (fail && ['query', 'execute', 'insert', 'command'].includes(method))
          throw new Error('driver error')
        return result
      }
    const connection = {
      connect: record('connect', undefined),
      end: record('end', undefined),
      close: record('close', undefined),
      query: record(
        'query',
        queryResult ??
          (type === 'mysql'
            ? [[{ id: 1 }], [{ name: 'id' }]]
            : type === 'postgres'
              ? { rows: [{ id: 1 }], fields: [{ name: 'id' }], rowCount: 0 }
              : { json: async () => [{ key: 1 }] })
      ),
      execute: record('execute', [{ affectedRows: 0, insertId: 42 }]),
      command: record('command', undefined),
      insert: record('insert', undefined),
    }
    const service = new SqlService({
      mysql: async () => ({ createConnection: record('createConnection', connection) }) as any,
      postgres: async () =>
        ({
          Client: class {
            constructor(config: any) {
              calls.push({ method: 'Client', args: [config] })
              return connection
            }
          },
        }) as any,
      clickhouse: async () =>
        ({
          createClient: (...args: any[]) => {
            calls.push({ method: 'createClient', args })
            return connection
          },
        }) as any,
    })
    return { service, calls }
  }
  const config = {
    host: 'db.example.test',
    port: 1234,
    username: 'user',
    password: 'secret',
    database: 'db',
  }
  for (const type of ['mysql', 'postgres', 'clickhouse']) {
    test(`${type} execute extracts rows and closes connection`, async ({ assert }) => {
      const queryResult = type === 'clickhouse' ? { json: async () => [{ id: 1 }] } : undefined
      const { service, calls } = fixture(type, queryResult)
      assert.deepEqual(await service.executeSql(type, config, 'SELECT id FROM t;', [], 2, 1), {
        rows: [{ id: 1 }],
        columns: ['id'],
      })
      const query = calls.find((c) => c.method === 'query')!.args[0]
      assert.equal(
        type === 'clickhouse' ? query.query : query,
        'SELECT * FROM (SELECT id FROM t) AS sub LIMIT 2 OFFSET 1'
      )
      assert.equal(calls.at(-1)!.method, type === 'clickhouse' ? 'close' : 'end')
    })
    test(`${type} query failure closes connection`, async ({ assert }) => {
      const { service, calls } = fixture(type, undefined, true)
      await rejects(() => service.executeSql(type, config, 'SELECT 1'), /driver error/)
      assert.equal(calls.at(-1)!.method, type === 'clickhouse' ? 'close' : 'end')
    })
    test(`${type} save failure closes connection`, async ({ assert }) => {
      const source = await DataDestination.create({ name: 'Driver', type, config })
      const { service, calls } = fixture(type, undefined, true)
      await rejects(
        () =>
          service.applySaveMappingToRows(
            {
              destinationId: source.id,
              table: 'items',
              savedMapping: [{ tableColumn: 'name', resultColumn: 'name' }],
            },
            [{ name: 'A' }]
          ),
        /driver error/
      )
      assert.equal(calls.at(-1)!.method, type === 'clickhouse' ? 'close' : 'end')
    })
  }
  for (const type of ['mysql', 'postgres', 'clickhouse']) {
    test(`${type} strategies clear before inserting, bypass matching and skip missing updates`, async ({
      assert,
    }) => {
      const destination = await DataDestination.create({ name: 'Strategy', type, config })
      const mapping = {
        destinationId: destination.id,
        table: 'items',
        savedMapping: [
          { tableColumn: 'id', resultColumn: 'key' },
          { tableColumn: 'name', resultColumn: 'name' },
        ],
        updateColumns: ['name'],
        updateOn: [{ tableColumn: 'id', aliasColumn: 'key', operator: '=' }],
      }
      for (const strategy of ['replace', 'insert', 'update', 'upsert']) {
        const { service, calls } = fixture(
          type,
          type === 'clickhouse' ? { json: async () => [] } : undefined
        )
        const count = await service.applySaveMappingToRows({ ...mapping, strategy }, [
          { key: 2, name: 'New' },
        ])
        assert.equal(count, strategy === 'update' ? 0 : 1)
        const writes = calls.filter((c) =>
          ['execute', 'query', 'command', 'insert'].includes(c.method)
        )
        const queries = writes.map((c) =>
          typeof c.args[0] === 'string' ? c.args[0] : (c.args[0].query ?? 'INSERT')
        )
        if (strategy === 'replace')
          assert.equal(
            queries[0],
            type === 'clickhouse' ? 'TRUNCATE TABLE items' : 'DELETE FROM items'
          )
        if (strategy === 'insert') assert.lengthOf(writes, 1)
        if (strategy === 'update') assert.isFalse(queries.some((q) => q.startsWith('INSERT')))
        if (strategy === 'upsert' && type !== 'clickhouse') {
          assert.equal(
            queries[0],
            type === 'postgres'
              ? 'UPDATE items SET name = $1 WHERE id = $2'
              : 'UPDATE items SET name = ? WHERE id = ?'
          )
          assert.deepEqual(writes[0].args[1], ['New', 2])
          assert.deepEqual(writes[1].args[1], [2, 'New'])
        }
        assert.equal(calls.at(-1)!.method, type === 'clickhouse' ? 'close' : 'end')
      }
    })
  }
  test('MySQL mapping updates before inserting and adds generated ID', async ({ assert }) => {
    const source = await DataDestination.create({ name: 'Driver', type: 'mysql', config })
    const { service, calls } = fixture('mysql')
    const row: Record<string, any> = { key: 1, name: "O'Reilly" }
    assert.equal(
      await service.applySaveMappingToRows(
        {
          id: 'saved',
          destinationId: source.id,
          table: 'items',
          savedMapping: [{ tableColumn: 'name', resultColumn: 'name' }],
          updateOn: [{ tableColumn: 'id', aliasColumn: 'key', operator: '=' }],
        },
        [row]
      ),
      1
    )
    assert.deepEqual(
      calls.filter((c) => c.method === 'execute').map((c) => c.args),
      [
        ['UPDATE items SET name = ? WHERE id = ?', ["O'Reilly", 1]],
        ['INSERT INTO items (name) VALUES (?)', ["O'Reilly"]],
      ]
    )
    assert.equal(row['saved.ID'], 42)
  })
  test('PostgreSQL mapping numbers SET and WHERE bindings in one sequence', async ({ assert }) => {
    const source = await DataDestination.create({ name: 'Driver', type: 'postgres', config })
    const { service, calls } = fixture('postgres')
    await service.applySaveMappingToRows(
      {
        id: 'saved',
        destinationId: source.id,
        table: 'items',
        savedMapping: [{ tableColumn: 'name', resultColumn: 'name' }],
        updateOn: [{ tableColumn: 'id', aliasColumn: 'key', operator: '=' }],
      },
      [{ key: 1, name: 'A' }]
    )
    assert.deepEqual(
      calls.filter((c) => c.method === 'query').map((c) => c.args),
      [
        ['UPDATE items SET name = $1 WHERE id = $2', ['A', 1]],
        ['INSERT INTO items (name) VALUES ($1)', ['A']],
      ]
    )
  })
  test('PostgreSQL query converts bindings while preserving quoted question marks', async ({
    assert,
  }) => {
    const { service, calls } = fixture('postgres')
    await service.executeSql(
      'postgres',
      config,
      `SELECT '?' AS marker FROM items WHERE id=? AND name=?`,
      [1, 'A'] as any
    )
    assert.equal(
      calls.find((c) => c.method === 'query')!.args[0],
      `SELECT '?' AS marker FROM items WHERE id=$1 AND name=$2`
    )
  })
  test('ClickHouse inlines escaped literals and preserves quoted question marks', async ({
    assert,
  }) => {
    const { service, calls } = fixture('clickhouse')
    await service.executeSql('clickhouse', config, `SELECT '?' AS marker, ?, ?, ?, ?`, [
      "O'Reilly",
      null,
      true,
      [1, 2],
    ] as any)
    assert.equal(
      calls.find((c) => c.method === 'query')!.args[0].query,
      `SELECT '?' AS marker, 'O''Reilly', NULL, true, [1, 2]`
    )
  })
  test('ClickHouse bulk lookup updates matches and batches new rows', async ({ assert }) => {
    const source = await DataDestination.create({ name: 'Driver', type: 'clickhouse', config })
    const { service, calls } = fixture('clickhouse')
    const saved = await service.applySaveMappingToRows(
      {
        destinationId: source.id,
        table: 'items',
        savedMapping: [{ tableColumn: 'name', resultColumn: 'label' }],
        updateOn: [{ tableColumn: 'id', aliasColumn: 'key', operator: '=' }],
      },
      [
        { key: 1, label: "O'Reilly" },
        { key: 2, label: 'New' },
      ]
    )
    assert.equal(saved, 2)
    assert.equal(
      calls.find((c) => c.method === 'command')!.args[0].query,
      "ALTER TABLE items UPDATE name = 'O''Reilly' WHERE id = 1"
    )
    assert.deepEqual(calls.find((c) => c.method === 'insert')!.args[0].values, [{ name: 'New' }])
  })
  test('ClickHouse fallback checks complex conditions before update', async ({ assert }) => {
    const source = await DataDestination.create({ name: 'Driver', type: 'clickhouse', config })
    const { service, calls } = fixture('clickhouse', { json: async () => [{ cnt: 1 }] })
    const saved = await service.applySaveMappingToRows(
      {
        destinationId: source.id,
        table: 'items',
        savedMapping: [{ tableColumn: 'name', resultColumn: 'label' }],
        updateOn: [{ tableColumn: 'id', aliasColumn: 'key', operator: '>' }],
      },
      [{ key: 1, label: 'A' }]
    )
    assert.equal(saved, 1)
    assert.equal(
      calls.find((c) => c.method === 'query')!.args[0].query,
      'SELECT COUNT(*) AS cnt FROM items WHERE id > 1'
    )
    assert.equal(
      calls.find((c) => c.method === 'command')!.args[0].query,
      "ALTER TABLE items UPDATE name = 'A' WHERE id > 1"
    )
    assert.isUndefined(calls.find((c) => c.method === 'insert'))
  })
  test('ClickHouse fallback splits inserts into bounded batches', async ({ assert }) => {
    const source = await DataDestination.create({ name: 'Driver', type: 'clickhouse', config })
    const { service, calls } = fixture('clickhouse')
    const rows = Array.from({ length: 10001 }, (_, id) => ({ id }))
    assert.equal(
      await service.applySaveMappingToRows(
        {
          destinationId: source.id,
          table: 'items',
          savedMapping: [{ tableColumn: 'id', resultColumn: 'id' }],
        },
        rows
      ),
      10001
    )
    assert.deepEqual(
      calls.filter((c) => c.method === 'insert').map((c) => c.args[0].values.length),
      [10000, 1]
    )
  })
  test('save rejects missing and unsupported sources', async () => {
    const { service } = fixture('mysql')
    const mapping = {
      destinationId: -1,
      table: 'items',
      savedMapping: [{ tableColumn: 'id', resultColumn: 'id' }],
    }
    await rejects(() => service.applySaveMappingToRows(mapping, []), /DataDestination not found/)
    const source = await DataDestination.create({ name: 'Driver', type: 'unknown', config: {} })
    await rejects(
      () => service.applySaveMappingToRows({ ...mapping, destinationId: source.id }, []),
      /Тип источника не поддерживается/
    )
  })
})
