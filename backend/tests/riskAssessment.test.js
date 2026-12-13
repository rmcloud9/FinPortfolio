// Pure unit tests (no database needed) for the risk scoring.
// The expected values are written out independently here, so a mistake in the real table gets caught.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  RISK_QUESTIONS,
  MAX_RISK_SCORE,
  classifyRiskScore,
  isValidAnswer,
  calculateRiskAssessment,
} from '../utils/riskAssessment.js'

// Points exactly as written in the specification
const EXPECTED_POINTS = {
  lossReaction: { sell_all: 0, reduce_some: 1, stay_invested: 2, invest_more: 3 },
  investingPriority: { protect_capital: 0, balance: 1, long_term_growth: 2 },
  comfortableDecline: { under_5: 0, '5_to_10': 1, '10_to_20': 2, over_20: 3 },
}

const expectedTolerance = (score) => (score <= 2 ? 'Conservative' : score <= 5 ? 'Moderate' : 'Aggressive')

describe('risk assessment scoring', () => {
  it('has the three questions with exactly the specified answers and points', () => {
    assert.deepEqual(RISK_QUESTIONS, EXPECTED_POINTS)
    assert.equal(MAX_RISK_SCORE, 8)
  })

  it('classifies every possible score from 0 to 8 correctly', () => {
    const expected = ['Conservative', 'Conservative', 'Conservative', 'Moderate', 'Moderate', 'Moderate', 'Aggressive', 'Aggressive', 'Aggressive']
    expected.forEach((tolerance, score) => assert.equal(classifyRiskScore(score), tolerance, `score ${score}`))
  })

  it('adds up the points and classifies correctly for ALL 48 answer combinations', () => {
    let combinations = 0
    for (const [a, pointsA] of Object.entries(EXPECTED_POINTS.lossReaction)) {
      for (const [b, pointsB] of Object.entries(EXPECTED_POINTS.investingPriority)) {
        for (const [c, pointsC] of Object.entries(EXPECTED_POINTS.comfortableDecline)) {
          const score = pointsA + pointsB + pointsC
          const result = calculateRiskAssessment({ lossReaction: a, investingPriority: b, comfortableDecline: c })
          assert.deepEqual(result, { score, tolerance: expectedTolerance(score) }, `${a} / ${b} / ${c}`)
          combinations++
        }
      }
    }
    assert.equal(combinations, 48)
  })

  it('accepts only real answer keys', () => {
    assert.ok(isValidAnswer('lossReaction', 'stay_invested'))
    assert.ok(isValidAnswer('comfortableDecline', '5_to_10'))
    for (const bad of ['', 'STAY_INVESTED', 'balance', '__proto__', 'constructor', 'toString', 2, null, undefined, {}, ['stay_invested']]) {
      assert.equal(isValidAnswer('lossReaction', bad), false, String(bad))
    }
  })
})
