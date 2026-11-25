import { rejects } from 'node:assert/strict'
import { createServer } from 'node:http'
import { test } from '@japa/runner'
import { runFunction, type FunctionOptions } from '../../app/modules/function/runner.js'
import FetchConfigService from '#services/fetchсonfigs'
import ModificationConfigService from '#services/modification_config_service'
import MergeConfigService from '#services/merge_config_service'
import SqlService from '#services/sql_service'
import { asTable, valueAtPath } from '#interfaces/json_data'
import { flowAncestors, flowDependencies, flowDependents } from '#interfaces/fetch_flow'
import type { FetchConfig } from '#interfaces/fetchсonfigs'
import { collect, dataset } from '../helpers/datasets.js'
import { functionEditorCode, type FunctionConfig } from '#interfaces/function_config'
import { functionEditorLibraries } from '#services/function_editor_service'

const options: FunctionOptions = {
  timeoutMs: 1000,
  heapMb: 64,
  maxBytes: 1024 * 1024,
  modules: ['moment', 'uuid'],
}
const execute = (code: string, overrides = {}) =>
  runFunction(
    code,
    { factor: 2 },
    [{ id: 'a', label: 'Products', type: 'sql', data: [{ id: 1 }] }],
    { ...options, ...overrides }
  )

const executeMain = (code: string, overrides = {}) =>
  runFunction(
    code,
    { factor: 2 },
    [{ id: 'a', label: 'Products', type: 'sql', data: [{ id: 1 }] }],
    { ...options, ...overrides },
    'main'
  )

for (const value of [null, 0, false, 'text', [], { data: [1, 2], nested: true }]) {
  test(`main returns its value directly: ${JSON.stringify(value)}`, async ({ assert }) => {
    assert.deepEqual(
      await executeMain(`export async function main() { return ${JSON.stringify(value)}; }`),
      value
    )
  })
}
test('main supports helpers, synchronous functions, async modules and context', async ({
  assert,
}) => {
  assert.deepEqual(
    await executeMain(
      `const prefix = 'items'; function helper(rows) { return rows.map(row => ({ ...row, value: params.factor })); } export async function main() { const moment = await loadModule('moment'); return { [prefix]: helper(datasets.a), label: getBlock('a').label, year: moment.utc('2020-01-01').year() }; }`
    ),
    { items: [{ id: 1, value: 2 }], label: 'Products', year: 2020 }
  )
  assert.deepEqual(await executeMain('function main() { return [1]; }'), [1])
})
test('legacy editor conversion preserves early returns and nested data keys', async ({
  assert,
}) => {
  const config: FunctionConfig = {
    id: 'legacy',
    type: 'function',
    params: {
      code: 'if (params.factor === 2) return { data: { data: [1] } }; return { data: null };',
    },
  }
  const converted = functionEditorCode(config)
  assert.deepEqual(await executeMain(converted), await execute(config.params.code))
  assert.equal(
    functionEditorCode({ ...config, params: { code: converted, entrypoint: 'main' } }),
    converted
  )
})
for (const code of [
  'export function helper() {}',
  'export const main = 42;',
  'export function main() {}',
]) {
  test(`invalid main script is reported: ${code}`, async () => {
    await rejects(() => executeMain(code), /main|not JSON/)
  })
}
test('main timeout also covers module initialization', async () => {
  await rejects(
    () =>
      executeMain('await new Promise(() => {}); export function main() { return []; }', {
        timeoutMs: 300,
      }),
    /timed out/
  )
})
test('editor publishes only declaration files of configured packages', async ({ assert }) => {
  const result = await functionEditorLibraries([
    'moment',
    'node:fs',
    'nonexistent-datashift-module',
  ])
  assert.deepEqual(result.typedModules, ['moment'])
  assert.isTrue(
    result.libraries.some(
      (lib) =>
        lib.path.endsWith('/moment/moment.d.ts') && lib.content.includes('declare function moment')
    )
  )
  assert.isTrue(
    result.libraries.every((lib) => lib.path.startsWith('file:///node_modules/moment/'))
  )
})

for (const data of [null, false, 0, 'text', [], { groups: [{ items: [{ id: 1 }] }] }]) {
  test(`function returns JSON ${JSON.stringify(data)}`, async ({ assert }) => {
    assert.deepEqual(await execute(`return { data: ${JSON.stringify(data)} };`), data)
  })
}
test('function exposes block metadata, raw datasets and params', async ({ assert }) => {
  assert.deepEqual(
    await execute(
      `return { data: { block: getBlock('a'), rows: datasets.a, factor: params.factor } };`
    ),
    {
      block: { id: 'a', label: 'Products', type: 'sql', data: [{ id: 1 }] },
      rows: [{ id: 1 }],
      factor: 2,
    }
  )
})
test('function supports CommonJS and ESM packages', async ({ assert }) => {
  assert.deepEqual(
    await execute(
      `const moment = await loadModule('moment'); const uuid = await loadModule('uuid'); return { data: [moment.utc('2020-01-01').year(), uuid.validate(uuid.v4())] };`
    ),
    [2020, true]
  )
})
for (const [code, message] of [
  ['return [];', /must return/],
  ['return { data: undefined };', /not JSON/],
  ['return { data: [undefined] };', /not JSON/],
  ['return { data: NaN };', /not JSON/],
  ['return { data: 1n };', /not JSON/],
  ['const a = {}; a.a = a; return { data: a };', /circular/],
  ['return { data: new Date() };', /non-JSON/],
  ["return { data: getBlock('future') };", /Unknown previous block/],
  ["await loadModule('node:fs'); return { data: [] };", /not allowed/],
  ['return { data: ;', /SyntaxError/],
  ["throw new Error('broken');", /broken/],
  ['process.exit(7);', /process exited/],
] as const)
  test(`function rejects ${code}`, async () => {
    await rejects(() => execute(code), message)
  })

