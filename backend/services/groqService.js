// Reusable Groq service (Chat Completions API).
//
// One job: take a prompt, ask Groq, return the generated text - and turn every way that can go wrong into a
// GroqError with a stable `code`, so the code that uses this service never has to understand Groq's HTTP
// errors. It mirrors services/geminiService.js on purpose (same codes, same HTTP statuses, same safe messages),
// so the rest of the backend and the frontend treat both providers identically. It knows NOTHING about
// investors or portfolios: services/profileAnalysisService.js builds the prompt and calls generateText().
//
//   import { groqService, GroqError } from '../services/groqService.js'
//
//   try {
//     const { text } = await groqService.generateText('Say hello', { systemInstruction: 'Be brief.' })
//   } catch (error) {
//     if (error instanceof GroqError) { /* error.code, error.message (safe to show), error.retryable */ }
//   }
//
// WHY NATIVE fetch AND NOT THE groq-sdk PACKAGE: the SDK retries failed requests by itself (twice, by default).
// This feature must make exactly ONE attempt (every attempt costs quota and the user can press the button
// again), and a plain POST needs no extra dependency. Node 22 (already required) has fetch built in.
//
// SECURITY: the API key lives only in this module's closure. It is never logged, never put in an error
// message and never returned. Prompts and answers are not logged either (they hold personal financial data).
// The part of a Groq error that echoes the model's rejected output ("failed_generation") is never logged or
// returned: it is only MEASURED (how long it is, whether it is complete JSON) so the log can tell a cut-off answer
// from a complete answer that broke the schema.
import { config } from '../config/env.js'

export const GROQ_BASE_URL = 'https://api.groq.com/openai/v1'
export const MAX_PROMPT_CHARS = 100_000
export const MAX_SYSTEM_INSTRUCTION_CHARS = 20_000

// ---- Errors -----------------------------------------------------------------------------------------
// The same codes, HTTP statuses and user messages as GeminiError, so error handling is provider-independent.
// ANALYSIS_INVALID is added: Groq itself can answer "the generated JSON did not match the schema" (HTTP 400).
const ERRORS = {
  NOT_CONFIGURED: { httpStatus: 503, retryable: false, message: 'The AI service is not configured on the server.', hint: 'Set GROQ_API_KEY (and optionally GROQ_MODEL) in backend/.env and restart the server.' },
  INVALID_PROMPT: { httpStatus: 400, retryable: false, message: 'The prompt is not valid.', hint: 'Pass a non-empty string.' },
  INVALID_OPTIONS: { httpStatus: 400, retryable: false, message: 'The request options are not valid.', hint: 'Check the options passed to generateText().' },
  AUTH_FAILED: { httpStatus: 502, retryable: false, message: 'The AI service rejected the server\'s credentials.', hint: 'GROQ_API_KEY is wrong, revoked or from another organization.' },
  MODEL_NOT_FOUND: { httpStatus: 502, retryable: false, message: 'The configured AI model is not available.', hint: 'Check GROQ_MODEL against the current list at https://console.groq.com/docs/models (models are retired from time to time).' },
  RATE_LIMITED: { httpStatus: 429, retryable: true, message: 'The AI service is busy or its usage limit was reached. Please try again later.', hint: 'Groq rate limit hit (requests, tokens per minute or per day). Wait, or check your limits at https://console.groq.com/settings/limits' },
  TIMEOUT: { httpStatus: 504, retryable: true, message: 'The AI service took too long to respond. Please try again.', hint: 'Raise GROQ_TIMEOUT_MS if this keeps happening.' },
  UNAVAILABLE: { httpStatus: 503, retryable: true, message: 'The AI service is temporarily unavailable. Please try again later.', hint: 'Network problem or a Groq-side outage or over-capacity (5xx).' },
  CANCELLED: { httpStatus: 499, retryable: false, message: 'The AI request was cancelled.', hint: 'The caller aborted the request.' },
  BLOCKED: { httpStatus: 422, retryable: false, message: 'The AI service declined to answer this request.', hint: 'The model refused or its content filter stopped the answer.' },
  EMPTY_RESPONSE: { httpStatus: 502, retryable: true, message: 'The AI service returned an empty answer. Please try again.', hint: 'No text came back (for example the output limit was used up by the model\'s reasoning before any text was written). Try a lower GROQ_REASONING_EFFORT or a higher GROQ_MAX_OUTPUT_TOKENS.' },
  ANALYSIS_INVALID: { httpStatus: 502, retryable: true, message: 'The AI returned an answer that could not be used. Please try again.', hint: 'Groq reported that the generated JSON did not match the schema.' },
  REQUEST_REJECTED: { httpStatus: 502, retryable: false, message: 'The AI service could not process the request.', hint: 'Groq rejected the request itself (HTTP 4xx, for example 413 "request too large" for your tokens-per-minute limit). See `detail`.' },
  UNKNOWN: { httpStatus: 500, retryable: false, message: 'The AI request failed unexpectedly.', hint: 'See `detail` and `cause` in the server logs.' },
}
export const GROQ_ERROR_CODES = Object.freeze(Object.fromEntries(Object.keys(ERRORS).map((code) => [code, code])))

