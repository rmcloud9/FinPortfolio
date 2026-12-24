// The Groq service with the REAL fetch, talking to a tiny fake Groq server on this computer.
// groqService.test.js uses a mocked fetch function; this file checks the same service over a real HTTP
// connection (real request headers and body, real responses, a real aborted connection).
// No internet, no API key and no quota are used: the server only ever listens on 127.0.0.1.
import { describe, it, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { createGroqService, GroqError } from '../services/groqService.js'

const FAKE_KEY = 'gsk_FAKEKEYFORTESTS0123456789abcdefABCDEF'
let server
let baseUrl
let received // the last request the fake server got
let respond // what the fake server does with the next request

const send = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(body))
}
const ok = (content, finish = 'stop') => (_req, res) => send(res, 200, { choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finish }], usage: { prompt_tokens: 5, completion_tokens: 7, total_tokens: 12 } })

before(async () => {
  server = http.createServer((req, res) => {
    let raw = ''
    req.on('data', (chunk) => { raw += chunk })
    req.on('end', () => {
      received = { method: req.method, url: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : null }
      respond(req, res)
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}/openai/v1`
})
after(async () => {
  server.closeAllConnections()
  await new Promise((resolve) => server.close(resolve))
})
beforeEach(() => {
  received = null
  respond = ok('{"ok":true}')
})

const service = (settings = {}) => createGroqService({ apiKey: FAKE_KEY, model: 'openai/gpt-oss-20b', timeoutMs: 3000, baseUrl, ...settings })
const catchError = async (promise) => promise.then(() => assert.fail('should have thrown'), (error) => error)

describe('Groq service over a real HTTP connection', () => {
  it('sends a correct request and reads the answer', async () => {
    const result = await service().generateText('Hello', { systemInstruction: 'Be brief.', temperature: 0.3 })
    assert.equal(result.text, '{"ok":true}')
    assert.deepEqual(result.usage, { promptTokens: 5, outputTokens: 7, totalTokens: 12 })
    assert.equal(received.method, 'POST')
    assert.equal(received.url, '/openai/v1/chat/completions')
    assert.equal(received.headers.authorization, `Bearer ${FAKE_KEY}`)
    assert.match(received.headers['content-type'], /application\/json/)
    assert.equal(received.body.model, 'openai/gpt-oss-20b')
    assert.equal(received.body.stream, false)
    assert.deepEqual(received.body.messages, [{ role: 'system', content: 'Be brief.' }, { role: 'user', content: 'Hello' }])
  })

  it('an error answer with a JSON body becomes the right GroqError', async () => {
    respond = (_req, res) => send(res, 429, { error: { message: 'Rate limit reached', type: 'tokens', code: 'rate_limit_exceeded' } })
    const error = await catchError(service().generateText('p'))
    assert.ok(error instanceof GroqError)
    assert.deepEqual([error.code, error.httpStatus, error.providerStatus], ['RATE_LIMITED', 429, 429])
  })

  it('a server that is not there -> UNAVAILABLE', async () => {
    const error = await catchError(service({ baseUrl: 'http://127.0.0.1:1/openai/v1' }).generateText('p'))
    assert.equal(error.code, 'UNAVAILABLE')
    assert.ok(!error.message.includes('127.0.0.1'), 'no internal address in the user-facing message')
  })

  it('a server that never answers -> TIMEOUT after the time limit, and the connection is closed', async () => {
    let connectionClosed = false
    respond = (req) => { req.on('close', () => { connectionClosed = true }) } // never writes a response
    const started = Date.now()
    const error = await catchError(service({ timeoutMs: 150 }).generateText('p'))
    assert.equal(error.code, 'TIMEOUT')
    assert.ok(Date.now() - started < 2500)
    await new Promise((resolve) => setTimeout(resolve, 100))
    assert.equal(connectionClosed, true, 'the request was really aborted')
  })

  it('the caller cancelling -> CANCELLED, and the connection is closed', async () => {
    let connectionClosed = false
    respond = (req) => { req.on('close', () => { connectionClosed = true }) }
    const controller = new AbortController()
    const pending = catchError(service({ timeoutMs: 10000 }).generateText('p', { signal: controller.signal }))
    await new Promise((resolve) => setTimeout(resolve, 100))
    controller.abort()
    assert.equal((await pending).code, 'CANCELLED')
    await new Promise((resolve) => setTimeout(resolve, 100))
    assert.equal(connectionClosed, true)
  })

  it('a server that stops in the middle of the answer does not hang or crash', async () => {
    respond = (_req, res) => { res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': '500' }); res.write('{"choices":'); setTimeout(() => res.destroy(), 20) }
    const error = await catchError(service().generateText('p'))
    assert.ok(error instanceof GroqError)
    assert.ok(['UNAVAILABLE', 'UNKNOWN'].includes(error.code), error.code)
  })

  it('makes exactly one request even when the answer is an error (no retries)', async () => {
    let hits = 0
    respond = (_req, res) => { hits += 1; send(res, 503, { error: { message: 'over capacity' } }) }
    assert.equal((await catchError(service().generateText('p'))).code, 'UNAVAILABLE')
    await new Promise((resolve) => setTimeout(resolve, 200))
    assert.equal(hits, 1)
  })
})
