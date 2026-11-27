import { FetchConfig, FetchConfigResult } from '#interfaces/fetchсonfigs'
import type { SqlConfig } from '#interfaces/sql_config'
import type { SqlBuilderConfig } from '#interfaces/sql_builder_config'
import type { MergeConfig } from '#interfaces/merge_config'
import type { ModificationConfig } from '#interfaces/modification_config'
import type { DateParamValue, Param } from '#interfaces/params'
import DataSource from '#models/data_source'
import DataDestination from '#models/data_destination'
import Migration from '#models/migration'
import ErrorLog from '#models/error_log'
import CronSchedule from '#models/cron_schedule'
import type CronSchedulerService from '#services/cron_scheduler_service'
import type { HttpContext } from '@adonisjs/core/http'
import vine from '@vinejs/vine'
import { ParamsService } from '#services/params_service'
import FetchConfigService from '#services/fetchсonfigs'
import MigrationRun from '#models/migration_run'
import MigrationRunnerService, { RunPayload } from '#services/migration_runner_service'
import logger from '@adonisjs/core/services/logger'
import app from '@adonisjs/core/services/app'
import { functionEditorLibraries } from '#services/function_editor_service'

export default class MigrationsController {
  async index({ inertia, request, i18n }: HttpContext) {
    const page = Number(request.input('page') || 1)
    const perPage = Number(request.input('perPage') || 10)
    const migrations = await Migration.query()
      .orderBy('createdAt', 'desc')
      .orderBy('id', 'desc')
      .paginate(page, perPage)

    const messages = {
      home: {
        title: i18n.t('migrations.home.title'),
        add: i18n.t('migrations.home.add'),
        createTitle: i18n.t('migrations.home.createTitle'),
        createDescription: i18n.t('migrations.home.createDescription'),
        nameLabel: i18n.t('migrations.home.nameLabel'),
        cancel: i18n.t('migrations.home.cancel'),
        submit: i18n.t('migrations.home.submit'),
        table: {
          id: i18n.t('migrations.home.table.id'),
          name: i18n.t('migrations.home.table.name'),
          activity: i18n.t('migrations.home.table.activity'),
          created: i18n.t('migrations.home.table.created'),
          actions: i18n.t('migrations.home.table.actions'),
          statusActive: i18n.t('migrations.home.table.statusActive'),
          statusInactive: i18n.t('migrations.home.table.statusInactive'),
          run: i18n.t('migrations.home.table.run'),
          open: i18n.t('migrations.home.table.open'),
          delete: i18n.t('migrations.home.table.delete'),
          noData: i18n.t('migrations.home.table.noData'),
        },
        errors: {
          invalidName: i18n.t('migrations.home.errors.invalidName'),
        },
        toast: {
          deleted: i18n.t('migrations.home.toast.deleted'),
          deleteFailed: i18n.t('migrations.home.toast.deleteFailed'),
          runStarted: i18n.t('migrations.home.toast.runStarted', { id: '{id}' }),
          runFailed: i18n.t('migrations.home.toast.runFailed', { id: '{id}' }),
        },
        confirmDelete: i18n.t('migrations.home.confirmDelete', { id: '{id}' }),
      },
    }

    return inertia.render('migrations/home', {
      migrations,
      messages,
      pageTitle: messages.home.title,
    })
  }

