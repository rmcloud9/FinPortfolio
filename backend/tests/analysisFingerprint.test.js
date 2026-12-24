// Unit tests for the analysis fingerprint (utils/analysisFingerprint.js). No database, no network.
//   npm test
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import {
  ANALYSIS_FINGERPRINT_VERSION,
  buildAnalysisFingerprint,
  fingerprintInvestmentFields,
  fingerprintProfileFields,
} from '../utils/analysisFingerprint.js'
import InvestorProfile from '../models/InvestorProfile.js'

const profile = (overrides = {}) => ({
  riskTolerance: 'Moderate',
  riskScore: 5,
  investmentGoal: 'Wealth Creation',
  investmentHorizonYears: 15,
  liquidityNeeds: 'Medium',
  investmentExperience: 'Beginner',
  dateOfBirth: new Date('1999-03-17T00:00:00.000Z'),
  retirementAge: 60,
  monthlyInvestmentCapacity: 20000,
  ...overrides,
})
const investment = (overrides = {}) => ({
  assetName: 'HDFC Bank',
  assetType: 'Stocks',
  investedAmount: 100000,
  currentValue: 150000,
  investmentDate: new Date('2026-01-15T00:00:00.000Z'),
  quantity: 10,
  notes: 'bought on a dip',
  ...overrides,
})
const portfolio = () => [
  investment(),
  investment({ assetName: 'SBI Bond', assetType: 'Bonds', investedAmount: 50000, currentValue: 55000, investmentDate: new Date('2025-06-01T00:00:00.000Z') }),
  investment({ assetName: 'Bank FD', assetType: 'Fixed Deposits', investedAmount: 50000, currentValue: 52500, investmentDate: new Date('2025-11-20T00:00:00.000Z') }),
]
const fp = (p = profile(), i = portfolio()) => buildAnalysisFingerprint(p, i)

describe('a stable fingerprint', () => {
  it('is a 64-character SHA-256 hex string', () => {
    assert.match(fp(), /^[a-f0-9]{64}$/)
  })

  it('is the same for identical inputs, however many times it is calculated', () => {
    assert.equal(fp(), fp())
    assert.equal(fp(profile(), []), fp(profile(), []))
  })

  it('does not depend on the order of the investments', () => {
    const items = portfolio()
    assert.equal(fp(profile(), items), fp(profile(), [...items].reverse()))
    assert.equal(fp(profile(), items), fp(profile(), [items[1], items[2], items[0]]))
  })

  it('does not depend on the order of the profile object\'s keys', () => {
    const reordered = Object.fromEntries(Object.entries(profile()).reverse())
    assert.equal(fp(profile()), fp(reordered))
  })

  it('treats a Mongoose document and the same plain object alike', () => {
    const doc = new InvestorProfile({
      user: new mongoose.Types.ObjectId(),
      investmentGoal: 'Wealth Creation',
      riskAssessmentAnswers: { lossReaction: 'stay_invested', investingPriority: 'balance', comfortableDecline: '10_to_20' },
      riskScore: 5,
      riskTolerance: 'Moderate',
      investmentHorizonYears: 15,
      liquidityNeeds: 'Medium',
      investmentExperience: 'Beginner',
      dateOfBirth: new Date('1999-03-17T00:00:00.000Z'),
      retirementAge: 60,
      monthlyInvestmentCapacity: 20000,
    })
    assert.equal(fp(doc), fp(profile()))
  })

  it('is the same whether dates are Date objects or ISO strings, and ignores the time of day', () => {
    const asStrings = portfolio().map((item) => ({ ...item, investmentDate: item.investmentDate.toISOString() }))
    assert.equal(fp(profile(), asStrings), fp(profile(), portfolio()))
    assert.equal(fp(profile({ dateOfBirth: '1999-03-17' })), fp())
    assert.equal(fp(profile({ dateOfBirth: new Date('1999-03-17T12:30:00.000Z') })), fp())
  })

  it('has a version number that is part of the hash input', () => {
    assert.ok(Number.isInteger(ANALYSIS_FINGERPRINT_VERSION) && ANALYSIS_FINGERPRINT_VERSION >= 1)
  })
})

describe('what invalidates the fingerprint: the profile', () => {
  const changes = {
    riskTolerance: { riskTolerance: 'Aggressive' },
    riskScore: { riskScore: 8 },
    investmentGoal: { investmentGoal: 'Capital Preservation' },
    'investmentHorizonYears (15 -> 16)': { investmentHorizonYears: 16 },
    liquidityNeeds: { liquidityNeeds: 'High' },
    investmentExperience: { investmentExperience: 'Experienced' },
    dateOfBirth: { dateOfBirth: new Date('1999-03-18T00:00:00.000Z') },
    retirementAge: { retirementAge: 62 },
    monthlyInvestmentCapacity: { monthlyInvestmentCapacity: 25000 },
    'removing the date of birth': { dateOfBirth: undefined },
    'removing the retirement age': { retirementAge: undefined },
    'removing the monthly capacity': { monthlyInvestmentCapacity: undefined },
  }
  for (const [name, change] of Object.entries(changes)) {
    it(`${name} changes it`, () => {
      assert.notEqual(fp(profile(change)), fp())
    })
  }

  it('a monthly capacity of 0 is not the same as none', () => {
    assert.notEqual(fp(profile({ monthlyInvestmentCapacity: 0 })), fp(profile({ monthlyInvestmentCapacity: undefined })))
  })
})

