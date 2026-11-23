import { BaseEvent } from '@adonisjs/core/events'
import type CronSchedule from '#models/cron_schedule'

export class CronScheduleChange extends BaseEvent {
  constructor(
    public schedule: CronSchedule,
    public removed = false
  ) {
    super()
  }
}
