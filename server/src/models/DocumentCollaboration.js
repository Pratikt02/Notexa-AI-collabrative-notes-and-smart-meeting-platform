import mongoose from 'mongoose'

const collaborationSchema = new mongoose.Schema({
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true, unique: true, index: true },
  snapshot: { type: Buffer, default: null },
  updateCount: { type: Number, default: 0 },
}, { timestamps: true })
export const DocumentCollaboration = mongoose.models.DocumentCollaboration || mongoose.model('DocumentCollaboration', collaborationSchema)
