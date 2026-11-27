import { test } from '@japa/runner'
import { jsonPrepare, jsonConsume, jsonColumn } from '../../app/helpers/json_column.js'

for (const value of [null, undefined]) {
  test(`JSON nullish value ${value}`, ({ assert }) => {
    assert.isNull(jsonPrepare(value))
    assert.isNull(jsonConsume(value))
  })
}
for (const value of [{ a: [1, false, null], text: 'Привет' }, [1, 2], 0, false]) {
  test(`JSON roundtrip ${JSON.stringify(value)}`, ({ assert }) => {
    assert.deepEqual(jsonConsume(jsonPrepare(value)), value)
  })
}
test('JSON preserves existing strings and invalid JSON', ({ assert }) => {
  assert.equal(jsonPrepare('{"a":1}'), '{"a":1}')
  assert.equal(jsonConsume('invalid'), 'invalid')
  const object = { a: 1 }
  assert.strictEqual(jsonConsume(object), object)
})
test('JSON serialization failure preserves the original value', ({ assert }) => {
  const circular: any = {}
  circular.self = circular
  assert.strictEqual(jsonPrepare(circular), circular)
  assert.strictEqual(jsonPrepare(1n), 1n)
  assert.deepEqual(jsonColumn(), { prepare: jsonPrepare, consume: jsonConsume })
})
