import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import app from '@adonisjs/core/services/app'
import User from '#models/user'
import DataSource from '#models/data_source'
import DataDestination from '#models/data_destination'
import Migration from '#models/migration'
import SqlService from '#services/sql_service'

/** A repeatable example of a real SQLite-to-SQLite data migration. */
export default class SqliteDemoService {
  constructor(private directory = app.makePath('data', 'sqlite-demo')) {}

  async seed(userId: number) {
    await User.findOrFail(userId)
    const directory = join(this.directory, `user-${userId}`)
    await mkdir(directory, { recursive: true })
    const sourceConfig = { file: join(directory, 'source.sqlite') }
    const destinationConfig = { file: join(directory, 'destination.sqlite') }
    const sql = new SqlService()
    await sql.executeSql(
      'sqlite',
      sourceConfig,
      'CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY, sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL, price_cents INTEGER NOT NULL)'
    )
    await sql.executeSql(
      'sqlite',
      destinationConfig,
      'CREATE TABLE IF NOT EXISTS products_copy (id INTEGER PRIMARY KEY, sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL, price_cents INTEGER NOT NULL)'
    )
    for (const product of [
      [1, 'BOOK-001', "O'Reilly: SQL", 259000],
      [2, 'KEY-002', 'Клавиатура', 450000],
      [3, 'MOUSE-003', 'Мышь', 199900],
      [4, 'CABLE-004', 'Кабель USB-C', 99000],
      [5, 'MON-005', 'Монитор 27"', 2399000],
    ]) {
      await sql.executeSql(
        'sqlite',
        sourceConfig,
        'INSERT OR IGNORE INTO products (id, sku, name, price_cents) VALUES (?, ?, ?, ?)',
        product as any
      )
    }
    const source = await DataSource.firstOrCreate(
      { name: '[Demo SQLite] Источник товаров', userId },
      { type: 'sqlite', config: sourceConfig }
    )
    const destination = await DataDestination.firstOrCreate(
      { name: '[Demo SQLite] Приёмник товаров', userId },
      { type: 'sqlite', config: destinationConfig }
    )
    if (
      source.config.file !== sourceConfig.file ||
      destination.config.file !== destinationConfig.file ||
      source.type !== 'sqlite' ||
      destination.type !== 'sqlite'
    ) {
      throw new Error('Настройки демоподключений изменены; восстановите исходные пути SQLite.')
    }
    const migration = await Migration.firstOrCreate(
      { name: '[Demo SQLite] Копирование товаров', createdBy: userId },
      {
        isActive: false,
        cronExpression: null,
        params: [],
        fetchConfigs: [
          {
            id: 'products',
            type: 'sql',
            params: {
              sourceId: source.id,
              query: 'SELECT id, sku, name, price_cents FROM products ORDER BY id',
            },
          },
        ],
        saveMappings: [
          {
            id: 'products_copy',
            destinationId: destination.id,
            table: 'products_copy',
            savedMapping: ['id', 'sku', 'name', 'price_cents'].map((column) => ({
              tableColumn: column,
              resultColumn: column,
            })),
            updateOn: [{ tableColumn: 'id', aliasColumn: 'id', operator: '=' }],
          },
        ],
      }
    )
    return { source, destination, migration }
  }
}
