// API tests for the saved ("cached") AI Portfolio Analysis: POST /api/portfolio-analysis/profile-based.
// Part 1: what is saved, when it is served, what invalidates it, regeneration, failures and user isolation.
// (The rate limit and the "cache can never make it worse" tests are in analysisCacheLimits.test.js.)
// Real Express app + a real MongoDB TEST database, but Groq is MOCKED (a fake `fetch`): no API key, no
// internet, no quota.
//   npm test      (needs TEST_MONGO_URI ending in _test, same as the other API test files)
//
// This file uses its own e-mail domain, so it never deletes the users of the other test files that run at
// the same time.
import { describe, it, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import dotenv from 'dotenv'

dotenv.config({ quiet: true })
if (!process.env.TEST_MONGO_URI) {
  throw new Error('Set TEST_MONGO_URI to a database whose name ends in "_test" before running the tests.')
}
process.env.MONGO_URI = process.env.TEST_MONGO_URI
process.env.JWT_SECRET = `test-only-secret-${'x'.repeat(40)}`
process.env.NODE_ENV = 'test'

const { default: mongoose } = await import('mongoose')
const { default: app } = await import('../app.js')
const { connectDB } = await import('../config/db.js')
const { default: User } = await import('../models/User.js')
const { default: Investment } = await import('../models/Investment.js')
const { default: InvestorProfile } = await import('../models/InvestorProfile.js')
const { default: AnalysisCache } = await import('../models/AnalysisCache.js')
const { config } = await import('../config/env.js')
const { generateToken } = await import('../utils/generateToken.js')
const { createGroqService } = await import('../services/groqService.js')
const { setGeminiServiceForTests, setGroqServiceForTests } = await import('../services/profileAnalysisService.js')
const { ANALYSIS_CACHE_TTL_MS } = await import('../services/analysisCacheService.js')

const DOMAIN = '@analysis-cache-test.example'
const FAKE_KEY = 'gsk_FAKEKEYFORTESTS0123456789abcdefABCDEF'
const URL = '/portfolio-analysis/profile-based'
const FORCE = { regenerate: true }
let server
let baseUrl
let guardPassed = false

async function request(method, path, { body, cookie } = {}) {
  const response = await fetch(`${baseUrl}/api${path}`, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const raw = await response.text()
  let json = null
  try { json = JSON.parse(raw) } catch { /* not JSON */ }
  return { status: response.status, body: json, raw, source: response.headers.get('x-analysis-source') }
}

// Creates the user directly in the test database and signs a login cookie with the app's own token function.
async function registerUser(label) {
  const email = `${label}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}${DOMAIN}`
  const name = `Private Name ${label}`
  const user = await User.create({ name, email, password: 'Passw0rd123' })
  return { cookie: `${config.cookie.name}=${generateToken(user._id)}`, email, name, id: user._id.toString() }
}

const profileBody = {
  investmentGoal: 'Wealth Creation',
  riskAssessmentAnswers: { lossReaction: 'stay_invested', investingPriority: 'balance', comfortableDecline: '10_to_20' },
  investmentHorizonYears: 15,
  liquidityNeeds: 'Medium',
  investmentExperience: 'Beginner',
}
const fullProfileBody = { ...profileBody, dateOfBirth: '1999-03-17', retirementAge: 60, monthlyInvestmentCapacity: 20000 }

async function userWithProfile(label, extra = fullProfileBody) {
  const user = await registerUser(label)
  const saved = await request('PUT', '/investor-profile', { body: extra, cookie: user.cookie })
  assert.equal(saved.status, 201)
  return user
}
const savedProfile = (user, changes) => request('PUT', '/investor-profile', { body: { ...fullProfileBody, ...changes }, cookie: user.cookie })
async function addInvestment(user, fields = {}) {
  const result = await request('POST', '/investments', {
    body: { assetName: 'Holding', assetType: 'Stocks', investedAmount: 1000, currentValue: 1000, investmentDate: '2026-01-15', ...fields },
    cookie: user.cookie,
  })
  assert.equal(result.status, 201)
  return result.body.investment.id
}
async function removeTestData() {
  const users = await User.find({ email: new RegExp(`${DOMAIN.replace('.', '\\.')}$`) })
  const ids = users.map((u) => u._id)
  await Investment.deleteMany({ user: { $in: ids } })
  await InvestorProfile.deleteMany({ user: { $in: ids } })
  await AnalysisCache.deleteMany({ user: { $in: ids } })
  await User.deleteMany({ _id: { $in: ids } })
}

const validAnalysis = (summary = 'The portfolio is mostly aligned with a moderate profile.') => ({
  summary,
  profileAlignment: { status: 'partially_aligned', explanation: 'Equity heavy for a moderate investor.' },
  observations: [{ category: 'concentration', title: 'Stocks dominate', explanation: 'Most of the money is in stocks.' }],
  recommendations: [
    { title: 'Add bonds', assetClass: 'bonds', action: 'increase', suggestedAmount: 25000, suggestedPercentage: 30, reasoning: 'Lower volatility.', risks: 'Lower long-term growth.', timeHorizon: '3 to 5 years' },
    { title: 'Review equity exposure', assetClass: 'stocks', action: 'review', suggestedAmount: null, suggestedPercentage: null, reasoning: 'Check the share of stocks.', risks: 'Tax consequences.', timeHorizon: null },
  ],
  monthlyContributionPlan: { allocations: [{ assetClass: 'bonds', amount: 10000, percentage: 50, reasoning: 'Balance risk.' }], explanation: 'Half to bonds.' },
  missingInformation: ['Fixed deposit rates are not recorded.'],
})

// ---- a mocked Groq: records every request. Every answer has its own summary ("Summary 1.", "Summary 2.", ...),
// so a test can tell WHICH generation a response came from.
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const completion = (content, finish = 'stop') => json(200, { id: 'c1', model: 'openai/gpt-oss-20b', choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finish }], usage: { prompt_tokens: 900, completion_tokens: 700, total_tokens: 1600 } })
const groqError = (status, error = {}) => () => json(status, { error: { message: 'provider message', type: 'invalid_request_error', ...error } })

