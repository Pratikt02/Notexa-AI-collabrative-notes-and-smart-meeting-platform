import mongoose from 'mongoose'
import { env } from './env.js'

export async function connectDb(uri = env.MONGO_URI) {
  try {
    await mongoose.connect(uri, {
      autoIndex: env.NODE_ENV !== 'production'
    })

    console.log('✅ MongoDB connected successfully')

    return mongoose.connection
  } catch (error) {
    console.error('❌ MongoDB connection failed:', error.message)
    throw error
  }
}