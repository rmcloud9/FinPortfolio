// Tests for services/groqService.js and the Groq settings in config/env.js.
// Every request is answered by a MOCK `fetch` function: no API key, no internet, no quota is used.
//   npm test
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  AI_PROVIDERS,
  DEFAULT_AI_PROVIDER,
  GROQ_DEFAULT_MAX_OUTPUT_TOKENS,
  GROQ_DEFAULT_MODEL,
  GROQ_DEFAULT_TIMEOUT_MS,
  groqConfigProblems,
  readAiProvider,
  readGroqConfig,
} from '../config/env.js'
import { createGroqService, GROQ_BASE_URL, GROQ_ERROR_CODES, GroqError } from '../services/groqService.js'

const FAKE_KEY = 'gsk_FAKEKEYFORTESTS0123456789abcdefABCDEF'

// ---- test helpers ----
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const completion = (content, { finish = 'stop', usage = { prompt_tokens: 120, completion_tokens: 80, total_tokens: 200 }, message = {} } = {}) =>
  json(200, { id: 'chatcmpl-test', object: 'chat.completion', model: 'openai/gpt-oss-20b', choices: [{ index: 0, message: { role: 'assistant', content, ...message }, finish_reason: finish }], usage })
const errorBody = (status, error) => json(status, { error: { message: 'something went wrong', type: 'invalid_request_error', ...error } })

// A service whose fetch is a mock. `handler(url, init)` returns a Response (or throws). Every call is recorded.
function setup(handler, settings = {}) {
  const calls = []
  const fetch = async (url, init) => {
    calls.push({ url, init, body: init?.body ? JSON.parse(init.body) : undefined })
    return handler(url, init)
  }
  const service = createGroqService({ apiKey: FAKE_KEY, model: 'openai/gpt-oss-20b', timeoutMs: 5000, fetch, ...settings })
  return { service, calls }
}
const catchError = async (promise) => promise.then(() => assert.fail('should have thrown'), (error) => error)

describe('Groq settings (config/env.js)', () => {
  it('has sensible defaults: gpt-oss-20b, 30 s, 5000 output tokens, low reasoning, no key', () => {
    const config = readGroqConfig({})
    assert.deepEqual(config, { apiKey: '', model: 'openai/gpt-oss-20b', timeoutMs: 30000, maxOutputTokens: 5000, reasoningEffort: 'low' })
    assert.equal(GROQ_DEFAULT_MODEL, 'openai/gpt-oss-20b')
    assert.equal(GROQ_DEFAULT_TIMEOUT_MS, 30000)
    assert.equal(GROQ_DEFAULT_MAX_OUTPUT_TOKENS, 5000)
    assert.deepEqual(groqConfigProblems(config), [])
  })

  it('reads GROQ_API_KEY and GROQ_MODEL (trimmed) and the optional settings', () => {
    const config = readGroqConfig({ GROQ_API_KEY: `  ${FAKE_KEY} `, GROQ_MODEL: ' openai/gpt-oss-120b ', GROQ_TIMEOUT_MS: '45000', GROQ_MAX_OUTPUT_TOKENS: '7000', GROQ_REASONING_EFFORT: ' Medium ' })
    assert.deepEqual(config, { apiKey: FAKE_KEY, model: 'openai/gpt-oss-120b', timeoutMs: 45000, maxOutputTokens: 7000, reasoningEffort: 'medium' })
    assert.deepEqual(groqConfigProblems(config), [])
  })

  it('an empty GROQ_MODEL falls back to the default model, so the model stays configurable but never missing', () => {
    assert.equal(readGroqConfig({ GROQ_MODEL: '   ' }).model, 'openai/gpt-oss-20b')
  })

  it('a missing key is NOT a startup problem (the rest of the app works without AI)', () => {
    assert.deepEqual(groqConfigProblems(readGroqConfig({})), [])
  })

  it('invalid numbers and words are reported so the server refuses to start with them', () => {
    for (const env of [{ GROQ_TIMEOUT_MS: 'abc' }, { GROQ_TIMEOUT_MS: '500' }, { GROQ_TIMEOUT_MS: '999999' }, { GROQ_TIMEOUT_MS: '2000.5' }]) {
      assert.match(groqConfigProblems(readGroqConfig(env)).join(' '), /GROQ_TIMEOUT_MS/, JSON.stringify(env))
    }
    for (const env of [{ GROQ_MAX_OUTPUT_TOKENS: '10' }, { GROQ_MAX_OUTPUT_TOKENS: 'lots' }, { GROQ_MAX_OUTPUT_TOKENS: '99999999' }]) {
      assert.match(groqConfigProblems(readGroqConfig(env)).join(' '), /GROQ_MAX_OUTPUT_TOKENS/, JSON.stringify(env))
    }
    assert.match(groqConfigProblems(readGroqConfig({ GROQ_REASONING_EFFORT: 'extreme' })).join(' '), /GROQ_REASONING_EFFORT/)
  })

  it('AI_PROVIDER defaults to groq and accepts groq or gemini in any letter case', () => {
    assert.equal(DEFAULT_AI_PROVIDER, 'groq')
    assert.deepEqual(AI_PROVIDERS, ['groq', 'gemini'])
    assert.equal(readAiProvider({}), 'groq')
    assert.equal(readAiProvider({ AI_PROVIDER: '  Gemini ' }), 'gemini')
    assert.equal(readAiProvider({ AI_PROVIDER: 'GROQ' }), 'groq')
    assert.ok(!AI_PROVIDERS.includes(readAiProvider({ AI_PROVIDER: 'openai' })), 'an unknown provider is detected by validateEnv')
  })
})

