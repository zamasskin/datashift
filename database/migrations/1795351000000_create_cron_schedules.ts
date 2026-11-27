import { BaseSchema } from '@adonisjs/lucid/schema'
import { jsonConsume, jsonPrepare } from '../../app/helpers/json_column.js'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('cron_schedules', (table) => {
      table.increments('id')
      table.string('name').notNullable()
      table
        .integer('migration_id')
        .unsigned()
        .notNullable()
        .references('migrations.id')
        .onDelete('CASCADE')
      table.boolean('is_active').notNullable().defaultTo(true)
      table.json('config').notNullable()
      table.timestamp('created_at')
      table.timestamp('updated_at')
    })
    this.defer(async (db) => {
      for (const migration of await db.from('migrations').select('*')) {
        const config = jsonConsume(migration.cron_expression)
        if (
          !config ||
          typeof config !== 'object' ||
          !['interval', 'interval-time', 'time'].includes(config.type)
        )
          continue
        await db.table('cron_schedules').insert({
          name: migration.name,
          migration_id: migration.id,
          is_active: true,
          config: jsonPrepare(config),
          created_at: migration.created_at,
          updated_at: migration.updated_at,
        })
      }
    })
  }
  async down() {
    this.defer(async (db) => {
      await db.from('migrations').update({ cron_expression: null })
      // The old schema supports only one schedule; restore the first enabled job.
      const restored = new Set<number>()
      for (const job of await db.from('cron_schedules').where('is_active', true).orderBy('id')) {
        if (restored.has(job.migration_id)) continue
        await db
          .from('migrations')
          .where('id', job.migration_id)
          .update({ cron_expression: jsonPrepare(job.config) })
        restored.add(job.migration_id)
      }
    })
    this.schema.dropTable('cron_schedules')
  }
}
