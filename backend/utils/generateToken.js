import jwt from 'jsonwebtoken'
import { config } from '../config/env.js'

// Creates a signed token that says "this request belongs to user <id>".
// Only our server knows JWT_SECRET, so nobody else can create or change a valid token.
export function generateToken(userId) {
  return jwt.sign({ sub: userId.toString() }, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: config.jwtExpiresIn,
  })
}

// Settings shared by setting and clearing the cookie (the browser only deletes a cookie
// when the clearing request uses the same path/sameSite/secure values).
function baseCookieOptions() {
  return {
    httpOnly: true, // JavaScript in the page can never read the cookie (protects against XSS theft)
    secure: config.cookie.secure, // only sent over HTTPS when true
    sameSite: config.cookie.sameSite, // limits when the browser attaches it to cross-site requests
    path: '/',
  }
}

// persistent = true  -> cookie survives closing the browser, until the token expires ("Remember me")
// persistent = false -> session cookie: the browser forgets it when it is closed
export function setAuthCookie(res, token, { persistent = true } = {}) {
  const options = baseCookieOptions()

  if (persistent) {
    // Make the cookie live exactly as long as the token inside it
    const { exp } = jwt.decode(token)
    options.maxAge = exp * 1000 - Date.now()
  }

  res.cookie(config.cookie.name, token, options)
}

export function clearAuthCookie(res) {
  res.clearCookie(config.cookie.name, baseCookieOptions())
}
