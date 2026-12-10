import { authService } from '../services/auth.service.js'
import { tokenService } from '../services/token.service.js'
import { env } from '../config/env.js'

// Workspace and voice APIs live outside /auth, so the access cookie must
// cover the full API namespace (including the Socket.IO endpoint).
const accessCookie = { httpOnly: true, secure: env.COOKIE_SECURE, sameSite: env.COOKIE_SAME_SITE, path: '/api/v1', maxAge: tokenService.accessMs }
const refreshCookie = { ...accessCookie, path: '/api/v1/auth/refresh', maxAge: tokenService.refreshMs }
const csrfCookie = { httpOnly: false, secure: accessCookie.secure, sameSite: accessCookie.sameSite, path: '/', maxAge: tokenService.refreshMs }
const legacyAccessCookie = { ...accessCookie, path: '/api/v1/auth', maxAge: undefined }

function setSession(res, result) {
  // Remove the old, auth-only cookie path during login/refresh so browsers
  // don't send two cookies with the same name to auth endpoints.
  res.clearCookie('notexa_access', legacyAccessCookie)
  res.cookie('notexa_access', result.accessToken, accessCookie)
  res.cookie('notexa_refresh', result.refreshToken, refreshCookie)
  return res.json({ user: result.user })
}

export const authController = {
  async register(req, res) { return setSession(res, await authService.register(req.body)) },
  async login(req, res) { return setSession(res, await authService.login(req.body)) },
  async refresh(req, res) { return setSession(res, await authService.refresh(req.cookies?.notexa_refresh)) },
  async logout(req, res) {
    await authService.logout(req.cookies?.notexa_refresh)
    res.clearCookie('notexa_access', { ...accessCookie, maxAge: undefined })
    res.clearCookie('notexa_access', legacyAccessCookie)
    res.clearCookie('notexa_refresh', { ...refreshCookie, maxAge: undefined })
    if (!req.cookies?.notexa_refresh) res.clearCookie('notexa_csrf', { ...csrfCookie, maxAge: undefined })
    return res.json({ success: true })
  },
  async me(req, res) { return res.json({ user: req.user.toJSON() }) },
}
