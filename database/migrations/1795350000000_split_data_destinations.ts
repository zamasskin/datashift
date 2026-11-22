import { BaseSchema } from '@adonisjs/lucid/schema'
import { jsonConsume, jsonPrepare } from '../../app/helpers/json_column.js'

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('data_destinations', (table) => {
      table.increments('id')
      table.string('name').notNullable()
      table.string('type').notNullable()
      table.json('config').notNullable()
      table.integer('user_id').unsigned().references('users.id').onDelete('CASCADE')
      table.timestamp('created_at')
      table.timestamp('updated_at')
    })
    this.defer(async (db) => {
      // Retain IDs so existing save mappings resolve to the same connections.
      for (const source of await db.from('data_sources').select('*')) {
        await db
          .table('data_destinations')
          .insert({ ...source, config: jsonPrepare(source.config) })
      }
      for (const migration of await db.from('migrations').select('id', 'save_mappings')) {
        const mappings = jsonConsume(migration.save_mappings)
        if (!Array.isArray(mappings)) continue
        await db
          .from('migrations')
          .where('id', migration.id)
          .update({
            save_mappings: jsonPrepare(
              mappings.map(({ sourceId, ...mapping }) => ({
                ...mapping,
                destinationId: mapping.destinationId ?? sourceId,
              }))
            ),
          })
      }
    })
  }

  async down() {
    this.defer(async (db) => {
      // Preserve independently edited destinations when restoring the old shared entity.
      const ids = new Map<number, number>()
      for (const destination of await db.from('data_destinations').select('*')) {
        const { id, ...connection } = destination
        const [sourceId] = await db
          .table('data_sources')
          .insert({ ...connection, config: jsonPrepare(connection.config) })
        ids.set(id, sourceId)
      }
      for (const migration of await db.from('migrations').select('id', 'save_mappings')) {
        const mappings = jsonConsume(migration.save_mappings)
        if (!Array.isArray(mappings)) continue
        await db
          .from('migrations')
          .where('id', migration.id)
          .update({
            save_mappings: jsonPrepare(
              mappings.map(({ destinationId, ...mapping }) => ({
                ...mapping,
                sourceId: ids.get(destinationId) ?? destinationId,
              }))
            ),
          })
      }
    })
    this.schema.dropTable('data_destinations')
  }
}