export class GroqError extends Error {
  // `message` is safe to show to end users. `detail`, `hint` and `cause` are for server logs only.
  constructor(code, { message, detail, cause, providerStatus } = {}) {
    const info = ERRORS[code] ?? ERRORS.UNKNOWN
    super(message ?? info.message)
    this.name = 'GroqError'
    this.code = ERRORS[code] ? code : 'UNKNOWN'
    this.httpStatus = info.httpStatus
    this.retryable = info.retryable
    this.hint = info.hint
    this.detail = detail
    this.providerStatus = providerStatus // HTTP status Groq answered with, when there was one
    if (cause !== undefined) this.cause = cause
  }

  // If an error is ever serialised by accident (JSON.stringify, res.json), only the safe parts come out.
  toJSON() {
    return { name: this.name, code: this.code, message: this.message, retryable: this.retryable }
  }
}

// Removes anything that looks like an API key (or an organization id) from text that may end up in logs.
function redact(text, apiKey) {
  let result = String(text ?? '')
  if (apiKey) result = result.split(apiKey).join('[redacted]')
  return result
    .replace(/gsk_[0-9A-Za-z_-]{16,}/g, '[redacted]')
    .replace(/Bearer\s+[0-9A-Za-z._~+/-]+=*/gi, 'Bearer [redacted]')
    .replace(/org_[0-9a-z]{8,}/gi, 'org_[redacted]')
}

// Groq answers errors as {"error":{"message":"...","type":"...","code":"...","failed_generation":"..."}}.
// Only message, type and code are put into the text (never "failed_generation", which contains the model's own
// output and therefore the investor's numbers). Returns safe, short text for logs.
function readableProviderError(body, apiKey) {
  const error = body?.error
  const parts = [error?.type, error?.code].filter((part) => typeof part === 'string' && part !== '')
  const message = typeof error?.message === 'string' ? error.message : ''
  return redact(`${parts.join('/')}${parts.length && message ? ': ' : ''}${message}`, apiKey).slice(0, 400)
}

