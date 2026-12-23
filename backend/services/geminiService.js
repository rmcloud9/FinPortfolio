// Reusable Gemini (Google AI) service.
//
// One job: take a prompt, ask Gemini, return the generated text - and turn every way that can go wrong
// into a GeminiError with a stable `code`, so the code that uses this service never has to understand
// Google's SDK errors. It knows NOTHING about investors or portfolios: later features ("Based on Current
// Investor Profile", "User-Based Optimization") build their own prompts and call generateText().
//
//   import { geminiService, GeminiError } from '../services/geminiService.js'
//
//   try {
//     const { text } = await geminiService.generateText('Say hello', { systemInstruction: 'Be brief.' })
//   } catch (error) {
//     if (error instanceof GeminiError) { /* error.code, error.message (safe to show), error.retryable */ }
//   }
//
// SECURITY: the API key lives only in this module's closure. It is never logged, never put in an error
// message and never returned. Prompts are not logged either (a later stage may put personal data in them).
import { GoogleGenAI } from '@google/genai'
import { config } from '../config/env.js'

export const MAX_PROMPT_CHARS = 100_000
export const MAX_SYSTEM_INSTRUCTION_CHARS = 20_000

// ---- Errors -----------------------------------------------------------------------------------------
// code -> what to tell users (`message`), the HTTP status a route should answer with (`httpStatus`),
// whether trying again later might work (`retryable`) and a hint for the developer (`hint`).
const ERRORS = {
  NOT_CONFIGURED: { httpStatus: 503, retryable: false, message: 'The AI service is not configured on the server.', hint: 'Set GEMINI_API_KEY and GEMINI_MODEL in backend/.env and restart the server.' },
  INVALID_PROMPT: { httpStatus: 400, retryable: false, message: 'The prompt is not valid.', hint: 'Pass a non-empty string.' },
  INVALID_OPTIONS: { httpStatus: 400, retryable: false, message: 'The request options are not valid.', hint: 'Check the options passed to generateText().' },
  AUTH_FAILED: { httpStatus: 502, retryable: false, message: 'The AI service rejected the server\'s credentials.', hint: 'GEMINI_API_KEY is wrong, revoked, restricted, or the Gemini API is not enabled for it.' },
  MODEL_NOT_FOUND: { httpStatus: 502, retryable: false, message: 'The configured AI model is not available.', hint: 'Check GEMINI_MODEL against the current list at https://ai.google.dev/gemini-api/docs/models' },
  RATE_LIMITED: { httpStatus: 429, retryable: true, message: 'The AI service is busy or its usage limit was reached. Please try again later.', hint: 'Quota or rate limit hit. Wait, or check your Google AI Studio plan.' },
  TIMEOUT: { httpStatus: 504, retryable: true, message: 'The AI service took too long to respond. Please try again.', hint: 'Raise GEMINI_TIMEOUT_MS if this keeps happening on long prompts.' },
  UNAVAILABLE: { httpStatus: 503, retryable: true, message: 'The AI service is temporarily unavailable. Please try again later.', hint: 'Network problem or a Google-side outage (5xx).' },
  CANCELLED: { httpStatus: 499, retryable: false, message: 'The AI request was cancelled.', hint: 'The caller aborted the request.' },
  BLOCKED: { httpStatus: 422, retryable: false, message: 'The AI service declined to answer this request.', hint: 'Gemini\'s safety filters blocked the prompt or the answer.' },
  EMPTY_RESPONSE: { httpStatus: 502, retryable: true, message: 'The AI service returned an empty answer. Please try again.', hint: 'No text came back (for example the output limit was used up before any text).' },
  REQUEST_REJECTED: { httpStatus: 502, retryable: false, message: 'The AI service could not process the request.', hint: 'Google rejected the request itself (HTTP 4xx). See `detail`.' },
  UNKNOWN: { httpStatus: 500, retryable: false, message: 'The AI request failed unexpectedly.', hint: 'See `detail` and `cause` in the server logs.' },
}
export const GEMINI_ERROR_CODES = Object.freeze(Object.fromEntries(Object.keys(ERRORS).map((code) => [code, code])))

export class GeminiError extends Error {
  // `message` is safe to show to end users. `detail`, `hint` and `cause` are for server logs only.
  constructor(code, { message, detail, cause, providerStatus } = {}) {
    const info = ERRORS[code] ?? ERRORS.UNKNOWN
    super(message ?? info.message)
    this.name = 'GeminiError'
    this.code = ERRORS[code] ? code : 'UNKNOWN'
    this.httpStatus = info.httpStatus
    this.retryable = info.retryable
    this.hint = info.hint
    this.detail = detail
    this.providerStatus = providerStatus // HTTP status Google answered with, when there was one
    if (cause !== undefined) this.cause = cause
  }

