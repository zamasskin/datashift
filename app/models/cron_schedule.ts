import { DateTime } from 'luxon'
import {
  BaseModel,
  column,
  belongsTo,
  afterCreate,
  afterUpdate,
  afterDelete,
} from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import Migration from '#models/migration'
import type { CronConfig } from '#interfaces/cron_config'
import { jsonColumn } from '../helpers/json_column.js'
import { CronScheduleChange } from '#events/cron_schedule'

export default class CronSchedule extends BaseModel {
  @column({ isPrimary: true }) declare id: number
  @column() declare name: string
  @column() declare migrationId: number
  @column() declare isActive: boolean
  @column(jsonColumn()) declare config: CronConfig
  @belongsTo(() => Migration) declare migration: BelongsTo<typeof Migration>
  @column.dateTime({ autoCreate: true }) declare createdAt: DateTime
  @column.dateTime({ autoCreate: true, autoUpdate: true }) declare updatedAt: DateTime

  @afterCreate()
  @afterUpdate()
  static changed(schedule: CronSchedule) {
    return CronScheduleChange.dispatch(schedule)
  }
  @afterDelete()
  static removed(schedule: CronSchedule) {
    return CronScheduleChange.dispatch(schedule, true)
  }
}
