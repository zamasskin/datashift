import type { ArrayColumnsResult, FetchConfigResult } from './fetchсonfigs.js'

export type JsonPath = (string | number)[]

export function isRows(value: unknown): value is Record<string, any>[] {
  return (
    Array.isArray(value) &&
    value.every((row) => row !== null && typeof row === 'object' && !Array.isArray(row))
  )
}

export function valueAtPath(value: unknown, path: JsonPath): unknown {
  for (const part of path) {
    if (value === null || typeof value !== 'object') return undefined
    if (
      Array.isArray(value)
        ? typeof part !== 'number' || !Number.isInteger(part) || part < 0
        : typeof part !== 'string'
    )
      return undefined
    if (!Object.prototype.hasOwnProperty.call(value, part)) return undefined
    value = (value as any)[part]
  }
  return value
}

export function formatJsonPath(path: JsonPath): string {
  return path.reduce<string>(
    (text, key) =>
      typeof key === 'number'
        ? `${text}[${key}]`
        : /^[a-zA-Z_$][\w$]*$/.test(key)
          ? `${text}.${key}`
          : `${text}[${JSON.stringify(key)}]`,
    'data'
  )
}

export function asTable(result: FetchConfigResult, path: JsonPath = []): ArrayColumnsResult {
  if (result.dataType === 'params') throw new Error('Parameters are not a dataset')
  const rows = valueAtPath(result.data, path)
  if (!isRows(rows))
    throw new Error(
      `Dataset ${result.datasetId}: ${formatJsonPath(path)} must be an array of objects`
    )
  return {
    datasetId: result.datasetId,
    dataType: 'array_columns',
    data: rows,
    meta: {
      name: result.dataType === 'array_columns' ? result.meta.name : 'JSON',
      columns:
        result.dataType === 'array_columns' && path.length === 0
          ? result.meta.columns
          : [...new Set(rows.flatMap((row) => Object.keys(row)))],
    },
  }
}
