import { test } from '@japa/runner'
import { flowAncestors, flowDependencies, flowDependents, flowLevels } from '#interfaces/fetch_flow'
import type { FetchConfig } from '#interfaces/fetchсonfigs'
const configs: FetchConfig[] = [
  { type: 'sql', id: 'a', params: { sourceId: 1, query: 'SELECT 1 AS id' } },
  { type: 'sql', id: 'b', params: { sourceId: 2, query: 'SELECT 2 AS id' } },
  { type: 'merge', id: 'ab', params: { datasetLeftId: 'a', datasetRightId: 'b', on: [] } },
  { type: 'sql', id: 'c', params: { sourceId: 3, query: 'SELECT {ab.a.id} AS id' } },
  { type: 'modification', id: 'result', params: { datasetId: 'c' } },
]
test('flow dependencies include SQL placeholders and exclude migration parameters', ({
  assert,
}) => {
  assert.deepEqual(flowDependencies(configs[2]), ['a', 'b'])
  assert.deepEqual(flowDependencies(configs[3]), ['ab'])
  assert.deepEqual(
    flowDependencies({
      type: 'sql',
      id: 'p',
      params: { sourceId: 1, query: 'SELECT {params.id}' },
    }),
    []
  )
  assert.deepEqual(flowLevels(configs), [[0, 1], [2], [3], [4]])
})
test('flow previews isolate ancestors and deletion includes transitive consumers', ({ assert }) => {
  assert.deepEqual(
    flowAncestors(configs, 'b').map((c) => c.id),
    ['b']
  )
  assert.deepEqual(
    flowAncestors(configs, 'result').map((c) => c.id),
    ['a', 'b', 'ab', 'c', 'result']
  )
  assert.deepEqual(
    flowDependents(configs, 'a').map((c) => c.id),
    ['ab', 'c', 'result']
  )
})

test('explicit queries after operations preserve ancestry even without placeholders', ({
  assert,
}) => {
  const lookup: FetchConfig = {
    type: 'sql',
    id: 'lookup',
    inputDatasetId: 'result',
    params: { sourceId: 4, query: 'SELECT 1 AS id' },
  }
  const flow = [...configs, lookup]
  assert.deepEqual(flowDependencies(lookup), ['result'])
  assert.deepEqual(
    flowAncestors(flow, 'lookup').map((item) => item.id),
    ['a', 'b', 'ab', 'c', 'result', 'lookup']
  )
  assert.include(
    flowDependents(flow, 'result').map((item) => item.id),
    'lookup'
  )
})
