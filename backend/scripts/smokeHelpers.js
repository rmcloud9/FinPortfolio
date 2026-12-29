// Pacing, rate-limit retry and result bookkeeping for scripts/groq-requirements-smoke.js.
//
// This file only exists for the smoke script. It is NOT used by the application, and it never changes how the
// application talks to Groq (the application still makes exactly one attempt per request, with no retry). The retry
// lives here, in the test tool, because the free Groq tier allows only about 10 requests per minute.
//
// Pure functions with the clock and the sleep injected, so tests/smokeHelpers.test.js can check every rule without
// any API call and without waiting.

export const MAX_RETRIES_ALLOWED = 2 // never more than 2 retries for one request, whatever the settings say

export const SMOKE_DEFAULTS = Object.freeze({
  delayMs: 7_000, // pause between requests: 60 s / 7 s = about 8 requests a minute, under the 10 per minute limit
  fallbackRetryMs: 20_000, // wait after a 429 when Groq says nothing about how long
  maxWaitMs: 90_000, // if Groq asks for a longer wait than this (e.g. a daily limit) the check is skipped, not waited for
  maxRetries: MAX_RETRIES_ALLOWED,
})

// Reads the optional settings from environment variables. Anything missing or invalid falls back to the default.
//   SMOKE_DELAY_MS           pause between requests (0 to 120000)
//   SMOKE_RETRY_FALLBACK_MS  wait after a 429 with no hint from Groq (1000 to 120000)
//   SMOKE_MAX_WAIT_MS        longest wait for one retry (1000 to 600000)
//   SMOKE_MAX_RETRIES        retries per request (0 to 2)
export function readSmokeSettings(env = process.env) {
  const number = (name, fallback, min, max) => {
    const raw = String(env[name] ?? '').trim()
    if (raw === '') return fallback
    const value = Number(raw)
    return Number.isInteger(value) && value >= min && value <= max ? value : fallback
  }
  return {
    delayMs: number('SMOKE_DELAY_MS', SMOKE_DEFAULTS.delayMs, 0, 120_000),
    fallbackRetryMs: number('SMOKE_RETRY_FALLBACK_MS', SMOKE_DEFAULTS.fallbackRetryMs, 1_000, 120_000),
    maxWaitMs: number('SMOKE_MAX_WAIT_MS', SMOKE_DEFAULTS.maxWaitMs, 1_000, 600_000),
    maxRetries: number('SMOKE_MAX_RETRIES', SMOKE_DEFAULTS.maxRetries, 0, MAX_RETRIES_ALLOWED),
  }
}

// ---- how long does Groq want us to wait? ----

// "Retry-After" is a number of seconds ("7", "7.5") or an HTTP date. Returns milliseconds, or null if unusable.
export function parseRetryAfterMs(value, now = Date.now()) {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  if (text === '') return null
  if (/^\d+(\.\d+)?$/.test(text)) return Math.round(Number(text) * 1000)
  if (!/[a-z]/i.test(text)) return null // a date has letters (e.g. "Wed, 21 Oct 2026 07:28:00 GMT"); a stray number like "-5" is not one
  const date = Date.parse(text)
  if (Number.isNaN(date)) return null
  return Math.max(0, date - now)
}

// Groq's own duration text, e.g. "7.66s", "2m59.56s", "200ms", "1h2m3s". Returns milliseconds, or null.
export function parseDurationMs(text) {
  const match = String(text ?? '').trim().match(/^(?:(\d+(?:\.\d+)?)h)?(?:(\d+(?:\.\d+)?)m(?!s))?(?:(\d+(?:\.\d+)?)s)?(?:(\d+(?:\.\d+)?)ms)?$/)
  if (!match || match.slice(1).every((part) => part === undefined)) return null
  const [, hours = 0, minutes = 0, seconds = 0, millis = 0] = match
  return Math.round(Number(hours) * 3_600_000 + Number(minutes) * 60_000 + Number(seconds) * 1_000 + Number(millis))
}

// Groq's 429 message usually says "Please try again in 7.66s". Returns milliseconds, or null.
export function parseWaitFromMessage(message) {
  const match = String(message ?? '').match(/try again in\s+((?:\d+(?:\.\d+)?(?:h|ms|m|s))+)/i)
  return match ? parseDurationMs(match[1]) : null
}

// Wraps `fetch` and remembers how long Groq asked us to wait in its last 429 answer. The application's Groq service
// is given this wrapped fetch, so the application code does not have to change to expose the header.
export function createRetryAfterRecorder(fetchImpl, now = Date.now) {
  let waitMs = null
  return {
    fetch: async (...args) => {
      const response = await fetchImpl(...args)
      if (response.status === 429) {
        const headers = response.headers
        waitMs = parseRetryAfterMs(headers?.get?.('retry-after'), now()) ?? parseDurationMs(headers?.get?.('x-ratelimit-reset-requests'))
      }
      return response
    },
    // The wait Groq asked for in the last 429 (null if it gave none). Reading it clears it.
    take: () => {
      const value = waitMs
      waitMs = null
      return value
    },
  }
}