describe('the request sent to Groq', () => {
  it('is one POST to the chat completions endpoint with a bearer key, system + user messages and no streaming', async () => {
    const { service, calls } = setup(() => completion('{"ok":true}'))
    await service.generateText('Hello there', { systemInstruction: 'Be brief.' })
    assert.equal(calls.length, 1)
    const [{ url, init, body }] = calls
    assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions')
    assert.equal(GROQ_BASE_URL, 'https://api.groq.com/openai/v1')
    assert.equal(init.method, 'POST')
    assert.equal(init.headers.Authorization, `Bearer ${FAKE_KEY}`)
    assert.equal(init.headers['Content-Type'], 'application/json')
    assert.equal(body.model, 'openai/gpt-oss-20b')
    assert.deepEqual(body.messages, [{ role: 'system', content: 'Be brief.' }, { role: 'user', content: 'Hello there' }])
    assert.equal(body.stream, false)
    assert.equal(body.max_completion_tokens, 5000)
    assert.ok(init.signal instanceof AbortSignal)
    assert.ok(!('max_tokens' in body), 'uses the current max_completion_tokens field')
  })

  it('passes the response format, temperature and output limit it is given', async () => {
    const { service, calls } = setup(() => completion('{}'))
    const responseFormat = { type: 'json_schema', json_schema: { name: 'x', strict: true, schema: { type: 'object', properties: {}, required: [], additionalProperties: false } } }
    await service.generateText('p', { responseFormat, temperature: 0.3, maxOutputTokens: 1234 })
    assert.deepEqual(calls[0].body.response_format, responseFormat)
    assert.equal(calls[0].body.temperature, 0.3)
    assert.equal(calls[0].body.max_completion_tokens, 1234)
    assert.deepEqual(calls[0].body.messages, [{ role: 'user', content: 'p' }], 'no system message unless one is given')
  })

  it('sends reasoning_effort only to gpt-oss models (another model would answer HTTP 400)', async () => {
    const gptOss = setup(() => completion('x'), { reasoningEffort: 'medium' })
    await gptOss.service.generateText('p')
    assert.equal(gptOss.calls[0].body.reasoning_effort, 'medium')

    const other = setup(() => completion('x'), { model: 'qwen/qwen3.8-27b', reasoningEffort: 'low' })
    await other.service.generateText('p')
    assert.ok(!('reasoning_effort' in other.calls[0].body))

    const perCall = setup(() => completion('x'))
    await perCall.service.generateText('p', { reasoningEffort: 'high' })
    assert.equal(perCall.calls[0].body.reasoning_effort, 'high')
  })

  it('model and time limit can be overridden per call, and a custom base URL is honoured', async () => {
    const { service, calls } = setup(() => completion('x'), { baseUrl: 'http://127.0.0.1:9999/v1/' })
    await service.generateText('p', { model: 'openai/gpt-oss-120b' })
    assert.equal(calls[0].url, 'http://127.0.0.1:9999/v1/chat/completions')
    assert.equal(calls[0].body.model, 'openai/gpt-oss-120b')
  })
})

