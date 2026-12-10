import { Router } from 'express'
import { requireAuth } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { VoiceChannel } from '../models/VoiceChannel.js'
import { VoiceSession } from '../models/VoiceSession.js'
import { workspaceService } from '../services/workspace.service.js'
import { voiceChannelCreateBody, workspaceParam } from '../validators/collaboration.validators.js'
import { documentParam } from '../validators/collaboration.validators.js'
import { z } from 'zod'
import { Document } from '../models/Document.js'
import { env } from '../config/env.js'

export const voiceRoutes = Router()
voiceRoutes.use(requireAuth)
voiceRoutes.get('/ice-servers', (_req, res) => {
  const iceServers = [{ urls: ['stun:stun.l.google.com:19302'] }]
  if (env.TURN_URLS && env.TURN_USERNAME && env.TURN_CREDENTIAL) iceServers.push({ urls: env.TURN_URLS.split(',').map(url => url.trim()).filter(Boolean), username: env.TURN_USERNAME, credential: env.TURN_CREDENTIAL })
  res.set('Cache-Control', 'no-store')
  res.json({ iceServers })
})
voiceRoutes.get('/workspaces/:workspaceId/channels', validate({ params: workspaceParam }), asyncHandler(async (req, res) => {
  await workspaceService.requireMember(req.params.workspaceId, req.user.id)
  const channels = await VoiceChannel.find({ workspaceId: req.params.workspaceId, isActive: true }).sort({ createdAt: 1 }).lean()
  const sessions = channels.length ? await VoiceSession.find({ channelId: { $in: channels.map(channel => channel._id) }, leftAt: null }).populate('userId', 'name').lean() : []
  const peopleByChannel = new Map(channels.map(channel => [String(channel._id), []]))
  for (const session of sessions) {
    if (session.userId) peopleByChannel.get(String(session.channelId))?.push({ userId: String(session.userId._id), name: session.userId.name, microphoneStatus: session.microphoneStatus })
  }
  res.json({ channels: channels.map(channel => ({ ...channel, participants: peopleByChannel.get(String(channel._id)) || [], participantCount: peopleByChannel.get(String(channel._id))?.length || 0 })) })
}))
voiceRoutes.post('/channels', validate({ body: voiceChannelCreateBody }), asyncHandler(async (req, res) => {
  await workspaceService.requireMember(req.body.workspaceId, req.user.id)
  const channel = await VoiceChannel.create({ ...req.body, createdBy: req.user.id })
  res.status(201).json({ channel })
}))
voiceRoutes.post('/documents/:documentId/channel', validate({ params: documentParam, body: z.object({ name: z.string().trim().min(1).max(80) }).strict() }), asyncHandler(async (req, res) => {
  const document = await Document.findById(req.params.documentId)
  if (!document) return res.status(404).json({ error: { code: 'DOCUMENT_NOT_FOUND', message: 'Document not found' } })
  await workspaceService.requireMember(document.workspaceId, req.user.id)
  const channel = await VoiceChannel.findOneAndUpdate({ documentId: document.id, isActive: true }, { $setOnInsert: { name: req.body.name, channelType: 'document', workspaceId: document.workspaceId, documentId: document.id, createdBy: req.user.id } }, { new: true, upsert: true })
  res.status(201).json({ channel })
}))
