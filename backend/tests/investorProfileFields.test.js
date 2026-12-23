// Tests for the three optional investor-profile fields (date of birth, retirement age, monthly investment
// capacity). They need NO database: they call the validator, the age helper and the schema directly.
//
// Run with:  node --test tests/investorProfileFields.test.js
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import InvestorProfile from '../models/InvestorProfile.js'
import { validateInvestorProfileInput } from '../utils/validators.js'
import { calculateAge } from '../utils/age.js'

// A fixed "today" so the tests give the same answer on every day: 23 Dec 2026
const NOW = new Date('2026-12-23T10:00:00Z')

const core = (overrides = {}) => ({
  investmentGoal: 'Wealth Creation',
  riskAssessmentAnswers: { lossReaction: 'stay_invested', investingPriority: 'balance', comfortableDecline: '5_to_10' },
  investmentHorizonYears: 10,
  liquidityNeeds: 'Medium',
  investmentExperience: 'Beginner',
  ...overrides,
})
const validate = (overrides, options = {}) => validateInvestorProfileInput(core(overrides), { now: NOW, ...options })

describe('calculateAge', () => {
  it('counts completed years and respects the birthday', () => {
    assert.equal(calculateAge('1998-12-23', NOW), 28) // birthday is today
    assert.equal(calculateAge('1998-12-24', NOW), 27) // birthday is tomorrow
    assert.equal(calculateAge('1998-01-01', NOW), 28)
    assert.equal(calculateAge('2026-12-22', NOW), 0)
  })
  it('handles 29 February birthdays', () => {
    assert.equal(calculateAge('2000-02-29', new Date('2026-02-28T00:00:00Z')), 25)
    assert.equal(calculateAge('2000-02-29', new Date('2026-03-01T00:00:00Z')), 26)
  })
  it('accepts a Date object as well as a string', () => {
    assert.equal(calculateAge(new Date('1990-06-15T00:00:00Z'), NOW), 36)
  })
})

describe('optional fields are optional', () => {
  it('a body without the three fields is still valid and changes nothing about them', () => {
    const { errors, values, unset } = validate({})
    assert.deepEqual(errors, {})
    assert.ok(!('dateOfBirth' in values) && !('retirementAge' in values) && !('monthlyInvestmentCapacity' in values))
    assert.deepEqual(unset, [])
  })
  it('null (or an empty string) clears a field instead of failing', () => {
    const { errors, values, unset } = validate({ dateOfBirth: null, retirementAge: '', monthlyInvestmentCapacity: null })
    assert.deepEqual(errors, {})
    assert.deepEqual(values.dateOfBirth, undefined)
    assert.deepEqual(unset.sort(), ['dateOfBirth', 'monthlyInvestmentCapacity', 'retirementAge'])
  })
  it('existing required-field validation is unchanged (still seven required fields)', () => {
    const { errors } = validateInvestorProfileInput({}, { now: NOW })
    assert.equal(Object.keys(errors).length, 7)
  })
})

describe('date of birth', () => {
  it('accepts a real date in the past and stores it as midnight UTC', () => {
    const { errors, values } = validate({ dateOfBirth: '1998-05-14' })
    assert.deepEqual(errors, {})
    assert.equal(values.dateOfBirth.toISOString(), '1998-05-14T00:00:00.000Z')
  })
  it('accepts yesterday and the 1900 limit', () => {
    assert.deepEqual(validate({ dateOfBirth: '2026-12-22' }).errors, {})
    assert.deepEqual(validate({ dateOfBirth: '1900-01-01' }).errors, {})
  })
  it('rejects today, the future, dates before 1900, impossible dates and wrong formats/types', () => {
    for (const dateOfBirth of ['2026-12-23', '2026-12-24', '2099-01-01', '1899-12-31', '2026-02-30', '2001-13-01', '14-05-1998', '1998/05/14', '1998-5-4', 'yesterday', 19980514, true, {}, [], { $gt: '' }]) {
      assert.ok(validate({ dateOfBirth }).errors.dateOfBirth, `${JSON.stringify(dateOfBirth)} should be rejected`)
    }
  })
})

describe('retirement age', () => {
  it('accepts whole numbers from 1 to 100 when there is no date of birth to compare with', () => {
    for (const retirementAge of [1, 40, 60, 100]) assert.deepEqual(validate({ retirementAge }).errors, {}, String(retirementAge))
  })
  it('rejects anything else (maximum is 100)', () => {
    for (const retirementAge of [0, -5, 101, 150, 60.5, '60', NaN, Infinity, true, {}, []]) {
      assert.ok(validate({ retirementAge }).errors.retirementAge, `${JSON.stringify(retirementAge)} should be rejected`)
    }
  })
  it('must be greater than the current age when a date of birth is given (age 28 on this date)', () => {
    assert.deepEqual(validate({ dateOfBirth: '1998-05-14', retirementAge: 29 }).errors, {})
    assert.deepEqual(validate({ dateOfBirth: '1998-05-14', retirementAge: 60 }).errors, {})
    for (const retirementAge of [28, 27, 10]) {
      const { errors } = validate({ dateOfBirth: '1998-05-14', retirementAge })
      assert.match(errors.retirementAge, /greater than your current age \(28\)/, String(retirementAge))
    }
  })
  it('uses the exact birthday: one day before the birthday the person is still 27', () => {
    assert.deepEqual(validate({ dateOfBirth: '1998-12-24', retirementAge: 28 }).errors, {})
    assert.ok(validate({ dateOfBirth: '1998-12-23', retirementAge: 28 }).errors.retirementAge)
  })
  it('skips the comparison when the date of birth is missing, cleared or itself invalid', () => {
    assert.deepEqual(validate({ retirementAge: 30 }).errors, {})
    assert.deepEqual(validate({ dateOfBirth: null, retirementAge: 30 }).errors, {})
    const bad = validate({ dateOfBirth: '2099-01-01', retirementAge: 30 }).errors
    assert.ok(bad.dateOfBirth)
    assert.equal(bad.retirementAge, undefined, 'only the date of birth is blamed')
  })
  it('skips the comparison when retirement age is missing or cleared', () => {
    assert.deepEqual(validate({ dateOfBirth: '1950-01-01' }).errors, {})
    assert.deepEqual(validate({ dateOfBirth: '1950-01-01', retirementAge: null }).errors, {})
  })
})

