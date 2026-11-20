// Dedicated browser-test process. The application DB exists only in memory.
process.env.NODE_ENV = 'test'
process.env.HOST = '127.0.0.1'
process.env.PORT = '3334'

import 'reflect-metadata'
import { Ignitor, prettyPrintError } from '@adonisjs/core'

const root = new URL('../', import.meta.url)
new Ignitor(root, {
  importer: (file) => (file.startsWith('.') ? import(new URL(file, root).href) : import(file)),
})
  .tap((app) => {
    app.booting(async () => {
      await import('#start/env')
    })
    app.listen('SIGTERM', () => app.terminate())
    app.listen('SIGINT', () => app.terminate())
  })
  .testRunner()
  .configure(async () => {
    const { default: testUtils } = await import('@adonisjs/core/services/test_utils')
    await testUtils.db().migrate()
    const { default: User } = await import('#models/user')
    await User.create({
      email: 'browser@example.test',
      password: 'browser-password',
      fullName: 'Browser tester',
      role: 'admin',
    })
  })
  .run(async (app) => {
    const { default: testUtils } = await import('@adonisjs/core/services/test_utils')
    const close = await testUtils.httpServer().start()
    app.terminating(close)
  })
  .catch((error) => {
    process.exitCode = 1
    prettyPrintError(error)
  })
