// Pure functions (no React) that turn a list of investments into the numbers shown on the page.
// Keeping them separate makes them easy to test and easy to reuse.
import { ASSET_TYPES } from './assetTypes.js'

// Rounds to 2 decimals so floating-point noise (0.1 + 0.2 = 0.30000000000000004) never reaches the screen
const round2 = (number) => Math.round((number + Number.EPSILON) * 100) / 100

// Return of a single investment: { amount, percent }
export function calculateReturn(investedAmount, currentValue) {
  const amount = currentValue - investedAmount
  // Dividing by zero would give Infinity/NaN, so an investment with nothing invested has a 0% return
  const percent = investedAmount > 0 ? (amount / investedAmount) * 100 : 0
  return { amount: round2(amount), percent: round2(percent) }
}

// Totals and asset allocation for the whole portfolio.
//   Total Invested  = sum of investedAmount
//   Portfolio Value = sum of currentValue
//   Total Returns   = Portfolio Value - Total Invested
//   Return %        = Total Returns / Total Invested x 100
//   Allocation %    = value of one asset class / Portfolio Value x 100
export function calculatePortfolioSummary(investments = []) {
  let totalInvested = 0
  let portfolioValue = 0
  const valueByType = Object.fromEntries(ASSET_TYPES.map((type) => [type, 0]))

  for (const investment of investments) {
    totalInvested += investment.investedAmount
    portfolioValue += investment.currentValue
    if (investment.assetType in valueByType) valueByType[investment.assetType] += investment.currentValue
  }

  const totalReturns = portfolioValue - totalInvested
  const returnPercent = totalInvested > 0 ? (totalReturns / totalInvested) * 100 : 0

  // Always lists all five classes (0% when you hold none), so the chart legend is complete
  const allocation = ASSET_TYPES.map((name) => ({
    name,
    amount: round2(valueByType[name]),
    percent: portfolioValue > 0 ? (valueByType[name] / portfolioValue) * 100 : 0,
  }))

  // How many of the five asset classes have at least one investment
  const classesHeld = new Set(
    investments.map((investment) => investment.assetType).filter((type) => ASSET_TYPES.includes(type))
  ).size

  return {
    count: investments.length,
    classesHeld,
    totalInvested: round2(totalInvested),
    portfolioValue: round2(portfolioValue),
    totalReturns: round2(totalReturns),
    returnPercent: round2(returnPercent),
    allocation,
  }
}
