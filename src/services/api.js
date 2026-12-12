// One place that knows how to talk to the backend. Every request:
//   - goes to VITE_API_URL
//   - sends JSON
//   - includes credentials, so the browser attaches the HTTP-only login cookie
//   - throws an ApiError with a friendly message when something goes wrong

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '')

export class ApiError extends Error {
  constructor(message, { status = 0, fieldErrors = {} } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status // HTTP status code (0 means the server could not be reached)
    this.fieldErrors = fieldErrors // e.g. { email: 'An account with this email already exists.' }
  }
}

export async function apiRequest(path, { method = 'GET', body } = {}) {
  let response

  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      credentials: 'include', // required for the cookie to be sent and saved
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    // fetch only throws when the request never reached the server
    throw new ApiError('Cannot reach the server. Check your connection and make sure the backend is running.')
  }

  let data = null
  try {
    data = await response.json()
  } catch {
    // the response had no JSON body
  }

  if (!response.ok) {
    throw new ApiError(data?.message || 'Something went wrong. Please try again.', {
      status: response.status,
      fieldErrors: data?.errors || {},
    })
  }

  return data
}
