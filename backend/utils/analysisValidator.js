// Checks the text Gemini sent back before anything is shown to a user.
// The AI is not trusted: its answer must be valid JSON, have exactly the expected structure, use only the
// allowed words, and agree with the investor's recorded monthly capacity. Anything else is rejected with an
// AnalysisError (the route turns it into a normal error response). Extra keys the AI invents are dropped.
// No packages are needed: this is plain JavaScript.
import { MAX_AMOUNT } from '../models/Investment.js'

export const ALIGNMENT_STATUSES = ['aligned', 'partially_aligned', 'misaligned', 'insufficient_data']
export const OBSERVATION_CATEGORIES = ['risk', 'diversification', 'concentration', 'goal_alignment']
export const ASSET_CLASS_VALUES = ['stocks', 'mutual_funds', 'bonds', 'fixed_deposits', 'real_estate']
export const RECOMMENDATION_ACTIONS = ['increase', 'decrease', 'maintain', 'review', 'consider']

// What the numbers in the answer MEAN. Sent back with every analysis (written by us, not by the AI), so
// whoever displays it cannot confuse a target share with a monthly share, or a one-time amount with a monthly one.
export const FIELD_DEFINITIONS = Object.freeze({
  currency: 'All amounts are in Indian rupees (INR).',
  'recommendations[].suggestedPercentage':
    'TARGET allocation: the share (0-100) of the WHOLE portfolio, by current value, that this asset class would make up after the suggested change. It is not a monthly share and not a change in percentage points. null when no target is suggested.',
  'recommendations[].suggestedAmount':
    'ONE-TIME amount to add to this asset class (increase or consider) or to take out of it (decrease), from the existing portfolio. It is not a monthly amount and not a target balance. null when no amount is suggested.',
  'monthlyContributionPlan.allocations[].amount':
    'Amount to invest EVERY MONTH in this asset class, out of the recorded monthly investment capacity. null when no capacity is recorded.',
  'monthlyContributionPlan.allocations[].percentage':
    'Share (0-100) of the MONTHLY contribution that goes to this asset class. It is not a target share of the whole portfolio.',
})

const MAX_TEXT = 3000 // longest single text field we accept
const MAX_ITEMS = 15

// Thrown when the AI's answer cannot be used. `message` is safe to show; `detail` (which field was wrong,
// never the AI's text) is for the server log only.
export class AnalysisError extends Error {
  constructor(detail) {
    super('The AI returned an answer that could not be used. Please try again.')
    this.name = 'AnalysisError'
    this.code = 'ANALYSIS_INVALID'
    this.httpStatus = 502
    this.retryable = true
    this.detail = detail
  }
  toJSON() {
    return { name: this.name, code: this.code, message: this.message, retryable: this.retryable }
  }
}

const fail = (detail) => {
  throw new AnalysisError(detail)
}
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

function text(value, path, { max = MAX_TEXT, allowEmpty = false } = {}) {
  if (typeof value !== 'string') fail(`${path} must be text`)
  const trimmed = value.trim()
  if (!allowEmpty && trimmed === '') fail(`${path} must not be empty`)
  if (trimmed.length > max) fail(`${path} is too long`)
  return trimmed
}
const oneOf = (value, allowed, path) => (allowed.includes(value) ? value : fail(`${path} is not an allowed value`))

// null (or missing) stays null; otherwise a finite number inside the range
function nullableNumber(value, path, { max }) {
  if (value === null || value === undefined) return null
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(`${path} must be a number or null`)
  if (value < 0 || value > max) fail(`${path} is out of range`)
  return Math.round(value * 100) / 100
}
const nullableText = (value, path, max = 200) => (value === null || value === undefined || value === '' ? null : text(value, path, { max }))

function list(value, path, max = MAX_ITEMS) {
  if (!Array.isArray(value)) fail(`${path} must be a list`)
  if (value.length > max) fail(`${path} has too many items`)
  return value
}

// Gemini sometimes wraps JSON in a ```json fence even when asked not to
function parseJson(rawText) {
  let candidate = String(rawText ?? '').trim()
  const fenced = candidate.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  if (fenced) candidate = fenced[1]
  try {
    return JSON.parse(candidate)
  } catch {
    return fail('the answer is not valid JSON')
  }
}

