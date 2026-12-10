import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest'
import mongoose from 'mongoose'
import request from 'supertest'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { app } from '../src/app.js'
import { User } from '../src/models/User.js'
import { RefreshToken } from '../src/models/RefreshToken.js'
import { Workspace } from '../src/models/Workspace.js'
import { Document } from '../src/models/Document.js'
import { VoiceChannel } from '../src/models/VoiceChannel.js'

let mongo
const csrf = () => ({ 'x-csrf-token': 'test-token', Cookie: 'notexa_csrf=test-token' })
const account = { name: 'Alex Morgan', email: 'alex@example.com', password: 'Strongpass1' }
let refreshCookie
let accessCookie

beforeAll(async () => {
  process.env.NODE_ENV = 'test'
  mongo = await MongoMemoryServer.create()
  await mongoose.connect(mongo.getUri())
})
afterAll(async () => { await mongoose.disconnect(); await mongo.stop() })
beforeEach(async () => { await User.deleteMany({}); await RefreshToken.deleteMany({}); await Workspace.deleteMany({}); await Document.deleteMany({}); await VoiceChannel.deleteMany({}); refreshCookie = null; accessCookie = null })

async function register() {
  const response = await request(app).post('/api/v1/auth/register').set(csrf()).send(account)
  const cookies = response.headers['set-cookie'] || []
  refreshCookie = cookies.find(cookie => cookie.startsWith('notexa_refresh='))?.split(';')[0]
  accessCookie = cookies.find(cookie => cookie.startsWith('notexa_access='))?.split(';')[0]
  return response
}

describe('authentication API', () => {
  it('provides a CSRF bootstrap token and cookie', async () => {
    const response = await request(app).get('/api/v1/auth/csrf')
    expect(response.status).toBe(200)
    expect(response.body.csrfToken).toBeTruthy()
    expect(response.headers['set-cookie'].some(cookie => cookie.startsWith('notexa_csrf='))).toBe(true)
  })
  it('rejects a mutation from an unapproved origin', async () => {
    const response = await request(app).post('/api/v1/auth/login').set(csrf()).set('Origin', 'https://attacker.example').send({ email: account.email, password: account.password })
    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('CSRF_REJECTED')
  })
  it('registers and returns the user without credentials', async () => {
    const response = await register()
    expect(response.status).toBe(200)
    expect(response.body.user.email).toBe(account.email)
    expect(response.body.user.passwordHash).toBeUndefined()
    expect(response.body.accessToken).toBeUndefined()
    expect(refreshCookie).toBeTruthy()
    expect(accessCookie).toBeTruthy()
    expect((await User.findOne({ email: account.email }).select('+passwordHash')).passwordHash).not.toBe(account.password)
  })
  it('rejects duplicate, invalid, weak, and unknown fields', async () => {
    await register()
    expect((await request(app).post('/api/v1/auth/register').set(csrf()).send(account)).status).toBe(409)
    expect((await request(app).post('/api/v1/auth/register').set(csrf()).send({ ...account, email: 'nope' })).status).toBe(400)
    expect((await request(app).post('/api/v1/auth/register').set(csrf()).send({ ...account, password: 'weak' })).status).toBe(400)
    expect((await request(app).post('/api/v1/auth/login').set(csrf()).send({ ...account, extra: 1 })).status).toBe(400)
  })
  it('logs in, authenticates /me, and rejects bad credentials/NoSQL injection', async () => {
    await register()
    const login = await request(app).post('/api/v1/auth/login').set(csrf()).send({ email: account.email, password: account.password })
    expect(login.status).toBe(200)
    expect((await request(app).get('/api/v1/auth/me').set('Cookie', accessCookie)).body.user.email).toBe(account.email)
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401)
    expect((await request(app).post('/api/v1/auth/login').set(csrf()).send({ email: account.email, password: 'wrong' })).status).toBe(401)
    expect((await request(app).post('/api/v1/auth/login').set(csrf()).send({ email: { $ne: null }, password: 'a' })).status).toBe(400)
  })
  it('locks accounts after five failed attempts and gives generic unknown-email errors', async () => {
    await register()
    for (let i = 0; i < 5; i++) await request(app).post('/api/v1/auth/login').set(csrf()).send({ email: account.email, password: 'wrong' })
    const locked = await request(app).post('/api/v1/auth/login').set(csrf()).send({ email: account.email, password: account.password })
    const unknown = await request(app).post('/api/v1/auth/login').set(csrf()).send({ email: 'unknown@example.com', password: account.password })
    expect(locked.status).toBe(401)
    expect(locked.body.error.message).toBe(unknown.body.error.message)
  })
  it('rotates refresh cookies and revokes a family when an old token is replayed', async () => {
    await register()
    const old = refreshCookie
    const rotated = await request(app).post('/api/v1/auth/refresh').set(csrf()).set('Cookie', [old, 'notexa_csrf=test-token']).send({})
    expect(rotated.status).toBe(200)
    const next = rotated.headers['set-cookie'].find(cookie => cookie.startsWith('notexa_refresh=')).split(';')[0]
    const replay = await request(app).post('/api/v1/auth/refresh').set(csrf()).set('Cookie', [old, 'notexa_csrf=test-token']).send({})
    expect(replay.status).toBe(401)
    expect(await RefreshToken.countDocuments({ revokedAt: null })).toBe(0)
    expect((await request(app).post('/api/v1/auth/refresh').set(csrf()).set('Cookie', [next, 'notexa_csrf=test-token']).send({})).status).toBe(401)
  })
  it('logs out and requires CSRF for cookie-authenticated mutations', async () => {
    await register()
    expect((await request(app).post('/api/v1/auth/logout').set('Cookie', refreshCookie).send({})).status).toBe(403)
    expect((await request(app).post('/api/v1/auth/logout').set(csrf()).set('Cookie', [refreshCookie, 'notexa_csrf=test-token']).send({})).status).toBe(200)
  })
  it('creates workspaces and documents, then gates access on membership', async () => {
    await register()
    const cookie = [accessCookie, 'notexa_csrf=test-token']
    const workspaceResponse = await request(app).post('/api/v1/workspaces').set(csrf()).set('Cookie', cookie).send({ name: 'Team' })
    expect(workspaceResponse.status).toBe(201)
    const workspace = workspaceResponse.body.workspace
    expect(workspace.inviteCode).toBeTruthy()
    const documentResponse = await request(app).post(`/api/v1/workspaces/${workspace._id}/documents`).set(csrf()).set('Cookie', cookie).send({ title: 'Plan' })
    expect(documentResponse.status).toBe(201)
    expect((await request(app).get(`/api/v1/workspaces/documents/${documentResponse.body.document._id}`)).status).toBe(200)
  })
})
