// Run with:  npm test      (Node's built-in test runner, nothing extra to install)
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  actionInfo,
  alignmentInfo,
  allocationForChart,
  assetClassLabel,
  categoryInfo,
  describeAnalysisError,
  formatGeneratedAt,
  formatLatency,
  formatOptionalAmount,
  formatOptionalPercent,
  monthlyFigures,
  profileFacts,
  recommendationFigures,
} from './analysisPresentation.js'

describe('null amounts and percentages are never shown as zero', () => {
  it('null, undefined and non-numbers give null (nothing is displayed)', () => {
    for (const value of [null, undefined, '', 'abc', NaN, Infinity, {}, []]) {
      assert.equal(formatOptionalAmount(value), null, String(value))
      assert.equal(formatOptionalPercent(value), null, String(value))
    }
  })
  it('real numbers are formatted, including a genuine zero', () => {
    assert.equal(formatOptionalAmount(25000), '₹25,000')
    assert.equal(formatOptionalAmount(1234567.5), '₹12,34,567.50')
    assert.equal(formatOptionalPercent(10), '10%')
    assert.equal(formatOptionalPercent(33.3333), '33.33%')
    assert.equal(formatOptionalPercent(0), '0%', 'a real zero from the backend is still a real zero')
    assert.equal(formatOptionalAmount(0), '₹0')
  })
  it('a recommendation with null amount and percentage has no figures at all', () => {
    assert.deepEqual(recommendationFigures({ action: 'review', suggestedAmount: null, suggestedPercentage: null }), [])
    assert.deepEqual(recommendationFigures({}), [])
    assert.deepEqual(recommendationFigures(undefined), [])
  })
  it('only the figures that exist are listed, and they are labelled as target share / one-time amount', () => {
    const both = recommendationFigures({ action: 'increase', suggestedAmount: 50000, suggestedPercentage: 25 })
    assert.deepEqual(both.map((f) => [f.key, f.value]), [['amount', '₹50,000'], ['percentage', '25%']])
    assert.match(both[0].label, /one-time addition/i)
    assert.match(both[1].label, /target share of whole portfolio/i)
    assert.deepEqual(recommendationFigures({ action: 'increase', suggestedAmount: null, suggestedPercentage: 25 }).map((f) => f.key), ['percentage'])
    assert.deepEqual(recommendationFigures({ action: 'decrease', suggestedAmount: 5000, suggestedPercentage: null }).map((f) => f.key), ['amount'])
    assert.match(recommendationFigures({ action: 'decrease', suggestedAmount: 5000 })[0].label, /one-time reduction/i)
  })
  it('monthly figures are per month and a share of the monthly contribution', () => {
    const figures = monthlyFigures({ assetClass: 'bonds', amount: 10000, percentage: 50 })
    assert.deepEqual(figures.map((f) => [f.value, f.hint]), [['₹10,000', 'per month'], ['50%', 'of monthly contribution']])
    assert.deepEqual(monthlyFigures({ amount: null, percentage: 40 }).map((f) => f.key), ['percentage'])
    assert.deepEqual(monthlyFigures({ amount: null, percentage: null }), [])
  })
})