for (const code of ['while (true) {}', 'await new Promise(() => {});']) {
  test(`function terminates stuck code ${code}`, async () => {
    await rejects(() => execute(code, { timeoutMs: 300 }), /timed out/)
  })
}
test('function limits IPC input and output', async () => {
  await rejects(() => execute('return { data: [] };', { maxBytes: 10 }), /input exceeds/)
  await rejects(
    () => execute('return { data: "x".repeat(5000) };', { maxBytes: 1000 }),
    /result exceeds/
  )
})
test('function can await HTTP requests', async ({ assert }) => {
  const server = createServer((_req, res) => {
    res.setHeader('Content-Type', 'application/json')
    res.end('{"ok":true}')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const address = server.address() as { port: number }
    assert.deepEqual(
      await execute(
        `const res = await fetch('http://127.0.0.1:${address.port}'); return { data: await res.json() };`
      ),
      { ok: true }
    )
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})
test('functions depend on all preceding blocks and propagate metadata', async ({ assert }) => {
  const configs: FetchConfig[] = [
    {
      type: 'function',
      id: 'a',
      label: 'First',
      params: { code: 'return { data: { value: 2 } };' },
    },
    {
      type: 'function',
      id: 'b',
      params: {
        code: `return { data: { label: getBlock('a').label, value: datasets.a.value * params.factor } };`,
      },
    },
    { type: 'sql', id: 'later', params: { sourceId: 1, query: 'SELECT 1' } },
  ]
  assert.deepEqual(flowDependencies(configs[1], configs), ['a'])
  assert.deepEqual(
    flowAncestors(configs, 'b').map((item) => item.id),
    ['a', 'b']
  )
  assert.deepEqual(
    flowDependents(configs, 'a').map((item) => item.id),
    ['b']
  )
  const results = await collect(
    new FetchConfigService().execute(configs.slice(0, 2), [
      { dataType: 'params', data: { factor: 3 } },
    ])
  )
  assert.deepEqual(results[0].data.data, { label: 'First', value: 6 })
})
test('JSON results work in SQL and modification', async ({ assert }) => {
  const sql = new SqlService()
  const source = sql.getSource([
    { datasetId: 'f', dataType: 'json', data: { ids: [1, 2], zero: 0 } },
  ])
  assert.deepEqual(
    sql.replaceSqlPlaceholders(
      'SELECT * FROM t WHERE id IN ({f.data.ids}) AND n = {f.data.zero}',
      source
    ).values,
    [1, 2, 0]
  )
  const results = await collect(
    new ModificationConfigService().execute(
      { id: 'm', type: 'modification', params: { datasetId: 'f', dropColumns: ['name'] } },
      [{ datasetId: 'f', dataType: 'json', data: [{ id: 1, name: 'A' }] }]
    )
  )
  assert.deepEqual(results[0].data, [{ id: 1 }])
})
test('merge traverses objects and array indexes without mutating input', async ({ assert }) => {
  const input = { groups: [{ 'items.with.dots': [{ id: 1 }] }] }
  const results = await collect(
    new MergeConfigService().execute(
      {
        type: 'merge',
        id: 'm',
        params: {
          datasetLeftId: 'f',
          datasetRightId: 'r',
          leftArrayPath: ['groups', 0, 'items.with.dots'],
          on: [{ tableColumn: 'f.id', aliasColumn: 'r.id', operator: '=' }],
        },
      },
      [{ datasetId: 'f', dataType: 'json', data: input }, dataset('r', [{ id: 1 }])]
    )
  )
  assert.deepEqual(results[0].data, [{ 'f.id': 1, 'r.id': 1 }])
  assert.deepEqual(input.groups[0]['items.with.dots'], [{ id: 1 }])
  assert.deepEqual(valueAtPath({ '0': { '': [] } }, ['0', '']), [])
  assert.isUndefined(valueAtPath(input, ['groups', 10]))
  assert.isUndefined(valueAtPath(input, ['groups', '0']))
  assert.isUndefined(valueAtPath({}, ['__proto__']))
})
test('JSON table adapter accepts empty arrays and rejects non-tabular values', async ({
  assert,
}) => {
  assert.deepEqual(asTable({ datasetId: 'f', dataType: 'json', data: [] }).data, [])
  for (const data of [{}, null, [1], [{ id: 1 }, null]])
    assert.throws(() => asTable({ datasetId: 'f', dataType: 'json', data }), /array of objects/)
  await rejects(
    () =>
      collect(
        new MergeConfigService().execute(
          {
            type: 'merge',
            id: 'm',
            params: { datasetLeftId: 'f', datasetRightId: 'r', leftArrayPath: ['missing'], on: [] },
          },
          [{ datasetId: 'f', dataType: 'json', data: {} }, dataset('r', [])]
        )
      ),
    /Left: Dataset f: data.missing/
  )
})
