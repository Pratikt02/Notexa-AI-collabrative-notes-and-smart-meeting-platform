import mongoose from 'mongoose'

const voiceChannelSchema = new mongoose.Schema({ name: { type: String, required: true, trim: true, maxlength: 80 }, channelType: { type: String, enum: ['workspace', 'document'], default: 'workspace' }, workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true }, documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', default: null }, createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, isActive: { type: Boolean, default: true } }, { timestamps: true })
export const VoiceChannel = mongoose.models.VoiceChannel || mongoose.model('VoiceChannel', voiceChannelSchema)
