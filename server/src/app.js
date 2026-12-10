import express from 'express'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import helmet from 'helmet'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import mongoSanitize from '@exortek/express-mongo-sanitize'
import xss from 'xss'
import pinoHttp from 'pino-http'
import { env } from './config/env.js'
import { logger } from './config/logger.js'
import { authRoutes } from './routes/auth.routes.js'
import { workspaceRoutes } from './routes/workspace.routes.js'
import { voiceRoutes } from './routes/voice.routes.js'
import { globalLimiter } from './middleware/rateLimiters.js'
import { csrfProtection } from './middleware/csrf.js'
import { errorHandler, notFound } from './middleware/errorHandler.js'

function sanitize(value) {
  if (typeof value === 'string') return xss(value, { whiteList: {}, stripIgnoreTag: true, stripIgnoreTagBody: ['script'] })
  if (Array.isArray(value)) return value.map(sanitize)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, sanitize(child)]))
  return value
}

export const app = express()
app.disable('x-powered-by')
if (env.TRUST_PROXY !== '0') app.set('trust proxy', env.TRUST_PROXY === 'true' ? 1 : Number(env.TRUST_PROXY))
app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'], imgSrc: ["'self'", 'data:', 'blob:'], fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'], connectSrc: ["'self'", 'ws:', 'wss:'], mediaSrc: ["'self'", 'blob:'], frameAncestors: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"] } } }))
app.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], allowedHeaders: ['Content-Type', 'X-CSRF-Token'] }))
app.get('/api/v1/health', (_req, res) => res.json({ status: 'ok' }))
app.use((req, res, next) => {
  const isDocumentUpdate = req.method === 'PUT' && /^\/api\/v1\/workspaces\/documents\/[a-f\d]{24}$/i.test(req.path)
  express.json({ limit: isDocumentUpdate ? '2mb' : '10kb', strict: true })(req, res, next)
})
app.use(cookieParser())
app.get('/api/v1/auth/csrf', (req, res) => {
  const token = randomBytes(32).toString('hex')
  res.cookie('notexa_csrf', token, { httpOnly: false, secure: env.COOKIE_SECURE, sameSite: env.COOKIE_SAME_SITE, path: '/', maxAge: 7 * 24 * 60 * 60 * 1000 })
  res.set('Cache-Control', 'no-store')
  res.json({ csrfToken: token })
})
// Express 5 exposes req.query as a getter, so sanitizers must mutate it in place
// instead of assigning a replacement object.
app.use(mongoSanitize({ replaceWith: '_' }))
// HPP 0.2.x writes back to req.query, which is a getter in Express 5.
// Reject duplicate query keys directly without assigning to req.query.
app.use((req, res, next) => {
  const keys = [...new URL(req.originalUrl, 'http://localhost').searchParams.keys()]
  if (new Set(keys).size !== keys.length) return res.status(400).json({ error: { code: 'DUPLICATE_QUERY_PARAMETER', message: 'Duplicate query parameters are not allowed' } })
  next()
})
app.use((req, _res, next) => {
  const isDocumentUpdate = req.method === 'PUT' && /^\/api\/v1\/workspaces\/documents\/[a-f\d]{24}$/i.test(req.path)
  if (req.body && !isDocumentUpdate) req.body = sanitize(req.body)
  next()
})
app.use(pinoHttp({ logger, redact: ['req.headers.cookie', 'req.headers.authorization'] }))
app.use(globalLimiter)
app.use(csrfProtection)
app.use('/api/v1/auth', authRoutes)
app.use('/api/v1/workspaces', workspaceRoutes)
app.use('/api/v1/voice', voiceRoutes)
if (env.NODE_ENV === 'production') {
  const clientBuild = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist')
  app.use(express.static(clientBuild, { index: false, maxAge: '1h' }))
  app.get('/{*path}', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next()
    res.sendFile(path.join(clientBuild, 'index.html'), error => { if (error) next(error) })
  })
}
app.use(notFound)
app.use(errorHandler)
