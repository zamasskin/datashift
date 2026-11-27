import { FetchConfigResult } from '#interfaces/fetchсonfigs'
import { MergeConfig } from '#interfaces/merge_config'
import { asTable } from '#interfaces/json_data'

export default class MergeConfigService {
  async *execute(
    config: MergeConfig,
    resultList: FetchConfigResult[]
  ): AsyncGenerator<FetchConfigResult> {
    const leftInput = resultList.find(
      (r) => r.dataType !== 'params' && r.datasetId === config.params.datasetLeftId
    )
    const rightInput = resultList.find(
      (r) => r.dataType !== 'params' && r.datasetId === config.params.datasetRightId
    )

    if (!leftInput) {
      throw new Error(`Left dataset not found or invalid: ${config.params.datasetLeftId}`)
    }
    if (!rightInput) {
      throw new Error(`Right dataset not found or invalid: ${config.params.datasetRightId}`)
    }

    const extract = (
      input: FetchConfigResult,
      path: (string | number)[] | undefined,
      side: string
    ) => {
      try {
        return asTable(input, path)
      } catch (error) {
        throw new Error(`${side}: ${(error as Error).message}`)
      }
    }
    const left = extract(leftInput, config.params.leftArrayPath, 'Left')
    const right = extract(rightInput, config.params.rightArrayPath, 'Right')
    const leftId = left.datasetId
    const rightId = right.datasetId
    const columns = [
      ...new Set([
        ...(left.meta?.columns || []).map((c) => `${leftId}.${c}`),
        ...(right.meta?.columns || []).map((c) => `${rightId}.${c}`),
      ]),
    ]

    const matches: Record<string, any>[] = []

    for (const lRow of left.data) {
      for (const rRow of right.data) {
        if (this.isMatch(lRow, rRow, config.params.on, leftId, rightId)) {
          const merged: Record<string, any> = {}
          for (const key of Object.keys(lRow)) {
            merged[`${leftId}.${key}`] = lRow[key]
          }
          for (const key of Object.keys(rRow)) {
            merged[`${rightId}.${key}`] = rRow[key]
          }
          matches.push(merged)
        }
      }
    }

    yield {
      datasetId: config.id,
      dataType: 'array_columns',
      data: matches,
      meta: {
        name: 'MergeBuilder',
        columns,
      },
    }
  }

  private isMatch(
    lRow: Record<string, any>,
    rRow: Record<string, any>,
    rules: {
      tableColumn: string
      aliasColumn: string
      operator: '=' | '!=' | '<' | '<=' | '>' | '>='
      cond?: 'and' | 'or'
    }[],
    leftId: string,
    rightId: string
  ) {
    let result: boolean | null = null
    for (const [index, rule] of rules.entries()) {
      const lKey = this.resolveColumn(rule.tableColumn, lRow, leftId)
      const rKey = this.resolveColumn(rule.aliasColumn, rRow, rightId)
      const lVal = lRow[lKey]
      const rVal = rRow[rKey]
      const cmp = lKey in lRow && rKey in rRow ? this.compare(lVal, rVal, rule.operator) : false

      if (index === 0) {
        result = cmp
      } else {
        result = (rule.cond || 'and') === 'and' ? Boolean(result) && cmp : Boolean(result) || cmp
      }
    }
    return Boolean(result)
  }

  private resolveColumn(ref: string, row: Record<string, any>, datasetId: string) {
    const trimmed = ref.trim()
    const prefix = `${datasetId}.`
    if (trimmed.startsWith(prefix) && trimmed.slice(prefix.length) in row)
      return trimmed.slice(prefix.length)
    if (trimmed in row) return trimmed
    return trimmed
  }

  private compare(a: any, b: any, op: '=' | '!=' | '<' | '<=' | '>' | '>=') {
    const toComparable = (v: any) => {
      if (v === null || v === undefined) return v
      if (typeof v === 'number') return v
      if (typeof v === 'boolean') return v
      if (typeof v === 'string') {
        const s = v.trim()
        // numeric-like string -> number
        if (/^[-+]?\d+(?:\.\d+)?$/.test(s)) return Number(s)
        return s
      }
      return v
    }

    const av = toComparable(a)
    const bv = toComparable(b)

    switch (op) {
      case '=':
        // Compare after normalization; fall back to string equivalence
        return av === bv || String(av) === String(bv)
      case '!=':
        return !(av === bv || String(av) === String(bv))
      case '<':
        return av < bv
      case '<=':
        return av <= bv
      case '>':
        return av > bv
      case '>=':
        return av >= bv
      default:
        return false
    }
  }
}
