import CronSchedule from '#models/cron_schedule'
import { CronScheduleChange } from '#events/cron_schedule'
import type { CronConfig } from '#interfaces/cron_config'
import MigrationRunnerService from '#services/migration_runner_service'
import { DateTime } from 'luxon'
import MigrationRun from '#models/migration_run'
import emitter from '@adonisjs/core/services/emitter'
import logger from '@adonisjs/core/services/logger'
import { MigrationCreate, MigrationRemove, MigrationUpdate } from '#events/migration'

type TimerHandle = ReturnType<typeof setInterval> | ReturnType<typeof setTimeout>

const dayMap: Record<string, number> = {
  mo: 1,
  tu: 2,
  we: 3,
  th: 4,
  fr: 5,
  sa: 6,
  su: 7,
}

// Node.js/libuv max delay for timers: ~2^31-1 ms (~24.8 days)
const MAX_DELAY_MS = 2_147_483_647

function toMs(count: number, units: 's' | 'm' | 'h'): number {
  if (units === 's') return count * 1000
  if (units === 'm') return count * 60_000
  return count * 3_600_000
}

function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map((x) => Number(x))
  return h * 60 + m
}

function isDayAllowed(days: string[], dt: DateTime): boolean {
  if (!Array.isArray(days) || days.length === 0) return true
  const set = new Set(days.map((d) => dayMap[d]))
  return set.has(dt.weekday)
}

function isWithinWindow(days: string[], start: string, end: string, dt: DateTime): boolean {
  if (!isDayAllowed(days, dt)) return false
  const nowMin = dt.hour * 60 + dt.minute
  const startMin = timeToMinutes(start)
  const endMin = timeToMinutes(end)
  if (startMin <= endMin) {
    return nowMin >= startMin && nowMin <= endMin
  }
  // overnight window (e.g., 23:00-02:00)
  return nowMin >= startMin || nowMin <= endMin
}

function nextOccurrence(days: string[], time: string, from: DateTime): DateTime {
  const allowed = new Set(days.map((d) => dayMap[d]))
  const [hour, minute] = time.split(':').map((x) => Number(x))
  let candidate = from.set({ hour, minute, second: 0, millisecond: 0 })

  // If today allowed and time is still ahead
  if ((allowed.size === 0 || allowed.has(candidate.weekday)) && candidate > from) {
    return candidate
  }

  // Find the next allowed day
  for (let i = 1; i <= 7; i++) {
    const nextDay = candidate.plus({ days: 1 })
    candidate = nextDay
    if (allowed.size === 0 || allowed.has(candidate.weekday)) {
      return candidate
    }
  }
  return candidate
}

export default class CronSchedulerService {
  private timers = new Map<number, TimerHandle>()
  private nextTicks = new Map<number, { at: number; period: number; config: CronConfig }>()

  getNextRunAt(id: number): DateTime | null {
    const tick = this.nextTicks.get(id)
    if (!tick) return null
    const now = DateTime.local()
    if (!tick.period && tick.at <= now.toMillis()) return null
    let at = tick.at
    if (tick.period && at <= now.toMillis())
      at += (Math.floor((now.toMillis() - at) / tick.period) + 1) * tick.period
    let candidate = DateTime.fromMillis(at)
    if (tick.config.type === 'interval-time') {
      const limit = now.plus({ days: 8 }).toMillis()
      while (
        candidate.toMillis() <= limit &&
        !isWithinWindow(tick.config.days, tick.config.timeStart, tick.config.timeEnd, candidate)
      ) {
        candidate = candidate.plus({ milliseconds: tick.period })
      }
      if (candidate.toMillis() > limit) return null
    }
    return candidate
  }
  private runner = new MigrationRunnerService()
  private generations = new Map<number, object>()
  private migrationIds = new Map<number, number>()
  private running = new Set<number>()
  private started = false
  private configs = new Map<number, string>()
  private onCreateHandler = this.updateMigrationSchedule.bind(this)
  private onUpdateHandler = this.updateMigrationSchedule.bind(this)
  private onRemoveHandler = this.removeMigrationSchedule.bind(this)

  private onScheduleHandler = this.updateSchedule.bind(this)

  async start() {
    if (this.started) {
      logger.info('[cron] scheduler already started, skipping')
      return
    }
    logger.info('[cron] starting scheduler')
    await this.loadAndScheduleAll()

    emitter.on(CronScheduleChange, this.onScheduleHandler)
    emitter.on(MigrationCreate, this.onCreateHandler)
    emitter.on(MigrationUpdate, this.onUpdateHandler)
    emitter.on(MigrationRemove, this.onRemoveHandler)
    this.started = true
  }

