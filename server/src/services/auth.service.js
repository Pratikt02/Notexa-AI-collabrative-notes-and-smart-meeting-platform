import argon2 from 'argon2'
import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { User } from '../models/User.js'
import { RefreshToken } from '../models/RefreshToken.js'
import { tokenService } from './token.service.js'
import { ApiError } from '../utils/ApiError.js'

const DUMMY_HASH = '$argon2id$v=19$m=65536,t=3,p=4$MDEyMzQ1Njc4OWFiY2RlZg$V4xZ7zPcD8nZ2i6DqGq2v3gHLq7Kng8Qx5Fe0WwcVuI'
const commonPasswords = new Set(['password1', 'password123', 'qwerty123', 'letmein1', 'welcome1', 'admin123', 'iloveyou1', 'abc12345'])

async function authResult(user) {
  const refresh = await tokenService.createRefresh(user.id)
  return { user: user.toJSON(), accessToken: tokenService.signAccess(user), refreshToken: refresh.token }
}

export const authService = {
  async register({ name, email, password }) {
    if (commonPasswords.has(password.toLowerCase())) throw new ApiError(400, 'Choose a less common password', 'WEAK_PASSWORD')
    if (await User.exists({ email })) throw new ApiError(409, 'An account with this email already exists', 'DUPLICATE_EMAIL')
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id })
    const user = await User.create({ name, email, passwordHash })
    return authResult(user)
  },
  async login({ email, password }) {
    const user = await User.findOne({ email }).select('+passwordHash')
    if (!user) {
      await argon2.verify(DUMMY_HASH, password).catch(() => false)
      throw new ApiError(401, 'Email or password is incorrect', 'INVALID_CREDENTIALS')
    }
    if (user.lockUntil && user.lockUntil > new Date()) throw new ApiError(401, 'Email or password is incorrect', 'INVALID_CREDENTIALS')
    const matched = await argon2.verify(user.passwordHash, password).catch(() => false)
    if (!matched || !user.isActive) {
      user.failedLoginAttempts += 1
      if (user.failedLoginAttempts >= 5) {
        user.lockUntil = new Date(Date.now() + 15 * 60 * 1000)
        user.failedLoginAttempts = 0
      }
      await user.save()
      throw new ApiError(401, 'Email or password is incorrect', 'INVALID_CREDENTIALS')
    }
    user.failedLoginAttempts = 0
    user.lockUntil = null
    user.lastLoginAt = new Date()
    await user.save()
    return authResult(user)
  },
  async refresh(rawToken) {
    let claims
    try { claims = jwt.verify(rawToken, env.JWT_REFRESH_SECRET, { issuer: 'notexa', audience: 'notexa-client' }) } catch { throw new ApiError(401, 'Session expired. Please sign in again.', 'INVALID_SESSION') }
    const user = await User.findById(claims.sub)
    if (!user || !user.isActive) {
      await tokenService.revoke(rawToken)
      throw new ApiError(401, 'Session expired. Please sign in again.', 'INVALID_SESSION')
    }
    const refresh = await tokenService.rotate(rawToken)
    if (!refresh) throw new ApiError(401, 'Session expired. Please sign in again.', 'INVALID_SESSION')
    return { user: user.toJSON(), accessToken: tokenService.signAccess(user), refreshToken: refresh.token }
  },
  async logout(rawToken) { await tokenService.revoke(rawToken) },
  async logoutAll(userId) { await RefreshToken.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } }) },
  createUserId() { return randomUUID() },
}
