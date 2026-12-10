import mongoose from 'mongoose'

const versionSchema = new mongoose.Schema({
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true, index: true },
  title: { type: String, required: true, maxlength: 160 },
  content: { type: String, default: '', maxlength: 500000 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true })
versionSchema.index({ documentId: 1, createdAt: -1 })
export const DocumentVersion = mongoose.models.DocumentVersion || mongoose.model('DocumentVersion', versionSchema)