describe('a successful answer', () => {
  it('returns the text, model, finish reason, token usage and latency', async () => {
    const { service } = setup(() => completion('{"summary":"hi"}'))
    const result = await service.generateText('p')
    assert.equal(result.text, '{"summary":"hi"}')
    assert.equal(result.model, 'openai/gpt-oss-20b')
    assert.equal(result.finishReason, 'stop')
    assert.equal(result.truncated, false)
    assert.deepEqual(result.usage, { promptTokens: 120, outputTokens: 80, totalTokens: 200 })
    assert.equal(typeof result.latencyMs, 'number')
  })

  it('works without usage information', async () => {
    const { service } = setup(() => json(200, { choices: [{ message: { content: 'hello' }, finish_reason: 'stop' }] }))
    assert.equal((await service.generateText('p')).usage, null)
  })

  it('an answer cut off by the output limit is flagged as truncated', async () => {
    const { service } = setup(() => completion('{"summary": "cut o', { finish: 'length' }))
    const result = await service.generateText('p')
    assert.equal(result.truncated, true)
    assert.equal(result.finishReason, 'length')
  })

  it('the model\'s hidden reasoning is never mixed into the answer text', async () => {
    const { service } = setup(() => completion('{"a":1}', { message: { reasoning: 'secret chain of thought' } }))
    const result = await service.generateText('p')
    assert.equal(result.text, '{"a":1}')
    assert.ok(!JSON.stringify(result).includes('chain of thought'))
  })
})

describe('Groq failures become safe GroqError codes (same codes and statuses as Gemini)', () => {
  const cases = [
    ['401 invalid key', () => errorBody(401, { code: 'invalid_api_key', message: `Invalid API Key ${FAKE_KEY}` }), 'AUTH_FAILED', 502, false],
    ['403 forbidden', () => errorBody(403, { code: 'permission_denied' }), 'AUTH_FAILED', 502, false],
    ['404 unknown model', () => errorBody(404, { code: 'model_not_found', message: 'The model `nope` does not exist' }), 'MODEL_NOT_FOUND', 502, false],
    ['400 retired model', () => errorBody(400, { code: 'model_decommissioned', message: 'The model has been decommissioned' }), 'MODEL_NOT_FOUND', 502, false],
    ['408 request timeout', () => errorBody(408, {}), 'TIMEOUT', 504, true],
    ['504 gateway timeout', () => errorBody(504, {}), 'TIMEOUT', 504, true],
    ['429 rate limit', () => errorBody(429, { type: 'tokens', code: 'rate_limit_exceeded', message: 'Rate limit reached for model `openai/gpt-oss-20b` in organization `org_01abcdef12345678` service tier `on_demand`' }), 'RATE_LIMITED', 429, true],
    ['413 request too large', () => errorBody(413, { type: 'tokens', code: 'rate_limit_exceeded', message: 'Request too large for model on tokens per minute (TPM): Limit 8000, Requested 9100' }), 'REQUEST_REJECTED', 502, false],
    ['400 schema not matched', () => errorBody(400, { code: 'json_validate_failed', message: 'Generated JSON does not match the expected schema. Please adjust your prompt.', failed_generation: '{"summary": "PRIVATE-MODEL-OUTPUT-42"}' }), 'ANALYSIS_INVALID', 502, true],
    ['400 other bad request', () => errorBody(400, { message: 'reasoning_effort is not supported' }), 'REQUEST_REJECTED', 502, false],
    ['500 server error', () => errorBody(500, {}), 'UNAVAILABLE', 503, true],
    ['502 bad gateway', () => errorBody(502, {}), 'UNAVAILABLE', 503, true],
    ['503 over capacity', () => errorBody(503, { type: 'internal_server_error', message: 'Service Unavailable' }), 'UNAVAILABLE', 503, true],
  ]
  for (const [label, response, code, httpStatus, retryable] of cases) {
    it(`${label} -> ${code} (${httpStatus}), one attempt, nothing sensitive in the error`, async () => {
      const { service, calls } = setup(response)
      const error = await catchError(service.generateText('PRIVATE-PROMPT-TEXT'))
      assert.ok(error instanceof GroqError)
      assert.equal(error.code, code)
      assert.equal(error.httpStatus, httpStatus)
      assert.equal(error.retryable, retryable)
      assert.equal(calls.length, 1, 'no automatic retry')
      const everything = [error.message, error.detail, error.hint, JSON.stringify(error), String(error)].join('\n')
      for (const secret of [FAKE_KEY, 'gsk_', 'org_01abcdef', 'PRIVATE-MODEL-OUTPUT-42', 'PRIVATE-PROMPT-TEXT']) {
        assert.ok(!everything.includes(secret), `leaked: ${secret}`)
      }
      assert.deepEqual(Object.keys(error.toJSON()).sort(), ['code', 'message', 'name', 'retryable'])
    })
  }

  it('a gateway page that is not JSON (HTML) is still handled', async () => {
    const { service } = setup(() => new Response('<html>Bad gateway</html>', { status: 502 }))
    assert.equal((await catchError(service.generateText('p'))).code, 'UNAVAILABLE')
    const odd = setup(() => new Response('<html>nope</html>', { status: 200 }))
    assert.equal((await catchError(odd.service.generateText('p'))).code, 'EMPTY_RESPONSE')
  })

  it('a network failure -> UNAVAILABLE', async () => {
    const down = setup(() => { throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } }) })
    const error = await catchError(down.service.generateText('p'))
    assert.equal(error.code, 'UNAVAILABLE')
    assert.match(error.detail, /ECONNREFUSED/)
    const reset = setup(() => { throw Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }) })
    assert.equal((await catchError(reset.service.generateText('p'))).code, 'UNAVAILABLE')
  })

  it('an unexpected exception -> UNKNOWN, with the key stripped from the log detail', async () => {
    const { service } = setup(() => { throw new Error(`weird failure for ${FAKE_KEY}`) })
    const error = await catchError(service.generateText('p'))
    assert.equal(error.code, 'UNKNOWN')
    assert.ok(!error.detail.includes(FAKE_KEY))
    assert.ok(!error.message.includes(FAKE_KEY))
  })

  it('any Groq-style key or organization id in a provider message is redacted, even one that is not our configured key', async () => {
    const otherKey = 'gsk_SOMEOTHERKEY9876543210zyxwvutsrqponm'
    const { service } = setup(() => errorBody(429, { message: `key ${otherKey} for org_01abcdef12345678, Authorization: Bearer abc.def-123` }))
    const error = await catchError(service.generateText('p'))
    assert.ok(!error.detail.includes('gsk_'), error.detail)
    assert.ok(!error.detail.includes('org_01abcdef'), error.detail)
    assert.ok(!error.detail.includes('abc.def-123'), error.detail)
  })

  it('a provider message that echoes the key is redacted in the log detail', async () => {
    const { service } = setup(() => errorBody(401, { message: `bad key ${FAKE_KEY} and Bearer ${FAKE_KEY}` }))
    const error = await catchError(service.generateText('p'))
    assert.ok(!error.detail.includes(FAKE_KEY))
    assert.ok(!error.detail.includes('gsk_'))
    assert.match(error.detail, /HTTP 401/)
  })
})

