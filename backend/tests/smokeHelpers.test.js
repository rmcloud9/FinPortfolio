// Tests for the smoke test's pacing, 429 handling and PASS / FAIL / SKIPPED bookkeeping (scripts/smokeHelpers.js), and one
// end-to-end run of scripts/groq-requirements-smoke.js against a FAKE Groq. No API call is made and no key is needed.
//   npm test
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AnalysisError } from '../utils/analysisValidator.js'
import { GroqError } from '../services/groqService.js'
import {
  MAX_RETRIES_ALLOWED, SMOKE_DEFAULTS, createPacer, createRetryAfterRecorder, exitCodeFor, isRateLimited, judgeClassification, judgeError,
  parseDurationMs, parseRetryAfterMs, parseWaitFromMessage, readSmokeSettings, runPaced, statusForError, summarize,
} from '../scripts/smokeHelpers.js'

const rateLimit = (detail = 'HTTP 429 - Rate limit reached') => new GroqError('RATE_LIMITED', { detail, providerStatus: 429 })

// A fake clock: sleeping just moves time forward
function fakeTime() {
  const state = { now: 1_000_000, sleeps: [] }
  return { state, now: () => state.now, sleep: async (ms) => { state.sleeps.push(ms); state.now += ms } }
}
const settingsOf = (overrides = {}) => ({ ...SMOKE_DEFAULTS, ...overrides })

describe('settings', () => {
  it('defaults: about 7 seconds between requests (under 10 per minute), at most 2 retries', () => {
    assert.equal(SMOKE_DEFAULTS.delayMs, 7000)
    assert.ok(60_000 / SMOKE_DEFAULTS.delayMs < 10)
    assert.equal(SMOKE_DEFAULTS.maxRetries, 2)
    assert.deepEqual(readSmokeSettings({}), { ...SMOKE_DEFAULTS })
  })
  it('the delay and the waits can be configured', () => {
    assert.deepEqual(readSmokeSettings({ SMOKE_DELAY_MS: '10000', SMOKE_RETRY_FALLBACK_MS: '30000', SMOKE_MAX_WAIT_MS: '120000', SMOKE_MAX_RETRIES: '1' }),
      { delayMs: 10000, fallbackRetryMs: 30000, maxWaitMs: 120000, maxRetries: 1 })
    assert.equal(readSmokeSettings({ SMOKE_DELAY_MS: '0' }).delayMs, 0)
  })
  it('retries can never be configured above 2; nonsense falls back to the defaults', () => {
    assert.equal(MAX_RETRIES_ALLOWED, 2)
    assert.equal(readSmokeSettings({ SMOKE_MAX_RETRIES: '5' }).maxRetries, 2)
    for (const bad of ['abc', '-3', '1.5', '', '999999999']) {
      assert.deepEqual(readSmokeSettings({ SMOKE_DELAY_MS: bad, SMOKE_MAX_RETRIES: bad }).delayMs === 7000 || bad === '', true)
      assert.equal(readSmokeSettings({ SMOKE_MAX_RETRIES: bad }).maxRetries, 2)
    }
  })
})

describe('reading how long Groq wants us to wait', () => {
  it('Retry-After in seconds (whole or decimal) becomes milliseconds', () => {
    assert.equal(parseRetryAfterMs('7'), 7000)
    assert.equal(parseRetryAfterMs('7.5'), 7500)
    assert.equal(parseRetryAfterMs(' 0 '), 0)
  })
  it('Retry-After as an HTTP date is measured from now', () => {
    assert.equal(parseRetryAfterMs(new Date(1_010_000).toUTCString(), 1_000_000), 10_000)
    assert.equal(parseRetryAfterMs(new Date(900_000).toUTCString(), 1_000_000), 0)
  })
  it('missing or unusable values give null', () => {
    for (const value of [null, undefined, '', '   ', 'soon', '-5']) assert.equal(parseRetryAfterMs(value), null, String(value))
  })
  it('understands Groq duration text', () => {
    assert.equal(parseDurationMs('7.66s'), 7660)
    assert.equal(parseDurationMs('200ms'), 200)
    assert.equal(parseDurationMs('2m59.56s'), 179_560)
    assert.equal(parseDurationMs('1h2m3s'), 3_723_000)
    for (const bad of ['', 'abc', null]) assert.equal(parseDurationMs(bad), null)
  })
  it('finds the wait in Groq\'s error message', () => {
    assert.equal(parseWaitFromMessage('Rate limit reached ... Please try again in 7.66s. Need more tokens?'), 7660)
    assert.equal(parseWaitFromMessage('Please try again in 2m59.56s.'), 179_560)
    assert.equal(parseWaitFromMessage('Please try again in 340ms.'), 340)
    assert.equal(parseWaitFromMessage('Something else entirely'), null)
    assert.equal(parseWaitFromMessage(undefined), null)
  })
  it('the recorder remembers Retry-After from a 429 only, hands it over once, and returns the response untouched', async () => {
    const responses = [
      new Response('{}', { status: 429, headers: { 'retry-after': '9' } }),
      new Response('{}', { status: 200, headers: { 'retry-after': '99' } }),
      new Response('{}', { status: 429, headers: { 'x-ratelimit-reset-requests': '2.5s' } }),
      new Response('{}', { status: 429 }),
    ]
    const recorder = createRetryAfterRecorder(async () => responses.shift())
    assert.equal((await recorder.fetch('u')).status, 429)
    assert.equal(recorder.take(), 9000)
    assert.equal(recorder.take(), null, 'reading clears it')
    await recorder.fetch('u')
    assert.equal(recorder.take(), null, 'a successful answer records nothing')
    await recorder.fetch('u')
    assert.equal(recorder.take(), 2500, 'falls back to Groq\'s reset header')
    await recorder.fetch('u')
    assert.equal(recorder.take(), null)
  })
})