let calls
let behaviour
let generation
const numberedAnswers = () => completion(JSON.stringify(validAnalysis(`Summary ${++generation}.`)))
function installMockGroq() {
  const fetch = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) })
    return behaviour(url, init)
  }
  setGroqServiceForTests(createGroqService({ apiKey: FAKE_KEY, model: 'openai/gpt-oss-20b', timeoutMs: 5000, maxOutputTokens: 5000, reasoningEffort: 'low', fetch }))
}
// The central error handler logs every AI failure on purpose: keep the test output clean
async function silenced(fn) {
  const original = console.error
  const lines = []
  console.error = (...args) => { lines.push(args.join(' ')) }
  try { return { value: await fn(), lines } } finally { console.error = original }
}
const promptOf = (call) => call.body.messages.find((m) => m.role === 'user').content
const cacheOf = (user) => AnalysisCache.findOne({ user: user.id }).lean()

before(async () => {
  await connectDB()
  if (!mongoose.connection.name.endsWith('_test')) {
    const name = mongoose.connection.name
    await mongoose.disconnect()
    throw new Error(`Refusing to run: database "${name}" does not end in "_test".`)
  }
  guardPassed = true
  await AnalysisCache.init() // makes sure the unique and TTL indexes exist before the first test
  await removeTestData()
  server = app.listen(0)
  baseUrl = `http://127.0.0.1:${server.address().port}`
})
after(async () => {
  setGroqServiceForTests()
  setGeminiServiceForTests()
  if (!guardPassed) return
  await removeTestData()
  await new Promise((resolve) => server.close(resolve))
  await mongoose.disconnect()
})
beforeEach(() => {
  calls = []
  generation = 0
  behaviour = numberedAnswers
  installMockGroq()
})

