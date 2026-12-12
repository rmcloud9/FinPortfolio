// Server-side validation. The frontend validates too, but the browser can never be trusted:
// anyone can call the API directly (Postman, curl), so the server re-checks everything.
//
// Each function returns { errors, values }:
//   errors - an object like { email: 'Enter a valid email address.' } (empty when all is fine)
//   values - the cleaned-up input (trimmed name, lowercase email...)

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const PASSWORD_MIN_LENGTH = 8
const PASSWORD_MAX_BYTES = 72 // bcrypt silently ignores anything after 72 bytes
const NAME_MAX_LENGTH = 80
const EMAIL_MAX_LENGTH = 254

// Only accept real strings. This also blocks NoSQL-injection attempts such as
// { "email": { "$gt": "" } }, which would otherwise match every user.
const asString = (value) => (typeof value === 'string' ? value : '')

function checkEmail(rawEmail) {
  const email = asString(rawEmail).trim().toLowerCase()
  if (!email) return { email, error: 'Enter your email address.' }
  if (email.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(email)) {
    return { email, error: 'Enter a valid email address, for example name@company.com.' }
  }
  return { email, error: '' }
}

export function validateRegisterInput(body = {}) {
  const errors = {}
  const name = asString(body.name).trim()
  const password = asString(body.password)
  const { email, error: emailError } = checkEmail(body.email)

  if (!name) errors.name = 'Enter your full name.'
  else if (name.length > NAME_MAX_LENGTH) errors.name = `Name must be ${NAME_MAX_LENGTH} characters or fewer.`

  if (emailError) errors.email = emailError

  if (!password) errors.password = 'Create a password.'
  else if (password.length < PASSWORD_MIN_LENGTH) errors.password = `Use at least ${PASSWORD_MIN_LENGTH} characters.`
  else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) errors.password = 'Include at least one letter and one number.'
  else if (Buffer.byteLength(password) > PASSWORD_MAX_BYTES) errors.password = 'Password is too long (maximum 72 characters).'

  return { errors, values: { name, email, password } }
}

export function validateLoginInput(body = {}) {
  const errors = {}
  const password = asString(body.password)
  const { email, error: emailError } = checkEmail(body.email)

  if (emailError) errors.email = emailError
  if (!password) errors.password = 'Enter your password.'

  return {
    errors,
    values: { email, password, rememberMe: body.rememberMe === true },
  }
}
