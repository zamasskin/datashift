import type { DatasetModule, SinkModule } from './contracts.js'
import SqlConfigService from '#services/sql_config_service'
import SqlBuilderConfigService from '#services/sql_builder_config_service'
import MergeConfigService from '#services/merge_config_service'
import ModificationConfigService from '#services/modification_config_service'
import { sqlSink } from './sql/sink.js'
import FunctionConfigService from './function/server.js'

const datasets = new Map<string, DatasetModule>([
  [
    'function',
    {
      type: 'function',
      execute: (config, inputs) => new FunctionConfigService().execute(config as any, inputs),
    },
  ],
  [
    'sql',
    {
      type: 'sql',
      execute: (config, inputs, batchSize) =>
        new SqlConfigService(batchSize).execute(config as any, inputs),
    },
  ],
  [
    'sql_builder',
    {
      type: 'sql_builder',
      execute: (config, inputs, batchSize) =>
        new SqlBuilderConfigService(batchSize).execute(config as any, inputs),
    },
  ],
  [
    'merge',
    {
      type: 'merge',
      execute: (config, inputs) => new MergeConfigService().execute(config as any, inputs),
    },
  ],
  [
    'modification',
    {
      type: 'modification',
      execute: (config, inputs) => new ModificationConfigService().execute(config as any, inputs),
    },
  ],
])

const sinks = new Map<string, SinkModule>([['sql', sqlSink]])

export function getDatasetModule(type: string): DatasetModule {
  const module = datasets.get(type)
  if (!module) throw new Error(`Unsupported fetch config type: ${type}`)
  return module
}

export function getSinkModule(type: string): SinkModule {
  const module = sinks.get(type)
  if (!module) throw new Error(`Unsupported sink type: ${type}`)
  return module
}