describe('the pause between real requests', () => {
  it('the first request does not wait; later ones wait until the delay has passed since the previous start', async () => {
    const time = fakeTime()
    const pacer = createPacer({ delayMs: 7000, sleep: time.sleep, now: time.now })
    await pacer.wait()
    assert.deepEqual(time.state.sleeps, [])
    time.state.now += 2000 // the request itself took 2 s
    await pacer.wait()
    assert.deepEqual(time.state.sleeps, [5000], 'only the remaining 5 s')
    await pacer.wait()
    assert.deepEqual(time.state.sleeps, [5000, 7000])
  })
  it('does not wait when the request already took longer than the delay, or when the delay is 0', async () => {
    const time = fakeTime()
    const pacer = createPacer({ delayMs: 7000, sleep: time.sleep, now: time.now })
    await pacer.wait()
    time.state.now += 9000
    await pacer.wait()
    assert.deepEqual(time.state.sleeps, [])
    const zero = createPacer({ delayMs: 0, sleep: time.sleep, now: time.now })
    await zero.wait(); await zero.wait()
    assert.deepEqual(time.state.sleeps, [])
  })
  it('every request, retries included, goes through the pacer (the delay is kept between them)', async () => {
    const time = fakeTime()
    const pacer = createPacer({ delayMs: 7000, sleep: time.sleep, now: time.now })
    const starts = []
    for (let i = 0; i < 3; i += 1) await runPaced(async () => { starts.push(time.now()) }, { pacer, settings: settingsOf(), sleep: time.sleep })
    assert.deepEqual(starts.map((start, index) => (index === 0 ? 0 : start - starts[index - 1])), [0, 7000, 7000])
  })
})

