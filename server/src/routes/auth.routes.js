import { Router } from 'express'
import { authController } from '../controllers/auth.controller.js'
import { authLimiter } from '../middleware/rateLimiters.js'
import { validate } from '../middleware/validate.js'
import { requireAuth } from '../middleware/auth.js'
import { emptySchema, loginSchema, registerSchema } from '../validators/auth.validators.js'
import { asyncHandler } from '../utils/asyncHandler.js'

export const authRoutes = Router()
authRoutes.post('/register', authLimiter, validate({ body: registerSchema }), asyncHandler(authController.register))
authRoutes.post('/login', authLimiter, validate({ body: loginSchema }), asyncHandler(authController.login))
authRoutes.post('/refresh', authLimiter, validate({ body: emptySchema }), asyncHandler(authController.refresh))
authRoutes.post('/logout', validate({ body: emptySchema }), asyncHandler(authController.logout))
authRoutes.get('/me', requireAuth, asyncHandler(authController.me))