describe('labels and tones', () => {
  it('knows the backend values', () => {
    assert.deepEqual(['aligned', 'partially_aligned', 'misaligned', 'insufficient_data'].map((s) => alignmentInfo(s).label), ['Aligned', 'Partially aligned', 'Misaligned', 'Not enough data'])
    assert.deepEqual(['increase', 'decrease', 'maintain', 'review', 'consider'].map((a) => actionInfo(a).label), ['Increase', 'Decrease', 'Maintain', 'Review', 'Consider'])
    assert.deepEqual(['risk', 'diversification', 'concentration', 'goal_alignment'].map((c) => categoryInfo(c).label), ['Risk', 'Diversification', 'Concentration', 'Goal alignment'])
    assert.equal(assetClassLabel('mutual_funds'), 'Mutual Funds')
    assert.equal(assetClassLabel('overall'), 'Overall portfolio')
  })
  it('handles values it has never seen without crashing', () => {
    assert.deepEqual(alignmentInfo('well_aligned'), { label: 'Well aligned', tone: 'neutral' })
    assert.equal(actionInfo('rebalance').label, 'Rebalance')
    assert.equal(actionInfo('rebalance').tone, 'neutral')
    assert.equal(categoryInfo('liquidity_risk').label, 'Liquidity risk')
    assert.equal(assetClassLabel('crypto_coins'), 'Crypto coins')
    for (const nothing of [undefined, null, '']) {
      assert.equal(alignmentInfo(nothing).label, 'Unknown')
      assert.equal(actionInfo(nothing).label, 'Unknown')
      assert.equal(assetClassLabel(nothing), 'Unknown')
    }
  })
})

describe('error messages', () => {
  const error = (status, code = '', message = 'backend text') => ({ status, code, message })
  it('401: log in again, no retry', () => {
    const info = describeAnalysisError(error(401))
    assert.equal(info.kind, 'unauthorized')
    assert.equal(info.canRetry, false)
  })
  it('409 PROFILE_REQUIRED: points to the Investor Profile page, no retry', () => {
    const info = describeAnalysisError(error(409, 'PROFILE_REQUIRED'))
    assert.equal(info.kind, 'profile_required')
    assert.equal(info.goToProfile, true)
    assert.equal(info.canRetry, false)
    assert.match(info.message, /Investor Profile/)
  })
  it('a different 409 is not mistaken for a missing profile', () => {
    const info = describeAnalysisError(error(409, 'SOMETHING_ELSE', 'Conflict happened'))
    assert.equal(info.goToProfile, false)
    assert.equal(info.kind, 'unknown')
    assert.equal(info.message, 'Conflict happened')
  })
  it('429: rate limit, wait a few minutes', () => {
    const info = describeAnalysisError(error(429, 'RATE_LIMITED'))
    assert.equal(info.kind, 'rate_limited')
    assert.match(info.message, /wait a few minutes/i)
  })
  it('502: unusable answer versus other AI failures', () => {
    assert.equal(describeAnalysisError(error(502, 'ANALYSIS_INVALID')).kind, 'unusable_response')
    assert.equal(describeAnalysisError(error(502, 'EMPTY_RESPONSE')).kind, 'unusable_response')
    assert.equal(describeAnalysisError(error(502, 'AUTH_FAILED')).kind, 'ai_failed')
    assert.equal(describeAnalysisError(error(502)).canRetry, true)
  })
  it('503: not configured (no retry) versus temporarily unavailable (retry)', () => {
    const notSet = describeAnalysisError(error(503, 'NOT_CONFIGURED'))
    assert.deepEqual([notSet.kind, notSet.canRetry], ['not_configured', false])
    const busy = describeAnalysisError(error(503, 'UNAVAILABLE'))
    assert.deepEqual([busy.kind, busy.canRetry], ['unavailable', true])
  })
  it('504 timeout, 422 blocked, network failure and unknown statuses', () => {
    assert.equal(describeAnalysisError(error(504, 'TIMEOUT')).kind, 'timeout')
    assert.equal(describeAnalysisError(error(422, 'BLOCKED')).kind, 'blocked')
    assert.equal(describeAnalysisError(error(0, '', 'Cannot reach the server.')).kind, 'network')
    assert.equal(describeAnalysisError(error(500)).kind, 'unknown')
    assert.equal(describeAnalysisError(undefined).kind, 'network')
    assert.equal(describeAnalysisError(null).canRetry, true)
  })
  it('never shows technical text for known errors', () => {
    for (const [status, code] of [[502, 'ANALYSIS_INVALID'], [503, 'UNAVAILABLE'], [504, 'TIMEOUT'], [429, 'RATE_LIMITED']]) {
      const info = describeAnalysisError(error(status, code, 'Error: stack trace at line 12'))
      assert.ok(!info.message.includes('stack trace'))
    }
  })
})

