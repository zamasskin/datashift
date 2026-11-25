import app from '@adonisjs/core/services/app'
import type { FetchConfigResult } from '#interfaces/fetchсonfigs'
import type { FunctionConfig } from '#interfaces/function_config'
import { runFunction, type FunctionBlock, type FunctionOptions } from './runner.js'

export default class FunctionConfigService {
  async *execute(
    config: FunctionConfig,
    inputs: FetchConfigResult[]
  ): AsyncGenerator<FetchConfigResult> {
    const blocks: FunctionBlock[] = inputs
      .filter((item) => item.dataType !== 'params')
      .map((item) => ({
        id: item.datasetId,
        label: item.block?.label || item.datasetId,
        type: item.block?.type || (item.dataType === 'json' ? 'function' : 'sql'),
        data: item.data,
      }))
    try {
      const data = await runFunction(
        config.params.code,
        inputs.find((item) => item.dataType === 'params')?.data || {},
        blocks,
        app.config.get<FunctionOptions>('datashift.functions'),
        config.params.entrypoint
      )
      yield { datasetId: config.id, dataType: 'json', data }
    } catch (error) {
      throw new Error(`Function ${config.id}: ${(error as Error).message}`, { cause: error })
    }
  }
}