  // If an error is ever serialised by accident (JSON.stringify, res.json), only the safe parts come out.
  toJSON() {
    return { name: this.name, code: this.code, message: this.message, retryable: this.retryable }
  }
}

// Removes anything that looks like an API key from text that may end up in logs.
function redact(text, apiKey) {
  let result = String(text ?? '')
  if (apiKey) result = result.split(apiKey).join('[redacted]')
  return result.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[redacted]')
}

// Google's SDK puts the API's JSON answer into error.message: '{"error":{"message":"...","status":"..."}}'.
// This pulls out the readable part (redacted and shortened) for `detail`.
function providerMessage(error, apiKey) {
  const raw = String(error?.message ?? '')
  let readable = raw
  try {
    const parsed = JSON.parse(raw)
    if (parsed?.error?.message) readable = `${parsed.error.status ? `${parsed.error.status}: ` : ''}${parsed.error.message}`
  } catch {
    // not JSON: use the text as it is
  }
  return redact(readable, apiKey).slice(0, 500)
}

const NETWORK_ERROR_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET'])
const SAFETY_FINISH_REASONS = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'IMAGE_SAFETY', 'RECITATION'])

// Any error thrown while calling Gemini -> a GeminiError
function toGeminiError(error, { apiKey, timeoutSignal, callerSignal }) {
  if (error instanceof GeminiError) return error
  const cause = error

  // The request was aborted: by our timeout, or by the caller
  if (error?.name === 'AbortError' || error?.name === 'TimeoutError') {
    if (callerSignal?.aborted && !timeoutSignal.aborted) return new GeminiError('CANCELLED', { cause })
    return new GeminiError('TIMEOUT', { cause, detail: 'The request did not finish in time.' })
  }

  // Google answered with an HTTP error (the SDK's ApiError has a numeric `status`)
  const status = Number.isInteger(error?.status) ? error.status : undefined
  if (status !== undefined) {
    const detail = `HTTP ${status} - ${providerMessage(error, apiKey)}`
    const base = { cause, detail, providerStatus: status }
    if (status === 401 || status === 403) return new GeminiError('AUTH_FAILED', base)
    if (status === 400 && /api key/i.test(String(error.message))) return new GeminiError('AUTH_FAILED', base)
    if (status === 404) return new GeminiError('MODEL_NOT_FOUND', base)
    if (status === 408 || status === 504) return new GeminiError('TIMEOUT', base)
    if (status === 429) return new GeminiError('RATE_LIMITED', base)
    if (status >= 500) return new GeminiError('UNAVAILABLE', base)
    return new GeminiError('REQUEST_REJECTED', base)
  }

  // No HTTP answer at all: the network failed ("fetch failed", connection refused, DNS ...)
  const networkCode = error?.cause?.code ?? error?.code
  if ((error instanceof TypeError && /fetch failed/i.test(error.message)) || NETWORK_ERROR_CODES.has(networkCode)) {
    return new GeminiError('UNAVAILABLE', { cause, detail: `Network error${networkCode ? ` (${networkCode})` : ''}.` })
  }

  return new GeminiError('UNKNOWN', { cause, detail: redact(error?.message ?? error, apiKey).slice(0, 500) })
}

