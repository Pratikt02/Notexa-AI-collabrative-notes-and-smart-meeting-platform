import mongoose from 'mongoose'

const memberSchema = new mongoose.Schema({ userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, role: { type: String, enum: ['owner', 'member'], default: 'member' }, joinedAt: { type: Date, default: Date.now } }, { _id: false })
const workspaceSchema = new mongoose.Schema({ name: { type: String, required: true, trim: true, maxlength: 80 }, ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true }, inviteCode: { type: String, required: true, unique: true, select: false }, members: { type: [memberSchema], default: [] } }, { timestamps: true })
export const Workspace = mongoose.models.Workspace || mongoose.model('Workspace', workspaceSchema)
