import { timingSafeEqual } from 'node:crypto'
import { env } from '../config/env.js'
import { ApiError } from '../utils/ApiError.js'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
export function csrfProtection(req, _res, next) {
  if (SAFE_METHODS.has(req.method) || req.path === '/health') return next()
  const origin = req.get('origin')
  if (origin && origin !== env.CLIENT_ORIGIN) {
    let allowedLoopbackAlias = false
    if (env.NODE_ENV === 'development') {
      try {
        const requestOrigin = new URL(origin)
        const configuredOrigin = new URL(env.CLIENT_ORIGIN)
        const localHosts = new Set(['localhost', '127.0.0.1', '[::1]'])
        allowedLoopbackAlias = localHosts.has(requestOrigin.hostname) && localHosts.has(configuredOrigin.hostname) && requestOrigin.protocol === configuredOrigin.protocol && requestOrigin.port === configuredOrigin.port
      } catch { /* Invalid origins are rejected below. */ }
    }
    if (!allowedLoopbackAlias) return next(new ApiError(403, 'Origin not allowed', 'CSRF_REJECTED'))
  }
  const cookie = req.cookies?.notexa_csrf
  const header = req.get('x-csrf-token')
  if (!cookie || !header || cookie.length !== header.length || !timingSafeEqual(Buffer.from(cookie), Buffer.from(header))) {
    const reason = !cookie ? 'cookie_missing' : !header ? 'header_missing' : cookie.length !== header.length ? 'token_length_mismatch' : 'token_mismatch'
    return next(new ApiError(403, `CSRF token missing or invalid (${reason})`, 'CSRF_REJECTED'))
  }
  next()
}