describe('the first request generates and saves', () => {
  it('calls the AI provider once, returns the analysis and saves it as the user\'s one entry', async () => {
    const user = await userWithProfile('first')
    await addInvestment(user)
    assert.equal(await AnalysisCache.countDocuments({ user: user.id }), 0)

    const first = await request('POST', URL, { cookie: user.cookie })
    assert.equal(first.status, 200)
    assert.equal(first.source, 'generated')
    assert.equal(calls.length, 1)
    assert.equal(first.body.analysis.summary, 'Summary 1.')

    const entry = await cacheOf(user)
    assert.equal(await AnalysisCache.countDocuments({ user: user.id }), 1)
    assert.match(entry.fingerprint, /^[a-f0-9]{64}$/)
    assert.equal(entry.user.toString(), user.id)
    assert.deepEqual(entry.result, first.body, 'the saved analysis is exactly what was returned')
    assert.equal(entry.generatedAt.toISOString(), first.body.generatedAt)
    assert.equal(entry.expiresAt.getTime() - entry.generatedAt.getTime(), 24 * 60 * 60 * 1000, 'a 24-hour lifetime')
    assert.equal(ANALYSIS_CACHE_TTL_MS, 24 * 60 * 60 * 1000)
  })

  it('works for a user with a profile and no investments yet', async () => {
    const user = await userWithProfile('noinvestments')
    assert.equal((await request('POST', URL, { cookie: user.cookie })).source, 'generated')
    assert.equal((await request('POST', URL, { cookie: user.cookie })).source, 'cache')
    assert.equal(calls.length, 1)
  })

  it('keeps the response contract: the same six fields, with nothing added to the body', async () => {
    const user = await userWithProfile('contract')
    await addInvestment(user)
    const fresh = await request('POST', URL, { cookie: user.cookie })
    const saved = await request('POST', URL, { cookie: user.cookie })
    for (const result of [fresh, saved]) {
      assert.deepEqual(Object.keys(result.body).sort(), ['analysis', 'definitions', 'disclaimer', 'facts', 'generatedAt', 'meta'])
      assert.deepEqual(Object.keys(result.body.meta).sort(), ['latencyMs', 'model'])
    }
  })
})

describe('an identical second request uses the saved analysis', () => {
  it('returns the saved analysis without calling the provider, byte for byte what was generated', async () => {
    const user = await userWithProfile('hit')
    await addInvestment(user)
    const first = await request('POST', URL, { cookie: user.cookie })
    const second = await request('POST', URL, { cookie: user.cookie })
    const third = await request('POST', URL, { cookie: user.cookie })

    assert.equal(calls.length, 1, 'the provider was called only for the first request')
    assert.equal(second.status, 200)
    assert.equal(second.source, 'cache')
    assert.equal(third.source, 'cache')
    assert.equal(second.raw, first.raw)
    assert.equal(third.raw, first.raw)
    assert.equal(second.body.generatedAt, first.body.generatedAt, 'the original generation time is kept')
  })

  it('an explicit regenerate: false behaves like no option at all', async () => {
    const user = await userWithProfile('falseflag')
    await request('POST', URL, { cookie: user.cookie })
    const again = await request('POST', URL, { cookie: user.cookie, body: { regenerate: false } })
    assert.equal(again.source, 'cache')
    assert.equal(calls.length, 1)
  })

  it('stays valid across a profile save that changes nothing (only the database timestamps move)', async () => {
    const user = await userWithProfile('timestamps')
    await addInvestment(user)
    await request('POST', URL, { cookie: user.cookie })
    const before = await InvestorProfile.findOne({ user: user.id }).lean()
    await new Promise((resolve) => setTimeout(resolve, 15))
    assert.equal((await savedProfile(user, {})).status, 200)
    const after = await InvestorProfile.findOne({ user: user.id }).lean()
    assert.ok(after.updatedAt > before.updatedAt, 'the profile really was saved again')
    assert.equal((await request('POST', URL, { cookie: user.cookie })).source, 'cache')
    assert.equal(calls.length, 1)
  })
})

