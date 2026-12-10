import { Document } from '../models/Document.js'
import { DocumentVersion } from '../models/DocumentVersion.js'
import { DocumentFolder } from '../models/DocumentFolder.js'
import { DocumentComment } from '../models/DocumentComment.js'
import { DocumentCollaboration } from '../models/DocumentCollaboration.js'
import { DocumentUpdate } from '../models/DocumentUpdate.js'
import { workspaceService } from './workspace.service.js'
import { ApiError } from '../utils/ApiError.js'
import xss from 'xss'

const documentHtmlOptions = { whiteList: { p: ['style'], br: [], strong: [], b: [], em: [], i: [], u: [], s: [], del: [], code: [], pre: [], blockquote: [], h1: [], h2: [], h3: [], ul: [], ol: [], li: ['data-type', 'data-checked'], a: ['href', 'target', 'rel'], img: ['src', 'alt', 'title', 'width', 'height'], table: [], tbody: [], tr: [], th: ['colspan', 'rowspan'], td: ['colspan', 'rowspan'], mark: ['data-color', 'style'], hr: [] } }

function canManage(document, workspace, userId) {
  return document.createdBy.equals(userId) || workspace.ownerId.equals(userId)
}

function escapeRegex(value) { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }

export const documentService = {
  async create(userId, workspaceId, title) {
    await workspaceService.requireMember(workspaceId, userId)
    return Document.create({ workspaceId, title, createdBy: userId, updatedBy: userId, lastEditedBy: userId })
  },
  async list(userId, workspaceId, { search = '', favorite = false, trash = false, mine = false, shared = false, folderId = null, page = 1, limit = 50 } = {}) {
    await workspaceService.requireMember(workspaceId, userId)
    const filter = { workspaceId, isDeleted: Boolean(trash) }
    if (favorite) filter.favorites = userId
    if (mine) filter.createdBy = userId
    if (shared) filter.createdBy = { $ne: userId }
    if (folderId) filter.folderId = folderId
    if (search.trim()) {
      const pattern = new RegExp(escapeRegex(search.trim().slice(0, 100)), 'i')
      filter.$or = [{ title: pattern }, { content: pattern }]
    }
    return Document.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).populate('lastEditedBy', 'name')
  },
  async get(userId, documentId, { includeDeleted = false } = {}) {
    const doc = await Document.findById(documentId)
    if (!doc || (doc.isDeleted && !includeDeleted)) throw new ApiError(404, 'Document not found', 'DOCUMENT_NOT_FOUND')
    await workspaceService.requireMember(doc.workspaceId, userId)
    return doc
  },
  async update(userId, documentId, values) {
    const doc = await this.get(userId, documentId)
    const safeValues = {
      ...values,
      ...(values.title !== undefined ? { title: xss(values.title, { whiteList: {}, stripIgnoreTag: true, stripIgnoreTagBody: ['script'] }) } : {}),
      ...(values.content !== undefined ? { content: xss(values.content, documentHtmlOptions) } : {}),
    }
    const changed = (safeValues.title !== undefined && safeValues.title !== doc.title) || (safeValues.content !== undefined && safeValues.content !== doc.content)
    if (changed) {
      await DocumentVersion.create({ documentId: doc.id, title: doc.title, content: doc.content, createdBy: doc.updatedBy || doc.createdBy })
      const stale = await DocumentVersion.find({ documentId: doc.id }).sort({ createdAt: -1 }).skip(100).select('_id').lean()
      if (stale.length) await DocumentVersion.deleteMany({ _id: { $in: stale.map(version => version._id) } })
    }
    doc.title = safeValues.title ?? doc.title
    doc.content = safeValues.content ?? doc.content
    doc.updatedBy = userId
    doc.lastEditedBy = userId
    await doc.save()
    return doc
  },
  async setFavorite(userId, documentId) {
    const doc = await this.get(userId, documentId)
    const existing = doc.favorites.some(id => id.equals(userId))
    if (existing) doc.favorites.pull(userId)
    else doc.favorites.addToSet(userId)
    await doc.save()
    return { document: doc, isFavorite: !existing }
  },
  async move(userId, documentId, folderId) {
    const doc = await this.get(userId, documentId)
    if (folderId) {
      const folder = await DocumentFolder.findOne({ _id: folderId, workspaceId: doc.workspaceId })
      if (!folder) throw new ApiError(404, 'Folder not found', 'FOLDER_NOT_FOUND')
    }
    doc.folderId = folderId || null
    doc.updatedBy = userId
    await doc.save()
    return doc
  },
  async duplicate(userId, documentId) {
    const doc = await this.get(userId, documentId)
    return Document.create({ workspaceId: doc.workspaceId, title: `${doc.title} (copy)`, content: doc.content, folderId: doc.folderId, createdBy: userId, updatedBy: userId, lastEditedBy: userId })
  },
  async trash(userId, documentId) {
    const doc = await this.get(userId, documentId)
    const workspace = await workspaceService.requireMember(doc.workspaceId, userId)
    if (!canManage(doc, workspace, userId)) throw new ApiError(403, 'Only the document creator or workspace owner can delete it', 'DOCUMENT_DELETE_FORBIDDEN')
    doc.isDeleted = true
    doc.deletedAt = new Date()
    await doc.save()
    return doc
  },
  async restore(userId, documentId) {
    const doc = await this.get(userId, documentId, { includeDeleted: true })
    const workspace = await workspaceService.requireMember(doc.workspaceId, userId)
    if (!canManage(doc, workspace, userId)) throw new ApiError(403, 'Only the document creator or workspace owner can restore it', 'DOCUMENT_RESTORE_FORBIDDEN')
    doc.isDeleted = false
    doc.deletedAt = null
    await doc.save()
    return doc
  },
  async permanentlyDelete(userId, documentId) {
    const doc = await this.get(userId, documentId, { includeDeleted: true })
    const workspace = await workspaceService.requireMember(doc.workspaceId, userId)
    if (!canManage(doc, workspace, userId)) throw new ApiError(403, 'Only the document creator or workspace owner can permanently delete it', 'DOCUMENT_DELETE_FORBIDDEN')
    await Promise.all([Document.deleteOne({ _id: doc._id }), DocumentVersion.deleteMany({ documentId: doc._id }), DocumentComment.deleteMany({ documentId: doc._id }), DocumentCollaboration.deleteMany({ documentId: doc._id }), DocumentUpdate.deleteMany({ documentId: doc._id })])
    return { success: true }
  },
  async versions(userId, documentId) {
    await this.get(userId, documentId)
    return DocumentVersion.find({ documentId }).sort({ createdAt: -1 }).limit(100).populate('createdBy', 'name')
  },
  async restoreVersion(userId, documentId, versionId) {
    const doc = await this.get(userId, documentId)
    const version = await DocumentVersion.findOne({ _id: versionId, documentId })
    if (!version) throw new ApiError(404, 'Version not found', 'DOCUMENT_VERSION_NOT_FOUND')
    await DocumentVersion.create({ documentId: doc.id, title: doc.title, content: doc.content, createdBy: userId })
    doc.title = version.title
    doc.content = version.content
    doc.updatedBy = userId
    doc.lastEditedBy = userId
    await doc.save()
    return doc
  },
}
