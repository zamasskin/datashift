import type { HttpContext } from '@adonisjs/core/http'
import vine from '@vinejs/vine'
import User from '#models/user'

export default class SetupController {
  async create({ inertia, response, request }: HttpContext) {
    // If users already exist, deny access (safe in case DB is unavailable)
    try {
      const exists = await User.query().limit(1)
      if (exists.length) {
        response.status(403)
        return response.redirect('/')
      }
    } catch (_err) {
      // Ignore DB errors for GET so the setup page can render
    }
    const csrfToken = (request as any).csrfToken
    return inertia.render('setup/index', { csrfToken })
  }

  async store({ request, response, auth }: HttpContext) {
    const exists = await User.query().limit(1)
    if (exists.length) {
      response.status(403)
      return response.send({ error: 'Forbidden' })
    }

    try {
      const schema = vine.compile(
        vine.object({
          email: vine.string().email(),
          fullName: vine.string().trim().minLength(1).maxLength(128).optional(),
          password: vine.string().minLength(8),
        })
      )

      const payload = await schema.validate(request.all())

      const existing = await User.findBy('email', payload.email)
      if (existing) {
        response.status(422)
        return response.send({ errors: { email: 'Email уже занят' } })
      }

      const u = new User()
      u.email = payload.email
      u.fullName = payload.fullName || null
      u.password = payload.password
      u.role = 'admin'
      await u.save()

      // Auto-login the newly created admin
      await auth.use('web').login(u)
      return response.redirect('/')
    } catch (error: any) {
      const messages = (error && error.messages) || {}
      const out: Record<string, string> = {}
      const errors = messages?.errors || []
      for (const e of errors) {
        if (e.field) out[e.field] = e.message || 'Invalid value'
      }
      if (!Object.keys(out).length) out.error = 'Validation failed'
      response.status(422)
      return response.send({ errors: out })
    }
  }
}
