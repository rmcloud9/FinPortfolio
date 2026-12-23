// Run with:  npm test
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { EMPTY_PROFILE_FORM, profileToForm, validateProfileForm, formToPayload } from './investorProfileValidation.js'
import { RISK_QUESTIONS, answerTitle, riskToleranceLabel, yearsLabel } from './investorProfileOptions.js'
import { calculateAge, isRealDate, latestBirthDate } from './age.js'

// A fixed "today" (23 Dec 2026, UTC) so these tests give the same answer on every day
const NOW = new Date('2026-12-23T10:00:00Z')

const validForm = {
  investmentGoal: 'Wealth Creation',
  lossReaction: 'stay_invested',
  investingPriority: 'balance',
  comfortableDecline: '5_to_10',
  investmentHorizonYears: '10',
  liquidityNeeds: 'Medium',
  investmentExperience: 'Beginner',
  dateOfBirth: '',
  retirementAge: '',
  monthlyInvestmentCapacity: '',
}

const savedProfile = {
  investmentGoal: 'Retirement Planning',
  riskAssessmentAnswers: { lossReaction: 'invest_more', investingPriority: 'long_term_growth', comfortableDecline: 'over_20' },
  riskScore: 8,
  riskTolerance: 'Aggressive',
  investmentHorizonYears: 25,
  liquidityNeeds: 'Low',
  investmentExperience: 'Experienced',
  dateOfBirth: '1998-05-14T00:00:00.000Z',
  retirementAge: 60,
  monthlyInvestmentCapacity: 25000.5,
}

// A profile saved before the three optional fields existed (the API now returns null for them)
const legacyProfile = { ...savedProfile, dateOfBirth: null, retirementAge: null, monthlyInvestmentCapacity: null }

describe('validateProfileForm', () => {
  it('accepts a complete, valid form', () => {
    assert.deepEqual(validateProfileForm(validForm, NOW), {})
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
      dateOfBirth: null,
      retirementAge: null,
      monthlyInvestmentCapacity: null,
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
      dateOfBirth: '1998-05-14',
      retirementAge: '60',
      monthlyInvestmentCapacity: '25000.5',
    })
    assert.deepEqual(validateProfileForm(profileToForm(savedProfile), NOW), {})
  })

  it('clears only the risk answers when the assessment is being retaken', () => {
    const form = profileToForm(savedProfile, { retakeRisk: true })
    assert.equal(form.lossReaction, '')
    assert.equal(form.investingPriority, '')
    assert.equal(form.comfortableDecline, '')
    assert.equal(form.investmentGoal, 'Retirement Planning')
    assert.equal(form.investmentHorizonYears, '25')
    assert.equal(Object.keys(validateProfileForm(form, NOW)).length, 3, 'only the three questions need answering')
    assert.equal(form.dateOfBirth, '1998-05-14', 'the optional fields are kept when retaking the risk assessment')
    assert.equal(form.retirementAge, '60')
  })
})

describe('calculateAge and date helpers', () => {
  it('counts completed years and respects the birthday', () => {
    assert.equal(calculateAge('1998-12-23', NOW), 28) // birthday today
    assert.equal(calculateAge('1998-12-24', NOW), 27) // birthday tomorrow
    assert.equal(calculateAge('1998-05-14T00:00:00.000Z', NOW), 28) // full ISO string from the API
    assert.equal(calculateAge('2000-02-29', new Date('2026-02-28T00:00:00Z')), 25)
    assert.equal(calculateAge('2000-02-29', new Date('2026-03-01T00:00:00Z')), 26)
  })
  it('knows the latest allowed date of birth is yesterday (UTC)', () => {
    assert.equal(latestBirthDate(NOW), '2026-12-22')
    assert.equal(latestBirthDate(new Date('2027-01-01T00:30:00Z')), '2026-12-31')
  })
  it('recognises real and impossible calendar days', () => {
    assert.equal(isRealDate('2024-02-29'), true)
    assert.equal(isRealDate('2026-02-29'), false)
    assert.equal(isRealDate('2026-02-30'), false)
    assert.equal(isRealDate('2026-13-01'), false)
    assert.equal(isRealDate('26-01-01'), false)
    assert.equal(isRealDate(''), false)
  })
})

