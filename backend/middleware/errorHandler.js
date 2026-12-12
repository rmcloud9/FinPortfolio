import { config } from '../config/env.js'

// Runs when no route matched the request
export function notFound(req, res) {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` })
}

// Express recognises an error handler by its four parameters, so `next` must stay even if unused.
// Anything that throws inside a route (or rejects an async route) ends up here.
export function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  // Body was not valid JSON
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'The request body is not valid JSON.' })
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ message: 'The request body is too large.' })
  }

  // Mongoose schema validation failed
  if (err.name === 'ValidationError') {
    const errors = Object.fromEntries(Object.entries(err.errors).map(([field, e]) => [field, e.message]))
    return res.status(400).json({ message: 'Please correct the highlighted fields.', errors })
  }

  // MongoDB unique index violated (two people registering the same email at the same time)
  if (err.code === 11000) {
    const message = 'An account with this email already exists.'
    return res.status(409).json({ message, errors: { email: message } })
  }

  // Anything else is a bug or an outage: log the details on the server only
  console.error(err)

  const body = { message: 'Something went wrong on our side. Please try again.' }
  if (!config.isProduction) {
    body.debug = { error: err.message, stack: err.stack } // never sent in production
  }
  res.status(500).json(body)
}
