import { z } from 'zod'

const email = z.string().trim().email().max(254).transform(value => value.toLowerCase())
const password = z.string().min(8).max(128).regex(/[a-z]/, 'Must include a lowercase letter').regex(/[A-Z]/, 'Must include an uppercase letter').regex(/[0-9]/, 'Must include a number')
export const registerSchema = z.object({ name: z.string().trim().min(1).max(80), email, password }).strict()
export const loginSchema = z.object({ email, password: z.string().min(1).max(128) }).strict()
export const emptySchema = z.object({}).strict()
