import { rejects } from 'node:assert/strict'
import { test } from '@japa/runner'
import MergeConfigService from '#services/merge_config_service'
import { collect, dataset } from '../helpers/datasets.js'
import type { MergeOn } from '#interfaces/merge_config'

const service = new MergeConfigService()
function execute(left: Record<string, any>[], right: Record<string, any>[], on: MergeOn[]) {
  return collect(
    service.execute(
      {
        type: 'merge',
        id: 'joined',
        params: { datasetLeftId: 'left', datasetRightId: 'right', on },
      },
      [dataset('left', left), dataset('right', right)]
    )
  ).then((results) =>
    results.map((result) => {
      if (result.dataType !== 'array_columns') throw new Error('Expected tabular result')
      return result
    })
  )
}
const cases: [MergeOn['operator'], any, any, boolean][] = [
  ['=', ' 01 ', 1, true],
  ['=', ' a ', 'a', true],
  ['=', null, null, true],
  ['=', false, false, true],
  ['!=', 1, '2', true],
  ['!=', '1', 1, false],
  ['<', '2', 10, true],
  ['<=', 2, 2, true],
  ['>', 10, '2', true],
  ['>=', 2, 2, true],
  ['=', 1, 2, false],
  ['<', 10, 2, false],
]
for (const [op, a, b, match] of cases) {
  test(`merge ${String(a)} ${op} ${String(b)}`, async ({ assert }) => {
    const [result] = await execute(
      [{ id: a }],
      [{ id: b }],
      [{ tableColumn: ' left.id ', aliasColumn: 'right.id', operator: op }]
    )
    assert.equal(result.data.length, match ? 1 : 0)
    assert.deepEqual(result.meta.columns, ['left.id', 'right.id'])
  })
}
test('merge many-to-many preserves input and namespaces columns', async ({ assert }) => {
  const left = [
    { id: 1, name: 'A' },
    { id: 1, name: 'B' },
  ]
  const right = [{ id: 1 }, { id: 1 }]
  const [result] = await execute(left, right, [
    { tableColumn: 'id', aliasColumn: 'id', operator: '=' },
  ])
  assert.lengthOf(result.data, 4)
  assert.deepEqual(result.data[0], { 'left.id': 1, 'left.name': 'A', 'right.id': 1 })
  assert.deepEqual(left, [
    { id: 1, name: 'A' },
    { id: 1, name: 'B' },
  ])
})
for (const cond of ['and', 'or'] as const) {
  test(`merge combines rules with ${cond}`, async ({ assert }) => {
    const [result] = await execute(
      [{ id: 1, x: 0 }],
      [{ id: 1, x: 2 }],
      [
        { tableColumn: 'id', aliasColumn: 'id', operator: '=' },
        { tableColumn: 'x', aliasColumn: 'x', operator: '=', cond },
      ]
    )
    assert.lengthOf(result.data, cond === 'or' ? 1 : 0)
  })
}
test('merge with no rules or rows yields an empty dataset', async ({ assert }) => {
  assert.deepEqual((await execute([{ id: 1 }], [{ id: 1 }], []))[0].data, [])
  assert.deepEqual(
    (await execute([], [{ id: 1 }], [{ tableColumn: 'id', aliasColumn: 'id', operator: '=' }]))[0]
      .data,
    []
  )
})
for (const missing of ['left', 'right']) {
  test(`merge rejects missing ${missing} dataset`, async () => {
    await rejects(
      () =>
        collect(
          service.execute(
            {
              type: 'merge',
              id: 'm',
              params: { datasetLeftId: 'left', datasetRightId: 'right', on: [] },
            },
            [dataset(missing === 'left' ? 'right' : 'left')]
          )
        ),
      new RegExp(`${missing === 'left' ? 'Left' : 'Right'} dataset not found`)
    )
  })
}

test('nested merges resolve complete column paths and never match missing fields', async ({
  assert,
}) => {
  const [joined] = await execute(
    [{ id: 1 }, { id: 2 }],
    [{ id: 1 }, { id: 2 }],
    [{ tableColumn: 'left.id', aliasColumn: 'right.id', operator: '=' }]
  )
  const configs = {
    type: 'merge' as const,
    id: 'all',
    params: {
      datasetLeftId: 'joined',
      datasetRightId: 'third',
      on: [{ tableColumn: 'joined.left.id', aliasColumn: 'third.id', operator: '=' as const }],
    },
  }
  const [result] = await collect(
    service.execute(configs, [
      joined,
      dataset('third', [
        { id: 2, name: 'match' },
        { id: 3, name: 'no match' },
      ]),
    ])
  )
  assert.deepEqual(result.data, [
    { 'joined.left.id': 2, 'joined.right.id': 2, 'third.id': 2, 'third.name': 'match' },
  ])
  const [missing] = await execute(
    [{ id: 1 }],
    [{ id: 1 }],
    [{ tableColumn: 'missing', aliasColumn: 'also_missing', operator: '=' }]
  )
  assert.deepEqual(missing.data, [])
})

test('missing merge fields are false comparisons without bypassing OR rules', async ({
  assert,
}) => {
  const [result] = await execute(
    [{ id: 1 }],
    [{ id: 1 }],
    [
      { tableColumn: 'missing', aliasColumn: 'missing', operator: '=' },
      { tableColumn: 'id', aliasColumn: 'id', operator: '=', cond: 'or' },
    ]
  )
  assert.lengthOf(result.data, 1)
})
