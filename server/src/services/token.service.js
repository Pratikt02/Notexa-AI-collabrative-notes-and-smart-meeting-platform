import { createHash, randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { RefreshToken } from '../models/RefreshToken.js'

const ACCESS_MS = 15 * 60 * 1000
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000
const hash = token => createHash('sha256').update(token).digest('hex')

export const tokenService = {
  signAccess(user) { return jwt.sign({ sub: user.id, email: user.email }, env.JWT_ACCESS_SECRET, { expiresIn: '15m', issuer: 'notexa', audience: 'notexa-client' }) },
  verifyAccess(token) { return jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer: 'notexa', audience: 'notexa-client' }) },
  async createRefresh(userId, familyId = randomUUID()) {
    const token = jwt.sign({ sub: userId.toString(), family: familyId, jti: randomUUID() }, env.JWT_REFRESH_SECRET, { expiresIn: '7d', issuer: 'notexa', audience: 'notexa-client' })
    await RefreshToken.create({ tokenHash: hash(token), userId, familyId, expiresAt: new Date(Date.now() + REFRESH_MS) })
    return { token, familyId }
  },
  async rotate(rawToken) {
    let claims
    try { claims = jwt.verify(rawToken, env.JWT_REFRESH_SECRET, { issuer: 'notexa', audience: 'notexa-client' }) } catch { return null }
    const tokenHash = hash(rawToken)
    const session = await RefreshToken.findOne({ tokenHash }).select('+tokenHash')
    if (!session) return null
    if (session.usedAt || session.revokedAt) {
      await RefreshToken.updateMany({ familyId: session.familyId, revokedAt: null }, { $set: { revokedAt: new Date() } })
      return null
    }
    if (session.expiresAt <= new Date()) {
      session.revokedAt = new Date()
      await session.save()
      return null
    }
    session.usedAt = new Date()
    await session.save()
    return this.createRefresh(claims.sub, session.familyId)
  },
  async revoke(rawToken) {
    if (!rawToken) return
    const session = await RefreshToken.findOne({ tokenHash: hash(rawToken) })
    if (session) await RefreshToken.updateMany({ familyId: session.familyId, revokedAt: null }, { $set: { revokedAt: new Date() } })
  },
  accessMs: ACCESS_MS,
  refreshMs: REFRESH_MS,
}
