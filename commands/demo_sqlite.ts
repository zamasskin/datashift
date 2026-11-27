import { BaseCommand, flags } from '@adonisjs/core/ace'
import { deepStrictEqual } from 'node:assert/strict'

export default class DemoSqlite extends BaseCommand {
  static commandName = 'demo:sqlite'
  static description = 'Create a SQLite source, destination and ready-to-run demo migration'
  static options = { startApp: true }

  @flags.string({ description: 'Existing user email (defaults to first admin)' })
  declare email?: string

  @flags.boolean({ description: 'Run and verify the demo migration' })
  declare verify: boolean

  async run() {
    const { default: User } = await import('#models/user')
    const user = this.email
      ? await User.findBy('email', this.email)
      : await User.query().where('role', 'admin').orderBy('id').first()
    if (!user) {
      this.logger.error('Пользователь не найден. Завершите /setup или укажите --email=<email>.')
      this.exitCode = 1
      return
    }
    const { default: SqliteDemoService } = await import('#services/sqlite_demo_service')
    const { source, destination, migration } = await new SqliteDemoService().seed(user.id)
    this.logger.success(`Демомиграция: /migrations/${migration.id}`)
    this.logger.info(`Источник: ${source.config.file} (products)`)
    this.logger.info(`Приёмник: ${destination.config.file} (products_copy)`)
    if (this.verify) {
      const { default: MigrationRunnerService } = await import('#services/migration_runner_service')
      const result = await new MigrationRunnerService().runById(migration.id, 'manual')
      if (!result?.ok) throw new Error('Демомиграция завершилась с ошибкой')
      const { default: SqlService } = await import('#services/sql_service')
      const sql = new SqlService()
      const input = await sql.executeSql(
        'sqlite',
        source.config,
        'SELECT * FROM products ORDER BY id'
      )
      const output = await sql.executeSql(
        'sqlite',
        destination.config,
        'SELECT * FROM products_copy ORDER BY id'
      )
      deepStrictEqual(output.rows, input.rows)
      this.logger.success(`Проверено: ${output.rows.length} строк совпадают.`)
    } else {
      this.logger.info('Откройте миграцию в интерфейсе и запустите вручную.')
    }
  }
}