// rawText: the text Gemini returned.  monthlyCapacity: the investor's recorded capacity, or null if unknown.
// holdingsByClass (optional): { stocks: 120000, bonds: 0, ... } the most the investor holds in each class, so a
// suggestion to DECREASE a class cannot be larger than what is held.
// Returns the cleaned analysis object, or throws AnalysisError.
export function validateAnalysisResponse(rawText, { monthlyCapacity = null, holdingsByClass = null } = {}) {
  const data = parseJson(rawText)
  if (!isObject(data)) fail('the answer is not a JSON object')

  const summary = text(data.summary, 'summary')

  if (!isObject(data.profileAlignment)) fail('profileAlignment must be an object')
  const profileAlignment = {
    status: oneOf(data.profileAlignment.status, ALIGNMENT_STATUSES, 'profileAlignment.status'),
    explanation: text(data.profileAlignment.explanation, 'profileAlignment.explanation'),
  }

  const observations = list(data.observations, 'observations').map((item, index) => {
    const path = `observations[${index}]`
    if (!isObject(item)) fail(`${path} must be an object`)
    return {
      category: oneOf(item.category, OBSERVATION_CATEGORIES, `${path}.category`),
      title: text(item.title, `${path}.title`, { max: 200 }),
      explanation: text(item.explanation, `${path}.explanation`),
    }
  })

  const recommendations = list(data.recommendations, 'recommendations').map((item, index) => {
    const path = `recommendations[${index}]`
    if (!isObject(item)) fail(`${path} must be an object`)
    return {
      title: text(item.title, `${path}.title`, { max: 200 }),
      assetClass: oneOf(item.assetClass, [...ASSET_CLASS_VALUES, 'overall'], `${path}.assetClass`),
      action: oneOf(item.action, RECOMMENDATION_ACTIONS, `${path}.action`),
      suggestedAmount: nullableNumber(item.suggestedAmount, `${path}.suggestedAmount`, { max: MAX_AMOUNT }),
      suggestedPercentage: nullableNumber(item.suggestedPercentage, `${path}.suggestedPercentage`, { max: 100 }),
      reasoning: text(item.reasoning, `${path}.reasoning`),
      risks: text(item.risks, `${path}.risks`),
      timeHorizon: nullableText(item.timeHorizon, `${path}.timeHorizon`),
    }
  })

  if (!isObject(data.monthlyContributionPlan)) fail('monthlyContributionPlan must be an object')
  const allocations = list(data.monthlyContributionPlan.allocations, 'monthlyContributionPlan.allocations', 10).map((item, index) => {
    const path = `monthlyContributionPlan.allocations[${index}]`
    if (!isObject(item)) fail(`${path} must be an object`)
    return {
      assetClass: oneOf(item.assetClass, ASSET_CLASS_VALUES, `${path}.assetClass`),
      amount: nullableNumber(item.amount, `${path}.amount`, { max: MAX_AMOUNT }),
      percentage: nullableNumber(item.percentage, `${path}.percentage`, { max: 100 }),
      reasoning: text(item.reasoning, `${path}.reasoning`),
    }
  })
  const monthlyContributionPlan = {
    allocations,
    explanation: text(data.monthlyContributionPlan.explanation, 'monthlyContributionPlan.explanation'),
  }

  const missingInformation = list(data.missingInformation, 'missingInformation', 20).map((item, index) =>
    text(item, `missingInformation[${index}]`, { max: 300 })
  )

  // ---- Recommendations: target percentage and one-time amount must make sense (see FIELD_DEFINITIONS) ----
  const targetShareOf = new Set()
  let targetShareTotal = 0
  recommendations.forEach((item, index) => {
    const path = `recommendations[${index}]`
    if (item.assetClass === 'overall' && (item.suggestedAmount !== null || item.suggestedPercentage !== null)) {
      fail(`${path}: an "overall" recommendation cannot have an amount or a target percentage`)
    }
    if ((item.action === 'maintain' || item.action === 'review') && item.suggestedAmount !== null) {
      fail(`${path}: nothing is added or removed, so suggestedAmount must be null`)
    }
    if (item.suggestedPercentage !== null) {
      if (targetShareOf.has(item.assetClass)) fail(`${path}: two target percentages for the same asset class`)
      targetShareOf.add(item.assetClass)
      targetShareTotal += item.suggestedPercentage
    }
    if (item.action === 'decrease' && item.suggestedAmount !== null && holdingsByClass) {
      const held = holdingsByClass[item.assetClass] ?? 0
      if (item.suggestedAmount > held * 1.01 + 1) fail(`${path}: asks to reduce more than is held in this asset class`)
    }
  })
  // Target shares are shares of the same whole portfolio, so they cannot add up to more than 100
  if (targetShareTotal > 100.5) fail('the target percentages add up to more than 100')

  // ---- The plan must agree with what the investor actually recorded ----
  const amounts = allocations.map((item) => item.amount).filter((amount) => amount !== null)
  if (monthlyCapacity === null || monthlyCapacity === undefined) {
    // No capacity on record: the AI may not invent monthly amounts
    if (amounts.length > 0) fail('monthly amounts were given although no monthly investment capacity is recorded')
  } else if (amounts.reduce((sum, amount) => sum + amount, 0) > monthlyCapacity * 1.01 + 1) {
    fail('the monthly amounts add up to more than the recorded monthly investment capacity')
  }
  const percentages = allocations.map((item) => item.percentage).filter((percentage) => percentage !== null)
  if (percentages.reduce((sum, percentage) => sum + percentage, 0) > 100.5) fail('the monthly percentages add up to more than 100')

  return { summary, profileAlignment, observations, recommendations, monthlyContributionPlan, missingInformation }
}