describe('profile changes invalidate the saved analysis', () => {
  // Each case: a change a user can make in the Investor Profile form, and the new analysis it must trigger
  const changes = {
    'the investment horizon (15 -> 16 years)': { investmentHorizonYears: 16 },
    'the date of birth': { dateOfBirth: '1990-08-02' },
    'the desired retirement age': { retirementAge: 65 },
    'the monthly investment capacity': { monthlyInvestmentCapacity: 35000 },
    'the investment goal': { investmentGoal: 'Regular Income' },
    'the liquidity needs': { liquidityNeeds: 'High' },
    'the investment experience': { investmentExperience: 'Experienced' },
    'the risk assessment (Moderate -> Aggressive)': { riskAssessmentAnswers: { lossReaction: 'invest_more', investingPriority: 'long_term_growth', comfortableDecline: 'over_20' } },
  }
  for (const [name, change] of Object.entries(changes)) {
    it(`changing ${name} generates a new analysis, which is then saved`, async () => {
      const user = await userWithProfile('profilechange')
      await addInvestment(user)
      const first = await request('POST', URL, { cookie: user.cookie })
      assert.equal((await request('POST', URL, { cookie: user.cookie })).source, 'cache')
      const oldFingerprint = (await cacheOf(user)).fingerprint

      assert.equal((await savedProfile(user, change)).status, 200)
      const next = await request('POST', URL, { cookie: user.cookie })
      assert.equal(next.source, 'generated')
      assert.equal(calls.length, 2)
      assert.notEqual(next.body.analysis.summary, first.body.analysis.summary)
      assert.notEqual((await cacheOf(user)).fingerprint, oldFingerprint)
      assert.equal(await AnalysisCache.countDocuments({ user: user.id }), 1, 'still one entry per user')

      assert.equal((await request('POST', URL, { cookie: user.cookie })).source, 'cache', 'and the new analysis is saved')
      assert.equal(calls.length, 2)
    })
  }

  it('a 15-year investor: the saved analysis is for 15 years, and the prompt of a new one carries the new horizon', async () => {
    const user = await userWithProfile('horizon15')
    await request('POST', URL, { cookie: user.cookie })
    assert.match(promptOf(calls[0]), /"investmentHorizonYears": 15/)
    await savedProfile(user, { investmentHorizonYears: 20 })
    await request('POST', URL, { cookie: user.cookie })
    assert.match(promptOf(calls[1]), /"investmentHorizonYears": 20/)
  })

  it('removing an optional field (the date of birth) also invalidates it', async () => {
    const user = await userWithProfile('removeoptional')
    await request('POST', URL, { cookie: user.cookie })
    assert.equal((await savedProfile(user, { dateOfBirth: null })).status, 200)
    assert.equal((await InvestorProfile.findOne({ user: user.id }).lean()).dateOfBirth ?? null, null)
    assert.equal((await request('POST', URL, { cookie: user.cookie })).source, 'generated')
  })
})

describe('investment changes invalidate the saved analysis', () => {
  it('adding an investment', async () => {
    const user = await userWithProfile('add')
    await addInvestment(user)
    await request('POST', URL, { cookie: user.cookie })
    await addInvestment(user, { assetType: 'Bonds', investedAmount: 5000, currentValue: 5200 })
    assert.equal((await request('POST', URL, { cookie: user.cookie })).source, 'generated')
    assert.equal((await request('POST', URL, { cookie: user.cookie })).source, 'cache')
    assert.equal(calls.length, 2)
  })

  const edits = {
    'the invested amount': { investedAmount: 2000 },
    'the current value': { currentValue: 3000 },
    'the asset type': { assetType: 'Mutual Funds' },
    'the investment date': { investmentDate: '2025-05-05' },
  }
  for (const [name, edit] of Object.entries(edits)) {
    it(`editing ${name}`, async () => {
      const user = await userWithProfile('edit')
      const id = await addInvestment(user)
      await request('POST', URL, { cookie: user.cookie })
      assert.equal((await request('PATCH', `/investments/${id}`, { body: edit, cookie: user.cookie })).status, 200)
      assert.equal((await request('POST', URL, { cookie: user.cookie })).source, 'generated')
      assert.equal(calls.length, 2)
    })
  }

  it('deleting an investment', async () => {
    const user = await userWithProfile('delete')
    await addInvestment(user)
    const second = await addInvestment(user, { assetType: 'Bonds' })
    await request('POST', URL, { cookie: user.cookie })
    assert.equal((await request('DELETE', `/investments/${second}`, { cookie: user.cookie })).status, 200)
    assert.equal((await request('POST', URL, { cookie: user.cookie })).source, 'generated')
    assert.equal(calls.length, 2)
  })

  it('deleting the last investment', async () => {
    const user = await userWithProfile('deletelast')
    const only = await addInvestment(user)
    await request('POST', URL, { cookie: user.cookie })
    await request('DELETE', `/investments/${only}`, { cookie: user.cookie })
    assert.equal((await request('POST', URL, { cookie: user.cookie })).source, 'generated')
  })
})

