import SqlService from './service.js'
import type { SinkModule } from '../contracts.js'

export const sqlSink: SinkModule = {
  type: 'sql',
  write: (mapping, rows) => new SqlService().applySaveMappingToRows(mapping, rows),
}
