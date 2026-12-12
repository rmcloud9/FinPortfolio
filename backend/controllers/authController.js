import User from '../models/User.js'
import { generateToken, setAuthCookie, clearAuthCookie } from '../utils/generateToken.js'
import { validateRegisterInput, validateLoginInput } from '../utils/validators.js'

// Express 5 forwards errors from async functions to the error handler automatically,
// so these controllers do not need try/catch blocks for unexpected failures.

// POST /api/auth/register
export async function register(req, res) {
  const { errors, values } = validateRegisterInput(req.body)
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ message: 'Please correct the highlighted fields.', errors })
  }

  const emailTaken = await User.findOne({ email: values.email })
  if (emailTaken) {
    const message = 'An account with this email already exists.'
    return res.status(409).json({ message, errors: { email: message } })
  }

  // The password is hashed inside the User model (pre-save hook) before it reaches the database
  const user = await User.create(values)

  setAuthCookie(res, generateToken(user._id))
  res.status(201).json({ user }) // the model's toJSON removes the password hash
}

// POST /api/auth/login
export async function login(req, res) {
  const { errors, values } = validateLoginInput(req.body)
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ message: 'Please correct the highlighted fields.', errors })
  }

  // The hash is hidden by default, so we ask for it explicitly here
  const user = await User.findOne({ email: values.email }).select('+password')
  const passwordMatches = user ? await user.comparePassword(values.password) : false

  // Same message for "no such email" and "wrong password" so attackers cannot tell which one failed
  if (!passwordMatches) {
    return res.status(401).json({ message: 'Invalid email or password.' })
  }

  // "Remember me" ticked -> persistent cookie. Otherwise a session cookie that ends with the browser.
  setAuthCookie(res, generateToken(user._id), { persistent: values.rememberMe })
  res.json({ user })
}

// GET /api/auth/me   (the `protect` middleware has already loaded req.user)
export function me(req, res) {
  res.json({ user: req.user })
}

// POST /api/auth/logout
export function logout(req, res) {
  clearAuthCookie(res)
  res.json({ message: 'Logged out.' })
}