function parseJsonOrNull(raw) {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

// A one-line, content-free description of the answer Groq rejected ("failed_generation"), for the server log only.
// It says how long the answer was, whether it was complete JSON, and how many recommendations it had. That is
// enough to tell the two ways this can go wrong apart:
//   "cut off"  -> not valid JSON: the model ran out of output tokens or stopped in the middle (raise the limit,
//                 lower the reasoning effort, or ask for a shorter answer)
//   "complete" -> valid JSON that still broke the schema (for example a missing key): a generation mistake
// None of the answer's text or numbers is copied out.
function describeRejectedOutput(body) {
  const raw = body?.error?.failed_generation
  if (typeof raw !== 'string') return ''
  if (raw.trim() === '') return ' Rejected output: empty.'
  const parsed = parseJsonOrNull(raw)
  if (parsed === null || typeof parsed !== 'object') return ` Rejected output: ${raw.length} characters, NOT valid JSON (probably cut off).`
  const recommendations = Array.isArray(parsed.recommendations) ? `, ${parsed.recommendations.length} recommendations` : ''
  return ` Rejected output: ${raw.length} characters, complete valid JSON${recommendations}.`
}

const NETWORK_ERROR_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT'])

// An error thrown while SENDING the request or reading the answer (no usable HTTP answer) -> a GroqError
function toNetworkGroqError(error, { apiKey, timeoutSignal, callerSignal }) {
  if (error instanceof GroqError) return error
  const cause = error

  // The request was aborted: by our timeout, or by the caller
  if (error?.name === 'AbortError' || error?.name === 'TimeoutError') {
    if (callerSignal?.aborted && !timeoutSignal.aborted) return new GroqError('CANCELLED', { cause })
    return new GroqError('TIMEOUT', { cause, detail: 'The request did not finish in time.' })
  }

  // The network failed ("fetch failed", connection refused, DNS ...)
  const networkCode = error?.cause?.code ?? error?.code
  if ((error instanceof TypeError && /fetch failed/i.test(error.message)) || NETWORK_ERROR_CODES.has(networkCode)) {
    return new GroqError('UNAVAILABLE', { cause, detail: `Network error${networkCode ? ` (${networkCode})` : ''}.` })
  }

  return new GroqError('UNKNOWN', { cause, detail: redact(error?.message ?? error, apiKey).slice(0, 400) })
}

// Groq answered with an HTTP error status -> a GroqError
function toHttpGroqError(status, body, apiKey) {
  const detail = `HTTP ${status} - ${readableProviderError(body, apiKey) || 'no error message'}${status === 400 ? describeRejectedOutput(body) : ''}`
  const base = { detail, providerStatus: status }
  const errorCode = String(body?.error?.code ?? '')
  const message = String(body?.error?.message ?? '')

  if (status === 401 || status === 403) return new GroqError('AUTH_FAILED', base)
  if (status === 404 || errorCode === 'model_not_found' || errorCode === 'model_decommissioned') return new GroqError('MODEL_NOT_FOUND', base)
  if (status === 408 || status === 504) return new GroqError('TIMEOUT', base)
  if (status === 429) return new GroqError('RATE_LIMITED', base)
  if (status >= 500) return new GroqError('UNAVAILABLE', base)
  // The model wrote JSON that does not fit the schema (or no valid JSON at all): an unusable ANSWER, not a bad request
  if (status === 400 && (errorCode === 'json_validate_failed' || /does not match the expected schema|failed to generate json/i.test(message))) {
    return new GroqError('ANALYSIS_INVALID', base)
  }
  return new GroqError('REQUEST_REJECTED', base)
}

// ---- The service ------------------------------------------------------------------------------------
// createGroqService builds a service from explicit settings (this is what the tests use).
//   apiKey, model, timeoutMs     - as in config.groq
//   maxOutputTokens              - default output limit for a call (config.groq.maxOutputTokens)
//   reasoningEffort              - 'low' | 'medium' | 'high', only sent to openai/gpt-oss models
//   baseUrl                      - send requests somewhere else (tests point it at a local fake server)
//   fetch                        - the function used to send requests (tests pass a mock, so nothing goes online)
export function createGroqService({
  apiKey = '',
  model = '',
  timeoutMs = 30_000,
  maxOutputTokens: defaultMaxOutputTokens = 5_000,
  reasoningEffort: defaultReasoningEffort = 'low',
  baseUrl = GROQ_BASE_URL,
  fetch: fetchImpl = (...args) => globalThis.fetch(...args),
} = {}) {
  const missingSettings = () => [!apiKey && 'GROQ_API_KEY', !model && 'GROQ_MODEL'].filter(Boolean)
  const endpoint = `${String(baseUrl).replace(/\/+$/, '')}/chat/completions`

  return {
    isConfigured: () => missingSettings().length === 0,

    // Safe to print or return from a health check: never contains the key itself
    describe: () => ({ configured: missingSettings().length === 0, missing: missingSettings(), hasApiKey: Boolean(apiKey), model: model || null, timeoutMs }),

    // Sends `prompt` to Groq and resolves with the generated text. Throws GroqError on any problem.
    //
    // options (all optional):
    //   systemInstruction  string  - standing instructions for the model ("You are ...")
    //   maxOutputTokens    integer - upper limit for the answer (gpt-oss models also spend it on reasoning)
    //   temperature        number  - 0 to 2
    //   responseFormat     object  - Groq `response_format` (for example a strict json_schema)
    //   reasoningEffort    string  - 'low' | 'medium' | 'high' (only sent to openai/gpt-oss models)
    //   model              string  - use a different model for this call
    //   timeoutMs          integer - override the default time limit for this call
    //   signal             AbortSignal - lets the caller cancel the request
    //
    // resolves: { text, model, finishReason, truncated, usage: { promptTokens, outputTokens, totalTokens }, latencyMs }
    async generateText(prompt, options = {}) {
      const missing = missingSettings()
      if (missing.length) {
        throw new GroqError('NOT_CONFIGURED', { detail: `Missing: ${missing.join(', ')}.` })
      }

      if (typeof prompt !== 'string' || prompt.trim() === '') {
        throw new GroqError('INVALID_PROMPT', { message: 'The prompt must be a non-empty text.' })
      }
      if (prompt.length > MAX_PROMPT_CHARS) {
        throw new GroqError('INVALID_PROMPT', { message: `The prompt is too long (the limit is ${MAX_PROMPT_CHARS} characters).` })
      }

      const { systemInstruction, signal: callerSignal, responseFormat, temperature } = options ?? {}
      const callModel = options?.model ?? model
      const callTimeout = options?.timeoutMs ?? timeoutMs
      const callMaxTokens = options?.maxOutputTokens ?? defaultMaxOutputTokens
      const callEffort = options?.reasoningEffort ?? defaultReasoningEffort
      const bad = (message) => new GroqError('INVALID_OPTIONS', { message })
      if (typeof callModel !== 'string' || callModel.trim() === '') throw bad('The model must be a non-empty text.')
      if (!Number.isInteger(callTimeout) || callTimeout < 1) throw bad('timeoutMs must be a positive whole number.')
      if (!Number.isInteger(callMaxTokens) || callMaxTokens < 1) throw bad('maxOutputTokens must be a positive whole number.')
      if (temperature !== undefined && (typeof temperature !== 'number' || !Number.isFinite(temperature) || temperature < 0 || temperature > 2)) throw bad('temperature must be a number from 0 to 2.')
      if (systemInstruction !== undefined && (typeof systemInstruction !== 'string' || systemInstruction.trim() === '' || systemInstruction.length > MAX_SYSTEM_INSTRUCTION_CHARS)) {
        throw bad('systemInstruction must be a non-empty text of reasonable length.')
      }
      if (callerSignal !== undefined && !(callerSignal instanceof AbortSignal)) throw bad('signal must be an AbortSignal.')
      if (responseFormat !== undefined && (responseFormat === null || typeof responseFormat !== 'object' || Array.isArray(responseFormat))) throw bad('responseFormat must be an object.')
      if (callEffort !== undefined && callEffort !== null && !['low', 'medium', 'high'].includes(callEffort)) throw bad('reasoningEffort must be low, medium or high.')

      // Already cancelled before we even start: do not send anything
      if (callerSignal?.aborted) throw new GroqError('CANCELLED')

      // One signal that fires on our timeout OR when the caller cancels. The timeout is an ordinary timer
      // (not AbortSignal.timeout, whose timer does not keep Node alive) and is always cleared afterwards.
      const timeoutController = new AbortController()
      const timeoutSignal = timeoutController.signal
      const timer = setTimeout(() => timeoutController.abort(), callTimeout)
      const abortSignal = callerSignal ? AbortSignal.any([timeoutSignal, callerSignal]) : timeoutSignal

      const messages = []
      if (systemInstruction !== undefined) messages.push({ role: 'system', content: systemInstruction })
      messages.push({ role: 'user', content: prompt })

      const body = { model: callModel, messages, max_completion_tokens: callMaxTokens, stream: false }
      if (temperature !== undefined) body.temperature = temperature
      if (responseFormat !== undefined) body.response_format = responseFormat
      // reasoning_effort is only valid for the gpt-oss models: another model would answer HTTP 400
      if (callEffort && /^openai\/gpt-oss/i.test(callModel)) body.reasoning_effort = callEffort

      const startedAt = performance.now()
      let status
      let raw
      try {
        // ONE attempt. There is deliberately no retry loop here or anywhere else.
        const response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: abortSignal,
        })
        status = response.status
        raw = await response.text()
      } catch (error) {
        throw toNetworkGroqError(error, { apiKey, timeoutSignal, callerSignal })
      } finally {
        clearTimeout(timer)
      }

      const data = parseJsonOrNull(raw)
      if (status < 200 || status >= 300) throw toHttpGroqError(status, data, apiKey)

      const choice = data?.choices?.[0]
      const text = typeof choice?.message?.content === 'string' ? choice.message.content : ''
      const finishReason = choice?.finish_reason ?? null
      const refusal = typeof choice?.message?.refusal === 'string' && choice.message.refusal.trim() !== ''

      if (text.trim() === '') {
        if (refusal) throw new GroqError('BLOCKED', { detail: 'The model refused to answer.' })
        if (finishReason === 'content_filter') throw new GroqError('BLOCKED', { detail: 'The answer was stopped by a content filter.' })
        throw new GroqError('EMPTY_RESPONSE', { detail: `No text came back (finish reason: ${finishReason ?? 'none'}).` })
      }

      const usage = data?.usage
      return {
        text,
        model: callModel,
        finishReason,
        truncated: finishReason === 'length', // the answer was cut off by max_completion_tokens
        usage: usage
          ? { promptTokens: usage.prompt_tokens ?? null, outputTokens: usage.completion_tokens ?? null, totalTokens: usage.total_tokens ?? null }
          : null,
        latencyMs: Math.round(performance.now() - startedAt),
      }
    },
  }
}

// The ready-to-use instance, configured from backend/.env
export const groqService = createGroqService(config.groq)
