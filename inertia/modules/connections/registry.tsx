import type { ComponentType } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import type { z } from 'zod'
import { schemaInsert } from './config'
import { SqlDataSourceFormConfig, SqliteDataSourceFormConfig } from './forms'

type ConnectionUi = {
  type: string
  title: string
  icon: string
  Form: ComponentType<{ form: UseFormReturn<z.infer<typeof schemaInsert>> }>
}

export const connectionModules: ConnectionUi[] = [
  { type: 'mysql', title: 'MySQL', icon: '/icons/mysql.png', Form: SqlDataSourceFormConfig },
  {
    type: 'postgres',
    title: 'PostgreSQL',
    icon: '/icons/postgresql.png',
    Form: SqlDataSourceFormConfig,
  },
  { type: 'sqlite', title: 'SQLite', icon: '/icons/sqlite.png', Form: SqliteDataSourceFormConfig },
  {
    type: 'clickhouse',
    title: 'ClickHouse',
    icon: '/icons/clickhouse.png',
    Form: SqlDataSourceFormConfig,
  },
]

export function getConnectionModule(type: string) {
  return connectionModules.find((module) => module.type === type)
}