  async show({ inertia, params, request, i18n }: HttpContext) {
    const migration = await Migration.findOrFail(params.id)
    const page = Math.max(1, Math.floor(Number(request.input('page')) || 1))
    const runs = await MigrationRun.query()
      .where('migrationId', migration.id)
      .preload('errorLogs', (query) =>
        query.select('id', 'migrationRunId', 'message', 'occurredAt')
      )
      .orderBy('id', 'desc')
      .paginate(page, 10)
    const currentRuns = await MigrationRun.query()
      .where('migrationId', migration.id)
      .where('status', 'running')
      .orderBy('id', 'desc')
    const latestRun = await MigrationRun.query()
      .where('migrationId', migration.id)
      .orderBy('id', 'desc')
      .first()
    const latestError = await ErrorLog.query()
      .where('migrationId', migration.id)
      .orderBy('id', 'desc')
      .select('id', 'migrationRunId', 'message', 'occurredAt')
      .first()
    const schedules = await CronSchedule.query()
      .where('migrationId', migration.id)
      .where('isActive', true)
    const scheduler = (
      globalThis as typeof globalThis & { DATASHIFT_CRON_SCHEDULER?: CronSchedulerService }
    ).DATASHIFT_CRON_SCHEDULER
    const nextRuns = migration.isActive
      ? schedules
          .map((job) => scheduler?.getNextRunAt(job.id))
          .filter((date) => date !== null && date !== undefined)
          .sort((a, b) => a.toMillis() - b.toMillis())
      : []
    return inertia.render('migrations/show', {
      migration,
      runs: runs.serialize(),
      currentRuns,
      latestRun,
      latestError,
      scheduleInfo: {
        enabled: migration.isActive && schedules.length > 0,
        nextRunAt: nextRuns[0]?.toISO() ?? null,
      },
      dataSources: await DataSource.query().select('id', 'name'),
      dataDestinations: await DataDestination.query().select('id', 'name'),
      pageTitle: i18n.t('migrations.overview.title'),
    })
  }

  async edit({ inertia, params, i18n }: HttpContext) {
    const dataSources = await DataSource.query().preload('user')
    const migration = await Migration.findOrFail(params.id)
    const moduleTypes = await functionEditorLibraries(app.config.get('datashift.functions.modules'))

    return inertia.render('migrations/edit', {
      migration,
      dataSources,
      dataDestinations: await DataDestination.query().preload('user'),
      functionModules: app.config.get('datashift.functions.modules'),
      functionLibraries: moduleTypes.libraries,
      functionTypedModules: moduleTypes.typedModules,
      pageTitle: i18n.t('migrations.edit.title'),
    })
  }

  async store({ request, response, auth, i18n }: HttpContext) {
    const name = request.input('name') as string
    if (name && typeof name === 'string') {
      const migration = await Migration.create({
        name,
        isActive: true,
        fetchConfigs: [],
        saveMappings: [],
        cronExpression: null,
        createdBy: auth.user?.id,
      })

      response.redirect(`/migrations/${migration.id}/edit`)
    } else {
      return response.status(422).send({ error: i18n.t('migrations.errors.invalidName') })
    }
  }

  async update({ params, request, response, inertia, i18n }: HttpContext) {
    const id = Number(params.id)
    if (!Number.isFinite(id)) {
      return response.status(404).send({ error: i18n.t('migrations.errors.notFound') })
    }

    const schema = vine.compile(
      vine.object({
        name: vine.string().trim().minLength(3).maxLength(64),
        isActive: vine.boolean(),
        fetchConfigs: vine.array(this.makeFetchConfigSchema()),
        // Validate SaveMapping[] according to app/interfaces/save_mapping.ts
        saveMappings: vine.array(this.makeSaveMappingSchema()),
        params: this.makeParamsSchema(),
      })
    )

    const migration = await Migration.find(id)
    if (!migration) {
      return response.status(404).send({ error: i18n.t('migrations.errors.notFound') })
    }

    try {
      const body = this.fetchConfigBody(request)
      const data = await schema.validate(body)

      // Явно присваиваем поля, чтобы избежать TS-конфликта union по fetchConfigs
      const { fetchConfigs, ...rest } = data
      migration.merge(rest as any)
      migration.fetchConfigs = fetchConfigs as any
      await migration.save()

      return response.redirect(`/migrations/${migration.id}/edit`)
    } catch (error: any) {
      console.log(error)
      const fieldErrors = this.mapVineErrors(error, i18n)
      return inertia.render('migrations/edit', { migration, errors: fieldErrors }, { status: 422 })
    }
  }