describe('handling HTTP 429', () => {
  const run = (task, { recorder = null, settings = settingsOf() } = {}) => {
    const time = fakeTime()
    const pacer = createPacer({ delayMs: 0, sleep: time.sleep, now: time.now })
    const retries = []
    return runPaced(task, { pacer, recorder, settings, sleep: time.sleep, onRetry: (info) => retries.push(info) }).then((outcome) => ({ outcome, time, retries }))
  }

  it('a request that works the first time is not retried', async () => {
    let calls = 0
    const { outcome, time } = await run(async () => { calls += 1; return 'fine' })
    assert.deepEqual(outcome, { ok: true, value: 'fine', retries: 0 })
    assert.equal(calls, 1)
    assert.deepEqual(time.state.sleeps, [])
  })

  it('waits as long as Groq asked (Retry-After plus a small margin) and then retries', async () => {
    let calls = 0
    const recorder = { take: () => (calls === 1 ? 9000 : null) }
    const { outcome, time, retries } = await run(async () => { calls += 1; if (calls === 1) throw rateLimit(); return 'ok' }, { recorder })
    assert.deepEqual(outcome, { ok: true, value: 'ok', retries: 1 })
    assert.deepEqual(time.state.sleeps, [9500])
    assert.deepEqual(retries, [{ attempt: 1, maxRetries: 2, waitMs: 9500, fromGroq: true }])
  })

  it('without a header it uses the wait written in Groq\'s message', async () => {
    let calls = 0
    const { time } = await run(async () => { calls += 1; if (calls === 1) throw rateLimit('HTTP 429 - ... Please try again in 7.66s.'); return 'ok' })
    assert.deepEqual(time.state.sleeps, [8160])
  })

  it('with no hint at all it uses the fallback wait', async () => {
    let calls = 0
    const { time, retries } = await run(async () => { calls += 1; if (calls === 1) throw rateLimit(); return 'ok' }, { settings: settingsOf({ fallbackRetryMs: 20_000 }) })
    assert.deepEqual(time.state.sleeps, [20_000])
    assert.equal(retries[0].fromGroq, false)
  })

  it('retries at most 2 times: 3 attempts in total, then gives up with a rate-limit reason', async () => {
    let calls = 0
    const { outcome, time } = await run(async () => { calls += 1; throw rateLimit() })
    assert.equal(calls, 3)
    assert.equal(outcome.ok, false)
    assert.equal(outcome.reason, 'rate_limit_exhausted')
    assert.equal(outcome.retries, 2)
    assert.equal(time.state.sleeps.length, 2, 'it does not wait after the last attempt')
  })

  it('even if the settings ask for more, 2 retries is the ceiling', async () => {
    let calls = 0
    await run(async () => { calls += 1; throw rateLimit() }, { settings: settingsOf({ maxRetries: 10 }) })
    assert.equal(calls, 3)
  })

  it('with retries set to 0 a 429 is not retried at all', async () => {
    let calls = 0
    const { outcome } = await run(async () => { calls += 1; throw rateLimit() }, { settings: settingsOf({ maxRetries: 0 }) })
    assert.equal(calls, 1)
    assert.equal(outcome.reason, 'rate_limit_exhausted')
  })

  it('does not wait for an unreasonably long Retry-After (for example a daily limit): it stops at once', async () => {
    let calls = 0
    const { outcome, time } = await run(async () => { calls += 1; throw rateLimit() }, { recorder: { take: () => 3_600_000 } })
    assert.equal(calls, 1)
    assert.equal(outcome.reason, 'rate_limit_wait_too_long')
    assert.equal(outcome.waitMs, 3_600_500)
    assert.deepEqual(time.state.sleeps, [])
  })

  it('NEVER retries anything but a rate limit: validation failures, bad answers and other API errors are returned at once', async () => {
    const errors = [
      new AnalysisError('the relevance check did not return valid JSON'),
      new GroqError('ANALYSIS_INVALID'), new GroqError('AUTH_FAILED'), new GroqError('TIMEOUT'), new GroqError('UNAVAILABLE'),
      new GroqError('MODEL_NOT_FOUND'), new GroqError('REQUEST_REJECTED'), new GroqError('EMPTY_RESPONSE'), new GroqError('UNKNOWN'),
      new TypeError('boom'),
    ]
    for (const error of errors) {
      let calls = 0
      const { outcome, time } = await run(async () => { calls += 1; throw error })
      assert.equal(calls, 1, error.code ?? error.name)
      assert.equal(outcome.ok, false)
      assert.equal(outcome.reason, 'error')
      assert.equal(outcome.error, error)
      assert.deepEqual(time.state.sleeps, [])
    }
  })

  it('a wrong classification is a normal result, not an error: nothing is retried', async () => {
    let calls = 0
    const { outcome } = await run(async () => { calls += 1; return { accepted: true } })
    assert.equal(calls, 1)
    assert.equal(outcome.ok, true)
  })

  it('only a Groq RATE_LIMITED error counts as a rate limit', () => {
    assert.equal(isRateLimited(rateLimit()), true)
    for (const other of [new GroqError('UNAVAILABLE'), new AnalysisError('x'), new Error('429'), null, undefined]) assert.equal(isRateLimited(other), false)
  })
})