  async stop() {
    if (!this.started) return
    emitter.off(CronScheduleChange, this.onScheduleHandler)
    emitter.off(MigrationCreate, this.onCreateHandler)
    emitter.off(MigrationUpdate, this.onUpdateHandler)
    emitter.off(MigrationRemove, this.onRemoveHandler)

    // Mark all currently running migrations as 'cancelled'
    logger.info('[cron] canceling all existing timers')

    await MigrationRun.query()
      .where('status', 'running')
      .where('trigger', 'cron')
      .update({ status: 'canceled', finishedAt: DateTime.now() })

    for (const t of this.timers.values()) {
      clearInterval(t as any)
      clearTimeout(t as any)
    }
    this.timers.clear()
    this.nextTicks.clear()
    this.configs.clear()
    this.generations.clear()
    this.migrationIds.clear()
    this.started = false
  }

  private async updateSchedule(event: CronScheduleChange) {
    if (event.removed) {
      this.cancel(event.schedule.id)
      return
    }
    const job = await CronSchedule.query()
      .where('id', event.schedule.id)
      .preload('migration')
      .first()
    if (job) this.applySchedule(job)
  }

  private applySchedule(job: CronSchedule) {
    if (!job.isActive || !job.migration?.isActive) {
      this.cancel(job.id)
      return
    }
    const signature = JSON.stringify([job.migrationId, job.config])
    if (this.timers.has(job.id) && this.configs.get(job.id) === signature) return
    this.cancel(job.id)
    this.generations.set(job.id, {})
    this.migrationIds.set(job.id, job.migrationId)
    this.configs.set(job.id, signature)
    this.schedule(job.id, job.migrationId, job.config)
  }

  private async updateMigrationSchedule(event: MigrationCreate | MigrationUpdate) {
    for (const job of await CronSchedule.query()
      .where('migrationId', event.migration.id)
      .preload('migration')) {
      this.applySchedule(job)
    }
  }

  private removeMigrationSchedule(event: MigrationRemove) {
    for (const [id, migrationId] of this.migrationIds) {
      if (migrationId === event.migration.id) this.cancel(id)
    }
  }

  private async loadAndScheduleAll() {
    for (const job of await CronSchedule.query().preload('migration')) this.applySchedule(job)
  }

  private cancel(id: number) {
    this.nextTicks.delete(id)
    this.generations.delete(id)
    this.migrationIds.delete(id)
    this.configs.delete(id)
    const t = this.timers.get(id)
    if (t) {
      clearInterval(t as any)
      clearTimeout(t as any)
      this.timers.delete(id)
      console.log(`[cron][${id}] cancel existing timer`)
    }
  }

  // Добавлено: проверка, что миграция уже запущена c триггером 'cron'
  private async isRunning(id: number): Promise<boolean> {
    const lastRun = await MigrationRun.query()
      .where('migrationId', id)
      .where('status', 'running')
      .where('trigger', 'cron')
      .orderBy('createdAt', 'desc')
      .first()
    return !!lastRun
  }

  private async tick(migrationId: number) {
    if (this.running.has(migrationId)) return
    this.running.add(migrationId)
    try {
      if (!(await this.isRunning(migrationId))) await this.runner.runById(migrationId, 'cron')
    } catch (error: any) {
      logger.warn(`[cron][${migrationId}] run skipped/error: ${error?.message || error}`)
    } finally {
      this.running.delete(migrationId)
    }
  }

  private schedule(id: number, migrationId: number, cfg: CronConfig) {
    const generation = this.generations.get(id)
    const active = () => this.generations.get(id) === generation
    const tick = async () => {
      if (!active()) return
      if (
        cfg.type === 'interval-time' &&
        !isWithinWindow(cfg.days, cfg.timeStart, cfg.timeEnd, DateTime.local())
      )
        return
      await this.tick(migrationId)
    }
    if (cfg.type === 'time') {
      const next = () => {
        if (!active()) return
        const now = DateTime.local()
        const delay = Math.max(
          0,
          nextOccurrence(cfg.days, cfg.time, now).toMillis() - now.toMillis()
        )
        this.nextTicks.set(id, { at: now.toMillis() + delay, period: 0, config: cfg })
        this.timers.set(
          id,
          setTimeout(async () => {
            try {
              await tick()
            } finally {
              next()
            }
          }, delay)
        )
      }
      next()
      return
    }
    const period = cfg.type === 'interval' ? toMs(cfg.count, cfg.units) : cfg.timeUnits * 60_000
    this.nextTicks.set(id, { at: DateTime.local().toMillis() + period, period, config: cfg })
    if (period <= MAX_DELAY_MS) {
      this.timers.set(id, setInterval(tick, period))
      return
    }
    const chunk = (remaining: number) => {
      if (!active()) return
      const delay = Math.min(remaining, MAX_DELAY_MS)
      this.timers.set(
        id,
        setTimeout(async () => {
          if (!active()) return
          if (remaining > delay) chunk(remaining - delay)
          else {
            try {
              await tick()
            } finally {
              chunk(period)
            }
          }
        }, delay)
      )
    }
    chunk(period)
  }
}
