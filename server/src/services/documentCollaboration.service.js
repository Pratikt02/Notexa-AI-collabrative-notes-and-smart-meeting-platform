import * as Y from 'yjs'
import { DocumentCollaboration } from '../models/DocumentCollaboration.js'
import { DocumentUpdate } from '../models/DocumentUpdate.js'
import { Document } from '../models/Document.js'
import { DocumentVersion } from '../models/DocumentVersion.js'
import xss from 'xss'

const docs = new Map()
const queues = new Map()
const loads = new Map()
const SNAPSHOT_EVERY = 200

async function loadInternal(documentId) {
  const cached = docs.get(documentId)
  if (cached) return { doc: cached.doc, fresh: false }
  let record = await DocumentCollaboration.findOne({ documentId })
  let fresh = false
  if (!record) {
    try {
      record = await DocumentCollaboration.create({ documentId, snapshot: null, updateCount: 0 })
      fresh = true
    } catch (error) {
      if (error.code !== 11000) throw error
      record = await DocumentCollaboration.findOne({ documentId })
    }
  }
  const doc = new Y.Doc()
  let recovered = false
  if (record?.snapshot?.length) {
    try { Y.applyUpdate(doc, new Uint8Array(record.snapshot)) }
    catch { recovered = true }
  }
  const updates = await DocumentUpdate.find({ documentId }).sort({ createdAt: 1, _id: 1 }).select('update').lean()
  const invalidUpdates = []
  for (const entry of updates) {
    try { Y.applyUpdate(doc, new Uint8Array(entry.update)) }
    catch {
      recovered = true
      if (entry._id) invalidUpdates.push(entry._id)
    }
  }
  // The HTML document content remains the recoverable copy if old collaboration
  // records were truncated. Remove only records that failed Yjs decoding.
  if (invalidUpdates.length) await DocumentUpdate.deleteMany({ _id: { $in: invalidUpdates } })
  if (recovered && record?.snapshot?.length) {
    await DocumentCollaboration.updateOne({ documentId }, { $set: { snapshot: null, updateCount: 0 } })
  }
  docs.set(documentId, { doc, updateCount: record?.updateCount || updates.length })
  return { doc, fresh: fresh || recovered }
}

async function load(documentId) {
  if (docs.has(documentId)) return { doc: docs.get(documentId).doc, fresh: false }
  if (loads.has(documentId)) return loads.get(documentId)
  const pending = loadInternal(documentId)
  loads.set(documentId, pending)
  try { return await pending } finally { if (loads.get(documentId) === pending) loads.delete(documentId) }
}

function serializeUpdates(documentId, job) {
  const previous = queues.get(documentId) || Promise.resolve()
  const next = previous.catch(() => {}).then(job)
  queues.set(documentId, next)
  return next.finally(() => { if (queues.get(documentId) === next) queues.delete(documentId) })
}

async function append(documentId, userId, rawUpdate, content) {
  const update = Buffer.from(rawUpdate)
  return serializeUpdates(documentId, async () => {
    const state = await load(documentId)
    const probe = new Y.Doc()
    try { Y.applyUpdate(probe, new Uint8Array(update)) } finally { probe.destroy() }
    await DocumentUpdate.create({ documentId, update })
    Y.applyUpdate(state.doc, new Uint8Array(update))
    if (typeof content === 'string' && content.length <= 500000) {
      const safeContent = xss(content, { whiteList: { p: ['style'], br: [], strong: [], b: [], em: [], i: [], u: [], s: [], del: [], code: [], pre: [], blockquote: [], h1: [], h2: [], h3: [], ul: [], ol: [], li: ['data-type', 'data-checked'], a: ['href', 'target', 'rel'], img: ['src', 'alt', 'title', 'width', 'height'], table: [], tbody: [], tr: [], th: ['colspan', 'rowspan'], td: ['colspan', 'rowspan'], mark: ['data-color', 'style'], hr: [] } })
      const document = await Document.findById(documentId).select('content title updatedBy createdBy').lean()
      if (document && document.content !== safeContent) {
        const latest = await DocumentVersion.findOne({ documentId }).sort({ createdAt: -1 }).select('createdAt').lean()
        if (!latest || Date.now() - latest.createdAt.getTime() >= 5 * 60 * 1000) {
          await DocumentVersion.create({ documentId, title: document.title, content: document.content || '', createdBy: document.updatedBy || document.createdBy })
          const stale = await DocumentVersion.find({ documentId }).sort({ createdAt: -1 }).skip(100).select('_id').lean()
          if (stale.length) await DocumentVersion.deleteMany({ _id: { $in: stale.map(version => version._id) } })
        }
        await Document.updateOne({ _id: documentId }, { $set: { content: safeContent, updatedBy: userId, lastEditedBy: userId } })
      } else await Document.updateOne({ _id: documentId }, { $set: { updatedBy: userId, lastEditedBy: userId } })
    }
    state.updateCount += 1
    const collaboration = await DocumentCollaboration.findOneAndUpdate({ documentId }, { $inc: { updateCount: 1 } }, { new: true })
    if (collaboration.updateCount >= SNAPSHOT_EVERY) {
      const snapshot = Buffer.from(Y.encodeStateAsUpdate(state.doc))
      await DocumentCollaboration.updateOne({ documentId }, { $set: { snapshot, updateCount: 0 } })
      await DocumentUpdate.deleteMany({ documentId })
      state.updateCount = 0
    }
    return state.doc
  })
}

export const documentCollaborationService = {
  async state(documentId) {
    const id = String(documentId)
    // A new collaborator must not read a snapshot while prior accepted updates
    // are still waiting in the per-document persistence queue.
    await queues.get(id)?.catch(() => {})
    const result = await load(id)
    return { update: Y.encodeStateAsUpdate(result.doc), fresh: result.fresh }
  },
  async applyUpdate(documentId, userId, update, content) {
    if (!(Buffer.isBuffer(update) || update instanceof Uint8Array) || update.byteLength === 0 || update.byteLength > 256 * 1024) throw new Error('Invalid or oversized collaboration update')
    if (content !== undefined && (typeof content !== 'string' || content.length > 500000)) throw new Error('Invalid document content')
    const doc = await append(String(documentId), userId, update, content)
    return Y.encodeStateAsUpdate(doc)
  },
  destroyAll() {
    for (const state of docs.values()) state.doc.destroy()
    docs.clear()
  },
}
