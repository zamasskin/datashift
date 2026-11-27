import { useEffect, useId, useRef, useState } from 'react'
import type { FetchConfig } from '#interfaces/fetchсonfigs'
import type { SaveMapping } from '#interfaces/save_mapping'
import { flowDependencies, flowDependents, flowLevels } from '#interfaces/fetch_flow'
import {
  ArrowDown,
  Database,
  Code2,
  GitMerge,
  SlidersHorizontal,
  Upload,
  AlertCircle,
  Settings2,
  MoreHorizontal,
  Eye,
  Trash,
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
} from '~/components/ui/dropdown-menu'
import { cn } from '~/lib/utils'
import { useI18n } from '~/hooks/useI18nLocal'

export type FlowNodeAction =
  | 'sql'
  | 'sql_builder'
  | 'merge'
  | 'modification'
  | 'function'
  | 'output'
  | 'delete'
  | 'preview'
type Props = {
  configs: FetchConfig[]
  mappings: SaveMapping[]
  selected: string
  onSelect: (id: string) => void
  onConfigure: (id: string) => void
  onAction: (id: string, action: FlowNodeAction) => void
  sources: { id: number; name: string }[]
  destinations: { id: number; name: string }[]
  issues: Record<string, string[]>
  className?: string
}
export function FlowCanvas({
  configs,
  mappings,
  selected,
  onSelect,
  onConfigure,
  onAction,
  sources,
  destinations,
  issues,
  className,
}: Props) {
  const { t } = useI18n()
  const f = (key: string) => t(`migrations.flow.${key}`)
  const viewportRef = useRef<HTMLDivElement>(null)
  const [viewportWidth, setViewportWidth] = useState(0)
  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    const observer = new ResizeObserver(() => setViewportWidth(viewport.clientWidth))
    observer.observe(viewport)
    setViewportWidth(viewport.clientWidth)
    return () => observer.disconnect()
  }, [])
  const markerId = useId().replace(/:/g, '')
  const levels = flowLevels(configs)
  const output = configs.at(-1)
  const compact = viewportWidth < 640
  const nodeWidth = compact ? Math.max(160, Math.min(240, viewportWidth - 48)) : 240
  const rows = [
    ...levels.map((level) => level.map((index) => configs[index].id)),
    ...(mappings.length ? [mappings.map((mapping) => `destination:${mapping.id}`)] : []),
  ]
  const columns = compact ? 1 : Math.max(1, Math.floor((viewportWidth + 12) / 284))
  const layout = rows.flatMap((row) =>
    Array.from({ length: Math.ceil(row.length / columns) }, (_, index) =>
      row.slice(index * columns, (index + 1) * columns)
    )
  )
  const width = Math.max(viewportWidth, nodeWidth + 48)
  const height = Math.max(1, layout.length) * 160 - 16
  const positions = new Map<string, { x: number; y: number }>()
  layout.forEach((row, index) =>
    row.forEach((id, column) =>
      positions.set(id, {
        x: (width - (row.length * (nodeWidth + 44) - 44)) / 2 + column * (nodeWidth + 44),
        y: index * 160 + 16,
      })
    )
  )
  const edges = configs.flatMap((config) =>
    flowDependencies(config, configs).map((parent) => ({ from: parent, to: config.id }))
  )
  if (output)
    mappings.forEach((mapping) => edges.push({ from: output.id, to: `destination:${mapping.id}` }))
  const nodes = [
    ...configs.map((config) => {
      const sourceId = 'sourceId' in config.params ? config.params.sourceId : null
      const parents = flowDependencies(config, configs).map(
        (id) => configs.find((item) => item.id === id)?.label || id
      )
      return {
        id: config.id,
        name: config.label || config.id,
        subtitle:
          sourceId !== null
            ? sources.find((source) => source.id === sourceId)?.name || f('missingSource')
            : parents.join(' + '),
        type: config.type,
        isOutput: output?.id === config.id,
        Icon:
          config.type === 'function'
            ? Code2
            : config.type === 'merge'
              ? GitMerge
              : config.type === 'modification'
                ? SlidersHorizontal
                : Database,
        destination: false,
      }
    }),
    ...mappings.map((mapping) => ({
      id: `destination:${mapping.id}`,
      name: mapping.table || mapping.id,
      subtitle:
        destinations.find((item) => item.id === mapping.destinationId)?.name ||
        f('missingDestination'),
      type: 'destination',
      isOutput: false,
      Icon: Upload,
      destination: true,
    })),
  ]
  return (
    <div
      ref={viewportRef}
      className={cn('rounded-lg border bg-muted/20', className)}
      aria-label={f('diagram')}
    >
      <div className="relative" style={{ width, height, minWidth: '100%' }}>
        <svg
          className="absolute inset-0 pointer-events-none text-muted-foreground/50"
          width={width}
          height={height}
          aria-hidden="true"
        >
          <defs>
            <marker
              id={markerId}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
            </marker>
          </defs>
          {edges.map(({ from, to }, index) => {
            const a = positions.get(from),
              b = positions.get(to)
            if (!a || !b) return null
            const x = a.x + nodeWidth / 2,
              y = a.y + 112,
              endX = b.x + nodeWidth / 2,
              endY = b.y
            // Route links that skip mobile rows beside the intervening cards.
            const path =
              compact && b.y - a.y > 160
                ? `M ${a.x} ${a.y + 56} H 8 V ${b.y - 16} Q 8 ${b.y - 8}, 16 ${b.y - 8} H ${endX - 8} Q ${endX} ${b.y - 8}, ${endX} ${endY}`
                : `M ${x} ${y} C ${x} ${y + 24}, ${endX} ${endY - 24}, ${endX} ${endY}`
            return (
              <path
                key={index}
                d={path}
                stroke="currentColor"
                strokeWidth={1.5}
                fill="none"
                markerEnd={`url(#${markerId})`}
              />
            )
          })}
        </svg>
        {nodes.map((node) => {
          const pos = positions.get(node.id)!,
            Icon = node.Icon
          return (
            <div
              key={node.id}
              role="group"
              aria-label={`${f('block')} ${node.name}`}
              className={cn(
                'absolute h-28 rounded-xl border bg-card shadow-sm transition-colors hover:border-primary/60',
                selected === node.id && 'border-primary ring-1 ring-primary',
                issues[node.id]?.length && 'border-destructive/60'
              )}
              style={{ left: pos.x, top: pos.y, width: nodeWidth }}
            >
              <button
                type="button"
                onClick={() => onSelect(node.id)}
                aria-pressed={selected === node.id}
                aria-label={`${f(node.destination ? 'selectDestination' : 'select')} ${node.name}`}
                className="flex h-full w-full flex-col gap-2 rounded-xl p-3 text-left focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="flex w-full items-center gap-2 pr-7">
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate font-medium text-sm">{node.name}</span>
                  {issues[node.id]?.length > 0 && (
                    <AlertCircle className="size-4 shrink-0 text-destructive" />
                  )}
                </span>
                <span
                  className="w-full truncate text-xs text-muted-foreground"
                  title={node.subtitle}
                >
                  {node.subtitle}
                </span>
                <span className="flex w-full items-center gap-1 pr-6 text-xs text-muted-foreground">
                  {node.isOutput ? (
                    <>
                      <ArrowDown className="size-3" />
                      {f('output')}
                    </>
                  ) : node.type === 'function' ? (
                    t('functions.name')
                  ) : node.type === 'merge' ? (
                    t('migrations.edit.datasetMenu.merge')
                  ) : (
                    f(node.type)
                  )}
                </span>
              </button>
              <button
                type="button"
                className="absolute right-2 top-2 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                aria-label={`${f('configureNode')} ${node.name}`}
                onClick={() => onConfigure(node.id)}
              >
                <Settings2 className="size-4" />
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="absolute bottom-2 right-2 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label={`${f('nodeActions')} ${node.name}`}
                  >
                    <MoreHorizontal className="size-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem onSelect={() => onAction(node.id, 'preview')}>
                    <Eye />
                    {f('preview')}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onConfigure(node.id)}>
                    <Settings2 />
                    {f('configureNode')}
                  </DropdownMenuItem>
                  {!node.destination && (
                    <>
                      <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                          <Database className="mr-2 size-4" />
                          {f('queryAfter')}
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent>
                          <DropdownMenuItem onSelect={() => onAction(node.id, 'sql')}>
                            {t('migrations.edit.datasetMenu.sql')}
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => onAction(node.id, 'sql_builder')}>
                            {t('migrations.edit.datasetMenu.sqlBuilder')}
                          </DropdownMenuItem>
                        </DropdownMenuSubContent>
                      </DropdownMenuSub>
                      <DropdownMenuItem onSelect={() => onAction(node.id, 'merge')}>
                        <GitMerge />
                        {f('mergeWith')}
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => onAction(node.id, 'function')}>
                        <Code2 />
                        {t('functions.name')}
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => onAction(node.id, 'modification')}>
                        <SlidersHorizontal />
                        {f('transform')}
                      </DropdownMenuItem>
                      {!node.isOutput && (
                        <DropdownMenuItem
                          disabled={flowDependents(configs, node.id).length > 0}
                          onSelect={() => onAction(node.id, 'output')}
                        >
                          <ArrowDown />
                          {f('useAsOutput')}
                        </DropdownMenuItem>
                      )}
                    </>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => onAction(node.id, 'delete')}
                  >
                    <Trash />
                    {f('remove')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )
        })}
        {!configs.length && (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-sm text-muted-foreground">
            {f('empty')}
          </div>
        )}
      </div>
    </div>
  )
}
