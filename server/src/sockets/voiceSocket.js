import { tokenService } from '../services/token.service.js'
import { User } from '../models/User.js'
import { voiceService } from '../services/voice.service.js'
import { workspaceService } from '../services/workspace.service.js'
import { logger } from '../config/logger.js'

const ack = (callback, value) => { if (typeof callback === 'function') callback(value) }
const roomFor = channelId => `voice:${channelId}`
const allowedSignalEvents = new Set(['voice:offer', 'voice:answer', 'voice:ice'])
const workspacePresence = new Map()

function publicPresence(workspaceId) {
  return [...(workspacePresence.get(workspaceId)?.values() || [])].map(({ userId, name, activity }) => ({ userId, name, activity }))
}

function removePresence(socket, broadcast = true) {
  const workspaceId = socket.data.presenceWorkspaceId
  if (!workspaceId) return
  const members = workspacePresence.get(workspaceId)
  const member = members?.get(socket.data.user.id)
  member?.socketIds.delete(socket.id)
  if (member && member.socketIds.size === 0) members.delete(socket.data.user.id)
  if (members?.size === 0) workspacePresence.delete(workspaceId)
  socket.leave(`presence:${workspaceId}`)
  socket.data.presenceWorkspaceId = null
  if (broadcast) socket.to(`presence:${workspaceId}`).emit('presence:update', publicPresence(workspaceId))
}