describe('changes that do not affect the analysis keep the saved analysis', () => {
  it('reordering the investments does not invalidate it (same holdings, created in the opposite order)', async () => {
    const user = await userWithProfile('reorder')
    const a = { assetName: 'First', assetType: 'Stocks', investedAmount: 1000, currentValue: 1500, investmentDate: '2025-03-01' }
    const b = { assetName: 'Second', assetType: 'Bonds', investedAmount: 2000, currentValue: 2100, investmentDate: '2025-09-01' }
    const idA = await addInvestment(user, a)
    const idB = await addInvestment(user, b)
    await request('POST', URL, { cookie: user.cookie })
    const storedOrder = (await Investment.find({ user: user.id }).sort({ createdAt: 1 }).lean()).map((item) => item.assetName)
    assert.deepEqual(storedOrder, ['First', 'Second'])

    // Delete both and add them again in the opposite order: new database ids, new createdAt, new insertion order
    await request('DELETE', `/investments/${idA}`, { cookie: user.cookie })
    await request('DELETE', `/investments/${idB}`, { cookie: user.cookie })
    await addInvestment(user, b)
    await new Promise((resolve) => setTimeout(resolve, 15))
    await addInvestment(user, a)
    const newOrder = (await Investment.find({ user: user.id }).sort({ createdAt: 1 }).lean()).map((item) => item.assetName)
    assert.deepEqual(newOrder, ['Second', 'First'])

    const again = await request('POST', URL, { cookie: user.cookie })
    assert.equal(again.source, 'cache', 'the same holdings in another order are the same portfolio')
    assert.equal(calls.length, 1)
  })

  it('renaming an investment or editing its notes or quantity does not invalidate it (the AI never sees them)', async () => {
    const user = await userWithProfile('irrelevant')
    const id = await addInvestment(user, { assetName: 'Before', notes: 'old note' })
    await request('POST', URL, { cookie: user.cookie })
    const patched = await request('PATCH', `/investments/${id}`, { body: { assetName: 'After', notes: 'new note', quantity: 42 }, cookie: user.cookie })
    assert.equal(patched.status, 200)
    assert.equal((await request('POST', URL, { cookie: user.cookie })).source, 'cache')
    assert.equal(calls.length, 1)
  })

  it('an edit that is changed back to the original values is the same portfolio again', async () => {
    const user = await userWithProfile('revert')
    const id = await addInvestment(user, { investedAmount: 1000 })
    await request('POST', URL, { cookie: user.cookie })
    await request('PATCH', `/investments/${id}`, { body: { investedAmount: 9999 }, cookie: user.cookie })
    await request('PATCH', `/investments/${id}`, { body: { investedAmount: 1000 }, cookie: user.cookie })
    assert.equal((await request('POST', URL, { cookie: user.cookie })).source, 'cache')
    assert.equal(calls.length, 1)
  })

  it('retaking the risk assessment with the same score keeps it (the answers themselves are not an input)', async () => {
    const user = await userWithProfile('samescore')
    await request('POST', URL, { cookie: user.cookie })
    // 2 + 1 + 2 = 5 (stay_invested, balance, 10_to_20) is the same total as 3 + 0 + 2 = 5 (invest_more, protect_capital, 10_to_20)
    const retaken = await savedProfile(user, { riskAssessmentAnswers: { lossReaction: 'invest_more', investingPriority: 'protect_capital', comfortableDecline: '10_to_20' } })
    assert.equal(retaken.status, 200)
    assert.equal((await request('POST', URL, { cookie: user.cookie })).source, 'cache')
  })
})

