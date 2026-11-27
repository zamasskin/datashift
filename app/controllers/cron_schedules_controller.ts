import type { HttpContext } from '@adonisjs/core/http'
import CronSchedule from '#models/cron_schedule'
import Migration from '#models/migration'
import { cronScheduleValidator } from '#validators/cron_schedule'

export default class CronSchedulesController {
  async index(ctx: HttpContext) {
    return this.render(ctx)
  }

  private async render(
    { inertia, request, response }: HttpContext,
    errors?: Record<string, string>
  ) {
    if (errors) response.status(422)
    return inertia.render('cron/index', {
      schedules: await CronSchedule.query().preload('migration').orderBy('id', 'desc'),
      migrations: await Migration.query().select('id', 'name', 'isActive').orderBy('name'),
      selectedMigrationId: Number(request.input('migrationId')) || null,
      pageTitle: 'Cron',
      errors: errors || {},
    })
  }

  private async validate(ctx: HttpContext) {
    try {
      return await ctx.request.validateUsing(cronScheduleValidator)
    } catch (error) {
      if (error.code !== 'E_VALIDATION_ERROR') throw error
      return {
        errors: Object.fromEntries(
          error.messages.map((item: { field: string; message: string }) => [
            item.field,
            item.message,
          ])
        ) as Record<string, string>,
      }
    }
  }

  async store(ctx: HttpContext) {
    const data = await this.validate(ctx)
    if ('errors' in data) return this.render(ctx, data.errors)
    await CronSchedule.create(data)
    return ctx.response.redirect('/cron')
  }
  async update(ctx: HttpContext) {
    const schedule = await CronSchedule.findOrFail(ctx.params.id)
    const data = await this.validate(ctx)
    if ('errors' in data) return this.render(ctx, data.errors)
    schedule.merge(data)
    await schedule.save()
    return ctx.response.redirect('/cron')
  }
  async destroy({ params, response }: HttpContext) {
    const schedule = await CronSchedule.findOrFail(params.id)
    await schedule.delete()
    return response.redirect('/cron')
  }
}