describe('what invalidates the fingerprint: the investments', () => {
  it('adding an investment changes it', () => {
    assert.notEqual(fp(profile(), [...portfolio(), investment({ assetType: 'Real Estate' })]), fp())
  })

  it('removing an investment changes it', () => {
    assert.notEqual(fp(profile(), portfolio().slice(1)), fp())
    assert.notEqual(fp(profile(), []), fp())
  })

  it('holding the same investment twice is different from holding it once', () => {
    const once = [investment()]
    assert.notEqual(fp(profile(), [...once, investment()]), fp(profile(), once))
  })

  const edits = {
    assetType: { assetType: 'Mutual Funds' },
    investedAmount: { investedAmount: 100001 },
    currentValue: { currentValue: 150001 },
    investmentDate: { investmentDate: new Date('2026-01-16T00:00:00.000Z') },
  }
  for (const [name, edit] of Object.entries(edits)) {
    it(`editing an investment's ${name} changes it`, () => {
      const items = portfolio()
      items[0] = { ...items[0], ...edit }
      assert.notEqual(fp(profile(), items), fp())
    })
  }

  it('swapping the values of two investments (not just reordering them) changes it', () => {
    const [a, b, c] = portfolio()
    const swapped = [{ ...a, assetType: b.assetType }, { ...b, assetType: a.assetType }, c]
    assert.notEqual(fp(profile(), swapped), fp())
  })

  it('a missing or non-numeric current value counts as "no current value", whatever it looks like', () => {
    const base = (currentValue) => fp(profile(), [investment({ currentValue })])
    assert.equal(base(undefined), base(null))
    assert.equal(base(Number.NaN), base(null))
    assert.notEqual(base(0), base(null))
  })
})

describe('what must NOT invalidate the fingerprint', () => {
  it('database ids and createdAt / updatedAt / __v on the profile and on investments', () => {
    const noisyProfile = profile({ _id: new mongoose.Types.ObjectId(), user: new mongoose.Types.ObjectId(), createdAt: new Date(), updatedAt: new Date(), __v: 3 })
    const noisyItems = portfolio().map((item, index) => ({ ...item, _id: new mongoose.Types.ObjectId(), user: new mongoose.Types.ObjectId(), createdAt: new Date(2020, index), updatedAt: new Date(), __v: index }))
    assert.equal(fp(noisyProfile, noisyItems), fp())
  })

  it('an investment\'s name, quantity and notes (the AI is never sent them)', () => {
    const items = portfolio().map((item) => ({ ...item, assetName: 'Renamed', quantity: 999, notes: 'something else entirely' }))
    assert.equal(fp(profile(), items), fp())
    const bare = portfolio().map(({ assetName, quantity, notes, ...rest }) => rest)
    assert.equal(fp(profile(), bare), fp())
  })

  it('the raw risk answers (only the score and tolerance calculated from them reach the analysis)', () => {
    const answers = { lossReaction: 'sell_everything', investingPriority: 'safety', comfortableDecline: 'none' }
    assert.equal(fp(profile({ riskAssessmentAnswers: answers })), fp())
  })

  it('no unknown field changes the result: only the documented fields are read', () => {
    assert.equal(fp(profile({ somethingNew: 'x' }), portfolio().map((item) => ({ ...item, extra: 1 }))), fp())
    assert.deepEqual(Object.keys(fingerprintProfileFields(profile())), [
      'riskTolerance', 'riskScore', 'investmentGoal', 'investmentHorizonYears', 'liquidityNeeds',
      'investmentExperience', 'dateOfBirth', 'retirementAge', 'monthlyInvestmentCapacity',
    ])
    assert.equal(fingerprintInvestmentFields(portfolio()).length, 3)
    assert.deepEqual(Object.keys(JSON.parse(fingerprintInvestmentFields(portfolio())[0])), ['assetType', 'investedAmount', 'currentValue', 'investmentDate'])
  })
})

describe('privacy: the fingerprint is a one-way hash', () => {
  it('contains none of the readable inputs', () => {
    const value = fp()
    for (const text of ['Moderate', 'Wealth', '1999', '150000', 'Stocks']) assert.ok(!value.includes(text))
  })
})
