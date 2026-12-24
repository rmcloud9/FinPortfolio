// Everything the Portfolio Analysis page needs to turn the backend's response into words and numbers.
// Plain functions, no React: easy to test. The page never calculates portfolio figures or
// recommendations itself. It only labels, formats and decides what to hide.
import { formatCurrency } from './formatters.js'
import { yearsLabel } from './investorProfileOptions.js'

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)
export const asArray = (value) => (Array.isArray(value) ? value : [])

// "some_new_value" -> "Some new value" (for a value this version of the app does not know)
export function humanize(value) {
  const text = String(value ?? '').replaceAll('_', ' ').trim()
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : 'Unknown'
}

// ---------- asset classes, statuses, actions, categories ----------
const ASSET_CLASS_LABELS = {
  stocks: 'Stocks',
  mutual_funds: 'Mutual Funds',
  bonds: 'Bonds',
  fixed_deposits: 'Fixed Deposits',
  real_estate: 'Real Estate',
  overall: 'Overall portfolio',
}
export const assetClassLabel = (key) => ASSET_CLASS_LABELS[key] ?? humanize(key)

// The backend's values: aligned | partially_aligned | misaligned | insufficient_data
const ALIGNMENT = {
  aligned: { label: 'Aligned', tone: 'positive' },
  partially_aligned: { label: 'Partially aligned', tone: 'caution' },
  misaligned: { label: 'Misaligned', tone: 'negative' },
  insufficient_data: { label: 'Not enough data', tone: 'neutral' },
}
export const alignmentInfo = (status) => ALIGNMENT[status] ?? { label: humanize(status), tone: 'neutral' }

// The backend's values: increase | decrease | maintain | review | consider
const ACTIONS = {
  increase: { label: 'Increase', tone: 'positive', amountLabel: 'Suggested one-time addition' },
  decrease: { label: 'Decrease', tone: 'negative', amountLabel: 'Suggested one-time reduction' },
  maintain: { label: 'Maintain', tone: 'neutral', amountLabel: 'Suggested one-time amount' },
  review: { label: 'Review', tone: 'info', amountLabel: 'Suggested one-time amount' },
  consider: { label: 'Consider', tone: 'caution', amountLabel: 'Suggested one-time addition' },
}
export const actionInfo = (action) =>
  ACTIONS[action] ?? { label: humanize(action), tone: 'neutral', amountLabel: 'Suggested one-time amount' }

// The backend's values: risk | diversification | concentration | goal_alignment
const CATEGORIES = {
  risk: { label: 'Risk', tone: 'negative' },
  diversification: { label: 'Diversification', tone: 'info' },
  concentration: { label: 'Concentration', tone: 'caution' },
  goal_alignment: { label: 'Goal alignment', tone: 'positive' },
}
export const categoryInfo = (category) => CATEGORIES[category] ?? { label: humanize(category), tone: 'neutral' }

// ---------- optional numbers: null means "not suggested", never 0 ----------
// A missing amount or percentage returns null, and the page then shows NOTHING for it.
export const formatOptionalAmount = (value) => (isNumber(value) ? formatCurrency(value) : null)
// 10 -> "10%"   33.3333 -> "33.33%"   0 -> "0%" (a real zero)   null -> null
export const formatOptionalPercent = (value) => (isNumber(value) ? `${Number(value.toFixed(2))}%` : null)

// The numbers to show on one recommendation card. Only figures the backend actually gave are included.
export function recommendationFigures(recommendation) {
  const figures = []
  const amount = formatOptionalAmount(recommendation?.suggestedAmount)
  if (amount !== null) {
    figures.push({ key: 'amount', label: actionInfo(recommendation.action).amountLabel, value: amount, hint: 'one-time' })
  }
  const percent = formatOptionalPercent(recommendation?.suggestedPercentage)
  if (percent !== null) {
    figures.push({ key: 'percentage', label: 'Target share of whole portfolio', value: percent, hint: 'of portfolio' })
  }
  return figures
}

// The numbers to show on one monthly-plan row
export function monthlyFigures(allocation) {
  const figures = []
  const amount = formatOptionalAmount(allocation?.amount)
  if (amount !== null) figures.push({ key: 'amount', label: 'Amount', value: amount, hint: 'per month' })
  const percent = formatOptionalPercent(allocation?.percentage)
  if (percent !== null) figures.push({ key: 'percentage', label: 'Share', value: percent, hint: 'of monthly contribution' })
  return figures
}

