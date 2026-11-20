import { test } from '@japa/runner'
import moment from 'moment'
import { ParamsService } from '#services/params_service'
import type { DateParamValue } from '#interfaces/params'

const service = new ParamsService()
test('parameters retain literal types, falsy values and last duplicate', ({ assert }) => {
  assert.deepEqual(service.getSource([]), {})
  assert.deepEqual(
    service.getSource([
      { key: 's', type: 'string', value: '' },
      { key: 'n', type: 'number', value: 0 },
      { key: 'b', type: 'boolean', value: false },
      { key: 's', type: 'string', value: 'last' },
    ]),
    { s: 'last', n: 0, b: false }
  )
})
const cases: [string, DateParamValue, (d: moment.Moment) => moment.Moment][] = [
  [
    'add',
    {
      type: 'add',
      ops: [
        { amount: 2, unit: 'day' },
        { amount: 3, unit: 'hour' },
      ],
    },
    (d) => d.add(2, 'day').add(3, 'hour'),
  ],
  [
    'subtract',
    { type: 'subtract', ops: [{ amount: 1, unit: 'month' }] },
    (d) => d.subtract(1, 'month'),
  ],
  [
    'exact',
    { type: 'exact', date: '2024-02-29T12:30:00.000Z' },
    () => moment('2024-02-29T12:30:00.000Z'),
  ],
]
for (const type of ['startOf', 'endOf'] as const) {
  for (const position of ['current', 'next', 'previous'] as const) {
    cases.push([
      `${type} ${position}`,
      { type, position, unit: 'month' },
      (d) => {
        d[type]('month')
        return position === 'next'
          ? d.add(1, 'month')
          : position === 'previous'
            ? d.subtract(1, 'month')
            : d
      },
    ])
  }
}
for (const [name, value, expected] of cases) {
  test(`date parameter ${name}`, ({ assert, cleanup }) => {
    const original = moment.now
    const now = Date.parse('2026-11-20T12:34:56.000Z')
    moment.now = () => now
    cleanup(() => {
      moment.now = original
    })
    const result = service.getSource([{ key: 'date', type: 'date', value }])
    assert.equal(result.date.getTime(), expected(moment(now)).valueOf())
  })
}
