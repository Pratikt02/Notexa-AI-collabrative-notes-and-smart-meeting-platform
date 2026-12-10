import { env } from '../config/env.js'
import { logger } from '../config/logger.js'

export function notFound(_req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } })
}

export function errorHandler(error, req, res, _next) {
  if (error.type === 'entity.parse.failed') error = Object.assign(new Error('Malformed JSON body'), { status: 400, code: 'INVALID_JSON' })
  if (error.type === 'entity.too.large') {
    const isDocumentUpdate = req.method === 'PUT' && /^\/api\/v1\/workspaces\/documents\/[a-f\d]{24}$/i.test(req.path)
    error = Object.assign(new Error(isDocumentUpdate ? 'Document content exceeds the 500KB limit' : 'Request body exceeds 10KB'), { status: 413, code: 'BODY_TOO_LARGE' })
  }
  if (error.code === 11000) error = Object.assign(new Error('An account with this email already exists'), { status: 409, code: 'DUPLICATE_EMAIL' })
  const status = error.status || 500
  logger[status >= 500 ? 'error' : 'warn']({ err: error }, 'Request failed')
  res.status(status).json({ error: { code: error.code || 'INTERNAL_ERROR', message: status >= 500 && env.NODE_ENV === 'production' ? 'An unexpected error occurred' : error.message } })
}