describe('retirement age against a SAVED date of birth / retirement age', () => {
  const saved = { dateOfBirth: new Date('1998-05-14T00:00:00Z'), retirementAge: 60 }

  it('checks a new retirement age against the saved date of birth', () => {
    assert.ok(validate({ retirementAge: 25 }, { existing: saved }).errors.retirementAge)
    assert.deepEqual(validate({ retirementAge: 55 }, { existing: saved }).errors, {})
  })
  it('checks a new date of birth against the saved retirement age', () => {
    const { errors } = validate({ dateOfBirth: '1950-01-01' }, { existing: saved }) // age 76 > saved 60
    assert.match(errors.retirementAge, /saved retirement age \(60\).*current age \(76\)/)
    assert.deepEqual(validate({ dateOfBirth: '1990-01-01' }, { existing: saved }).errors, {})
  })
  it('clearing the date of birth removes the constraint', () => {
    assert.deepEqual(validate({ dateOfBirth: null, retirementAge: 20 }, { existing: saved }).errors, {})
  })
  it('a body that sends neither field leaves the saved pair alone', () => {
    assert.deepEqual(validate({}, { existing: saved }).errors, {})
  })
})

describe('monthly investment capacity', () => {
  it('accepts zero and non-negative numbers with up to 2 decimals', () => {
    for (const monthlyInvestmentCapacity of [0, 1, 5000, 25000.5, 12345.67, 1_000_000_000_000]) {
      const { errors, values } = validate({ monthlyInvestmentCapacity })
      assert.deepEqual(errors, {}, String(monthlyInvestmentCapacity))
      assert.equal(values.monthlyInvestmentCapacity, monthlyInvestmentCapacity)
    }
  })
  it('rejects negative, non-numeric, too many decimals and too large values', () => {
    for (const monthlyInvestmentCapacity of [-1, -0.01, '5000', 'abc', NaN, Infinity, 10.123, 1_000_000_000_001, true, {}, []]) {
      assert.ok(validate({ monthlyInvestmentCapacity }).errors.monthlyInvestmentCapacity, `${JSON.stringify(monthlyInvestmentCapacity)} should be rejected`)
    }
  })
})

describe('ignores everything it does not know', () => {
  it('never takes the risk score, owner or id from the request', () => {
    const { values } = validate({ riskScore: 8, riskTolerance: 'Aggressive', user: 'x', _id: 'y', age: 40 })
    for (const key of ['riskScore', 'riskTolerance', 'user', '_id', 'age']) assert.ok(!(key in values), key)
  })
})

describe('InvestorProfile schema', () => {
  const baseDoc = () => ({
    user: '507f1f77bcf86cd799439011',
    ...core(),
    riskScore: 4,
    riskTolerance: 'Moderate',
  })

  it('a profile WITHOUT the new fields (an old profile) is still valid and shows them as null', async () => {
    const doc = new InvestorProfile(baseDoc())
    await doc.validate()
    const json = doc.toJSON()
    assert.equal(json.dateOfBirth, null)
    assert.equal(json.retirementAge, null)
    assert.equal(json.monthlyInvestmentCapacity, null)
  })
  it('a profile WITH the new fields is valid and keeps them', async () => {
    const doc = new InvestorProfile({ ...baseDoc(), dateOfBirth: new Date('1998-05-14T00:00:00Z'), retirementAge: 60, monthlyInvestmentCapacity: 15000 })
    await doc.validate()
    assert.equal(doc.toJSON().retirementAge, 60)
    assert.equal(doc.toJSON().monthlyInvestmentCapacity, 15000)
  })
  it('the schema itself refuses bad values (a second line of defence)', async () => {
    const bad = [
      { dateOfBirth: new Date('2999-01-01T00:00:00Z') },
      { dateOfBirth: new Date('1800-01-01T00:00:00Z') },
      { retirementAge: 101 },
      { retirementAge: 0 },
      { retirementAge: 60.5 },
      { monthlyInvestmentCapacity: -1 },
    ]
    for (const extra of bad) {
      await assert.rejects(new InvestorProfile({ ...baseDoc(), ...extra }).validate(), `${JSON.stringify(extra)} should be refused`)
    }
  })
})
