// Shared form-validation helpers. Each function returns an error message,
// or an empty string when the value is valid.

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
export const MIN_PASSWORD_LENGTH = 8
export const MAX_PASSWORD_LENGTH = 72 // the backend (bcrypt) cannot use more than 72 characters

export function validateEmail(email) {
  if (!email.trim()) return 'Enter your email address.'
  if (!EMAIL_PATTERN.test(email.trim())) {
    return 'Enter a valid email address, for example name@company.com.'
  }
  return ''
}

// Rules for choosing a new password (registration only).
export function validateNewPassword(password) {
  if (!password) return 'Create a password.'
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return 'Include at least one letter and one number.'
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Use at most ${MAX_PASSWORD_LENGTH} characters.`
  }
  return ''
}

// Turns { field: 'message' | '' } into { field: 'message' } with empty ones removed.
export function collectErrors(results) {
  return Object.fromEntries(Object.entries(results).filter(([, message]) => message))
}
