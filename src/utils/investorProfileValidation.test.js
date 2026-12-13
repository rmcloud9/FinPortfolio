// Run with:  npm test
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { EMPTY_PROFILE_FORM, profileToForm, validateProfileForm, formToPayload } from './investorProfileValidation.js'
import { RISK_QUESTIONS, answerTitle, riskToleranceLabel, yearsLabel } from './investorProfileOptions.js'

const validForm = {
  investmentGoal: 'Wealth Creation',
  lossReaction: 'stay_invested',
  investingPriority: 'balance',
  comfortableDecline: '5_to_10',
  investmentHorizonYears: '10',
  liquidityNeeds: 'Medium',
  investmentExperience: 'Beginner',
}

const savedProfile = {
  investmentGoal: 'Retirement Planning',
  riskAssessmentAnswers: { lossReaction: 'invest_more', investingPriority: 'long_term_growth', comfortableDecline: 'over_20' },
  riskScore: 8,
  riskTolerance: 'Aggressive',
  investmentHorizonYears: 25,
  liquidityNeeds: 'Low',
  investmentExperience: 'Experienced',
}

describe('validateProfileForm', () => {
  it('accepts a complete, valid form', () => {
    assert.deepEqual(validateProfileForm(validForm), {})
  })

  it('reports all seven required fields on an empty form', () => {
    const errors = validateProfileForm(EMPTY_PROFILE_FORM)
    assert.deepEqual(Object.keys(errors).sort(), [
      'comfortableDecline', 'investingPriority', 'investmentExperience', 'investmentGoal',
      'investmentHorizonYears', 'liquidityNeeds', 'lossReaction',
    ])
  })

  it('rejects an answer that is not one of the listed choices', () => {
    assert.ok(validateProfileForm({ ...validForm, lossReaction: 'panic' }).lossReaction)
    assert.ok(validateProfileForm({ ...validForm, investmentGoal: 'Get rich' }).investmentGoal)
    // an answer that belongs to a different question is also wrong
    assert.ok(validateProfileForm({ ...validForm, investingPriority: 'stay_invested' }).investingPriority)
  })

  it('accepts horizons from 1 to 50 and rejects everything else', () => {
    for (const years of ['1', '5', '50', ' 12 ']) {
      assert.equal(validateProfileForm({ ...validForm, investmentHorizonYears: years }).investmentHorizonYears, undefined, years)
    }
    for (const years of ['', '   ', '0', '51', '-3', '5.5', '1e2', 'ten', '07x']) {
      assert.ok(validateProfileForm({ ...validForm, investmentHorizonYears: years }).investmentHorizonYears, `"${years}" should be rejected`)
    }
  })
})

describe('formToPayload', () => {
  it('builds the API body from choices only, with the horizon as a number', () => {
    assert.deepEqual(formToPayload(validForm), {
      investmentGoal: 'Wealth Creation',
      riskAssessmentAnswers: { lossReaction: 'stay_invested', investingPriority: 'balance', comfortableDecline: '5_to_10' },
      investmentHorizonYears: 10,
      liquidityNeeds: 'Medium',
      investmentExperience: 'Beginner',
    })
  })

  it('never sends a score or a risk category (the server works those out)', () => {
    const payload = formToPayload(validForm)
    assert.ok(!('riskScore' in payload) && !('riskTolerance' in payload) && !('user' in payload))
  })
})

describe('profileToForm', () => {
  it('fills the form from a saved profile', () => {
    assert.deepEqual(profileToForm(savedProfile), {
      investmentGoal: 'Retirement Planning',
      lossReaction: 'invest_more',
      investingPriority: 'long_term_growth',
      comfortableDecline: 'over_20',
      investmentHorizonYears: '25',
      liquidityNeeds: 'Low',
      investmentExperience: 'Experienced',
    })
    assert.deepEqual(validateProfileForm(profileToForm(savedProfile)), {})
  })

  it('clears only the risk answers when the assessment is being retaken', () => {
    const form = profileToForm(savedProfile, { retakeRisk: true })
    assert.equal(form.lossReaction, '')
    assert.equal(form.investingPriority, '')
    assert.equal(form.comfortableDecline, '')
    assert.equal(form.investmentGoal, 'Retirement Planning')
    assert.equal(form.investmentHorizonYears, '25')
    assert.equal(Object.keys(validateProfileForm(form)).length, 3, 'only the three questions need answering')
  })
})

describe('wording helpers', () => {
  it('has three questions with 4, 3 and 4 answers', () => {
    assert.deepEqual(RISK_QUESTIONS.map((question) => question.options.length), [4, 3, 4])
  })

  it('looks up answer titles and risk labels', () => {
    assert.equal(answerTitle('lossReaction', 'stay_invested'), 'Stay invested')
    assert.equal(answerTitle('comfortableDecline', '5_to_10'), '5–10%')
    assert.equal(riskToleranceLabel('Conservative'), 'Conservative (Low Risk)')
    assert.equal(riskToleranceLabel('Moderate'), 'Moderate (Medium Risk)')
    assert.equal(riskToleranceLabel('Aggressive'), 'Aggressive (High Risk)')
  })

  it('writes years in singular and plural', () => {
    assert.equal(yearsLabel(1), '1 year')
    assert.equal(yearsLabel(10), '10 years')
  })
})