export function registerVoiceSocket(io) {
  io.use(async (socket, next) => {
    try {
      const raw = socket.handshake.headers.cookie || ''
      const accessToken = raw.split(';').map(value => value.trim()).find(value => value.startsWith('notexa_access='))?.slice('notexa_access='.length)
      if (!accessToken) return next(new Error('Authentication required'))
      const claims = tokenService.verifyAccess(decodeURIComponent(accessToken))
      const user = await User.findById(claims.sub)
      if (!user || !user.isActive) return next(new Error('Authentication required'))
      socket.data.user = { id: user.id, name: user.name }
      next()
    } catch { next(new Error('Authentication required')) }
  })

  io.on('connection', socket => {
    let joinedChannel = null
    let signalWindowStarted = Date.now()
    let signalCount = 0

    socket.on('presence:join', async ({ workspaceId, activity = 'Dashboard' } = {}, callback) => {
      try {
        if (!/^[a-f\d]{24}$/i.test(workspaceId || '')) throw new Error('Select a valid workspace')
        if (!['Dashboard', 'Notes', 'Voice channels', 'Meetings', 'Chat', 'Tasks', 'Files', 'AI Assistant'].includes(activity)) activity = 'Dashboard'
        await workspaceService.requireMember(workspaceId, socket.data.user.id)
        if (socket.data.presenceWorkspaceId === workspaceId) {
          const member = workspacePresence.get(workspaceId)?.get(socket.data.user.id)
          if (member) member.activity = activity
          const list = publicPresence(workspaceId)
          socket.emit('presence:list', list)
          socket.to(`presence:${workspaceId}`).emit('presence:update', list)
          return ack(callback, { ok: true, members: list })
        }
        removePresence(socket)
        socket.data.presenceWorkspaceId = workspaceId
        if (!workspacePresence.has(workspaceId)) workspacePresence.set(workspaceId, new Map())
        const members = workspacePresence.get(workspaceId)
        const existing = members.get(socket.data.user.id) || { userId: socket.data.user.id, name: socket.data.user.name, activity, socketIds: new Set() }
        existing.activity = activity
        existing.socketIds.add(socket.id)
        members.set(socket.data.user.id, existing)
        await socket.join(`presence:${workspaceId}`)
        const list = publicPresence(workspaceId)
        socket.emit('presence:list', list)
        socket.to(`presence:${workspaceId}`).emit('presence:update', list)
        ack(callback, { ok: true, members: list })
      } catch (error) { ack(callback, { ok: false, error: error.message }) }
    })

    socket.on('presence:activity', ({ activity } = {}) => {
      const workspaceId = socket.data.presenceWorkspaceId
      if (!workspaceId || typeof activity !== 'string') return
      const member = workspacePresence.get(workspaceId)?.get(socket.data.user.id)
      if (!member || !['Dashboard', 'Notes', 'Voice channels', 'Meetings', 'Chat', 'Tasks', 'Files', 'AI Assistant'].includes(activity)) return
      member.activity = activity
      socket.to(`presence:${workspaceId}`).emit('presence:update', publicPresence(workspaceId))
    })

    socket.on('voice:join', async ({ channelId } = {}, callback) => {
      try {
        if (joinedChannel) throw new Error('Leave the current channel before joining another')
        if (!/^[a-f\d]{24}$/i.test(channelId || '')) throw new Error('Invalid channel')
        const channel = await voiceService.authorize(channelId, socket.data.user.id)
        const participants = await voiceService.participants(channelId, channel.workspaceOwnerId)
        if (participants.length >= 8) throw new Error('This voice room has reached its small-room limit')
        await voiceService.join(channel, socket.data.user.id, socket.id)
        joinedChannel = channel.id
        await socket.join(roomFor(channel.id))
        const current = await voiceService.participants(channel.id, channel.workspaceOwnerId)
        const withSocketIds = current
        socket.emit('voice:participants', withSocketIds)
        socket.to(roomFor(channel.id)).emit('voice:participant-joined', { userId: socket.data.user.id, name: socket.data.user.name, isOwner: socket.data.user.id === channel.workspaceOwnerId, microphoneStatus: 'muted', socketId: socket.id })
        socket.emit('voice:peer-list', withSocketIds.filter(person => person.userId !== socket.data.user.id))
        ack(callback, { ok: true, channelId: channel.id, participants: withSocketIds })
      } catch (error) { ack(callback, { ok: false, error: error.message }) }
    })

    socket.on('voice:request-peers', async () => {
      if (!joinedChannel) return
      const participants = await voiceService.participants(joinedChannel)
      socket.emit('voice:peer-list', participants.filter(person => person.userId !== socket.data.user.id))
    })

    socket.on('voice:leave', async callback => {
      if (!joinedChannel) return ack(callback, { ok: true })
      const channelId = joinedChannel
      await voiceService.leave(channelId, socket.data.user.id, socket.id)
      joinedChannel = null
      socket.to(roomFor(channelId)).emit('voice:participant-left', { userId: socket.data.user.id, socketId: socket.id })
      await socket.leave(roomFor(channelId))
      ack(callback, { ok: true })
    })

    socket.on('voice:mic', async ({ muted } = {}, callback) => {
      if (!joinedChannel || typeof muted !== 'boolean') return ack(callback, { ok: false, error: 'Not in a voice channel' })
      try {
        const micState = await voiceService.setMic(joinedChannel, socket.data.user.id, muted)
        io.to(roomFor(joinedChannel)).emit('voice:mic', { userId: socket.data.user.id, ...micState })
        ack(callback, { ok: true, ...micState })
      } catch (error) { ack(callback, { ok: false, error: error.message }) }
    })

    socket.on('voice:moderate-mic', async ({ userId, muted } = {}, callback) => {
      try {
        if (!joinedChannel || typeof muted !== 'boolean' || !/^[a-f\d]{24}$/i.test(userId || '')) throw new Error('Invalid moderation request')
        if (userId === socket.data.user.id) throw new Error('Use your microphone control to mute yourself')
        const channel = await voiceService.authorize(joinedChannel, socket.data.user.id)
        if (channel.workspaceOwnerId !== socket.data.user.id) throw new Error('Only the workspace owner can moderate participant microphones')
        const micState = await voiceService.setModeratedMic(joinedChannel, userId, muted)
        io.to(roomFor(joinedChannel)).emit('voice:mic', { userId, ...micState })
        ack(callback, { ok: true, ...micState })
      } catch (error) { ack(callback, { ok: false, error: error.message }) }
    })

    socket.on('voice:speaking', ({ speaking } = {}) => {
      if (joinedChannel && typeof speaking === 'boolean') socket.to(roomFor(joinedChannel)).emit('voice:speaking', { userId: socket.data.user.id, speaking })
    })

    for (const event of allowedSignalEvents) socket.on(event, ({ to, description, candidate } = {}, callback) => {
      if (!joinedChannel || typeof to !== 'string' || typeof description !== 'object' && typeof candidate !== 'object') return ack(callback, { ok: false, error: 'Invalid signaling payload' })
      if (Date.now() - signalWindowStarted > 10000) { signalWindowStarted = Date.now(); signalCount = 0 }
      if (++signalCount > 80) return ack(callback, { ok: false, error: 'Signaling rate limit exceeded' })
      const target = io.sockets.sockets.get(to)
      if (!target || target.data.user?.id === socket.data.user.id || !target.rooms.has(roomFor(joinedChannel))) return ack(callback, { ok: false, error: 'Peer is not in this channel' })
      target.emit(event, { from: socket.id, description, candidate })
      ack(callback, { ok: true })
    })

    socket.on('disconnect', async () => {
      removePresence(socket)
      if (!joinedChannel) return
      const channelId = joinedChannel
      await voiceService.leave(channelId, socket.data.user.id, socket.id).catch(error => logger.warn({ err: error }, 'Could not close voice session'))
      socket.to(roomFor(channelId)).emit('voice:participant-left', { userId: socket.data.user.id })
    })
  })
}
