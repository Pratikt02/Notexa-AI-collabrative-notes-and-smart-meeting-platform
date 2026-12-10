import { Router } from 'express'
import { requireAuth } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { workspaceService } from '../services/workspace.service.js'
import { documentService } from '../services/document.service.js'
import { documentCreateBody, documentParam, documentUpdateBody, inviteJoinBody, workspaceCreateBody, workspaceParam, taskCreateBody, taskUpdateBody, taskParam } from '../validators/collaboration.validators.js'
import { documentListQuery, documentFolderCreateBody, documentFolderUpdateBody, documentMoveBody, documentCommentCreateBody, documentCommentUpdateBody } from '../validators/collaboration.validators.js'
import { DocumentFolder } from '../models/DocumentFolder.js'
import { DocumentComment } from '../models/DocumentComment.js'
import { Document } from '../models/Document.js'
import { Task } from '../models/Task.js'
import { ApiError } from '../utils/ApiError.js'
import { z } from 'zod'

export const workspaceRoutes = Router()
workspaceRoutes.use(requireAuth)
workspaceRoutes.get('/', asyncHandler(async (req, res) => {
  const workspaces = await workspaceService.listFor(req.user.id)
  for (const workspace of workspaces) await workspace.populate('members.userId', 'name email')
  res.json({ workspaces })
}))
workspaceRoutes.post('/', validate({ body: workspaceCreateBody }), asyncHandler(async (req, res) => {
  const workspace = await workspaceService.create(req.user.id, req.body.name)
  const inviteCode = workspace.inviteCode
  await workspace.populate('members.userId', 'name email')
  res.status(201).json({ workspace: { ...workspace.toJSON(), inviteCode } })
}))
workspaceRoutes.post('/join', validate({ body: inviteJoinBody }), asyncHandler(async (req, res) => res.json({ workspace: await workspaceService.join(req.user.id, req.body.inviteCode) })))
workspaceRoutes.get('/documents/:documentId', validate({ params: documentParam }), asyncHandler(async (req, res) => res.json({ document: await documentService.get(req.user.id, req.params.documentId) })))
workspaceRoutes.put('/documents/:documentId', validate({ params: documentParam, body: documentUpdateBody }), asyncHandler(async (req, res) => res.json({ document: await documentService.update(req.user.id, req.params.documentId, req.body) })))
workspaceRoutes.get('/:workspaceId/members', validate({ params: workspaceParam }), asyncHandler(async (req, res) => res.json({ members: await workspaceService.members(req.params.workspaceId, req.user.id) })))
workspaceRoutes.get('/:workspaceId/tasks', validate({ params: workspaceParam }), asyncHandler(async (req, res) => {
  await workspaceService.requireMember(req.params.workspaceId, req.user.id)
  const tasks = await Task.find({ workspaceId: req.params.workspaceId }).sort({ updatedAt: -1 }).populate('assigneeId', 'name email').populate('createdBy', 'name')
  res.json({ tasks })
}))
workspaceRoutes.post('/:workspaceId/tasks', validate({ params: workspaceParam, body: taskCreateBody }), asyncHandler(async (req, res) => {
  const workspace = await workspaceService.requireMember(req.params.workspaceId, req.user.id)
  const { assigneeId, dueDate, ...fields } = req.body
  if (assigneeId && !workspace.members.some(member => member.userId.equals(assigneeId))) throw new ApiError(400, 'Assignee must belong to this workspace', 'INVALID_TASK_ASSIGNEE')
  const task = await Task.create({ ...fields, workspaceId: workspace._id, assigneeId: assigneeId || null, dueDate: dueDate || null, createdBy: req.user.id, updatedBy: req.user.id })
  await task.populate(['assigneeId', 'createdBy'])
  res.status(201).json({ task })
}))
workspaceRoutes.patch('/tasks/:taskId', validate({ params: taskParam, body: taskUpdateBody }), asyncHandler(async (req, res) => {
  const task = await Task.findById(req.params.taskId)
  if (!task) throw new ApiError(404, 'Task not found', 'TASK_NOT_FOUND')
  const workspace = await workspaceService.requireMember(task.workspaceId, req.user.id)
  if (req.body.assigneeId && !workspace.members.some(member => member.userId.equals(req.body.assigneeId))) throw new ApiError(400, 'Assignee must belong to this workspace', 'INVALID_TASK_ASSIGNEE')
  for (const [key, value] of Object.entries(req.body)) task[key] = key === 'dueDate' ? value || null : value
  task.updatedBy = req.user.id
  await task.save()
  await task.populate(['assigneeId', 'createdBy'])
  res.json({ task })
}))
workspaceRoutes.delete('/tasks/:taskId', validate({ params: taskParam }), asyncHandler(async (req, res) => {
  const task = await Task.findById(req.params.taskId)
  if (!task) throw new ApiError(404, 'Task not found', 'TASK_NOT_FOUND')
  await workspaceService.requireMember(task.workspaceId, req.user.id)
  await task.deleteOne()
  res.json({ success: true })
}))
workspaceRoutes.get('/:workspaceId/documents', validate({ params: workspaceParam, query: documentListQuery }), asyncHandler(async (req, res) => {
  const { search, favorite, trash, mine, shared, folderId, page, limit } = req.query
  res.json({ documents: await documentService.list(req.user.id, req.params.workspaceId, { search, favorite: favorite === 'true', trash: trash === 'true', mine: mine === 'true', shared: shared === 'true', folderId, page, limit }) })
}))
workspaceRoutes.post('/:workspaceId/documents', validate({ params: workspaceParam, body: documentCreateBody }), asyncHandler(async (req, res) => res.status(201).json({ document: await documentService.create(req.user.id, req.params.workspaceId, req.body.title) })))
workspaceRoutes.post('/documents/:documentId/duplicate', validate({ params: documentParam }), asyncHandler(async (req, res) => res.status(201).json({ document: await documentService.duplicate(req.user.id, req.params.documentId) })))
workspaceRoutes.patch('/documents/:documentId/favorite', validate({ params: documentParam }), asyncHandler(async (req, res) => res.json(await documentService.setFavorite(req.user.id, req.params.documentId))))
workspaceRoutes.patch('/documents/:documentId/move', validate({ params: documentParam, body: documentMoveBody }), asyncHandler(async (req, res) => res.json({ document: await documentService.move(req.user.id, req.params.documentId, req.body.folderId) })))
workspaceRoutes.delete('/documents/:documentId', validate({ params: documentParam }), asyncHandler(async (req, res) => res.json({ document: await documentService.trash(req.user.id, req.params.documentId) })))
workspaceRoutes.post('/documents/:documentId/restore', validate({ params: documentParam }), asyncHandler(async (req, res) => res.json({ document: await documentService.restore(req.user.id, req.params.documentId) })))
workspaceRoutes.delete('/documents/:documentId/permanent', validate({ params: documentParam }), asyncHandler(async (req, res) => res.json(await documentService.permanentlyDelete(req.user.id, req.params.documentId))))
workspaceRoutes.get('/documents/:documentId/versions', validate({ params: documentParam }), asyncHandler(async (req, res) => res.json({ versions: await documentService.versions(req.user.id, req.params.documentId) })))
workspaceRoutes.post('/documents/:documentId/versions/:versionId/restore', validate({ params: z.object({ documentId: z.string().regex(/^[a-f\d]{24}$/i), versionId: z.string().regex(/^[a-f\d]{24}$/i) }).strict() }), asyncHandler(async (req, res) => res.json({ document: await documentService.restoreVersion(req.user.id, req.params.documentId, req.params.versionId) })))

