import { rejects } from 'node:assert/strict'
import { test } from '@japa/runner'
import SqlService from '#services/sql_service'
import { dataset } from '../helpers/datasets.js'

const service = new SqlService()
for (const [path, expected] of [
  ['a.b', 2],
  ['a.missing.deep', undefined],
  ['nil.x', undefined],
  ['missing.x', undefined],
] as const) {
  test(`SQL source path ${path}`, ({ assert }) => {
    assert.strictEqual(service.getByPath({ a: { b: 2 }, nil: null }, path), expected)
  })
}
test('SQL placeholders bind values in order and preserve quoted text', ({ assert }) => {
  const sql = `SELECT '{params.id}', "{params.id}", 'it''s {ignored}' FROM t WHERE id={ params.id } OR id={params.id} AND name={params.name}`
  assert.deepEqual(service.replaceSqlPlaceholders(sql, { params: { id: 5, name: "O'Reilly" } }), {
    sql: `SELECT '{params.id}', "{params.id}", 'it''s {ignored}' FROM t WHERE id=? OR id=? AND name=?`,
    values: [5, 5, "O'Reilly"],
    placeholders: ['params.id', 'params.id', 'params.name'],
  })
})
test('SQL placeholders preserve unclosed braces and handle missing nested values', ({ assert }) => {
  assert.deepEqual(service.replaceSqlPlaceholders('SELECT {missing.path}, {unclosed'), {
    sql: 'SELECT ?, {unclosed',
    values: [undefined],
    placeholders: ['missing.path'],
  })
})
test('SQL sources retain sparse columns, nulls and the most recent page', ({ assert }) => {
  assert.deepEqual(service.getSourceFromArrayColumns(dataset('a', [{ x: 1 }, { y: null }])), {
    x: [1, undefined],
    y: [undefined, null],
  })
  assert.deepEqual(
    service.getSource([
      dataset('a', [{ x: 1 }]),
      dataset('a', [{ x: 2 }]),
      { dataType: 'params', data: { flag: false } },
    ]),
    { a: { x: [2] }, params: { flag: false } }
  )
  assert.deepEqual(service.getSourceFromArrayColumns(dataset('empty')), {})
})
for (const method of ['executeSql', 'countSql'] as const) {
  test(`SQL ${method} rejects whitespace`, async () => {
    await rejects(() => service[method]('sqlite', {}, '  '), /SQL не может быть пустым/)
  })
}
test('SQL rejects unsupported source types', async () => {
  await rejects(
    () => service.executeSql('unknown', {}, 'SELECT 1'),
    /Тип источника не поддерживается/
  )
})
for (const mapping of [
  null,
  {},
  { destinationId: 1, table: 't' },
  { destinationId: 0, table: 't', savedMapping: [{}] },
]) {
  test(`SQL ignores incomplete save mapping ${JSON.stringify(mapping)}`, async ({ assert }) => {
    assert.equal(await service.applySaveMappingToRows(mapping, [{ id: 1 }]), 0)
  })
}

test('SQL reads flattened merged columns and expands IN lists as bound values', ({ assert }) => {
  const sources = { joined: { 'products.id': [1, 3], 'products.name': ["O'Reilly", 'Other'] } }
  assert.deepEqual(service.getByPath(sources, 'joined.products.id'), [1, 3])
  assert.equal(service.getByPath(sources, 'joined.products.id.0'), 1)
  assert.deepEqual(
    service.replaceSqlPlaceholders(
      'SELECT * FROM items WHERE id IN ({joined.products.id}) AND name={joined.products.name.0}',
      sources
    ),
    {
      sql: 'SELECT * FROM items WHERE id IN (?, ?) AND name=?',
      values: [1, 3, "O'Reilly"],
      placeholders: ['joined.products.id', 'joined.products.name.0'],
    }
  )
  assert.deepEqual(
    service.replaceSqlPlaceholders('SELECT * FROM items WHERE id NOT IN ({data.id})', {
      data: { id: [] },
    }).values,
    []
  )
  assert.equal(
    service.replaceSqlPlaceholders('SELECT * FROM items WHERE id IN ({data.id})', {
      data: { id: [] },
    }).sql,
    'SELECT * FROM items WHERE id IN (SELECT NULL WHERE 1 = 0)'
  )
})
