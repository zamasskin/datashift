import { rejects } from 'node:assert/strict'
import { test } from '@japa/runner'
import ModificationConfigService from '#services/modification_config_service'
import type { ModificationConfig } from '#interfaces/modification_config'
import type { FetchConfigResult } from '#interfaces/fetchсonfigs'
import { collect, dataset } from '../helpers/datasets.js'

const service = new ModificationConfigService()
async function execute(
  params: Partial<ModificationConfig['params']>,
  results: FetchConfigResult[] = [dataset('base', [{ id: 1, name: 'A', drop: true }])]
) {
  const result = (
    await collect(
      service.execute(
        { type: 'modification', id: 'modified', params: { datasetId: 'base', ...params } },
        results
      )
    )
  )[0]
  if (result.dataType !== 'array_columns') throw new Error('Expected tabular result')
  return result
}
test('modification drops then renames without mutating input', async ({ assert }) => {
  const input = dataset('base', [{ id: 1, name: 'A', drop: true }])
  const result = await execute(
    {
      dropColumns: ['drop', 'missing'],
      renameColumns: { name: 'title', missing: 'ignored', id: 'id' },
    },
    [input]
  )
  assert.deepEqual(result, {
    datasetId: 'modified',
    dataType: 'array_columns',
    data: [{ id: 1, title: 'A' }],
    meta: { name: 'Modification', columns: ['id', 'title'] },
  })
  assert.deepEqual(input.data, [{ id: 1, name: 'A', drop: true }])
})
test('modification references renamed fields and previously added columns', async ({ assert }) => {
  const result = await execute(
    {
      renameColumns: { name: 'title' },
      newColumns: [
        { name: 'copy', value: { type: 'reference', value: 'title' } },
        { name: 'literal', value: { type: 'literal', value: false } },
        {
          name: 'display',
          value: { type: 'template', value: '{{copy}}:{id}:{params.suffix}:{missing}' },
        },
        { name: 'sum', value: { type: 'expression', value: 'column.id + params.amount' } },
      ],
    },
    [
      dataset('base', [{ id: 1, name: 'A' }]),
      { dataType: 'params', data: { suffix: 'old', amount: 1 } },
      { dataType: 'params', data: { suffix: 'new', amount: 2 } },
    ]
  )
  assert.deepEqual(result.data, [
    { id: 1, title: 'A', copy: 'A', literal: false, display: 'A:1:new:', sum: 3 },
  ])
})
test('modification proposes unique names for legacy values', async ({ assert }) => {
  const result = await execute({
    newColumns: [
      { type: 'reference', value: 'id' },
      { type: 'reference', value: 'id' },
      { type: 'literal', value: 0 },
      { type: 'template', value: '' },
      { type: 'expression', value: '' },
      { type: 'function', name: 'unknown', args: [] },
    ],
  })
  assert.deepEqual(result.meta.columns, [
    'id',
    'name',
    'drop',
    'id_2',
    'id_3',
    'literal_3',
    'template_4',
    'expr_5',
    'new_6',
  ])
  assert.deepEqual(result.data[0], {
    id: 1,
    name: 'A',
    drop: true,
    id_2: 1,
    id_3: 1,
    literal_3: 0,
    template_4: '',
    expr_5: null,
    new_6: null,
  })
})
for (const expression of [
  'invalid syntax !',
  'column.missing.x',
  '(() => { throw Error("failed") })()',
]) {
  test(`modification invalid expression ${expression}`, async ({ assert }) => {
    const result = await execute({ newColumns: [{ type: 'expression', value: expression }] })
    assert.isNull(result.data[0].expr_1)
  })
}
test('modification renders null and missing template values as empty strings', async ({
  assert,
}) => {
  const result = await execute(
    { newColumns: [{ type: 'template', value: '{nil}|{{ params.nil }}|{missing}' }] },
    [dataset('base', [{ nil: null }]), { dataType: 'params', data: { nil: null } }]
  )
  assert.equal(result.data[0].template_1, '||')
})
test('modification empty dataset retains schema', async ({ assert }) => {
  const result = await execute(
    { newColumns: [{ name: 'x', value: { type: 'literal', value: 1 } }] },
    [dataset('base', [], ['id'])]
  )
  assert.deepEqual(result.data, [])
  assert.deepEqual(result.meta.columns, ['id', 'x'])
})
test('modification rejects absent dataset', async () => {
  await rejects(() => execute({}, []), /Dataset not found or invalid: base/)
})
