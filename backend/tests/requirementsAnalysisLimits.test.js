// Rate-limit tests for "Based on Your Requirements". In their own file because they send many requests, and the
// app's general limiter allows 300 requests per IP per 15 minutes per process. Groq is MOCKED.
//   npm test      (needs TEST_MONGO_URI ending in _test)
import { describe, it, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { OUT_OF_SCOPE_MESSAGE, PROFILE_URL, REQUIREMENTS_URL, accept, createHarness, reject, validAnswer } from './requirementsHelpers.js'

const h = createHarness('@requirements-limits-test.example')
const { state, request } = h
const ask = (user, question) => request('POST', REQUIREMENTS_URL, { body: { question }, cookie: user.cookie })
const count = (kind) => state.calls.filter((call) => call.kind === kind).length

before(() => h.start())
after(() => h.stop())
beforeEach(() => {
  state.behaviour = ({ kind }) => h.completion(JSON.stringify(kind === 'classifier' ? accept('What is a bond?') : validAnswer()))
  h.install()
})

describe('rate limits', () => {
  it('limits full answers to 10 per user per 15 minutes; the 11th is a 429 and no answer is generated for it', async () => {
    const user = await h.registerUser('genlimit')
    for (let i = 1; i <= 10; i += 1) assert.equal((await ask(user, 'What is a bond?')).status, 200, `request ${i}`)
    const blocked = await ask(user, 'What is a bond?')
    assert.equal(blocked.status, 429)
    assert.match(blocked.body.message, /several analyses/)
    assert.equal(count('answer'), 10, 'no 11th answer was generated')
    assert.equal(count('classifier'), 11, 'the 11th question was still checked (the check has its own, higher limit)')
  })

  it('counts REJECTED questions too: repeated unrelated questions cannot bypass the limits (30 per 15 minutes)', async () => {
    state.behaviour = () => h.completion(JSON.stringify(reject()))
    const user = await h.registerUser('rejectlimit')
    for (let i = 1; i <= 30; i += 1) {
      const result = await ask(user, 'When is Christmas?')
      assert.equal(result.status, 422, `request ${i}`)
      assert.equal(result.body.message, OUT_OF_SCOPE_MESSAGE)
    }
    const blocked = await ask(user, 'When is Christmas?')
    assert.equal(blocked.status, 429)
    assert.match(blocked.body.message, /several questions/)
    assert.equal(state.calls.length, 30, 'the 31st question never reached Groq')
    assert.equal(count('answer'), 0)
  })

  it('invalid input (empty, too long, wrong type) costs nothing: no Groq call and it does not use the allowance', async () => {
    const user = await h.registerUser('invalidfree')
    for (let i = 0; i < 40; i += 1) {
      assert.equal((await ask(user, i % 2 ? '   ' : 'a'.repeat(1500))).status, 400)
    }
    assert.equal(state.calls.length, 0)
    for (let i = 0; i < 10; i += 1) assert.equal((await ask(user, 'What is a bond?')).status, 200, `valid request ${i + 1} still has its full allowance`)
  })

  it('is counted per user: one user reaching the limit does not block another', async () => {
    const busy = await h.registerUser('busy')
    const other = await h.registerUser('other')
    for (let i = 0; i < 10; i += 1) await ask(busy, 'What is a bond?')
    assert.equal((await ask(busy, 'What is a bond?')).status, 429)
    assert.equal((await ask(other, 'What is a bond?')).status, 200)
  })

  it('has its own counters: using up this mode does not block the profile-based analysis, and the reverse', async () => {
    const user = await h.userWithProfile('separatequota')
    const profileAnalysis = { summary: 's', profileAlignment: { status: 'aligned', explanation: 'ok' }, observations: [], recommendations: [], monthlyContributionPlan: { allocations: [], explanation: 'n' }, missingInformation: [] }
    state.behaviour = ({ kind }) => h.completion(JSON.stringify(kind === 'profile' ? profileAnalysis : kind === 'classifier' ? accept('What is a bond?') : validAnswer()))

    for (let i = 0; i < 10; i += 1) await ask(user, 'What is a bond?')
    assert.equal((await ask(user, 'What is a bond?')).status, 429)
    assert.equal((await request('POST', PROFILE_URL, { cookie: user.cookie })).status, 200, 'profile-based analysis is unaffected')

    const fresh = await h.userWithProfile('separatequota2')
    for (let i = 0; i < 10; i += 1) assert.equal((await request('POST', PROFILE_URL, { body: { regenerate: true }, cookie: fresh.cookie })).status, 200)
    assert.equal((await request('POST', PROFILE_URL, { body: { regenerate: true }, cookie: fresh.cookie })).status, 429)
    assert.equal((await ask(fresh, 'What is a bond?')).status, 200, 'this mode is unaffected by the profile-based limit')
  })

  it('a request refused by the limiter never reaches Groq', async () => {
    const user = await h.registerUser('refused')
    for (let i = 0; i < 10; i += 1) await ask(user, 'What is a bond?')
    const before = state.calls.length
    await ask(user, 'What is a bond?')
    assert.equal(state.calls.length - before, 1, 'only the (cheap) relevance check ran; nothing expensive')
  })
})
