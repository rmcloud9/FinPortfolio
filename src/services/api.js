// One place that knows how to talk to the backend. Every request:
//   - goes to VITE_API_URL
//   - sends JSON
//   - includes credentials, so the browser attaches the HTTP-only login cookie
//   - throws an ApiError with a friendly message when something goes wrong

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '')

// The auth provider registers a function here. It is called when a protected request is refused
// with 401, meaning the login cookie has expired or is no longer valid.
let onUnauthorized = null
export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler
}

export class ApiError extends Error {
  constructor(message, { status = 0, fieldErrors = {}, code = '', retryable = null } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status // HTTP status code (0 means the server could not be reached)
    this.fieldErrors = fieldErrors // e.g. { email: 'An account with this email already exists.' }
    this.code = code // machine-readable reason when the backend gives one, e.g. 'PROFILE_REQUIRED' ('' otherwise)
    this.retryable = retryable // true / false when the backend says whether trying again may help, else null
  }
}

// `signal` (optional) is an AbortSignal: aborting it cancels the request. The AbortError is passed on as it is.
export async function apiRequest(path, { method = 'GET', body, signal } = {}) {
  let response

  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      credentials: 'include', // required for the cookie to be sent and saved
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal,
    })
  } catch (error) {
    // The caller cancelled on purpose: this is not a connection problem
    if (error?.name === 'AbortError') throw error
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
    // A 401 from /auth/... is normal ("not logged in", "wrong password"). A 401 from any other
    // endpoint means the session ended while the user was using the app.
    if (response.status === 401 && !path.startsWith('/auth/') && onUnauthorized) onUnauthorized()

    throw new ApiError(data?.message || 'Something went wrong. Please try again.', {
      status: response.status,
      fieldErrors: data?.errors || {},
      code: typeof data?.code === 'string' ? data.code : '',
      retryable: typeof data?.retryable === 'boolean' ? data.retryable : null,
    })
  }

  return data
}
