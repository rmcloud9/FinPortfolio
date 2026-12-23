// Parity: the backend's portfolioMetrics.js must agree with the frontend's portfolioCalculations.js
// (the numbers the Dashboard shows) for the same investments. No database, no network.
//   node --test tests/portfolioParity.test.js
//
// The frontend file is imported straight from the project (../../src/utils). If the backend folder is ever
// deployed or tested on its own (without the frontend next to it), these tests are skipped, not failed.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { calculatePortfolioMetrics } from '../utils/portfolioMetrics.js'

// import() needs a file:// address, not a plain path: a plain Windows path like C:\... is rejected by Node
const frontendUrl = new URL('../../src/utils/portfolioCalculations.js', import.meta.url)
const frontendFile = fileURLToPath(frontendUrl)
const frontendAvailable = existsSync(frontendFile)
const frontend = frontendAvailable ? await import(pathToFileURL(frontendFile).href) : null
const NOW = new Date('2026-12-23T10:00:00Z')
const skip = frontendAvailable ? false : 'frontend source is not next to the backend'

const KEY_FOR = { Stocks: 'stocks', 'Mutual Funds': 'mutual_funds', Bonds: 'bonds', 'Fixed Deposits': 'fixed_deposits', 'Real Estate': 'real_estate' }
const TYPES = Object.keys(KEY_FOR)
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100
const inv = (assetType, investedAmount, currentValue) => ({ assetType, investedAmount, currentValue, investmentDate: new Date('2026-01-15') })

// A small deterministic random generator, so the "random" portfolios are the same on every run
function seeded(seed) {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}
function randomPortfolio(seed, size) {
  const next = seeded(seed)
  return Array.from({ length: size }, () => {
    const investedAmount = Math.round((next() * 500000 + 0.01) * 100) / 100
    const currentValue = Math.round(next() * 700000 * 100) / 100 // may be a gain, a loss, or 0
    return inv(TYPES[Math.floor(next() * TYPES.length)], investedAmount, currentValue)
  })
}

// Compares every number the two implementations both produce
function assertSameNumbers(investments) {
  const front = frontend.calculatePortfolioSummary(investments)
  const back = calculatePortfolioMetrics(investments, NOW)

  assert.equal(back.count, front.count, 'count')
  assert.equal(back.classesHeld.length, front.classesHeld, 'classes held')
  assert.equal(back.invested.total, front.totalInvested, 'total invested')
  assert.equal(back.currentValue.total, front.portfolioValue, 'portfolio value')
  assert.equal(back.returns.amount, front.totalReturns, 'total returns')
  assert.equal(back.returns.percent, round2(front.returnPercent), 'return % (backend rounds to 2 decimals, the frontend rounds when displaying)')
  for (const row of front.allocation) {
    const mine = back.allocation.byCurrentValue.rows.find((r) => r.assetClass === KEY_FOR[row.name])
    assert.equal(mine.amount, row.amount, `${row.name} amount`)
    assert.equal(mine.percent, round2(row.percent), `${row.name} allocation %`)
  }
}

describe('backend metrics agree with the frontend calculations', { skip }, () => {
  it('a typical mixed portfolio', () => {
    assertSameNumbers([inv('Stocks', 100000, 150000), inv('Bonds', 50000, 55000), inv('Fixed Deposits', 50000, 52500), inv('Mutual Funds', 25000.5, 24000.25)])
  })
  it('a single investment, a loss, and a single asset class', () => {
    assertSameNumbers([inv('Stocks', 1000, 1500)])
    assertSameNumbers([inv('Real Estate', 5000000, 4200000.75)])
    assertSameNumbers([inv('Bonds', 100, 50), inv('Bonds', 200, 100)])
  })
  it('amounts with cents, and a current value of exactly 0', () => {
    assertSameNumbers([inv('Stocks', 0.1, 0.3), inv('Stocks', 0.2, 0.4), inv('Bonds', 33.33, 0)])
  })
  it('very large amounts', () => {
    assertSameNumbers([inv('Real Estate', 1e12, 1e12), inv('Stocks', 999999999999.99, 1)])
  })
  it('200 deterministic pseudo-random portfolios of different sizes', () => {
    for (let seed = 1; seed <= 200; seed += 1) assertSameNumbers(randomPortfolio(seed, 1 + (seed % 40)))
  })
  it('the order of the investments does not change the result', () => {
    const portfolio = randomPortfolio(7, 30)
    assertSameNumbers(portfolio)
    assertSameNumbers([...portfolio].reverse())
  })
  it('the frontend per-investment return formula gives the same figures as the backend total for one holding', () => {
    const one = calculatePortfolioMetrics([inv('Stocks', 125000, 150000)], NOW)
    const single = frontend.calculateReturn(125000, 150000)
    assert.deepEqual({ amount: one.returns.amount, percent: one.returns.percent }, single)
  })
})

describe('where the backend deliberately differs (and why)', { skip }, () => {
  it('zero or missing data is reported as unavailable (null), not as 0%', () => {
    // Frontend: nothing invested -> "0%", no portfolio value -> every allocation 0%. Backend: null = "cannot be calculated".
    assert.equal(frontend.calculatePortfolioSummary([]).returnPercent, 0)
    const empty = calculatePortfolioMetrics([], NOW)
    assert.equal(empty.returns, null)
    assert.equal(empty.allocation.byCurrentValue, null)
    assert.equal(calculatePortfolioMetrics([inv('Stocks', 100, 0)], NOW).returns.percent, -100)
  })
  it('an investment without a current value: frontend gives NaN, backend excludes it and says so', () => {
    const portfolio = [inv('Stocks', 100000, 120000), inv('Bonds', 50000, undefined)]
    assert.ok(Number.isNaN(frontend.calculatePortfolioSummary(portfolio).portfolioValue), 'the frontend sum becomes NaN')
    const back = calculatePortfolioMetrics(portfolio, NOW)
    assert.equal(back.currentValue.total, 120000)
    assert.equal(back.valuation.complete, false)
    assert.equal(back.allocation.byCurrentValue.complete, false)
    assert.equal(back.invested.total, 150000, 'the invested total still counts both')
    assert.equal(back.returns.basis, 'investments_with_a_current_value_only')
    assert.equal(back.returns.amount, 20000, 'the return is measured on the valued investment only, not 120000 - 150000')
  })
  it('the backend adds an invested-amount allocation the dashboard does not show', () => {
    const back = calculatePortfolioMetrics([inv('Stocks', 100, 300), inv('Bonds', 100, 100)], NOW)
    assert.equal(back.allocation.byInvestedAmount.rows.find((r) => r.assetClass === 'stocks').percent, 50)
    assert.equal(back.allocation.byCurrentValue.rows.find((r) => r.assetClass === 'stocks').percent, 75)
  })
})
