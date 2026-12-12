import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import User from '../models/User.js'
import { config } from '../config/env.js'
import { clearAuthCookie } from '../utils/generateToken.js'

// Put this in front of any route that needs a logged-in user.
// If the cookie holds a valid token, the matching user is attached as req.user.
export async function protect(req, res, next) {
  const token = req.cookies?.[config.cookie.name]

  if (!token) {
    return res.status(401).json({ message: 'Not authenticated. Please log in.' })
  }

  let payload
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] })
  } catch {
    // Expired, tampered with, or signed with a different secret
    clearAuthCookie(res)
    return res.status(401).json({ message: 'Your session has expired or is invalid. Please log in again.' })
  }

  const user = mongoose.isValidObjectId(payload.sub) ? await User.findById(payload.sub) : null

  if (!user) {
    // The token is valid but the account no longer exists
    clearAuthCookie(res)
    return res.status(401).json({ message: 'Account not found. Please log in again.' })
  }

  req.user = user
  next()
}
