export type UpdateOn = {
  tableColumn: string
  aliasColumn: string
  operator: '=' | '!=' | '<' | '<=' | '>' | '>='
  cond?: 'and' | 'or'
}

export const saveStrategies = ['upsert', 'replace', 'insert', 'update'] as const
export type SaveStrategy = (typeof saveStrategies)[number]

export type SaveMapping = {
  id: string
  destinationId: number
  table: string
  savedMapping: Record<string, string>[]
  strategy?: SaveStrategy
  /** Omitted means all mapped fields; an explicit selection must not be empty. */
  updateColumns?: string[]
  updateOn: UpdateOn[]
}
