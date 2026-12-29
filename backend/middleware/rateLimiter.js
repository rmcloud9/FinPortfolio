import { rateLimit, ipKeyGenerator } from 'express-rate-limit'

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

// The counter a request belongs to: the logged-in user's id. The route runs `protect` first, so req.user is
// always set. If this limiter were ever mounted without `protect`, it falls back to the caller's own IP
// address instead of one shared key.
export const analysisRateLimitKey = (req) => (req.user ? `analysis:user:${req.user._id}` : `analysis:ip:${ipKeyGenerator(req.ip)}`)

// AI analysis costs money on every call, so it gets its own, stricter limit. It runs AFTER login, so the
// count is per user (not per IP address, which would be shared by everyone behind the same office network).
export const analysisLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  keyGenerator: analysisRateLimitKey,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: tooManyRequests('You have requested several analyses recently. Please wait a few minutes and try again.'),
})

// ---- "Based on Your Requirements" (a free-text question, two AI requests) ----
// Same idea as analysisLimiter: counted per logged-in user, in server memory, with its own counters, so this mode
// and the profile-based analysis never use up each other's allowance.
const userRateLimitKey = (prefix) => (req) => (req.user ? `${prefix}:user:${req.user._id}` : `${prefix}:ip:${ipKeyGenerator(req.ip)}`)

// Counts EVERY question that reaches the relevance check, including the ones that are rejected as unrelated.
// The check is a small request, so this limit is higher than the generation limit below.
export const requirementsCheckLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  keyGenerator: userRateLimitKey('requirements-check'),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: tooManyRequests('You have submitted several questions recently. Please wait a few minutes and try again.'),
})

// Counts only the questions that were accepted and go on to a full answer (the expensive request)
export const requirementsGenerationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  keyGenerator: userRateLimitKey('requirements-generate'),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: tooManyRequests('You have requested several analyses recently. Please wait a few minutes and try again.'),
})
