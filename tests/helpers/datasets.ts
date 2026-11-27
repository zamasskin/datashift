import type { ArrayColumnsResult } from '#interfaces/fetchсonfigs'

export function dataset(
  datasetId: string,
  data: Record<string, any>[] = [],
  columns?: string[]
): ArrayColumnsResult {
  return {
    datasetId,
    dataType: 'array_columns',
    data,
    meta: { name: datasetId, columns: columns ?? [...new Set(data.flatMap(Object.keys))] },
  }
}

export async function collect<T>(items: AsyncIterable<T>): Promise<T[]> {
  const result: T[] = []
  for await (const item of items) result.push(item)
  return result
}
