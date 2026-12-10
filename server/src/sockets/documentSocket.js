import { modifyAwarenessUpdate } from 'y-protocols/awareness'
import * as decoding from 'lib0/decoding'
import { documentService } from '../services/document.service.js'
import { documentCollaborationService } from '../services/documentCollaboration.service.js'
import { logger } from '../config/logger.js'

const roomFor = id => `document:${id}`
const awarenessByDocument = new Map()
const colorFor = userId => {
  const palette = ['#2fc2b8', '#8f7ef2', '#f2665e', '#d99a00', '#3984c6', '#58a66f']
  const hash = [...String(userId)].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7)
  return palette[hash % palette.length]
}

function readAwarenessClientIds(update) {
  const decoder = decoding.createDecoder(update)
  const count = decoding.readVarUint(decoder)
  if (count < 1 || count > 4) throw new Error('Invalid awareness update')
  const ids = []
  for (let i = 0; i < count; i += 1) {
    ids.push(decoding.readVarUint(decoder))
    decoding.readVarUint(decoder)
    decoding.readVarString(decoder)
  }
  return ids
}

export function registerDocumentSocket(io) {
  io.on('connection', socket => {
    const joinedDocuments = new Set()
    let updateWindowStart = Date.now()
    let updateCount = 0

    socket.on('doc:join', async ({ documentId } = {}, callback) => {
      try {
        if (!/^[a-f\d]{24}$/i.test(documentId || '')) throw new Error('Invalid document')
        const document = await documentService.get(socket.data.user.id, documentId)
        const state = await documentCollaborationService.state(documentId)
        await socket.join(roomFor(documentId))
        joinedDocuments.add(documentId)
        if (!awarenessByDocument.has(documentId)) awarenessByDocument.set(documentId, new Map())
        const awarenessPeers = [...awarenessByDocument.get(documentId).values()].map(entry => entry.update)
        socket.emit('doc:state', { documentId, update: state.update, fresh: state.fresh, legacyContent: document.content || '' })
        for (const update of awarenessPeers) socket.emit('doc:awareness', { documentId, update })
        socket.to(roomFor(documentId)).emit('doc:peer-joined', { documentId, user: { id: socket.data.user.id, name: socket.data.user.name, color: colorFor(socket.data.user.id) } })
        if (typeof callback === 'function') callback({ ok: true, documentId })
      } catch (error) {
        if (typeof callback === 'function') callback({ ok: false, error: error.message })
      }
    })

    socket.on('doc:leave', async ({ documentId } = {}, callback) => {
      if (!joinedDocuments.has(documentId)) return callback?.({ ok: true })
      joinedDocuments.delete(documentId)
      await socket.leave(roomFor(documentId))
      const peers = awarenessByDocument.get(documentId)
      const peer = peers?.get(socket.id)
      peers?.delete(socket.id)
      if (peers?.size === 0) awarenessByDocument.delete(documentId)
      socket.to(roomFor(documentId)).emit('doc:peer-left', { documentId, clientIds: peer?.clientIds || [], userId: socket.data.user.id })
      callback?.({ ok: true })
    })

    socket.on('doc:update', async ({ documentId, update, content } = {}, callback) => {
      const ack = result => { if (typeof callback === 'function') callback(result) }
      if (!joinedDocuments.has(documentId) || !(Buffer.isBuffer(update) || update instanceof Uint8Array) || update.byteLength === 0 || update.byteLength > 256 * 1024) return ack({ ok: false, error: 'Invalid or unauthorized update' })
      if (Date.now() - updateWindowStart > 10000) { updateWindowStart = Date.now(); updateCount = 0 }
      if (++updateCount > 120) { socket.emit('doc:error', { documentId, message: 'Too many editing updates; please slow down.' }); return ack({ ok: false, error: 'Rate limited' }) }
      // Keep collaborators in sync immediately; MongoDB persistence may take
      // longer and should not add database latency to each keystroke.
      const persistence = documentCollaborationService.applyUpdate(documentId, socket.data.user.id, update, content)
      socket.to(roomFor(documentId)).emit('doc:update', { documentId, update })
      try {
        await persistence
        ack({ ok: true })
      } catch (error) { socket.emit('doc:error', { documentId, message: error.message }); ack({ ok: false, error: error.message }) }
    })

    socket.on('doc:awareness', ({ documentId, update } = {}) => {
      if (!joinedDocuments.has(documentId) || !(Buffer.isBuffer(update) || update instanceof Uint8Array) || update.byteLength === 0 || update.byteLength > 16 * 1024) return
      try {
        const bytes = new Uint8Array(update)
        const clientIds = readAwarenessClientIds(bytes)
        const authenticatedUpdate = modifyAwarenessUpdate(bytes, state => state ? { ...state, user: { id: socket.data.user.id, name: socket.data.user.name, color: colorFor(socket.data.user.id) } } : null)
        if (!awarenessByDocument.has(documentId)) awarenessByDocument.set(documentId, new Map())
        awarenessByDocument.get(documentId).set(socket.id, { update: authenticatedUpdate, clientIds })
        socket.to(roomFor(documentId)).emit('doc:awareness', { documentId, update: authenticatedUpdate })
      } catch { socket.emit('doc:error', { documentId, message: 'Invalid collaborator presence update.' }) }
    })

    socket.on('disconnect', () => {
      for (const documentId of joinedDocuments) {
        const peers = awarenessByDocument.get(documentId)
        const peer = peers?.get(socket.id)
        peers?.delete(socket.id)
        if (peers?.size === 0) awarenessByDocument.delete(documentId)
        socket.to(roomFor(documentId)).emit('doc:peer-left', { documentId, clientIds: peer?.clientIds || [], userId: socket.data.user.id })
      }
      logger.debug({ userId: socket.data.user.id, count: joinedDocuments.size }, 'Document collaboration disconnected')
    })
  })
}
