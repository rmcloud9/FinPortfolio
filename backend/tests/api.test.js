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
