// Tests for services/geminiService.js using a MOCKED Gemini client.
// Nothing here calls Google, needs the internet, needs a real API key, or touches the database.
//
//   node --test tests/geminiService.test.js
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { ApiError } from '@google/genai'
import {
  GEMINI_DEFAULT_TIMEOUT_MS,
  geminiConfigProblems,
  readGeminiConfig,
} from '../config/env.js'
import { GeminiError, MAX_PROMPT_CHARS, createGeminiService } from '../services/geminiService.js'

const KEY = 'AIzaSyFAKE-KEY-FOR-TESTS-0123456789abcdef'

// A fake client: records every call and answers with whatever `handler` returns (or throws)
function mockClient(handler) {
  const calls = []
  return {
    calls,
    models: {
      generateContent: async (params) => {
        calls.push(params)
        return handler(params)
      },
    },
  }
}
const okResponse = (text = 'Hello from the mock', extra = {}) => ({
  text,
  candidates: [{ finishReason: 'STOP' }],
  usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 6, totalTokenCount: 10 },
  ...extra,
})
const serviceWith = (handler, settings = {}) => {
  const client = mockClient(handler)
  const service = createGeminiService({ apiKey: KEY, model: 'test-model', timeoutMs: 5000, client, ...settings })
  return { service, client }
}
const rejection = (promise) => promise.then(() => assert.fail('should have thrown'), (error) => error)

describe('configuration', () => {
  it('reads the three GEMINI_ variables and trims them', () => {
    assert.deepEqual(readGeminiConfig({ GEMINI_API_KEY: '  abc  ', GEMINI_MODEL: ' m1 ', GEMINI_TIMEOUT_MS: '45000' }), { apiKey: 'abc', model: 'm1', timeoutMs: 45000 })
  })
  it('uses safe defaults when nothing is set', () => {
    assert.deepEqual(readGeminiConfig({}), { apiKey: '', model: '', timeoutMs: GEMINI_DEFAULT_TIMEOUT_MS })
    assert.deepEqual(geminiConfigProblems(readGeminiConfig({})), [], 'a missing key or model must NOT stop the server starting')
  })
  it('rejects a bad timeout value', () => {
    for (const GEMINI_TIMEOUT_MS of ['abc', '0', '999', '120001', '1500.5', '-5']) {
      assert.equal(geminiConfigProblems(readGeminiConfig({ GEMINI_TIMEOUT_MS })).length, 1, GEMINI_TIMEOUT_MS)
    }
    for (const GEMINI_TIMEOUT_MS of ['1000', '30000', '120000']) {
      assert.deepEqual(geminiConfigProblems(readGeminiConfig({ GEMINI_TIMEOUT_MS })), [], GEMINI_TIMEOUT_MS)
    }
  })
})

describe('missing configuration', () => {
  it('reports NOT_CONFIGURED, names the missing variable, and never calls Gemini', async () => {
    for (const [settings, expectedMissing] of [
      [{ apiKey: '' }, 'GEMINI_API_KEY'],
      [{ model: '' }, 'GEMINI_MODEL'],
      [{ apiKey: '', model: '' }, 'GEMINI_API_KEY, GEMINI_MODEL'],
    ]) {
      const { service, client } = serviceWith(() => okResponse(), settings)
      assert.equal(service.isConfigured(), false)
      const error = await rejection(service.generateText('hi'))
      assert.ok(error instanceof GeminiError)
      assert.equal(error.code, 'NOT_CONFIGURED')
      assert.equal(error.httpStatus, 503)
      assert.match(error.detail, new RegExp(expectedMissing))
      assert.equal(client.calls.length, 0)
    }
  })
  it('describe() tells what is missing without ever exposing the key', () => {
    const configured = createGeminiService({ apiKey: KEY, model: 'm' }).describe()
    assert.deepEqual(configured, { configured: true, missing: [], hasApiKey: true, model: 'm', timeoutMs: 30000 })
    assert.ok(!JSON.stringify(configured).includes(KEY))
    assert.deepEqual(createGeminiService({}).describe().missing, ['GEMINI_API_KEY', 'GEMINI_MODEL'])
  })
  it('creating the service without a key does not throw (the server can start without AI)', () => {
    assert.doesNotThrow(() => createGeminiService({}))
  })
})