describe('expiry', () => {
  it('an expired entry is not served: a fresh analysis is generated and replaces it', async () => {
    const user = await userWithProfile('expired')
    await addInvestment(user)
    const first = await request('POST', URL, { cookie: user.cookie })
    await AnalysisCache.updateOne({ user: user.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } })

    const next = await request('POST', URL, { cookie: user.cookie })
    assert.equal(next.source, 'generated')
    assert.equal(calls.length, 2)
    assert.notEqual(next.body.analysis.summary, first.body.analysis.summary)
    const entry = await cacheOf(user)
    assert.ok(entry.expiresAt.getTime() > Date.now() + 23 * 60 * 60 * 1000, 'a new 24-hour lifetime')
    assert.equal((await request('POST', URL, { cookie: user.cookie })).source, 'cache')
  })

  it('an entry that is still inside its 24 hours is served', async () => {
    const user = await userWithProfile('notexpired')
    await request('POST', URL, { cookie: user.cookie })
    await AnalysisCache.updateOne({ user: user.id }, { $set: { expiresAt: new Date(Date.now() + 60 * 1000) } })
    assert.equal((await request('POST', URL, { cookie: user.cookie })).source, 'cache')
    assert.equal(calls.length, 1)
  })

  it('the collection has a TTL index on expiresAt and a unique index on user', async () => {
    const indexes = await AnalysisCache.collection.indexes()
    assert.ok(indexes.some((index) => index.key.expiresAt === 1 && index.expireAfterSeconds === 0), 'TTL index')
    assert.ok(indexes.some((index) => index.key.user === 1 && index.unique === true), 'one entry per user')
  })
})

describe('the Regenerate button (regenerate: true)', () => {
  it('bypasses a valid saved analysis, calls the provider and saves the new result', async () => {
    const user = await userWithProfile('regen')
    await addInvestment(user)
    const first = await request('POST', URL, { cookie: user.cookie })
    const before = await cacheOf(user)
    await new Promise((resolve) => setTimeout(resolve, 15))

    const forced = await request('POST', URL, { cookie: user.cookie, body: FORCE })
    assert.equal(forced.status, 200)
    assert.equal(forced.source, 'generated')
    assert.equal(calls.length, 2, 'unchanged inputs, but the provider was asked again')
    assert.notEqual(forced.body.analysis.summary, first.body.analysis.summary)

    const after = await cacheOf(user)
    assert.equal(after._id.toString(), before._id.toString(), 'the same single entry was updated, not a second one added')
    assert.equal(after.fingerprint, before.fingerprint)
    assert.equal(after.result.analysis.summary, 'Summary 2.')
    assert.ok(after.generatedAt > before.generatedAt)

    const next = await request('POST', URL, { cookie: user.cookie })
    assert.equal(next.source, 'cache')
    assert.equal(next.body.analysis.summary, 'Summary 2.', 'later visits get the newest analysis')
    assert.equal(calls.length, 2)
  })

  it('works when nothing is saved yet', async () => {
    const user = await userWithProfile('regenfirst')
    const forced = await request('POST', URL, { cookie: user.cookie, body: FORCE })
    assert.equal(forced.source, 'generated')
    assert.equal(await AnalysisCache.countDocuments({ user: user.id }), 1)
  })

  for (const [label, value] of [['the string "true"', 'true'], ['the number 1', 1], ['null', null], ['an object', {}]]) {
    it(`refuses ${label} as the option (400), before any database or AI work`, async () => {
      const user = await userWithProfile('badflag')
      const result = await request('POST', URL, { cookie: user.cookie, body: { regenerate: value } })
      assert.equal(result.status, 400)
      assert.match(result.body.message, /regenerate/)
      assert.equal(calls.length, 0)
      assert.equal(await AnalysisCache.countDocuments({ user: user.id }), 0)
    })
  }

  it('ignores other things in the body (a user id sent by the client never selects anyone\'s data)', async () => {
    const alice = await userWithProfile('bodyalice')
    const bob = await userWithProfile('bodybob')
    await request('POST', URL, { cookie: alice.cookie })
    const sneaky = await request('POST', URL, { cookie: bob.cookie, body: { user: alice.id, userId: alice.id, fingerprint: (await cacheOf(alice)).fingerprint } })
    assert.equal(sneaky.source, 'generated', 'Bob got his own analysis, not Alice\'s saved one')
    assert.equal(calls.length, 2)
  })
})

