export type UpdateOn = {
  tableColumn: string
  aliasColumn: string
  operator: '=' | '!=' | '<' | '<=' | '>' | '>='
  cond?: 'and' | 'or'
}

export type SaveMapping = {
  id: string
  destinationId: number
  table: string
  savedMapping: Record<string, string>[]
  updateOn: UpdateOn[]
}
