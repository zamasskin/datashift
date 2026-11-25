import type { FetchConfig } from './fetchсonfigs.js'

/** Dependencies retain execution order; SQL may reference earlier datasets through placeholders. */
export function flowDependencies(config: FetchConfig, configs: FetchConfig[] = []): string[] {
  if (config.type === 'function') {
    const index = configs.findIndex((item) => item.id === config.id)
    return configs.slice(0, index < 0 ? configs.length : index).map((item) => item.id)
  }
  if (config.type === 'merge')
    return [...new Set([config.params.datasetLeftId, config.params.datasetRightId].filter(Boolean))]
  if (config.type === 'modification')
    return config.params.datasetId ? [config.params.datasetId] : []
  const text = JSON.stringify(config.params)
  return [
    ...new Set(
      [
        config.inputDatasetId,
        ...[...text.matchAll(/\{([^{}.\s]+)\./g)]
          .map((match) => match[1])
          .filter((id) => id !== 'params'),
      ].filter((id): id is string => !!id)
    ),
  ]
}

export function flowDependents(configs: FetchConfig[], id: string): FetchConfig[] {
  const affected = new Set([id])
  let changed = true
  while (changed) {
    changed = false
    for (const config of configs) {
      if (
        !affected.has(config.id) &&
        flowDependencies(config, configs).some((parent) => affected.has(parent))
      ) {
        affected.add(config.id)
        changed = true
      }
    }
  }
  return configs.filter((config) => config.id !== id && affected.has(config.id))
}

export function flowLevels(configs: FetchConfig[]): number[][] {
  const depths = new Map<string, number>()
  const levels: number[][] = []
  configs.forEach((config, index) => {
    const depth = Math.max(
      0,
      ...flowDependencies(config, configs).map((id) => (depths.get(id) ?? -1) + 1)
    )
    depths.set(config.id, depth)
    ;(levels[depth] ||= []).push(index)
  })
  return levels
}

export function flowAncestors(configs: FetchConfig[], id: string): FetchConfig[] {
  const needed = new Set([id])
  let changed = true
  while (changed) {
    changed = false
    for (const config of configs)
      if (needed.has(config.id)) {
        for (const parent of flowDependencies(config, configs))
          if (!needed.has(parent)) {
            needed.add(parent)
            changed = true
          }
      }
  }
  return configs.filter((config) => needed.has(config.id))
}