// ---------- errors ----------
// Turns a failed request into the words and buttons the user sees. `error` is an ApiError (see services/api.js).
// kind: what happened. canRetry: show "Try again". goToProfile: show the link to the Investor Profile page.
export function describeAnalysisError(error) {
  const status = error?.status ?? 0
  const code = error?.code ?? ''

  if (status === 401) {
    return { kind: 'unauthorized', title: 'Please log in again', message: 'Your session has ended. Log in to see your analysis.', canRetry: false, goToProfile: false }
  }
  if (status === 409 && code === 'PROFILE_REQUIRED') {
    return {
      kind: 'profile_required',
      title: 'Complete your Investor Profile first',
      message: 'The analysis compares your investments with your goals, risk tolerance and time horizon. Fill in your Investor Profile, then come back.',
      canRetry: false,
      goToProfile: true,
    }
  }
  if (status === 429) {
    return {
      kind: 'rate_limited',
      title: 'Too many analyses requested',
      message: 'You have reached the limit for now. Please wait a few minutes before generating another analysis.',
      canRetry: true,
      goToProfile: false,
    }
  }
  if (status === 502) {
    const unusable = code === 'ANALYSIS_INVALID' || code === 'EMPTY_RESPONSE'
    return {
      kind: unusable ? 'unusable_response' : 'ai_failed',
      title: unusable ? 'The analysis could not be processed' : 'The analysis service had a problem',
      message: unusable
        ? 'The analysis came back in a form that could not be used. Nothing was changed. Trying again usually works.'
        : 'The analysis service could not complete the analysis. Please try again later.',
      canRetry: true,
      goToProfile: false,
    }
  }
  if (status === 503) {
    const notSet = code === 'NOT_CONFIGURED'
    return {
      kind: notSet ? 'not_configured' : 'unavailable',
      title: notSet ? 'Portfolio analysis is not set up yet' : 'The analysis service is unavailable',
      message: notSet
        ? 'Portfolio analysis has not been configured on this server yet, so it cannot be generated. Please contact the person who runs the application.'
        : 'The analysis service is busy or temporarily unavailable. Please try again in a few minutes.',
      canRetry: !notSet,
      goToProfile: false,
    }
  }
  if (status === 504) {
    return { kind: 'timeout', title: 'The analysis took too long', message: 'The analysis service did not respond in time. Please try again.', canRetry: true, goToProfile: false }
  }
  if (status === 422) {
    return { kind: 'blocked', title: 'No analysis could be generated', message: 'An analysis could not be produced for this request. Please try again later.', canRetry: true, goToProfile: false }
  }
  if (status === 0) {
    return { kind: 'network', title: 'Cannot reach the server', message: error?.message || 'Check your connection and make sure the backend is running.', canRetry: true, goToProfile: false }
  }
  return {
    kind: 'unknown',
    title: 'Something went wrong',
    message: error?.message || 'The analysis could not be generated. Please try again.',
    canRetry: true,
    goToProfile: false,
  }
}

// ---------- allocation chart data ----------
// basis: 'byCurrentValue' or 'byInvestedAmount'. Uses the backend's rows as they are (only labels and
// drops asset classes with nothing in them). Returns null when the backend has no allocation for that basis.
export function allocationForChart(portfolio, basis) {
  const block = portfolio?.allocation?.[basis]
  if (!block) return null
  const total = basis === 'byCurrentValue' ? portfolio?.currentValue?.total : portfolio?.invested?.total
  const rows = asArray(block.rows)
    .filter((row) => isNumber(row.amount) && row.amount > 0 && isNumber(row.percent))
    .map((row) => ({ name: assetClassLabel(row.assetClass), percent: row.percent, amount: row.amount }))
  if (rows.length === 0 || !isNumber(total) || total <= 0) return null
  return { rows, total, complete: block.complete !== false }
}

// ---------- profile facts ----------
export function profileFacts(profile) {
  if (!profile) return []
  const none = 'Not provided'
  return [
    { label: 'Risk tolerance', value: profile.riskTolerance ? `${profile.riskTolerance} (score ${profile.riskScore} of ${profile.maxRiskScore})` : none },
    { label: 'Investment goal', value: profile.investmentGoal || none },
    { label: 'Time horizon', value: isNumber(profile.investmentHorizonYears) ? yearsLabel(profile.investmentHorizonYears) : none },
    { label: 'Experience', value: profile.investmentExperience || none },
    { label: 'Liquidity needs', value: profile.liquidityNeeds || none },
    { label: 'Age', value: isNumber(profile.age) ? `${profile.age} years` : none },
    { label: 'Retirement age', value: isNumber(profile.retirementAge) ? `Age ${profile.retirementAge}` : none },
    { label: 'Monthly investment capacity', value: isNumber(profile.monthlyInvestmentCapacity) ? `${formatCurrency(profile.monthlyInvestmentCapacity)} per month` : none },
  ]
}

// ---------- metadata ----------
export function formatGeneratedAt(isoString) {
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function formatLatency(milliseconds) {
  if (!isNumber(milliseconds) || milliseconds < 0) return null
  return milliseconds < 1000 ? `${Math.round(milliseconds)} ms` : `${(milliseconds / 1000).toFixed(1)} s`
}
