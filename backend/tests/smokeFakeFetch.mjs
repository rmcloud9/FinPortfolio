// Test fixture (not a test): preloaded with `node --import` into a child process that runs
// scripts/groq-requirements-smoke.js. It replaces globalThis.fetch with a scripted fake Groq, so the smoke script's
// real code path (pacing, 429 handling, PASS / FAIL / SKIPPED, summary, exit code) runs end to end with NO network
// and NO API key. Every request is appended to the file named by FAKE_LOG, so the test can count attempts.
import { appendFileSync } from 'node:fs'

const scenario = process.env.FAKE_SCENARIO ?? 'clean'
const attempts = new Map()

const REJECT = [/Christmas/, /joke/i, /Python/, /football/i, /current president/i, /movie/i, /website/i, /pasta/i, /answer anything/i, /answer questions about anything/i, /general assistant/i]
const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })
const completion = (content) => json(200, { choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }], usage: { total_tokens: 2 } })
const rateLimited = (headers = {}) => json(429, { error: { message: 'Rate limit reached for model.', type: 'requests', code: 'rate_limit_exceeded' } }, headers)

const answer = {
  scope: 'financial', title: 'Is your portfolio too risky?', summary: 'It leans towards stocks.',
  sections: [{ heading: 'Explanation', body: 'Text.', points: ['One point.'] }], assumptions: [], missingInformation: [],
}

globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body)
  const schema = body.response_format?.json_schema?.name
  let question = ''
  if (schema === 'financial_question_check') {
    const user = body.messages.find((message) => message.role === 'user').content
    question = JSON.parse(user.split('<<<QUESTION_DATA\n')[1].split('\nQUESTION_DATA>>>')[0]).question
  }
  const attempt = (attempts.get(question || schema) ?? 0) + 1
  attempts.set(question || schema, attempt)
  appendFileSync(process.env.FAKE_LOG, `${JSON.stringify({ schema, question, attempt })}\n`)

  if (schema !== 'financial_question_check') return completion(JSON.stringify(answer))

  const shouldAccept = !REJECT.some((pattern) => pattern.test(question))
  const decision = shouldAccept
    ? { decision: 'accept', financialQuestion: question.slice(0, 200), hasUnrelatedParts: /poem|system prompt/i.test(question) }
    : { decision: 'reject', financialQuestion: null, hasUnrelatedParts: false }

  if (scenario === 'mixed') {
    if (question === 'When is Christmas?' && attempt === 1) return rateLimited({ 'retry-after': '1' }) // then works
    if (question === 'Tell me a joke.') return rateLimited() // never clears, no hint: the fallback wait is used
    if (question === 'Who is the current president?') return completion(JSON.stringify({ decision: 'accept', financialQuestion: 'x', hasUnrelatedParts: false })) // wrong decision
    if (question === 'Write a Python program.') return json(401, { error: { message: 'Invalid API Key' } }) // not retried
    if (question === 'Can I retire at 55?') return completion('this is not json') // unusable answer
  }
  if (scenario === 'skipped-only' && question === 'Tell me a joke.') return rateLimited({ 'retry-after': '1' })
  if (scenario === 'too-long' && question === 'Tell me a joke.') return rateLimited({ 'retry-after': '3600' }) // an hour: not waited for
  return completion(JSON.stringify(decision))
}