// ---- pacing and retrying ----

// Keeps at least `delayMs` between the START of one real request and the start of the next. The first request does not wait.
export function createPacer({ delayMs, sleep, now = Date.now }) {
  let lastStart = null
  return {
    async wait() {
      if (lastStart !== null) {
        const remaining = delayMs - (now() - lastStart)
        if (remaining > 0) await sleep(remaining)
      }
      lastStart = now()
    },
  }
}

export const isRateLimited = (error) => error?.name === 'GroqError' && error.code === 'RATE_LIMITED'

// A little extra on top of what Groq asks for, so the window has really reset when we try again
const SAFETY_MARGIN_MS = 500

// Runs `task` (one real request) with pacing. Only a Groq 429 is retried, at most `maxRetries` times (never more
// than 2), after the wait Groq asked for (its Retry-After, or the "try again in ..." text), or after the fallback wait.
// Everything else (a wrong answer, a validation failure, any other API error) is returned at once, never retried.
// It never throws. It resolves to one of:
//   { ok: true, value, retries }
//   { ok: false, error, retries, reason: 'error' | 'rate_limit_exhausted' | 'rate_limit_wait_too_long', waitMs? }
export async function runPaced(task, { pacer, recorder, settings, sleep, onRetry = () => {} }) {
  const maxRetries = Math.min(settings.maxRetries, MAX_RETRIES_ALLOWED)
  for (let attempt = 0; ; attempt += 1) {
    await pacer.wait()
    recorder?.take() // forget any old hint
    try {
      return { ok: true, value: await task(), retries: attempt }
    } catch (error) {
      if (!isRateLimited(error)) return { ok: false, error, retries: attempt, reason: 'error' }
      if (attempt >= maxRetries) return { ok: false, error, retries: attempt, reason: 'rate_limit_exhausted' }

      const hinted = recorder?.take() ?? parseWaitFromMessage(error.detail)
      const waitMs = hinted === null || hinted === undefined ? settings.fallbackRetryMs : hinted + SAFETY_MARGIN_MS
      if (waitMs > settings.maxWaitMs) return { ok: false, error, retries: attempt, reason: 'rate_limit_wait_too_long', waitMs }

      onRetry({ attempt: attempt + 1, maxRetries, waitMs, fromGroq: hinted !== null && hinted !== undefined })
      await sleep(waitMs)
    }
  }
}

// ---- deciding PASS / FAIL / SKIPPED ----

// Problems that are the MODEL's fault (its answer was unusable). These are real FAILs of what we are testing.
const MODEL_OUTPUT_CODES = new Set(['ANALYSIS_INVALID', 'EMPTY_RESPONSE', 'BLOCKED'])

// An error that stopped a check. Model-output problems are a FAIL. Everything else (rate limit that did not clear,
// timeout, bad key, network, outage ...) means the check could not be evaluated: SKIPPED. A rate limit is never a FAIL.
export function statusForError(error) {
  if (error?.name === 'AnalysisError') return 'FAIL'
  if (error?.name === 'GroqError' && MODEL_OUTPUT_CODES.has(error.code)) return 'FAIL'
  return 'SKIPPED'
}

// Turns the outcome of runPaced for a relevance check into { status, text }.
export function judgeClassification(outcome, expectedAccepted) {
  if (!outcome.ok) return judgeError(outcome)
  const { accepted } = outcome.value
  const got = accepted ? 'accepted' : 'rejected'
  const want = expectedAccepted ? 'accepted' : 'rejected'
  return accepted === expectedAccepted
    ? { status: 'PASS', text: `${got} (expected ${want})` }
    : { status: 'FAIL', text: `${got} but ${want} was expected` }
}

export function judgeError(outcome) {
  const { error, reason, retries } = outcome
  const code = error?.code ?? error?.name ?? 'ERROR'
  if (reason === 'rate_limit_exhausted') return { status: 'SKIPPED', text: `rate limit (HTTP 429) still active after ${retries} ${retries === 1 ? 'retry' : 'retries'}: could not be evaluated` }
  if (reason === 'rate_limit_wait_too_long') return { status: 'SKIPPED', text: `rate limit: Groq asked to wait ${Math.round(outcome.waitMs / 1000)}s, longer than the allowed maximum: could not be evaluated` }
  const status = statusForError(error)
  return status === 'FAIL'
    ? { status, text: `the model's answer was unusable [${code}]` }
    : { status, text: `API problem [${code}], not retried: could not be evaluated` }
}

export function summarize(records) {
  const count = (status) => records.filter((record) => record.status === status).length
  return { passed: count('PASS'), failed: count('FAIL'), skipped: count('SKIPPED'), total: records.length }
}

// 0 = everything passed. 1 = at least one real FAIL. 2 = no FAIL, but some checks could not be evaluated (not a pass).
export function exitCodeFor({ failed, skipped }) {
  if (failed > 0) return 1
  return skipped > 0 ? 2 : 0
}