describe('generateText: a successful call', () => {
  it('returns the text, model, usage and timing', async () => {
    const { service } = serviceWith(() => okResponse('The answer'))
    const result = await service.generateText('Say something')
    assert.equal(result.text, 'The answer')
    assert.equal(result.model, 'test-model')
    assert.equal(result.finishReason, 'STOP')
    assert.equal(result.truncated, false)
    assert.deepEqual(result.usage, { promptTokens: 4, outputTokens: 6, totalTokens: 10 })
    assert.ok(Number.isInteger(result.latencyMs) && result.latencyMs >= 0)
  })

  it('sends the model, the prompt and an abort signal to the SDK', async () => {
    const { service, client } = serviceWith(() => okResponse())
    await service.generateText('Hello Gemini')
    assert.equal(client.calls.length, 1)
    assert.equal(client.calls[0].model, 'test-model')
    assert.equal(client.calls[0].contents, 'Hello Gemini')
    assert.ok(client.calls[0].config.abortSignal instanceof AbortSignal)
    assert.deepEqual(Object.keys(client.calls[0].config), ['abortSignal'], 'no options = nothing extra is sent')
  })

  it('passes systemInstruction, maxOutputTokens and extraConfig through, and allows a per-call model', async () => {
    const { service, client } = serviceWith(() => okResponse())
    await service.generateText('Hi', { systemInstruction: 'Be brief.', maxOutputTokens: 256, model: 'other-model', extraConfig: { responseMimeType: 'application/json' } })
    const [call] = client.calls
    assert.equal(call.model, 'other-model')
    assert.equal(call.config.systemInstruction, 'Be brief.')
    assert.equal(call.config.maxOutputTokens, 256)
    assert.equal(call.config.responseMimeType, 'application/json')
  })

  it('works for any feature: the service holds no investor-specific logic and sends the prompt untouched', async () => {
    const { service, client } = serviceWith(() => okResponse())
    const prompt = 'line 1\n\nline 2 with "quotes" and ₹ symbols'
    await service.generateText(prompt)
    assert.equal(client.calls[0].contents, prompt)
  })

  it('flags an answer that was cut off by the output limit', async () => {
    const { service } = serviceWith(() => okResponse('Partial answ', { candidates: [{ finishReason: 'MAX_TOKENS' }] }))
    const result = await service.generateText('Hi', { maxOutputTokens: 5 })
    assert.equal(result.truncated, true)
    assert.equal(result.text, 'Partial answ')
  })

  it('copes with a response that has no usage information', async () => {
    const { service } = serviceWith(() => ({ text: 'ok', candidates: [{ finishReason: 'STOP' }] }))
    assert.equal((await service.generateText('Hi')).usage, null)
  })

  it('can be called many times, including at once', async () => {
    const { service, client } = serviceWith(() => okResponse())
    const results = await Promise.all(Array.from({ length: 5 }, (_, i) => service.generateText(`prompt ${i}`)))
    assert.equal(results.length, 5)
    assert.equal(client.calls.length, 5)
  })
})

describe('generateText: invalid input is refused before Gemini is called', () => {
  it('refuses prompts that are not a non-empty string', async () => {
    const { service, client } = serviceWith(() => okResponse())
    for (const prompt of [undefined, null, '', '   \n', 42, {}, ['hi'], true]) {
      const error = await rejection(service.generateText(prompt))
      assert.equal(error.code, 'INVALID_PROMPT', String(prompt))
      assert.equal(error.httpStatus, 400)
    }
    assert.equal(client.calls.length, 0)
  })
  it('refuses an over-long prompt', async () => {
    const { service, client } = serviceWith(() => okResponse())
    const error = await rejection(service.generateText('x'.repeat(MAX_PROMPT_CHARS + 1)))
    assert.equal(error.code, 'INVALID_PROMPT')
    assert.equal(client.calls.length, 0)
    await service.generateText('x'.repeat(MAX_PROMPT_CHARS)) // exactly at the limit is fine
    assert.equal(client.calls.length, 1)
  })
  it('refuses bad options', async () => {
    const { service, client } = serviceWith(() => okResponse())
    const badOptions = [
      { maxOutputTokens: 0 }, { maxOutputTokens: -1 }, { maxOutputTokens: 1.5 }, { maxOutputTokens: '100' },
      { timeoutMs: 0 }, { timeoutMs: 'soon' }, { timeoutMs: 1.5 },
      { systemInstruction: '' }, { systemInstruction: 5 },
      { model: '' }, { model: 7 },
      { signal: 'nope' }, { extraConfig: 'x' }, { extraConfig: null }, { extraConfig: [] },
    ]
    for (const options of badOptions) {
      const error = await rejection(service.generateText('hi', options))
      assert.equal(error.code, 'INVALID_OPTIONS', JSON.stringify(options))
    }
    assert.equal(client.calls.length, 0)
  })
})

