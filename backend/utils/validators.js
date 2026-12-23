import { ASSET_TYPES, MAX_AMOUNT } from '../models/Investment.js'
import {
  INVESTMENT_GOALS,
  LIQUIDITY_NEEDS,
  EXPERIENCE_LEVELS,
  RETIREMENT_AGE_MIN,
  RETIREMENT_AGE_MAX,
  EARLIEST_BIRTH_DATE,
} from '../models/InvestorProfile.js'
import { calculateAge } from './age.js'
import { RISK_QUESTIONS, isValidAnswer } from './riskAssessment.js'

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

// ---------------------------------------------------------------------------
// Investments
// ---------------------------------------------------------------------------

const INVESTMENT_NAME_MAX_LENGTH = 100
const NOTES_MAX_LENGTH = 500
const DAY_MS = 24 * 60 * 60 * 1000
const EARLIEST_DATE = Date.UTC(1900, 0, 1)
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)

// true when the number has no more than `places` digits after the decimal point
function hasAtMostDecimals(value, places) {
  const factor = 10 ** places
  return Math.abs(Math.round(value * factor) - value * factor) < 1e-6
}

// "2026-12-05" -> Date at midnight UTC, or null when it is not a real calendar date (e.g. 2026-02-30)
function parseDateOnly(text) {
  const [year, month, day] = text.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  const isRealDate =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  return isRealDate ? date : null
}

// Validates the body of POST /investments (all required fields) and PATCH /investments/:id
// (partial: only the fields that were sent are checked).
//
// Returns { errors, values }. `values` only ever contains the fields we allow, so a client cannot
// sneak in `user`, `_id`, `createdAt` and so on. For the optional fields quantity and notes,
// the value null means "clear this field".
export function validateInvestmentInput(body = {}, { partial = false } = {}) {
  const errors = {}
  const values = {}
  const has = (key) => Object.prototype.hasOwnProperty.call(body, key)
  const shouldCheck = (key) => !partial || has(key)

  if (shouldCheck('assetName')) {
    const assetName = asString(body.assetName).trim()
    if (!assetName) errors.assetName = 'Enter the investment name.'
    else if (assetName.length > INVESTMENT_NAME_MAX_LENGTH) {
      errors.assetName = `Name must be ${INVESTMENT_NAME_MAX_LENGTH} characters or fewer.`
    } else values.assetName = assetName
  }

  if (shouldCheck('assetType')) {
    if (!ASSET_TYPES.includes(body.assetType)) {
      errors.assetType = `Choose one of: ${ASSET_TYPES.join(', ')}.`
    } else values.assetType = body.assetType
  }

  if (shouldCheck('investedAmount')) {
    const amount = body.investedAmount
    if (!isNumber(amount)) errors.investedAmount = 'Enter the invested amount as a number.'
    else if (amount <= 0) errors.investedAmount = 'Invested amount must be greater than 0.'
    else if (amount > MAX_AMOUNT) errors.investedAmount = 'Invested amount is too large.'
    else if (!hasAtMostDecimals(amount, 2)) errors.investedAmount = 'Use at most 2 decimal places.'
    else values.investedAmount = amount
  }

  if (shouldCheck('currentValue')) {
    const value = body.currentValue
    if (!isNumber(value)) errors.currentValue = 'Enter the current value as a number.'
    else if (value < 0) errors.currentValue = 'Current value cannot be negative.'
    else if (value > MAX_AMOUNT) errors.currentValue = 'Current value is too large.'
    else if (!hasAtMostDecimals(value, 2)) errors.currentValue = 'Use at most 2 decimal places.'
    else values.currentValue = value
  }

  if (shouldCheck('investmentDate')) {
    const raw = body.investmentDate
    const date = typeof raw === 'string' && DATE_PATTERN.test(raw) ? parseDateOnly(raw) : null
    if (!date) errors.investmentDate = 'Enter a valid date (YYYY-MM-DD).'
    else if (date.getTime() < EARLIEST_DATE) errors.investmentDate = 'The date is too far in the past.'
    // One day of tolerance, so people ahead of UTC (such as India) can still pick "today"
    else if (date.getTime() > Date.now() + DAY_MS) errors.investmentDate = 'The investment date cannot be in the future.'
    else values.investmentDate = date
  }

  // Optional: quantity
  if (has('quantity')) {
    const quantity = body.quantity
    if (quantity === null || quantity === '') values.quantity = null
    else if (!isNumber(quantity) || quantity <= 0) errors.quantity = 'Quantity must be a number greater than 0.'
    else if (quantity > MAX_AMOUNT) errors.quantity = 'Quantity is too large.'
    else if (!hasAtMostDecimals(quantity, 4)) errors.quantity = 'Use at most 4 decimal places.'
    else values.quantity = quantity
  }

  // Optional: notes
  if (has('notes')) {
    const notes = body.notes
    if (notes === null) values.notes = null
    else if (typeof notes !== 'string') errors.notes = 'Notes must be text.'
    else if (notes.trim() === '') values.notes = null
    else if (notes.trim().length > NOTES_MAX_LENGTH) errors.notes = `Notes must be ${NOTES_MAX_LENGTH} characters or fewer.`
    else values.notes = notes.trim()
  }

  return { errors, values }
}

// ---------------------------------------------------------------------------
// Investor profile
// ---------------------------------------------------------------------------

const HORIZON_MIN_YEARS = 1
const HORIZON_MAX_YEARS = 50

