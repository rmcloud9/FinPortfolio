// Reads the .env file once and exposes all settings in one place.
// Every other file imports `config` from here instead of touching process.env.
import dotenv from 'dotenv'

dotenv.config({ quiet: true })

const nodeEnv = process.env.NODE_ENV || 'development'
const isProduction = nodeEnv === 'production'

export const config = {
  nodeEnv,
  isProduction,
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  // The exact address of the React app (used for CORS). No trailing slash.
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  // Set TRUST_PROXY=true when deployed behind a proxy/load balancer (Render, Railway, Nginx...)
  trustProxy: process.env.TRUST_PROXY === 'true',
  cookie: {
    name: 'finportfolio_token',
    sameSite: (process.env.COOKIE_SAME_SITE || 'lax').toLowerCase(),
    // Secure cookies need HTTPS, so by default they are only switched on in production.
    secure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : isProduction,
  },
}

// Checks that the important settings exist and look sensible.
// Returns a list of human-readable problems (an empty list means everything is fine).
export function validateEnv() {
  const problems = []

  if (!config.mongoUri) {
    problems.push('MONGO_URI is missing. Add your MongoDB Atlas connection string to backend/.env.')
  } else if (!/^mongodb(\+srv)?:\/\//.test(config.mongoUri)) {
    problems.push('MONGO_URI must start with "mongodb://" or "mongodb+srv://".')
  }

  if (!config.jwtSecret) {
    problems.push('JWT_SECRET is missing. Generate one (see backend/README.md) and add it to backend/.env.')
  } else if (config.jwtSecret.length < 32) {
    problems.push('JWT_SECRET is too short. Use at least 32 random characters.')
  }

  if (!/^\d+\s?(s|m|h|d|w|y)$/.test(config.jwtExpiresIn)) {
    problems.push('JWT_EXPIRES_IN must look like "30m", "12h" or "7d" (a number followed by s, m, h, d, w or y).')
  }

  if (!['lax', 'strict', 'none'].includes(config.cookie.sameSite)) {
    problems.push('COOKIE_SAME_SITE must be "lax", "strict" or "none".')
  } else if (config.cookie.sameSite === 'none' && !config.cookie.secure) {
    problems.push('COOKIE_SAME_SITE=none requires COOKIE_SECURE=true (and HTTPS). Browsers reject it otherwise.')
  }

  return problems
}
