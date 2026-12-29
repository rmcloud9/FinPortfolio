// Shared helpers for the "Based on Your Requirements" API tests (not a test file itself).
// Real Express app + a real MongoDB TEST database, with Groq MOCKED by a fake `fetch`: no API key, no internet, no quota.
import assert from 'node:assert/strict'
import dotenv from 'dotenv'

dotenv.config({ quiet: true })
if (!process.env.TEST_MONGO_URI) {
  throw new Error('Set TEST_MONGO_URI to a database whose name ends in "_test" before running the tests.')
}
process.env.MONGO_URI = process.env.TEST_MONGO_URI
process.env.JWT_SECRET = `test-only-secret-${'x'.repeat(40)}`
process.env.NODE_ENV = 'test'

export const { default: mongoose } = await import('mongoose')
export const { default: app } = await import('../app.js')
export const { connectDB } = await import('../config/db.js')
export const { default: User } = await import('../models/User.js')
export const { default: Investment } = await import('../models/Investment.js')
export const { default: InvestorProfile } = await import('../models/InvestorProfile.js')
export const { default: AnalysisCache } = await import('../models/AnalysisCache.js')
const { config } = await import('../config/env.js')
const { generateToken } = await import('../utils/generateToken.js')
export const { createGroqService } = await import('../services/groqService.js')
export const { setGroqServiceForTests: setProfileGroq } = await import('../services/profileAnalysisService.js')
export const { setRequirementsGroqServiceForTests: setRequirementsGroq } = await import('../services/requirementsAnalysisService.js')
export const { OUT_OF_SCOPE_MESSAGE } = await import('../utils/requirementsQuestion.js')

export const FAKE_KEY = 'gsk_FAKEKEYFORTESTS0123456789abcdefABCDEF'
export const REQUIREMENTS_URL = '/portfolio-analysis/requirements-based'
export const PROFILE_URL = '/portfolio-analysis/profile-based'

export function createHarness(domain) {
  const state = { server: null, baseUrl: '', guardPassed: false, calls: [], behaviour: null }

  async function request(method, path, { body, cookie } = {}) {
    const response = await fetch(`${state.baseUrl}/api${path}`, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    const raw = await response.text()
    let json = null
    try { json = JSON.parse(raw) } catch { /* not JSON */ }
    return { status: response.status, body: json, raw, headers: response.headers }
  }

  async function registerUser(label) {
    const email = `${label}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}${domain}`
    const user = await User.create({ name: `Private Name ${label}`, email, password: 'Passw0rd123' })
    return { cookie: `${config.cookie.name}=${generateToken(user._id)}`, email, name: user.name, id: user._id.toString() }
  }

  const fullProfileBody = {
    investmentGoal: 'Wealth Creation',
    riskAssessmentAnswers: { lossReaction: 'stay_invested', investingPriority: 'balance', comfortableDecline: '10_to_20' },
    investmentHorizonYears: 15,
    liquidityNeeds: 'Medium',
    investmentExperience: 'Beginner',
    dateOfBirth: '1999-03-17',
    retirementAge: 60,
    monthlyInvestmentCapacity: 20000,
  }

  async function userWithProfile(label, extra = {}) {
    const user = await registerUser(label)
    const saved = await request('PUT', '/investor-profile', { body: { ...fullProfileBody, ...extra }, cookie: user.cookie })
    assert.equal(saved.status, 201)
    return user
  }

  async function addInvestment(user, fields) {
    const result = await request('POST', '/investments', {
      body: { assetName: 'Holding', assetType: 'Stocks', investedAmount: 1000, currentValue: 1000, investmentDate: '2026-01-15', ...fields },
      cookie: user.cookie,
    })
    assert.equal(result.status, 201)
  }

  async function removeTestData() {
    const users = await User.find({ email: new RegExp(`${domain.replace('.', '\\.')}$`) })
    const ids = users.map((user) => user._id)
    await Investment.deleteMany({ user: { $in: ids } })
    await InvestorProfile.deleteMany({ user: { $in: ids } })
    await AnalysisCache.deleteMany({ user: { $in: ids } })
    await User.deleteMany({ _id: { $in: ids } })
  }

  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  const completion = (content, finish = 'stop') => json(200, { choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finish }], usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } })

  // `behaviour({ kind, body })` answers a mocked Groq call. kind: 'classifier' | 'answer' | 'profile'.
  function install({ configured = true } = {}) {
    state.calls = []
    const fetch = async (url, init) => {
      const body = JSON.parse(init.body)
      const name = body.response_format?.json_schema?.name
      const kind = name === 'financial_question_check' ? 'classifier' : name === 'financial_question_answer' ? 'answer' : 'profile'
      state.calls.push({ url, init, body, kind })
      return state.behaviour({ kind, body })
    }
    const service = createGroqService({ apiKey: configured ? FAKE_KEY : '', model: 'openai/gpt-oss-20b', timeoutMs: 5000, maxOutputTokens: 5000, reasoningEffort: 'low', fetch })
    setRequirementsGroq(service)
    setProfileGroq(service)
  }

  async function silenced(fn) {
    const original = console.error
    console.error = () => {}
    try { return await fn() } finally { console.error = original }
  }

  async function start() {
    await connectDB()
    if (!mongoose.connection.name.endsWith('_test')) {
      const name = mongoose.connection.name
      await mongoose.disconnect()
      throw new Error(`Refusing to run: database "${name}" does not end in "_test".`)
    }
    state.guardPassed = true
    await removeTestData()
    state.server = app.listen(0)
    state.baseUrl = `http://127.0.0.1:${state.server.address().port}`
  }

  async function stop() {
    setRequirementsGroq()
    setProfileGroq()
    if (!state.guardPassed) return
    await removeTestData()
    await new Promise((resolve) => state.server.close(resolve))
    await mongoose.disconnect()
  }

  return { state, request, registerUser, userWithProfile, addInvestment, removeTestData, install, silenced, start, stop, json, completion }
}

export const userMessage = (call) => call.body.messages.find((message) => message.role === 'user').content
export const systemMessage = (call) => call.body.messages.find((message) => message.role === 'system').content

export const validAnswer = (overrides = {}) => ({
  scope: 'financial',
  title: 'Reducing portfolio risk',
  summary: 'Spreading money across asset classes can reduce risk.',
  sections: [
    { heading: 'Explanation', body: 'Diversification means not depending on a single asset.', points: ['Mix asset classes', 'Rebalance now and then'] },
    { heading: 'How this relates to your portfolio', body: 'Most of your recorded value is in stocks.', points: [] },
  ],
  assumptions: ['Your recorded values are up to date.'],
  missingInformation: [],
  ...overrides,
})
export const accept = (financialQuestion, hasUnrelatedParts = false) => ({ decision: 'accept', financialQuestion, hasUnrelatedParts })
export const reject = () => ({ decision: 'reject', financialQuestion: null, hasUnrelatedParts: false })
export const dataBlock = (prompt) => JSON.parse(prompt.split('<<<INVESTOR_DATA\n')[1].split('\nINVESTOR_DATA>>>')[0])
