import type { FetchConfig } from '#interfaces/fetchсonfigs'
import { SqlCard } from './sql/card'
import { SqlDataset } from './sql/dataset'
import { SqlBuilderCard } from './sql_builder/card'
import { SqlBuilderDataset } from './sql_builder/dataset'
import { MergeCard } from './merge/card'
import { MergeDataset } from './merge/dataset'
import { ModificationCard } from './modification/card'
import { ModificationDataset } from './modification/dataset'

export type DatasetModuleUi = {
  type: FetchConfig['type']
  labelKey: string
  label: string
  renderCard: (props: {
    config: FetchConfig
    suggestions: Record<string, string[]>
    isLoading: boolean
    page: number
    onChangePage: (page: number) => void
    onRemove: (id: string) => void
    onSave: (config: FetchConfig) => void
  }) => React.ReactNode
  renderEditor: (props: {
    config?: FetchConfig
    saveBtnName?: string
    datasetLabels?: Record<string, string>
    onCloseAutoFocus?: (event: Event) => void
    open: boolean
    suggestions: Record<string, string[]>
    isLoading: boolean
    onOpenChange: (open: boolean) => void
    onSave: (config: FetchConfig) => void
  }) => React.ReactNode
}

export const datasetModules: DatasetModuleUi[] = [
  {
    type: 'sql',
    labelKey: 'migrations.edit.datasetMenu.sql',
    label: 'SQL запрос',
    renderCard: (p) => <SqlCard {...p} config={p.config as any} onUpdate={p.onSave} />,
    renderEditor: (p) => <SqlDataset {...p} config={p.config as any} />,
  },
  {
    type: 'sql_builder',
    labelKey: 'migrations.edit.datasetMenu.sqlBuilder',
    label: 'Редактор запроса',
    renderCard: (p) => <SqlBuilderCard {...p} config={p.config as any} />,
    renderEditor: (p) => <SqlBuilderDataset {...p} config={p.config as any} />,
  },
  {
    type: 'merge',
    labelKey: 'migrations.edit.datasetMenu.merge',
    label: 'Объединение',
    renderCard: (p) => <MergeCard {...p} config={p.config as any} />,
    renderEditor: (p) => <MergeDataset {...p} config={p.config as any} />,
  },
  {
    type: 'modification',
    labelKey: 'migrations.edit.datasetMenu.modification',
    label: 'Модификация',
    renderCard: (p) => <ModificationCard {...p} config={p.config as any} />,
    renderEditor: (p) => <ModificationDataset {...p} config={p.config as any} />,
  },
]

export function getDatasetModuleUi(type: string) {
  return datasetModules.find((module) => module.type === type)
}