describe('optional fields: date of birth, retirement age, monthly investment capacity', () => {
  const check = (changes) => validateProfileForm({ ...validForm, ...changes }, NOW)

  it('are optional: a form with all three blank is valid, and so is an old profile loaded into the form', () => {
    assert.deepEqual(check({}), {})
    assert.deepEqual(validateProfileForm(profileToForm(legacyProfile), NOW), {})
  })

  it('an old profile (nulls) fills the new fields with empty text', () => {
    const form = profileToForm(legacyProfile)
    assert.equal(form.dateOfBirth, '')
    assert.equal(form.retirementAge, '')
    assert.equal(form.monthlyInvestmentCapacity, '')
    assert.equal(profileToForm({ ...legacyProfile, monthlyInvestmentCapacity: 0 }).monthlyInvestmentCapacity, '0', 'zero is a value')
  })

  it('date of birth: accepts a real past date; rejects today, the future, before 1900, impossible dates', () => {
    for (const dateOfBirth of ['1998-05-14', '2026-12-22', '1900-01-01', '2024-02-29']) assert.equal(check({ dateOfBirth }).dateOfBirth, undefined, dateOfBirth)
    for (const dateOfBirth of ['2026-12-23', '2026-12-24', '2999-01-01', '1899-12-31', '2026-02-30', '14/05/1998', 'abc']) {
      assert.ok(check({ dateOfBirth }).dateOfBirth, `${dateOfBirth} should be rejected`)
    }
  })

  it('retirement age: whole numbers 1 to 100 only', () => {
    for (const retirementAge of ['1', '60', '100', ' 65 ']) assert.equal(check({ retirementAge }).retirementAge, undefined, retirementAge)
    for (const retirementAge of ['0', '101', '-5', '60.5', '1e2', 'sixty', '60y']) assert.ok(check({ retirementAge }).retirementAge, `"${retirementAge}" should be rejected`)
  })

  it('retirement age must be greater than the current age when a date of birth is given (28 on this date)', () => {
    assert.equal(check({ dateOfBirth: '1998-05-14', retirementAge: '29' }).retirementAge, undefined)
    for (const retirementAge of ['28', '27', '5']) {
      assert.match(check({ dateOfBirth: '1998-05-14', retirementAge }).retirementAge, /greater than your current age \(28\)/)
    }
    assert.equal(check({ dateOfBirth: '1998-12-24', retirementAge: '28' }).retirementAge, undefined, 'still 27 until the birthday')
    assert.ok(check({ dateOfBirth: '1998-12-23', retirementAge: '28' }).retirementAge, 'birthday today makes them 28')
  })

  it('retirement age is not compared when the date of birth is missing or invalid', () => {
    assert.deepEqual(check({ dateOfBirth: '', retirementAge: '20' }), {})
    const errors = check({ dateOfBirth: '2999-01-01', retirementAge: '20' })
    assert.ok(errors.dateOfBirth)
    assert.equal(errors.retirementAge, undefined)
  })

  it('date of birth alone is fine whatever its age', () => {
    assert.deepEqual(check({ dateOfBirth: '1930-01-01' }), {})
  })

  it('monthly capacity: zero and positive amounts with up to 2 decimals; nothing negative or non-numeric', () => {
    for (const monthlyInvestmentCapacity of ['0', '5000', '25000.5', '12345.67', ' 100 ']) assert.equal(check({ monthlyInvestmentCapacity }).monthlyInvestmentCapacity, undefined, monthlyInvestmentCapacity)
    for (const monthlyInvestmentCapacity of ['-1', '-0.01', 'abc', '10.123', '1000000000001', '5,000', 'Infinity']) {
      assert.ok(check({ monthlyInvestmentCapacity }).monthlyInvestmentCapacity, `"${monthlyInvestmentCapacity}" should be rejected`)
    }
  })

  it('the payload sends real values, or null so a cleared field is cleared on the server', () => {
    const filled = formToPayload({ ...validForm, dateOfBirth: '1998-05-14', retirementAge: '60', monthlyInvestmentCapacity: '25000.50' })
    assert.equal(filled.dateOfBirth, '1998-05-14')
    assert.strictEqual(filled.retirementAge, 60)
    assert.strictEqual(filled.monthlyInvestmentCapacity, 25000.5)
    const zero = formToPayload({ ...validForm, monthlyInvestmentCapacity: '0' })
    assert.strictEqual(zero.monthlyInvestmentCapacity, 0, '0 is sent as 0, not as "not provided"')
    const blank = formToPayload({ ...validForm, dateOfBirth: '  ', retirementAge: '', monthlyInvestmentCapacity: '' })
    assert.deepEqual([blank.dateOfBirth, blank.retirementAge, blank.monthlyInvestmentCapacity], [null, null, null])
  })

  it('a saved profile survives a round trip through the form and back into a payload', () => {
    const payload = formToPayload(profileToForm(savedProfile))
    assert.equal(payload.dateOfBirth, '1998-05-14')
    assert.equal(payload.retirementAge, 60)
    assert.equal(payload.monthlyInvestmentCapacity, 25000.5)
    assert.equal(payload.investmentGoal, 'Retirement Planning')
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
