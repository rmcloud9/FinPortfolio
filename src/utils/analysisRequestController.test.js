// Tests WHEN the analysis is requested: once on opening, once under React Strict Mode, never automatically
// again, cancelled when the user leaves. No React and no network are involved.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createAnalysisController } from './analysisRequestController.js'

const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms))

// A fake request we can finish by hand
function fakeRequest() {
  const calls = []
  const request = (signal, options) =>
    new Promise((resolve, reject) => {
      const call = { signal, options, resolve, reject }
      calls.push(call)
      signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    })
  return { request, calls }
}

describe('analysis request controller', () => {
  it('starts idle and requests nothing until the page attaches', () => {
    const { request, calls } = fakeRequest()
    const controller = createAnalysisController(request)
    assert.equal(controller.getState().status, 'idle')
    assert.equal(calls.length, 0)
  })

  it('requests exactly once when the page opens, and shows loading', () => {
    const { request, calls } = fakeRequest()
    const controller = createAnalysisController(request)
    controller.attach()
    assert.equal(calls.length, 1)
    assert.equal(controller.getState().status, 'loading')
  })

  it('React Strict Mode (attach, detach, attach straight away) still makes ONE request and does not cancel it', async () => {
    const { request, calls } = fakeRequest()
    const controller = createAnalysisController(request)
    const detach = controller.attach()
    detach()
    controller.attach()
    await tick() // let any pending "really left?" check run
    assert.equal(calls.length, 1, 'a second request must not be sent')
    assert.equal(calls[0].signal.aborted, false, 'the request must not be cancelled')
    calls[0].resolve({ ok: true })
    await tick()
    assert.deepEqual(controller.getState(), { status: 'success', data: { ok: true }, error: null })
  })

  it('re-attaching after the result has arrived does not request again', async () => {
    const { request, calls } = fakeRequest()
    const controller = createAnalysisController(request)
    const detach = controller.attach()
    calls[0].resolve({ n: 1 })
    await tick()
    detach()
    controller.attach()
    await tick()
    assert.equal(calls.length, 1)
  })

  it('re-rendering never requests: only attach() and regenerate() can', () => {
    const { request, calls } = fakeRequest()
    const controller = createAnalysisController(request)
    controller.attach()
    for (let i = 0; i < 20; i += 1) controller.getState()
    assert.equal(calls.length, 1)
  })

  it('leaving the page for real cancels the request', async () => {
    const { request, calls } = fakeRequest()
    const controller = createAnalysisController(request)
    const detach = controller.attach()
    detach()
    await tick()
    assert.equal(calls[0].signal.aborted, true)
    await tick()
    assert.equal(controller.getState().status, 'loading', 'a cancelled request does not turn into an error')
  })

  it('a failure becomes an error state and is NOT retried automatically', async () => {
    const { request, calls } = fakeRequest()
    const controller = createAnalysisController(request)
    controller.attach()
    const failure = Object.assign(new Error('x'), { status: 503 })
    calls[0].reject(failure)
    await tick(30)
    assert.equal(controller.getState().status, 'error')
    assert.equal(controller.getState().error, failure)
    await tick(50)
    assert.equal(calls.length, 1, 'no automatic retry')
  })

  it('regenerate requests again, but not while one request is already running', async () => {
    const { request, calls } = fakeRequest()
    const controller = createAnalysisController(request)
    controller.attach()
    assert.equal(controller.regenerate(), false, 'ignored while loading')
    assert.equal(calls.length, 1)
    calls[0].resolve({ n: 1 })
    await tick()
    assert.equal(controller.regenerate(), true)
    assert.equal(calls.length, 2)
    assert.equal(controller.regenerate(), false)
    assert.equal(calls.length, 2, 'double-clicking the button sends one request')
  })

  it('a failed regeneration keeps the previous analysis, and a later one can succeed', async () => {
    const { request, calls } = fakeRequest()
    const controller = createAnalysisController(request)
    controller.attach()
    calls[0].resolve({ n: 1 })
    await tick()
    controller.regenerate()
    calls[1].reject(Object.assign(new Error('busy'), { status: 429 }))
    await tick(30)
    const state = controller.getState()
    assert.equal(state.status, 'error')
    assert.deepEqual(state.data, { n: 1 }, 'the earlier analysis is still there')
    controller.regenerate()
    assert.equal(controller.getState().status, 'loading')
    assert.equal(controller.getState().error, null, 'the old error is cleared while retrying')
    calls[2].resolve({ n: 2 })
    await tick()
    assert.deepEqual(controller.getState(), { status: 'success', data: { n: 2 }, error: null })
  })

  it('tells subscribers about every change, and stops after unsubscribe', async () => {
    const { request, calls } = fakeRequest()
    const controller = createAnalysisController(request)
    let notified = 0
    const unsubscribe = controller.subscribe(() => { notified += 1 })
    controller.attach() // -> loading
    calls[0].resolve({})
    await tick() // -> success
    assert.equal(notified, 2)
    unsubscribe()
    controller.regenerate()
    assert.equal(notified, 2)
  })

  it('opening the page lets the backend use its saved analysis; only Regenerate asks to skip it', async () => {
    const { request, calls } = fakeRequest()
    const controller = createAnalysisController(request)
    controller.attach()
    assert.deepEqual(calls[0].options, { regenerate: false }, 'the automatic request accepts a saved analysis')
    calls[0].resolve({ n: 1 })
    await tick()
    controller.regenerate()
    assert.deepEqual(calls[1].options, { regenerate: true }, 'the button always asks for a fresh analysis')
  })

  it('React Strict Mode attaching twice never turns the automatic request into a regeneration', () => {
    const { request, calls } = fakeRequest()
    const controller = createAnalysisController(request)
    const detach = controller.attach()
    detach()
    controller.attach()
    assert.equal(calls.length, 1)
    assert.deepEqual(calls[0].options, { regenerate: false })
  })

  it('"Try again" after an error is a regeneration, and the earlier analysis stays on screen meanwhile', async () => {
    const { request, calls } = fakeRequest()
    const controller = createAnalysisController(request)
    controller.attach()
    calls[0].resolve({ n: 1 })
    await tick()
    controller.regenerate()
    calls[1].reject(new Error('boom'))
    await tick()
    assert.equal(controller.getState().status, 'error')
    assert.deepEqual(controller.getState().data, { n: 1 }, 'a failed regeneration keeps the last good analysis')
    controller.regenerate()
    assert.deepEqual(calls[2].options, { regenerate: true })
  })

  it('the state object only changes when something changes (needed by React)', () => {
    const { request } = fakeRequest()
    const controller = createAnalysisController(request)
    controller.attach()
    assert.equal(controller.getState(), controller.getState())
  })
})
