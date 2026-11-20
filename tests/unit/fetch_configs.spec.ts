import { rejects } from 'node:assert/strict'
import { test } from '@japa/runner'
import FetchConfigService from '#services/fetchсonfigs'
import { collect, dataset } from '../helpers/datasets.js'

test('fetch pipeline with no configs yields nothing', async ({ assert }) => {
  assert.deepEqual(await collect(new FetchConfigService().execute([], [])), [])
})
test('fetch pipeline rejects unknown types', async () => {
  await rejects(
    () => collect(new FetchConfigService().execute([{ type: 'unknown' } as any], [])),
    /Unsupported fetch config type: unknown/
  )
})
test('fetch pipeline chains merge and modification with metadata', async ({ assert }) => {
  const results = await collect(
    new FetchConfigService().execute(
      [
        {
          type: 'merge',
          id: 'joined',
          params: {
            datasetLeftId: 'a',
            datasetRightId: 'b',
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
                value: { type: 'expression', value: 'column["a.amount"] * params.factor' },
              },
            ],
          },
        },
      ],
      [
        { dataType: 'params', data: { factor: 3 } },
        { ...dataset('a', [{ id: 1, amount: 2 }]), progress: 50 },
        dataset('b', [{ id: 1 }]),
      ]
    )
  )
  assert.lengthOf(results, 1)
  assert.deepEqual(results[0].data.data, [{ 'a.id': 1, 'a.amount': 2, 'b.id': 1, 'total': 6 }])
  assert.deepEqual(results[0].meta, {
    params: { factor: 3 },
    progressList: [50],
    suggestions: {
      params: ['factor'],
      a: ['id', 'amount'],
      b: ['id'],
      joined: ['a.id', 'a.amount', 'b.id'],
      final: ['a.id', 'a.amount', 'b.id', 'total'],
    },
  })
})