  async destroy({ request, response, i18n }: HttpContext) {
    try {
      // Опциональный редирект после удаления (для Inertia-визитов из страниц редактирования)
      const redirectTo = String(request.input('redirectTo') || '')
      const { ids } = await this.validateDeleteIds(request)
      const uniqueIds = Array.from(new Set(ids))

      // Проверяем, какие записи существуют и принадлежат текущему пользователю
      const existing = await Migration.query().whereIn('id', uniqueIds)

      const existingIds = existing.map((r) => r.id)
      const nonExistingIds = uniqueIds.filter((id) => !existingIds.includes(id))

      if (nonExistingIds.length > 0) {
        return response.status(422).send({
          error: i18n.t('migrations.errors.idsNotExist', { ids: nonExistingIds.join(', ') }),
        })
      }

      for (const migration of existing) await migration.delete()

      // Если явно указали куда перейти — делаем редирект, чтобы Inertia выполнил визит
      if (redirectTo) return response.redirect(redirectTo)
      // По умолчанию — редиректим на список миграций, чтобы избежать показа JSON-ответа в браузере
      return response.redirect('/migrations')
    } catch (error) {
      return response.status(500).send({ error: i18n.t('migrations.errors.internal') })
    }
  }

  async fetchConfigTest({ request }: HttpContext) {
    try {
      const fetchConfigSchema = this.makeFetchConfigSchema()

      const schema = vine.compile(
        vine.object({
          fetchConfigs: vine.array(fetchConfigSchema),
          params: this.makeParamsSchema(),
          pages: vine.record(vine.number()).optional(),
          includeResults: vine.boolean().optional(),
        })
      )

      const body = this.fetchConfigBody(request)
      const data = await schema.validate(body)
      const params = this.normalizeParams(data.params)
      const fetchConfigsBase = this.normalizeFetchConfigs(data.fetchConfigs)
      const fetchConfigs = this.applyPreviewPages(fetchConfigsBase, data.pages || {})

      const paramsService = new ParamsService()
      const limitPreview = Number(app.config.get('datashift.limitPreview')) || undefined
      const results: Record<string, FetchConfigResult> = {}
      const fetchConfigService = new FetchConfigService(
        limitPreview,
        data.includeResults
          ? (result) => {
              if (result.dataType !== 'params') results[result.datasetId] = result
            }
          : undefined
      )

      const paramsSource = paramsService.getSource(params)
      const initialResults: FetchConfigResult[] = [{ dataType: 'params', data: paramsSource }]
      if (fetchConfigs.length === 0) {
        return initialResults
      }

      // Получаем первый результат конечного конфига через AsyncGenerator.next()
      const generator = fetchConfigService.execute(fetchConfigs, initialResults)
      try {
        const { value, done } = await generator.next()
        if (done) return { error: 'Нет данных' }
        return data.includeResults ? { ...value, results } : value
      } finally {
        await generator.return(undefined)
      }
    } catch (error: any) {
      return { error: error.message }
    }
  }

  async run({ request }: HttpContext) {
    const schema = vine.compile(
      vine.object({
        id: vine.number().positive(),
        fetchConfigs: vine.array(this.makeFetchConfigSchema()),
        saveMappings: vine.array(this.makeSaveMappingSchema()),
        params: this.makeParamsSchema(),
        channelId: vine.string().optional(),
      })
    )

    const body = this.fetchConfigBody(request)
    const data = await schema.validate(body)
    const normalized: RunPayload = {
      id: Number(data.id),
      fetchConfigs: this.normalizeFetchConfigs(data.fetchConfigs),
      saveMappings: Array.isArray(data.saveMappings) ? data.saveMappings : [],
      params: this.normalizeParams(data.params),
      trigger: 'manual',
    }

    // Запускаем миграцию в фоне (с безопасной обработкой ошибок, чтобы приложение не падало)
    void (async () => {
      const runner = new MigrationRunnerService()
      try {
        await runner.run(normalized)
        logger.info(`Migration ${normalized.id} completed`)
      } catch (e: any) {
        // Логируем ошибку, но не пробрасываем её дальше — чтобы избежать фатального падения
        const msg = e?.message || String(e)
        logger.error(`Migration ${normalized.id} failed: ${msg}`)
      }
    })()

    // Быстрый ответ REST-запуска
    return { started: true, id: normalized.id }
  }