describe('the schema failures seen with a 15-year investor (HTTP 400 json_validate_failed)', () => {
  const MISSING = "jsonschema: '/recommendations/3' does not validate with /properties/recommendations/items/required: missing properties: 'timeHorizon'"
  const rejected = (error) => () => errorBody(400, { code: 'json_validate_failed', ...error })

  it('a recommendation without timeHorizon -> ANALYSIS_INVALID (502, retryable by the user), exactly one attempt', async () => {
    const { service, calls } = setup(rejected({ message: MISSING }))
    const error = await catchError(service.generateText('p'))
    assert.deepEqual([error.code, error.httpStatus, error.retryable, error.providerStatus], ['ANALYSIS_INVALID', 502, true, 400])
    assert.equal(calls.length, 1, 'no automatic retry')
    assert.match(error.detail, /missing properties: 'timeHorizon'/, 'the log names the missing field (a field NAME, not data)')
    assert.match(error.detail, /^HTTP 400 - invalid_request_error\/json_validate_failed: /, 'the same log format as before')
  })

  it('"Generated JSON does not match the expected schema" -> ANALYSIS_INVALID', async () => {
    const { service } = setup(rejected({ message: 'Generated JSON does not match the expected schema. Please adjust your prompt.' }))
    assert.equal((await catchError(service.generateText('p'))).code, 'ANALYSIS_INVALID')
  })

  it('"Failed to generate JSON" -> ANALYSIS_INVALID, also when Groq sends no error code', async () => {
    const withCode = setup(rejected({ message: 'Failed to generate JSON. Please adjust your prompt.' }))
    assert.equal((await catchError(withCode.service.generateText('p'))).code, 'ANALYSIS_INVALID')
    const withoutCode = setup(() => errorBody(400, { message: 'Failed to generate JSON. Please adjust your prompt.' }))
    assert.equal((await catchError(withoutCode.service.generateText('p'))).code, 'ANALYSIS_INVALID')
  })

  it('the log says whether the rejected answer was CUT OFF or COMPLETE, without copying any of its content', async () => {
    const complete = JSON.stringify({ summary: 'PRIVATE-SUMMARY-42', recommendations: [1, 2, 3, 4].map((n) => ({ title: `PRIVATE-TITLE-${n}`, suggestedAmount: 424242 })) })
    const cases = [
      [complete, /Rejected output: \d+ characters, complete valid JSON, 4 recommendations\./],
      [complete.slice(0, 120), /Rejected output: 120 characters, NOT valid JSON \(probably cut off\)\./],
      ['', /Rejected output: empty\./],
      [JSON.stringify({ summary: 'only a summary' }), /complete valid JSON\.$/],
    ]
    for (const [failedGeneration, expected] of cases) {
      const { service } = setup(rejected({ message: MISSING, failed_generation: failedGeneration }))
      const error = await catchError(service.generateText('p'))
      assert.match(error.detail, expected)
      const everything = [error.message, error.detail, error.hint, JSON.stringify(error), String(error)].join('\n')
      for (const secret of ['PRIVATE-SUMMARY-42', 'PRIVATE-TITLE', '424242']) assert.ok(!everything.includes(secret), `leaked: ${secret}`)
    }
  })

  it('the measurement is added only to HTTP 400 answers', async () => {
    const { service } = setup(() => errorBody(429, { code: 'rate_limit_exceeded', failed_generation: '{"a":1}' }))
    assert.ok(!/Rejected output/.test((await catchError(service.generateText('p'))).detail))
  })

  it('a provider body that is not an object, or has no failed_generation, still works', async () => {
    const plain = setup(rejected({ message: 'Failed to generate JSON.' }))
    assert.ok(!/Rejected output/.test((await catchError(plain.service.generateText('p'))).detail))
    const odd = setup(() => json(400, { error: { code: 'json_validate_failed', message: 'x', failed_generation: 12345 } }))
    assert.equal((await catchError(odd.service.generateText('p'))).code, 'ANALYSIS_INVALID')
  })
})

