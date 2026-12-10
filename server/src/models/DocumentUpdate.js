import mongoose from 'mongoose'

const updateSchema = new mongoose.Schema({
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true, index: true },
  update: { type: Buffer, required: true, maxlength: 262144 },
}, { timestamps: { createdAt: true, updatedAt: false } })
updateSchema.index({ documentId: 1, createdAt: 1, _id: 1 })
export const DocumentUpdate = mongoose.models.DocumentUpdate || mongoose.model('DocumentUpdate', updateSchema)