  /**
   * Запуск миграции по её ID, используя сохранённые конфиги
   * Удобно для быстрого запуска из списка без передачи всей конфигурации
   */
  async runById({ request, response, i18n }: HttpContext) {
    const rawId = request.input('id')
    const id = Number(rawId)
    if (!Number.isFinite(id) || id <= 0) {
      return response.status(422).send({ error: i18n.t('migrations.errors.invalidId') })
    }

    void (async () => {
      const runner = new MigrationRunnerService()
      try {
        await runner.runById(id, 'manual')
        logger.info(`Migration ${id} completed`)
      } catch (e: any) {
        const msg = e?.message || String(e)
        logger.error(`Migration ${id} failed: ${msg}`)
      }
    })()

    return response.ok({ started: true, id })
  }

  async stop({ request, response, i18n }: HttpContext) {
    const migrationId = String(request.input('migrationId') || '')
    const trigger = String(request.input('trigger') || 'manual')
    if (!migrationId) {
      response.status(400)
      return response.send({ error: i18n.t('migrations.errors.missingMigrationId') })
    }

    const lastRun = await MigrationRun.query()
      .where('migrationId', migrationId)
      .where('status', 'running')
      .where('trigger', trigger)
      .orderBy('createdAt', 'desc')
      .first()

    if (!lastRun) {
      return response.status(404).send({
        error: i18n.t('migrations.errors.notRunningWithTrigger', { trigger }),
        migrationId,
      })
    }

    await lastRun.merge({ status: 'canceled' })
    await lastRun.save()

    return response.ok({ stopped: true, migrationId, trigger })
  }

  /**
   * Преобразует ошибки Vine в { field: message }.
   * Добавляет префикс "config." для вложенных полей конфигурации.
   */
  private mapVineErrors(error: any, i18n: HttpContext['i18n']): Record<string, string> {
    const fieldErrors: Record<string, string> = {}
    if (error?.messages && Array.isArray(error.messages)) {
      for (const e of error.messages) {
        if (!e.field || !e.message) continue
        const fieldName = String(e.field)
        switch (fieldName) {
          case 'name':
            fieldErrors[fieldName] = i18n.t('migrations.validation.nameInvalid')
            break
          case 'isActive':
            fieldErrors[fieldName] = i18n.t('migrations.validation.isActiveInvalid')
            break
          case 'cronExpression':
            fieldErrors[fieldName] = i18n.t('migrations.validation.cronInvalid')
            break
          default:
            fieldErrors[fieldName] = i18n.t('migrations.validation.valueInvalid')
            break
        }
      }
    }
    return fieldErrors
  }
  /**
   * Валидация массива идентификаторов для удаления
   */
  private async validateDeleteIds(request: HttpContext['request']): Promise<{ ids: number[] }> {
    const schema = vine.compile(
      vine.object({
        ids: vine.array(vine.number().withoutDecimals().positive()).minLength(1),
      })
    )

    return schema.validate(request.only(['ids']))
  }

  private fetchConfigBody(request: HttpContext['request']) {
    const body = request.all()
    // The JSON body parser converts empty strings to null. Empty JSON keys are
    // valid path segments, so preserve only these arrays from the original body.
    if (request.is(['json']) && request.raw()) {
      const raw = JSON.parse(request.raw()!)
      if (Array.isArray(body.fetchConfigs) && Array.isArray(raw.fetchConfigs)) {
        body.fetchConfigs = body.fetchConfigs.map((config: any, index: number) => {
          if (config?.type !== 'merge') return config
          const params = { ...config.params }
          for (const key of ['leftArrayPath', 'rightArrayPath']) {
            if (Object.hasOwn(raw.fetchConfigs[index]?.params || {}, key))
              params[key] = raw.fetchConfigs[index].params[key]
          }
          return { ...config, params }
        })
      }
    }
    return body
  }

