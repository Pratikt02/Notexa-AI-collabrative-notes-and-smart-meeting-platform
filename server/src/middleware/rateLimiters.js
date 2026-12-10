import { rateLimit } from 'express-rate-limit'

export const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  // The UI refreshes this authenticated read-only endpoint periodically so
  // teammates see newly created rooms and current participant counts.
  skip: req => req.method === 'GET' && /^\/api\/v1\/voice\/workspaces\/[^/]+\/channels$/.test(req.path),
  message: { error: { code: 'RATE_LIMITED', message: 'Too many requests. Try again later.' } },
})
export const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: { code: 'RATE_LIMITED', message: 'Too many authentication attempts. Try again later.' } } })