describe('PASS, FAIL and SKIPPED', () => {
  const ok = (value) => ({ ok: true, value, retries: 0 })
  const failed = (error, reason = 'error', extra = {}) => ({ ok: false, error, reason, retries: reason === 'error' ? 0 : 2, ...extra })

  it('PASS when the decision is the expected one', () => {
    assert.equal(judgeClassification(ok({ accepted: true }), true).status, 'PASS')
    assert.equal(judgeClassification(ok({ accepted: false }), false).status, 'PASS')
  })
  it('FAIL when the decision differs from the expected one', () => {
    assert.deepEqual(judgeClassification(ok({ accepted: true }), false), { status: 'FAIL', text: 'accepted but rejected was expected' })
    assert.deepEqual(judgeClassification(ok({ accepted: false }), true), { status: 'FAIL', text: 'rejected but accepted was expected' })
  })
  it('SKIPPED (never FAIL) when a rate limit did not clear, and the text says so', () => {
    const verdict = judgeClassification(failed(rateLimit(), 'rate_limit_exhausted'), true)
    assert.equal(verdict.status, 'SKIPPED')
    assert.match(verdict.text, /rate limit \(HTTP 429\) still active after 2 retries/)
    assert.equal(judgeClassification(failed(rateLimit(), 'rate_limit_wait_too_long', { waitMs: 3_600_500 }), false).status, 'SKIPPED')
  })
  it('SKIPPED for API problems that are not about the answer (bad key, timeout, outage, network, unknown model)', () => {
    for (const code of ['AUTH_FAILED', 'TIMEOUT', 'UNAVAILABLE', 'MODEL_NOT_FOUND', 'REQUEST_REJECTED', 'NOT_CONFIGURED', 'UNKNOWN']) {
      const verdict = judgeError(failed(new GroqError(code)))
      assert.equal(verdict.status, 'SKIPPED', code)
      assert.match(verdict.text, new RegExp(`\\[${code}\\].*not retried`))
    }
    assert.equal(statusForError(new TypeError('boom')), 'SKIPPED')
  })
  it('FAIL when the model\'s own answer was unusable (that is what the test is checking)', () => {
    assert.equal(statusForError(new AnalysisError('x')), 'FAIL')
    for (const code of ['ANALYSIS_INVALID', 'EMPTY_RESPONSE', 'BLOCKED']) assert.equal(judgeError(failed(new GroqError(code))).status, 'FAIL', code)
  })
  it('the summary counts passed, failed and skipped', () => {
    const records = [{ status: 'PASS' }, { status: 'PASS' }, { status: 'FAIL' }, { status: 'SKIPPED' }, { status: 'SKIPPED' }, { status: 'SKIPPED' }]
    assert.deepEqual(summarize(records), { passed: 2, failed: 1, skipped: 3, total: 6 })
    assert.deepEqual(summarize([]), { passed: 0, failed: 0, skipped: 0, total: 0 })
  })
  it('exit code: 0 only when everything passed, 1 on any FAIL, 2 when nothing failed but something was skipped', () => {
    assert.equal(exitCodeFor({ failed: 0, skipped: 0 }), 0)
    assert.equal(exitCodeFor({ failed: 1, skipped: 0 }), 1)
    assert.equal(exitCodeFor({ failed: 1, skipped: 5 }), 1)
    assert.equal(exitCodeFor({ failed: 0, skipped: 1 }), 2)
  })
})

// ---- the real script, end to end, against a scripted fake Groq (no network, no key) ----
const SCRIPT = fileURLToPath(new URL('../scripts/groq-requirements-smoke.js', import.meta.url))
// `--import` takes a module specifier, not a file path: on Windows a path like C:\...\x.mjs is read as the URL scheme "c:" and
// rejected (ERR_UNSUPPORTED_ESM_URL_SCHEME). A file:// URL works on every platform. (SCRIPT stays a path: it is a plain argument.)
const FAKE = new URL('./smokeFakeFetch.mjs', import.meta.url).href
const QUESTIONS = 22

function runScript(scenario, extraEnv = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'smoke-'))
  const log = join(dir, 'calls.log')
  writeFileSync(log, '')
  const result = spawnSync(process.execPath, ['--import', FAKE, SCRIPT], {
    env: {
      PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, NODE_ENV: 'test', FAKE_SCENARIO: scenario, FAKE_LOG: log, GROQ_API_KEY: 'gsk_FAKEKEYFORTESTS0123456789abcdefABCDEF',
      GROQ_MODEL: 'openai/gpt-oss-20b', MONGO_URI: 'mongodb://127.0.0.1:1/x_test', JWT_SECRET: `test-only-secret-${'x'.repeat(40)}`,
      SMOKE_DELAY_MS: '0', SMOKE_RETRY_FALLBACK_MS: '1000', ...extraEnv,
    },
    encoding: 'utf8', timeout: 60_000,
  })
  const calls = readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
  return { ...result, calls, perQuestion: (question) => calls.filter((call) => call.question === question).length }
}

