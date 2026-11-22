import type { FetchConfig, FetchConfigResult } from '#interfaces/fetchсonfigs'
import type { SaveMapping } from '#interfaces/save_mapping'

export interface DatasetModule {
  readonly type: FetchConfig['type']
  execute(
    config: FetchConfig,
    inputs: FetchConfigResult[],
    batchSize: number
  ): AsyncGenerator<FetchConfigResult>
}

export interface SinkModule {
  readonly type: string
  write(mapping: SaveMapping, rows: Record<string, any>[]): Promise<number>
}
