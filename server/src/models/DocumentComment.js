import mongoose from 'mongoose'

const commentSchema = new mongoose.Schema({
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true, index: true },
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  parentCommentId: { type: mongoose.Schema.Types.ObjectId, ref: 'DocumentComment', default: null },
  content: { type: String, required: true, trim: true, maxlength: 5000 },
  anchor: { type: String, maxlength: 500, default: '' },
  resolved: { type: Boolean, default: false },
}, { timestamps: true })
commentSchema.index({ documentId: 1, createdAt: 1 })
export const DocumentComment = mongoose.models.DocumentComment || mongoose.model('DocumentComment', commentSchema)
