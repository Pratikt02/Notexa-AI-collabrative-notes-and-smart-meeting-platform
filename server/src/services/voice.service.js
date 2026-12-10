import { VoiceChannel } from '../models/VoiceChannel.js'
import { VoiceSession } from '../models/VoiceSession.js'
import { workspaceService } from './workspace.service.js'
import { ApiError } from '../utils/ApiError.js'

export const voiceService = {
  async authorize(channelId, userId) {
    const channel = await VoiceChannel.findOne({ _id: channelId, isActive: true })
    if (!channel) throw new ApiError(404, 'Voice channel not found', 'VOICE_CHANNEL_NOT_FOUND')
    const workspace = await workspaceService.requireMember(channel.workspaceId, userId)
    channel.workspaceOwnerId = String(workspace.ownerId)
    return channel
  },
  async join(channel, userId, socketId) {
    await VoiceSession.updateOne({ channelId: channel.id, userId, leftAt: null }, { $set: { leftAt: new Date() } })
    return VoiceSession.create({ channelId: channel.id, userId, socketId, microphoneStatus: 'muted' })
  },
  async leave(channelId, userId, socketId) {
    await VoiceSession.updateOne({ channelId, userId, socketId, leftAt: null }, { $set: { leftAt: new Date() } })
  },
  async setMic(channelId, userId, muted) {
    const session = await VoiceSession.findOne({ channelId, userId, leftAt: null })
    if (!session) throw new ApiError(404, 'Active voice session not found', 'VOICE_SESSION_NOT_FOUND')
    if (!muted && session.serverMuted) throw new ApiError(403, 'The workspace owner has muted your microphone', 'VOICE_MIC_MODERATED')
    session.microphoneStatus = muted ? 'muted' : 'unmuted'
    await session.save()
    return { muted: session.serverMuted || session.microphoneStatus === 'muted', serverMuted: session.serverMuted }
  },
  async setModeratedMic(channelId, targetUserId, serverMuted) {
    const session = await VoiceSession.findOneAndUpdate(
      { channelId, userId: targetUserId, leftAt: null },
      { $set: { serverMuted } },
      { new: true },
    )
    if (!session) throw new ApiError(404, 'Participant is no longer in this voice room', 'VOICE_PARTICIPANT_NOT_FOUND')
    return { muted: session.serverMuted || session.microphoneStatus === 'muted', serverMuted: session.serverMuted }
  },
  async participants(channelId, ownerId) {
    const sessions = await VoiceSession.find({ channelId, leftAt: null }).populate('userId', 'name email')
    return sessions.filter(session => session.userId).map(session => ({ userId: session.userId.id, name: session.userId.name, isOwner: String(session.userId.id) === String(ownerId), microphoneStatus: session.serverMuted || session.microphoneStatus === 'muted' ? 'muted' : 'unmuted', serverMuted: session.serverMuted, socketId: session.socketId }))
  },
}