// ---- The service ------------------------------------------------------------------------------------
// createGeminiService builds a service from explicit settings (this is what the tests use).
//   apiKey, model, timeoutMs  - as in config.gemini
//   client                    - a ready-made client (tests pass a mock with models.generateContent)
//   baseUrl                   - send requests somewhere else (tests point it at a local fake server)
export function createGeminiService({ apiKey = '', model = '', timeoutMs = 30_000, client = null, baseUrl = '' } = {}) {
  let sdkClient = client

  // The SDK client is only created on first use, so the server starts fine without a key
  const getClient = () => {
    sdkClient ??= new GoogleGenAI({ apiKey, ...(baseUrl ? { httpOptions: { baseUrl } } : {}) })
    return sdkClient
  }

  const missingSettings = () => [!apiKey && 'GEMINI_API_KEY', !model && 'GEMINI_MODEL'].filter(Boolean)

  return {
    isConfigured: () => missingSettings().length === 0,

    // Safe to print or return from a health check: never contains the key itself
    describe: () => ({ configured: missingSettings().length === 0, missing: missingSettings(), hasApiKey: Boolean(apiKey), model: model || null, timeoutMs }),

    // Sends `prompt` to Gemini and resolves with the generated text. Throws GeminiError on any problem.
    //
    // options (all optional):
    //   systemInstruction  string  - standing instructions for the model ("You are ...")
    //   maxOutputTokens    integer - upper limit for the answer (thinking models also spend it on thinking)
    //   model              string  - use a different model for this call
    //   timeoutMs          integer - override the default time limit for this call
    //   signal             AbortSignal - lets the caller cancel the request
    //   extraConfig        object  - any other Gemini generation settings, passed through as they are
    //
    // resolves: { text, model, finishReason, truncated, usage: { promptTokens, outputTokens, totalTokens }, latencyMs }
    async generateText(prompt, options = {}) {
      const missing = missingSettings()
      if (missing.length) {
        throw new GeminiError('NOT_CONFIGURED', { detail: `Missing: ${missing.join(', ')}.` })
      }

      if (typeof prompt !== 'string' || prompt.trim() === '') {
        throw new GeminiError('INVALID_PROMPT', { message: 'The prompt must be a non-empty text.' })
      }
      if (prompt.length > MAX_PROMPT_CHARS) {
        throw new GeminiError('INVALID_PROMPT', { message: `The prompt is too long (the limit is ${MAX_PROMPT_CHARS} characters).` })
      }

      const { systemInstruction, maxOutputTokens, signal: callerSignal, extraConfig } = options ?? {}
      const callModel = options?.model ?? model
      const callTimeout = options?.timeoutMs ?? timeoutMs
      const bad = (message) => new GeminiError('INVALID_OPTIONS', { message })
      if (typeof callModel !== 'string' || callModel.trim() === '') throw bad('The model must be a non-empty text.')
      if (!Number.isInteger(callTimeout) || callTimeout < 1) throw bad('timeoutMs must be a positive whole number.')
      if (maxOutputTokens !== undefined && (!Number.isInteger(maxOutputTokens) || maxOutputTokens < 1)) throw bad('maxOutputTokens must be a positive whole number.')
      if (systemInstruction !== undefined && (typeof systemInstruction !== 'string' || systemInstruction.trim() === '' || systemInstruction.length > MAX_SYSTEM_INSTRUCTION_CHARS)) {
        throw bad('systemInstruction must be a non-empty text of reasonable length.')
      }
      if (callerSignal !== undefined && !(callerSignal instanceof AbortSignal)) throw bad('signal must be an AbortSignal.')
      if (extraConfig !== undefined && (extraConfig === null || typeof extraConfig !== 'object' || Array.isArray(extraConfig))) throw bad('extraConfig must be an object.')

      // Already cancelled before we even start: do not send anything
      if (callerSignal?.aborted) throw new GeminiError('CANCELLED')

      // One signal that fires on our timeout OR when the caller cancels. The timeout is an ordinary timer
      // (not AbortSignal.timeout, whose timer does not keep Node alive) and is always cleared afterwards.
      const timeoutController = new AbortController()
      const timeoutSignal = timeoutController.signal
      const timer = setTimeout(() => timeoutController.abort(), callTimeout)
      const abortSignal = callerSignal ? AbortSignal.any([timeoutSignal, callerSignal]) : timeoutSignal

      const requestConfig = { ...(extraConfig ?? {}), abortSignal }
      if (systemInstruction !== undefined) requestConfig.systemInstruction = systemInstruction
      if (maxOutputTokens !== undefined) requestConfig.maxOutputTokens = maxOutputTokens

      const startedAt = performance.now()
      let response
      try {
        response = await getClient().models.generateContent({ model: callModel, contents: prompt, config: requestConfig })
      } catch (error) {
        throw toGeminiError(error, { apiKey, timeoutSignal, callerSignal })
      } finally {
        clearTimeout(timer)
      }

      const text = typeof response?.text === 'string' ? response.text : ''
      const finishReason = response?.candidates?.[0]?.finishReason ?? null
      const blockReason = response?.promptFeedback?.blockReason

      if (text.trim() === '') {
        if (blockReason) throw new GeminiError('BLOCKED', { detail: `The prompt was blocked (${blockReason}).` })
        if (SAFETY_FINISH_REASONS.has(finishReason)) throw new GeminiError('BLOCKED', { detail: `The answer was blocked (${finishReason}).` })
        throw new GeminiError('EMPTY_RESPONSE', { detail: `No text came back (finish reason: ${finishReason ?? 'none'}).` })
      }

      const usage = response?.usageMetadata
      return {
        text,
        model: callModel,
        finishReason,
        truncated: finishReason === 'MAX_TOKENS', // the answer was cut off by maxOutputTokens
        usage: usage
          ? { promptTokens: usage.promptTokenCount ?? null, outputTokens: usage.candidatesTokenCount ?? null, totalTokens: usage.totalTokenCount ?? null }
          : null,
        latencyMs: Math.round(performance.now() - startedAt),
      }
    },
  }
}

// The ready-to-use instance, configured from backend/.env
export const geminiService = createGeminiService(config.gemini)
