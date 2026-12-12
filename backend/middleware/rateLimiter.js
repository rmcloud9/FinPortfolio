import { rateLimit } from 'express-rate-limit'

// Counters live in the server's memory, so restarting the backend resets them.
// (For several server instances you would use a shared store such as Redis later.)
function tooManyRequests(message) {
  return (req, res) => res.status(429).json({ message })
}

// Safety net for every /api route
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: tooManyRequests('Too many requests. Please wait a few minutes and try again.'),
})

// Slows down password guessing: only FAILED logins are counted, per IP address
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: tooManyRequests('Too many failed login attempts. Please wait 15 minutes and try again.'),
})

// Limits mass account creation: every attempt counts
export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: tooManyRequests('Too many sign-up attempts. Please try again later.'),
})
