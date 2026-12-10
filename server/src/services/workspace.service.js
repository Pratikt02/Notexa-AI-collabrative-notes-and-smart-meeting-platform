import { randomBytes } from 'node:crypto'
import { Workspace } from '../models/Workspace.js'
import { ApiError } from '../utils/ApiError.js'

export const workspaceService = {
  async create(userId, name) {
    const inviteCode = randomBytes(18).toString('base64url')
    const workspace = await Workspace.create({ name, ownerId: userId, inviteCode, members: [{ userId, role: 'owner' }] })
    workspace.inviteCode = inviteCode
    return workspace
  },
  async listFor(userId) { return Workspace.find({ 'members.userId': userId }).select('+inviteCode').sort({ updatedAt: -1 }) },
  async requireMember(workspaceId, userId) {
    const workspace = await Workspace.findOne({ _id: workspaceId, 'members.userId': userId })
    if (!workspace) throw new ApiError(404, 'Workspace not found', 'WORKSPACE_NOT_FOUND')
    return workspace
  },
  async join(userId, inviteCode) {
    const workspace = await Workspace.findOne({ inviteCode }).select('+inviteCode')
    if (!workspace) throw new ApiError(404, 'Invite code is invalid', 'INVALID_INVITE')
    if (!workspace.members.some(member => member.userId.equals(userId))) {
      workspace.members.push({ userId, role: 'member' })
      await workspace.save()
    }
    return workspace
  },
  async members(workspaceId, userId) {
    const workspace = await this.requireMember(workspaceId, userId)
    await workspace.populate('members.userId', 'name email')
    return workspace.members
  },
}