workspaceRoutes.get('/:workspaceId/folders', validate({ params: workspaceParam }), asyncHandler(async (req, res) => {
  await workspaceService.requireMember(req.params.workspaceId, req.user.id)
  res.json({ folders: await DocumentFolder.find({ workspaceId: req.params.workspaceId }).sort({ name: 1 }) })
}))
workspaceRoutes.post('/:workspaceId/folders', validate({ params: workspaceParam, body: documentFolderCreateBody }), asyncHandler(async (req, res) => {
  await workspaceService.requireMember(req.params.workspaceId, req.user.id)
  if (req.body.parentFolderId && !await DocumentFolder.exists({ _id: req.body.parentFolderId, workspaceId: req.params.workspaceId })) throw new ApiError(404, 'Parent folder not found', 'FOLDER_NOT_FOUND')
  res.status(201).json({ folder: await DocumentFolder.create({ ...req.body, workspaceId: req.params.workspaceId, createdBy: req.user.id }) })
}))
workspaceRoutes.patch('/folders/:folderId', validate({ params: z.object({ folderId: z.string().regex(/^[a-f\d]{24}$/i) }).strict(), body: documentFolderUpdateBody }), asyncHandler(async (req, res) => {
  const folder = await DocumentFolder.findById(req.params.folderId)
  if (!folder) throw new ApiError(404, 'Folder not found', 'FOLDER_NOT_FOUND')
  await workspaceService.requireMember(folder.workspaceId, req.user.id)
  folder.name = req.body.name
  await folder.save()
  res.json({ folder })
}))
workspaceRoutes.delete('/folders/:folderId', validate({ params: z.object({ folderId: z.string().regex(/^[a-f\d]{24}$/i) }).strict() }), asyncHandler(async (req, res) => {
  const folder = await DocumentFolder.findById(req.params.folderId)
  if (!folder) throw new ApiError(404, 'Folder not found', 'FOLDER_NOT_FOUND')
  await workspaceService.requireMember(folder.workspaceId, req.user.id)
  if (await DocumentFolder.exists({ parentFolderId: folder._id }) || await Document.exists({ folderId: folder._id })) throw new ApiError(409, 'Move documents and subfolders out first', 'FOLDER_NOT_EMPTY')
  await folder.deleteOne()
  res.json({ success: true })
}))

