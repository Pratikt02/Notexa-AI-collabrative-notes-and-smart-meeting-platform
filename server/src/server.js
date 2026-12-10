import { createServer } from 'node:http'
import { Server as SocketServer } from 'socket.io'
import mongoose from 'mongoose'
import { app } from './app.js'
import { connectDb } from './config/db.js'
import { env } from './config/env.js'
import { logger } from './config/logger.js'
import { registerVoiceSocket } from './sockets/voiceSocket.js'
import { registerDocumentSocket } from './sockets/documentSocket.js'
import { documentCollaborationService } from './services/documentCollaboration.service.js'

let server
let shuttingDown = false

async function shutdown(signal, exitCode = 0) {
  if (shuttingDown) return
  shuttingDown = true
  logger.info({ signal }, 'Shutting down')
  if (server) await new Promise(resolve => server.close(resolve))
  documentCollaborationService.destroyAll()
  await mongoose.disconnect()
  process.exit(exitCode)
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
process.on('unhandledRejection', error => { logger.error({ err: error }, 'Unhandled rejection'); void shutdown('unhandledRejection', 1) })
process.on('uncaughtException', error => { logger.fatal({ err: error }, 'Uncaught exception'); void shutdown('uncaughtException', 1) })

try {
  await connectDb()
  server = createServer(app)
  const io = new SocketServer(server, { path: '/api/v1/socket.io', cors: { origin: env.CLIENT_ORIGIN, credentials: true }, maxHttpBufferSize: 1024 * 1024, transports: ['websocket', 'polling'] })
  registerVoiceSocket(io)
  registerDocumentSocket(io)
  server.listen(env.PORT, () => logger.info({ port: env.PORT }, 'Notexa API listening'))
} catch (error) {
  logger.fatal({ err: error }, 'Could not start Notexa API')
  process.exit(1)
}
