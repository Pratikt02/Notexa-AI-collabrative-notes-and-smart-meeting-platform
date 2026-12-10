import { z } from 'zod'

const id = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid identifier')
export const workspaceCreateBody = z.object({ name: z.string().trim().min(1).max(80) }).strict()
export const inviteJoinBody = z.object({ inviteCode: z.string().min(16).max(64) }).strict()
export const workspaceParam = z.object({ workspaceId: id }).strict()
export const documentParam = z.object({ documentId: id }).strict()
export const documentCreateBody = z.object({ title: z.string().trim().min(1).max(160) }).strict()
export const documentUpdateBody = z.object({ title: z.string().trim().min(1).max(160).optional(), content: z.string().max(500000).optional() }).strict().refine(body => Object.keys(body).length > 0)
const taskFields = {
  title: z.string().trim().min(1).max(180),
  description: z.string().max(5000).optional(),
  status: z.enum(['todo', 'in_progress', 'done']).optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  dueDate: z.string().datetime().nullable().optional(),
  assigneeId: id.nullable().optional(),
}
export const taskCreateBody = z.object({ ...taskFields, title: taskFields.title }).strict()
export const taskUpdateBody = z.object({ ...taskFields, title: taskFields.title.optional() }).strict().refine(body => Object.keys(body).length > 0)
export const taskParam = z.object({ taskId: id }).strict()
export const voiceChannelCreateBody = z.object({ name: z.string().trim().min(1).max(80), workspaceId: id }).strict()
export const documentListQuery = z.object({ search: z.string().max(100).optional(), favorite: z.enum(['true', 'false']).optional(), trash: z.enum(['true', 'false']).optional(), mine: z.enum(['true', 'false']).optional(), shared: z.enum(['true', 'false']).optional(), folderId: id.optional(), page: z.coerce.number().int().min(1).max(10000).optional(), limit: z.coerce.number().int().min(1).max(100).optional() }).strict()
export const documentFolderCreateBody = z.object({ name: z.string().trim().min(1).max(100), parentFolderId: id.nullable().optional() }).strict()
export const documentFolderUpdateBody = z.object({ name: z.string().trim().min(1).max(100) }).strict()
export const documentMoveBody = z.object({ folderId: id.nullable() }).strict()
export const documentCommentCreateBody = z.object({ content: z.string().trim().min(1).max(5000), anchor: z.string().max(500).optional(), parentCommentId: id.nullable().optional() }).strict()
export const documentCommentUpdateBody = z.object({ content: z.string().trim().min(1).max(5000).optional(), resolved: z.boolean().optional() }).strict().refine(body => Object.keys(body).length > 0)
