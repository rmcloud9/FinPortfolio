// Run with:  npm test      (uses Node's built-in test runner, nothing extra to install)
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { calculatePortfolioSummary, calculateReturn } from './portfolioCalculations.js'

const stock = { assetType: 'Stocks', investedAmount: 100000, currentValue: 125000 }
const bond = { assetType: 'Bonds', investedAmount: 50000, currentValue: 52000 }
const house = { assetType: 'Real Estate', investedAmount: 200000, currentValue: 190000 }

describe('calculatePortfolioSummary', () => {
  it('handles an empty portfolio without NaN or Infinity', () => {
    const summary = calculatePortfolioSummary([])
    assert.equal(summary.count, 0)
    assert.equal(summary.classesHeld, 0)
    assert.equal(summary.totalInvested, 0)
    assert.equal(summary.portfolioValue, 0)
    assert.equal(summary.totalReturns, 0)
    assert.equal(summary.returnPercent, 0)
    assert.equal(summary.allocation.length, 5)
    assert.ok(summary.allocation.every((item) => item.percent === 0 && item.amount === 0))
  })

  it('also works when called with nothing', () => {
    assert.equal(calculatePortfolioSummary().portfolioValue, 0)
  })

  it('adds up totals and returns', () => {
    const summary = calculatePortfolioSummary([stock, bond, house])
    assert.equal(summary.totalInvested, 350000)
    assert.equal(summary.portfolioValue, 367000)
    assert.equal(summary.totalReturns, 17000)
    assert.equal(summary.returnPercent, 4.86) // 17000 / 350000 x 100 = 4.857...
  })

  it('splits allocation by current value and always sums to 100%', () => {
    const summary = calculatePortfolioSummary([stock, bond, house])
    const byName = Object.fromEntries(summary.allocation.map((item) => [item.name, item]))
    assert.equal(byName.Stocks.amount, 125000)
    assert.ok(Math.abs(byName.Stocks.percent - (125000 / 367000) * 100) < 1e-9)
    assert.equal(byName['Mutual Funds'].percent, 0)
    assert.equal(byName['Fixed Deposits'].percent, 0)
    const total = summary.allocation.reduce((sum, item) => sum + item.percent, 0)
    assert.ok(Math.abs(total - 100) < 1e-9)
  })

  it('combines several investments of the same class', () => {
    const summary = calculatePortfolioSummary([stock, { ...stock, currentValue: 75000 }])
    assert.equal(summary.allocation.find((item) => item.name === 'Stocks').percent, 100)
  })

  it('counts how many different asset classes are held', () => {
    assert.equal(calculatePortfolioSummary([stock, bond, house]).classesHeld, 3)
    assert.equal(calculatePortfolioSummary([stock, { ...stock }, { ...stock }]).classesHeld, 1)
    // an investment whose value fell to 0 is still held
    assert.equal(calculatePortfolioSummary([{ ...bond, currentValue: 0 }]).classesHeld, 1)
    // unknown classes are ignored
    assert.equal(calculatePortfolioSummary([{ ...stock, assetType: 'Gold' }]).classesHeld, 0)
  })

  it('reports negative returns', () => {
    const summary = calculatePortfolioSummary([house])
    assert.equal(summary.totalReturns, -10000)
    assert.equal(summary.returnPercent, -5)
  })

  it('does not divide by zero when every current value is 0', () => {
    const summary = calculatePortfolioSummary([{ ...stock, currentValue: 0 }])
    assert.equal(summary.portfolioValue, 0)
    assert.equal(summary.totalReturns, -100000)
    assert.equal(summary.returnPercent, -100)
    assert.ok(summary.allocation.every((item) => item.percent === 0))
  })

  it('avoids floating-point noise', () => {
    const summary = calculatePortfolioSummary([
      { assetType: 'Bonds', investedAmount: 0.1, currentValue: 0.2 },
      { assetType: 'Bonds', investedAmount: 0.2, currentValue: 0.4 },
    ])
    assert.equal(summary.totalInvested, 0.3)
    assert.equal(summary.portfolioValue, 0.6)
  })
})

describe('calculateReturn', () => {
  it('gives amount and percent for one investment', () => {
    assert.deepEqual(calculateReturn(100000, 125000), { amount: 25000, percent: 25 })
    assert.deepEqual(calculateReturn(200000, 190000), { amount: -10000, percent: -5 })
  })

  it('returns 0% when nothing was invested', () => {
    assert.deepEqual(calculateReturn(0, 500), { amount: 500, percent: 0 })
  })
})
