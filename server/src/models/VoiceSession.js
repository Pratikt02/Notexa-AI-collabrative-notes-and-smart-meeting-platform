import mongoose from 'mongoose'

const voiceSessionSchema = new mongoose.Schema({ channelId: { type: mongoose.Schema.Types.ObjectId, ref: 'VoiceChannel', required: true, index: true }, userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true }, socketId: { type: String, default: null }, joinedAt: { type: Date, default: Date.now }, leftAt: { type: Date, default: null }, microphoneStatus: { type: String, enum: ['muted', 'unmuted'], default: 'muted' }, serverMuted: { type: Boolean, default: false } }, { timestamps: true })
voiceSessionSchema.index({ channelId: 1, userId: 1, leftAt: 1 })
export const VoiceSession = mongoose.models.VoiceSession || mongoose.model('VoiceSession', voiceSessionSchema)