workspaceRoutes.get('/documents/:documentId/comments', validate({ params: documentParam }), asyncHandler(async (req, res) => {
  await documentService.get(req.user.id, req.params.documentId)
  res.json({ comments: await DocumentComment.find({ documentId: req.params.documentId }).sort({ createdAt: 1 }).populate('authorId', 'name') })
}))
workspaceRoutes.post('/documents/:documentId/comments', validate({ params: documentParam, body: documentCommentCreateBody }), asyncHandler(async (req, res) => {
  await documentService.get(req.user.id, req.params.documentId)
  if (req.body.parentCommentId && !await DocumentComment.exists({ _id: req.body.parentCommentId, documentId: req.params.documentId })) throw new ApiError(404, 'Parent comment not found', 'COMMENT_NOT_FOUND')
  const comment = await DocumentComment.create({ ...req.body, documentId: req.params.documentId, authorId: req.user.id })
  await comment.populate('authorId', 'name')
  res.status(201).json({ comment })
}))
workspaceRoutes.patch('/documents/:documentId/comments/:commentId', validate({ params: z.object({ documentId: z.string().regex(/^[a-f\d]{24}$/i), commentId: z.string().regex(/^[a-f\d]{24}$/i) }).strict(), body: documentCommentUpdateBody }), asyncHandler(async (req, res) => {
  await documentService.get(req.user.id, req.params.documentId)
  const comment = await DocumentComment.findOne({ _id: req.params.commentId, documentId: req.params.documentId })
  if (!comment) throw new ApiError(404, 'Comment not found', 'COMMENT_NOT_FOUND')
  if (req.body.content !== undefined && !comment.authorId.equals(req.user.id)) throw new ApiError(403, 'Only the author can edit this comment', 'COMMENT_EDIT_FORBIDDEN')
  Object.assign(comment, req.body)
  await comment.save()
  await comment.populate('authorId', 'name')
  res.json({ comment })
}))
workspaceRoutes.delete('/documents/:documentId/comments/:commentId', validate({ params: z.object({ documentId: z.string().regex(/^[a-f\d]{24}$/i), commentId: z.string().regex(/^[a-f\d]{24}$/i) }).strict() }), asyncHandler(async (req, res) => {
  await documentService.get(req.user.id, req.params.documentId)
  const comment = await DocumentComment.findOne({ _id: req.params.commentId, documentId: req.params.documentId })
  if (!comment) throw new ApiError(404, 'Comment not found', 'COMMENT_NOT_FOUND')
  if (!comment.authorId.equals(req.user.id)) throw new ApiError(403, 'Only the author can delete this comment', 'COMMENT_DELETE_FORBIDDEN')
  await comment.deleteOne()
  res.json({ success: true })
}))
