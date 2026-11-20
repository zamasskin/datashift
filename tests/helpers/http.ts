import server from '@adonisjs/core/services/server'
import app from '@adonisjs/core/services/app'
import { configProvider } from '@adonisjs/core'

/** A real HTTP client retaining session cookies and the server's CSRF token. */
export class HttpClient {
  private cookies = new Map<string, string>()
  private csrf = ''

  async request(
    path: string,
    method = 'GET',
    body?: Record<string, any> | FormData,
    options: { csrf?: boolean; headers?: Record<string, string> } = {}
  ) {
    const address = server.getNodeServer()!.address() as { port: number }
    const inertia = (await configProvider.resolve(app, app.config.get('inertia'))) as any
    const headers: Record<string, string> = {
      'accept': 'text/html, application/xhtml+xml',
      'x-inertia': 'true',
      'x-inertia-version': String(inertia.versionCache.getVersion()),
      'cookie': [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
      ...options.headers,
    }
    if (body && !(body instanceof FormData)) headers['content-type'] = 'application/json'
    if (this.csrf && options.csrf !== false) headers['x-csrf-token'] = this.csrf
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      headers,
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
      redirect: 'manual',
    })
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(';')[0]
      const index = pair.indexOf('=')
      this.cookies.set(pair.slice(0, index), pair.slice(index + 1))
    }
    const text = await response.text()
    let data: any
    try {
      data = JSON.parse(text)
    } catch {
      data = text
    }
    if (data?.props?.csrfToken) this.csrf = data.props.csrfToken
    return { status: response.status, data, headers: response.headers }
  }

  async login(email: string, password = 'password123') {
    await this.request('/login')
    const result = await this.request('/login', 'POST', { email, password })
    if (result.status !== 302) throw new Error(`Test login failed: ${JSON.stringify(result)}`)
    return result
  }
}