describe('failures never touch the saved analysis', () => {
  it('a failed first generation saves nothing', async () => {
    const user = await userWithProfile('firstfails')
    behaviour = groqError(503, { message: 'over capacity' })
    const { value: failed } = await silenced(() => request('POST', URL, { cookie: user.cookie }))
    assert.equal(failed.status, 503)
    assert.equal(await AnalysisCache.countDocuments({ user: user.id }), 0)
    behaviour = numberedAnswers
    assert.equal((await request('POST', URL, { cookie: user.cookie })).source, 'generated', 'nothing failed was served later')
  })

  const failures = {
    'a provider outage (503)': groqError(503, { message: 'over capacity' }),
    'a rate limit (429)': groqError(429, { code: 'rate_limit_exceeded' }),
    'Groq rejecting the JSON (400 json_validate_failed)': groqError(400, { code: 'json_validate_failed', message: "jsonschema: '/recommendations/3' does not validate with /properties/recommendations/items/required: missing properties: 'timeHorizon'" }),
    'an answer that is not valid JSON': () => completion('this is not json'),
    'an answer cut off by the output limit': () => completion('{"summary": "cut', 'length'),
    'valid JSON in the wrong shape': () => completion(JSON.stringify({ summary: 'only a summary' })),
    'an empty answer': () => completion(''),
  }
  for (const [name, failing] of Object.entries(failures)) {
    it(`a failed regeneration (${name}) keeps the previous saved analysis exactly as it was`, async () => {
      const user = await userWithProfile('keepsaved')
      await addInvestment(user)
      const good = await request('POST', URL, { cookie: user.cookie })
      assert.equal(good.status, 200)
      const before = await cacheOf(user)

      behaviour = failing
      const { value: failed } = await silenced(() => request('POST', URL, { cookie: user.cookie, body: FORCE }))
      assert.ok(failed.status >= 400, `failed with ${failed.status}`)
      assert.equal(failed.body.analysis, undefined, 'the error is not an analysis')
      assert.equal(calls.length, 2)

      const after = await cacheOf(user)
      assert.deepEqual(after, before, 'the entry is byte for byte unchanged')

      behaviour = numberedAnswers
      const next = await request('POST', URL, { cookie: user.cookie })
      assert.equal(next.source, 'cache', 'the previous good analysis is still there, for unchanged inputs')
      assert.equal(next.raw, good.raw)
    })
  }

  it('changed data + a failed generation: the error is returned, never the outdated analysis, and the old entry survives', async () => {
    const user = await userWithProfile('nostale')
    await addInvestment(user)
    const old = await request('POST', URL, { cookie: user.cookie })
    const before = await cacheOf(user)

    await addInvestment(user, { assetType: 'Real Estate', investedAmount: 500000, currentValue: 520000 })
    behaviour = groqError(503, { message: 'over capacity' })
    const { value: failed } = await silenced(() => request('POST', URL, { cookie: user.cookie }))
    assert.equal(failed.status, 503)
    assert.equal(failed.body.code, 'UNAVAILABLE')
    assert.ok(!failed.raw.includes(old.body.analysis.summary), 'the old analysis was not sent as if it were current')
    assert.deepEqual(await cacheOf(user), before, 'and the old entry was left alone')

    behaviour = numberedAnswers
    const fresh = await request('POST', URL, { cookie: user.cookie })
    assert.equal(fresh.source, 'generated', 'the next request generates for the current data')
    assert.notEqual((await cacheOf(user)).fingerprint, before.fingerprint)
  })

  it('does not retry or fall back after a failure: one call per request', async () => {
    const user = await userWithProfile('noretry')
    behaviour = groqError(503, { message: 'over capacity' })
    await silenced(() => request('POST', URL, { cookie: user.cookie }))
    assert.equal(calls.length, 1)
  })

  it('a missing investor profile is still a 409 PROFILE_REQUIRED and nothing is saved', async () => {
    const user = await registerUser('noprofile')
    const result = await request('POST', URL, { cookie: user.cookie })
    assert.equal(result.status, 409)
    assert.equal(result.body.code, 'PROFILE_REQUIRED')
    assert.equal(calls.length, 0)
    assert.equal(await AnalysisCache.countDocuments({ user: user.id }), 0)
  })

  it('requires a login: no saved analysis is ever returned to an anonymous or forged request', async () => {
    const user = await userWithProfile('anon')
    await request('POST', URL, { cookie: user.cookie })
    for (const cookie of [undefined, 'finportfolio_token=garbage']) {
      const result = await request('POST', URL, { cookie })
      assert.equal(result.status, 401)
      assert.equal(result.body.analysis, undefined)
    }
    assert.equal(calls.length, 1)
  })
})