describe('empty, refused and filtered answers', () => {
  it('an empty answer -> EMPTY_RESPONSE (retryable)', async () => {
    for (const content of ['', '   ', null]) {
      const { service } = setup(() => completion(content))
      const error = await catchError(service.generateText('p'))
      assert.equal(error.code, 'EMPTY_RESPONSE')
      assert.equal(error.retryable, true)
    }
  })
  it('no choices at all -> EMPTY_RESPONSE', async () => {
    const { service } = setup(() => json(200, { choices: [] }))
    assert.equal((await catchError(service.generateText('p'))).code, 'EMPTY_RESPONSE')
  })
  it('the output limit used up before any text (reasoning ate the budget) -> EMPTY_RESPONSE, with a useful hint', async () => {
    const { service } = setup(() => completion('', { finish: 'length' }))
    const error = await catchError(service.generateText('p'))
    assert.equal(error.code, 'EMPTY_RESPONSE')
    assert.match(error.detail, /length/)
    assert.match(error.hint, /GROQ_REASONING_EFFORT|GROQ_MAX_OUTPUT_TOKENS/)
  })
  it('a model refusal or a content filter -> BLOCKED (422)', async () => {
    const refused = setup(() => completion('', { message: { refusal: 'I cannot help with that.' } }))
    const refusal = await catchError(refused.service.generateText('p'))
    assert.deepEqual([refusal.code, refusal.httpStatus], ['BLOCKED', 422])
    assert.ok(!refusal.message.includes('cannot help'))
    const filtered = setup(() => completion('', { finish: 'content_filter' }))
    assert.equal((await catchError(filtered.service.generateText('p'))).code, 'BLOCKED')
  })
})