// Validates the body of PUT /investor-profile. The seven core fields are required; dateOfBirth,
// retirementAge and monthlyInvestmentCapacity are OPTIONAL:
//   - key missing from the body  -> the saved value (if any) is left untouched
//   - null (or '')               -> the saved value is cleared
//   - a value                    -> validated and saved
//
// `existing` is the saved profile (or null). It is only used for the retirement-age check, so that
// retirementAge can be checked against a date of birth that was saved earlier.
//
// Returns { errors, values, unset }. `values` contains ONLY the allowed fields, so anything else a client
// sends (user, riskScore, riskTolerance, _id, ...) is simply ignored. The score and the risk category
// are never read from the request: the controller calculates them from the answers.
// `unset` lists the optional fields to clear.
// Errors are keyed by field name; each risk question is its own key (lossReaction, ...).
export function validateInvestorProfileInput(body = {}, { existing = null, now = new Date() } = {}) {
  const errors = {}
  const values = {}
  const unset = []

  if (!INVESTMENT_GOALS.includes(body.investmentGoal)) errors.investmentGoal = 'Choose your main investment goal.'
  else values.investmentGoal = body.investmentGoal

  const answersInput =
    body.riskAssessmentAnswers && typeof body.riskAssessmentAnswers === 'object' && !Array.isArray(body.riskAssessmentAnswers)
      ? body.riskAssessmentAnswers
      : {}
  const answers = {}
  for (const questionId of Object.keys(RISK_QUESTIONS)) {
    if (isValidAnswer(questionId, answersInput[questionId])) answers[questionId] = answersInput[questionId]
    else errors[questionId] = 'Choose one of the answers.'
  }
  if (Object.keys(answers).length === Object.keys(RISK_QUESTIONS).length) values.riskAssessmentAnswers = answers

  const years = body.investmentHorizonYears
  if (typeof years !== 'number' || !Number.isInteger(years) || years < HORIZON_MIN_YEARS || years > HORIZON_MAX_YEARS) {
    errors.investmentHorizonYears = `Enter a whole number of years from ${HORIZON_MIN_YEARS} to ${HORIZON_MAX_YEARS}.`
  } else values.investmentHorizonYears = years

  if (!LIQUIDITY_NEEDS.includes(body.liquidityNeeds)) errors.liquidityNeeds = 'Choose how easily you may need your money.'
  else values.liquidityNeeds = body.liquidityNeeds

  if (!EXPERIENCE_LEVELS.includes(body.investmentExperience)) errors.investmentExperience = 'Choose your investment experience.'
  else values.investmentExperience = body.investmentExperience

  // ---- Optional: date of birth, retirement age, monthly investment capacity
  const has = (key) => Object.prototype.hasOwnProperty.call(body, key)
  const isClearing = (value) => value === null || value === ''

  // The date of birth that applies after this request (sent now, or saved earlier), or null
  let birthDate = existing?.dateOfBirth ?? null
  if (has('dateOfBirth')) {
    const raw = body.dateOfBirth
    birthDate = null
    if (isClearing(raw)) unset.push('dateOfBirth')
    else {
      const date = typeof raw === 'string' && DATE_PATTERN.test(raw) ? parseDateOnly(raw) : null
      const startOfToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
      if (!date) errors.dateOfBirth = 'Enter a valid date of birth (YYYY-MM-DD).'
      else if (date.getTime() < EARLIEST_BIRTH_DATE) errors.dateOfBirth = 'Enter a date of birth from the year 1900 onwards.'
      else if (date.getTime() >= startOfToday) errors.dateOfBirth = 'Date of birth must be a date in the past.'
      else {
        values.dateOfBirth = date
        birthDate = date
      }
    }
  }

  // The retirement age that applies after this request, or null
  let retirementAge = existing?.retirementAge ?? null
  if (has('retirementAge')) {
    const raw = body.retirementAge
    retirementAge = null
    if (isClearing(raw)) unset.push('retirementAge')
    else if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < RETIREMENT_AGE_MIN || raw > RETIREMENT_AGE_MAX) {
      errors.retirementAge = `Enter a whole number of years from ${RETIREMENT_AGE_MIN} to ${RETIREMENT_AGE_MAX}.`
    } else {
      values.retirementAge = raw
      retirementAge = raw
    }
  }

  // Retirement must be AFTER today's age. This only runs when both are known and both are valid;
  // with either one missing there is nothing to compare, so it is simply skipped.
  if (!errors.dateOfBirth && !errors.retirementAge && birthDate && retirementAge !== null) {
    const age = calculateAge(birthDate, now)
    if (retirementAge <= age) {
      errors.retirementAge = has('retirementAge')
        ? `Retirement age must be greater than your current age (${age}).`
        : `Your saved retirement age (${retirementAge}) must be greater than your current age (${age}). Please update it as well.`
    }
  }

  if (has('monthlyInvestmentCapacity')) {
    const amount = body.monthlyInvestmentCapacity
    if (isClearing(amount)) unset.push('monthlyInvestmentCapacity')
    else if (!isNumber(amount)) errors.monthlyInvestmentCapacity = 'Enter the monthly amount as a number.'
    else if (amount < 0) errors.monthlyInvestmentCapacity = 'Monthly investment capacity cannot be negative.'
    else if (amount > MAX_AMOUNT) errors.monthlyInvestmentCapacity = 'Monthly investment capacity is too large.'
    else if (!hasAtMostDecimals(amount, 2)) errors.monthlyInvestmentCapacity = 'Use at most 2 decimal places.'
    else values.monthlyInvestmentCapacity = amount
  }

  return { errors, values, unset }
}
