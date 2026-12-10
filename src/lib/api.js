const API_BASE = import.meta.env.VITE_API_URL || '/api/v1'
let csrfToken = ''

async function getCsrfToken() {
  const response = await fetch(`${API_BASE}/auth/csrf`, { credentials: 'include', cache: 'no-store' })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok || !payload.csrfToken) throw new Error(payload.error?.message || 'Could not start a secure session. Please reload and try again.')
  csrfToken = payload.csrfToken
  return csrfToken
}

async function send(path, options = {}, retry = true) {
  const headers = new Headers(options.headers || {})
  if (options.body) headers.set('Content-Type', 'application/json')
  if (options.method && !['GET', 'HEAD', 'OPTIONS'].includes(options.method)) {
    headers.set('X-CSRF-Token', await getCsrfToken())
  }
  const response = await fetch(`${API_BASE}${path}`, { ...options, headers, credentials: 'include' })
  if (response.status === 401 && retry && path !== '/auth/login' && path !== '/auth/register' && path !== '/auth/refresh' && path !== '/auth/me') {
    try {
      await send('/auth/refresh', { method: 'POST', body: '{}' }, false)
      return send(path, options, false)
    } catch {
      const payload = await response.json().catch(() => ({}))
      throw new Error(path === '/auth/me' ? 'Not signed in' : payload.error?.message || 'Your session has expired. Please sign in again.')
    }
  }
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error?.message || 'Unable to complete the request. Please try again.')
  return payload
}

export const api = {
  request: send,
  register: (values) => send('/auth/register', { method: 'POST', body: JSON.stringify(values) }, false),
  login: (values) => send('/auth/login', { method: 'POST', body: JSON.stringify(values) }, false),
  logout: () => send('/auth/logout', { method: 'POST', body: '{}' }, false),
  me: () => send('/auth/me'),
  get: (path) => send(path),
  post: (path, body) => send(path, { method: 'POST', body: JSON.stringify(body) }, false),
  patch: (path, body = {}) => send(path, { method: 'PATCH', body: JSON.stringify(body) }, false),
  put: (path, body) => send(path, { method: 'PUT', body: JSON.stringify(body) }),
  delete: (path) => send(path, { method: 'DELETE' }, false),
}