  /** Normalize validated configurations without losing labels or JSON paths. */
  private normalizeFetchConfigs(items: unknown[]): FetchConfig[] {
    const list = Array.isArray(items) ? (items as any[]) : []
    return list.map((c: any) => {
      const common = {
        label: c.label,
        inputDatasetId: c.inputDatasetId ? String(c.inputDatasetId) : undefined,
      }
      switch (c?.type as string) {
        case 'function':
          return {
            type: 'function',
            id: String(c.id),
            params: {
              code: String(c.params.code),
              ...(c.params.entrypoint ? { entrypoint: c.params.entrypoint } : {}),
            },
            ...common,
          }
        case 'sql': {
          const cfg: SqlConfig = {
            type: 'sql',
            id: String(c.id),
            params: { sourceId: Number(c.params?.sourceId), query: String(c.params?.query) },
          }
          return { ...cfg, ...common }
        }
        case 'sql_builder': {
          const cfg: SqlBuilderConfig = {
            type: 'sql_builder',
            id: String(c.id),
            params: {
              sourceId: Number(c.params?.sourceId),
              table: String(c.params?.table),
              alias: c.params?.alias ? String(c.params.alias) : undefined,
              selects: Array.isArray(c.params?.selects) ? c.params.selects : undefined,
              orders: Array.isArray(c.params?.orders) ? c.params.orders : undefined,
              joins: Array.isArray(c.params?.joins) ? c.params.joins : undefined,
              where: c.params?.where,
              hawing: c.params?.hawing,
              group: Array.isArray(c.params?.group) ? c.params.group : undefined,
            },
          }
          return { ...cfg, ...common }
        }
        case 'merge': {
          const cfg: MergeConfig = {
            type: 'merge',
            id: String(c.id),
            params: {
              datasetLeftId: String(c.params?.datasetLeftId),
              datasetRightId: String(c.params?.datasetRightId),
              leftArrayPath: c.params?.leftArrayPath,
              rightArrayPath: c.params?.rightArrayPath,
              on: Array.isArray(c.params?.on) ? c.params.on : [],
            },
          }
          return { ...cfg, ...common }
        }
        case 'modification': {
          const cfg: ModificationConfig = {
            type: 'modification',
            id: String(c.id),
            params: {
              datasetId: String(c.params?.datasetId),
              newColumns: Array.isArray(c.params?.newColumns) ? c.params.newColumns : undefined,
              dropColumns: Array.isArray(c.params?.dropColumns) ? c.params.dropColumns : undefined,
              renameColumns:
                c.params?.renameColumns && typeof c.params.renameColumns === 'object'
                  ? c.params.renameColumns
                  : undefined,
            },
          }
          return { ...cfg, ...common }
        }
        default:
          throw new Error(`Unknown fetch config type: ${String(c?.type)}`)
      }
    })
  }

  /**
   * Применяет предпросмотрные номера страниц для sql/sql_builder, не изменяя сохранённый конфиг.
   */
  private applyPreviewPages(configs: FetchConfig[], pages: Record<string, number>): FetchConfig[] {
    return configs.map((cfg) => {
      const page = pages[cfg.id]
      if (!page || page < 1) return cfg
      if (cfg.type === 'sql' || cfg.type === 'sql_builder') {
        return { ...cfg, page: Number(page) } as any
      }
      return cfg
    })
  }

