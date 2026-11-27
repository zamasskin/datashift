import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import User from '#models/user'

/**
 * Redirect all routed requests to /setup when there are no users in DB.
 * Allows accessing /setup itself to create the first user.
 */
export default class BootstrapMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    const path = ctx.request.url()
    // Allow setup page itself and health checks (optional)
    if (path.startsWith('/setup')) {
      return next()
    }

    // Check if at least one user exists
    const exists = await User.query().limit(1)
    if (!exists.length) {
      return ctx.response.redirect('/setup', true)
    }

    return next()
  }
}