describe('allocation chart data', () => {
  const portfolio = {
    invested: { total: 200000 },
    currentValue: { total: 257500 },
    allocation: {
      byInvestedAmount: { complete: true, rows: [
        { assetClass: 'stocks', amount: 100000, percent: 50 },
        { assetClass: 'bonds', amount: 50000, percent: 25 },
        { assetClass: 'real_estate', amount: 0, percent: 0 },
      ] },
      byCurrentValue: { complete: false, rows: [
        { assetClass: 'stocks', amount: 150000, percent: 58.25 },
        { assetClass: 'mutual_funds', amount: 0, percent: 0 },
      ] },
    },
  }
  it('uses the backend rows as they are, with display names, and drops empty classes', () => {
    const invested = allocationForChart(portfolio, 'byInvestedAmount')
    assert.deepEqual(invested.rows, [{ name: 'Stocks', percent: 50, amount: 100000 }, { name: 'Bonds', percent: 25, amount: 50000 }])
    assert.equal(invested.total, 200000)
    assert.equal(invested.complete, true)
  })
  it('keeps the "incomplete" flag, so a partial allocation is never passed off as the whole', () => {
    const current = allocationForChart(portfolio, 'byCurrentValue')
    assert.equal(current.complete, false)
    assert.equal(current.total, 257500)
  })
  it('returns null when there is nothing to chart', () => {
    assert.equal(allocationForChart({ allocation: { byCurrentValue: null } }, 'byCurrentValue'), null)
    assert.equal(allocationForChart({}, 'byInvestedAmount'), null)
    assert.equal(allocationForChart(undefined, 'byInvestedAmount'), null)
    assert.equal(allocationForChart({ invested: { total: 0 }, allocation: { byInvestedAmount: { rows: [{ assetClass: 'stocks', amount: 0, percent: null }] } } }, 'byInvestedAmount'), null)
  })
})

describe('profile facts and metadata', () => {
  const profile = { riskTolerance: 'Moderate', riskScore: 4, maxRiskScore: 8, investmentGoal: 'Wealth Creation', investmentHorizonYears: 15, liquidityNeeds: 'Medium', investmentExperience: 'Beginner', age: 27, retirementAge: 60, monthlyInvestmentCapacity: 20000 }
  const valueOf = (facts, label) => facts.find((f) => f.label === label).value
  it('formats the profile the backend sent', () => {
    const facts = profileFacts(profile)
    assert.equal(valueOf(facts, 'Risk tolerance'), 'Moderate (score 4 of 8)')
    assert.equal(valueOf(facts, 'Time horizon'), '15 years')
    assert.equal(valueOf(facts, 'Monthly investment capacity'), '₹20,000 per month')
    assert.equal(valueOf(facts, 'Retirement age'), 'Age 60')
  })
  it('missing optional details read "Not provided", never a made-up value', () => {
    const facts = profileFacts({ ...profile, age: null, retirementAge: null, monthlyInvestmentCapacity: null })
    for (const label of ['Age', 'Retirement age', 'Monthly investment capacity']) assert.equal(valueOf(facts, label), 'Not provided')
    assert.deepEqual(profileFacts(null), [])
  })
  it('time and duration', () => {
    assert.match(formatGeneratedAt('2026-12-23T11:02:10.000Z'), /2026/)
    assert.equal(formatGeneratedAt('not a date'), null)
    assert.equal(formatGeneratedAt(undefined), null)
    assert.equal(formatLatency(420), '420 ms')
    assert.equal(formatLatency(4210), '4.2 s')
    assert.equal(formatLatency(undefined), null)
    assert.equal(formatLatency(-5), null)
  })
})