  /**
   * Нормализует элементы params из валидатора в строго типизированный массив `Param[]`.
   */
  private normalizeParams(items: unknown[]): Param[] {
    const list = Array.isArray(items) ? (items as any[]) : []
    return list.map((p: any) => {
      const key = String(p?.key)
      switch (p?.type as string) {
        case 'string':
          return { key, type: 'string', value: p?.value as string }
        case 'number':
          return { key, type: 'number', value: p?.value as number }
        case 'boolean':
          return { key, type: 'boolean', value: p?.value as boolean }
        case 'date':
          return { key, type: 'date', value: p?.value as DateParamValue }
        default:
          throw new Error(`Unknown param type: ${String(p?.type)}`)
      }
    })
  }

  /**
   * Схема массива параметров, используемая в теле миграции
   */
  private makeParamsSchema() {
    // DateOp schema
    const dateOpSchema = vine.object({
      amount: vine.number(),
      unit: vine.enum(['second', 'minute', 'hour', 'day', 'week', 'month', 'quarter', 'year']),
    })

    // DateParamValue variants
    const dateAddSchema = vine.object({
      type: vine.enum(['add']),
      ops: vine.array(dateOpSchema),
    })
    const dateSubtractSchema = vine.object({
      type: vine.enum(['subtract']),
      ops: vine.array(dateOpSchema),
    })
    const dateStartOfSchema = vine.object({
      type: vine.enum(['startOf']),
      unit: vine.enum(['day', 'week', 'month', 'quarter', 'year']),
      position: vine.enum(['current', 'next', 'previous']),
    })
    const dateEndOfSchema = vine.object({
      type: vine.enum(['endOf']),
      unit: vine.enum(['day', 'week', 'month', 'quarter', 'year']),
      position: vine.enum(['current', 'next', 'previous']),
    })
    const dateExactSchema = vine.object({
      type: vine.enum(['exact']),
      date: vine.string(),
    })

    const dateParamValueSchema = vine.union([
      vine.union.if((val) => (val as any)?.type === 'add', dateAddSchema),
      vine.union.if((val) => (val as any)?.type === 'subtract', dateSubtractSchema),
      vine.union.if((val) => (val as any)?.type === 'startOf', dateStartOfSchema),
      vine.union.if((val) => (val as any)?.type === 'endOf', dateEndOfSchema),
      vine.union.if((val) => (val as any)?.type === 'exact', dateExactSchema),
    ])

    // Base param with discriminant
    const baseParamSchema = vine.object({
      key: vine.string().trim(),
      type: vine.enum(['string', 'number', 'boolean', 'date']),
    })

    // Discrete union by `type`
    const paramSchema = baseParamSchema.merge(
      vine.group([
        vine.group.if((data) => data.type === 'string', {
          value: vine.string(),
        }),
        vine.group.if((data) => data.type === 'number', {
          value: vine.number(),
        }),
        vine.group.if((data) => data.type === 'boolean', {
          value: vine.boolean(),
        }),
        vine.group.if((data) => data.type === 'date', {
          value: dateParamValueSchema,
        }),
      ])
    )

    return vine.array(paramSchema)
  }

  /**
   * Построение схемы SaveMapping согласно app/interfaces/save_mapping.ts
   */
  private makeSaveMappingSchema() {
    const updateOnSchema = vine.object({
      tableColumn: vine.string().trim(),
      aliasColumn: vine.string().trim(),
      operator: vine.enum(['=', '!=', '<', '<=', '>', '>=']),
      cond: vine.enum(['and', 'or']).optional(),
    })

    return vine
      .object({
        id: vine.string().trim(),
        destinationId: vine.number().withoutDecimals().positive(),
        table: vine.string().trim(),
        savedMapping: vine.array(
          vine.object({
            tableColumn: vine.string().trim(),
            resultColumn: vine.string().trim(),
          })
        ),
        strategy: vine.enum(['upsert', 'replace', 'insert', 'update']).optional(),
        updateColumns: vine.array(vine.string().trim()).minLength(1).optional(),
        updateOn: vine.array(updateOnSchema),
      })
      .use(
        vine.createRule((value, _options, field) => {
          const mapping = value as any
          if (!mapping || typeof mapping !== 'object') return
          if (
            (mapping.strategy === 'upsert' || mapping.strategy === 'update') &&
            !mapping.updateOn?.length
          ) {
            field.report(
              'Update conditions are required for this strategy',
              'save_mapping_conditions',
              field
            )
          }
          if (
            (mapping.strategy === undefined || ['upsert', 'update'].includes(mapping.strategy)) &&
            Array.isArray(mapping.updateColumns)
          ) {
            const mapped = Array.isArray(mapping.savedMapping) ? mapping.savedMapping : []
            if (
              mapping.updateColumns.some(
                (column: string) => !mapped.some((m: any) => m.tableColumn === column)
              )
            ) {
              field.report('Select mapped columns to update', 'save_mapping_columns', field)
            }
          }
        })()
      )
  }