describe('generateText: API failures become GeminiError codes', () => {
  const failWith = (status, message = 'x') => async () => { throw new ApiError({ status, message }) }
  const cases = [
    [400, '{"error":{"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT"}}', 'AUTH_FAILED', false],
    [400, '{"error":{"message":"Request contains an invalid argument.","status":"INVALID_ARGUMENT"}}', 'REQUEST_REJECTED', false],
    [401, 'unauthenticated', 'AUTH_FAILED', false],
    [403, '{"error":{"message":"Permission denied","status":"PERMISSION_DENIED"}}', 'AUTH_FAILED', false],
    [404, '{"error":{"message":"models/nope is not found","status":"NOT_FOUND"}}', 'MODEL_NOT_FOUND', false],
    [408, 'timeout', 'TIMEOUT', true],
    [429, '{"error":{"message":"Quota exceeded","status":"RESOURCE_EXHAUSTED"}}', 'RATE_LIMITED', true],
    [500, '{"error":{"message":"boom","status":"INTERNAL"}}', 'UNAVAILABLE', true],
    [503, '{"error":{"message":"overloaded","status":"UNAVAILABLE"}}', 'UNAVAILABLE', true],
    [504, 'deadline', 'TIMEOUT', true],
    [418, 'teapot', 'REQUEST_REJECTED', false],
  ]
  for (const [status, message, code, retryable] of cases) {
    it(`HTTP ${status} -> ${code}`, async () => {
      const { service } = serviceWith(failWith(status, message))
      const error = await rejection(service.generateText('hi'))
      assert.ok(error instanceof GeminiError)
      assert.equal(error.code, code)
      assert.equal(error.retryable, retryable)
      assert.equal(error.providerStatus, status)
      assert.ok(error.cause instanceof ApiError, 'the original error is kept for server logs')
      assert.ok(error.hint.length > 0)
    })
  }

  it('shows users a safe message and keeps the provider text in `detail` only', async () => {
    const { service } = serviceWith(failWith(429, '{"error":{"message":"Quota exceeded for project 123","status":"RESOURCE_EXHAUSTED"}}'))
    const error = await rejection(service.generateText('hi'))
    assert.equal(error.message, 'The AI service is busy or its usage limit was reached. Please try again later.')
    assert.match(error.detail, /RESOURCE_EXHAUSTED: Quota exceeded for project 123/)
    assert.ok(!error.message.includes('project 123'))
  })

  it('maps network failures to UNAVAILABLE', async () => {
    const refused = Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) })
    const dns = Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' })
    for (const failure of [refused, dns]) {
      const { service } = serviceWith(async () => { throw failure })
      const error = await rejection(service.generateText('hi'))
      assert.equal(error.code, 'UNAVAILABLE')
      assert.equal(error.retryable, true)
    }
  })

  it('maps anything unrecognised to UNKNOWN (and does not mislabel programming errors as outages)', async () => {
    const { service } = serviceWith(async () => { throw new RangeError('something odd') })
    const error = await rejection(service.generateText('hi'))
    assert.equal(error.code, 'UNKNOWN')
    assert.equal(error.httpStatus, 500)
    assert.match(error.detail, /something odd/)
  })
})

describe('generateText: blocked and empty answers', () => {
  it('BLOCKED when the prompt was blocked by safety filters', async () => {
    const { service } = serviceWith(() => ({ text: undefined, promptFeedback: { blockReason: 'SAFETY' } }))
    const error = await rejection(service.generateText('hi'))
    assert.equal(error.code, 'BLOCKED')
    assert.equal(error.httpStatus, 422)
    assert.match(error.detail, /SAFETY/)
  })
  it('BLOCKED when the answer was stopped by safety filters', async () => {
    const { service } = serviceWith(() => ({ text: undefined, candidates: [{ finishReason: 'SAFETY' }] }))
    assert.equal((await rejection(service.generateText('hi'))).code, 'BLOCKED')
  })
  it('EMPTY_RESPONSE when no text comes back (and says why in detail)', async () => {
    for (const response of [{ text: undefined, candidates: [] }, { text: '', candidates: [{ finishReason: 'MAX_TOKENS' }] }, { text: '   ' }, undefined, {}]) {
      const { service } = serviceWith(() => response)
      const error = await rejection(service.generateText('hi'))
      assert.equal(error.code, 'EMPTY_RESPONSE')
      assert.equal(error.retryable, true)
    }
    const { service } = serviceWith(() => ({ text: '', candidates: [{ finishReason: 'MAX_TOKENS' }] }))
    assert.match((await rejection(service.generateText('hi'))).detail, /MAX_TOKENS/)
  })
})

