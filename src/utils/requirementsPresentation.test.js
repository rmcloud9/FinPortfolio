// Tests for the wording and checks of "Based on Your Requirements". Plain functions, no React, no network.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  EXAMPLE_QUESTIONS, MAX_QUESTION_CHARS, OUT_OF_SCOPE_MESSAGE, QUESTION_PLACEHOLDER, checkQuestion, cleanQuestion, describeRequirementsError, splitParagraphs,
} from './requirementsPresentation.js'

describe('checkQuestion', () => {
  it('accepts a normal question and returns it cleaned', () => {
    assert.deepEqual(checkQuestion('  How can I   reduce\nrisk? '), { ok: true, question: 'How can I reduce risk?' })
  })
  it('rejects empty and whitespace-only text with a short message', () => {
    for (const text of ['', '   ', '\n\t\n', undefined, null]) assert.deepEqual(checkQuestion(text), { ok: false, message: 'Please enter a question.' })
  })
  it('accepts exactly the limit and rejects one character more', () => {
    assert.equal(checkQuestion('a'.repeat(MAX_QUESTION_CHARS)).ok, true)
    const result = checkQuestion('a'.repeat(MAX_QUESTION_CHARS + 1))
    assert.equal(result.ok, false)
    assert.match(result.message, /too long/)
  })
  it('counts the cleaned text, like the backend', () => {
    assert.equal(cleanQuestion(`a${' '.repeat(2000)}b`).length, 3)
    assert.equal(checkQuestion(`a${' '.repeat(2000)}b`).ok, true)
  })
  it('the limit matches the backend (1000)', () => {
    assert.equal(MAX_QUESTION_CHARS, 1000)
  })
})

describe('the example questions', () => {
  it('are a handful of different, valid questions, each short enough to send', () => {
    assert.ok(EXAMPLE_QUESTIONS.length >= 4 && EXAMPLE_QUESTIONS.length <= 8)
    assert.equal(new Set(EXAMPLE_QUESTIONS).size, EXAMPLE_QUESTIONS.length)
    for (const example of EXAMPLE_QUESTIONS) assert.equal(checkQuestion(example).ok, true, example)
  })
  it('are suggestions about finance only', () => {
    assert.ok(EXAMPLE_QUESTIONS.includes('What should I consider before investing an additional ₹50,000?'))
    assert.ok(EXAMPLE_QUESTIONS.every((example) => /portfolio|invest|retire|fixed deposit|risk/i.test(example)))
  })
  it('the placeholder is the suggested wording', () => {
    assert.equal(QUESTION_PLACEHOLDER, 'Describe your financial question or what you would like to understand about your investments...')
  })
})

describe('describeRequirementsError', () => {
  it('a question outside finance shows the fixed sentence, never the backend or model text', () => {
    const info = describeRequirementsError({ status: 422, code: 'OUT_OF_SCOPE', message: 'raw model output: decision=reject, stack trace...' })
    assert.deepEqual(info, { kind: 'out_of_scope', tone: 'guidance', message: OUT_OF_SCOPE_MESSAGE })
    assert.equal(OUT_OF_SCOPE_MESSAGE, 'This feature is limited to financial planning, investments and portfolio-related questions. Please enter a relevant financial question.')
  })
  it('an invalid question shows the (safe) message the backend or the page produced', () => {
    const info = describeRequirementsError({ status: 400, code: 'INVALID_QUESTION', message: 'Please enter a question.' })
    assert.deepEqual(info, { kind: 'invalid', tone: 'guidance', message: 'Please enter a question.' })
  })
  it('an ended session asks the user to log in again', () => {
    assert.match(describeRequirementsError({ status: 401 }).message, /log in again/)
  })
  it('too many requests says to wait', () => {
    const info = describeRequirementsError({ status: 429, message: 'whatever' })
    assert.equal(info.kind, 'rate_limited')
    assert.match(info.message, /wait a few minutes/)
  })
  it('service problems, unusable answers, timeouts and no connection each get a plain explanation', () => {
    const cases = [
      [{ status: 502, code: 'ANALYSIS_INVALID' }, 'unusable_response'],
      [{ status: 502, code: 'AUTH_FAILED' }, 'ai_failed'],
      [{ status: 503, code: 'UNAVAILABLE' }, 'unavailable'],
      [{ status: 503, code: 'NOT_CONFIGURED' }, 'not_configured'],
      [{ status: 504, code: 'TIMEOUT' }, 'timeout'],
      [{ status: 0, message: 'Cannot reach the server.' }, 'network'],
      [{ status: 500 }, 'unknown'],
    ]
    for (const [error, kind] of cases) {
      const info = describeRequirementsError(error)
      assert.equal(info.kind, kind)
      assert.equal(info.tone, 'error')
      assert.ok(info.message.length > 10)
    }
  })
  it('no message mentions AI, models, providers or technical terms', () => {
    const errors = [
      { status: 400, code: 'INVALID_QUESTION', message: 'Please enter a question.' }, { status: 401 }, { status: 422, code: 'OUT_OF_SCOPE' }, { status: 429 },
      { status: 502, code: 'ANALYSIS_INVALID' }, { status: 502, code: 'AUTH_FAILED' }, { status: 503, code: 'UNAVAILABLE' },
      { status: 503, code: 'NOT_CONFIGURED' }, { status: 504, code: 'TIMEOUT' }, { status: 0 }, { status: 500 },
    ]
    for (const error of errors) {
      const text = describeRequirementsError(error).message
      assert.ok(!/\bAI\b|groq|gpt|model|json|stack|classif/i.test(text), `${error.status}: ${text}`)
    }
  })
})

describe('splitParagraphs', () => {
  it('splits at blank lines, trims and drops empty parts', () => {
    assert.deepEqual(splitParagraphs('First.\n\n  Second.  \n\n\n\nThird.'), ['First.', 'Second.', 'Third.'])
  })
  it('keeps a single line break inside a paragraph', () => {
    assert.deepEqual(splitParagraphs('Line one\nline two'), ['Line one\nline two'])
  })
  it('handles empty and missing text', () => {
    assert.deepEqual(splitParagraphs(''), [])
    assert.deepEqual(splitParagraphs(undefined), [])
  })
})
