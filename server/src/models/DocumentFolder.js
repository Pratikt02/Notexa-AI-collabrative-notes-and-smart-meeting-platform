import mongoose from 'mongoose'

const folderSchema = new mongoose.Schema({
  workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  parentFolderId: { type: mongoose.Schema.Types.ObjectId, ref: 'DocumentFolder', default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true })
folderSchema.index({ workspaceId: 1, parentFolderId: 1, name: 1 })
export const DocumentFolder = mongoose.models.DocumentFolder || mongoose.model('DocumentFolder', folderSchema)
