import { tokenService } from '../services/token.service.js'
import { User } from '../models/User.js'
import { ApiError } from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'

export const requireAuth = asyncHandler(async (req, _res, next) => {
  const token = req.cookies?.notexa_access
  if (!token) throw new ApiError(401, 'Authentication required', 'UNAUTHENTICATED')
  const claims = tokenService.verifyAccess(token)
  const user = await User.findById(claims.sub)
  if (!user || !user.isActive) throw new ApiError(401, 'Authentication required', 'UNAUTHENTICATED')
  req.user = user
  next()
})