  /**
   * Построение схемы fetchConfig как дискретного union по полю `type`.
   * Принимает заранее определённые схемы `params` для каждого типа конфигурации.
   */
  private makeFetchConfigSchema() {
    // --- Detailed schemas for fetchConfigs params ---
    const whereFieldSchema = vine.object({
      key: vine.string(),
      value: vine.any().optional(),
      values: vine.array(vine.any()).optional(),
      op: vine.enum(['=', '!=', '<>', '>', '>=', '<', '<=', 'in', 'nin']).optional(),
    })

    // Без рекурсии (vine.lazy отсутствует): допускаем поля и одноуровневые $and/$or,
    // а для глубокой вложенности принимаем произвольную структуру.
    const whereSchema = vine.object({
      fields: vine.array(whereFieldSchema).optional(),
      $and: vine.record(vine.any()).optional(),
      $or: vine.record(vine.any()).optional(),
    })

    const joinOnSchema = vine.object({
      tableColumn: vine.string(),
      aliasColumn: vine.string(),
      operator: vine.enum(['=', '!=', '<', '<=', '>', '>=']),
      cond: vine.enum(['and', 'or']).optional(),
    })

    const joinSchema = vine.object({
      table: vine.string(),
      alias: vine.string().optional(),
      type: vine.enum(['inner', 'left', 'right', 'full']),
      on: vine.array(joinOnSchema),
    })

    const mergeOnSchema = vine.object({
      tableColumn: vine.string(),
      aliasColumn: vine.string(),
      operator: vine.enum(['=', '!=', '<', '<=', '>', '>=']),
      cond: vine.enum(['and', 'or']).optional(),
    })

    const sqlBuilderParamsSchema = vine.object({
      sourceId: vine.number(),
      table: vine.string(),
      alias: vine.string().optional(),
      selects: vine.array(vine.string()).optional(),
      orders: vine.array(vine.record(vine.enum(['asc', 'desc']))).optional(),
      joins: vine.array(joinSchema).optional(),
      where: whereSchema.optional(),
      hawing: whereSchema.optional(),
      group: vine.array(vine.string()).optional(),
    })

    const sqlParamsSchema = vine.object({
      sourceId: vine.number(),
      query: vine.string(),
    })

    const mergeParamsSchema = vine.object({
      datasetLeftId: vine.string(),
      datasetRightId: vine.string(),
      leftArrayPath: vine
        .array(
          vine.union([
            vine.union.if((value) => typeof value === 'string', vine.any()),
            vine.union.if(
              (value) => typeof value === 'number',
              vine.number().withoutDecimals().min(0)
            ),
          ])
        )
        .optional(),
      rightArrayPath: vine
        .array(
          vine.union([
            vine.union.if((value) => typeof value === 'string', vine.any()),
            vine.union.if(
              (value) => typeof value === 'number',
              vine.number().withoutDecimals().min(0)
            ),
          ])
        )
        .optional(),
      on: vine.array(mergeOnSchema),
    })

    // ColumnValue recursive union (template | expression | literal | reference | function)
    const columnTemplateSchema = vine.object({
      type: vine.enum(['template']),
      value: vine.string(),
    })
    const columnExpressionSchema = vine.object({
      type: vine.enum(['expression']),
      value: vine.string(),
    })
    const columnLiteralSchema = vine.object({
      type: vine.enum(['literal']),
      value: vine.union([
        vine.union.if((v) => typeof v === 'string', vine.string()),
        vine.union.if((v) => typeof v === 'number', vine.number()),
        vine.union.if((v) => typeof v === 'boolean', vine.boolean()),
      ]),
    })
    const columnReferenceSchema = vine.object({
      type: vine.enum(['reference']),
      value: vine.string(),
    })

    // Non-recursive ColumnValue for function args (exclude nested function to avoid recursion)
    const simpleColumnValueSchema = vine.union([
      vine.union.if((val) => (val as any)?.type === 'template', columnTemplateSchema),
      vine.union.if((val) => (val as any)?.type === 'expression', columnExpressionSchema),
      vine.union.if((val) => (val as any)?.type === 'literal', columnLiteralSchema),
      vine.union.if((val) => (val as any)?.type === 'reference', columnReferenceSchema),
    ])

    const columnFunctionSchema = vine.object({
      type: vine.enum(['function']),
      name: vine.string(),
      args: vine.array(simpleColumnValueSchema),
    })

    const columnValueSchema = vine.union([
      vine.union.if((val) => (val as any)?.type === 'template', columnTemplateSchema),
      vine.union.if((val) => (val as any)?.type === 'expression', columnExpressionSchema),
      vine.union.if((val) => (val as any)?.type === 'literal', columnLiteralSchema),
      vine.union.if((val) => (val as any)?.type === 'reference', columnReferenceSchema),
      vine.union.if((val) => (val as any)?.type === 'function', columnFunctionSchema),
    ])

    // Поддержать как прежний формат значений, так и новый формат { name, value }
    const columnSpecSchema = vine.union([
      // Старый формат: просто ColumnValue
      vine.union.if((val) => (val as any)?.type === 'template', columnTemplateSchema),
      vine.union.if((val) => (val as any)?.type === 'expression', columnExpressionSchema),
      vine.union.if((val) => (val as any)?.type === 'literal', columnLiteralSchema),
      vine.union.if((val) => (val as any)?.type === 'reference', columnReferenceSchema),
      vine.union.if((val) => (val as any)?.type === 'function', columnFunctionSchema),
      // Новый формат: объект с именем и значением
      vine.union.if(
        (val) => vine.helpers.isObject(val) && 'value' in (val as any),
        vine.object({
          name: vine.string().optional(),
          value: columnValueSchema,
        })
      ),
    ])

    const modificationParamsSchema = vine.object({
      datasetId: vine.string(),
      newColumns: vine.array(columnSpecSchema).optional(),
      dropColumns: vine.array(vine.string()).optional(),
      renameColumns: vine.record(vine.string()).optional(),
    })

    return vine
      .object({
        id: vine.string(),
        type: vine.enum(['sql', 'sql_builder', 'merge', 'modification', 'function']),
        label: vine.string().trim().maxLength(64).optional(),
        inputDatasetId: vine.string().trim().optional(),
      })
      .merge(
        vine.group([
          vine.group.if((data) => data.type === 'function', {
            params: vine.object({
              code: vine.string().minLength(1).maxLength(1_000_000),
              entrypoint: vine.enum(['main']).optional(),
            }),
          }),
          vine.group.if((data) => data.type === 'sql', {
            params: sqlParamsSchema,
          }),
          vine.group.if((data) => data.type === 'sql_builder', {
            params: sqlBuilderParamsSchema,
          }),
          vine.group.if((data) => data.type === 'merge', {
            params: mergeParamsSchema,
          }),
          vine.group.if((data) => data.type === 'modification', {
            params: modificationParamsSchema,
          }),
        ])
      )
  }
}
