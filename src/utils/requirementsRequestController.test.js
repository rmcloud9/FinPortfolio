// Tests for WHEN a question is sent ("Based on Your Requirements"). No React, no network: the request is a fake function.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { IDLE_REQUIREMENTS_STATE, createRequirementsController } from './requirementsRequestController.js'

// A request the test controls: nothing happens until resolveNext / rejectNext is called
function manualRequest() {
  const calls = []
  const request = (question, signal) => new Promise((resolve, reject) => {
    const call = { question, signal, resolve, reject }
    calls.push(call)
    signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))
  })
  return { request, calls }
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 5))
const apiError = (status, code = '', message = 'x') => Object.assign(new Error(message), { name: 'ApiError', status, code })

describe('when the page opens', () => {
  it('starts idle and sends NOTHING, not even when it appears (no automatic submission)', async () => {
    const { request, calls } = manualRequest()
    const controller = createRequirementsController(request)
    assert.deepEqual(controller.getState(), IDLE_REQUIREMENTS_STATE)
    controller.attach()
    await tick()
    assert.equal(calls.length, 0)
    assert.equal(controller.getState().status, 'idle')
  })
})

describe('submitting a question', () => {
  it('goes loading, sends the cleaned question once, and shows the answer', async () => {
    const { request, calls } = manualRequest()
    const controller = createRequirementsController(request)
    const seen = []
    controller.subscribe(() => seen.push(controller.getState().status))
    const started = controller.submit('  Is my   portfolio\ntoo risky? ')
    assert.equal(controller.getState().status, 'loading')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].question, 'Is my portfolio too risky?')
    assert.ok(calls[0].signal instanceof AbortSignal)
    calls[0].resolve({ analysis: { title: 'T' } })
    assert.equal(await started, true)
    assert.deepEqual(controller.getState(), { status: 'success', data: { analysis: { title: 'T' } }, error: null })
    assert.deepEqual(seen, ['loading', 'success'])
  })

  it('never sends empty, whitespace-only or too-long text: it ends with a clear error instead of loading', async () => {
    for (const text of ['', '   ', '\n\n', 'a'.repeat(1001)]) {
      const { request, calls } = manualRequest()
      const controller = createRequirementsController(request)
      assert.equal(await controller.submit(text), false)
      assert.equal(calls.length, 0)
      const { status, error, data } = controller.getState()
      assert.equal(status, 'error')
      assert.equal(data, null)
      assert.equal(error.code, 'INVALID_QUESTION')
      assert.equal(error.status, 400)
    }
  })

  it('ignores a second submit while the first is running (no duplicate requests)', async () => {
    const { request, calls } = manualRequest()
    const controller = createRequirementsController(request)
    const first = controller.submit('What is a bond?')
    assert.equal(await controller.submit('What is a bond?'), false)
    assert.equal(await controller.submit('Something else?'), false)
    assert.equal(calls.length, 1)
    calls[0].resolve({ ok: true })
    await first
    assert.equal(controller.getState().status, 'success')
  })

  it('a second, different question works after the first, and the old answer is cleared while it loads', async () => {
    const { request, calls } = manualRequest()
    const controller = createRequirementsController(request)
    const first = controller.submit('What is a bond?')
    calls[0].resolve({ answer: 'one' })
    await first
    assert.equal(controller.getState().data.answer, 'one')

    const second = controller.submit('What is inflation?')
    assert.deepEqual(controller.getState(), { status: 'loading', data: null, error: null }, 'the old answer is not shown under the new question')
    assert.equal(calls[1].question, 'What is inflation?')
    calls[1].resolve({ answer: 'two' })
    await second
    assert.equal(controller.getState().data.answer, 'two')
    assert.equal(calls.length, 2)
  })

  it('submitting the same question again sends a new request (nothing is cached in the browser)', async () => {
    const { request, calls } = manualRequest()
    const controller = createRequirementsController(request)
    for (let i = 0; i < 2; i += 1) {
      const pending = controller.submit('What is a bond?')
      calls[i].resolve({ i })
      await pending
    }
    assert.equal(calls.length, 2)
  })
})

describe('failures', () => {
  it('a rejected (out of scope) question ends loading with no data, and the user can ask again', async () => {
    const { request, calls } = manualRequest()
    const controller = createRequirementsController(request)
    const pending = controller.submit('When is Christmas?')
    calls[0].reject(apiError(422, 'OUT_OF_SCOPE', 'This feature is limited to...'))
    await pending
    const state = controller.getState()
    assert.equal(state.status, 'error')
    assert.equal(state.data, null)
    assert.equal(state.error.code, 'OUT_OF_SCOPE')

    const again = controller.submit('What is a bond?')
    assert.equal(controller.getState().status, 'loading')
    calls[1].resolve({ ok: 1 })
    await again
    assert.equal(controller.getState().status, 'success')
  })

  it('every kind of failure ends the loading state, and nothing is retried automatically', async () => {
    for (const error of [apiError(502, 'ANALYSIS_INVALID'), apiError(503, 'UNAVAILABLE'), apiError(504, 'TIMEOUT'), apiError(429), apiError(401), apiError(0, '', 'Cannot reach the server'), new TypeError('boom')]) {
      const { request, calls } = manualRequest()
      const controller = createRequirementsController(request)
      const pending = controller.submit('What is a bond?')
      calls[0].reject(error)
      await pending
      await tick()
      assert.equal(controller.getState().status, 'error', String(error.status))
      assert.equal(controller.getState().error, error)
      assert.equal(calls.length, 1, 'no automatic retry')
      assert.notEqual(controller.getState().status, 'loading')
    }
  })

  it('after a failure the same text can be sent again', async () => {
    const { request, calls } = manualRequest()
    const controller = createRequirementsController(request)
    const first = controller.submit('What is a bond?')
    calls[0].reject(apiError(503, 'UNAVAILABLE'))
    await first
    const second = controller.submit('What is a bond?')
    calls[1].resolve({ ok: true })
    await second
    assert.equal(controller.getState().status, 'success')
  })
})

describe('leaving the page', () => {
  it('cancels the request in flight and shows nothing afterwards', async () => {
    const { request, calls } = manualRequest()
    const controller = createRequirementsController(request)
    const detach = controller.attach()
    const pending = controller.submit('What is a bond?')
    detach()
    await tick()
    assert.equal(calls[0].signal.aborted, true)
    await pending
    assert.equal(controller.getState().status, 'loading', 'no late error or answer is written after leaving')
  })

  it('React Strict Mode (leave and come straight back) does NOT cancel the request', async () => {
    const { request, calls } = manualRequest()
    const controller = createRequirementsController(request)
    const detach = controller.attach()
    const pending = controller.submit('What is a bond?')
    detach()
    controller.attach()
    await tick()
    assert.equal(calls[0].signal.aborted, false)
    calls[0].resolve({ ok: true })
    await pending
    assert.equal(controller.getState().status, 'success')
  })
})