describe('generateText: timeouts and cancellation', () => {
  // A client that never answers until the request is aborted, like a hung connection
  const hangingClient = () => mockClient(({ config }) => new Promise((_, reject) => {
    config.abortSignal.addEventListener('abort', () => reject(new DOMException('This operation was aborted', 'AbortError')))
  }))

  it('times out after timeoutMs with TIMEOUT', async () => {
    const service = createGeminiService({ apiKey: KEY, model: 'm', timeoutMs: 60, client: hangingClient() })
    const started = Date.now()
    const error = await rejection(service.generateText('hi'))
    assert.equal(error.code, 'TIMEOUT')
    assert.equal(error.httpStatus, 504)
    assert.equal(error.retryable, true)
    assert.ok(Date.now() - started < 2000)
  })
  it('a per-call timeoutMs overrides the default', async () => {
    const service = createGeminiService({ apiKey: KEY, model: 'm', timeoutMs: 60_000, client: hangingClient() })
    assert.equal((await rejection(service.generateText('hi', { timeoutMs: 40 }))).code, 'TIMEOUT')
  })
  it('the caller can cancel: CANCELLED, not TIMEOUT', async () => {
    const service = createGeminiService({ apiKey: KEY, model: 'm', timeoutMs: 60_000, client: hangingClient() })
    const controller = new AbortController()
    const pending = rejection(service.generateText('hi', { signal: controller.signal }))
    setTimeout(() => controller.abort(), 20)
    const error = await pending
    assert.equal(error.code, 'CANCELLED')
    assert.equal(error.retryable, false)
  })
  it('an already-cancelled signal is respected', async () => {
    const service = createGeminiService({ apiKey: KEY, model: 'm', timeoutMs: 60_000, client: hangingClient() })
    assert.equal((await rejection(service.generateText('hi', { signal: AbortSignal.abort() }))).code, 'CANCELLED')
  })
  it('a fast answer is not affected by the timeout', async () => {
    const { service } = serviceWith(() => okResponse(), { timeoutMs: 1000 })
    assert.equal((await service.generateText('hi')).text, 'Hello from the mock')
  })
})

describe('the API key stays secret', () => {
  it('is redacted from error details and never appears in serialised errors', async () => {
    const leaky = async () => { throw new ApiError({ status: 400, message: `{"error":{"message":"bad request for key ${KEY} and AIzaSyANOTHERKEY0123456789012345","status":"INVALID_ARGUMENT"}}` }) }
    const { service } = serviceWith(leaky)
    const error = await rejection(service.generateText('hi'))
    for (const text of [error.message, error.detail, error.hint, JSON.stringify(error), String(error)]) {
      assert.ok(!text.includes(KEY), 'key leaked')
      assert.ok(!text.includes('AIzaSyANOTHER'), 'key-shaped text leaked')
    }
    assert.match(error.detail, /\[redacted\]/)
  })
  it('is not part of describe(), the success result or the error JSON', async () => {
    const { service } = serviceWith(() => okResponse())
    assert.ok(!JSON.stringify(service.describe()).includes(KEY))
    assert.ok(!JSON.stringify(await service.generateText('hi')).includes(KEY))
    assert.deepEqual(Object.keys(new GeminiError('TIMEOUT').toJSON()).sort(), ['code', 'message', 'name', 'retryable'])
  })
  it('the prompt is not written to the console', async () => {
    const logged = []
    const original = { log: console.log, warn: console.warn, error: console.error }
    console.log = console.warn = console.error = (...args) => logged.push(args.join(' '))
    try {
      const { service } = serviceWith(() => okResponse())
      await service.generateText('SECRET-PROMPT-TEXT')
      await rejection(serviceWith(async () => { throw new ApiError({ status: 500, message: 'x' }) }).service.generateText('SECRET-PROMPT-TEXT'))
    } finally {
      Object.assign(console, original)
    }
    assert.ok(!logged.some((line) => line.includes('SECRET-PROMPT-TEXT')))
  })
})
