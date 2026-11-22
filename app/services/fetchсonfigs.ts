import { getDatasetModule } from '../modules/registry.js'
import { FetchConfig, FetchConfigMeta, FetchConfigResult } from '#interfaces/fetchсonfigs'

export default class FetchConfigService {
  constructor(private readonly limit = 100) {}

  async *execute(
    configList: FetchConfig[],
    resultList: FetchConfigResult[]
  ): AsyncGenerator<{ data: FetchConfigResult; meta: FetchConfigMeta }> {
    // Рекурсивная обработка: каждый ранее полученный датасет является родителем,
    // поэтому запускаем «хвост» для каждого результата «головы».
    if (configList.length === 0) {
      return
    }

    const [head, ...tail] = configList
    for await (const data of this.executeOne(head, resultList)) {
      if (tail.length === 0) {
        // Последний конфиг в цепочке — отдаём конечный результат
        yield { data, meta: this.parseMeta([...resultList, data]) }
      } else {
        // Пробрасываем родительскую цепочку дальше
        for await (const result of this.execute(tail, [...resultList, data])) {
          yield result
        }
      }
    }
  }

  private executeOne(
    config: FetchConfig,
    lastData: FetchConfigResult[]
  ): AsyncGenerator<FetchConfigResult> {
    return getDatasetModule(config.type).execute(config, lastData, this.limit)
  }

  private parseMeta(resultList: FetchConfigResult[]): FetchConfigMeta {
    const paramsItem = resultList.find((item) => item.dataType === 'params')
    const progressList = resultList
      .map((item) => item?.progress)
      .filter((progress) => typeof progress === 'number')

    const suggestions: Record<string, string[]> = {}
    for (const item of resultList) {
      if (item.dataType === 'params') {
        suggestions['params'] = Object.keys(item.data || {})
      }

      if (item.dataType === 'array_columns') {
        suggestions[item.datasetId] = item.meta.columns
      }
    }

    return {
      params: paramsItem?.data || {},
      progressList,
      suggestions,
    }
  }
}
