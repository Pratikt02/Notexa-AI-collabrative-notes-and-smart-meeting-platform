import mongoose from 'mongoose'

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['user', 'admin'], default: 'user' },
  isActive: { type: Boolean, default: true },
  failedLoginAttempts: { type: Number, default: 0 },
  lockUntil: { type: Date, default: null },
  lastLoginAt: { type: Date, default: null },
}, {
  timestamps: true,
  toJSON: { transform(_doc, ret) { delete ret.passwordHash; delete ret.__v; delete ret.failedLoginAttempts; delete ret.lockUntil; return ret } },
})

export const User = mongoose.models.User || mongoose.model('User', userSchema)
