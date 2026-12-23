// Tests the Gemini service with the REAL @google/genai SDK, talking to a tiny fake Gemini server running
// on your own computer (127.0.0.1). No internet, no API key, no Google involved.
//
// Why: the mocked-client tests prove OUR logic; these prove that the real SDK's errors, timeouts and
// responses look the way the service expects.
//
//   node --test tests/geminiService.sdk.test.js
import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { createGeminiService, GeminiError } from '../services/geminiService.js'

const KEY = 'FAKE-KEY-NOT-REAL'
let server
let baseUrl
let behaviour = { type: 'ok' }
const seen = []

const answer = (res, status, body) => {
  res.statusCode = status
  res.setHeader('content-type', 'application/json')
  res.end(typeof body === 'string' ? body : JSON.stringify(body))
}

before(async () => {
  server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => { body += chunk })
    req.on('end', () => {
      seen.push({ url: req.url, key: req.headers['x-goog-api-key'], body: body ? JSON.parse(body) : null })
      switch (behaviour.type) {
        case 'ok': return answer(res, 200, { candidates: [{ content: { role: 'model', parts: [{ text: behaviour.text ?? 'Fake Gemini says hello' }] }, finishReason: behaviour.finishReason ?? 'STOP' }], usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 5, totalTokenCount: 8 } })
        case 'error': return answer(res, behaviour.status, behaviour.body ?? { error: { code: behaviour.status, message: 'fake error', status: 'FAKE' } })
        case 'html': res.statusCode = 502; return res.end('<html>Bad gateway</html>')
        case 'blocked': return answer(res, 200, { promptFeedback: { blockReason: 'SAFETY' } })
        case 'slow': return setTimeout(() => { if (!res.destroyed) answer(res, 200, {}) }, 3000)
        default: return answer(res, 500, {})
      }
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})
after(() => { server.closeAllConnections?.(); server.close() })

const service = (settings = {}) => createGeminiService({ apiKey: KEY, model: 'fake-model', timeoutMs: 5000, baseUrl, ...settings })
const rejection = (promise) => promise.then(() => assert.fail('should have thrown'), (error) => error)

describe('real SDK against a local fake server', () => {
  it('a normal call: sends the key in a header (not the URL), the model in the path and the prompt in the body', async () => {
    behaviour = { type: 'ok' }
    seen.length = 0
    const result = await service().generateText('Hello fake server', { systemInstruction: 'Be brief.', maxOutputTokens: 77 })
    assert.equal(result.text, 'Fake Gemini says hello')
    assert.deepEqual(result.usage, { promptTokens: 3, outputTokens: 5, totalTokens: 8 })
    assert.equal(seen.length, 1, 'exactly one request: the SDK does not retry on its own')
    assert.match(seen[0].url, /\/models\/fake-model:generateContent$/)
    assert.ok(!seen[0].url.includes(KEY), 'the key is never put in the URL')
    assert.equal(seen[0].key, KEY)
    assert.equal(seen[0].body.contents[0].parts[0].text, 'Hello fake server')
    assert.equal(seen[0].body.systemInstruction.parts[0].text, 'Be brief.')
    assert.equal(seen[0].body.generationConfig.maxOutputTokens, 77)
  })

  const errorCases = [
    [429, 'RATE_LIMITED'], [500, 'UNAVAILABLE'], [503, 'UNAVAILABLE'], [404, 'MODEL_NOT_FOUND'], [403, 'AUTH_FAILED'], [401, 'AUTH_FAILED'], [504, 'TIMEOUT'], [422, 'REQUEST_REJECTED'],
  ]
  for (const [status, code] of errorCases) {
    it(`server answers ${status} -> ${code}`, async () => {
      behaviour = { type: 'error', status }
      seen.length = 0
      const error = await rejection(service().generateText('hi'))
      assert.ok(error instanceof GeminiError)
      assert.equal(error.code, code)
      assert.equal(error.providerStatus, status)
      assert.equal(seen.length, 1, 'no hidden retries')
    })
  }

  it('an invalid API key (HTTP 400 "API key not valid") -> AUTH_FAILED', async () => {
    behaviour = { type: 'error', status: 400, body: { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } } }
    assert.equal((await rejection(service().generateText('hi'))).code, 'AUTH_FAILED')
  })

  it('a non-JSON error page from a proxy (HTTP 502) -> UNAVAILABLE', async () => {
    behaviour = { type: 'html' }
    const error = await rejection(service().generateText('hi'))
    assert.equal(error.code, 'UNAVAILABLE')
    assert.ok(!error.message.includes('<html>'))
  })

  it('a safety-blocked prompt -> BLOCKED', async () => {
    behaviour = { type: 'blocked' }
    assert.equal((await rejection(service().generateText('hi'))).code, 'BLOCKED')
  })

  it('a truncated answer is returned with truncated: true', async () => {
    behaviour = { type: 'ok', text: 'cut o', finishReason: 'MAX_TOKENS' }
    const result = await service().generateText('hi', { maxOutputTokens: 2 })
    assert.equal(result.truncated, true)
  })

  it('a slow server -> TIMEOUT after the time limit (and well before the server would answer)', async () => {
    behaviour = { type: 'slow' }
    const started = Date.now()
    const error = await rejection(service({ timeoutMs: 400 }).generateText('hi'))
    assert.equal(error.code, 'TIMEOUT')
    assert.ok(Date.now() - started < 2500, 'gave up quickly')
  })

  it('the caller can cancel a slow request -> CANCELLED', async () => {
    behaviour = { type: 'slow' }
    const controller = new AbortController()
    setTimeout(() => controller.abort(), 100)
    assert.equal((await rejection(service().generateText('hi', { signal: controller.signal }))).code, 'CANCELLED')
  })

  it('nothing listening at the address (server down) -> UNAVAILABLE', async () => {
    const closed = http.createServer()
    await new Promise((resolve) => closed.listen(0, '127.0.0.1', resolve))
    const deadUrl = `http://127.0.0.1:${closed.address().port}`
    await new Promise((resolve) => closed.close(resolve))
    const error = await rejection(service({ baseUrl: deadUrl }).generateText('hi'))
    assert.equal(error.code, 'UNAVAILABLE')
    assert.equal(error.retryable, true)
  })

  it('the default instance (no key in the test environment) reports NOT_CONFIGURED instead of crashing', async () => {
    const error = await rejection(createGeminiService({ model: 'm', baseUrl }).generateText('hi'))
    assert.equal(error.code, 'NOT_CONFIGURED')
  })
})