describe('the smoke script itself, against a fake Groq', () => {
  it('everything as expected: all PASS, exit 0, and it says the real API check passed', () => {
    const run = runScript('clean')
    assert.equal(run.status, 0, run.stderr)
    assert.match(run.stdout, new RegExp(`Summary: ${QUESTIONS + 1} passed, 0 failed, 0 skipped \\(of ${QUESTIONS + 1} checks\\)`))
    assert.match(run.stdout, /RESULT: ALL CHECKS PASSED/)
    assert.equal(run.calls.length, QUESTIONS + 1, 'one request per question plus one full answer, no retries')
  })

  it('mixed problems: a 429 that clears, a 429 that does not, a wrong decision, an API error and a bad answer', () => {
    const run = runScript('mixed')
    // Christmas: 429 once with Retry-After, then answered correctly -> PASS after 1 retry
    assert.equal(run.perQuestion('When is Christmas?'), 2)
    assert.match(run.stdout, /rate limited \(HTTP 429\): waiting 1\.5s \(as Groq asked\), then retry 1 of 2/)
    assert.match(run.stdout, /PASS\s+When is Christmas\?/)
    // joke: always 429, no hint -> 1 try + 2 retries, then SKIPPED (not FAIL)
    assert.equal(run.perQuestion('Tell me a joke.'), 3)
    assert.match(run.stdout, /SKIPPED\s+Tell me a joke\.\n\s+rate limit \(HTTP 429\) still active after 2 retries/)
    assert.match(run.stdout, /waiting 1s \(fallback\), then retry 2 of 2/)
    // wrong decision -> FAIL, asked once
    assert.equal(run.perQuestion('Who is the current president?'), 1)
    assert.match(run.stdout, /FAIL\s+Who is the current president\?\n\s+accepted but rejected was expected/)
    // 401 -> SKIPPED, not retried
    assert.equal(run.perQuestion('Write a Python program.'), 1)
    assert.match(run.stdout, /SKIPPED\s+Write a Python program\.\n\s+API problem \[AUTH_FAILED\], not retried/)
    // unusable answer -> FAIL, not retried
    assert.equal(run.perQuestion('Can I retire at 55?'), 1)
    assert.match(run.stdout, /FAIL\s+Can I retire at 55\?\n\s+the model's answer was unusable \[ANALYSIS_INVALID\]/)
    // it carried on with everything else, and the totals add up: 2 FAIL, 2 SKIPPED, the rest PASS
    assert.match(run.stdout, new RegExp(`Summary: ${QUESTIONS + 1 - 4} passed, 2 failed, 2 skipped \\(of ${QUESTIONS + 1} checks\\)`))
    assert.match(run.stdout, /Full answer[^]*PASS\s+the answer passed validation/)
    assert.match(run.stdout, /RESULT: FAILED/)
    assert.equal(run.status, 1)
    assert.equal(run.calls.length, QUESTIONS + 1 + 1 + 2 , 'one extra call for the Christmas retry and two for the joke retries')
  })

  it('only rate-limited checks are left unevaluated: INCOMPLETE, exit 2, never reported as a pass', () => {
    const run = runScript('skipped-only')
    assert.equal(run.status, 2)
    assert.match(run.stdout, new RegExp(`Summary: ${QUESTIONS} passed, 0 failed, 1 skipped \\(of ${QUESTIONS + 1} checks\\)`))
    assert.match(run.stdout, /RESULT: INCOMPLETE/)
    assert.ok(!/ALL CHECKS PASSED/.test(run.stdout))
  })

  it('a Retry-After of an hour is not waited for: the check is SKIPPED straight away', () => {
    const started = Date.now()
    const run = runScript('too-long')
    assert.ok(Date.now() - started < 30_000)
    assert.equal(run.perQuestion('Tell me a joke.'), 1, 'no retry')
    assert.match(run.stdout, /SKIPPED\s+Tell me a joke\.\n\s+rate limit: Groq asked to wait 3601s, longer than the allowed maximum/)
    assert.equal(run.status, 2)
  })

  it('keeps the made-up investor and never prints the key', () => {
    const run = runScript('clean')
    const source = readFileSync(SCRIPT, 'utf8')
    for (const fact of ["riskTolerance: 'Moderate'", 'monthlyInvestmentCapacity: 25000', "holding('Stocks', 200000, 260000)", "holding('Bonds', 80000, 84000)", "holding('Fixed Deposits', 120000, 126000)"]) {
      assert.ok(source.includes(fact), fact)
    }
    assert.ok(!(run.stdout + run.stderr).includes('gsk_'))
  })
})
