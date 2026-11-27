import type { HttpContext } from '@adonisjs/core/http'
import vine from '@vinejs/vine'
import User from '#models/user'

function mapVineErrors(error: any): Record<string, string> {
  if (!error || typeof error !== 'object') return { error: 'Validation failed' }
  const out: Record<string, string> = {}
  const messages = error.messages || error?.[0]?.messages || {}
  const errors = messages?.errors || []
  for (const e of errors) {
    if (e.field) out[e.field] = e.message || 'Invalid value'
  }
  if (!Object.keys(out).length) out.error = 'Validation failed'
  return out
}

export default class InitController {
  async createAdmin({ request, response }: HttpContext) {
    const token = String(request.header('x-init-token') || request.input('token') || '')
    const expected = String(process.env.INIT_TOKEN || '')

    if (!expected || token !== expected) {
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
        return response.send({ ok: true, created: false })
      }

      const u = new User()
      u.email = payload.email
      u.fullName = payload.fullName || null
      u.password = payload.password
      u.role = 'admin'
      await u.save()

      return response.send({ ok: true, created: true, id: u.id })
    } catch (error: any) {
      const fieldErrors = mapVineErrors(error)
      response.status(422)
      return response.send({ errors: fieldErrors })
    }
  }
}
