// Automated API tests: they start the real Express app and talk to a REAL MongoDB database.
//
// Run them with:   npm test   (after adding TEST_MONGO_URI=...finportfolio_test... to backend/.env)
//
// SAFETY: the database name in TEST_MONGO_URI must end with "_test". The tests refuse to run
// otherwise, so they can never touch your real data. They only create and delete users with an
// e-mail ending in @finportfolio-test.example.
import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import dotenv from 'dotenv'

dotenv.config({ quiet: true }) // lets you keep TEST_MONGO_URI in backend/.env

if (!process.env.TEST_MONGO_URI) {
  throw new Error(
    'Set TEST_MONGO_URI to a database whose name ends in "_test" (for example .../finportfolio_test) before running the tests.'
  )
}

// These must be set BEFORE the app is imported, because config/env.js reads them at import time
process.env.MONGO_URI = process.env.TEST_MONGO_URI // overrides the real MONGO_URI from .env
process.env.JWT_SECRET = `test-only-secret-${'x'.repeat(40)}` // tests never use your real secret
process.env.NODE_ENV = 'test'

const { default: mongoose } = await import('mongoose')
const { default: app } = await import('../app.js')
const { connectDB } = await import('../config/db.js')
const { default: User } = await import('../models/User.js')
const { default: Investment } = await import('../models/Investment.js')
const { default: InvestorProfile } = await import('../models/InvestorProfile.js')

const TEST_EMAIL_DOMAIN = '@finportfolio-test.example'
let server
let baseUrl

