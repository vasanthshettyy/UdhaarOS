import 'dotenv/config'
import cors from 'cors'
import express from 'express'
import mongoose from 'mongoose'
import { ZodError } from 'zod'
import authRoutes from './routes/auth.js'
import healthRoutes from './routes/health.js'
import paymentsRoutes from './routes/payments.js'
import syncRoutes from './routes/sync.js'

const app = express()
const port = Number(process.env.PORT) || 5000
const allowedOrigins = (process.env.CLIENT_ORIGIN || '*')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

app.use(
  cors({
    origin: allowedOrigins.includes('*') ? '*' : allowedOrigins,
    credentials: true,
  }),
)
app.use(
  express.json({
    limit: '2mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf
    },
  }),
)

app.use('/api/health', healthRoutes)
app.use('/api/auth', authRoutes)
app.use('/api/payments', paymentsRoutes)
app.use('/api/sync', syncRoutes)

app.use((err, _req, res, _next) => {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: err.issues[0]?.message || 'Validation failed.',
      code: 'VALIDATION_ERROR',
    })
  }

  if (err?.name === 'CastError') {
    return res.status(400).json({
      error: 'Invalid identifier format.',
      code: 'VALIDATION_ERROR',
    })
  }

  console.error(err)
  return res.status(500).json({
    error: 'Internal server error.',
    code: 'INTERNAL_ERROR',
  })
})

async function startServer() {
  const mongoUri = process.env.MONGODB_URI
  const jwtSecret = process.env.JWT_SECRET
  if (!mongoUri) {
    console.error('MONGODB_URI is missing in environment')
    process.exit(1)
  }
  if (!jwtSecret) {
    console.error('JWT_SECRET is missing in environment')
    process.exit(1)
  }

  await mongoose.connect(mongoUri)
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`)
  })
}

startServer().catch((err) => {
  console.error('Server startup failed:', err)
  process.exit(1)
})
