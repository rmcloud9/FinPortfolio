// Factual portfolio numbers, calculated on the server from the investments stored in MongoDB.
// These are the numbers the AI is GIVEN. The AI never calculates or changes them, and the API response
// keeps them separate from the AI's observations and recommendations.
//
// The formulas match src/utils/portfolioCalculations.js in the frontend (the backend cannot import from
// the frontend folder, because the two are deployed separately):
//   Total Returns = Current Value - Invested Amount        Return % = Total Returns / Invested x 100
//   Allocation %  = one asset class / the total of all classes x 100
//
// "Current value" is whatever the user typed in for each investment. This app does not fetch market
// prices, so it is a recorded value, not a live one. If an investment has no usable current value it is
// left out of every current-value number and the result says so (valuation.complete = false) instead
// of treating it as zero.
import { ASSET_TYPES } from '../models/Investment.js'

// Names the AI and the API use for the five asset classes (the stored names are "Mutual Funds" etc.)
export const ASSET_CLASS_KEYS = {
  Stocks: 'stocks',
  'Mutual Funds': 'mutual_funds',
  Bonds: 'bonds',
  'Fixed Deposits': 'fixed_deposits',
  'Real Estate': 'real_estate',
}

const round2 = (number) => Math.round((number + Number.EPSILON) * 100) / 100
const isMoney = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0
const percentOf = (part, whole) => (whole > 0 ? round2((part / whole) * 100) : null)

// Whole months between two dates, or null when the date is missing or in the future
export function monthsHeld(investmentDate, now = new Date()) {
  const start = new Date(investmentDate)
  if (Number.isNaN(start.getTime()) || start.getTime() > now.getTime()) return null
  let months = (now.getUTCFullYear() - start.getUTCFullYear()) * 12 + (now.getUTCMonth() - start.getUTCMonth())
  if (now.getUTCDate() < start.getUTCDate()) months -= 1
  return Math.max(0, months)
}

// The shape of an allocation row: how much, and what share of the total (null when the total is 0)
function allocationRows(amountByType, total) {
  return ASSET_TYPES.map((type) => ({
    assetClass: ASSET_CLASS_KEYS[type],
    amount: round2(amountByType[type]),
    percent: percentOf(amountByType[type], total),
  }))
}

// investments: plain objects with assetType, investedAmount, currentValue, investmentDate.
// Returns { hasInvestments, count, classesHeld, classesNotHeld, invested, currentValue, returns,
//           valuation, allocation: { byInvestedAmount, byCurrentValue }, concentration, unavailable }
export function calculatePortfolioMetrics(investments = [], now = new Date()) {
  const known = investments.filter((item) => item && ASSET_TYPES.includes(item.assetType))
  const withInvested = known.filter((item) => isMoney(item.investedAmount))
  const valued = withInvested.filter((item) => isMoney(item.currentValue)) // has BOTH numbers

  const investedByType = Object.fromEntries(ASSET_TYPES.map((type) => [type, 0]))
  for (const item of withInvested) investedByType[item.assetType] += item.investedAmount
  const totalInvested = withInvested.reduce((sum, item) => sum + item.investedAmount, 0)

  const currentByType = Object.fromEntries(ASSET_TYPES.map((type) => [type, 0]))
  for (const item of valued) currentByType[item.assetType] += item.currentValue
  const totalCurrent = valued.reduce((sum, item) => sum + item.currentValue, 0)
  const investedOfValued = valued.reduce((sum, item) => sum + item.investedAmount, 0)

  const valuationComplete = known.length > 0 && valued.length === known.length
  const missingValuation = known.length - valued.length

  // Absolute and percentage return, only over investments that have both numbers
  const returns = valued.length === 0
    ? null
    : {
        amount: round2(totalCurrent - investedOfValued),
        percent: percentOf(totalCurrent - investedOfValued, investedOfValued),
        // "all" when every investment is included, otherwise only the valued ones are counted
        basis: valuationComplete ? 'all_investments' : 'investments_with_a_current_value_only',
      }

  const heldTypes = ASSET_TYPES.filter((type) => known.some((item) => item.assetType === type))

  // Biggest asset class and biggest single holding, as a share of the current value when it is complete
  // enough to use, otherwise of the invested amount
  const largestBy = (amountByType, total) => {
    if (total <= 0) return null
    const type = ASSET_TYPES.reduce((best, current) => (amountByType[current] > amountByType[best] ? current : best))
    return { assetClass: ASSET_CLASS_KEYS[type], percent: percentOf(amountByType[type], total) }
  }
  const largestHolding = (items, field, total) => {
    if (items.length === 0 || total <= 0) return null
    const biggest = Math.max(...items.map((item) => item[field]))
    return percentOf(biggest, total)
  }

  const unavailable = []
  if (known.length === 0) unavailable.push('There are no investments, so no portfolio metrics can be calculated.')
  if (missingValuation > 0) {
    unavailable.push(`${missingValuation} investment(s) have no usable current value and are excluded from every current-value figure.`)
  }
  if (known.length > 0 && valued.length === 0) unavailable.push('Returns and current-value allocation cannot be calculated.')

  return {
    hasInvestments: known.length > 0,
    count: known.length,
    classesHeld: heldTypes.map((type) => ASSET_CLASS_KEYS[type]),
    classesNotHeld: ASSET_TYPES.filter((type) => !heldTypes.includes(type)).map((type) => ASSET_CLASS_KEYS[type]),
    invested: { total: round2(totalInvested) },
    currentValue: valued.length === 0 ? null : { total: round2(totalCurrent), recordedByUser: true },
    returns,
    valuation: { investmentsWithCurrentValue: valued.length, investmentsTotal: known.length, complete: valuationComplete },
    allocation: {
      // Share of the money originally put in. Always complete when there are investments.
      byInvestedAmount: known.length === 0 ? null : { complete: withInvested.length === known.length, rows: allocationRows(investedByType, totalInvested) },
      // Share of the recorded current values. `complete` is false when some investments had to be left out,
      // and such an allocation must never be described as the whole portfolio.
      byCurrentValue: valued.length === 0 ? null : { complete: valuationComplete, rows: allocationRows(currentByType, totalCurrent) },
    },
    concentration: {
      largestAssetClassByInvestedAmount: largestBy(investedByType, totalInvested),
      largestAssetClassByCurrentValue: largestBy(currentByType, totalCurrent),
      largestHoldingPercentOfInvested: largestHolding(withInvested, 'investedAmount', totalInvested),
      largestHoldingPercentOfCurrentValue: largestHolding(valued, 'currentValue', totalCurrent),
    },
    unavailable,
    asOf: now.toISOString().slice(0, 10),
  }
}