describe('users are isolated from each other', () => {
  it('another user with IDENTICAL data never receives someone else\'s saved analysis', async () => {
    const alice = await userWithProfile('isoalice')
    const bob = await userWithProfile('isobob') // exactly the same profile
    await addInvestment(alice, { investedAmount: 7777, currentValue: 8888 })
    await addInvestment(bob, { investedAmount: 7777, currentValue: 8888 }) // and the same portfolio

    const forAlice = await request('POST', URL, { cookie: alice.cookie })
    const forBob = await request('POST', URL, { cookie: bob.cookie })
    assert.equal(forAlice.source, 'generated')
    assert.equal(forBob.source, 'generated', 'Bob\'s first request is his own generation, not a hit on Alice\'s entry')
    assert.equal(calls.length, 2)
    assert.equal(forAlice.body.analysis.summary, 'Summary 1.')
    assert.equal(forBob.body.analysis.summary, 'Summary 2.')

    assert.equal((await cacheOf(alice)).fingerprint, (await cacheOf(bob)).fingerprint, 'identical inputs, identical fingerprint, yet separate entries')
    assert.equal(await AnalysisCache.countDocuments({ user: { $in: [alice.id, bob.id] } }), 2)

    // and each one keeps getting their own
    assert.equal((await request('POST', URL, { cookie: alice.cookie })).body.analysis.summary, 'Summary 1.')
    assert.equal((await request('POST', URL, { cookie: bob.cookie })).body.analysis.summary, 'Summary 2.')
    assert.equal(calls.length, 2)
  })

  it('one user\'s regeneration, edit or failure never changes another user\'s saved analysis', async () => {
    const alice = await userWithProfile('isoalice2')
    const bob = await userWithProfile('isobob2')
    await request('POST', URL, { cookie: alice.cookie })
    await request('POST', URL, { cookie: bob.cookie })
    const bobBefore = await cacheOf(bob)

    await request('POST', URL, { cookie: alice.cookie, body: FORCE })
    await savedProfile(alice, { investmentHorizonYears: 30 })
    await request('POST', URL, { cookie: alice.cookie })
    behaviour = groqError(503, { message: 'over capacity' })
    await silenced(() => request('POST', URL, { cookie: alice.cookie, body: FORCE }))

    assert.deepEqual(await cacheOf(bob), bobBefore)
    behaviour = numberedAnswers
    assert.equal((await request('POST', URL, { cookie: bob.cookie })).source, 'cache')
  })

  it('the saved copy holds no name or e-mail address of the user', async () => {
    const user = await userWithProfile('storedprivacy')
    await addInvestment(user, { assetName: 'ULTRA-SECRET-HOLDING', notes: 'PRIVATE NOTE' })
    await request('POST', URL, { cookie: user.cookie })
    const stored = JSON.stringify(await cacheOf(user))
    for (const secret of [user.name, user.email, 'ULTRA-SECRET-HOLDING', 'PRIVATE NOTE', '1999-03-17', FAKE_KEY]) {
      assert.ok(!stored.includes(secret), `stored: ${secret}`)
    }
  })
})