async function request(method, path, { body, cookie } = {}) {
  const response = await fetch(`${baseUrl}/api${path}`, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const json = await response.json().catch(() => null)
  const setCookie = response.headers.getSetCookie().find((c) => c.startsWith('finportfolio_token='))
  return { status: response.status, body: json, setCookie, cookie: setCookie?.split(';')[0] }
}

async function registerTestUser(label) {
  const email = `${label}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}${TEST_EMAIL_DOMAIN}`
  const result = await request('POST', '/auth/register', { body: { name: `Test ${label}`, email, password: 'Passw0rd123' } })
  assert.equal(result.status, 201)
  return { cookie: result.cookie, email, id: result.body.user.id }
}

async function removeTestData() {
  const users = await User.find({ email: new RegExp(`${TEST_EMAIL_DOMAIN.replace('.', '\\.')}$`) })
  await Investment.deleteMany({ user: { $in: users.map((u) => u._id) } })
  await InvestorProfile.deleteMany({ user: { $in: users.map((u) => u._id) } })
  await User.deleteMany({ _id: { $in: users.map((u) => u._id) } })
}

const validInvestment = {
  assetName: 'HDFC Bank',
  assetType: 'Stocks',
  investedAmount: 100000,
  currentValue: 125000.5,
  investmentDate: '2026-01-15',
  quantity: 50,
  notes: 'Long-term holding',
}

let guardPassed = false

before(async () => {
  await connectDB()

  // Safety guard: never run (and never delete anything) unless this is clearly a test database
  if (!mongoose.connection.name.endsWith('_test')) {
    const name = mongoose.connection.name
    await mongoose.disconnect()
    throw new Error(`Refusing to run: database "${name}" does not end in "_test".`)
  }
  guardPassed = true

  await removeTestData()
  server = app.listen(0)
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  if (!guardPassed) return
  await removeTestData()
  await new Promise((resolve) => server.close(resolve))
  await mongoose.disconnect()
})

describe('authentication', () => {
  it('registers, logs in, returns the current user and logs out', async () => {
    const email = `auth.${Date.now()}${TEST_EMAIL_DOMAIN}`

    const registered = await request('POST', '/auth/register', { body: { name: 'Auth Tester', email, password: 'Passw0rd123' } })
    assert.equal(registered.status, 201)
    assert.ok(!('password' in registered.body.user))
    assert.match(registered.setCookie, /HttpOnly/)

    const stored = await User.findOne({ email }).select('+password')
    assert.match(stored.password, /^\$2[aby]\$12\$/, 'password must be stored as a bcrypt hash')

    const duplicate = await request('POST', '/auth/register', { body: { name: 'Again', email: email.toUpperCase(), password: 'Passw0rd123' } })
    assert.equal(duplicate.status, 409)

    const wrong = await request('POST', '/auth/login', { body: { email, password: 'WrongPass1' } })
    assert.equal(wrong.status, 401)

    const login = await request('POST', '/auth/login', { body: { email, password: 'Passw0rd123' } })
    assert.equal(login.status, 200)

    assert.equal((await request('GET', '/auth/me')).status, 401)
    const me = await request('GET', '/auth/me', { cookie: login.cookie })
    assert.equal(me.status, 200)
    assert.equal(me.body.user.email, email)

    const logout = await request('POST', '/auth/logout', { cookie: login.cookie })
    assert.equal(logout.status, 200)
    assert.match(logout.setCookie, /Expires=Thu, 01 Jan 1970/)
  })
})

describe('investments API', () => {
  let alice
  let bob
  let aliceInvestmentId

  before(async () => {
    alice = await registerTestUser('alice')
    bob = await registerTestUser('bob')
  })

  it('returns 401 for every investment endpoint without logging in', async () => {
    const fakeId = '6b1c8e749a61c00e685f3657'
    const calls = [
      ['GET', '/investments'],
      ['POST', '/investments'],
      ['GET', `/investments/${fakeId}`],
      ['PATCH', `/investments/${fakeId}`],
      ['DELETE', `/investments/${fakeId}`],
    ]
    for (const [method, path] of calls) {
      const result = await request(method, path, { body: method === 'POST' || method === 'PATCH' ? {} : undefined })
      assert.equal(result.status, 401, `${method} ${path} should be 401`)
    }
  })

  it('returns an empty list for a new user', async () => {
    const result = await request('GET', '/investments', { cookie: alice.cookie })
    assert.equal(result.status, 200)
    assert.deepEqual(result.body.investments, [])
  })

  it('creates an investment owned by the logged-in user, ignoring any "user" sent by the client', async () => {
    const result = await request('POST', '/investments', {
      cookie: alice.cookie,
      body: { ...validInvestment, assetName: '  HDFC Bank  ', user: bob.id, _id: '000000000000000000000000' },
    })
    assert.equal(result.status, 201)
    const { investment } = result.body
    assert.equal(investment.assetName, 'HDFC Bank')
    assert.equal(investment.currentValue, 125000.5)
    assert.ok(investment.createdAt && investment.updatedAt)
    assert.ok(!('user' in investment))
    aliceInvestmentId = investment.id

    const inDb = await Investment.findById(aliceInvestmentId)
    assert.equal(String(inDb.user), alice.id, 'owner must come from the session')
    assert.notEqual(String(inDb._id), '000000000000000000000000')
  })

  it('rejects invalid input with field errors', async () => {
    const bad = (overrides) => request('POST', '/investments', { cookie: alice.cookie, body: { ...validInvestment, ...overrides } })
    const cases = [
      [{ assetName: '' }, 'assetName'],
      [{ assetName: { $gt: '' } }, 'assetName'],
      [{ assetName: 'x'.repeat(101) }, 'assetName'],
      [{ assetType: 'Gold' }, 'assetType'],
      [{ assetType: undefined }, 'assetType'],
      [{ investedAmount: 0 }, 'investedAmount'],
      [{ investedAmount: -5 }, 'investedAmount'],
      [{ investedAmount: '5000' }, 'investedAmount'],
      [{ investedAmount: 10.123 }, 'investedAmount'],
      [{ investedAmount: 1e15 }, 'investedAmount'],
      [{ currentValue: -1 }, 'currentValue'],
      [{ currentValue: null }, 'currentValue'],
      [{ investmentDate: '2026-02-30' }, 'investmentDate'],
      [{ investmentDate: '15/01/2026' }, 'investmentDate'],
      [{ investmentDate: '2999-01-01' }, 'investmentDate'],
      [{ quantity: -3 }, 'quantity'],
      [{ quantity: 'ten' }, 'quantity'],
      [{ notes: 'n'.repeat(501) }, 'notes'],
    ]
    for (const [overrides, field] of cases) {
      const result = await bad(overrides)
      assert.equal(result.status, 400, JSON.stringify(overrides))
      assert.ok(result.body.errors[field], `expected an error on ${field} for ${JSON.stringify(overrides)}`)
    }

    const empty = await request('POST', '/investments', { cookie: alice.cookie, body: {} })
    assert.equal(empty.status, 400)
    assert.equal(Object.keys(empty.body.errors).length, 5, 'five required fields')
    assert.equal(await Investment.countDocuments({ user: alice.id }), 1, 'nothing invalid may be saved')
  })

  it('accepts zero current value, no quantity and no notes; accepts all five asset types', async () => {
    const types = ['Bonds', 'Mutual Funds', 'Fixed Deposits', 'Real Estate']
    for (const assetType of types) {
      const result = await request('POST', '/investments', {
        cookie: alice.cookie,
        body: { assetName: `${assetType} holding`, assetType, investedAmount: 50000, currentValue: 0, investmentDate: '2025-06-01' },
      })
      assert.equal(result.status, 201, assetType)
      assert.ok(!('quantity' in result.body.investment))
    }
  })

  it('lists only the logged-in user\'s investments, newest investment date first', async () => {
    const list = await request('GET', '/investments', { cookie: alice.cookie })
    assert.equal(list.status, 200)
    assert.equal(list.body.investments.length, 5)
    const dates = list.body.investments.map((i) => i.investmentDate)
    assert.deepEqual(dates, [...dates].sort().reverse())

    const bobList = await request('GET', '/investments', { cookie: bob.cookie })
    assert.deepEqual(bobList.body.investments, [])
  })

  it('gets one investment, and handles bad ids and missing records', async () => {
    const one = await request('GET', `/investments/${aliceInvestmentId}`, { cookie: alice.cookie })
    assert.equal(one.status, 200)
    assert.equal(one.body.investment.assetName, 'HDFC Bank')

    assert.equal((await request('GET', '/investments/not-an-id', { cookie: alice.cookie })).status, 400)
    assert.equal((await request('GET', '/investments/123456789012', { cookie: alice.cookie })).status, 400)
    assert.equal((await request('GET', '/investments/6b1c8e749a61c00e685f3657', { cookie: alice.cookie })).status, 404)
  })

  it('does not let another user read, edit or delete an investment (404, data unchanged)', async () => {
    const path = `/investments/${aliceInvestmentId}`
    assert.equal((await request('GET', path, { cookie: bob.cookie })).status, 404)
    assert.equal((await request('PATCH', path, { cookie: bob.cookie, body: { currentValue: 1 } })).status, 404)
    assert.equal((await request('DELETE', path, { cookie: bob.cookie })).status, 404)

    const untouched = await Investment.findById(aliceInvestmentId)
    assert.ok(untouched, 'still exists')
    assert.equal(untouched.currentValue, 125000.5, 'still unchanged')
    assert.equal(String(untouched.user), alice.id)
  })

  it('updates only the fields sent, ignores "user", and can clear optional fields', async () => {
    const path = `/investments/${aliceInvestmentId}`
    const before = await Investment.findById(aliceInvestmentId)

    const patched = await request('PATCH', path, { cookie: alice.cookie, body: { currentValue: 130000, user: bob.id, notes: null } })
    assert.equal(patched.status, 200)
    assert.equal(patched.body.investment.currentValue, 130000)
    assert.equal(patched.body.investment.assetName, 'HDFC Bank', 'untouched fields stay')
    assert.ok(!('notes' in patched.body.investment), 'notes cleared')

    const after = await Investment.findById(aliceInvestmentId)
    assert.equal(String(after.user), alice.id, 'owner cannot be changed through PATCH')
    assert.ok(after.updatedAt > before.updatedAt)

    assert.equal((await request('PATCH', path, { cookie: alice.cookie, body: {} })).status, 400)
    assert.equal((await request('PATCH', path, { cookie: alice.cookie, body: { user: bob.id } })).status, 400)
    const invalid = await request('PATCH', path, { cookie: alice.cookie, body: { currentValue: -10 } })
    assert.equal(invalid.status, 400)
    assert.ok(invalid.body.errors.currentValue)
    assert.equal((await Investment.findById(aliceInvestmentId)).currentValue, 130000)
  })

  it('deletes an own investment and then it is gone', async () => {
    const path = `/investments/${aliceInvestmentId}`
    const deleted = await request('DELETE', path, { cookie: alice.cookie })
    assert.equal(deleted.status, 200)
    assert.equal(await Investment.findById(aliceInvestmentId), null)
    assert.equal((await request('GET', path, { cookie: alice.cookie })).status, 404)
    assert.equal((await request('DELETE', path, { cookie: alice.cookie })).status, 404)
  })

  it('stops a user from storing more than 500 investments', async () => {
    const docs = Array.from({ length: 496 }, (_, i) => ({
      user: bob.id, assetName: `Bulk ${i}`, assetType: 'Bonds', investedAmount: 1, currentValue: 1, investmentDate: new Date('2025-01-01'),
    }))
    await Investment.insertMany(docs)
    assert.equal((await request('POST', '/investments', { cookie: bob.cookie, body: validInvestment })).status, 201) // 497th
    for (let i = 0; i < 3; i++) await request('POST', '/investments', { cookie: bob.cookie, body: validInvestment }) // 498-500
    const overLimit = await request('POST', '/investments', { cookie: bob.cookie, body: validInvestment })
    assert.equal(overLimit.status, 400)
    assert.match(overLimit.body.message, /up to 500/)
  })
})

describe('investor profile API', () => {
  let alice
  let bob

  const profileBody = (overrides = {}) => ({
    investmentGoal: 'Wealth Creation',
    riskAssessmentAnswers: { lossReaction: 'stay_invested', investingPriority: 'balance', comfortableDecline: '5_to_10' }, // 2 + 1 + 1 = 4
    investmentHorizonYears: 10,
    liquidityNeeds: 'Medium',
    investmentExperience: 'Beginner',
    ...overrides,
  })
  const answers = (lossReaction, investingPriority, comfortableDecline) => ({ lossReaction, investingPriority, comfortableDecline })

  before(async () => {
    alice = await registerTestUser('profilealice')
    bob = await registerTestUser('profilebob')
  })

  it('returns 401 for both endpoints without logging in', async () => {
    assert.equal((await request('GET', '/investor-profile')).status, 401)
    assert.equal((await request('PUT', '/investor-profile', { body: profileBody() })).status, 401)
  })

  it('answers clearly when no profile exists yet (200 with profile: null)', async () => {
    const result = await request('GET', '/investor-profile', { cookie: alice.cookie })
    assert.equal(result.status, 200)
    assert.deepEqual(result.body, { profile: null })
  })

  it('creates a profile (201), calculating score and category on the server', async () => {
    const result = await request('PUT', '/investor-profile', { cookie: alice.cookie, body: profileBody() })
    assert.equal(result.status, 201)
    const { profile } = result.body
    assert.equal(profile.investmentGoal, 'Wealth Creation')
    assert.deepEqual(profile.riskAssessmentAnswers, { lossReaction: 'stay_invested', investingPriority: 'balance', comfortableDecline: '5_to_10' })
    assert.equal(profile.riskScore, 4)
    assert.equal(profile.riskTolerance, 'Moderate')
    assert.equal(profile.investmentHorizonYears, 10)
    assert.equal(profile.liquidityNeeds, 'Medium')
    assert.equal(profile.investmentExperience, 'Beginner')
    assert.ok(profile.id && profile.createdAt && profile.updatedAt)
    for (const hidden of ['user', '_id', '__v']) assert.ok(!(hidden in profile), `${hidden} must not be exposed`)

    const inDb = await InvestorProfile.findOne({ user: alice.id })
    assert.equal(String(inDb.user), alice.id, 'owner comes from the session')
    assert.equal(await InvestorProfile.countDocuments({ user: alice.id }), 1)
  })

  it('returns the saved profile on GET', async () => {
    const result = await request('GET', '/investor-profile', { cookie: alice.cookie })
    assert.equal(result.status, 200)
    assert.equal(result.body.profile.riskScore, 4)
    assert.equal(result.body.profile.investmentGoal, 'Wealth Creation')
  })

  it('ignores a score, category or owner sent by the client', async () => {
    const result = await request('PUT', '/investor-profile', {
      cookie: alice.cookie,
      body: {
        ...profileBody({ riskAssessmentAnswers: answers('sell_all', 'protect_capital', 'under_5') }),
        riskScore: 8,
        riskTolerance: 'Aggressive',
        user: bob.id,
        _id: '000000000000000000000000',
        createdAt: '2000-01-01',
      },
    })
    assert.equal(result.status, 200)
    assert.equal(result.body.profile.riskScore, 0)
    assert.equal(result.body.profile.riskTolerance, 'Conservative')

    const inDb = await InvestorProfile.findOne({ user: alice.id })
    assert.equal(String(inDb.user), alice.id)
    assert.notEqual(inDb.createdAt.getFullYear(), 2000)
    assert.equal(await InvestorProfile.countDocuments({ user: bob.id }), 0, 'nothing was written for the other user')
  })

  it('classifies every score range correctly when the assessment is retaken', async () => {
    const cases = [
      [answers('sell_all', 'protect_capital', 'under_5'), 0, 'Conservative'],
      [answers('stay_invested', 'protect_capital', 'under_5'), 2, 'Conservative'],
      [answers('stay_invested', 'balance', 'under_5'), 3, 'Moderate'],
      [answers('invest_more', 'balance', '5_to_10'), 5, 'Moderate'],
      [answers('stay_invested', 'long_term_growth', '10_to_20'), 6, 'Aggressive'],
      [answers('invest_more', 'long_term_growth', 'over_20'), 8, 'Aggressive'],
    ]
    for (const [riskAssessmentAnswers, score, tolerance] of cases) {
      const result = await request('PUT', '/investor-profile', { cookie: alice.cookie, body: profileBody({ riskAssessmentAnswers }) })
      assert.equal(result.status, 200)
      assert.equal(result.body.profile.riskScore, score, `${tolerance} case`)
      assert.equal(result.body.profile.riskTolerance, tolerance)
      assert.deepEqual(result.body.profile.riskAssessmentAnswers, riskAssessmentAnswers, 'the saved answers are replaced')
    }
    assert.equal(await InvestorProfile.countDocuments({ user: alice.id }), 1, 'still a single profile')
  })

  it('updates an existing profile (200): same document, new values, newer updatedAt', async () => {
    const before = await InvestorProfile.findOne({ user: alice.id })
    await new Promise((resolve) => setTimeout(resolve, 15))
    const result = await request('PUT', '/investor-profile', {
      cookie: alice.cookie,
      body: profileBody({ investmentGoal: 'Retirement Planning', investmentHorizonYears: 25, liquidityNeeds: 'Low', investmentExperience: 'Experienced' }),
    })
    assert.equal(result.status, 200)
    assert.equal(result.body.profile.id, String(before._id), 'same document')
    assert.equal(result.body.profile.investmentGoal, 'Retirement Planning')
    assert.equal(result.body.profile.investmentHorizonYears, 25)
    const after = await InvestorProfile.findOne({ user: alice.id })
    assert.equal(after.createdAt.getTime(), before.createdAt.getTime(), 'createdAt does not change')
    assert.ok(after.updatedAt > before.updatedAt)
  })

  it('rejects every missing or invalid field and saves nothing', async () => {
    const before = await InvestorProfile.findOne({ user: alice.id })
    const goodAnswers = answers('stay_invested', 'balance', '5_to_10')
    const cases = [
      [{ investmentGoal: undefined }, 'investmentGoal'],
      [{ investmentGoal: 'Get rich quick' }, 'investmentGoal'],
      [{ investmentGoal: { $ne: null } }, 'investmentGoal'],
      [{ riskAssessmentAnswers: undefined }, 'lossReaction'],
      [{ riskAssessmentAnswers: 'stay_invested' }, 'lossReaction'],
      [{ riskAssessmentAnswers: ['a', 'b', 'c'] }, 'investingPriority'],
      [{ riskAssessmentAnswers: { ...goodAnswers, lossReaction: undefined } }, 'lossReaction'],
      [{ riskAssessmentAnswers: { ...goodAnswers, lossReaction: 'panic' } }, 'lossReaction'],
      [{ riskAssessmentAnswers: { ...goodAnswers, investingPriority: 'stay_invested' } }, 'investingPriority'],
      [{ riskAssessmentAnswers: { ...goodAnswers, comfortableDecline: 3 } }, 'comfortableDecline'],
      [{ riskAssessmentAnswers: { ...goodAnswers, comfortableDecline: '__proto__' } }, 'comfortableDecline'],
      [{ investmentHorizonYears: undefined }, 'investmentHorizonYears'],
      [{ investmentHorizonYears: 0 }, 'investmentHorizonYears'],
      [{ investmentHorizonYears: 51 }, 'investmentHorizonYears'],
      [{ investmentHorizonYears: -5 }, 'investmentHorizonYears'],
      [{ investmentHorizonYears: 5.5 }, 'investmentHorizonYears'],
      [{ investmentHorizonYears: '10' }, 'investmentHorizonYears'],
      [{ investmentHorizonYears: null }, 'investmentHorizonYears'],
      [{ liquidityNeeds: 'Extreme' }, 'liquidityNeeds'],
      [{ liquidityNeeds: undefined }, 'liquidityNeeds'],
      [{ investmentExperience: 'Expert' }, 'investmentExperience'],
      [{ investmentExperience: undefined }, 'investmentExperience'],
    ]
    for (const [overrides, field] of cases) {
      const result = await request('PUT', '/investor-profile', { cookie: alice.cookie, body: profileBody(overrides) })
      assert.equal(result.status, 400, JSON.stringify(overrides))
      assert.ok(result.body.errors[field], `expected an error on ${field} for ${JSON.stringify(overrides)}`)
    }

    const empty = await request('PUT', '/investor-profile', { cookie: alice.cookie, body: {} })
    assert.equal(empty.status, 400)
    assert.equal(Object.keys(empty.body.errors).length, 7, 'seven fields are required')

    const unchanged = await InvestorProfile.findOne({ user: alice.id })
    assert.equal(unchanged.updatedAt.getTime(), before.updatedAt.getTime(), 'invalid requests change nothing')
  })

  it('accepts the horizon limits 1 and 50', async () => {
    for (const years of [1, 50]) {
      const result = await request('PUT', '/investor-profile', { cookie: alice.cookie, body: profileBody({ investmentHorizonYears: years }) })
      assert.equal(result.status, 200, `${years} years`)
      assert.equal(result.body.profile.investmentHorizonYears, years)
    }
  })

  it('keeps every user\'s profile separate and private', async () => {
    const bobBefore = await request('GET', '/investor-profile', { cookie: bob.cookie })
    assert.deepEqual(bobBefore.body, { profile: null }, 'bob cannot see alice\'s profile')

    const bobSaved = await request('PUT', '/investor-profile', {
      cookie: bob.cookie,
      body: { ...profileBody({ investmentGoal: 'Regular Income', investmentHorizonYears: 3 }), user: alice.id },
    })
    assert.equal(bobSaved.status, 201)
    assert.equal(await InvestorProfile.countDocuments({ user: bob.id }), 1)
    assert.equal(await InvestorProfile.countDocuments({ user: alice.id }), 1)

    const aliceNow = await request('GET', '/investor-profile', { cookie: alice.cookie })
    assert.notEqual(aliceNow.body.profile.investmentGoal, 'Regular Income', 'alice\'s profile was not touched by bob')
    const bobNow = await request('GET', '/investor-profile', { cookie: bob.cookie })
    assert.equal(bobNow.body.profile.investmentGoal, 'Regular Income')
    assert.equal(bobNow.body.profile.investmentHorizonYears, 3)
  })

  it('never creates a duplicate, even for simultaneous requests or direct inserts', async () => {
    const carol = await registerTestUser('profilecarol')
    const [one, two] = await Promise.all([
      request('PUT', '/investor-profile', { cookie: carol.cookie, body: profileBody() }),
      request('PUT', '/investor-profile', { cookie: carol.cookie, body: profileBody({ investmentGoal: 'Regular Income' }) }),
    ])
    assert.ok([200, 201].includes(one.status) && [200, 201].includes(two.status), `${one.status}, ${two.status}`)
    assert.equal(await InvestorProfile.countDocuments({ user: carol.id }), 1)

    await assert.rejects(
      InvestorProfile.create({
        user: carol.id, investmentGoal: 'Wealth Creation',
        riskAssessmentAnswers: answers('sell_all', 'protect_capital', 'under_5'), riskScore: 0, riskTolerance: 'Conservative',
        investmentHorizonYears: 5, liquidityNeeds: 'High', investmentExperience: 'Beginner',
      }),
      (error) => error.code === 11000
    )
    const indexes = await InvestorProfile.collection.indexes()
    assert.ok(indexes.some((index) => index.key.user === 1 && index.unique), 'unique index on user')
  })

  it('does not leave other collections or the investments feature affected', async () => {
    const list = await request('GET', '/investments', { cookie: alice.cookie })
    assert.equal(list.status, 200)
    assert.ok(Array.isArray(list.body.investments))
  })
})

// ---------------------------------------------------------------------------------------------------------
// Optional profile fields: date of birth, retirement age, monthly investment capacity
// ---------------------------------------------------------------------------------------------------------
describe('investor profile: date of birth, retirement age and monthly investment capacity', () => {
  let dana
  let erin

  const profileBody = (overrides = {}) => ({
    investmentGoal: 'Wealth Creation',
    riskAssessmentAnswers: { lossReaction: 'stay_invested', investingPriority: 'balance', comfortableDecline: '5_to_10' }, // score 4
    investmentHorizonYears: 10,
    liquidityNeeds: 'Medium',
    investmentExperience: 'Beginner',
    ...overrides,
  })
  const put = (user, body) => request('PUT', '/investor-profile', { cookie: user.cookie, body })
  const get = (user) => request('GET', '/investor-profile', { cookie: user.cookie })

  before(async () => {
    dana = await registerTestUser('profiledana')
    erin = await registerTestUser('profileerin')
  })

  it('creates a profile WITHOUT the new fields (they are optional) and shows them as null', async () => {
    const created = await put(dana, profileBody())
    assert.equal(created.status, 201)
    assert.equal(created.body.profile.dateOfBirth, null)
    assert.equal(created.body.profile.retirementAge, null)
    assert.equal(created.body.profile.monthlyInvestmentCapacity, null)
    const inDb = await InvestorProfile.collection.findOne({ user: new mongoose.Types.ObjectId(dana.id) })
    for (const field of ['dateOfBirth', 'retirementAge', 'monthlyInvestmentCapacity']) {
      assert.ok(!(field in inDb), `${field} is not written when it was not provided`)
    }
  })

  it('saves all three fields to MongoDB and returns them on the next visit', async () => {
    const saved = await put(dana, profileBody({ dateOfBirth: '1998-05-14', retirementAge: 60, monthlyInvestmentCapacity: 25000.5 }))
    assert.equal(saved.status, 200)
    assert.equal(saved.body.profile.dateOfBirth, '1998-05-14T00:00:00.000Z')
    assert.equal(saved.body.profile.retirementAge, 60)
    assert.equal(saved.body.profile.monthlyInvestmentCapacity, 25000.5)

    const inDb = await InvestorProfile.findOne({ user: dana.id })
    assert.equal(inDb.dateOfBirth.toISOString(), '1998-05-14T00:00:00.000Z')
    assert.equal(inDb.retirementAge, 60)
    assert.equal(inDb.monthlyInvestmentCapacity, 25000.5)

    const revisit = await get(dana)
    assert.equal(revisit.status, 200)
    assert.equal(revisit.body.profile.dateOfBirth, '1998-05-14T00:00:00.000Z')
    assert.equal(revisit.body.profile.retirementAge, 60)
    assert.equal(revisit.body.profile.monthlyInvestmentCapacity, 25000.5)
    assert.equal(revisit.body.profile.riskScore, 4, 'risk scoring is unchanged')
    assert.equal(revisit.body.profile.riskTolerance, 'Moderate')
  })

  it('edits the fields, and keeps them when a later request does not mention them', async () => {
    const edited = await put(dana, profileBody({ dateOfBirth: '1995-01-31', retirementAge: 58, monthlyInvestmentCapacity: 0 }))
    assert.equal(edited.status, 200)
    assert.equal(edited.body.profile.dateOfBirth, '1995-01-31T00:00:00.000Z')
    assert.equal(edited.body.profile.retirementAge, 58)
    assert.equal(edited.body.profile.monthlyInvestmentCapacity, 0, 'zero is a real value, not "missing"')

    // an older client that knows nothing about the new fields: the saved values must survive
    const older = await put(dana, profileBody({ investmentGoal: 'Regular Income' }))
    assert.equal(older.status, 200)
    assert.equal(older.body.profile.investmentGoal, 'Regular Income')
    assert.equal(older.body.profile.dateOfBirth, '1995-01-31T00:00:00.000Z')
    assert.equal(older.body.profile.retirementAge, 58)
    assert.equal(older.body.profile.monthlyInvestmentCapacity, 0)
  })

  it('clears a field when it is sent as null, and removes it from the database', async () => {
    const cleared = await put(dana, profileBody({ dateOfBirth: null, retirementAge: null, monthlyInvestmentCapacity: null }))
    assert.equal(cleared.status, 200)
    assert.equal(cleared.body.profile.dateOfBirth, null)
    assert.equal(cleared.body.profile.retirementAge, null)
    assert.equal(cleared.body.profile.monthlyInvestmentCapacity, null)
    const inDb = await InvestorProfile.collection.findOne({ user: new mongoose.Types.ObjectId(dana.id) })
    for (const field of ['dateOfBirth', 'retirementAge', 'monthlyInvestmentCapacity']) assert.ok(!(field in inDb), field)
  })

  it('works when only some of the fields are given (retirement age with no date of birth, and the reverse)', async () => {
    const onlyRetirement = await put(dana, profileBody({ retirementAge: 65 }))
    assert.equal(onlyRetirement.status, 200)
    assert.equal(onlyRetirement.body.profile.retirementAge, 65)
    assert.equal(onlyRetirement.body.profile.dateOfBirth, null)

    const dobTooOldForSavedRetirement = await put(dana, profileBody({ dateOfBirth: '1940-01-01' }))
    assert.equal(dobTooOldForSavedRetirement.status, 400, 'saved retirement age 65 is not greater than the age this date of birth gives')
    assert.match(dobTooOldForSavedRetirement.body.errors.retirementAge, /saved retirement age/)

    const onlyDob = await put(dana, profileBody({ retirementAge: null, dateOfBirth: '1940-01-01' }))
    assert.equal(onlyDob.status, 200)
    assert.equal(onlyDob.body.profile.retirementAge, null)
    assert.equal(onlyDob.body.profile.dateOfBirth, '1940-01-01T00:00:00.000Z')
  })

  it('rejects invalid values with field errors and saves nothing', async () => {
    await put(erin, profileBody({ dateOfBirth: '1998-05-14', retirementAge: 60, monthlyInvestmentCapacity: 10000 }))
    const before = await InvestorProfile.findOne({ user: erin.id })
    const tomorrow = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const today = new Date().toISOString().slice(0, 10)
    const cases = [
      [{ dateOfBirth: tomorrow }, 'dateOfBirth'],
      [{ dateOfBirth: today }, 'dateOfBirth'],
      [{ dateOfBirth: '2999-01-01' }, 'dateOfBirth'],
      [{ dateOfBirth: '1899-12-31' }, 'dateOfBirth'],
      [{ dateOfBirth: '2001-02-30' }, 'dateOfBirth'],
      [{ dateOfBirth: '14/05/1998' }, 'dateOfBirth'],
      [{ dateOfBirth: 19980514 }, 'dateOfBirth'],
      [{ dateOfBirth: { $gt: '' } }, 'dateOfBirth'],
      [{ retirementAge: 101 }, 'retirementAge'],
      [{ retirementAge: 0 }, 'retirementAge'],
      [{ retirementAge: -1 }, 'retirementAge'],
      [{ retirementAge: 60.5 }, 'retirementAge'],
      [{ retirementAge: '60' }, 'retirementAge'],
      [{ retirementAge: 20 }, 'retirementAge'], // not greater than the age of the saved date of birth
      [{ dateOfBirth: '1998-05-14', retirementAge: 28 }, 'retirementAge'],
      [{ dateOfBirth: '1998-05-14', retirementAge: 5 }, 'retirementAge'],
      [{ monthlyInvestmentCapacity: -1 }, 'monthlyInvestmentCapacity'],
      [{ monthlyInvestmentCapacity: '5000' }, 'monthlyInvestmentCapacity'],
      [{ monthlyInvestmentCapacity: 10.123 }, 'monthlyInvestmentCapacity'],
      [{ monthlyInvestmentCapacity: 1_000_000_000_001 }, 'monthlyInvestmentCapacity'],
      [{ monthlyInvestmentCapacity: { $ne: null } }, 'monthlyInvestmentCapacity'],
    ]
    for (const [overrides, field] of cases) {
      const result = await put(erin, profileBody(overrides))
      assert.equal(result.status, 400, JSON.stringify(overrides))
      assert.ok(result.body.errors[field], `expected an error on ${field} for ${JSON.stringify(overrides)}`)
    }
    const after = await InvestorProfile.findOne({ user: erin.id })
    assert.equal(after.updatedAt.getTime(), before.updatedAt.getTime(), 'invalid requests change nothing')
    assert.equal(after.retirementAge, 60)
  })

  it('keeps old profiles working: a profile saved before these fields existed can be read, edited and extended', async () => {
    const frank = await registerTestUser('profilefrank')
    // Insert exactly what the previous version of the app stored: no new keys at all
    await InvestorProfile.collection.insertOne({
      user: new mongoose.Types.ObjectId(frank.id),
      investmentGoal: 'Retirement Planning',
      riskAssessmentAnswers: { lossReaction: 'invest_more', investingPriority: 'long_term_growth', comfortableDecline: 'over_20' },
      riskScore: 8, riskTolerance: 'Aggressive', investmentHorizonYears: 25, liquidityNeeds: 'Low', investmentExperience: 'Experienced',
      createdAt: new Date('2026-01-01T00:00:00Z'), updatedAt: new Date('2026-01-01T00:00:00Z'),
    })
    const read = await get(frank)
    assert.equal(read.status, 200)
    assert.equal(read.body.profile.investmentGoal, 'Retirement Planning')
    assert.equal(read.body.profile.riskScore, 8)
    assert.equal(read.body.profile.dateOfBirth, null)
    assert.equal(read.body.profile.retirementAge, null)
    assert.equal(read.body.profile.monthlyInvestmentCapacity, null)

    const resaved = await put(frank, profileBody({ investmentHorizonYears: 20 })) // the old request shape
    assert.equal(resaved.status, 200)
    assert.equal(resaved.body.profile.investmentHorizonYears, 20)

    const extended = await put(frank, profileBody({ dateOfBirth: '1990-03-10', retirementAge: 62, monthlyInvestmentCapacity: 40000 }))
    assert.equal(extended.status, 200)
    assert.equal(extended.body.profile.retirementAge, 62)
    assert.equal(await InvestorProfile.countDocuments({ user: frank.id }), 1)
  })

  it('keeps the new fields private to their owner and requires login', async () => {
    const noLogin = await request('PUT', '/investor-profile', { body: profileBody({ retirementAge: 60 }) })
    assert.equal(noLogin.status, 401)
    await put(dana, profileBody({ dateOfBirth: '1991-02-03', retirementAge: 61, monthlyInvestmentCapacity: 777 }))
    const erinNow = await get(erin)
    assert.equal(erinNow.body.profile.monthlyInvestmentCapacity, 10000)
    assert.equal(erinNow.body.profile.retirementAge, 60)
    const danaNow = await get(dana)
    assert.equal(danaNow.body.profile.monthlyInvestmentCapacity, 777)
  })

  it('never lets a request set the risk score or owner while saving the new fields', async () => {
    const result = await put(erin, profileBody({ retirementAge: 60, riskScore: 0, riskTolerance: 'Conservative', user: dana.id }))
    assert.equal(result.status, 200)
    assert.equal(result.body.profile.riskScore, 4)
    assert.equal(result.body.profile.riskTolerance, 'Moderate')
    assert.equal(await InvestorProfile.countDocuments({ user: erin.id }), 1)
  })
})
