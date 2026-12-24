// API tests for the saved ("cached") AI Portfolio Analysis, part 2: the rate limit (saved answers are free,
// generations are counted) and the guarantee that a cache problem never breaks the analysis.
// A separate file (= a separate process) because each test here makes many requests, and the app's general
// limit of 300 requests per IP address per 15 minutes is counted per process.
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

const DOMAIN = '@analysis-cache-limits-test.example'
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

describe('the rate limit counts AI generations, not saved answers', () => {
  it('saved answers are free: any number of cache hits never uses the quota', async () => {
    const user = await userWithProfile('freehits')
    await request('POST', URL, { cookie: user.cookie }) // 1 generation
    for (let i = 0; i < 25; i += 1) {
      const hit = await request('POST', URL, { cookie: user.cookie })
      assert.equal(hit.status, 200, `hit ${i + 1}`)
      assert.equal(hit.source, 'cache')
    }
    // 25 hits later, nine more generations are still allowed (10 per 15 minutes in total)
    for (let i = 0; i < 9; i += 1) assert.equal((await request('POST', URL, { cookie: user.cookie, body: FORCE })).status, 200, `regeneration ${i + 1}`)
    assert.equal(calls.length, 10)
  })

  it('forced regenerations stay rate limited (the 11th generation gets 429 and costs no provider call)', async () => {
    const user = await userWithProfile('forcedlimit')
    await request('POST', URL, { cookie: user.cookie })
    for (let i = 0; i < 9; i += 1) assert.equal((await request('POST', URL, { cookie: user.cookie, body: FORCE })).status, 200)
    const blocked = await request('POST', URL, { cookie: user.cookie, body: FORCE })
    assert.equal(blocked.status, 429)
    assert.match(blocked.body.message, /wait a few minutes/i)
    assert.equal(calls.length, 10)
  })

  it('when the generation quota is used up, the saved analysis can still be opened', async () => {
    const user = await userWithProfile('exhausted')
    await request('POST', URL, { cookie: user.cookie })
    for (let i = 0; i < 9; i += 1) await request('POST', URL, { cookie: user.cookie, body: FORCE })
    assert.equal((await request('POST', URL, { cookie: user.cookie, body: FORCE })).status, 429)
    const opened = await request('POST', URL, { cookie: user.cookie })
    assert.equal(opened.status, 200)
    assert.equal(opened.source, 'cache')
    assert.equal(opened.body.analysis.summary, 'Summary 10.')
  })

  it('a changed profile is a real generation, so it is counted too', async () => {
    const user = await userWithProfile('changedcounts')
    await request('POST', URL, { cookie: user.cookie })
    for (let i = 0; i < 9; i += 1) {
      await savedProfile(user, { monthlyInvestmentCapacity: 21000 + i })
      assert.equal((await request('POST', URL, { cookie: user.cookie })).source, 'generated')
    }
    await savedProfile(user, { monthlyInvestmentCapacity: 99999 })
    assert.equal((await request('POST', URL, { cookie: user.cookie })).status, 429, 'the 11th generation of the window')
    assert.equal(calls.length, 10)
  })

  it('the limit is per user: one user\'s exhausted quota does not block another', async () => {
    const heavy = await userWithProfile('heavyuser')
    const other = await userWithProfile('otheruser')
    for (let i = 0; i < 10; i += 1) await request('POST', URL, { cookie: heavy.cookie, body: FORCE })
    assert.equal((await request('POST', URL, { cookie: heavy.cookie, body: FORCE })).status, 429)
    assert.equal((await request('POST', URL, { cookie: other.cookie })).status, 200)
  })
})

describe('the cache can never make the feature worse', () => {
  it('if reading the saved analysis fails, a fresh analysis is generated and returned', async () => {
    const user = await userWithProfile('readfails')
    await request('POST', URL, { cookie: user.cookie })
    const original = AnalysisCache.findOne
    AnalysisCache.findOne = () => { throw Object.assign(new Error('secret connection detail mongodb://user:pass@host'), { name: 'MongoNetworkError' }) }
    let result
    try { result = await silenced(() => request('POST', URL, { cookie: user.cookie })) } finally { AnalysisCache.findOne = original }
    assert.equal(result.value.status, 200)
    assert.equal(result.value.source, 'generated')
    assert.equal(calls.length, 2)
    assert.ok(result.lines.some((line) => /\[cache\] lookup failed \(MongoNetworkError\)/.test(line)))
    assert.ok(!result.lines.join('\n').includes('mongodb://') && !result.lines.join('\n').includes('pass@host'), 'the error message is not logged')
  })

  it('if saving fails, the analysis the user paid for is still returned, and nothing half-written is left', async () => {
    const user = await userWithProfile('savefails')
    const original = AnalysisCache.findOneAndUpdate
    AnalysisCache.findOneAndUpdate = () => { throw Object.assign(new Error('disk full /var/lib/mongo'), { name: 'MongoServerError' }) }
    let result
    try { result = await silenced(() => request('POST', URL, { cookie: user.cookie })) } finally { AnalysisCache.findOneAndUpdate = original }
    assert.equal(result.value.status, 200)
    assert.equal(result.value.source, 'generated')
    assert.equal(result.value.body.analysis.summary, 'Summary 1.')
    assert.ok(result.lines.some((line) => /\[cache\] could not save/.test(line)))
    assert.ok(!result.lines.join('\n').includes('/var/lib/mongo'))
    assert.equal(await AnalysisCache.countDocuments({ user: user.id }), 0)
    assert.equal((await request('POST', URL, { cookie: user.cookie })).source, 'generated', 'so the next request simply generates again')
  })

  it('a saved analysis that is the JSON copy of the fresh one has no lost parts (empty objects and nulls survive)', async () => {
    const user = await userWithProfile('roundtrip')
    const fresh = await request('POST', URL, { cookie: user.cookie })
    const saved = await request('POST', URL, { cookie: user.cookie })
    assert.deepEqual(saved.body, fresh.body)
    assert.equal(saved.body.analysis.recommendations[1].suggestedAmount, null)
    assert.equal(saved.body.analysis.recommendations[1].timeHorizon, null)
    assert.ok('timeHorizon' in saved.body.analysis.recommendations[0])
  })

  it('a client that disconnects during a generation cancels it and saves nothing', async () => {
    const user = await userWithProfile('disconnect')
    let seenSignal
    let started
    const startedPromise = new Promise((resolve) => { started = resolve })
    // Like the real fetch: the request ends with an AbortError as soon as its signal is aborted
    behaviour = (url, init) => new Promise((resolve, reject) => {
      seenSignal = init.signal
      init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      started()
    })
    const req = http.request(`${baseUrl}/api${URL}`, { method: 'POST', headers: { Cookie: user.cookie } })
    req.on('error', () => {})
    req.end()
    // A regression that answers without calling the provider must fail this test, not hang it
    await Promise.race([startedPromise, new Promise((resolve) => setTimeout(resolve, 3000))])
    assert.ok(seenSignal, 'the provider was called')
    assert.equal(seenSignal.aborted, false, 'not cancelled while the client is connected')
    req.destroy() // the user closed the tab
    const end = Date.now() + 3000
    while (!seenSignal.aborted && Date.now() < end) await new Promise((resolve) => setTimeout(resolve, 10))
    assert.equal(seenSignal.aborted, true, 'the provider request was cancelled')
    await new Promise((resolve) => setTimeout(resolve, 100))
    assert.equal(await AnalysisCache.countDocuments({ user: user.id }), 0, 'a cancelled generation is not saved')
  })
})
