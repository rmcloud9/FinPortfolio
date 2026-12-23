// Builds the Express application. Starting the server (and connecting to MongoDB)
// happens in server.js, which keeps this file easy to read and easy to test.
import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import mongoose from 'mongoose'
import { config } from './config/env.js'
import authRoutes from './routes/authRoutes.js'
import investmentRoutes from './routes/investmentRoutes.js'
import investorProfileRoutes from './routes/investorProfileRoutes.js'
import portfolioAnalysisRoutes from './routes/portfolioAnalysisRoutes.js'
import { apiLimiter } from './middleware/rateLimiter.js'
import { notFound, errorHandler } from './middleware/errorHandler.js'

const app = express()

// Behind a hosting proxy the real visitor IP is in a header; needed for rate limiting and secure cookies
if (config.trustProxy) app.set('trust proxy', 1)

app.use(helmet()) // adds security-related HTTP headers
app.use(cors({ origin: config.clientUrl, credentials: true })) // only our React app may call the API, with cookies
app.use(express.json({ limit: '10kb' })) // parses JSON bodies (and refuses huge ones)
app.use(cookieParser()) // makes cookies available as req.cookies

// Health check: reports whether the server is up and the database is connected
app.get('/api/health', (req, res) => {
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting']
  const database = states[mongoose.connection.readyState] ?? 'unknown'
  const healthy = database === 'connected'

  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    database,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  })
})

app.use('/api', apiLimiter)
app.use('/api/auth', authRoutes)
app.use('/api/investments', investmentRoutes)
app.use('/api/investor-profile', investorProfileRoutes)
app.use('/api/portfolio-analysis', portfolioAnalysisRoutes)

app.use(notFound)
app.use(errorHandler)

export default app