describe('timeout and cancellation', () => {
  // A fetch that never answers until the request is aborted (like a hung connection)
  const hangUntilAborted = (_url, init) => new Promise((_, reject) => {
    init.signal.addEventListener('abort', () => reject(new DOMException('This operation was aborted', 'AbortError')))
  })

  it('a request that takes longer than the time limit -> TIMEOUT (retryable), and the request really is aborted', async () => {
    const { service, calls } = setup(hangUntilAborted, { timeoutMs: 40 })
    const started = Date.now()
    const error = await catchError(service.generateText('p'))
    assert.equal(error.code, 'TIMEOUT')
    assert.equal(error.httpStatus, 504)
    assert.equal(error.retryable, true)
    assert.ok(Date.now() - started < 2000)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].init.signal.aborted, true)
  })

  it('a per-call timeoutMs overrides the default', async () => {
    const { service } = setup(hangUntilAborted, { timeoutMs: 60000 })
    assert.equal((await catchError(service.generateText('p', { timeoutMs: 30 }))).code, 'TIMEOUT')
  })

  it('the caller aborting -> CANCELLED (not a timeout), and the request is aborted', async () => {
    const { service, calls } = setup(hangUntilAborted)
    const controller = new AbortController()
    const pending = catchError(service.generateText('p', { signal: controller.signal }))
    await new Promise((resolve) => setTimeout(resolve, 20))
    controller.abort()
    const error = await pending
    assert.equal(error.code, 'CANCELLED')
    assert.equal(calls[0].init.signal.aborted, true)
  })

  it('already cancelled before the call: nothing is sent', async () => {
    const { service, calls } = setup(() => completion('x'))
    const controller = new AbortController()
    controller.abort()
    assert.equal((await catchError(service.generateText('p', { signal: controller.signal }))).code, 'CANCELLED')
    assert.equal(calls.length, 0)
  })

  it('the timeout timer is cleared after a normal answer (no leftover timers)', async () => {
    const { service } = setup(() => completion('x'), { timeoutMs: 120000 })
    await service.generateText('p') // the test process would hang if a 120 s timer were left running
  })
})

describe('not configured, and option checks', () => {
  it('without a key: NOT_CONFIGURED (503) and nothing is sent', async () => {
    const { service, calls } = setup(() => completion('x'), { apiKey: '' })
    assert.equal(service.isConfigured(), false)
    const error = await catchError(service.generateText('p'))
    assert.deepEqual([error.code, error.httpStatus, error.retryable], ['NOT_CONFIGURED', 503, false])
    assert.match(error.detail, /GROQ_API_KEY/)
    assert.equal(calls.length, 0)
  })

  it('describe() reports the settings without ever containing the key', () => {
    const { service } = setup(() => completion('x'))
    const info = service.describe()
    assert.deepEqual(info, { configured: true, missing: [], hasApiKey: true, model: 'openai/gpt-oss-20b', timeoutMs: 5000 })
    assert.ok(!JSON.stringify(info).includes('gsk_'))
    assert.deepEqual(setup(() => completion('x'), { apiKey: '' }).service.describe().missing, ['GROQ_API_KEY'])
  })

  it('rejects bad prompts and options before sending anything', async () => {
    const { service, calls } = setup(() => completion('x'))
    for (const prompt of ['', '   ', 42, null, undefined, 'x'.repeat(100_001)]) {
      assert.equal((await catchError(service.generateText(prompt))).code, 'INVALID_PROMPT')
    }
    for (const options of [{ maxOutputTokens: 0 }, { maxOutputTokens: 1.5 }, { timeoutMs: -1 }, { temperature: 3 }, { temperature: 'hot' }, { systemInstruction: '' }, { signal: 'nope' }, { responseFormat: 'json' }, { reasoningEffort: 'extreme' }, { model: ' ' }]) {
      assert.equal((await catchError(service.generateText('p', options))).code, 'INVALID_OPTIONS', JSON.stringify(options))
    }
    assert.equal(calls.length, 0)
  })

  it('exposes the same error codes as the Gemini service, plus ANALYSIS_INVALID', () => {
    for (const code of ['NOT_CONFIGURED', 'AUTH_FAILED', 'MODEL_NOT_FOUND', 'RATE_LIMITED', 'TIMEOUT', 'UNAVAILABLE', 'CANCELLED', 'BLOCKED', 'EMPTY_RESPONSE', 'REQUEST_REJECTED', 'UNKNOWN', 'ANALYSIS_INVALID']) {
      assert.equal(GROQ_ERROR_CODES[code], code)
    }
    assert.equal(new GroqError('SOMETHING_ELSE').code, 'UNKNOWN')
  })
})
